import http from 'node:http'
import https from 'node:https'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// 開發模式通用 API proxy（僅 dev server 生效）：
// /proxy/api?target=<encoded full URL> 會由 Node 端代為轉發，
// 讓本地引擎（Ollama／vLLM／SGLang／LM Studio）、Custom Provider 與遠端 API
// 全部避開瀏覽器 CORS 限制，且不依賴寫死的預設埠口。
const devApiProxy = () => ({
    name: 'dev-api-proxy',
    configureServer(server) {
        server.middlewares.use((req, res, next) => {
            if (!req.url || !req.url.startsWith('/proxy/api')) return next()

            let targetUrl
            try {
                const requestUrl = new URL(req.url, 'http://localhost')
                const rawTarget = requestUrl.searchParams.get('target')
                if (!rawTarget) {
                    res.statusCode = 400
                    res.setHeader('Content-Type', 'application/json; charset=utf-8')
                    res.end(JSON.stringify({ error: 'Dev proxy 缺少 target 參數' }))
                    return
                }
                targetUrl = new URL(rawTarget)
            } catch {
                res.statusCode = 400
                res.setHeader('Content-Type', 'application/json; charset=utf-8')
                res.end(JSON.stringify({ error: 'Dev proxy target URL 無效' }))
                return
            }

            if (targetUrl.protocol !== 'http:' && targetUrl.protocol !== 'https:') {
                res.statusCode = 400
                res.setHeader('Content-Type', 'application/json; charset=utf-8')
                res.end(JSON.stringify({ error: 'Dev proxy 僅支援 HTTP(S) URL' }))
                return
            }

            const client = targetUrl.protocol === 'https:' ? https : http
            const headers = {
                ...req.headers,
                host: targetUrl.host
            }

            const proxyReq = client.request({
                protocol: targetUrl.protocol,
                hostname: targetUrl.hostname,
                port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
                path: `${targetUrl.pathname}${targetUrl.search}`,
                method: req.method,
                headers
            }, (proxyRes) => {
                res.writeHead(proxyRes.statusCode || 502, proxyRes.headers)
                proxyRes.pipe(res)
            })

            proxyReq.on('error', (err) => {
                console.error('[Proxy] API 連線錯誤:', err.message)
                if (!res.headersSent) {
                    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
                    res.end(JSON.stringify({ error: `Dev proxy 連線失敗: ${err.message}` }))
                } else {
                    res.destroy(err)
                }
            })

            req.on('aborted', () => proxyReq.destroy())
            res.on('close', () => {
                if (!res.writableEnded) proxyReq.destroy()
            })

            req.pipe(proxyReq)
        })
    }
})

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd())
    const allowedFromEnv = env.VITE_ALLOWED_HOSTS
        ? env.VITE_ALLOWED_HOSTS.split(',').map(h => h.trim()).filter(Boolean)
        : []

    const allowedHosts = [
        'localhost',
        '127.0.0.1',
        ...allowedFromEnv
    ]

    return {
        base: './',
        plugins: [react(), devApiProxy()],
        server: {
            host: true,
            port: 3000,
            open: true,
            allowedHosts
        },
        build: {
            outDir: 'dist',
            sourcemap: true,
            chunkSizeWarningLimit: 1500,
            rollupOptions: {
                output: {
                    manualChunks(id) {
                        if (id.includes('node_modules')) {
                            if (
                                id.includes('react-markdown') || 
                                id.includes('remark') || 
                                id.includes('unist') || 
                                id.includes('vfile') || 
                                id.includes('micromark') || 
                                id.includes('mdast') || 
                                id.includes('parse5') || 
                                id.includes('hast')
                            ) {
                                return 'markdown'
                            }
                            if (
                                id.includes('react-syntax-highlighter') || 
                                id.includes('prismjs') || 
                                id.includes('lowlight') || 
                                id.includes('highlight.js')
                            ) {
                                return 'syntax-highlighter'
                            }
                            return 'vendor'
                        }
                    }
                }
            }
        },
        resolve: {
            alias: {
                '@': '/src',
                '@/components': '/src/components',
                '@/utils': '/src/utils'
            }
        }
    }
})
