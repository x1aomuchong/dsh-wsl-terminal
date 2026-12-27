#!/usr/bin/env node
/** Validate site/index.json with DSH's own format-1 validator. */

import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { marketInstallTarget, parseMarketIndex } from '@deepseek-ai/dsh-plugin-market-index'

const publicUrl = process.env.INDEX_URL ?? 'https://x1aomuchong.github.io/dsh-wsl-terminal/index.json'
const indexPath = fileURLToPath(new URL('../site/index.json', import.meta.url))
const document = JSON.parse(await readFile(indexPath, 'utf8'))
const index = parseMarketIndex(document, publicUrl)
const plugin = index.plugins.find(entry => entry.name === 'dsh-wsl-terminal')
if (plugin === undefined) throw new Error('The index does not list dsh-wsl-terminal.')
for (const version of plugin.versions) {
  const target = marketInstallTarget(plugin.name, version)
  console.log(`${plugin.name}@${version.version} -> ${target.spec}${target.registry ? ` (registry ${target.registry})` : ''}`)
}
console.log(`Index valid: ${index.plugins.length} plugin(s), icon ${plugin.icon ?? '(none)'}, base ${publicUrl}`)
