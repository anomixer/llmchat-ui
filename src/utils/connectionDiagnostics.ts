import i18n from '../i18n'

/**
 * 連線錯誤診斷工具。
 *
 * 純前端架構下，fetch 的 CORS／網路失敗一律拋出 TypeError（訊息通常只有
 * "Failed to fetch"），對使用者毫無資訊量。本工具根據「頁面環境」（是否 HTTPS
 * 部署）與「目標 URL」（本機／遠端、HTTP／HTTPS）以及供應商類型，組出在地的、
 * 可直接照做的除錯指引。
 */

const LOCAL_HOSTNAMES = ['localhost', '127.0.0.1', '0.0.0.0', '[::1]']

export function isLocalHostname(url: string): boolean {
    try {
        const hostname = new URL(url.trim()).hostname.toLowerCase()
        return LOCAL_HOSTNAMES.includes(hostname) || hostname.endsWith('.local')
    } catch {
        return false
    }
}

export function isSecurePage(): boolean {
    return typeof window !== 'undefined' && window.location.protocol === 'https:'
}

export function isPlainHttpUrl(url: string): boolean {
    return /^http:\/\//i.test(url.trim())
}

/**
 * 判斷是否為「瀏覽器直接擋掉請求」的等級錯誤（CORS、混合內容、私有網路存取、
 * 伺服器沒開等）。這類錯誤在 fetch 層級是 TypeError，而非 HTTP 狀態碼錯誤。
 */
export function isNetworkLevelError(error: unknown): boolean {
    return error instanceof TypeError
}

/**
 * 把底層錯誤轉為在地化、可行動的診斷訊息。
 * - HTTP 狀態碼錯誤（如 [400]: ...）已有明確格式，原樣返回。
 * - 網路等級錯誤則組出：一般說明 + 環境偵測（混合內容／私有網路）＋
 *   供應商專屬修復方式 + 通用 CORS 檢查提示。
 */
export function describeConnectionError(error: unknown, providerType: string, apiUrl: string): string {
    if (!isNetworkLevelError(error)) {
        return error instanceof Error ? error.message : String(error)
    }

    const parts: string[] = []
    parts.push(i18n.t('admin.llm.networkFailHint', '瀏覽器已封鎖這個請求，或伺服器沒有回應（CORS／網路錯誤的典型症狀是 "Failed to fetch"）。請按以下方向排查：'))

    const pageSecure = isSecurePage()
    const targetLocal = isLocalHostname(apiUrl)
    const targetPlainHttp = isPlainHttpUrl(apiUrl)

    if (pageSecure && targetPlainHttp && !targetLocal) {
        parts.push('- ' + i18n.t('admin.llm.mixedContentHint', '目前頁面是 HTTPS，但 API 網址是 HTTP，瀏覽器會以「混合內容」（Mixed Content）為由直接封鎖請求。請改用 HTTPS 的 API 端點、透過隧道（如 ngrok／cloudflared）轉出 HTTPS，或在本機執行本介面（npm run dev）。'))
    }

    if (pageSecure && targetLocal) {
        parts.push('- ' + i18n.t('admin.llm.privateNetworkHint', '本頁面部署於公開網路（HTTPS），正在存取您本機的位址。Chrome 的「私有／本地網路存取」（Private Network Access）政策可能另外要求伺服器回應特別標頭或使用者授權。若瀏覽器 Console 出現 Private Network Access 相關錯誤，建議改在本機執行本介面（npm run dev）測試。'))
    }

    if (providerType === 'vllm') {
        parts.push('- ' + i18n.t('admin.llm.vllmCorsFix', 'vLLM 預設「完全不允許」瀏覽器跨來源存取（allowed_origins 預設為空），這是從 GitHub Pages 等外部頁面連線 vLLM 失敗最常見的原因。啟動伺服器時需明確放行，例如：vllm serve <模型> --allowed-origins \'["*"]\'，或只放行本頁面的來源（如 \'["https://你的帳號.github.io"]\'）。注意：能不能連線取決於「頁面來源」，與 URL 填 localhost 或 127.0.0.1 無關。'))
    } else if (providerType === 'sglang' || providerType === 'lm-studio') {
        parts.push('- ' + i18n.t('admin.llm.localEngineCorsFix', '此本地引擎沒有內建的 CORS 開關。請用可附加 CORS 回應標頭的反向代理（如 Caddy／nginx）轉發，或改在本機執行本介面（npm run dev）以避開跨來源限制。'))
    } else if (providerType === 'ollama' || providerType === 'ollama-cloud') {
        parts.push('- ' + i18n.t('admin.llm.ollamaCorsFix', 'Ollama 需以 OLLAMA_ORIGINS="*"（或本頁面的來源）啟動，例如：OLLAMA_ORIGINS="*" ollama serve。'))
    }

    parts.push('- ' + i18n.t('admin.llm.corsHint', '請確認 API URL 是否正確、伺服器已啟動，並已開啟 CORS 跨來源連線，或是否有其他干擾的瀏覽器擴充功能（如 Page Assist）在執行。'))

    return parts.join('\n')
}