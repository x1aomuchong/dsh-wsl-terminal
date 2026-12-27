/** Host plugin: shared WSL environment, panel routes, sidebar workspace sync, and agent tools. */

import { buildGuidance } from './lib/guidance.js'
import { WslManager } from './lib/manager.js'
import { registerRoutes } from './lib/routes.js'
import { registerTools } from './lib/tools.js'

/** Cordis plugin name. */
export const name = 'wsl-terminal'
/** Core services needed to register model-facing tools and guidance. */
export const inject = ['tools', 'systemPrompt']

/**
 * Activate the bundle.
 * @param {object} ctx Host plugin context.
 * @param {object} [config] optional defaults for mode, distro, roots, and bounds.
 */
export function apply(ctx, config = {}) {
  const manager = new WslManager(ctx, config)
  ctx.effect(() => () => manager.dispose(), 'wsl-terminal: manager')

  registerTools(ctx, manager)
  registerRoutes(ctx, manager)

  ctx.inject(['subprocess'], (subprocessCtx) => {
    manager.setSubprocess(subprocessCtx.get('subprocess'))
  })
  ctx.inject(['workspaceRegistry'], (workspaceCtx) => {
    manager.setWorkspaceRegistry(workspaceCtx.get('workspaceRegistry'))
  })

  let disposePrompt
  const installPrompt = () => {
    if (!manager.isReady()) return
    try { disposePrompt?.() } catch { /* an earlier disposer is idempotent */ }
    disposePrompt = ctx.systemPrompt.section({
      name: 'wsl:toolchain',
      order: 1715,
      text: buildGuidance(manager),
      replacement: 'WSL toolchain environment changed.',
      retirement: 'The WSL Terminal plugin is no longer available. Its WSL toolchain guidance no longer applies.',
    })
  }
  const unsubscribe = manager.onChange(installPrompt)
  ctx.effect(() => () => {
    unsubscribe()
    try { disposePrompt?.() } catch { /* plugin teardown */ }
  }, 'wsl-terminal: guidance')
  manager.ready.then(installPrompt, installPrompt)
}
