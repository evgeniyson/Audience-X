import { json } from './_lib/vk.js'

/** GET /api/health → подключён ли VK (без раскрытия ключа). */
export function GET(): Response {
  return json({ vk: Boolean(process.env.VK_TOKEN) })
}
