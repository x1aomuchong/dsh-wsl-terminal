/** Pure path translations shared by the Host service, tools, and tests. */

/**
 * Normalize an absolute POSIX path, collapsing duplicate separators and dot segments.
 * @param {string} input absolute Linux path.
 * @returns {string} normalized absolute path without a trailing slash (except `/`).
 */
export function normalizePosix(input) {
  if (typeof input !== 'string' || input.length === 0) throw new Error('路径不能为空')
  if (input.includes('\0')) throw new Error('路径不能包含 NUL 字符')
  const parts = []
  for (const segment of input.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      parts.pop()
      continue
    }
    parts.push(segment)
  }
  return `/${parts.join('/')}`
}

/**
 * @param {string} input candidate path.
 * @returns {boolean} whether the input is an absolute Windows drive or UNC path.
 */
export function isWindowsAbsolute(input) {
  return typeof input === 'string' && (/^[A-Za-z]:[\\/]/.test(input.trim()) || /^[\\/]{2}/.test(input.trim()))
}

/**
 * Translate a Windows path (or pass through an absolute Linux path) to its WSL view.
 * @param {string} input Windows drive path, `\\wsl.localhost\<distro>\...` UNC path, or Linux path.
 * @param {string} [distro] selected distribution, used to reject a foreign WSL UNC root.
 * @returns {string} absolute Linux path.
 */
export function windowsToWslPath(input, distro = '') {
  if (typeof input !== 'string') throw new Error('路径必须是字符串')
  const raw = input.trim()
  if (raw.length === 0) throw new Error('路径不能为空')
  if (raw.includes('\0')) throw new Error('路径不能包含 NUL 字符')
  if (raw.startsWith('/') && !raw.startsWith('//')) return normalizePosix(raw)

  if (/^[A-Za-z]:[\\/]/.test(raw)) {
    const drive = raw[0].toLowerCase()
    const rest = raw.slice(2).replaceAll('\\', '/')
    return normalizePosix(`/mnt/${drive}${rest.startsWith('/') ? rest : `/${rest}`}`)
  }

  let unified = raw.replaceAll('\\', '/')
  if (unified.startsWith('//?/UNC/')) unified = `//${unified.slice(8)}`
  const unc = unified.match(/^\/\/(?:wsl\.localhost|wsl\$)\/([^/]+)(\/.*)?$/i)
  if (unc !== null) {
    const pathDistro = unc[1]
    if (distro.length > 0 && pathDistro.toLowerCase() !== distro.toLowerCase()) {
      throw new Error(`路径属于 WSL 发行版“${pathDistro}”，当前选择的发行版是“${distro}”`)
    }
    return normalizePosix(unc[2] ?? '/')
  }

  throw new Error(`仅支持 Windows 盘符路径或 \\\\wsl.localhost\\<发行版> 路径，收到：${raw}`)
}

/**
 * Translate an absolute Linux path to the Windows view used in the panel.
 * @param {string} input absolute Linux path.
 * @param {string} [distro] distribution name for the WSL UNC share.
 * @returns {string} Windows drive path for `/mnt/<drive>` or a `\\wsl.localhost` UNC path.
 */
export function wslToWindowsPath(input, distro = '') {
  const p = normalizePosix(input)
  const mount = p.match(/^\/mnt\/([a-zA-Z])(?:\/(.*))?$/)
  if (mount !== null) {
    const rest = (mount[2] ?? '').replaceAll('/', '\\')
    return `${mount[1].toUpperCase()}:\\${rest}`
  }
  if (p === '/') return distro.length > 0 ? `\\\\wsl.localhost\\${distro}\\` : '\\'
  return distro.length > 0 ? `\\\\wsl.localhost\\${distro}${p.replaceAll('/', '\\')}` : p
}

/**
 * Expand a leading `~` using a probed WSL home directory.
 * @param {string} input path possibly starting with `~`.
 * @param {string | undefined} home Linux home directory.
 * @returns {string} expanded path (unchanged when home is unknown).
 */
export function expandTilde(input, home) {
  if (typeof home !== 'string' || home.length === 0) return input
  if (input === '~') return normalizePosix(home)
  if (input.startsWith('~/')) return normalizePosix(`${home}/${input.slice(2)}`)
  return input
}

/**
 * @param {string} root candidate writable root.
 * @param {string} target candidate target path.
 * @returns {boolean} whether target is root itself or inside root.
 */
export function posixContains(root, target) {
  const normalizedRoot = normalizePosix(root)
  const normalizedTarget = normalizePosix(target)
  if (normalizedRoot === '/') return true
  return normalizedTarget === normalizedRoot || normalizedTarget.startsWith(`${normalizedRoot}/`)
}

/**
 * Extract the final segment of a normalized POSIX path.
 * @param {string} input absolute Linux path.
 * @returns {string} basename.
 */
export function posixBasename(input) {
  const p = normalizePosix(input)
  if (p === '/') return '/'
  return p.slice(p.lastIndexOf('/') + 1)
}
