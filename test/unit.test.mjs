import assert from 'node:assert/strict'
import test from 'node:test'
import {
  expandTilde,
  normalizePosix,
  posixContains,
  windowsToWslPath,
  wslToWindowsPath,
} from '../lib/wsl-path.js'
import { BoundedTextBuffer, TerminalSanitizer } from '../lib/terminal-session.js'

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
