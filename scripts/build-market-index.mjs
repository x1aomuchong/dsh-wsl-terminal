#!/usr/bin/env node
/** Build the self-hosted DSH plugin index in site/index.json.
 *
 *   node scripts/build-market-index.mjs --npm
 *   node scripts/build-market-index.mjs --git [commit]
 *
 * `--npm` reads published versions from the npm registry (run it after
 * `npm publish`). `--git` pins the repository's current package.json to a
 * commit, which lets Discover install the plugin before an npm release exists.
 */

import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO_URL = 'https://github.com/x1aomuchong/dsh-wsl-terminal'
const PACKAGE_NAME = 'dsh-wsl-terminal'
const PUBLIC_INDEX_URL = 'https://x1aomuchong.github.io/dsh-wsl-terminal/index.json'
const args = process.argv.slice(2)
const useGit = args.includes('--git')
const useNpm = args.includes('--npm')
if (useGit === useNpm) {
  throw new Error('Pass exactly one of --npm or --git [commit].')
}

const readJson = async (relative) => JSON.parse(await readFile(path.join(ROOT, relative), 'utf8'))
const pkg = await readJson('package.json')
if (pkg.name !== PACKAGE_NAME) {
  throw new Error(`package.json name is ${JSON.stringify(pkg.name)}, expected ${JSON.stringify(PACKAGE_NAME)}.`)
}

function engineField(manifest) {
  return manifest?.engines?.dsh ? { engines: { dsh: manifest.engines.dsh } } : {}
}

function publishSeconds(value, label) {
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) throw new Error(`Invalid publish time for ${label}: ${JSON.stringify(value)}`)
  return Math.floor(ms / 1000)
}

let versions
if (useGit) {
  const at = args.indexOf('--git')
  const requested = args[at + 1]
  if (requested !== undefined && !/^[0-9a-f]{40}$/.test(requested)) {
    throw new Error(`--git expects a full 40-hex commit SHA, got ${JSON.stringify(requested)}`)
  }
  const commit = requested ?? execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`Not a full commit SHA: ${commit}`)
  const seconds = Number(execFileSync('git', ['show', '-s', '--format=%ct', commit], { cwd: ROOT, encoding: 'utf8' }).trim())
  const manifest = JSON.parse(execFileSync('git', ['show', `${commit}:package.json`], { cwd: ROOT, encoding: 'utf8' }))
  if (manifest.name !== PACKAGE_NAME) throw new Error(`Commit ${commit} package name is ${manifest.name}`)
  versions = [{
    version: manifest.version,
    publishTimestamp: seconds,
    source: { type: 'git', url: REPO_URL, commit },
    ...engineField(manifest),
  }]
} else {
  const response = await fetch(`https://registry.npmjs.org/${PACKAGE_NAME}`, {
    headers: { accept: 'application/json', 'user-agent': 'dsh-wsl-terminal-index-builder' },
  })
  if (!response.ok) throw new Error(`npm registry answered ${response.status} for ${PACKAGE_NAME}`)
  const document = await response.json()
  versions = Object.entries(document.versions ?? {}).flatMap(([version, manifest]) => {
    if (manifest.deprecated || manifest.private || !manifest.dsh?.bundle) return []
    const published = document.time?.[version]
    if (published === undefined) throw new Error(`npm registry has no publish time for ${PACKAGE_NAME}@${version}`)
    return [{
      version,
      publishTimestamp: publishSeconds(published, `${PACKAGE_NAME}@${version}`),
      source: { type: 'npm' },
      ...engineField(manifest),
    }]
  })
  if (versions.length === 0) throw new Error(`${PACKAGE_NAME} has no installable npm versions yet; publish it first or use --git.`)
}

const [en, zh] = await Promise.all([readJson('locale/en.json'), readJson('locale/zh.json')])
const index = {
  format: 1,
  title: { en: 'WSL plugins by x1aomuchong', zh: 'x1aomuchong 的 WSL 插件' },
  description: {
    en: 'Plugins that bring Windows + WSL development into DeepSeek Harness.',
    zh: '把 Windows + WSL 开发体验带进 DeepSeek Harness 的插件。',
  },
  metadata: {
    categories: {
      terminal: { title: { en: 'Terminal & shell', zh: '终端与 Shell' } },
    },
    labels: {
      windows: { title: { en: 'Windows', zh: 'Windows' } },
      wsl: { title: { en: 'WSL', zh: 'WSL' } },
      terminal: { title: { en: 'Terminal', zh: '终端' } },
    },
  },
  plugins: [
    {
      name: PACKAGE_NAME,
      title: { en: en.meta.title, zh: zh.meta.title },
      description: {
        en: 'Run Linux toolchains, read and edit WSL files, open persistent bash terminals, and keep DSH workspaces in sync with WSL projects.',
        zh: '在 Windows 侧的 DSH 中使用 Linux 工具链、读写 WSL 文件、打开持久 bash 终端，并让 DSH 工作区跟随 WSL 项目。',
      },
      icon: 'icon.svg',
      author: 'MuChen Xiao (x1aomuchong)',
      homepage: `${REPO_URL}#readme`,
      repository: { url: REPO_URL },
      metadata: {
        category: 'terminal',
        keywords: pkg.keywords,
        labels: ['windows', 'wsl', 'terminal'],
      },
      versions,
    },
  ],
}

await mkdir(path.join(ROOT, 'site'), { recursive: true })
await writeFile(path.join(ROOT, 'site', 'index.json'), `${JSON.stringify(index, null, 2)}\n`, 'utf8')
await writeFile(path.join(ROOT, 'site', 'icon.svg'), await readFile(path.join(ROOT, 'icon.svg')))
const summary = versions.map(version => `${version.version} (${version.source.type}${version.source.commit ? ` ${version.source.commit.slice(0, 7)}` : ''})`).join(', ')
console.log(`Wrote site/index.json for ${PACKAGE_NAME}: ${summary}`)
console.log(`Public URL: ${PUBLIC_INDEX_URL}`)
