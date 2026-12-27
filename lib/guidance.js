/** Model guidance generated from the current shared WSL environment. */

import { wslToWindowsPath } from './wsl-path.js'

/**
 * @param {import('./manager.js').WslManager} manager shared WSL manager.
 * @returns {string} concise prompt section for the WSL toolchain.
 */
export function buildGuidance(manager) {
  const state = manager.state
  const roots = manager.effectiveRoots()
  const distrosKnown = manager.distros.length > 0
  const usable = manager.probe?.available === true
    && state.distro.length > 0
    && (!distrosKnown || manager.distros.includes(state.distro))

  if (!usable) {
    const reason = manager.initError || manager.probe?.error || 'WSL is unavailable'
    return [
      '## WSL toolchain',
      `The WSL Terminal plugin is loaded, but WSL is currently unavailable (${reason}).`,
      'Do not claim to run Linux commands or edit WSL files. Tell the user to check WSL and refresh the WSL Terminal panel in the left sidebar; wsl_environment reports the current state.',
    ].join('\n')
  }

  const linuxRoot = roots.linuxRoot.startsWith('/') ? roots.linuxRoot : manager.resolveWslRoot()
  const windowsView = roots.linuxRoot.startsWith('/') ? roots.windowsView : wslToWindowsPath(linuxRoot, state.distro)
  const lines = [
    '## WSL toolchain',
    `Windows-side DSH can use WSL distro "${state.distro}". Active toolchain filesystem mode: ${state.mode === 'windows' ? 'WINDOWS filesystem' : 'WSL filesystem'}.`,
  ]

  if (state.mode === 'windows') {
    lines.push(
      `- Files: the project stays on the Windows filesystem, so Windows-native read/write/edit tools keep their paths. WSL sees the calling session's Windows folder under /mnt/<drive>/... (configured root ${state.windowsRoot} -> ${linuxRoot}).`,
      '- Commands: use wsl_exec for Linux toolchain commands. Its default cwd follows the calling session\'s Windows folder mapped into WSL; pass cwd for another Linux or Windows path.',
    )
  } else {
    lines.push(
      `- Files: the project lives inside the WSL filesystem at ${linuxRoot} (Windows view ${windowsView}). Use wsl_fs for read/write/edit/list/stat/mkdir because Windows-native file tools do not address these Linux paths.`,
      `- Commands: use wsl_exec for Linux commands; its default cwd is ${linuxRoot}.`,
    )
  }

  lines.push(
    '- Environment: wsl_environment {action:"get"} inspects the selection; {action:"set", ...} changes it. The selection is global to this DSH profile, so change it only when the user asks or agrees.',
    '- Sidebar workspace: the plugin keeps a DSH workspace for the active root. WSL mode registers it as "WSL · <folder>" using the root\'s UNC view (\\\\wsl.localhost\\<distro>\\...) and applying from the workbench opens it. Treat the UNC path as workspace identity only; use wsl_fs, wsl_exec, and wsl_terminal for WSL project work because Windows-native tools do not reliably operate on WSL paths.',
    '- Persistent shell: use wsl_terminal {action:"open"} to open a persistent interactive WSL bash terminal; omit cwd to start in the active root (Windows mode: the session folder mapped into WSL; WSL mode: the selected WSL root). Keep the returned session_id and use wsl_terminal actions send/read/signal/close/list. Prefer wsl_exec for bounded one-shot commands.',
    '- Safety: WSL commands and WSL terminals run with the WSL user\'s permissions outside DSH\'s Windows sandbox, while DSH approval still applies. Read-only sessions refuse WSL execution, file writes, and terminals. Do not use WSL to bypass a read-only or workspace-write boundary.',
  )
  return lines.join('\n')
}
