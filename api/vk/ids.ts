import { humanError, json, loadIds } from '../_lib/vk.js'

/** GET /api/vk/ids?source=group:123&offset=0 → только id участников (до 25 000 за запрос) — для пересечения сообществ. */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams
  const m = (params.get('source') ?? '').match(/^(group|user):(\d+)$/)
  if (!m) return json({ error: 'Неверный параметр source' }, 400)
  const offset = Math.max(0, Number(params.get('offset') ?? 0) || 0)
  try {
    return json(await loadIds(m[1] as 'group' | 'user', Number(m[2]), offset))
  } catch (e) {
    const h = humanError(e)
    return json({ error: h.error, code: h.code }, h.status)
  }
}
