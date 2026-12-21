/**
 * 開發環境 Proxy URL 轉換工具
 *
 * 在本地開發 (npm run dev) 時，所有 HTTP(S) API URL——包含本地引擎
 * （Ollama／vLLM／SGLang／LM Studio／llama-server，任何埠口或主機）、Custom Provider
 * 與遠端 OpenAI 相容 API——統一轉為 /proxy/api 動態代理，避免瀏覽器 CORS 限制。
 * 不再依賴寫死的預設埠口對照表。
 *
 * 生產環境 (GitHub Pages 等靜態部署) 不受影響，直接使用原始 URL。
 */

/**
 * 將 API URL 轉為開發代理路徑（僅開發環境）
 * @param url 原始完整 API URL（本地引擎或遠端 API 皆可）
 * @returns 開發環境返回 /proxy/api?target=...，生產環境返回原 URL
 */
export function getProxiedUrl(url: string): string {
    // 生產環境直接返回原 URL
    if (!import.meta.env.DEV) {
        return url
    }

    // 已經是開發 proxy 路徑時不重複包裝
    if (url.startsWith('/')) {
        return url
    }

    const normalizedUrl = url.replace(/\/+$/, '')

    // 開發模式下所有 HTTP(S) Provider（本地引擎、Custom Provider、遠端 API）統一走動態 Vite proxy，
    // 實際轉發由 vite.config.js 的 devApiProxy middleware 處理。
    if (/^https?:\/\//i.test(normalizedUrl)) {
        return `/proxy/api?target=${encodeURIComponent(normalizedUrl)}`
    }

    // 非 HTTP(S) 或相對路徑不轉換
    return url
}

/**
 * 判斷是否為本地引擎 URL
 */
export function isLocalEngine(url: string): boolean {
    const normalized = url.toLowerCase()
    return normalized.includes('localhost') || normalized.includes('127.0.0.1')
}

/**
 * 取得開發環境提示訊息
 */
export function getDevProxyHint(providerType: string): string | null {
    if (!import.meta.env.DEV) {
        return null
    }

    const hints: Record<string, string> = {
        'ollama': '💡 開發模式：請確保 Ollama 在 http://127.0.0.1:11434 執行',
        'vllm': '💡 開發模式：請確保 vLLM 在 http://127.0.0.1:8000 執行',
        'sglang': '💡 開發模式：請確保 SGLang 在 http://127.0.0.1:30000 執行',
        'lm-studio': '💡 開發模式：請確保 LM Studio 在 http://127.0.0.1:1234 執行',
        'custom': '💡 開發模式：所有 API URL（含 Custom Provider）會透過 Vite proxy（/proxy/api）轉發；部署後仍需由 API 端啟用 CORS。'
    }

    return hints[providerType] || null
}
