/** Authenticated same-origin HTTP routes backing the WSL Terminal panel. */

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

async function readJson(request) {
  const type = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
  if (type !== 'application/json') throw new Error('请求必须使用 application/json')
  let body
  try {
    body = await request.json()
  } catch {
    throw new Error('请求体不是有效的 JSON')
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new Error('请求体必须是 JSON 对象')
  return body
}

/**
 * Register the panel's exact owner-only Fetch routes below DSH's authenticated `/api` channel.
 * Each operation delegates to the same WslManager methods used by the agent tools.
 * @param {object} ctx Host plugin context.
 * @param {import('./manager.js').WslManager} manager shared WSL manager.
 */
export function registerRoutes(ctx, manager) {
  ctx.inject(['connection'], (connectionCtx) => {
    const register = (path, methods, handler) => {
      connectionCtx.connection.fetch.register({
        path,
        methods,
        requestBody: 'buffered',
        fetch: async (request) => {
          try {
            return await handler(request)
          } catch (error) {
            return json(400, { ok: false, error: { message: messageOf(error) } })
          }
        },
      })
    }

    register('/api/wsl-terminal/state', ['GET'], async () => {
      const state = await manager.describe()
      return json(200, { ok: true, state })
    })

    register('/api/wsl-terminal/action', ['POST'], async (request) => {
      const body = await readJson(request)
      if (body.action === 'refresh') {
        return json(200, { ok: true, state: await manager.refresh() })
      }
      if (body.action === 'save') {
        if (body.settings === null || typeof body.settings !== 'object' || Array.isArray(body.settings)) {
          throw new Error('settings 必须是对象')
        }
        return json(200, { ok: true, state: await manager.updateSettings(body.settings) })
      }
      throw new Error('未知操作')
    })

    register('/api/wsl-terminal/exec', ['POST'], async (request) => {
      const body = await readJson(request)
      if (typeof body.command !== 'string' || body.command.trim().length === 0) throw new Error('命令不能为空')
      if (body.command.length > 16384) throw new Error('命令过长（最多 16384 个字符）')
      const result = await manager.runCommand({
        command: body.command,
        cwd: typeof body.cwd === 'string' ? body.cwd : undefined,
        timeoutMs: manager.config.commandTimeoutMs,
        signal: request.signal,
      })
      return json(200, { ok: true, result })
    })
  })
}
