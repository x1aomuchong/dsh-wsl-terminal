/** Host-side WSL environment manager: selection, persistence, commands, and WSL file operations. */

import { existsSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  expandTilde,
  isWindowsAbsolute,
  normalizePosix,
  posixBasename,
  posixContains,
  windowsToWslPath,
  wslToWindowsPath,
} from './wsl-path.js'
import { listDistros, runWslCommand, runWslScript, shortFailure, WSL_EXE } from './wsl-process.js'
import { WslTerminalSession } from './terminal-session.js'

const STORAGE_UNIT = 'wsl_terminal'
const MAX_READ_FILE_BYTES = 2 * 1024 * 1024
const EXEC_TIMEOUT_MIN_MS = 1000
const EXEC_TIMEOUT_MAX_MS = 600000

const TOOL_NAMES = ['node', 'npm', 'pnpm', 'python3', 'git', 'gcc', 'make']

/** Initial shell environment written into the WSL distribution for persistent terminals. */
export const TERMINAL_RC = [
  '# Load the WSL user login environment so interactive terminals see the same toolchain paths as bash -lc.',
  'if [ -r /etc/profile ]; then . /etc/profile; fi',
  'if [ -r "$HOME/.bash_profile" ]; then . "$HOME/.bash_profile"; elif [ -r "$HOME/.bash_login" ]; then . "$HOME/.bash_login"; elif [ -r "$HOME/.profile" ]; then . "$HOME/.profile"; fi',
  'export TERM=dumb',
  'export NO_COLOR=1',
  'export PAGER=cat',
  'export GIT_PAGER=cat',
  'export HISTFILE=/dev/null',
  "export PS1='wsl> '",
  `export PROMPT_COMMAND='printf "\\033]133;D;%s\\007" "$?"'`,
  '',
].join('\n')

const FS_STAT_SCRIPT = [
  'set -e',
  'p=$1',
  'if [ ! -e "$p" ] && [ ! -L "$p" ]; then printf "DSH_MISSING\\n" >&2; exit 66; fi',
  'kind=$(stat -c "%F" -- "$p" 2>/dev/null || printf "unknown")',
  'size=$(stat -c "%s" -- "$p" 2>/dev/null || printf "0")',
  'mode=$(stat -c "%a" -- "$p" 2>/dev/null || printf "")',
  'mtime=$(stat -c "%Y" -- "$p" 2>/dev/null || printf "0")',
  'printf "%s\\n%s\\n%s\\n%s\\n" "$kind" "$size" "$mode" "$mtime"',
].join('\n')

const FS_READ_SCRIPT = [
  'set -e',
  'p=$1; max=$2',
  'if [ ! -f "$p" ]; then printf "DSH_NOT_FILE\\n" >&2; exit 21; fi',
  'size=$(stat -c "%s" -- "$p")',
  'if [ "$size" -gt "$max" ]; then printf "DSH_TOO_LARGE:%s\\n" "$size" >&2; exit 65; fi',
  'base64 -- "$p"',
].join('\n')

const FS_LIST_SCRIPT = [
  'set -e',
  'p=$1; depth=$2; lim=$3',
  'if [ ! -d "$p" ]; then printf "DSH_NOT_DIR\\n" >&2; exit 21; fi',
  'cd -- "$p"',
  'LC_ALL=C find . -mindepth 1 -maxdepth "$depth" -printf "%y\\t%P\\t%s\\n" 2>/dev/null | LC_ALL=C sort | head -n "$lim"',
].join('\n')

const PROBE_SCRIPT = [
  'printf "HOME=%s\\n" "$HOME"',
  'printf "USER=%s\\n" "${USER:-$(id -un 2>/dev/null)}"',
  'printf "KERNEL=%s\\n" "$(uname -r 2>/dev/null)"',
  `for c in ${TOOL_NAMES.join(' ')}; do`,
  '  p=$(command -v "$c" 2>/dev/null || true)',
  '  if [ -n "$p" ]; then printf "TOOL=%s|%s\\n" "$c" "$p"; fi',
  'done',
].join('\n')

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

function abortError() {
  return new DOMException('WSL operation aborted', 'AbortError')
}

function isAbort(error) {
  return error instanceof DOMException && error.name === 'AbortError'
}

function normalizeMode(value, fallback = 'windows') {
  return value === 'windows' || value === 'wsl' ? value : fallback
}

function clampInteger(value, fallback, min, max) {
  if (!Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(value)))
}

function normalizeConfig(config) {
  const source = config !== null && typeof config === 'object' ? config : {}
  return {
    mode: normalizeMode(source.mode, 'windows'),
    distro: typeof source.distro === 'string' ? source.distro.trim() : '',
    windowsRoot: typeof source.windowsRoot === 'string' ? source.windowsRoot.trim() : '',
    wslRoot: typeof source.wslRoot === 'string' ? source.wslRoot.trim() : '',
    maxOutputBytes: clampInteger(source.maxOutputBytes, 65536, 4096, 1024 * 1024),
    commandTimeoutMs: clampInteger(source.commandTimeoutMs, 120000, EXEC_TIMEOUT_MIN_MS, EXEC_TIMEOUT_MAX_MS),
    terminalTimeoutMs: clampInteger(source.terminalTimeoutMs, 30000, 5000, 600000),
    terminalIdleSilenceMs: clampInteger(source.terminalIdleSilenceMs, 2500, 300, 30000),
    terminalStartupTimeoutMs: clampInteger(source.terminalStartupTimeoutMs, 20000, 3000, 120000),
  }
}

/** Shared WSL environment state and operations. */
export class WslManager {
  /**
   * @param {object} ctx Host plugin context.
   * @param {object} [config] raw row configuration.
   */
  constructor(ctx, config = {}) {
    this.ctx = ctx
    this.config = normalizeConfig(config)
    this.state = {
      mode: this.config.mode,
      distro: this.config.distro,
      windowsRoot: this.config.windowsRoot,
      wslRoot: this.config.wslRoot || '~',
    }
    this.distros = []
    this.probe = null
    this.initError = null
    this.readyState = 'loading'
    this.listeners = new Set()
    this.updateChain = Promise.resolve()
    this.unit = null
    this.persistenceError = null
    this.rcPromises = new Map()
    this.terminalSessions = new Map()
    this.terminalSeq = 0
    this.subprocessService = undefined
    this.workspaceRegistry = undefined
    this.workspaceChain = Promise.resolve()
    this.workspaceInfo = null
    this.workspaceError = null
    this.disposed = false
    this.ready = this.initialize()
  }

  async initialize() {
    if (process.platform !== 'win32') {
      this.initError = 'WSL 仅在 Windows 上可用'
      this.probe = { available: false, error: this.initError }
      this.readyState = 'ready'
      this.emitChange()
      return
    }
    try {
      const persisted = await this.openStateUnit()
      const saved = persisted !== null && typeof persisted === 'object' ? persisted : null
      try {
        this.distros = await listDistros()
      } catch (error) {
        this.distros = []
        this.initError = messageOf(error)
      }

      // The session-driven mode follows each calling session's folder; this
      // configured root is for the workbench and agentless calls. DSH's
      // `workingDirectory.defaultDirectory` is often the internal profile
      // folder, so use the user's home as the friendlier first-run default.
      let windowsRoot = saved?.windowsRoot || this.config.windowsRoot || os.homedir()
      try {
        windowsRoot = this.normalizeWindowsRoot(windowsRoot)
        if (!statSync(windowsRoot).isDirectory()) throw new Error('不是目录')
      } catch {
        const fallbacks = [os.homedir(), process.cwd()]
        windowsRoot = fallbacks.find(candidate => typeof candidate === 'string' && existsSync(candidate)) || process.cwd()
        windowsRoot = this.normalizeWindowsRoot(windowsRoot)
      }

      let wslRoot = saved?.wslRoot || this.config.wslRoot || '~'
      let mode = normalizeMode(saved?.mode ?? this.config.mode, 'windows')
      let distro = String(saved?.distro || this.config.distro || '').trim()
      if (this.distros.length > 0) {
        if (!this.distros.includes(distro)) {
          distro = this.distros.includes(this.config.distro) ? this.config.distro : this.distros[0]
        }
      }
      this.state = { mode, distro, windowsRoot, wslRoot: String(wslRoot) }

      if (distro.length > 0) {
        this.probe = await this.probeDistro(distro)
      } else {
        this.probe = {
          available: false,
          error: this.initError || '未找到已安装的 WSL 发行版。请先运行 wsl --install -d Ubuntu。',
        }
      }
      if (this.probe?.available === true) {
        if (this.state.wslRoot.startsWith('~')) this.state.wslRoot = expandTilde(this.state.wslRoot, this.probe.home)
        this.initError = null
      } else {
        this.initError = this.probe?.error || this.initError || 'WSL 不可用'
      }
      if (this.workspaceRegistry !== undefined || this.ctx.get?.('workspaceRegistry') !== undefined) {
        await this.syncWorkspace()
      } else {
        this.workspaceError = '当前 DSH profile 未提供工作区服务'
      }
    } catch (error) {
      this.initError = messageOf(error)
      this.probe = { available: false, error: this.initError }
    } finally {
      this.readyState = 'ready'
      this.emitChange()
    }
  }

  isReady() {
    return this.readyState === 'ready'
  }

  /**
   * Subscribe to settings/probe changes (used to refresh the model guidance).
   * @param {() => void} listener change callback.
   * @returns {() => void} unsubscribe callback.
   */
  onChange(listener) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  emitChange() {
    for (const listener of [...this.listeners]) {
      try { listener() } catch { /* guidance refresh must not break state updates */ }
    }
  }

  async openStateUnit() {
    const storage = this.ctx.get?.('storage')
    const names = storage?.backend?.names?.() ?? []
    if (!Array.isArray(names) || names.length === 0) {
      this.persistenceError = '未找到 DSH 存储服务，设置仅在本次运行中保留'
      return null
    }
    const ordered = names.includes('json') ? ['json', ...names.filter(name => name !== 'json')] : [...names]
    let lastError
    for (const name of ordered) {
      try {
        const backend = storage.backend.get(name)
        if (backend?.kv?.open === undefined) continue
        const unit = await backend.kv.open({
          name: STORAGE_UNIT,
          version: 1,
          tables: ['records'],
          hasGlobal: true,
          layout: 'single',
        })
        const snapshot = await unit.loadAll()
        this.unit = unit
        this.persistenceError = null
        return snapshot.global
      } catch (error) {
        lastError = error
      }
    }
    this.persistenceError = lastError ? messageOf(lastError) : '未找到支持键值存储的 DSH 后端，设置仅在本次运行中保留'
    return null
  }

  async persistState(candidate) {
    if (this.unit === null) return false
    try {
      await this.unit.setGlobal({
        version: 1,
        mode: candidate.mode,
        distro: candidate.distro,
        windowsRoot: candidate.windowsRoot,
        wslRoot: candidate.wslRoot,
      })
      this.persistenceError = null
      return true
    } catch (error) {
      this.persistenceError = messageOf(error)
      throw new Error(`保存 WSL 设置失败：${this.persistenceError}`)
    }
  }

  normalizeWindowsRoot(input) {
    if (typeof input !== 'string') throw new Error('Windows 项目根目录必须是字符串')
    const trimmed = input.trim()
    if (trimmed.length === 0) throw new Error('Windows 项目根目录不能为空')
    if (!isWindowsAbsolute(trimmed)) throw new Error('Windows 项目根目录必须是绝对路径，例如 D:\\projects\\app')
    return path.win32.normalize(trimmed)
  }

  existingWindowsDir() {
    const candidates = [this.state.windowsRoot, process.cwd(), os.homedir()]
    for (const candidate of candidates) {
      if (typeof candidate !== 'string' || candidate.length === 0) continue
      try {
        if (statSync(candidate).isDirectory()) return candidate
      } catch { /* try the next existing directory */ }
    }
    return process.cwd()
  }

  resolveWslRoot() {
    const raw = String(this.state.wslRoot || '~')
    if (raw.startsWith('~')) {
      const home = this.probe?.home
      return home ? expandTilde(raw, home) : raw
    }
    return raw
  }

  effectiveRoots(agent) {
    const distro = this.state.distro
    const configuredWslRoot = this.resolveWslRoot()
    if (this.state.mode === 'wsl') {
      const linuxRoot = configuredWslRoot.startsWith('/') ? normalizePosix(configuredWslRoot) : configuredWslRoot
      return {
        mode: 'wsl',
        distro,
        linuxRoot,
        windowsRoot: this.state.windowsRoot,
        windowsView: linuxRoot.startsWith('/') ? wslToWindowsPath(linuxRoot, distro) : linuxRoot,
        wslRoot: configuredWslRoot,
      }
    }
    let windowsRoot = this.state.windowsRoot
    if (agent?.session !== undefined) {
      const workingDirectory = this.ctx.get?.('workingDirectory')
      if (workingDirectory?.get !== undefined) {
        try {
          const sessionDirectory = workingDirectory.get(agent.session)
          if (typeof sessionDirectory === 'string' && sessionDirectory.length > 0) windowsRoot = sessionDirectory
        } catch { /* keep the configured Windows root */ }
      }
    }
    let linuxRoot
    let linuxError
    try {
      linuxRoot = windowsToWslPath(windowsRoot, distro)
    } catch (error) {
      linuxRoot = ''
      linuxError = messageOf(error)
    }
    return {
      mode: 'windows',
      distro,
      linuxRoot,
      windowsRoot,
      windowsView: windowsRoot,
      wslRoot: configuredWslRoot,
      ...(linuxError === undefined ? {} : { linuxError }),
    }
  }

  resolveLinuxPath(input, baseLinux) {
    if (typeof input !== 'string') throw new Error('路径必须是字符串')
    const raw = input.trim()
    if (raw.length === 0) throw new Error('路径不能为空')
    if (isWindowsAbsolute(raw)) return windowsToWslPath(raw, this.state.distro)
    const expanded = expandTilde(raw, this.probe?.home)
    if (expanded.startsWith('/')) return normalizePosix(expanded)
    if (!baseLinux.startsWith('/')) throw new Error(`当前工具链根目录尚未解析为绝对 Linux 路径：${baseLinux}`)
    return normalizePosix(`${normalizePosix(baseLinux)}/${expanded}`)
  }

  requireDistro() {
    if (process.platform !== 'win32') throw new Error('WSL 仅在 Windows 上可用')
    if (this.state.distro.length === 0) {
      throw new Error(this.initError || '未找到已安装的 WSL 发行版。请先运行 wsl --install -d Ubuntu。')
    }
    if (this.distros.length > 0 && !this.distros.includes(this.state.distro)) {
      throw new Error(`WSL 发行版“${this.state.distro}”未安装。已安装：${this.distros.join('、')}`)
    }
    return this.state.distro
  }

  resolvePolicy(agent, parentToken) {
    const sandboxPolicy = this.ctx.get?.('sandboxPolicy')
    if (sandboxPolicy?.resolve === undefined) {
      return { mode: 'workspace-write', workspaceRoot: this.state.windowsRoot }
    }
    try {
      return sandboxPolicy.resolve({
        ...(agent?.session === undefined ? {} : { session: agent.session }),
        ...(parentToken === undefined ? {} : { parent: parentToken }),
      })
    } catch {
      return { mode: 'workspace-write', workspaceRoot: this.state.windowsRoot }
    }
  }

  async probeDistro(distro) {
    try {
      const result = await runWslScript(distro, PROBE_SCRIPT, {
        cwd: '/', timeoutMs: 20000, maxBytes: 16384, windowsCwd: this.existingWindowsDir(),
      })
      if (result.code !== 0) {
        return { available: false, probedAt: Date.now(), error: `无法访问 WSL 发行版“${distro}”：${shortFailure(result)}` }
      }
      let home = ''
      let user = ''
      let kernel = ''
      const tools = []
      for (const line of result.stdout.split(/\r?\n/)) {
        if (line.startsWith('HOME=')) home = line.slice(5).trim()
        else if (line.startsWith('USER=')) user = line.slice(5).trim()
        else if (line.startsWith('KERNEL=')) kernel = line.slice(7).trim()
        else if (line.startsWith('TOOL=')) {
          const [name, ...rest] = line.slice(5).split('|')
          const toolPath = rest.join('|').trim()
          if (name && toolPath) tools.push({ name, path: toolPath })
        }
      }
      if (home.length === 0) {
        return { available: false, probedAt: Date.now(), error: `无法读取 WSL 发行版“${distro}”的主目录` }
      }
      return { available: true, probedAt: Date.now(), kernel, user, home, tools }
    } catch (error) {
      return { available: false, probedAt: Date.now(), error: `无法访问 WSL 发行版“${distro}”：${messageOf(error)}` }
    }
  }

  async checkWslDir(distro, linuxPath, timeoutMs = 15000) {
    const result = await runWslScript(distro, 'if [ -d "$1" ]; then printf yes; else printf no; fi', {
      cwd: '/', args: [linuxPath], timeoutMs, maxBytes: 4096, windowsCwd: this.existingWindowsDir(),
    })
    if (result.code !== 0) {
      throw new Error(`无法检查 WSL 目录“${linuxPath}”：${shortFailure(result)}`)
    }
    return result.stdout.trim() === 'yes'
  }

  async refresh() {
    const run = async () => {
      await this.ready
      if (process.platform !== 'win32') {
        this.initError = 'WSL 仅在 Windows 上可用'
        this.probe = { available: false, error: this.initError }
        this.emitChange()
        return this.describe()
      }
      let changed = false
      try {
        const distros = await listDistros()
        this.distros = distros
        if (distros.length === 0) {
          this.initError = '未找到已安装的 WSL 发行版。请先运行 wsl --install -d Ubuntu。'
          this.probe = { available: false, error: this.initError }
        } else {
          let distro = this.state.distro
          if (!distros.includes(distro)) {
            distro = this.distros.includes(this.config.distro) ? this.config.distro : distros[0]
            this.state.distro = distro
            changed = true
          }
          this.probe = await this.probeDistro(distro)
          if (this.probe.available === true) {
            if (this.state.wslRoot.startsWith('~')) {
              const expanded = expandTilde(this.state.wslRoot, this.probe.home)
              if (expanded !== this.state.wslRoot) {
                this.state.wslRoot = expanded
                changed = true
              }
            }
            this.initError = null
          } else {
            this.initError = this.probe.error || 'WSL 不可用'
          }
        }
      } catch (error) {
        this.initError = messageOf(error)
        this.probe = { available: false, error: this.initError }
      }
      if (changed) await this.persistState(this.state).catch(() => {})
      await this.syncWorkspace()
      this.emitChange()
      return this.describe()
    }
    const pending = this.updateChain.then(run, run)
    this.updateChain = pending.catch(() => {})
    return pending
  }

  async updateSettings(patch) {
    const run = async () => {
      await this.ready
      if (process.platform !== 'win32') throw new Error('WSL 仅在 Windows 上可用')
      if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('设置必须是对象')
      const allowed = new Set(['mode', 'distro', 'windowsRoot', 'wslRoot'])
      for (const key of Object.keys(patch)) {
        if (!allowed.has(key)) throw new Error(`不支持的设置项：${key}`)
      }
      const previous = this.state
      const candidate = { ...previous }
      if ('mode' in patch) {
        if (patch.mode !== 'windows' && patch.mode !== 'wsl') throw new Error('工具链文件系统模式必须是 windows 或 wsl')
        candidate.mode = patch.mode
      }
      if ('windowsRoot' in patch) candidate.windowsRoot = patch.windowsRoot
      candidate.windowsRoot = this.normalizeWindowsRoot(candidate.windowsRoot)
      const windowsRootChanged = candidate.windowsRoot !== previous.windowsRoot
      try {
        if (!statSync(candidate.windowsRoot).isDirectory()) throw new Error('不是目录')
      } catch (error) {
        throw new Error(`Windows 项目根目录不存在或不是目录：${candidate.windowsRoot}（${messageOf(error)}）`)
      }

      if ('distro' in patch) candidate.distro = String(patch.distro ?? '').trim()
      const distroChanged = candidate.distro !== previous.distro
      let distros = this.distros
      if (distroChanged || distros.length === 0 || !distros.includes(previous.distro)) {
        try {
          distros = await listDistros()
        } catch (error) {
          throw new Error(`无法校验 WSL 发行版：${messageOf(error)}`)
        }
      }
      if (distros.length === 0) throw new Error('未找到已安装的 WSL 发行版。请先运行 wsl --install -d Ubuntu。')
      if (!distros.includes(candidate.distro)) {
        throw new Error(`WSL 发行版“${candidate.distro}”未安装。已安装：${distros.join('、')}`)
      }

      const probe = (!distroChanged && this.probe?.available === true)
        ? this.probe
        : await this.probeDistro(candidate.distro)
      if (probe.available !== true) throw new Error(probe.error || `无法访问 WSL 发行版“${candidate.distro}”`)

      if ('wslRoot' in patch) candidate.wslRoot = patch.wslRoot
      let wslRoot = expandTilde(String(candidate.wslRoot ?? '').trim(), probe.home)
      if (wslRoot.length === 0) throw new Error('WSL 项目根目录不能为空')
      if (!wslRoot.startsWith('/')) {
        throw new Error('WSL 项目根目录必须是绝对 Linux 路径，例如 /home/you/project 或 ~/project')
      }
      candidate.wslRoot = normalizePosix(wslRoot)
      const wslRootChanged = candidate.wslRoot !== previous.wslRoot
      if (distroChanged || wslRootChanged || String(previous.wslRoot).startsWith('~') || this.probe?.available !== true) {
        if (!await this.checkWslDir(candidate.distro, candidate.wslRoot)) {
          throw new Error(`WSL 目录不存在：${candidate.wslRoot}。请在 ${candidate.distro} 中先创建该目录。`)
        }
      }
      if (candidate.mode === 'windows' && (previous.mode !== 'windows' || windowsRootChanged || distroChanged)) {
        let mapped
        try {
          mapped = windowsToWslPath(candidate.windowsRoot, candidate.distro)
        } catch (error) {
          throw new Error(`Windows 根目录无法映射到 WSL：${messageOf(error)}`)
        }
        if (!await this.checkWslDir(candidate.distro, mapped)) {
          throw new Error(`WSL 中看不到该 Windows 目录：${mapped}。请确认 ${candidate.distro} 已启用 /mnt 自动挂载。`)
        }
      }

      await this.persistState(candidate)
      this.state = candidate
      this.distros = [...distros]
      this.probe = probe
      this.initError = null
      await this.syncWorkspace()
      this.emitChange()
      return this.describe()
    }
    const pending = this.updateChain.then(run, run)
    this.updateChain = pending.catch(() => {})
    return pending
  }

  async describe() {
    await this.ready
    const roots = this.effectiveRoots()
    const available = process.platform === 'win32'
      && this.state.distro.length > 0
      && this.probe?.available === true
      && (this.distros.length === 0 || this.distros.includes(this.state.distro))
    return {
      platformSupported: process.platform === 'win32',
      mode: this.state.mode,
      distro: this.state.distro,
      distros: [...this.distros],
      windowsRoot: this.state.windowsRoot,
      wslRoot: this.state.wslRoot,
      resolvedWslRoot: this.resolveWslRoot(),
      linuxRoot: roots.linuxRoot,
      windowsView: roots.windowsView,
      available,
      error: available ? null : (this.initError || this.probe?.error || 'WSL 不可用'),
      probedAt: this.probe?.probedAt ?? null,
      status: available ? {
        kernel: this.probe.kernel,
        user: this.probe.user,
        home: this.probe.home,
        tools: this.probe.tools,
      } : null,
      persisted: this.unit !== null && this.persistenceError === null,
      persistenceError: this.unit === null ? this.persistenceError : null,
      workspace: this.workspaceInfo,
      workspaceError: this.workspaceError,
      terminals: [...this.terminalSessions.values()].map(record => ({
        sessionId: record.sessionId,
        name: record.name ?? null,
        pid: record.pid ?? null,
        cwd: record.cwd,
        distro: record.distro,
        startedAt: record.startedAt,
      })),
    }
  }

  normalizeExecTimeout(value) {
    return clampInteger(value, this.config.commandTimeoutMs, EXEC_TIMEOUT_MIN_MS, EXEC_TIMEOUT_MAX_MS)
  }

  async runCommand({ command, cwd, timeoutMs, signal, agent, parentToken }) {
    await this.ready
    const distro = this.requireDistro()
    if (typeof command !== 'string' || command.trim().length === 0) throw new Error('命令不能为空')
    const policy = this.resolvePolicy(agent, parentToken)
    if (policy.mode === 'read-only') {
      throw new Error('当前会话的沙箱模式为只读，不能运行 WSL 命令。请先切换到工作区写入或完全访问模式。')
    }
    const roots = this.effectiveRoots(agent)
    if (!roots.linuxRoot.startsWith('/')) {
      throw new Error(roots.linuxError || `工具链根目录不可用：${roots.linuxRoot}`)
    }
    const requestedCwd = typeof cwd === 'string' && cwd.trim().length > 0
      ? this.resolveLinuxPath(cwd, roots.linuxRoot)
      : roots.linuxRoot
    const effectiveTimeout = this.normalizeExecTimeout(timeoutMs)
    const result = await runWslCommand(distro, command, {
      cwd: requestedCwd,
      timeoutMs: effectiveTimeout,
      signal,
      maxBytes: this.config.maxOutputBytes,
      windowsCwd: this.existingWindowsDir(),
    })
    if (result.aborted || signal?.aborted === true) throw abortError()
    if (result.error !== undefined && result.code === null) {
      throw new Error(`无法启动 WSL：${result.error}`)
    }
    const wslFailure = /E_UNEXPECTED|Catastrophic failure|灾难性故障/i.test(`${result.stdout}\n${result.stderr}`)
    return {
      ok: result.code === 0 && !result.timedOut,
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.code,
      timedOut: result.timedOut,
      truncated: result.truncated,
      durationMs: result.durationMs,
      cwd: requestedCwd,
      mode: this.state.mode,
      distro,
      sandboxMode: policy.mode,
      ...(wslFailure && result.code !== 0 ? { serviceError: true } : {}),
    }
  }

  assertWriteAllowed(agent, linuxPath, parentToken) {
    const policy = this.resolvePolicy(agent, parentToken)
    if (policy.mode === 'read-only') {
      throw new Error('当前会话的沙箱模式为只读，不能写入 WSL 文件。请先切换到工作区写入或完全访问模式。')
    }
    if (policy.mode === 'danger-full-access') return policy.mode
    const roots = this.effectiveRoots(agent)
    if (!roots.linuxRoot.startsWith('/')) {
      throw new Error(roots.linuxError || `工具链根目录不可用：${roots.linuxRoot}`)
    }
    const allowed = [roots.linuxRoot, '/tmp']
    for (const extra of policy.additionalWritableRoots ?? []) {
      try {
        allowed.push(isWindowsAbsolute(extra) ? windowsToWslPath(extra, this.state.distro) : normalizePosix(extra))
      } catch { /* ignore an unusable extra root */ }
    }
    if (!allowed.some(root => posixContains(root, linuxPath))) {
      throw new Error(`路径 ${linuxPath} 不在当前工作区写入范围内（${allowed.join('、')}）。切换到完全访问模式或使用工作区内路径。`)
    }
    return policy.mode
  }

  fsError(result, linuxPath) {
    if (result.aborted) return abortError()
    if (result.timedOut) return new Error(`WSL 文件操作超时：${linuxPath}`)
    const text = `${result.stderr}\n${result.stdout}`
    if (text.includes('DSH_MISSING')) return new Error(`路径不存在：${linuxPath}`)
    if (text.includes('DSH_NOT_FILE')) return new Error(`不是普通文件：${linuxPath}`)
    if (text.includes('DSH_NOT_DIR')) return new Error(`不是目录：${linuxPath}`)
    const tooLarge = text.match(/DSH_TOO_LARGE:(\d+)/)
    if (tooLarge !== null) {
      return new Error(`文件过大（${tooLarge[1]} 字节），wsl_fs 读取上限为 ${MAX_READ_FILE_BYTES} 字节（2 MiB）。可改用 wsl_exec 处理。`)
    }
    return new Error(`WSL 文件操作失败（${linuxPath}）：${shortFailure(result)}`)
  }

  async fsStat(linuxPath, { signal } = {}) {
    const distro = this.requireDistro()
    const result = await runWslScript(distro, FS_STAT_SCRIPT, {
      cwd: '/', args: [linuxPath], timeoutMs: 15000, signal, maxBytes: 8192, windowsCwd: this.existingWindowsDir(),
    })
    if (result.code !== 0) throw this.fsError(result, linuxPath)
    const [kind = 'unknown', size = '0', mode = '', mtime = '0'] = result.stdout.split(/\r?\n/)
    return {
      path: linuxPath,
      kind: kind.trim(),
      size: Number(size) || 0,
      mode: mode.trim(),
      modifiedAt: (Number(mtime) || 0) * 1000,
    }
  }

  async fsList(linuxPath, { depth = 2, limit = 200, signal } = {}) {
    const distro = this.requireDistro()
    const effectiveDepth = clampInteger(depth, 2, 1, 5)
    const effectiveLimit = clampInteger(limit, 200, 1, 500)
    const result = await runWslScript(distro, FS_LIST_SCRIPT, {
      cwd: '/', args: [linuxPath, String(effectiveDepth), String(effectiveLimit + 1)], timeoutMs: 20000, signal,
      maxBytes: 262144, windowsCwd: this.existingWindowsDir(),
    })
    if (result.code !== 0) throw this.fsError(result, linuxPath)
    const entries = []
    for (const line of result.stdout.split(/\r?\n/)) {
      if (line.length === 0) continue
      const [typeCode, entryPath, sizeText] = line.split('\t')
      if (entryPath === undefined) continue
      entries.push({
        path: entryPath,
        type: typeCode === 'd' ? 'dir' : typeCode === 'l' ? 'link' : typeCode === 'f' ? 'file' : 'other',
        size: Number(sizeText) || 0,
      })
    }
    const truncated = entries.length > effectiveLimit || result.truncated
    return { path: linuxPath, entries: entries.slice(0, effectiveLimit), truncated, depth: effectiveDepth }
  }

  async fsReadFile(linuxPath, { signal } = {}) {
    const distro = this.requireDistro()
    const result = await runWslScript(distro, FS_READ_SCRIPT, {
      cwd: '/', args: [linuxPath, String(MAX_READ_FILE_BYTES)], timeoutMs: 30000, signal,
      maxBytes: MAX_READ_FILE_BYTES * 2 + 4096, windowsCwd: this.existingWindowsDir(),
    })
    if (result.code !== 0) throw this.fsError(result, linuxPath)
    const base64 = result.stdout.replace(/\s+/g, '')
    let bytes
    try {
      bytes = Buffer.from(base64, 'base64')
    } catch {
      throw new Error(`无法解码 WSL 文件内容：${linuxPath}`)
    }
    if (bytes.includes(0)) throw new Error(`二进制文件不能由 wsl_fs 读取：${linuxPath}。可改用 wsl_exec 处理。`)
    return { text: bytes.toString('utf8'), bytes: bytes.length }
  }

  async fsRead(linuxPath, { startLine, limit, signal } = {}) {
    const { text, bytes } = await this.fsReadFile(linuxPath, { signal })
    let lines = text.split('\n')
    if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
    const totalLines = lines.length
    const start = clampInteger(startLine, 1, 1, Math.max(1, totalLines + 1))
    const count = clampInteger(limit, 400, 1, 2000)
    const end = Math.min(totalLines, start - 1 + count)
    const content = totalLines === 0 ? '' : lines.slice(start - 1, end).join('\n')
    return {
      content,
      totalLines,
      startLine: totalLines === 0 ? 0 : start,
      endLine: totalLines === 0 ? 0 : end,
      truncated: end < totalLines,
      bytes,
    }
  }

  async fsWrite(linuxPath, content, { agent, parentToken, signal } = {}) {
    const distro = this.requireDistro()
    if (typeof content !== 'string') throw new Error('content 必须是字符串')
    const sandboxMode = this.assertWriteAllowed(agent, linuxPath, parentToken)
    const result = await runWslScript(distro, 'set -e; d=$(dirname -- "$1"); mkdir -p -- "$d"; cat > "$1"', {
      cwd: '/', args: [linuxPath], stdin: content, timeoutMs: 30000, signal, maxBytes: 16384,
      windowsCwd: this.existingWindowsDir(),
    })
    if (result.code !== 0) throw this.fsError(result, linuxPath)
    return { bytes: Buffer.byteLength(content), sandboxMode }
  }

  async fsMkdir(linuxPath, { agent, parentToken, signal } = {}) {
    const distro = this.requireDistro()
    const sandboxMode = this.assertWriteAllowed(agent, linuxPath, parentToken)
    const result = await runWslScript(distro, 'set -e; mkdir -p -- "$1"', {
      cwd: '/', args: [linuxPath], timeoutMs: 15000, signal, maxBytes: 16384, windowsCwd: this.existingWindowsDir(),
    })
    if (result.code !== 0) throw this.fsError(result, linuxPath)
    return { sandboxMode }
  }

  async fsEdit(linuxPath, { oldString, newString, replaceAll = false, agent, parentToken, signal } = {}) {
    const distro = this.requireDistro()
    if (typeof oldString !== 'string' || oldString.length === 0) throw new Error('old_string 必须是非空字符串')
    if (typeof newString !== 'string') throw new Error('new_string 必须是字符串')
    const sandboxMode = this.assertWriteAllowed(agent, linuxPath, parentToken)
    const { text } = await this.fsReadFile(linuxPath, { signal })
    const occurrences = text.split(oldString).length - 1
    if (occurrences === 0) throw new Error(`未找到要替换的文本：${linuxPath}`)
    if (!replaceAll && occurrences > 1) {
      throw new Error(`要替换的文本在 ${linuxPath} 中出现 ${occurrences} 次；请提供更长的唯一片段，或设置 replace_all=true。`)
    }
    let next
    if (replaceAll) {
      next = text.split(oldString).join(newString)
    } else {
      const at = text.indexOf(oldString)
      next = text.slice(0, at) + newString + text.slice(at + oldString.length)
    }
    const result = await runWslScript(distro, 'set -e; cat > "$1"', {
      cwd: '/', args: [linuxPath], stdin: next, timeoutMs: 30000, signal, maxBytes: 16384,
      windowsCwd: this.existingWindowsDir(),
    })
    if (result.code !== 0) throw this.fsError(result, linuxPath)
    return { replacements: replaceAll ? occurrences : 1, bytes: Buffer.byteLength(next), sandboxMode }
  }

  async ensureTerminalRc(distro) {
    if (this.rcPromises.has(distro)) return this.rcPromises.get(distro)
    const pending = (async () => {
      const rcPath = '/tmp/dsh-wsl-terminal-rc-v2.sh'
      const result = await runWslScript(distro, 'set -e; umask 077; cat > "$1"', {
        cwd: '/', args: [rcPath], stdin: TERMINAL_RC, timeoutMs: 15000, maxBytes: 16384,
        windowsCwd: this.existingWindowsDir(),
      })
      if (result.code !== 0) throw new Error(`无法准备 WSL 终端启动环境：${shortFailure(result)}`)
      return rcPath
    })().catch((error) => {
      this.rcPromises.delete(distro)
      throw error
    })
    this.rcPromises.set(distro, pending)
    return pending
  }

  addTerminal(record) {
    this.terminalSessions.set(record.sessionId, record)
  }

  removeTerminal(sessionId) {
    this.terminalSessions.delete(sessionId)
  }

  setSubprocess(service) {
    this.subprocessService = service
  }

  setWorkspaceRegistry(registry) {
    if (registry?.create === undefined) return
    this.workspaceRegistry = registry
    void this.syncWorkspace()
  }

  workspaceTarget() {
    const roots = this.effectiveRoots()
    if (this.state.mode === 'wsl') {
      if (!roots.windowsView || roots.windowsView === roots.linuxRoot) {
        throw new Error(`WSL 工作区路径尚未解析：${roots.linuxRoot}`)
      }
      const leaf = roots.linuxRoot.startsWith('/') ? posixBasename(roots.linuxRoot) : ''
      return {
        path: roots.windowsView,
        title: leaf && leaf !== '/' ? `WSL · ${leaf}` : 'WSL',
      }
    }
    return { path: this.state.windowsRoot, title: undefined }
  }

  /**
   * Keep one DSH Workspace in sync with the active toolchain root. WSL roots
   * are registered through their `\\wsl.localhost\<distro>\...` Windows view,
   * so DSH's own workspace list and new Sessions can live on the WSL project.
   * Failures are surfaced to the panel without rolling back a saved mode.
   * @returns {Promise<{workspaceId: string, title: string, path: string, mode: string} | null>} workspace info.
   */
  async syncWorkspace() {
    const run = async () => {
      const registry = this.workspaceRegistry ?? this.ctx.get?.('workspaceRegistry')
      if (registry?.create === undefined) {
        this.workspaceInfo = null
        this.workspaceError = '当前 DSH profile 未提供工作区服务'
        return null
      }
      try {
        const target = this.workspaceTarget()
        const workspace = target.title === undefined
          ? await registry.create(target.path)
          : await registry.create(target.path, target.title)
        let workspacePath = target.path
        try {
          workspacePath = registry.environments?.mainDirectory?.(workspace.defaultEnvironmentId) ?? target.path
        } catch { /* keep the requested path when the environment lookup is unavailable */ }
        this.workspaceInfo = {
          workspaceId: workspace.id,
          title: workspace.title,
          path: workspacePath,
          mode: this.state.mode,
        }
        this.workspaceError = null
        return this.workspaceInfo
      } catch (error) {
        this.workspaceInfo = null
        this.workspaceError = messageOf(error)
        return null
      }
    }
    const pending = this.workspaceChain.then(run, run)
    this.workspaceChain = pending.catch(() => {})
    return pending
  }

  getSubprocess() {
    const direct = this.ctx.get?.('subprocess')
    if (direct?.spawnTerminal !== undefined) return direct
    return this.subprocessService?.spawnTerminal !== undefined ? this.subprocessService : undefined
  }

  ownedTerminal(owner, sessionId) {
    if (owner?.id === undefined) throw new Error('WSL 终端操作需要代理身份')
    if (typeof sessionId !== 'string' || sessionId.length === 0) throw new Error('session_id 不能为空')
    const record = this.terminalSessions.get(sessionId)
    if (record?.session === undefined) throw new Error(`未找到 WSL 终端会话：${sessionId}`)
    if (record.ownerId !== owner.id) throw new Error('该 WSL 终端会话属于另一个代理，无法访问。')
    return record
  }

  async openTerminal({ owner, name, cwd, signal } = {}) {
    await this.ready
    if (owner?.id === undefined) throw new Error('WSL 终端操作需要代理身份')
    const distro = this.requireDistro()
    const policy = this.resolvePolicy(owner)
    if (policy.mode === 'read-only') {
      throw new Error('当前会话的沙箱模式为只读，不能打开 WSL 终端。请先切换到工作区写入或完全访问模式。')
    }
    const subprocess = this.getSubprocess()
    if (subprocess === undefined) {
      throw new Error('当前 DSH 组合未提供 subprocess 服务，无法打开持久 WSL 终端；仍可使用 wsl_exec 运行命令。')
    }
    const roots = this.effectiveRoots(owner)
    if (!roots.linuxRoot.startsWith('/')) throw new Error(roots.linuxError || `WSL 终端根目录不可用：${roots.linuxRoot}`)
    const linuxCwd = typeof cwd === 'string' && cwd.trim().length > 0
      ? this.resolveLinuxPath(cwd, roots.linuxRoot)
      : roots.linuxRoot
    if (!await this.checkWslDir(distro, linuxCwd)) throw new Error(`WSL 终端工作目录不存在：${linuxCwd}`)
    const rcPath = await this.ensureTerminalRc(distro)
    if (signal?.aborted === true) throw abortError()
    const terminal = await subprocess.spawnTerminal({
      argv: [WSL_EXE, '-d', distro, '--cd', linuxCwd, '-e', 'bash', '--noprofile', '--rcfile', rcPath, '-i'],
      cwd: this.existingWindowsDir(),
      env: { WSL_UTF8: '1' },
      rows: 32,
      cols: 140,
      terminalType: 'dumb',
      graceMs: 3000,
      signal,
    })
    const sessionId = `wsl-${++this.terminalSeq}`
    let session
    try {
      session = new WslTerminalSession(terminal, {
        maxReadBytes: Math.max(4096, Math.min(this.config.maxOutputBytes, 262144)),
        scrollbackMaxBytes: 1024 * 1024,
        scrollbackLines: 2500,
        idleSilenceMs: this.config.terminalIdleSilenceMs,
        timeoutMs: this.config.terminalTimeoutMs,
        startupTimeoutMs: this.config.terminalStartupTimeoutMs,
        promptQuietMs: 90,
        onClosed: () => { this.removeTerminal(sessionId) },
      })
    } catch (error) {
      await terminal.terminate().catch(() => {})
      throw error
    }
    try {
      await session.initialize(signal)
    } catch (error) {
      try {
        await session.close('startup failed')
      } catch (cleanupError) {
        throw new Error(`WSL 终端启动失败：${messageOf(error)}；清理失败：${messageOf(cleanupError)}`, { cause: cleanupError })
      }
      throw error
    }
    const displayName = typeof name === 'string' && name.trim().length > 0 ? name.trim().slice(0, 80) : sessionId
    const motd = policy.mode === 'workspace-write'
      ? `[note] This WSL terminal runs with the Linux user's permissions outside DSH's Windows sandbox.\n${session.motd}`
      : session.motd
    this.addTerminal({
      sessionId,
      name: displayName,
      pid: session.pid,
      cwd: linuxCwd,
      distro,
      startedAt: Date.now(),
      ownerId: owner.id,
      sandboxMode: policy.mode,
      session,
    })
    return {
      sessionId,
      name: displayName,
      type: 'wsl',
      pid: session.pid,
      status: session.status(),
      control: 'agent',
      motd,
      cwd: linuxCwd,
      distro,
      sandboxMode: policy.mode,
    }
  }

  async sendTerminal(owner, sessionId, { text, submit = true, signal } = {}) {
    const record = this.ownedTerminal(owner, sessionId)
    if (typeof text !== 'string') throw new Error('text 必须是字符串')
    const operation = record.session.startSend({ text, submit: submit !== false, ...(signal === undefined ? {} : { signal }) })
    const onAbort = () => { try { operation.cancel() } catch { /* send already settled */ } }
    if (signal?.aborted === true) {
      onAbort()
      throw abortError()
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    try {
      const result = await operation.done
      if (signal?.aborted === true) throw abortError()
      return { ...result, sessionId, name: record.name, cwd: record.cwd }
    } finally {
      signal?.removeEventListener('abort', onAbort)
    }
  }

  readTerminal(owner, sessionId, request = {}) {
    const record = this.ownedTerminal(owner, sessionId)
    return { ...record.session.read(request), sessionId, name: record.name, cwd: record.cwd }
  }

  async signalTerminal(owner, sessionId, signalName) {
    const record = this.ownedTerminal(owner, sessionId)
    const result = await record.session.signal(signalName)
    return { ...result, sessionId, name: record.name }
  }

  async closeTerminal(owner, sessionId) {
    const record = this.ownedTerminal(owner, sessionId)
    await record.session.close('agent request')
    this.removeTerminal(sessionId)
    return { sessionId, name: record.name }
  }

  listTerminals(owner) {
    if (owner?.id === undefined) throw new Error('WSL 终端操作需要代理身份')
    const rows = []
    for (const record of this.terminalSessions.values()) {
      if (record.session === undefined || record.ownerId !== owner.id) continue
      rows.push({
        sessionId: record.sessionId,
        name: record.name,
        type: 'wsl',
        pid: record.pid,
        status: record.session.status(),
        control: 'agent',
        cwd: record.cwd,
        distro: record.distro,
      })
    }
    return rows
  }

  async dispose() {
    if (this.disposed) return
    this.disposed = true
    this.listeners.clear()
    const owned = [...this.terminalSessions.values()]
    this.terminalSessions.clear()
    await Promise.allSettled(owned.map(record => record.session?.close('plugin unload')))
    const unit = this.unit
    this.unit = null
    if (unit !== null) {
      try { await unit.close() } catch { /* DSH owns backend shutdown */ }
    }
  }
}

export { isAbort }
