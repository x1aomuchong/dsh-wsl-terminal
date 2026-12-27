/** Line-oriented persistent WSL terminal session over DSH's PTY primitive. */

import { Buffer } from 'node:buffer'

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function terminalError(message, code) {
  const error = new Error(message)
  error.code = code
  return error
}

function abortError() {
  return new DOMException('WSL terminal operation aborted', 'AbortError')
}

function utf8Tail(text, maxBytes) {
  if (Buffer.byteLength(text) <= maxBytes) return { text, truncated: false }
  const chars = Array.from(text)
  let bytes = 0
  let start = chars.length
  while (start > 0) {
    const next = Buffer.byteLength(chars[start - 1])
    if (bytes + next > maxBytes) break
    bytes += next
    start -= 1
  }
  return { text: chars.slice(start).join(''), truncated: true }
}

/**
 * Strip terminal control sequences while retaining printable output and
 * detecting the private OSC 133;D prompt marker. Split sequences are retained
 * in `pending` across chunks.
 */
export class TerminalSanitizer {
  constructor(maxPendingBytes = 8192) {
    this.pending = ''
    this.maxPendingBytes = maxPendingBytes
    this.suppressLeadingLf = false
  }

  push(chunk) {
    let data = chunk
    if (this.suppressLeadingLf && data.startsWith('\n')) data = data.slice(1)
    this.suppressLeadingLf = false
    data = this.pending + data
    this.pending = ''
    let text = ''
    let prompt = false
    let index = 0
    while (index < data.length) {
      const ch = data[index]
      if (ch === '\x1b') {
        if (index + 1 >= data.length) {
          this.pending = data.slice(index)
          break
        }
        const kind = data[index + 1]
        if (kind === '[') {
          let end = index + 2
          while (end < data.length) {
            const code = data.charCodeAt(end)
            if (code >= 0x40 && code <= 0x7e) break
            end += 1
          }
          if (end >= data.length) {
            this.pending = data.slice(index)
            break
          }
          index = end + 1
          continue
        }
        if (kind === ']') {
          let end = index + 2
          let terminator = 0
          while (end < data.length) {
            if (data[end] === '\x07') {
              terminator = 1
              break
            }
            if (data[end] === '\x1b' && data[end + 1] === '\\') {
              terminator = 2
              break
            }
            end += 1
          }
          if (terminator === 0) {
            this.pending = data.slice(index)
            break
          }
          const content = data.slice(index + 2, end)
          if (content.startsWith('133;D;')) prompt = true
          index = end + terminator
          continue
        }
        // Charset selection and other two-byte escapes.
        index += 2
        continue
      }
      if (ch === '\r') {
        if (index + 1 >= data.length) {
          this.suppressLeadingLf = true
          text += '\n'
          index += 1
          continue
        }
        if (data[index + 1] === '\n') index += 1
        text += '\n'
        index += 1
        continue
      }
      if (ch === '\b') {
        const lastNewline = text.lastIndexOf('\n')
        if (text.length > lastNewline + 1) text = text.slice(0, -1)
        index += 1
        continue
      }
      if (ch === '\n' || ch === '\t') {
        text += ch
        index += 1
        continue
      }
      const code = ch.charCodeAt(0)
      if (code < 0x20 || code === 0x7f) {
        index += 1
        continue
      }
      text += ch
      index += 1
    }
    if (this.pending.length > this.maxPendingBytes) this.pending = ''
    return { text, prompt }
  }

  flush() {
    const rest = this.pending.startsWith('\x1b') ? '' : this.pending
    this.pending = ''
    this.suppressLeadingLf = false
    return rest.replaceAll('\r\n', '\n').replaceAll('\r', '\n').replaceAll('\x07', '')
  }
}

/** Bounded scrollback or send-delta text with UTF-8-safe tail truncation. */
export class BoundedTextBuffer {
  constructor(maxBytes, maxLines) {
    this.maxBytes = maxBytes
    this.maxLines = maxLines
    this.text = ''
    this.truncated = false
  }

  append(text) {
    if (text.length === 0) return
    this.text += text
    if (Buffer.byteLength(this.text) <= this.maxBytes
      && (this.maxLines === undefined || this.text.split('\n').length <= this.maxLines)) return
    if (this.maxLines !== undefined) {
      const lines = this.text.split('\n')
      if (lines.length > this.maxLines) {
        this.text = lines.slice(-this.maxLines).join('\n')
        this.truncated = true
      }
    }
    if (Buffer.byteLength(this.text) > this.maxBytes) {
      const tail = utf8Tail(this.text, this.maxBytes)
      this.text = tail.text
      const newline = this.text.indexOf('\n')
      if (newline >= 0) this.text = this.text.slice(newline + 1)
      this.truncated = true
    }
  }

  snapshot() {
    return { text: this.text, truncated: this.truncated }
  }

  consume() {
    const snapshot = this.snapshot()
    this.text = ''
    this.truncated = false
    return { delta: snapshot.text, truncated: snapshot.truncated }
  }
}

class WslSendOperation {
  constructor(maxBytes, timeoutMs) {
    this.startedAt = Date.now()
    this.timeoutMs = timeoutMs
    this.output = new BoundedTextBuffer(maxBytes)
    this.settled = false
    this.writeFinished = false
    this.writeFinishedAt = 0
    this.promptSeen = false
    this.cancelRequested = false
    this.signalSent = false
    this.abortListener = undefined
    const deferred = Promise.withResolvers()
    this.promise = deferred
  }

  get done() {
    return this.promise.promise
  }

  append(text) {
    if (!this.settled) this.output.append(text)
  }

  readOutput() {
    return this.output.consume()
  }

  settle(waitReason, sessionStatus, inheritedTruncation) {
    if (this.settled) return
    this.settled = true
    const snapshot = this.output.snapshot()
    this.promise.resolve({
      viewport: snapshot.text,
      waitReason,
      sessionStatus,
      truncated: snapshot.truncated || inheritedTruncation,
    })
  }

  fail(error) {
    if (this.settled) return
    this.settled = true
    this.promise.reject(error)
  }
}

/** One persistent WSL bash process exposed through TerminalBackendSession. */
export class WslTerminalSession {
  constructor(terminal, options) {
    this.terminal = terminal
    this.options = options
    this.pid = terminal.pid
    this.maxReadBytes = options.maxReadBytes
    this.idleSilenceMs = options.idleSilenceMs
    this.promptQuietMs = options.promptQuietMs ?? 90
    this.timeoutMs = options.timeoutMs
    this.startupTimeoutMs = options.startupTimeoutMs
    this.onClosed = options.onClosed
    this.closedNotified = false
    this.motd = ''
    this.statusValue = { kind: 'running' }
    this.active = undefined
    this.closing = false
    this.closePromise = undefined
    this.transportFailure = undefined
    this.decoder = new TextDecoder()
    this.sanitizer = new TerminalSanitizer()
    this.scrollback = new BoundedTextBuffer(
      options.scrollbackMaxBytes ?? 1024 * 1024,
      options.scrollbackLines ?? 2500,
    )
    this.outputEnded = Promise.withResolvers()
    this.promptSeq = 0
    this.lastOutputAt = 0

    terminal.output.on('data', this.onTerminalData)
    terminal.output.once('end', this.onTerminalEnd)
    terminal.output.once('error', this.onTerminalError)
    this.completion = terminal.done.then(
      outcome => this.onExit(outcome),
      error => this.onTransportFailure(error),
    )
  }

  async initialize(signal) {
    const deadline = Date.now() + this.startupTimeoutMs
    for (;;) {
      if (signal?.aborted) throw abortError()
      if (this.closing) throw new Error('WSL 终端在启动期间被关闭')
      if (this.statusValue.kind === 'exited') {
        const seen = this.scrollback.snapshot().text.trim()
        throw new Error(`WSL 终端在启动期间退出${seen.length > 0 ? `：${seen.slice(-600)}` : ''}`)
      }
      if (this.promptSeq > 0) {
        await delay(Math.min(this.promptQuietMs, 80))
        this.motd = this.scrollback.snapshot().text
        return
      }
      if (this.lastOutputAt > 0 && Date.now() - this.lastOutputAt >= this.idleSilenceMs) {
        this.motd = this.scrollback.snapshot().text
        return
      }
      if (Date.now() >= deadline) {
        const seen = this.scrollback.snapshot().text.trim()
        throw new Error(`WSL 终端启动超时（${this.startupTimeoutMs} ms）${seen.length > 0 ? `：${seen.slice(-600)}` : ''}`)
      }
      await delay(35)
    }
  }

  startSend(request) {
    if (this.closing) throw terminalError('WSL 终端正在关闭', 'SESSION_CLOSING')
    if (this.statusValue.kind === 'exited') throw terminalError('WSL 终端已退出', 'SESSION_EXITED')
    if (this.active !== undefined) throw terminalError('WSL 终端已有正在进行的输入', 'SEND_ACTIVE')
    if (request.signal?.aborted === true) throw abortError()

    const operation = new WslSendOperation(this.maxReadBytes, this.timeoutMs)
    this.active = operation
    if (request.signal !== undefined) {
      const onAbort = () => { operation.cancelRequested = true }
      operation.abortListener = onAbort
      request.signal.addEventListener('abort', onAbort, { once: true })
    }
    void this.runSend(operation, request)
    return {
      done: operation.done,
      readOutput: () => operation.readOutput(),
      cancel: () => this.cancelActive(operation),
    }
  }

  async runSend(operation, request) {
    try {
      const input = `${request.text}${request.submit ? '\r' : ''}`
      if (input.length > 0 && !operation.cancelRequested) await this.terminal.write(input)
      operation.writeFinished = true
      operation.writeFinishedAt = Date.now()
      while (this.active === operation && !operation.settled) {
        if (this.closing) {
          this.finishActive('session_exit')
          break
        }
        if (this.statusValue.kind === 'exited') {
          this.finishActive('session_exit')
          break
        }
        if (operation.cancelRequested && !operation.signalSent) {
          operation.signalSent = true
          try {
            await this.terminal.signalForeground('SIGINT')
          } catch (error) {
            operation.fail(error)
            break
          }
        }
        const now = Date.now()
        if (operation.promptSeen && now - this.lastOutputAt >= this.promptQuietMs
          && now - operation.writeFinishedAt >= 20) {
          this.finishActive('stdin_read')
          break
        }
        if (now - this.lastOutputAt >= this.idleSilenceMs) {
          this.finishActive('inferred_idle')
          break
        }
        if (now - operation.startedAt >= operation.timeoutMs) {
          this.finishActive('timeout')
          break
        }
        await delay(35)
      }
    } catch (error) {
      if (this.active === operation) this.active = undefined
      operation.fail(error)
    } finally {
      if (request.signal !== undefined && operation.abortListener !== undefined) {
        request.signal.removeEventListener('abort', operation.abortListener)
      }
      if (this.active === operation) this.active = undefined
    }
  }

  cancelActive(operation) {
    if (this.active !== operation || operation.settled) return false
    operation.cancelRequested = true
    return true
  }

  finishActive(waitReason) {
    const operation = this.active
    if (operation === undefined) return
    this.active = undefined
    operation.settle(waitReason, this.statusValue, this.scrollback.truncated)
  }

  failActive(error) {
    const operation = this.active
    if (operation === undefined) return
    this.active = undefined
    operation.fail(error)
  }

  read(request = {}) {
    const snapshot = this.scrollback.snapshot()
    const lines = snapshot.text.split('\n')
    const totalLines = snapshot.text.length === 0 ? 0 : lines.length
    const offset = request.offset ?? 0
    const count = request.count ?? 500
    if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('WSL 终端读取 offset 必须是非负安全整数')
    if (!Number.isSafeInteger(count) || count <= 0) throw new Error('WSL 终端读取 count 必须是正安全整数')
    if (offset >= totalLines) {
      return { text: '', totalLines, lineBegin: offset, lineEnd: offset, truncated: snapshot.truncated }
    }
    const end = totalLines - offset
    const start = Math.max(0, end - count)
    const bounded = utf8Tail(lines.slice(start, end).join('\n'), this.maxReadBytes)
    const returnedLines = bounded.text.length === 0 ? 0 : bounded.text.split('\n').length
    return {
      text: bounded.text,
      totalLines,
      lineBegin: offset,
      lineEnd: offset + returnedLines,
      truncated: snapshot.truncated || bounded.truncated,
    }
  }

  async signal(signal) {
    if (this.closing) throw terminalError('WSL 终端正在关闭', 'SESSION_CLOSING')
    if (this.statusValue.kind === 'exited') throw terminalError('WSL 终端已退出', 'SESSION_EXITED')
    const targetPgid = await this.terminal.signalForeground(signal)
    return { delivered: true, targetPgid }
  }

  status() {
    return this.statusValue
  }

  notifyClosed() {
    if (this.closedNotified) return
    this.closedNotified = true
    try { this.onClosed?.() } catch { /* panel bookkeeping must not block cleanup */ }
  }

  async close(reason) {
    this.closing = true
    if (this.closePromise !== undefined) return this.closePromise
    this.closePromise = (async () => {
      try {
        await this.terminal.terminate()
      } catch (error) {
        throw new Error(`WSL 终端清理失败（${reason}）：${error instanceof Error ? error.message : String(error)}`, { cause: error })
      }
      if (this.statusValue.kind === 'running') {
        this.statusValue = { kind: 'exited', exitCode: null, signal: null }
      }
      this.finishActive('session_exit')
      this.notifyClosed()
    })()
    return this.closePromise
  }

  onTerminalData = (chunk) => {
    const bytes = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk
    const data = this.decoder.decode(bytes, { stream: true })
    this.consumeData(data)
  }

  onTerminalEnd = () => {
    this.consumeData(this.decoder.decode())
    const flushed = this.sanitizer.flush()
    if (flushed.length > 0) {
      this.lastOutputAt = Date.now()
      this.scrollback.append(flushed)
      this.active?.append(flushed)
    }
    this.outputEnded.resolve()
  }

  onTerminalError = (error) => {
    this.outputEnded.resolve()
    this.onTransportFailure(error)
  }

  consumeData(data) {
    const sanitized = this.sanitizer.push(data)
    if (sanitized.text.length > 0) {
      this.lastOutputAt = Date.now()
      this.scrollback.append(sanitized.text)
      this.active?.append(sanitized.text)
    }
    if (sanitized.prompt) {
      this.lastOutputAt = Date.now()
      this.promptSeq += 1
      if (this.active?.writeFinished === true) this.active.promptSeen = true
    }
  }

  async onExit(outcome) {
    await this.outputEnded.promise
    if (this.transportFailure !== undefined) return
    this.statusValue = { kind: 'exited', exitCode: outcome?.exitCode ?? null, signal: outcome?.signal ?? null }
    this.finishActive('session_exit')
    this.notifyClosed()
  }

  onTransportFailure(error) {
    if (this.transportFailure !== undefined) return
    const failure = error instanceof Error ? error : new Error(String(error))
    this.transportFailure = failure
    this.statusValue = { kind: 'exited', exitCode: null, signal: null }
    this.failActive(failure)
    void this.terminal.terminate().catch(() => {})
    this.notifyClosed()
  }
}
