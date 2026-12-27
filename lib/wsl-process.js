/** Windows-side WSL process helpers. No shell is placed between Node and wsl.exe. */

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'

/** Absolute path to the Windows WSL launcher when SystemRoot is available. */
export const WSL_EXE = path.join(process.env.SystemRoot || process.env.windir || 'C:\\Windows', 'System32', 'wsl.exe')

/**
 * Decode output from wsl.exe. Historical builds emit UTF-16LE for launcher
 * messages; Linux command output is UTF-8. WSL_UTF8=1 requests UTF-8, and this
 * fallback keeps status probing useful on builds that ignore it.
 * @param {Buffer | Uint8Array | string} value captured output.
 * @returns {string} decoded text without NUL bytes or a BOM.
 */
export function decodeWslOutput(value) {
  if (typeof value === 'string') return value.replaceAll('\0', '').replace(/^\uFEFF/, '')
  const buffer = Buffer.from(value)
  if (buffer.length === 0) return ''
  let text
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    text = buffer.subarray(2).toString('utf16le')
  } else {
    let oddZeros = 0
    const samples = Math.min(buffer.length, 512)
    for (let index = 1; index < samples; index += 2) if (buffer[index] === 0) oddZeros += 1
    text = oddZeros > samples / 8 ? buffer.toString('utf16le') : buffer.toString('utf8')
  }
  return text.replaceAll('\0', '').replace(/^\uFEFF/, '')
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function killTree(child) {
  const pid = child.pid
  if (pid === undefined) return
  if (process.platform === 'win32') {
    try {
      const killer = spawn('taskkill.exe', ['/PID', String(pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
        env: { ...process.env, WSL_UTF8: '1' },
      })
      killer.on('error', () => {
        try { child.kill() } catch { /* process already exited */ }
      })
      killer.unref()
    } catch {
      try { child.kill() } catch { /* process already exited */ }
    }
    const fallback = setTimeout(() => {
      try { child.kill('SIGKILL') } catch { /* process already exited */ }
    }, 1500)
    fallback.unref?.()
    return
  }
  try { child.kill('SIGKILL') } catch { /* process already exited */ }
}

/**
 * Run one Windows executable with piped I/O, bounded retained output, timeout,
 * and caller cancellation. The returned promise always settles after the child
 * closes or the termination fallback fires.
 * @param {string} executable absolute executable path.
 * @param {readonly string[]} args argument vector.
 * @param {object} [options] execution options.
 * @returns {Promise<object>} captured stdout, stderr, code, flags, and duration.
 */
export function runProcess(executable, args, options = {}) {
  const {
    env = {},
    timeoutMs = 30000,
    signal,
    stdin,
    maxBytes = 65536,
    windowsCwd,
    cwd,
  } = options
  return new Promise((resolve) => {
    const startedAt = Date.now()
    let child
    try {
      child = spawn(executable, args, {
        windowsHide: true,
        cwd: cwd ?? (windowsCwd !== undefined && existsSync(windowsCwd) ? windowsCwd : undefined),
        env: { ...process.env, WSL_UTF8: '1', ...env },
        stdio: [stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      })
    } catch (error) {
      resolve({
        stdout: '', stderr: '', code: null, signal: null, timedOut: false, aborted: false,
        truncated: false, durationMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      })
      return
    }

    // Keep at most maxBytes per output stream, retaining the tail.
    const cap = Math.max(maxBytes, 1024)
    const out = { chunks: [], bytes: 0 }
    const err = { chunks: [], bytes: 0 }
    let truncated = false
    let timedOut = false
    let aborted = false
    let settled = false
    let timeoutHandle
    let safetyHandle
    let abortListener

    const append = (target, chunk) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      target.chunks.push(buffer)
      target.bytes += buffer.length
      while (target.bytes > cap && target.chunks.length > 1) {
        const first = target.chunks[0]
        const excess = target.bytes - cap
        if (first.length <= excess) {
          target.chunks.shift()
          target.bytes -= first.length
        } else {
          target.chunks[0] = first.subarray(excess)
          target.bytes -= excess
        }
        truncated = true
      }
    }

    const cleanup = () => {
      if (timeoutHandle !== undefined) clearTimeout(timeoutHandle)
      if (safetyHandle !== undefined) clearTimeout(safetyHandle)
      if (signal !== undefined && abortListener !== undefined) signal.removeEventListener('abort', abortListener)
    }

    const finish = (code, exitSignal, error) => {
      if (settled) return
      settled = true
      cleanup()
      if (child.stdout !== null) child.stdout?.destroy()
      if (child.stderr !== null) child.stderr?.destroy()
      resolve({
        stdout: decodeWslOutput(Buffer.concat(out.chunks)),
        stderr: decodeWslOutput(Buffer.concat(err.chunks)),
        code: typeof code === 'number' ? code : null,
        signal: exitSignal ?? null,
        timedOut,
        aborted,
        truncated,
        durationMs: Date.now() - startedAt,
        error: error === undefined ? undefined : (error instanceof Error ? error.message : String(error)),
      })
    }

    child.stdout?.on('data', chunk => { append(out, chunk) })
    child.stderr?.on('data', chunk => { append(err, chunk) })
    child.on('error', error => { finish(null, null, error) })
    child.on('close', (code, exitSignal) => { finish(code, exitSignal) })

    const terminate = () => {
      killTree(child)
      if (safetyHandle === undefined) {
        safetyHandle = setTimeout(() => {
          finish(null, null, new Error('WSL 进程未能在终止请求后退出'))
        }, 6000)
        safetyHandle.unref?.()
      }
    }

    if (signal !== undefined) {
      abortListener = () => {
        if (settled) return
        aborted = true
        terminate()
      }
      if (signal.aborted) abortListener()
      else signal.addEventListener('abort', abortListener, { once: true })
    }
    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timeoutHandle = setTimeout(() => {
        if (settled) return
        timedOut = true
        terminate()
      }, timeoutMs)
    }
    if (stdin !== undefined && child.stdin !== null) {
      child.stdin.on('error', () => {})
      child.stdin.end(stdin)
    }
  })
}

function isTransientWslFailure(result) {
  if (result.aborted || result.timedOut) return false
  const text = `${result.stdout ?? ''}\n${result.stderr ?? ''}\n${result.error ?? ''}`
  return /E_UNEXPECTED|Catastrophic failure|灾难性故障/i.test(text)
}

async function withTransientRetry(run) {
  let result = await run()
  if (isTransientWslFailure(result)) {
    await delay(600)
    result = await run()
  }
  return result
}

function shortFailure(result) {
  return (result.stderr || result.stdout || result.error || `exit code ${result.code ?? 'unknown'}`).trim().slice(0, 600)
}

/**
 * Parse installed WSL distributions from `wsl.exe --list --quiet`.
 * @returns {Promise<string[]>} distribution names in launcher order.
 */
export async function listDistros() {
  if (process.platform !== 'win32') throw new Error('WSL 仅在 Windows 上可用')
  const result = await withTransientRetry(() => runProcess(WSL_EXE, ['--list', '--quiet'], {
    timeoutMs: 15000, maxBytes: 16384,
  }))
  if (result.error !== undefined || result.code !== 0) {
    throw new Error(`无法读取 WSL 发行版列表：${shortFailure(result)}`)
  }
  const seen = new Set()
  const distros = []
  for (const rawLine of result.stdout.split(/\r?\n/)) {
    const line = rawLine.replaceAll('\0', '').trim()
    if (line.length === 0 || line.startsWith('Windows Subsystem')) continue
    if (seen.has(line)) continue
    seen.add(line)
    distros.push(line)
  }
  return distros
}

/**
 * Run an arbitrary script inside the selected distribution using `bash -lc`.
 * Positional arguments are passed after `$0` without Windows shell interpolation.
 * @param {string} distro distribution name.
 * @param {string} script bash script.
 * @param {object} [options] cwd, positional args, stdin, timeout, cancellation, output cap.
 * @returns {Promise<object>} captured process result.
 */
export async function runWslScript(distro, script, options = {}) {
  const {
    cwd = '~', args = [], env = {}, timeoutMs = 30000, signal, stdin, maxBytes = 65536, windowsCwd,
  } = options
  // `-e` execs bash directly. Without it wsl.exe routes the command line through
  // the default Linux shell, which re-expands variables and drops trailing args.
  const argv = [WSL_EXE, '-d', distro, '--cd', cwd, '-e', 'bash', '-lc', script, 'dsh-wsl-terminal', ...args]
  return withTransientRetry(() => runProcess(argv[0], argv.slice(1), {
    env: { WSL_UTF8: '1', ...env }, timeoutMs, signal, stdin, maxBytes, windowsCwd,
  }))
}

/**
 * Run one bash command string in WSL; the command is interpreted by Linux bash only.
 * @param {string} distro distribution name.
 * @param {string} command bash command text.
 * @param {object} [options] cwd, timeout, cancellation, output cap.
 * @returns {Promise<object>} captured process result.
 */
export async function runWslCommand(distro, command, options = {}) {
  const {
    cwd = '~', timeoutMs = 120000, signal, maxBytes = 65536, windowsCwd,
  } = options
  const argv = [WSL_EXE, '-d', distro, '--cd', cwd, '-e', 'bash', '-lc', command]
  return withTransientRetry(() => runProcess(argv[0], argv.slice(1), {
    env: { WSL_UTF8: '1' }, timeoutMs, signal, maxBytes, windowsCwd,
  }))
}

export { shortFailure }
