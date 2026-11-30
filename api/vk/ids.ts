import { humanError, json, loadIds } from '../_lib/vk.js'

/** GET /api/vk/ids?source=group:123&offset=0 → только id участников (до 5 000 для сообществ и 10 000 для страниц за запрос) — для пересечения сообществ. */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams
  const m = (params.get('source') ?? '').match(/^(group|user):(\d+)$/)
  if (!m) return json({ error: 'Неверный параметр source' }, 400)
  const offset = Math.max(0, Number(params.get('offset') ?? 0) || 0)
  const pages = Math.min(25, Math.max(1, Number(params.get('pages') ?? 5) || 5))
  try {
    return json(await loadIds(m[1] as 'group' | 'user', Number(m[2]), offset, pages))
  } catch (e) {
    const h = humanError(e)
    return json({ error: h.error, code: h.code }, h.status)
  }
}
