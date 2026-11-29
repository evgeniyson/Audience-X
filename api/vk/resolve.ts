import { humanError, json, resolve } from '../_lib/vk.js'

/** GET /api/vk/resolve?q=<ссылка или короткое имя> → сообщество/страница VK и доступность подписчиков. */
export async function GET(request: Request): Promise<Response> {
  const q = new URL(request.url).searchParams.get('q') ?? ''
  if (!q.trim()) return json({ error: 'Укажите ссылку или короткое имя сообщества' }, 400)
  try {
    // CDN Vercel кеширует успешные ответы: повторные поиски не нагружают VK.
    return json(await resolve(q), 200, 'public, max-age=60, s-maxage=300, stale-while-revalidate=600')
  } catch (e) {
    const h = humanError(e)
    return json({ error: h.error, code: h.code }, h.status)
  }
}
