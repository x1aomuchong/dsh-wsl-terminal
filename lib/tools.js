/** Model-facing WSL environment, command, and file tools. */

const TEXT_OUTPUT = {
  schema: {
    type: 'object',
    properties: { text: { type: 'string' } },
    required: ['text'],
    additionalProperties: false,
  },
  render: (_args, value) => [{ type: 'text', text: String(value?.text ?? '') }],
}

function objectArgs(args) {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) throw new Error('参数必须是对象')
  return args
}

function trimmed(value, name, required = true) {
  if (value === undefined && !required) return undefined
  if (typeof value !== 'string') throw new Error(`${name} 必须是字符串`)
  const result = value.trim()
  if (required && result.length === 0) throw new Error(`${name} 不能为空`)
  return result
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
}

function truncate(text, length) {
  return text.length <= length ? text : `${text.slice(0, length - 1)}…`
}

function formatEnvironment(state, prefix = '') {
  const lines = []
  if (prefix.length > 0) lines.push(prefix)
  lines.push(`WSL: ${state.available ? 'available' : 'unavailable'} | distro: ${state.distro || '(none)'}`)
  lines.push(`Toolchain mode: ${state.mode === 'windows' ? 'windows filesystem' : 'wsl filesystem'}`)
  lines.push(`Linux root (WSL view): ${state.linuxRoot || '(unresolved)'}`)
  lines.push(`Windows view of root: ${state.windowsView || '(unresolved)'}`)
  lines.push(`Configured Windows root: ${state.windowsRoot}`)
  lines.push(`Configured WSL root: ${state.wslRoot}`)
  if (state.mode === 'windows') {
    lines.push('Agent default cwd in windows mode follows the calling session\'s Windows working directory, mapped under /mnt/<drive>; the configured Windows root applies to the panel console and to calls without a session.')
  } else {
    lines.push('Agent default cwd in wsl mode is the configured WSL root.')
  }
  if (state.status !== null) {
    lines.push(`Kernel: ${state.status.kernel || 'unknown'} | WSL user: ${state.status.user || 'unknown'} | home: ${state.status.home}`)
    const names = state.status.tools.map(tool => tool.name)
    const missing = ['node', 'npm', 'pnpm', 'python3', 'git', 'gcc', 'make'].filter(name => !names.includes(name))
    lines.push(`Linux tools found: ${names.length > 0 ? names.join(', ') : '(none)'}${missing.length > 0 ? ` | not found: ${missing.join(', ')}` : ''}`)
  }
  if (!state.available) lines.push(`Unavailable reason: ${state.error || 'unknown'}`)
  if (state.workspace) lines.push(`DSH workspace: ${state.workspace.title} | ${state.workspace.path} | id: ${state.workspace.workspaceId}`)
  else if (state.workspaceError) lines.push(`DSH workspace sync unavailable: ${state.workspaceError}`)
  lines.push(`Settings persisted: ${state.persisted ? 'yes' : 'no'} | Active WSL terminals: ${state.terminals.length}`)
  return lines.join('\n')
}

function formatExecResult(result) {
  const lines = []
  lines.push(`[wsl ${result.distro} | mode=${result.mode} | sandbox=${result.sandboxMode} | cwd=${result.cwd}]`)
  if (result.stdout.length > 0) lines.push(result.stdout.replace(/\n+$/, ''))
  if (result.stderr.length > 0) {
    if (result.stdout.length > 0) lines.push('--- stderr ---')
    lines.push(result.stderr.replace(/\n+$/, ''))
  }
  if (result.stdout.length === 0 && result.stderr.length === 0) lines.push('(no output)')
  if (result.truncated) lines.push('[output truncated; tail retained]')
  if (result.timedOut) lines.push(`[command timed out after ${result.durationMs} ms]`)
  else lines.push(`[exit code: ${result.exitCode ?? 'none'} | ${result.durationMs} ms]`)
  if (result.serviceError === true) {
    lines.push('[hint] The WSL service returned an unexpected failure. Ask the user to run "wsl --shutdown" and retry.')
  }
  return lines.join('\n')
}

/**
 * Register the WSL environment, command, file, and terminal tools on the Host tool registry.
 * @param {object} ctx Host plugin context with `tools`.
 * @param {import('./manager.js').WslManager} manager shared WSL manager.
 */
export function registerTools(ctx, manager) {
  ctx.tools.register({
    name: 'wsl_environment',
    description: "Inspect or change the Windows-side DSH WSL toolchain environment shared with the user's WSL Terminal panel. "
      + "'get' reports filesystem mode, distribution, roots, availability, Linux tools, and active WSL terminals. "
      + "'set' validates and persists any of mode ('windows' keeps project files on the Windows filesystem while Linux tools reach them through /mnt/<drive>; 'wsl' keeps project files inside the WSL filesystem), "
      + "distro, windows_root, or wsl_root. Changes are global to this DSH profile and update the guidance for later turns; "
      + 'prefer leaving the selection to the user unless they ask you to change it.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['get', 'set'], description: "Use 'get' to inspect or 'set' to change the shared WSL environment." },
        mode: { type: 'string', enum: ['windows', 'wsl'], description: "Toolchain filesystem mode for 'set'." },
        distro: { type: 'string', description: "Installed WSL distribution name for 'set'." },
        windows_root: { type: 'string', description: "Absolute Windows project root for 'set', such as D:\\projects\\app." },
        wsl_root: { type: 'string', description: "Absolute Linux project root inside WSL (or a ~ path) for 'set', such as /home/you/app or ~/app." },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: TEXT_OUTPUT,
    host: 'independent',
    presentCall: (args) => {
      const action = args?.action === 'set' ? 'Change' : 'Inspect'
      return { card: 'generic', title: `${action} WSL environment`, kind: args?.action === 'set' ? 'execute' : 'read' }
    },
    async execute(rawArgs) {
      const args = objectArgs(rawArgs)
      if (args.action !== 'get' && args.action !== 'set') throw new Error("action 必须是 'get' 或 'set'")
      if (args.action === 'get') {
        const state = await manager.describe()
        return { text: formatEnvironment(state) }
      }
      const patch = {}
      if (args.mode !== undefined) {
        if (args.mode !== 'windows' && args.mode !== 'wsl') throw new Error("mode 必须是 'windows' 或 'wsl'")
        patch.mode = args.mode
      }
      if (args.distro !== undefined) patch.distro = trimmed(args.distro, 'distro')
      if (args.windows_root !== undefined) patch.windowsRoot = trimmed(args.windows_root, 'windows_root')
      if (args.wsl_root !== undefined) patch.wslRoot = trimmed(args.wsl_root, 'wsl_root')
      if (Object.keys(patch).length === 0) throw new Error('至少提供 mode、distro、windows_root、wsl_root 中的一项')
      const state = await manager.updateSettings(patch)
      return { text: formatEnvironment(state, 'WSL environment updated and persisted.') }
    },
  })

  ctx.tools.register({
    name: 'wsl_exec',
    description: 'Run one Linux bash command through WSL (bash -lc) from Windows-side DSH and return stdout, stderr, exit code, duration, and truncation. '
      + "By default the working directory follows the calling session's Windows folder mapped into WSL in windows mode, or the configured WSL root in wsl mode. "
      + 'cwd may be an absolute Linux path, a Windows path, or a path relative to that default. '
      + "Use wsl_fs for file edits and wsl_terminal {action:'open'} for an interactive persistent WSL shell. "
      + 'WSL commands run with the Linux user\'s permissions outside DSH\'s Windows sandbox; read-only sessions are refused. '
      + 'Output is capped and tail-truncated; set timeout_ms for long builds (up to 600000 ms).',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Linux bash command line to run in WSL.' },
        cwd: { type: 'string', description: 'Optional Linux or Windows working directory; relative paths resolve against the active toolchain root.' },
        timeout_ms: { type: 'integer', minimum: 1000, maximum: 600000, description: 'Optional command timeout in milliseconds.' },
      },
      required: ['command'],
      additionalProperties: false,
    },
    output: TEXT_OUTPUT,
    host: 'independent',
    presentCall: (args) => ({ card: 'generic', title: `Run in WSL: ${truncate(String(args?.command ?? ''), 72)}`, kind: 'execute' }),
    async execute(rawArgs, exec) {
      const args = objectArgs(rawArgs)
      const command = trimmed(args.command, 'command')
      const cwd = trimmed(args.cwd, 'cwd', false)
      let timeoutMs
      if (args.timeout_ms !== undefined) {
        if (!Number.isFinite(args.timeout_ms)) throw new Error('timeout_ms 必须是数字')
        timeoutMs = args.timeout_ms
      }
      const result = await manager.runCommand({
        command,
        cwd,
        timeoutMs,
        signal: exec.signal,
        agent: exec.agent,
        parentToken: exec.parent?.token,
      })
      return { text: formatExecResult(result) }
    },
  })

  ctx.tools.register({
    name: 'wsl_fs',
    description: "Read, write, edit, list, stat, or create directories through WSL in the Linux filesystem or mounted Windows drives. "
      + "Relative paths resolve against the active toolchain root: the calling session's Windows folder mapped under /mnt in windows mode, or the configured WSL root in wsl mode. "
      + "Use wsl_fs in wsl mode because Windows-native file tools cannot address Linux project paths. "
      + "'write' creates parent directories; 'edit' replaces exact text (the match must be unique unless replace_all is true); 'read' returns numbered lines for start_line/limit. "
      + 'Writes, edits, and mkdir require a non-read-only session and stay inside the active workspace root (plus /tmp) in workspace-write mode. Linux tools follow symlinks, so symlink targets are not confined by the lexical root check.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'read', 'write', 'edit', 'stat', 'mkdir'], description: 'File operation to perform.' },
        path: { type: 'string', description: 'Linux path, Windows path, or path relative to the active toolchain root.' },
        content: { type: 'string', description: "Complete UTF-8 content for action 'write'." },
        old_string: { type: 'string', description: "Exact existing text to replace for action 'edit'." },
        new_string: { type: 'string', description: "Replacement text for action 'edit'." },
        replace_all: { type: 'boolean', description: "For 'edit': replace every occurrence instead of requiring a unique match." },
        start_line: { type: 'integer', minimum: 1, description: "First 1-based line for action 'read' (default 1)." },
        limit: { type: 'integer', minimum: 1, maximum: 2000, description: "Line count for 'read' (default 400) or entry count for 'list' (default 200)." },
        depth: { type: 'integer', minimum: 1, maximum: 4, description: "Directory depth for 'list' (default 2)." },
      },
      required: ['action', 'path'],
      additionalProperties: false,
    },
    output: TEXT_OUTPUT,
    host: 'independent',
    presentCall: (args) => {
      const action = typeof args?.action === 'string' ? args.action : 'file'
      return {
        card: 'generic',
        title: `WSL ${action}: ${truncate(String(args?.path ?? ''), 70)}`,
        kind: action === 'write' || action === 'edit' || action === 'mkdir' ? 'edit' : 'read',
      }
    },
    async execute(rawArgs, exec) {
      const args = objectArgs(rawArgs)
      const action = args.action
      if (!['list', 'read', 'write', 'edit', 'stat', 'mkdir'].includes(action)) throw new Error('不支持的 wsl_fs action')
      const inputPath = trimmed(args.path, 'path')
      const roots = manager.effectiveRoots(exec.agent)
      const linuxPath = manager.resolveLinuxPath(inputPath, roots.linuxRoot)
      const signal = exec.signal
      const parentToken = exec.parent?.token

      if (action === 'stat') {
        const info = await manager.fsStat(linuxPath, { signal })
        return {
          text: [
            `[wsl_fs stat] ${linuxPath}`,
            `Type: ${info.kind}`,
            `Size: ${info.size} bytes (${formatBytes(info.size)})`,
            `Mode: ${info.mode || 'unknown'}`,
            `Modified: ${info.modifiedAt > 0 ? new Date(info.modifiedAt).toISOString() : 'unknown'}`,
          ].join('\n'),
        }
      }
      if (action === 'list') {
        if (args.depth !== undefined && (!Number.isFinite(args.depth) || args.depth < 1 || args.depth > 4)) {
          throw new Error('depth 必须是 1 到 4 之间的整数')
        }
        if (args.limit !== undefined && (!Number.isFinite(args.limit) || args.limit < 1 || args.limit > 500)) {
          throw new Error('limit 必须是 1 到 500 之间的整数')
        }
        const result = await manager.fsList(linuxPath, { depth: args.depth ?? 2, limit: args.limit ?? 200, signal })
        const lines = [`[wsl_fs list] ${linuxPath} (${result.entries.length} entries, depth ${result.depth})`]
        if (result.entries.length === 0) lines.push('(empty directory)')
        for (const entry of result.entries) {
          const marker = entry.type === 'dir' ? 'd' : entry.type === 'link' ? 'l' : entry.type === 'file' ? '-' : '?'
          const suffix = entry.type === 'dir' ? '/' : ''
          const size = entry.type === 'file' ? ` (${formatBytes(entry.size)})` : ''
          lines.push(`${marker} ${entry.path}${suffix}${size}`)
        }
        if (result.truncated) lines.push('[listing truncated; narrow the path, lower depth, or raise limit]')
        return { text: lines.join('\n') }
      }
      if (action === 'read') {
        if (args.start_line !== undefined && (!Number.isFinite(args.start_line) || args.start_line < 1)) {
          throw new Error('start_line 必须是不小于 1 的整数')
        }
        if (args.limit !== undefined && (!Number.isFinite(args.limit) || args.limit < 1 || args.limit > 2000)) {
          throw new Error('limit 必须是 1 到 2000 之间的整数')
        }
        const result = await manager.fsRead(linuxPath, { startLine: args.start_line ?? 1, limit: args.limit ?? 400, signal })
        const lines = [`[wsl_fs read] ${linuxPath} (lines ${result.startLine}-${result.endLine} of ${result.totalLines}, ${result.bytes} bytes)`]
        if (result.totalLines === 0) {
          lines.push('(empty file)')
        } else {
          const rowStart = result.startLine
          const rows = result.content.split('\n')
          for (let index = 0; index < rows.length; index += 1) {
            lines.push(`${String(rowStart + index).padStart(5, ' ')}  ${rows[index]}`)
          }
        }
        if (result.truncated) lines.push(`[more lines available; call wsl_fs read with start_line=${result.endLine + 1}]`)
        return { text: lines.join('\n') }
      }
      if (action === 'write') {
        if (typeof args.content !== 'string') throw new Error("action 'write' 需要字符串参数 content")
        const result = await manager.fsWrite(linuxPath, args.content, { agent: exec.agent, parentToken, signal })
        return { text: `[wsl_fs write] ${linuxPath}\nWrote ${result.bytes} bytes (sandbox: ${result.sandboxMode}).` }
      }
      if (action === 'edit') {
        if (typeof args.old_string !== 'string' || args.old_string.length === 0) {
          throw new Error("action 'edit' 需要非空字符串参数 old_string")
        }
        if (typeof args.new_string !== 'string') throw new Error("action 'edit' 需要字符串参数 new_string")
        const result = await manager.fsEdit(linuxPath, {
          oldString: args.old_string,
          newString: args.new_string,
          replaceAll: args.replace_all === true,
          agent: exec.agent,
          parentToken,
          signal,
        })
        return { text: `[wsl_fs edit] ${linuxPath}\nReplaced ${result.replacements} occurrence(s); file is now ${result.bytes} bytes (sandbox: ${result.sandboxMode}).` }
      }
      const result = await manager.fsMkdir(linuxPath, { agent: exec.agent, parentToken, signal })
      return { text: `[wsl_fs mkdir] ${linuxPath}\nDirectory is ready (sandbox: ${result.sandboxMode}).` }
    },
  })

  ctx.tools.register({
    name: 'wsl_terminal',
    description: "Open and control persistent, owner-isolated interactive WSL bash terminals from Windows-side DSH. "
      + "Actions: 'open' creates a terminal in the active toolchain root (windows mode: the calling session's folder mapped into WSL; wsl mode: the configured WSL root) and returns a session_id with startup output; "
      + "'send' writes text and waits up to the terminal timeout for the next prompt, output silence, or exit and returns the new output; "
      + "'read' pages retained output; 'signal' delivers SIGINT/SIGTERM/SIGKILL/SIGTSTP/SIGHUP to the foreground process group; 'close' ends the session; 'list' shows this agent's open WSL terminals. "
      + "Keep session_id for follow-up calls, close sessions that are no longer needed, and prefer wsl_exec for bounded one-shot commands. "
      + "Sessions run with the WSL user's permissions outside DSH's Windows sandbox; read-only sessions are refused.",
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['open', 'send', 'read', 'signal', 'close', 'list'], description: 'Terminal operation.' },
        session_id: { type: 'string', description: "Terminal session id returned by 'open' or 'list'." },
        name: { type: 'string', description: "Optional display name for 'open'." },
        cwd: { type: 'string', description: "Optional initial directory for 'open' (Linux path, Windows path, or relative to the default root)." },
        text: { type: 'string', description: "Text to write for 'send'." },
        submit: { type: 'boolean', description: "For 'send': submit Enter after the text (default true)." },
        offset: { type: 'integer', minimum: 0, description: "For 'read': newest-relative line offset (default 0)." },
        count: { type: 'integer', minimum: 1, description: "For 'read': number of lines to return (default 500)." },
        signal: { type: 'string', enum: ['SIGINT', 'SIGTERM', 'SIGKILL', 'SIGTSTP', 'SIGHUP'], description: "For 'signal': POSIX signal for the foreground process group." },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: TEXT_OUTPUT,
    host: 'independent',
    presentCall: (args) => {
      const action = typeof args?.action === 'string' ? args.action : 'control'
      const titles = {
        open: 'Open WSL terminal',
        send: `Send to WSL terminal ${truncate(String(args?.session_id ?? ''), 24)}`,
        read: `Read WSL terminal ${truncate(String(args?.session_id ?? ''), 24)}`,
        signal: `Signal WSL terminal ${truncate(String(args?.session_id ?? ''), 24)}`,
        close: `Close WSL terminal ${truncate(String(args?.session_id ?? ''), 24)}`,
        list: 'List WSL terminals',
      }
      return {
        card: 'generic',
        title: titles[action] ?? 'Control WSL terminal',
        kind: action === 'read' || action === 'list' ? 'read' : 'execute',
      }
    },
    async execute(rawArgs, exec) {
      const args = objectArgs(rawArgs)
      const action = args.action
      if (!['open', 'send', 'read', 'signal', 'close', 'list'].includes(action)) {
        throw new Error('不支持的 wsl_terminal action')
      }
      if (action === 'open') {
        const name = trimmed(args.name, 'name', false)
        const cwd = trimmed(args.cwd, 'cwd', false)
        const result = await manager.openTerminal({ owner: exec.agent, name, cwd, signal: exec.signal })
        const lines = [
          '[WSL terminal opened]',
          `session_id: ${result.sessionId}`,
          `name: ${result.name}`,
          `pid: ${result.pid}`,
          `distro: ${result.distro}`,
          `cwd: ${result.cwd}`,
          `sandbox: ${result.sandboxMode}`,
          '--- startup output ---',
          result.motd.length > 0 ? result.motd : '(no output)',
          `Keep session_id "${result.sessionId}" to send, read, signal, or close this terminal.`,
        ]
        return { text: lines.join('\n') }
      }
      if (action === 'list') {
        const rows = manager.listTerminals(exec.agent)
        if (rows.length === 0) return { text: 'No WSL terminals are open for this agent.' }
        const lines = [`WSL terminals for this agent (${rows.length}):`]
        for (const row of rows) {
          const status = row.status.kind === 'running'
            ? 'running'
            : `exited (${row.status.exitCode ?? row.status.signal ?? 'unknown'})`
          lines.push(`- ${row.sessionId} | ${row.name} | ${status} | cwd=${row.cwd} | pid=${row.pid ?? '—'} | control=agent`)
        }
        return { text: lines.join('\n') }
      }
      const sessionId = trimmed(args.session_id, 'session_id')
      if (action === 'send') {
        if (typeof args.text !== 'string') throw new Error("action 'send' 需要字符串参数 text")
        if (args.submit !== undefined && typeof args.submit !== 'boolean') throw new Error('submit 必须是布尔值')
        const result = await manager.sendTerminal(exec.agent, sessionId, {
          text: args.text,
          submit: args.submit !== false,
          signal: exec.signal,
        })
        const status = result.sessionStatus.kind === 'running'
          ? 'running'
          : `exited: ${result.sessionStatus.exitCode ?? result.sessionStatus.signal ?? 'unknown'}`
        const lines = [
          `[WSL terminal ${result.sessionId} | wait=${result.waitReason} | session=${status}]`,
          result.viewport.length > 0 ? result.viewport.replace(/\n+$/, '') : '(no new output)',
        ]
        if (result.truncated) lines.push('[output truncated; tail retained]')
        if (result.waitReason === 'inferred_idle' || result.waitReason === 'timeout') {
          lines.push('[wait was inferred; the command may still be running. Read the terminal again, or send SIGINT with action "signal" to interrupt.]')
        }
        return { text: lines.join('\n') }
      }
      if (action === 'read') {
        if (args.offset !== undefined && (!Number.isFinite(args.offset) || args.offset < 0)) throw new Error('offset 必须是非负整数')
        if (args.count !== undefined && (!Number.isFinite(args.count) || args.count < 1)) throw new Error('count 必须是正整数')
        const result = manager.readTerminal(exec.agent, sessionId, { offset: args.offset ?? 0, count: args.count ?? 500 })
        const lines = [
          `[WSL terminal ${result.sessionId} | lines ${result.lineBegin}-${result.lineEnd} of ${result.totalLines}]`,
          result.text.length > 0 ? result.text : '(no output)',
        ]
        if (result.truncated) lines.push('[output truncated or older lines omitted]')
        return { text: lines.join('\n') }
      }
      if (action === 'signal') {
        const allowedSignals = ['SIGINT', 'SIGTERM', 'SIGKILL', 'SIGTSTP', 'SIGHUP']
        if (!allowedSignals.includes(args.signal)) throw new Error('signal 必须是 SIGINT、SIGTERM、SIGKILL、SIGTSTP 或 SIGHUP')
        const result = await manager.signalTerminal(exec.agent, sessionId, args.signal)
        return { text: `Delivered ${args.signal} to foreground process group ${result.targetPgid} of WSL terminal ${result.sessionId}.` }
      }
      const result = await manager.closeTerminal(exec.agent, sessionId)
      return { text: `Closed WSL terminal ${result.sessionId}.` }
    },
  })
}
