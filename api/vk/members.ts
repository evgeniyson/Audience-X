import { humanError, json, loadMembers } from '../_lib/vk.js'

/** GET /api/vk/members?source=group:123&offset=0 → порция подписчиков (до 10 000) в формате RawFollower. */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams
  const m = (params.get('source') ?? '').match(/^(group|user):(\d+)$/)
  if (!m) return json({ error: 'Неверный параметр source' }, 400)
  const offset = Math.max(0, Number(params.get('offset') ?? 0) || 0)
  try {
    return json(await loadMembers(m[1] as 'group' | 'user', Number(m[2]), offset))
  } catch (e) {
    const h = humanError(e)
    return json({ error: h.error, code: h.code }, h.status)
  }
}
