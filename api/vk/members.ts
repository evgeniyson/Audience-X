import { DEFAULT_PAGES, humanError, json, loadMembers } from '../_lib/vk.js'

/** GET /api/vk/members?source=group:123&offset=0&pages=4 → порция подписчиков (pages × 1000) в формате RawFollower. */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams
  const m = (params.get('source') ?? '').match(/^(group|user):(\d+)$/)
  if (!m) return json({ error: 'Неверный параметр source' }, 400)
  const offset = Math.max(0, Number(params.get('offset') ?? 0) || 0)
  const pages = Math.min(10, Math.max(1, Number(params.get('pages') ?? DEFAULT_PAGES) || DEFAULT_PAGES))
  try {
    return json(await loadMembers(m[1] as 'group' | 'user', Number(m[2]), offset, pages))
  } catch (e) {
    const h = humanError(e)
    return json({ error: h.error, code: h.code }, h.status)
  }
}
