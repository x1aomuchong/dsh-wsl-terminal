window.__ModuleLoader__.load({
  id: '@local/dsh-wsl-terminal',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    const NS = 'wsl-terminal'
    const PANEL_ID = 'wsl-terminal'
    const TOOL_ORDER = ['node', 'npm', 'pnpm', 'python3', 'git', 'gcc', 'make']
    const EMPTY_DRAFT = { mode: 'windows', distro: '', windowsRoot: '', wslRoot: '' }

    const zh = {
      panel: 'WSL 终端',
      title: 'WSL 工作台',
      subtitle: '让 Windows 侧的 DSH 使用 WSL 终端与 Linux 工具链。',
      refresh: '刷新状态',
      refreshing: '正在刷新…',
      loading: '正在读取 WSL 环境…',
      loadErrorTitle: '无法加载 WSL 工作台',
      retry: '重试',
      available: 'WSL 已连接',
      unavailable: 'WSL 不可用',
      unsupported: '仅支持 Windows',
      unavailableHint: '请确认已安装 WSL 和至少一个发行版，然后运行 wsl --install -d Ubuntu 或刷新状态。',
      settingsTitle: '环境与工具链',
      settingsHint: '选择 Linux 工具链读取项目文件的位置；点击“应用设置”后生效，并切换到对应工作区。',
      distroLabel: 'WSL 发行版',
      distroHint: '代理与工作台命令都在这个发行版中运行。',
      selectDistro: '选择发行版',
      noDistro: '未找到发行版',
      notReady: '（未就绪）',
      modeLabel: '工具链文件系统',
      modeWindows: 'Windows 文件系统',
      modeWindowsTag: '保留原生文件工具',
      modeWindowsDesc: '项目留在 Windows。内置 read/write/edit 照常使用，Linux 工具经 /mnt 访问同一目录。',
      modeWsl: 'WSL 文件系统',
      modeWslTag: '项目位于 Linux 内',
      modeWslDesc: '项目存放在 WSL 内。用 wsl_fs 读写文件，wsl_exec 使用 Linux 工具链构建。',
      windowsRootLabel: 'Windows 项目根目录',
      windowsRootHint: 'Windows 文件系统模式下使用；代理有会话时默认跟随会话目录。',
      wslRootLabel: 'WSL 项目根目录',
      wslRootHint: 'WSL 文件系统模式下使用；支持 /home/... 或 ~/...。',
      wslRootPlaceholder: '/home/you/project 或 ~/project',
      mappingTitle: '路径映射预览（应用后生效）',
      wslPath: 'WSL 路径',
      windowsPath: 'Windows 路径',
      mappingUnavailable: '路径尚未解析',
      apply: '应用设置',
      applying: '正在验证并保存…',
      reset: '重置',
      dirty: '有未保存的修改',
      clean: '设置已生效',
      savedNotice: '设置已保存并生效，代理的环境规则已更新。',
      ephemeralNotice: '设置已在本次运行中生效，但未能持久化保存：{message}',
      refreshedNotice: '状态已刷新。',
      lastProbe: '上次探测 {time}',
      jumpConsole: '跳到终端',
      saveError: '保存失败：{message}',
      consoleTitle: 'Linux 工具链终端',
      consoleHint: '每个命令都在根目录中用 bash -lc 运行（当前：{mode}）。',
      consoleRootWindows: 'Windows 文件系统',
      consoleRootWsl: 'WSL 文件系统',
      run: '运行',
      running: '运行中…',
      clear: '清空记录',
      commandAria: '输入要在 WSL 中运行的 Linux 命令',
      commandPlaceholder: '输入 Linux 命令，按 Enter 运行…',
      emptyConsoleTitle: '还没有运行记录',
      emptyConsoleHint: '试试这些命令：',
      noOutput: '（无输出）',
      stderrLabel: '标准错误',
      exitCode: '退出码 {code}',
      timedOut: '超时（{ms} ms）',
      failedExit: '执行失败',
      truncated: '输出已截断，仅保留末尾部分',
      truncatedShort: '输出已截断',
      networkError: '请求失败：{message}',
      asideTitle: '当前生效环境',
      asideMode: '模式',
      asideDistro: '发行版',
      asideLinuxRoot: 'Linux 根目录',
      asideWindowsView: 'Windows 视图',
      asideWorkspace: 'DSH 工作区',
      uncHint: 'Windows 视图是 UNC 地址，仅供查看或在其他 Windows 应用中使用；代理读写 WSL 项目请使用 wsl_fs。',
      asideKernel: '内核',
      asideUser: 'WSL 用户',
      toolsTitle: 'Linux 工具链',
      toolsMissing: '未找到',
      toolPresent: '{name} 可用',
      toolMissing: '{name} 缺失',
      toolsMissingList: '未找到：{names}',
      toolsAllFound: '已找到全部 {count} 项工具',
      toolsUnavailable: 'WSL 不可用，暂未探测 Linux 工具链。',
      sessionsTitle: '代理 WSL 会话',
      sessionsEmpty: '暂无活动的 WSL 终端。',
      sessionMeta: 'PID {pid} · {cwd}',
      howTitle: '代理如何使用',
      howExec: 'wsl_exec 运行 Linux 命令',
      howFs: 'wsl_fs 读写、编辑、列出 WSL 文件',
      howTerminal: 'wsl_terminal 打开并控制持久 WSL 终端',
      howEnv: 'wsl_environment 查询或切换当前环境',
      safetyTitle: '安全边界',
      safetyBody: 'WSL 命令与终端以 WSL 用户的权限运行，不受 DSH 的 Windows 沙箱限制；DSH 的审批策略仍然生效。只读会话会拒绝 WSL 执行、文件写入与持久终端。',
      persistenceNotice: '设置仅在本次运行中保留：{message}',
      workspaceSyncError: '左侧工作区未同步：{message}',
      workspaceOpenError: '设置已生效，但无法打开对应工作区：{message}',
      none: '无',
      unknown: '未知',
    }

    const en = {
      panel: 'WSL Terminal',
      title: 'WSL workbench',
      subtitle: 'Use WSL terminals and a Linux toolchain from Windows-side DSH.',
      refresh: 'Refresh status',
      refreshing: 'Refreshing…',
      loading: 'Loading the WSL environment…',
      loadErrorTitle: 'Could not load the WSL workbench',
      retry: 'Retry',
      available: 'WSL connected',
      unavailable: 'WSL unavailable',
      unsupported: 'Windows only',
      unavailableHint: 'Make sure WSL and at least one distribution are installed, then run wsl --install -d Ubuntu or refresh the status.',
      settingsTitle: 'Environment & toolchain',
      settingsHint: 'Choose where the Linux toolchain reads project files. Applying settings also switches to the matching workspace.',
      distroLabel: 'WSL distribution',
      distroHint: 'Agent and workbench commands run in this distribution.',
      selectDistro: 'Select a distribution',
      noDistro: 'No distribution found',
      notReady: '(not ready)',
      modeLabel: 'Toolchain filesystem',
      modeWindows: 'Windows filesystem',
      modeWindowsTag: 'Keep native file tools',
      modeWindowsDesc: 'Keep the project on Windows. Built-in read/write/edit keep working, while Linux tools reach the same folder through /mnt.',
      modeWsl: 'WSL filesystem',
      modeWslTag: 'Project lives in Linux',
      modeWslDesc: 'Keep the project inside WSL. Use wsl_fs for files and wsl_exec for Linux builds.',
      windowsRootLabel: 'Windows project root',
      windowsRootHint: 'Used in Windows filesystem mode; agent calls with a session follow the session folder.',
      wslRootLabel: 'WSL project root',
      wslRootHint: 'Used in WSL filesystem mode; accepts /home/... or ~/....',
      wslRootPlaceholder: '/home/you/project or ~/project',
      mappingTitle: 'Path mapping preview (applies after saving)',
      wslPath: 'WSL path',
      windowsPath: 'Windows path',
      mappingUnavailable: 'Path not resolved yet',
      apply: 'Apply settings',
      applying: 'Validating and saving…',
      reset: 'Reset',
      dirty: 'Unsaved changes',
      clean: 'Settings are active',
      savedNotice: 'Settings saved and active. Agent environment guidance was updated.',
      ephemeralNotice: 'Settings are active for this run but were not persisted: {message}',
      refreshedNotice: 'Status refreshed.',
      lastProbe: 'last probe {time}',
      jumpConsole: 'Jump to terminal',
      saveError: 'Could not save: {message}',
      consoleTitle: 'Linux toolchain terminal',
      consoleHint: 'Each command runs with bash -lc in the current root ({mode}).',
      consoleRootWindows: 'Windows filesystem',
      consoleRootWsl: 'WSL filesystem',
      run: 'Run',
      running: 'Running…',
      clear: 'Clear history',
      commandAria: 'Enter a Linux command to run in WSL',
      commandPlaceholder: 'Enter a Linux command and press Enter…',
      emptyConsoleTitle: 'No commands yet',
      emptyConsoleHint: 'Try one of these commands:',
      noOutput: '(no output)',
      stderrLabel: 'Standard error',
      exitCode: 'Exit code {code}',
      timedOut: 'Timed out ({ms} ms)',
      failedExit: 'Execution failed',
      truncated: 'Output truncated; tail retained',
      truncatedShort: 'Output truncated',
      networkError: 'Request failed: {message}',
      asideTitle: 'Active environment',
      asideMode: 'Mode',
      asideDistro: 'Distribution',
      asideLinuxRoot: 'Linux root',
      asideWindowsView: 'Windows view',
      asideWorkspace: 'DSH workspace',
      uncHint: 'The Windows view is a UNC address for inspection or other Windows apps; agents should use wsl_fs for this WSL project.',
      asideKernel: 'Kernel',
      asideUser: 'WSL user',
      toolsTitle: 'Linux toolchain',
      toolsMissing: 'Missing',
      toolPresent: '{name} available',
      toolMissing: '{name} missing',
      toolsMissingList: 'Missing: {names}',
      toolsAllFound: 'All {count} tools found',
      toolsUnavailable: 'WSL is unavailable; the Linux toolchain has not been probed.',
      sessionsTitle: 'Agent WSL sessions',
      sessionsEmpty: 'No active WSL terminals.',
      sessionMeta: 'PID {pid} · {cwd}',
      howTitle: 'How the agent uses it',
      howExec: 'wsl_exec runs Linux commands',
      howFs: 'wsl_fs reads, edits, and lists WSL files',
      howTerminal: 'wsl_terminal opens and controls a persistent WSL terminal',
      howEnv: 'wsl_environment inspects or switches the environment',
      safetyTitle: 'Security boundary',
      safetyBody: 'WSL commands and terminals run with the WSL user\'s permissions, outside DSH\'s Windows sandbox; DSH approval still applies. Read-only sessions refuse WSL execution, file writes, and persistent terminals.',
      persistenceNotice: 'Settings last only for this run: {message}',
      workspaceSyncError: 'Sidebar workspace not synced: {message}',
      workspaceOpenError: 'Settings applied, but the workspace could not be opened: {message}',
      none: 'None',
      unknown: 'Unknown',
    }

    const STYLES = `
.dsh-wsl-page, .dsh-wsl-page * { box-sizing: border-box; }
.dsh-wsl-page { display:flex; flex-direction:column; width:100%; height:100%; min-width:0; min-height:0; overflow:hidden; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font-size:14px; line-height:1.55; }
.dsh-wsl-scroll { flex:1; min-height:0; overflow:auto; scrollbar-gutter:stable; }
.dsh-wsl-content { max-width:calc(1040px + 2 * clamp(20px, 4vw, 44px)); margin:0 auto; padding:28px clamp(20px, 4vw, 44px) 48px; }
.dsh-wsl-heading { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:16px; margin-bottom:20px; }
.dsh-wsl-heading-main { display:flex; align-items:center; gap:12px; min-width:0; }
.dsh-wsl-logo { width:40px; height:40px; border-radius:12px; background:var(--dsw-alias-bg-layer-2); border:1px solid var(--dsw-alias-border-l1); display:flex; align-items:center; justify-content:center; color:var(--dsw-alias-brand-primary); flex:none; }
.dsh-wsl-heading h1 { margin:0; font-size:20px; line-height:28px; font-weight:500; }
.dsh-wsl-subtitle { margin:2px 0 0; font-size:13px; color:var(--dsw-alias-label-secondary); }
.dsh-wsl-heading-actions { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.dsh-wsl-status-pill { display:inline-flex; align-items:center; gap:7px; padding:4px 10px; border-radius:999px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); font-size:12px; color:var(--dsw-alias-label-secondary); white-space:nowrap; }
.dsh-wsl-dot { width:7px; height:7px; border-radius:50%; background:var(--dsw-alias-state-idle-primary); flex:none; }
.dsh-wsl-dot[data-state="ok"] { background:var(--dsw-alias-state-success-primary); }
.dsh-wsl-dot[data-state="error"] { background:var(--dsw-alias-state-error-primary); }
.dsh-wsl-btn { display:inline-flex; align-items:center; justify-content:center; gap:7px; min-height:34px; padding:0 13px; border-radius:8px; border:1px solid var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); font:inherit; font-size:13px; font-weight:500; cursor:pointer; white-space:nowrap; transition:background-color .12s ease, border-color .12s ease, opacity .12s ease; }
.dsh-wsl-btn:hover:not(:disabled) { background:var(--dsw-alias-bg-layer-2); }
.dsh-wsl-btn:focus-visible, .dsh-wsl-input:focus-visible, .dsh-wsl-select:focus-visible, .dsh-wsl-mode:focus-visible, .dsh-wsl-suggestion:focus-visible, .dsh-wsl-console-input:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
.dsh-wsl-btn:disabled { opacity:.55; cursor:not-allowed; }
.dsh-wsl-btn-primary { background:var(--dsw-alias-brand-primary); border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-bg-base); }
.dsh-wsl-btn-primary:hover:not(:disabled) { background:var(--dsw-alias-brand-primary); filter:brightness(1.06); }
.dsh-wsl-btn-ghost { border-color:transparent; background:transparent; color:var(--dsw-alias-label-secondary); }
.dsh-wsl-btn-ghost:hover:not(:disabled) { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); }
.dsh-wsl-btn-sm { min-height:28px; padding:0 9px; font-size:12px; }
.dsh-wsl-grid { display:grid; grid-template-columns:minmax(0,1fr) 310px; gap:18px; align-items:start; }
.dsh-wsl-main { display:flex; flex-direction:column; gap:18px; min-width:0; }
.dsh-wsl-aside { display:flex; flex-direction:column; gap:14px; min-width:0; }
.dsh-wsl-card { border:1px solid var(--dsw-alias-border-l1); border-radius:12px; background:var(--dsw-alias-bg-layer-1); padding:18px; min-width:0; }
.dsh-wsl-card-head { display:flex; flex-wrap:wrap; align-items:flex-start; justify-content:space-between; gap:10px; margin-bottom:14px; }
.dsh-wsl-card-title { margin:0; font-size:14px; font-weight:600; line-height:22px; }
.dsh-wsl-card-subtitle { margin:3px 0 0; font-size:12px; line-height:18px; color:var(--dsw-alias-label-secondary); }
.dsh-wsl-field-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; margin-top:14px; }
.dsh-wsl-field { display:flex; flex-direction:column; gap:6px; min-width:0; }
.dsh-wsl-label { font-size:12px; font-weight:600; color:var(--dsw-alias-label-primary); }
.dsh-wsl-help { font-size:12px; line-height:17.5px; color:var(--dsw-alias-label-secondary); }
.dsh-wsl-input, .dsh-wsl-select { width:100%; height:36px; padding:0 11px; border:1px solid var(--dsw-alias-border-l2); border-radius:8px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font:inherit; font-size:13px; }
.dsh-wsl-input::placeholder { color:var(--dsw-alias-label-secondary); opacity:.8; }
.dsh-wsl-input-mono { font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace; font-size:12.5px; }
.dsh-wsl-select { cursor:pointer; }
.dsh-wsl-modes { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin-top:10px; }
.dsh-wsl-mode { position:relative; display:flex; flex-direction:column; align-items:flex-start; gap:5px; padding:14px 14px 13px; border:1px solid var(--dsw-alias-border-l2); border-radius:10px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); text-align:left; cursor:pointer; font:inherit; min-width:0; }
.dsh-wsl-mode:hover:not(:disabled) { border-color:var(--dsw-alias-brand-primary); }
.dsh-wsl-mode[aria-checked="true"] { border-color:var(--dsw-alias-brand-primary); box-shadow:inset 0 0 0 1px var(--dsw-alias-brand-primary); }
.dsh-wsl-mode:disabled { cursor:not-allowed; opacity:.65; }
.dsh-wsl-mode-head { display:flex; align-items:center; gap:8px; width:100%; padding-right:20px; }
.dsh-wsl-mode-icon { width:26px; height:26px; border-radius:7px; display:flex; align-items:center; justify-content:center; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); flex:none; }
.dsh-wsl-mode[aria-checked="true"] .dsh-wsl-mode-icon { background:var(--dsw-alias-brand-primary); color:var(--dsw-alias-bg-base); }
.dsh-wsl-mode-title { font-size:13px; font-weight:600; line-height:19px; }
.dsh-wsl-mode-tag { font-size:11px; color:var(--dsw-alias-label-secondary); }
.dsh-wsl-mode-desc { font-size:12.5px; line-height:18.5px; color:var(--dsw-alias-label-secondary); }
.dsh-wsl-mode-check { position:absolute; top:11px; right:11px; color:var(--dsw-alias-brand-primary); }
.dsh-wsl-mapping { margin-top:14px; border:1px dashed var(--dsw-alias-border-l2); border-radius:10px; background:var(--dsw-alias-bg-base); padding:12px 13px; display:flex; flex-direction:column; gap:7px; }
.dsh-wsl-mapping-title { font-size:11.5px; font-weight:600; color:var(--dsw-alias-label-secondary); }
.dsh-wsl-mapping-row { display:grid; grid-template-columns:96px minmax(0,1fr); gap:8px; align-items:baseline; }
.dsh-wsl-mapping-key { font-size:12px; color:var(--dsw-alias-label-secondary); }
.dsh-wsl-mapping-value { font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace; font-size:12px; color:var(--dsw-alias-label-primary); overflow-wrap:anywhere; }
.dsh-wsl-form-actions { display:flex; flex-wrap:wrap; align-items:center; gap:10px; margin-top:16px; }
.dsh-wsl-form-note { margin-left:auto; font-size:12px; color:var(--dsw-alias-label-secondary); }
.dsh-wsl-notice { display:flex; align-items:flex-start; gap:8px; padding:10px 12px; border-radius:9px; border:1px solid var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-2); font-size:12.5px; line-height:19px; margin-bottom:14px; overflow-wrap:anywhere; }
.dsh-wsl-notice[data-kind="ok"] { border-color:var(--dsw-alias-state-success-primary); }
.dsh-wsl-notice[data-kind="error"] { border-color:var(--dsw-alias-state-error-primary); }
.dsh-wsl-banner { border:1px solid var(--dsw-alias-state-error-primary); border-radius:12px; background:var(--dsw-alias-bg-layer-1); padding:14px 16px; margin-bottom:18px; }
.dsh-wsl-banner-title { margin:0 0 4px; font-size:13px; font-weight:600; }
.dsh-wsl-banner-body { margin:0; color:var(--dsw-alias-label-secondary); font-size:12.5px; line-height:19px; overflow-wrap:anywhere; }
.dsh-wsl-code { font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:12px; background:var(--dsw-alias-bg-layer-2); padding:1px 5px; border-radius:4px; color:var(--dsw-alias-label-primary); }
.dsh-wsl-console { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; background:var(--dsw-alias-bg-base); overflow:hidden; }
.dsh-wsl-console-log { min-height:148px; max-height:360px; overflow:auto; padding:12px 14px; font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace; font-size:12px; line-height:19px; }
.dsh-wsl-console-empty { display:flex; flex-direction:column; gap:6px; align-items:flex-start; color:var(--dsw-alias-label-secondary); font-family:inherit; font-size:12.5px; padding:8px 2px; }
.dsh-wsl-console-entry { padding-bottom:10px; margin-bottom:10px; border-bottom:1px solid var(--dsw-alias-border-l1); }
.dsh-wsl-console-entry:last-child { border-bottom:0; margin-bottom:0; padding-bottom:0; }
.dsh-wsl-console-cmd { color:var(--dsw-alias-label-primary); white-space:pre-wrap; overflow-wrap:anywhere; }
.dsh-wsl-console-prompt { color:var(--dsw-alias-brand-primary); user-select:none; }
.dsh-wsl-console-out { margin:5px 0 0; color:var(--dsw-alias-label-primary); white-space:pre-wrap; overflow-wrap:anywhere; font:inherit; }
.dsh-wsl-console-err { margin:5px 0 0; color:var(--dsw-alias-state-error-primary); white-space:pre-wrap; overflow-wrap:anywhere; font:inherit; }
.dsh-wsl-console-meta { display:flex; flex-wrap:wrap; align-items:center; gap:6px 10px; margin-top:5px; min-width:0; font-size:11px; color:var(--dsw-alias-label-secondary); font-family:inherit; }
.dsh-wsl-console-meta > span { min-width:0; overflow-wrap:anywhere; }
.dsh-wsl-exit { display:inline-flex; align-items:center; padding:1px 6px; border-radius:5px; border:1px solid var(--dsw-alias-border-l1); font-family:inherit; font-size:11px; }
.dsh-wsl-exit[data-ok="true"] { color:var(--dsw-alias-state-success-primary); border-color:var(--dsw-alias-state-success-primary); }
.dsh-wsl-exit[data-ok="false"] { color:var(--dsw-alias-state-error-primary); border-color:var(--dsw-alias-state-error-primary); }
.dsh-wsl-exit[data-warn="true"] { color:var(--dsw-alias-state-warn-primary); border-color:var(--dsw-alias-state-warn-primary); }
.dsh-wsl-console-form { display:flex; gap:9px; align-items:center; padding:10px 12px; border-top:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); }
.dsh-wsl-console-prefix { font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:13px; color:var(--dsw-alias-brand-primary); flex:none; user-select:none; }
.dsh-wsl-console-input { flex:1; min-width:0; height:34px; padding:0 10px; border:1px solid var(--dsw-alias-border-l2); border-radius:7px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:12.5px; }
.dsh-wsl-console-input::placeholder { color:var(--dsw-alias-label-secondary); opacity:.8; }
.dsh-wsl-suggestions { display:flex; flex-wrap:wrap; gap:6px; margin-top:3px; }
.dsh-wsl-suggestion { border:1px solid var(--dsw-alias-border-l1); border-radius:6px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); padding:4px 8px; font-family:inherit; font-size:11.5px; cursor:pointer; }
.dsh-wsl-suggestion:hover:not(:disabled) { color:var(--dsw-alias-label-primary); border-color:var(--dsw-alias-border-l2); }
.dsh-wsl-suggestion:disabled { opacity:.55; cursor:not-allowed; }
.dsh-wsl-console-foot { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; margin-top:10px; }
.dsh-wsl-inline-code { font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:12px; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }
.dsh-wsl-aside-section + .dsh-wsl-aside-section { margin-top:14px; padding-top:14px; border-top:1px solid var(--dsw-alias-border-l1); }
.dsh-wsl-aside-title { margin:0 0 9px; font-size:12px; font-weight:600; line-height:18px; color:var(--dsw-alias-label-primary); }
.dsh-wsl-kv { display:flex; flex-direction:column; gap:7px; margin:0; }
.dsh-wsl-kv-row { display:grid; grid-template-columns:84px minmax(0,1fr); gap:8px; align-items:baseline; }
.dsh-wsl-kv-row dt { font-size:12px; color:var(--dsw-alias-label-secondary); }
.dsh-wsl-kv-row dd { margin:0; font-size:12px; color:var(--dsw-alias-label-primary); overflow-wrap:anywhere; }
.dsh-wsl-kv-row dd.mono { font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace; font-size:11.5px; }
.dsh-wsl-workspace-path { display:block; margin-top:2px; font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace; font-size:11px; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }
.dsh-wsl-tool-list { display:flex; flex-wrap:wrap; gap:6px; margin:0; padding:0; list-style:none; }
.dsh-wsl-tool { display:inline-flex; align-items:center; gap:5px; padding:2px 7px; border:1px solid var(--dsw-alias-border-l1); border-radius:6px; background:var(--dsw-alias-bg-base); font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:11px; color:var(--dsw-alias-label-primary); }
.dsh-wsl-tool[data-available="false"] { color:var(--dsw-alias-label-secondary); border-style:dashed; }
.dsh-wsl-tool[data-available="true"] .dsh-wsl-tool-mark { color:var(--dsw-alias-state-success-primary); }
.dsh-wsl-tool[data-available="false"] .dsh-wsl-tool-mark { color:var(--dsw-alias-state-idle-primary); }
.dsh-wsl-tool-note { margin:8px 0 0; font-size:11.5px; line-height:17px; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }
.dsh-wsl-tool-note[data-missing="true"] { color:var(--dsw-alias-state-warn-primary); }
.dsh-wsl-list { margin:0; padding:0; list-style:none; display:flex; flex-direction:column; gap:6px; }
.dsh-wsl-list li { font-size:12px; line-height:18px; color:var(--dsw-alias-label-secondary); }
.dsh-wsl-list strong { color:var(--dsw-alias-label-primary); font-weight:500; }
.dsh-wsl-safety { border-color:var(--dsw-alias-state-warn-primary); }
.dsh-wsl-safety .dsh-wsl-aside-title { color:var(--dsw-alias-state-warn-primary); }
.dsh-wsl-aside-text { margin:0; font-size:12px; line-height:18px; color:var(--dsw-alias-label-secondary); }
.dsh-wsl-session { display:flex; flex-direction:column; gap:2px; padding:6px 8px; border-radius:7px; background:var(--dsw-alias-bg-base); border:1px solid var(--dsw-alias-border-l1); }
.dsh-wsl-session-id { font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:11.5px; color:var(--dsw-alias-label-primary); overflow-wrap:anywhere; }
.dsh-wsl-session-cwd { font-size:11px; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }
.dsh-wsl-loading { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; flex:1; padding:48px 20px; color:var(--dsw-alias-label-secondary); font-size:13px; text-align:center; }
.dsh-wsl-spinner { width:22px; height:22px; border-radius:50%; border:2px solid var(--dsw-alias-border-l2); border-top-color:var(--dsw-alias-brand-primary); animation:dsh-wsl-spin .8s linear infinite; }
.dsh-wsl-error-card { display:flex; flex-direction:column; align-items:flex-start; gap:10px; max-width:560px; margin:56px auto; padding:20px; border:1px solid var(--dsw-alias-state-error-primary); border-radius:12px; background:var(--dsw-alias-bg-layer-1); }
.dsh-wsl-error-card h1 { margin:0; font-size:16px; font-weight:600; }
.dsh-wsl-error-card p { margin:0; font-size:13px; line-height:20px; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }
@keyframes dsh-wsl-spin { to { transform:rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .dsh-wsl-spinner { animation:none; } }
@media (max-width: 1180px) { .dsh-wsl-grid { grid-template-columns:minmax(0,1fr); } .dsh-wsl-aside { display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); align-items:start; } }
@media (max-width: 760px) { .dsh-wsl-modes, .dsh-wsl-field-grid { grid-template-columns:minmax(0,1fr); } .dsh-wsl-form-note { margin-left:0; flex-basis:100%; } .dsh-wsl-heading-main { align-items:flex-start; } .dsh-wsl-card { padding:14px; } .dsh-wsl-console-form { flex-wrap:wrap; } .dsh-wsl-console-form .dsh-wsl-btn { flex:1; } .dsh-wsl-kv-row { grid-template-columns:74px minmax(0,1fr); } .dsh-wsl-mapping-row { grid-template-columns:84px minmax(0,1fr); } }
`

    function IconTerminal({ size = 20 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('rect', { x: 3, y: 4.5, width: 18, height: 15, rx: 3 }),
        h('path', { d: 'm7 9.5 3 2.5-3 2.5' }),
        h('path', { d: 'M12.5 14.5H17' }),
      )
    }

    function IconMonitor({ size = 20 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('rect', { x: 3, y: 4, width: 18, height: 12.5, rx: 2.5 }),
        h('path', { d: 'M8.5 20h7M12 16.5V20' }),
      )
    }

    function IconCheck({ size = 14 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      }, h('path', { d: 'm3 8.4 3.1 3.1L13 4.7' }))
    }

    function WslIcon({ size = 18 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('rect', { x: 2.8, y: 4, width: 18.4, height: 16, rx: 3.2 }),
        h('path', { d: 'm7.2 9.2 3 2.6-3 2.6' }),
        h('path', { d: 'M12.8 14.9h4.1' }),
      )
    }

    function normalizePosixPreview(value) {
      const raw = String(value || '').trim()
      if (!raw.startsWith('/')) return raw
      const parts = []
      for (const segment of raw.split('/')) {
        if (segment === '' || segment === '.') continue
        if (segment === '..') { parts.pop(); continue }
        parts.push(segment)
      }
      return `/${parts.join('/')}`
    }

    function windowsToLinuxPreview(value) {
      const raw = String(value || '').trim()
      if (/^[A-Za-z]:[\\/]/.test(raw)) {
        const rest = raw.slice(2).replaceAll('\\', '/')
        return normalizePosixPreview(`/mnt/${raw[0].toLowerCase()}${rest.startsWith('/') ? rest : `/${rest}`}`)
      }
      let unified = raw.replaceAll('\\', '/')
      if (unified.startsWith('//?/UNC/')) unified = `//${unified.slice(8)}`
      const unc = unified.match(/^\/\/(?:wsl\.localhost|wsl\$)\/([^/]+)(\/.*)?$/i)
      if (unc !== null) return normalizePosixPreview(unc[2] || '/')
      return ''
    }

    function linuxToWindowsPreview(value, distro) {
      const linux = normalizePosixPreview(value)
      if (!linux.startsWith('/')) return ''
      const mount = linux.match(/^\/mnt\/([a-zA-Z])(?:\/(.*))?$/)
      if (mount !== null) return `${mount[1].toUpperCase()}:\\${(mount[2] || '').replaceAll('/', '\\')}`
      if (linux === '/') return `\\\\wsl.localhost\\${distro || '<distro>'}\\`
      return `\\\\wsl.localhost\\${distro || '<distro>'}${linux.replaceAll('/', '\\')}`
    }

    function draftFromState(state) {
      return {
        mode: state.mode,
        distro: state.distro,
        windowsRoot: state.windowsRoot,
        wslRoot: state.resolvedWslRoot || state.wslRoot,
      }
    }

    async function apiRequest(path, body) {
      let response
      try {
        response = await fetch(`/api/wsl-terminal/${path}`, {
          method: body === undefined ? 'GET' : 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
        })
      } catch (error) {
        throw new Error(error instanceof Error ? error.message : String(error))
      }
      let data
      try {
        data = await response.json()
      } catch {
        throw new Error(`HTTP ${response.status}`)
      }
      if (!response.ok || data?.ok === false) {
        throw new Error(data?.error?.message || `HTTP ${response.status}`)
      }
      return data
    }

    function ConsoleEntry({ record, t }) {
      const commandLine = h('div', { className: 'dsh-wsl-console-cmd' },
        h('span', { className: 'dsh-wsl-console-prompt' }, '$ '),
        record.command,
      )
      if (record.pending === true) {
        return h('div', { className: 'dsh-wsl-console-entry' },
          commandLine,
          h('pre', { className: 'dsh-wsl-console-out' }, t('running')),
        )
      }
      if (record.error !== undefined) {
        return h('div', { className: 'dsh-wsl-console-entry' },
          commandLine,
          h('pre', { className: 'dsh-wsl-console-err' }, record.error),
          h('div', { className: 'dsh-wsl-console-meta' },
            h('span', { className: 'dsh-wsl-exit', 'data-ok': 'false' }, t('failedExit')),
          ),
        )
      }
      const hasStdout = typeof record.stdout === 'string' && record.stdout.length > 0
      const hasStderr = typeof record.stderr === 'string' && record.stderr.length > 0
      const exitLabel = record.exitCode === null || record.exitCode === undefined
        ? t('failedExit')
        : t('exitCode', { code: record.exitCode })
      const warn = record.timedOut === true
      const ok = record.ok === true && !warn
      return h('div', { className: 'dsh-wsl-console-entry' },
        commandLine,
        !hasStdout && !hasStderr ? h('pre', { className: 'dsh-wsl-console-out' }, t('noOutput')) : null,
        hasStdout ? h('pre', { className: 'dsh-wsl-console-out' }, record.stdout.replace(/\n+$/, '')) : null,
        hasStderr ? h('pre', { className: 'dsh-wsl-console-err', 'aria-label': t('stderrLabel') }, record.stderr.replace(/\n+$/, '')) : null,
        h('div', { className: 'dsh-wsl-console-meta' },
          h('span', { className: 'dsh-wsl-exit', 'data-ok': String(ok), 'data-warn': String(warn) },
            warn ? t('timedOut', { ms: record.durationMs }) : exitLabel,
          ),
          typeof record.durationMs === 'number' ? h('span', null, `${record.durationMs} ms`) : null,
          record.cwd ? h('span', null, record.cwd) : null,
          record.truncated === true ? h('span', {
            className: 'dsh-wsl-exit', 'data-warn': 'true', title: t('truncated'),
          }, t('truncatedShort')) : null,
        ),
      )
    }

    function WslPage({ t: injectedT, openWorkspace, ensureWorkspace }) {
      const t = typeof injectedT === 'function' ? injectedT : (key, params) => {
        let template = en[key] || key
        if (params) template = template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
        return template
      }
      const [saved, setSaved] = useState(null)
      const [draft, setDraft] = useState(EMPTY_DRAFT)
      const [initialLoading, setInitialLoading] = useState(true)
      const [loadError, setLoadError] = useState(null)
      const [refreshing, setRefreshing] = useState(false)
      const [saving, setSaving] = useState(false)
      const [notice, setNotice] = useState(null)
      const [command, setCommand] = useState('')
      const [history, setHistory] = useState([])
      const [historyIndex, setHistoryIndex] = useState(-1)
      const [records, setRecords] = useState([])
      const [running, setRunning] = useState(false)
      const savedRef = useRef(null)
      savedRef.current = saved
      const tRef = useRef(t)
      tRef.current = t
      const dirty = saved !== null && (
        draft.mode !== saved.mode
        || draft.distro !== saved.distro
        || draft.windowsRoot !== saved.windowsRoot
        || draft.wslRoot !== (saved.resolvedWslRoot || saved.wslRoot)
      )
      const dirtyRef = useRef(false)
      dirtyRef.current = dirty
      const logRef = useRef(null)
      const noticeRef = useRef(null)
      const inputRef = useRef(null)
      const scrollRef = useRef(null)
      const consoleRef = useRef(null)
      const syncedWorkspacePathRef = useRef(null)

      const adoptState = useCallback((state, overwriteDraft) => {
        savedRef.current = state
        setSaved(state)
        if (overwriteDraft || !dirtyRef.current) setDraft(draftFromState(state))
      }, [])

      const syncWorkspaceView = useCallback((state) => {
        const workspace = state?.workspace
        if (!workspace?.path || workspace.path === syncedWorkspacePathRef.current || typeof ensureWorkspace !== 'function') return
        syncedWorkspacePathRef.current = workspace.path
        void Promise.resolve()
          .then(() => ensureWorkspace(workspace.path))
          .catch(() => {
            if (syncedWorkspacePathRef.current === workspace.path) syncedWorkspacePathRef.current = null
          })
      }, [ensureWorkspace])

      const loadInitial = useCallback(async () => {
        setInitialLoading(true)
        setLoadError(null)
        try {
          const data = await apiRequest('state')
          adoptState(data.state, true)
          syncWorkspaceView(data.state)
        } catch (error) {
          setLoadError(error instanceof Error ? error.message : String(error))
        } finally {
          setInitialLoading(false)
        }
      }, [adoptState, syncWorkspaceView])

      const pollState = useCallback(async () => {
        try {
          const data = await apiRequest('state')
          const previous = savedRef.current
          const sameMode = previous !== null && previous.mode === data.state.mode
          const sameDistro = previous !== null && previous.distro === data.state.distro
          const sameRoots = previous !== null && previous.windowsRoot === data.state.windowsRoot
            && previous.resolvedWslRoot === data.state.resolvedWslRoot
          adoptState(data.state, false)
          syncWorkspaceView(data.state)
          if (previous !== null && (!sameMode || !sameDistro || !sameRoots)) {
            setNotice({ kind: 'ok', text: tRef.current('refreshedNotice') })
          }
        } catch {
          /* polling is best-effort; explicit refresh reports failures */
        }
      }, [adoptState, syncWorkspaceView])

      useEffect(() => {
        void loadInitial()
      }, [loadInitial])

      useEffect(() => {
        const timer = setInterval(() => { void pollState() }, 7000)
        return () => clearInterval(timer)
      }, [pollState])

      useEffect(() => {
        const element = logRef.current
        if (element !== null) element.scrollTop = element.scrollHeight
      }, [records])

      const refreshStatus = useCallback(async () => {
        if (refreshing) return
        setRefreshing(true)
        setNotice(null)
        try {
          const data = await apiRequest('action', { action: 'refresh' })
          adoptState(data.state, false)
          syncWorkspaceView(data.state)
          setNotice({ kind: 'ok', text: tRef.current('refreshedNotice') })
        } catch (error) {
          setNotice({ kind: 'error', text: tRef.current('networkError', { message: error instanceof Error ? error.message : String(error) }) })
          setTimeout(() => { noticeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, 0)
        } finally {
          setRefreshing(false)
        }
      }, [adoptState, refreshing, syncWorkspaceView])

      const applySettings = useCallback(async () => {
        if (saving || savedRef.current === null) return
        const changed = dirtyRef.current
        setSaving(true)
        setNotice(null)
        let nextState
        try {
          const data = await apiRequest('action', {
            action: 'save',
            settings: {
              mode: draft.mode,
              distro: draft.distro,
              windowsRoot: draft.windowsRoot.trim(),
              wslRoot: draft.wslRoot.trim(),
            },
          })
          nextState = data.state
          adoptState(nextState, true)
          syncedWorkspacePathRef.current = nextState.workspace?.path ?? null
          setNotice({
            kind: 'ok',
            text: nextState.persisted === false
              ? tRef.current('ephemeralNotice', { message: nextState.persistenceError || tRef.current('unknown') })
              : tRef.current('savedNotice'),
          })
        } catch (error) {
          setNotice({ kind: 'error', text: tRef.current('saveError', { message: error instanceof Error ? error.message : String(error) }) })
          return
        } finally {
          setSaving(false)
        }
        if (!changed) return
        if (nextState.workspace?.workspaceId && typeof openWorkspace === 'function') {
          try {
            await openWorkspace(nextState.workspace.workspaceId, nextState.workspace.path)
          } catch (error) {
            setNotice({
              kind: 'error',
              text: tRef.current('workspaceOpenError', { message: error instanceof Error ? error.message : String(error) }),
            })
          }
        } else if (!nextState.workspace?.workspaceId) {
          setNotice({
            kind: 'error',
            text: tRef.current('workspaceSyncError', { message: nextState.workspaceError || tRef.current('unknown') }),
          })
        }
      }, [adoptState, draft, openWorkspace, saving])

      const resetDraft = useCallback(() => {
        if (savedRef.current === null) return
        setDraft(draftFromState(savedRef.current))
        setNotice(null)
      }, [])

      const runCommandText = useCallback(async (commandText) => {
        const text = String(commandText === undefined ? command : commandText).trim()
        const current = savedRef.current
        if (text.length === 0 || running || current === null || current.available !== true) return
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        const cwd = current.linuxRoot
        setCommand('')
        setHistory(previous => [text, ...previous.filter(item => item !== text)].slice(0, 50))
        setHistoryIndex(-1)
        setRunning(true)
        setRecords(previous => [...previous.slice(-19), { id, command: text, cwd, pending: true }])
        try {
          const data = await apiRequest('exec', { command: text })
          setRecords(previous => previous.map(record => (record.id === id ? { ...record, pending: false, ...data.result } : record)))
        } catch (error) {
          setRecords(previous => previous.map(record => (record.id === id
            ? { ...record, pending: false, error: error instanceof Error ? error.message : String(error) }
            : record)))
        } finally {
          setRunning(false)
        }
      }, [command, running])

      const onCommandKeyDown = useCallback((event) => {
        if (event.key === 'ArrowUp') {
          if (history.length === 0) return
          event.preventDefault()
          const next = Math.min(history.length - 1, historyIndex + 1)
          setHistoryIndex(next)
          setCommand(history[next])
        } else if (event.key === 'ArrowDown') {
          if (historyIndex < 0) return
          event.preventDefault()
          const next = historyIndex - 1
          setHistoryIndex(next)
          setCommand(next < 0 ? '' : history[next])
        }
      }, [history, historyIndex])

      const jumpToConsole = useCallback(() => {
        const container = scrollRef.current
        const target = consoleRef.current
        if (container !== null && target !== null) {
          const offset = target.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop - 16
          container.scrollTop = Math.max(0, offset)
        }
        const input = inputRef.current
        if (input !== null && input.disabled !== true) input.focus({ preventScroll: true })
      }, [])

      if (initialLoading && saved === null && loadError === null) {
        return h('section', { className: 'dsh-wsl-page', 'aria-label': t('title') },
          h('style', null, STYLES),
          h('div', { className: 'dsh-wsl-loading', role: 'status' },
            h('span', { className: 'dsh-wsl-spinner', 'aria-hidden': true }),
            t('loading'),
          ),
        )
      }

      if (saved === null) {
        return h('section', { className: 'dsh-wsl-page', 'aria-label': t('title') },
          h('style', null, STYLES),
          h('div', { className: 'dsh-wsl-error-card', role: 'alert' },
            h('h1', null, t('loadErrorTitle')),
            h('p', null, loadError || t('unknown')),
            h('button', { type: 'button', className: 'dsh-wsl-btn dsh-wsl-btn-primary', onClick: () => { void loadInitial() } }, t('retry')),
          ),
        )
      }

      const modeLabel = saved.mode === 'windows' ? t('modeWindows') : t('modeWsl')
      const previewLinux = draft.mode === 'windows'
        ? windowsToLinuxPreview(draft.windowsRoot)
        : normalizePosixPreview(draft.wslRoot)
      const previewWindows = draft.mode === 'windows'
        ? (String(draft.windowsRoot || '').trim())
        : linuxToWindowsPreview(draft.wslRoot, draft.distro)
      const distroOptions = saved.distros.slice()
      if (draft.distro && !distroOptions.includes(draft.distro)) distroOptions.unshift(draft.distro)
      const toolNames = new Set((saved.status?.tools || []).map(tool => tool.name))
      const missingTools = TOOL_ORDER.filter(name => !toolNames.has(name))
      const statusState = saved.platformSupported === false || !saved.available ? 'error' : 'ok'
      const statusLabel = saved.platformSupported === false ? t('unsupported') : (saved.available ? t('available') : t('unavailable'))
      const probedTime = saved.probedAt ? new Date(saved.probedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null
      const statusPillLabel = probedTime ? `${statusLabel} · ${t('lastProbe', { time: probedTime })}` : statusLabel
      const consoleModeLabel = saved.mode === 'windows' ? t('consoleRootWindows') : t('consoleRootWsl')
      const consoleHint = t('consoleHint', { mode: consoleModeLabel })
      const commandDisabled = !saved.available || running || saved.platformSupported === false
      const suggestions = ['node --version', 'python3 --version', 'uname -a']

      return h('section', { className: 'dsh-wsl-page', 'aria-label': t('title'), 'data-testid': 'wsl-terminal-page' },
        h('style', null, STYLES),
        h('div', { className: 'dsh-wsl-scroll', ref: scrollRef },
          h('div', { className: 'dsh-wsl-content' },
            h('div', { className: 'dsh-wsl-heading' },
              h('div', { className: 'dsh-wsl-heading-main' },
                h('span', { className: 'dsh-wsl-logo' }, h(IconTerminal, { size: 21 })),
                h('div', { style: { minWidth: 0 } },
                  h('h1', null, t('title')),
                  h('p', { className: 'dsh-wsl-subtitle' }, t('subtitle')),
                ),
              ),
              h('div', { className: 'dsh-wsl-heading-actions' },
                h('span', { className: 'dsh-wsl-status-pill', role: 'status' },
                  h('span', { className: 'dsh-wsl-dot', 'data-state': statusState, 'aria-hidden': true }),
                  statusPillLabel,
                ),
                h('button', {
                  type: 'button', className: 'dsh-wsl-btn dsh-wsl-btn-sm', onClick: () => { void refreshStatus() },
                  disabled: refreshing,
                }, refreshing ? t('refreshing') : t('refresh')),
                h('button', {
                  type: 'button', className: 'dsh-wsl-btn dsh-wsl-btn-ghost dsh-wsl-btn-sm',
                  onClick: jumpToConsole,
                }, t('jumpConsole')),
              ),
            ),

            !saved.available ? h('div', { className: 'dsh-wsl-banner', role: 'alert' },
              h('p', { className: 'dsh-wsl-banner-title' }, statusLabel),
              saved.error ? h('p', { className: 'dsh-wsl-banner-body' }, saved.error) : null,
              h('p', { className: 'dsh-wsl-banner-body', style: { marginTop: saved.error ? 6 : 0 } }, t('unavailableHint')),
            ) : null,

            h('div', { className: 'dsh-wsl-grid' },
              h('div', { className: 'dsh-wsl-main' },
                h('section', { className: 'dsh-wsl-card', 'aria-labelledby': 'dsh-wsl-settings-title' },
                  h('div', { className: 'dsh-wsl-card-head' },
                    h('div', null,
                      h('h2', { className: 'dsh-wsl-card-title', id: 'dsh-wsl-settings-title' }, t('settingsTitle')),
                      h('p', { className: 'dsh-wsl-card-subtitle' }, t('settingsHint')),
                    ),
                  ),
                  h('div', { className: 'dsh-wsl-field' },
                    h('label', { className: 'dsh-wsl-label', htmlFor: 'dsh-wsl-distro' }, t('distroLabel')),
                    h('select', {
                      id: 'dsh-wsl-distro', className: 'dsh-wsl-select', value: draft.distro,
                      disabled: saving || distroOptions.length === 0,
                      onChange: (event) => { setDraft(previous => ({ ...previous, distro: event.target.value })); setNotice(null) },
                    },
                      distroOptions.length === 0
                        ? h('option', { value: '' }, saved.distros.length === 0 ? t('noDistro') : t('selectDistro'))
                        : distroOptions.map(distro => h('option', { key: distro, value: distro },
                          `${distro}${saved.distros.includes(distro) ? '' : ` ${t('notReady')}`}`)),
                    ),
                    h('span', { className: 'dsh-wsl-help' }, t('distroHint')),
                  ),

                  h('div', { className: 'dsh-wsl-field', style: { marginTop: 14 } },
                    h('span', { className: 'dsh-wsl-label', id: 'dsh-wsl-mode-label' }, t('modeLabel')),
                    h('div', { className: 'dsh-wsl-modes', role: 'radiogroup', 'aria-labelledby': 'dsh-wsl-mode-label' },
                      h('button', {
                        type: 'button', role: 'radio', 'aria-checked': draft.mode === 'windows',
                        className: 'dsh-wsl-mode', disabled: saving,
                        onClick: () => { setDraft(previous => ({ ...previous, mode: 'windows' })); setNotice(null) },
                      },
                        h('span', { className: 'dsh-wsl-mode-head' },
                          h('span', { className: 'dsh-wsl-mode-icon' }, h(IconMonitor, { size: 15 })),
                          h('span', null,
                            h('span', { className: 'dsh-wsl-mode-title', style: { display: 'block' } }, t('modeWindows')),
                            h('span', { className: 'dsh-wsl-mode-tag' }, t('modeWindowsTag')),
                          ),
                        ),
                        h('span', { className: 'dsh-wsl-mode-desc' }, t('modeWindowsDesc')),
                        draft.mode === 'windows' ? h('span', { className: 'dsh-wsl-mode-check' }, h(IconCheck, { size: 14 })) : null,
                      ),
                      h('button', {
                        type: 'button', role: 'radio', 'aria-checked': draft.mode === 'wsl',
                        className: 'dsh-wsl-mode', disabled: saving,
                        onClick: () => { setDraft(previous => ({ ...previous, mode: 'wsl' })); setNotice(null) },
                      },
                        h('span', { className: 'dsh-wsl-mode-head' },
                          h('span', { className: 'dsh-wsl-mode-icon' }, h(IconTerminal, { size: 15 })),
                          h('span', null,
                            h('span', { className: 'dsh-wsl-mode-title', style: { display: 'block' } }, t('modeWsl')),
                            h('span', { className: 'dsh-wsl-mode-tag' }, t('modeWslTag')),
                          ),
                        ),
                        h('span', { className: 'dsh-wsl-mode-desc' }, t('modeWslDesc')),
                        draft.mode === 'wsl' ? h('span', { className: 'dsh-wsl-mode-check' }, h(IconCheck, { size: 14 })) : null,
                      ),
                    ),
                  ),

                  h('div', { className: 'dsh-wsl-field-grid' },
                    h('div', { className: 'dsh-wsl-field' },
                      h('label', { className: 'dsh-wsl-label', htmlFor: 'dsh-wsl-windows-root' }, t('windowsRootLabel')),
                      h('input', {
                        id: 'dsh-wsl-windows-root', className: 'dsh-wsl-input dsh-wsl-input-mono', type: 'text',
                        value: draft.windowsRoot, disabled: saving, spellCheck: false, autoComplete: 'off',
                        placeholder: 'D:\\projects\\app',
                        onChange: (event) => { setDraft(previous => ({ ...previous, windowsRoot: event.target.value })); setNotice(null) },
                      }),
                      h('span', { className: 'dsh-wsl-help' }, t('windowsRootHint')),
                    ),
                    h('div', { className: 'dsh-wsl-field' },
                      h('label', { className: 'dsh-wsl-label', htmlFor: 'dsh-wsl-wsl-root' }, t('wslRootLabel')),
                      h('input', {
                        id: 'dsh-wsl-wsl-root', className: 'dsh-wsl-input dsh-wsl-input-mono', type: 'text',
                        value: draft.wslRoot, disabled: saving, spellCheck: false, autoComplete: 'off',
                        placeholder: t('wslRootPlaceholder'),
                        onChange: (event) => { setDraft(previous => ({ ...previous, wslRoot: event.target.value })); setNotice(null) },
                      }),
                      h('span', { className: 'dsh-wsl-help' }, t('wslRootHint')),
                    ),
                  ),

                  h('div', { className: 'dsh-wsl-mapping' },
                    h('span', { className: 'dsh-wsl-mapping-title' }, t('mappingTitle')),
                    h('div', { className: 'dsh-wsl-mapping-row' },
                      h('span', { className: 'dsh-wsl-mapping-key' }, t('wslPath')),
                      h('span', { className: 'dsh-wsl-mapping-value' }, previewLinux || t('mappingUnavailable')),
                    ),
                    h('div', { className: 'dsh-wsl-mapping-row' },
                      h('span', { className: 'dsh-wsl-mapping-key' }, t('windowsPath')),
                      h('span', { className: 'dsh-wsl-mapping-value' }, previewWindows || t('mappingUnavailable')),
                    ),
                  ),

                  notice !== null ? h('div', {
                    ref: noticeRef, className: 'dsh-wsl-notice', 'data-kind': notice.kind,
                    role: notice.kind === 'error' ? 'alert' : 'status',
                    style: { marginTop: 14, marginBottom: 0 },
                  }, notice.text) : null,

                  h('div', { className: 'dsh-wsl-form-actions' },
                    h('button', {
                      type: 'button', className: 'dsh-wsl-btn dsh-wsl-btn-primary',
                      disabled: saving, onClick: () => { void applySettings() },
                    }, saving ? t('applying') : t('apply')),
                    h('button', {
                      type: 'button', className: 'dsh-wsl-btn dsh-wsl-btn-ghost',
                      disabled: saving || !dirty, onClick: resetDraft,
                    }, t('reset')),
                    h('span', { className: 'dsh-wsl-form-note', role: 'status' }, dirty ? t('dirty') : t('clean')),
                  ),
                ),

                h('section', {
                  className: 'dsh-wsl-card', id: 'dsh-wsl-console', ref: consoleRef,
                  'aria-labelledby': 'dsh-wsl-console-title', style: { scrollMarginTop: 16 },
                },
                  h('div', { className: 'dsh-wsl-card-head' },
                    h('div', null,
                      h('h2', { className: 'dsh-wsl-card-title', id: 'dsh-wsl-console-title' }, t('consoleTitle')),
                      h('p', { className: 'dsh-wsl-card-subtitle' }, consoleHint),
                    ),
                  ),
                  h('div', { className: 'dsh-wsl-console' },
                    h('div', {
                      className: 'dsh-wsl-console-log', role: 'log', 'aria-live': 'polite',
                      'aria-label': t('consoleTitle'), ref: logRef,
                    },
                      records.length === 0 ? h('div', { className: 'dsh-wsl-console-empty' },
                        h('strong', { style: { color: 'var(--dsw-alias-label-primary)', fontWeight: 600 } }, t('emptyConsoleTitle')),
                        h('span', null, t('emptyConsoleHint')),
                        h('div', { className: 'dsh-wsl-suggestions' },
                          suggestions.map(suggestion => h('button', {
                            key: suggestion, type: 'button', className: 'dsh-wsl-suggestion',
                            disabled: commandDisabled,
                            onClick: () => { void runCommandText(suggestion) },
                          }, suggestion)),
                        ),
                      ) : records.map(record => h(ConsoleEntry, { key: record.id, record, t })),
                    ),
                    h('form', {
                      className: 'dsh-wsl-console-form',
                      onSubmit: (event) => { event.preventDefault(); void runCommandText() },
                    },
                      h('span', { className: 'dsh-wsl-console-prefix', 'aria-hidden': true }, '$'),
                      h('input', {
                        ref: inputRef, className: 'dsh-wsl-console-input', type: 'text',
                        value: command, disabled: commandDisabled, spellCheck: false, autoComplete: 'off',
                        placeholder: commandDisabled && !saved.available ? t('unavailable') : t('commandPlaceholder'),
                        'aria-label': t('commandAria'),
                        onChange: (event) => { setCommand(event.target.value) },
                        onKeyDown: onCommandKeyDown,
                      }),
                      h('button', {
                        type: 'submit', className: 'dsh-wsl-btn dsh-wsl-btn-primary dsh-wsl-btn-sm',
                        disabled: commandDisabled || command.trim().length === 0,
                      }, running ? t('running') : t('run')),
                    ),
                  ),
                  h('div', { className: 'dsh-wsl-console-foot' },
                    h('span', { className: 'dsh-wsl-inline-code' }, `${saved.distro || '—'} · ${saved.linuxRoot || '—'}`),
                    h('button', {
                      type: 'button', className: 'dsh-wsl-btn dsh-wsl-btn-ghost dsh-wsl-btn-sm',
                      disabled: records.length === 0 || running,
                      onClick: () => { setRecords([]); setNotice(null) },
                    }, t('clear')),
                  ),
                ),
              ),

              h('aside', { className: 'dsh-wsl-aside', 'aria-label': t('asideTitle') },
                h('section', { className: 'dsh-wsl-card' },
                  h('div', { className: 'dsh-wsl-aside-section' },
                    h('h2', { className: 'dsh-wsl-aside-title' }, t('asideTitle')),
                    h('dl', { className: 'dsh-wsl-kv' },
                      h('div', { className: 'dsh-wsl-kv-row' },
                        h('dt', null, t('asideMode')),
                        h('dd', null, modeLabel),
                      ),
                      h('div', { className: 'dsh-wsl-kv-row' },
                        h('dt', null, t('asideDistro')),
                        h('dd', null, saved.distro || t('none')),
                      ),
                      h('div', { className: 'dsh-wsl-kv-row' },
                        h('dt', null, t('asideLinuxRoot')),
                        h('dd', { className: 'mono' }, saved.linuxRoot || t('none')),
                      ),
                      h('div', { className: 'dsh-wsl-kv-row' },
                        h('dt', null, t('asideWindowsView')),
                        h('dd', { className: 'mono' }, saved.windowsView || t('none')),
                      ),
                      saved.workspace ? h('div', { className: 'dsh-wsl-kv-row' },
                        h('dt', null, t('asideWorkspace')),
                        h('dd', null,
                          h('span', null, saved.workspace.title),
                          h('span', { className: 'dsh-wsl-workspace-path' }, saved.workspace.path),
                        ),
                      ) : null,
                      saved.status?.kernel ? h('div', { className: 'dsh-wsl-kv-row' },
                        h('dt', null, t('asideKernel')),
                        h('dd', { className: 'mono' }, saved.status.kernel),
                      ) : null,
                      saved.status?.user ? h('div', { className: 'dsh-wsl-kv-row' },
                        h('dt', null, t('asideUser')),
                        h('dd', null, saved.status.user),
                      ) : null,
                    ),
                    !saved.workspace && saved.workspaceError ? h('p', {
                      className: 'dsh-wsl-tool-note', 'data-missing': 'true',
                    }, t('workspaceSyncError', { message: saved.workspaceError })) : null,
                    saved.mode === 'wsl' ? h('p', {
                      className: 'dsh-wsl-aside-text', style: { marginTop: 9 },
                    }, t('uncHint')) : null,
                  ),
                  h('div', { className: 'dsh-wsl-aside-section' },
                    h('h2', { className: 'dsh-wsl-aside-title' }, t('toolsTitle')),
                    saved.status === null
                      ? h('p', { className: 'dsh-wsl-aside-text' }, t('toolsUnavailable'))
                      : h(React.Fragment, null,
                        h('ul', { className: 'dsh-wsl-tool-list' },
                          TOOL_ORDER.map(name => {
                            const available = toolNames.has(name)
                            const tool = (saved.status?.tools || []).find(item => item.name === name)
                            return h('li', {
                              key: name, className: 'dsh-wsl-tool', 'data-available': String(available),
                              title: tool ? tool.path : t('toolsMissing'),
                              'aria-label': t(available ? 'toolPresent' : 'toolMissing', { name }),
                            },
                              h('span', { className: 'dsh-wsl-tool-mark', 'aria-hidden': true }, available ? '✓' : '–'),
                              name,
                            )
                          }),
                        ),
                        h('p', {
                          className: 'dsh-wsl-tool-note',
                          'data-missing': String(missingTools.length > 0),
                        }, missingTools.length > 0
                          ? t('toolsMissingList', { names: missingTools.join(', ') })
                          : t('toolsAllFound', { count: TOOL_ORDER.length })),
                      ),
                  ),
                  h('div', { className: 'dsh-wsl-aside-section' },
                    h('h2', { className: 'dsh-wsl-aside-title' }, t('sessionsTitle')),
                    saved.terminals.length === 0
                      ? h('p', { className: 'dsh-wsl-aside-text' }, t('sessionsEmpty'))
                      : h('ul', { className: 'dsh-wsl-list' },
                        saved.terminals.map(terminal => h('li', { key: terminal.sessionId, className: 'dsh-wsl-session' },
                          h('span', { className: 'dsh-wsl-session-id' }, terminal.name ? `${terminal.sessionId} · ${terminal.name}` : terminal.sessionId),
                          h('span', { className: 'dsh-wsl-session-cwd' }, t('sessionMeta', { pid: terminal.pid ?? '—', cwd: terminal.cwd })),
                        )),
                      ),
                  ),
                ),
                h('section', { className: 'dsh-wsl-card' },
                  h('h2', { className: 'dsh-wsl-aside-title' }, t('howTitle')),
                  h('ul', { className: 'dsh-wsl-list' },
                    h('li', null, t('howExec')),
                    h('li', null, t('howFs')),
                    h('li', null, t('howTerminal')),
                    h('li', null, t('howEnv')),
                  ),
                ),
                h('section', { className: 'dsh-wsl-card dsh-wsl-safety' },
                  h('h2', { className: 'dsh-wsl-aside-title' }, t('safetyTitle')),
                  h('p', { className: 'dsh-wsl-aside-text' }, t('safetyBody')),
                ),
                !saved.persisted && saved.persistenceError
                  ? h('section', { className: 'dsh-wsl-card' },
                    h('p', { className: 'dsh-wsl-aside-text' }, t('persistenceNotice', { message: saved.persistenceError })),
                  )
                  : null,
              ),
            ),
          ),
        ),
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'wsl-terminal: dictionaries')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 5,
          locale: NS,
          label: () => t('panel'),
        }, WslIcon))
        const openWorkspace = async (workspaceId, path) => {
          const uiWorkspace = ctx.get?.('uiWorkspace')
          if (uiWorkspace?.openWorkspace === undefined) throw new Error('当前客户端不支持切换工作区')
          // Ensure this browser's Workspace model knows the id before navigating;
          // the unary create is idempotent and merges the returned Workspace.
          const workspacesService = ctx.get?.('workspaces')
          if (workspacesService?.create !== undefined && typeof path === 'string') {
            try {
              await workspacesService.create({ path })
            } catch { /* the follow stream may still deliver the Workspace */ }
          }
          await uiWorkspace.openWorkspace(workspaceId)
        }
        const ensureWorkspace = async (path) => {
          const workspacesService = ctx.get?.('workspaces')
          if (workspacesService?.create !== undefined && typeof path === 'string') await workspacesService.create({ path })
        }
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ openWorkspace, ensureWorkspace }),
        }, WslPage))
      },
    }
  },
})
