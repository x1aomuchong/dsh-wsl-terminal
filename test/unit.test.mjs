import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  expandTilde,
  normalizePosix,
  posixContains,
  windowsToWslPath,
  wslToWindowsPath,
} from '../lib/wsl-path.js'
import { BoundedTextBuffer, TerminalSanitizer } from '../lib/terminal-session.js'
import { WslManager } from '../lib/manager.js'

test('path normalization collapses separators and dot segments', () => {
  assert.equal(normalizePosix('/a//b/./c/../d/'), '/a/b/d')
  assert.equal(normalizePosix('/../../x'), '/x')
  assert.equal(normalizePosix('/'), '/')
  assert.throws(() => normalizePosix(''))
})

test('Windows drive paths map to /mnt and back', () => {
  assert.equal(windowsToWslPath('D:\\work\\project', 'Ubuntu-24.04'), '/mnt/d/work/project')
  assert.equal(windowsToWslPath('C:/Users/me/file.txt'), '/mnt/c/Users/me/file.txt')
  assert.equal(windowsToWslPath('D:\\'), '/mnt/d')
  assert.equal(wslToWindowsPath('/mnt/d/work/project', 'Ubuntu-24.04'), 'D:\\work\\project')
  assert.equal(wslToWindowsPath('/mnt/c', 'Ubuntu-24.04'), 'C:\\')
})

test('WSL UNC paths map to Linux and back', () => {
  assert.equal(windowsToWslPath('\\\\wsl.localhost\\Ubuntu-24.04\\home\\me\\app', 'Ubuntu-24.04'), '/home/me/app')
  assert.equal(windowsToWslPath('\\\\wsl$\\Ubuntu-24.04\\home\\me', 'Ubuntu-24.04'), '/home/me')
  assert.equal(windowsToWslPath('\\\\wsl.localhost\\Ubuntu-24.04\\', 'Ubuntu-24.04'), '/')
  assert.throws(
    () => windowsToWslPath('\\\\wsl.localhost\\Debian\\home\\me', 'Ubuntu-24.04'),
    /Debian/,
  )
  assert.equal(wslToWindowsPath('/home/me', 'Ubuntu-24.04'), '\\\\wsl.localhost\\Ubuntu-24.04\\home\\me')
  assert.equal(wslToWindowsPath('/', 'Ubuntu-24.04'), '\\\\wsl.localhost\\Ubuntu-24.04\\')
})

test('tilde expansion and containment', () => {
  assert.equal(expandTilde('~', '/home/me'), '/home/me')
  assert.equal(expandTilde('~/app', '/home/me'), '/home/me/app')
  assert.equal(expandTilde('/abs', '/home/me'), '/abs')
  assert.equal(expandTilde('~', undefined), '~')
  assert.equal(posixContains('/workspace', '/workspace/a'), true)
  assert.equal(posixContains('/workspace', '/workspace-other/a'), false)
  assert.equal(posixContains('/workspace', '/workspace'), true)
  assert.equal(posixContains('/', '/anything'), true)
})

test('sanitizer strips controls, preserves text, and detects split prompt markers', () => {
  const sanitizer = new TerminalSanitizer()
  const first = sanitizer.push('\x1b]133;')
  assert.equal(first.text, '')
  const second = sanitizer.push('D;0\x07wsl> ')
  assert.equal(second.prompt, true)
  assert.equal(second.text, 'wsl> ')

  const csi = sanitizer.push('\x1b[3')
  assert.equal(csi.text, '')
  assert.equal(sanitizer.push('1mred\x1b[0m').text, 'red')

  assert.equal(sanitizer.push('a\r').text, 'a\n')
  assert.equal(sanitizer.push('\nb').text, 'b')
  assert.equal(sanitizer.push('abc\b').text, 'ab')
})

test('bounded buffer trims by lines and bytes and reports truncation', () => {
  const lines = new BoundedTextBuffer(1024, 3)
  lines.append('1\n2\n3\n4\n')
  assert.equal(lines.truncated, true)
  assert.equal(lines.snapshot().text, '3\n4\n')

  const bytes = new BoundedTextBuffer(5, 100)
  bytes.append('abcdefghij')
  assert.equal(bytes.truncated, true)
  assert.equal(bytes.snapshot().text, 'fghij')

  const consumed = bytes.consume()
  assert.equal(consumed.delta, 'fghij')
  assert.equal(bytes.snapshot().text, '')
  assert.equal(bytes.snapshot().truncated, false)
})

test('workspace sync maps WSL roots to titled UNC workspaces and Windows roots to local workspaces', async () => {
  const created = []
  const registry = {
    async create(path, title) {
      created.push({ path, title })
      return {
        id: `workspace-${created.length}`,
        title: title ?? 'dsh-wsl-terminal',
        defaultEnvironmentId: 'environment',
      }
    },
    environments: { mainDirectory: () => created.at(-1).path },
  }
  const manager = Object.create(WslManager.prototype)
  manager.ctx = { get: name => (name === 'workspaceRegistry' ? registry : undefined) }
  manager.workspaceRegistry = registry
  manager.workspaceChain = Promise.resolve()
  manager.workspaceInfo = null
  manager.workspaceError = null
  manager.probe = { available: true, home: '/home/me' }
  manager.state = {
    mode: 'wsl',
    distro: 'Ubuntu-24.04',
    windowsRoot: 'D:\\work\\app',
    wslRoot: '/home/me/app',
  }

  const wslInfo = await manager.syncWorkspace()
  assert.equal(wslInfo.mode, 'wsl')
  assert.equal(wslInfo.title, 'WSL · app')
  assert.equal(wslInfo.path, '\\\\wsl.localhost\\Ubuntu-24.04\\home\\me\\app')
  assert.deepEqual(created.at(-1), {
    path: '\\\\wsl.localhost\\Ubuntu-24.04\\home\\me\\app',
    title: 'WSL · app',
  })

  manager.state = { ...manager.state, mode: 'windows' }
  const windowsInfo = await manager.syncWorkspace()
  assert.equal(windowsInfo.mode, 'windows')
  assert.equal(windowsInfo.path, 'D:\\work\\app')
  assert.deepEqual(created.at(-1), { path: 'D:\\work\\app', title: undefined })

  manager.workspaceRegistry = {
    async create() { throw new Error('workspace feed unavailable') },
    environments: { mainDirectory: () => '' },
  }
  manager.state = { ...manager.state, mode: 'wsl' }
  const failed = await manager.syncWorkspace()
  assert.equal(failed, null)
  assert.equal(manager.workspaceInfo, null)
  assert.match(manager.workspaceError, /workspace feed unavailable/)
})

test('published package identity is consistent across the manifest, patch, and client loader', async () => {
  const read = (relative) => readFile(new URL(`../${relative}`, import.meta.url), 'utf8')
  const pkg = JSON.parse(await read('package.json'))
  assert.equal(pkg.name, 'dsh-wsl-terminal')
  assert.equal(pkg.private, undefined)
  assert.equal(pkg.license, 'MIT')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.exports['./client'], './client.js')
  assert.match(await read('cordis.patch.yml'), /name:\s*'dsh-wsl-terminal'/)
  assert.match(await read('client.js'), /id:\s*'dsh-wsl-terminal'/)
  for (const file of ['LICENSE', 'README.md', 'README.zh-CN.md', 'icon.svg']) {
    assert.ok((await read(file)).length > 0, `${file} should not be empty`)
  }
  const en = JSON.parse(await read('locale/en.json'))
  const zh = JSON.parse(await read('locale/zh.json'))
  assert.equal(typeof en.meta.title, 'string')
  assert.equal(typeof zh.meta.title, 'string')
})
