/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * В продакшене /api/* — серверные функции Vercel.
 * Локально (npm run dev) те же обработчики подключаются к dev-серверу Vite.
 */
function localApi(): Plugin {
  const ROUTES = /^\/api\/(vk\/resolve|vk\/members|vk\/ids|health)$/
  return {
    name: 'local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const m = url.pathname.match(ROUTES)
        if (!m) return next()
        try {
          const mod = (await server.ssrLoadModule(`/api/${m[1]}.ts`)) as { GET: (r: Request) => Response | Promise<Response> }
          const response = await mod.GET(new Request(url))
          res.statusCode = response.status
          response.headers.forEach((v, k) => res.setHeader(k, v))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (e) {
          res.statusCode = 500
          res.end(JSON.stringify({ error: String(e) }))
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // VK_TOKEN можно положить в .env.local — он нужен только серверным функциям.
  const env = loadEnv(mode, process.cwd(), '')
  if (env.VK_TOKEN && !process.env.VK_TOKEN) process.env.VK_TOKEN = env.VK_TOKEN

  return {
    plugins: [react(), tailwindcss(), localApi()],
    build: {
      chunkSizeWarningLimit: 1500,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/three') || id.includes('@react-three')) return 'three'
          },
        },
      },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts', 'api/**/*.test.ts'],
    },
  }
})
