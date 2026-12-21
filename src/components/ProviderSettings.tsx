import React, { useState, useEffect } from 'react'
import { Check, AlertCircle, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { resolveEndpoints } from '../utils/url'
import { describeConnectionError } from '../utils/connectionDiagnostics'
import { getProxiedUrl, getDevProxyHint } from '../utils/devProxy'

// 從 Ollama /api/show 回應解析 Modelfile 明確設定的 num_ctx。
// 注意：model_info 的 <architecture>.context_length 是模型原生上限，不代表 Ollama 實際載入的
// context size（例如模型原生上限 1M、引擎實際只載入 256K），因此不拿它當作填入值。
const extractOllamaNumCtx = (data: any): number | null => {
    const params = typeof data?.parameters === 'string' ? data.parameters : ''
    const numCtxMatch = params.match(/num_ctx\s+(\d+)/)
    if (!numCtxMatch) return null

    const contextSize = parseInt(numCtxMatch[1], 10)
    return Number.isFinite(contextSize) && contextSize > 0 ? contextSize : null
}

const toPositiveInteger = (value: any): number | null => {
    if (value === undefined || value === null) return null
    const parsed = typeof value === 'number' ? value : parseInt(String(value), 10)
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : null
}

// 從 Provider /models 回應的模型物件中擷取 context size。
// 不同 OpenAI 相容服務欄位名稱不一致，依常見欄位依序嘗試。
const extractContextSizeFromModelInfo = (model: any): number | null => {
    if (!model || typeof model !== 'object') return null

    const containers = [model, model.top_provider, model.topProvider, model.meta, model.metadata]
    const keys = [
        'context_length',
        'contextLength',
        'context_window',
        'contextWindow',
        'max_context_length',
        'maxContextLength',
        'max_model_len',
        'maxModelLen',
        'max_sequence_length',
        'maxSequenceLength',
        'max_context_tokens',
        'maxContextTokens',
        'context_size',
        'contextSize',
        'loaded_context_length'
    ]

    for (const container of containers) {
        if (!container || typeof container !== 'object') continue
        for (const key of keys) {
            const contextSize = toPositiveInteger(container[key])
            if (contextSize !== null) return contextSize
        }
    }
    return null
}

// 單次輸出上限預設為 Max Context Size 的一半（最低維持 UI 下限 256）
const getHalfContextSize = (contextSize: number): number => {
    if (!Number.isFinite(contextSize) || contextSize <= 0) return 256
    return Math.max(256, Math.floor(contextSize / 2))
}

// 靜默探測 JSON 端點：非 2xx 或網路／CORS 錯誤時回傳 null
const requestJson = async (url: string, init: RequestInit = {}): Promise<any | null> => {
    try {
        const response = await fetch(url, { method: 'GET', ...init })
        if (!response.ok) return null
        return await response.json()
    } catch {
        return null
    }
}

interface Provider {
    name: string
    type: string
    baseUrl: string
    description: string
    requiresApiKey: boolean
}

interface ProviderSettingsProps {
    currentProvider: {
        type: string
        baseUrl: string
        model: string
        visionModel: string
        apiKey: string
        temperature: number
        maxTokens: number
        maxCompletionTokens: number
        topP: number
        topK: number
        requiresApiKey: boolean
    }
    availableProviders: Provider[]
    onSave: (provider: {
        type: string
        baseUrl: string
        apiKey: string
        model: string
        visionModel: string
        temperature: number
        maxTokens: number
        maxCompletionTokens: number
        topP: number
        topK: number
    }) => Promise<void>
    onClose: () => void
}

export const ProviderSettings: React.FC<ProviderSettingsProps> = ({
    currentProvider,
    availableProviders,
    onSave,
    onClose
}) => {
    const { t } = useTranslation()
    const [selectedProvider, setSelectedProvider] = useState(
        availableProviders.find(p => p.type === currentProvider.type) || availableProviders[0]
    )
    const [baseUrl, setBaseUrl] = useState(currentProvider.baseUrl)
    const [apiKey, setApiKey] = useState(currentProvider.apiKey || '')
    const [model, setModel] = useState(currentProvider.model)
    const [visionModel, setVisionModel] = useState(currentProvider.visionModel || '')
    const [temperature, setTemperature] = useState(currentProvider.temperature ?? 0.7)
    const [maxTokens, setMaxTokens] = useState(currentProvider.maxTokens ?? 8192)
    const [maxCompletionTokens, setMaxCompletionTokens] = useState(
        currentProvider.maxCompletionTokens ?? getHalfContextSize(currentProvider.maxTokens ?? 8192)
    )
    const [topP, setTopP] = useState(currentProvider.topP ?? 0.9)
    const [topK, setTopK] = useState(currentProvider.topK ?? 40)
    const [isChecking, setIsChecking] = useState(false)
    const [connectionStatus, setConnectionStatus] = useState<'idle' | 'checking' | 'success' | 'error'>('idle')
    const [connectionMessage, setConnectionMessage] = useState('')
    const [fetchedModels, setFetchedModels] = useState<string[]>([])
    const [modelContextSizes, setModelContextSizes] = useState<Record<string, number>>({})
    const [isFetchingModels, setIsFetchingModels] = useState(false)
    const [fetchError, setFetchError] = useState('')
    const [isManualInput, setIsManualInput] = useState(true)
    const [clientId, setClientId] = useState(() => localStorage.getItem('github_oauth_client_id_preset') || '')

    // 處理 GitHub OAuth (PKCE) 登入流程
    const handleGithubLogin = () => {
        if (!clientId.trim()) {
            alert(t('admin.llm.githubOauthMissingId', '請先輸入 GitHub OAuth App 的 Client ID！'))
            return
        }

        const state = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15)
        
        const generateCodeChallenge = async (verifier: string) => {
            const encoder = new TextEncoder()
            const data = encoder.encode(verifier)
            const digest = await window.crypto.subtle.digest('SHA-256', data)
            const base64Url = btoa(String.fromCharCode(...new Uint8Array(digest)))
                .replace(/\+/g, '-')
                .replace(/\//g, '_')
                .replace(/=+$/, '')
            return base64Url
        }

        const runFlow = async () => {
            try {
                const verifier = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15)
                const challenge = await generateCodeChallenge(verifier)

                localStorage.setItem('github_oauth_state', state)
                localStorage.setItem('github_oauth_verifier', verifier)
                localStorage.setItem('github_oauth_client_id', clientId.trim())
                localStorage.setItem('github_oauth_client_id_preset', clientId.trim())
                localStorage.setItem('github_oauth_provider_type', selectedProvider.type)

                const redirectUri = window.location.origin
                const authUrl = `https://github.com/login/oauth/authorize?client_id=${clientId.trim()}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=user,repo&state=${state}&code_challenge=${challenge}&code_challenge_method=S256`
                
                window.location.href = authUrl
            } catch (err: any) {
                console.error('Failed to generate challenge:', err)
                alert(t('admin.llm.githubOauthInitFailed', '初始化 OAuth 流程失敗，請再試一次。'))
            }
        }
        
        runFlow()
    }

    // 檢查連接
    const checkConnection = async () => {
        setIsChecking(true)
        setConnectionStatus('checking')
        setConnectionMessage('')

        try {
            // 先依原始 URL 解析端點，再於開發環境透過 proxy 轉發最終 URL
            const { modelsUrl, isOllamaNative } = resolveEndpoints(selectedProvider.type, baseUrl)
            const actualModelsUrl = getProxiedUrl(modelsUrl)

            if (isOllamaNative) {
                const headers: Record<string, string> = {}
                if (apiKey) {
                    headers['Authorization'] = `Bearer ${apiKey}`
                } else {
                    headers['X-Requested-With'] = 'XMLHttpRequest'
                }
                const response = await fetch(actualModelsUrl, {
                    method: 'GET',
                    headers
                })
                if (response.ok) {
                    setConnectionStatus('success')
                    setConnectionMessage(t('admin.llm.testSuccess'))
                } else {
                    setConnectionStatus('error')
                    setConnectionMessage(`${t('admin.llm.testFailed')}：${t('admin.llm.statusCodeHint', { status: response.status })}`)
                }
            } else {
                const headers: Record<string, string> = {}
                if (selectedProvider.type === 'anthropic' || selectedProvider.type === 'synthetic') {
                    headers['anthropic-version'] = '2023-06-01'
                    headers['dangerously-allow-browser'] = 'true'
                    if (apiKey) {
                        headers['x-api-key'] = apiKey
                    }
                } else {
                    if (apiKey) {
                        headers['Authorization'] = `Bearer ${apiKey}`
                    } else if (selectedProvider.type === 'ollama' || selectedProvider.type === 'ollama-cloud') {
                        // Ollama 系維持自訂標頭以觸發 CORS 預檢、確保送出 Origin（v260611 修正）。
                        // 其他 OpenAI 相容服務（vLLM/SGLang/LM Studio 等）改用無自訂標頭的「簡單請求」，
                        // 避免不必要的預檢讓 CORS 失敗條件變多。
                        headers['X-Requested-With'] = 'XMLHttpRequest'
                    }
                }
                const response = await fetch(actualModelsUrl, {
                    method: 'GET',
                    headers
                })
                if (response.ok) {
                    setConnectionStatus('success')
                    setConnectionMessage(t('admin.llm.testSuccess'))
                } else if (response.status === 401) {
                    setConnectionStatus('error')
                    setConnectionMessage(`${t('admin.llm.testFailed')}：${t('admin.llm.unauthorizedHint')}`)
                } else {
                    setConnectionStatus('error')
                    setConnectionMessage(`${t('admin.llm.testFailed')}：${t('admin.llm.statusCodeHint', { status: response.status })}`)
                }
            }
        } catch (error: any) {
            console.error('Connection check error:', error)
            setConnectionStatus('error')
            setConnectionMessage(`${t('admin.llm.testFailed')}\n${describeConnectionError(error, selectedProvider.type, baseUrl)}`)
        } finally {
            setIsChecking(false)
        }
    }

    const applyContextSize = (contextSize: number, modelName: string, source = 'Provider') => {
        console.log(`[${source}] 模型 ${modelName} 的 context size: ${contextSize}`)
        setMaxTokens(contextSize)
        setMaxCompletionTokens(getHalfContextSize(contextSize))
    }

    // 獲取模型的 context size 資訊
    const fetchModelContextSize = async (modelName: string) => {
        if (!modelName) return

        try {
            const rawBaseUrl = baseUrl.trim().replace(/\/+$/, '')
            const isOllamaProvider = selectedProvider.type === 'ollama' || selectedProvider.type === 'ollama-cloud'

            const headers: Record<string, string> = {}
            if (apiKey) {
                headers['Authorization'] = `Bearer ${apiKey}`
            } else if (isOllamaProvider) {
                headers['X-Requested-With'] = 'XMLHttpRequest'
            }

            if (isOllamaProvider) {
                // 1. 優先讀取 /api/ps 中「已載入模型」的實際 context_length（引擎實際配置值）
                const psData = await requestJson(getProxiedUrl(`${rawBaseUrl}/api/ps`), { headers })
                const runningModel = (psData?.models || []).find(
                    (m: any) => m.name === modelName || m.model === modelName
                )
                const runningContextSize = toPositiveInteger(runningModel?.context_length)
                if (runningContextSize !== null) {
                    applyContextSize(runningContextSize, modelName, 'Ollama /api/ps')
                    return
                }

                // 2. 模型尚未載入時，只採用 Modelfile parameters 明確設定的 num_ctx；
                //    不用 model_info.context_length（那是模型原生上限，可能與引擎實際配置不同）。
                const showData = await requestJson(getProxiedUrl(`${rawBaseUrl}/api/show`), {
                    method: 'POST',
                    headers: {
                        ...headers,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ name: modelName })
                })
                const contextSize = extractOllamaNumCtx(showData)

                if (contextSize !== null) {
                    applyContextSize(contextSize, modelName, 'Ollama /api/show')
                } else {
                    console.log(`[Ollama] 模型 ${modelName} 未載入且未設定 num_ctx，保持現有值`)
                }
                return
            }

            // 其他 OpenAI 相容 Provider（custom、vLLM、SGLang、LM Studio）：先查模型詳情，再探測各引擎端點
            const probeTypes = ['custom', 'vllm', 'sglang', 'lm-studio']
            if (!probeTypes.includes(selectedProvider.type)) return

            const { modelsUrl } = resolveEndpoints(selectedProvider.type, rawBaseUrl)

            // 部分 Gateway 提供 GET /models/{model} 詳情，內含 context_length
            const detailData = await requestJson(getProxiedUrl(`${modelsUrl}/${encodeURIComponent(modelName)}`), { headers })
            if (detailData) {
                const detailModel = detailData?.data && !Array.isArray(detailData.data) ? detailData.data : detailData
                const contextSize = extractContextSizeFromModelInfo(detailModel)
                if (contextSize !== null) {
                    applyContextSize(contextSize, modelName, `${selectedProvider.type} /models detail`)
                    return
                }
            }

            // 推導候選根路徑：移除尾巴 /v1 後的 base root 與遠端 origin
            const roots = new Set<string>()
            roots.add(rawBaseUrl.replace(/\/v\d+(?:beta)?\/?$/i, '').replace(/\/+$/, ''))
            if (/^https?:\/\//i.test(rawBaseUrl)) {
                try { roots.add(new URL(rawBaseUrl).origin) } catch { /* ignore */ }
            }

            for (const root of roots) {
                if (!root) continue

                // Ollama（例如 Custom Provider 指向 Ollama /v1）
                const psData = await requestJson(getProxiedUrl(`${root}/api/ps`), { headers })
                if (psData) {
                    const runningModel = (psData.models || []).find(
                        (m: any) => m.name === modelName || m.model === modelName
                    )
                    const runningContextSize = toPositiveInteger(runningModel?.context_length)
                    if (runningContextSize !== null) {
                        applyContextSize(runningContextSize, modelName, 'Ollama /api/ps')
                        return
                    }

                    const showData = await requestJson(getProxiedUrl(`${root}/api/show`), {
                        method: 'POST',
                        headers: {
                            ...headers,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ name: modelName })
                    })
                    const showContextSize = extractOllamaNumCtx(showData)
                    if (showContextSize !== null) {
                        applyContextSize(showContextSize, modelName, 'Ollama /api/show')
                        return
                    }
                }

                // vLLM /props
                const propsData = await requestJson(getProxiedUrl(`${root}/props`), { headers })
                if (propsData) {
                    const contextSize = toPositiveInteger(propsData.max_model_len) ??
                        toPositiveInteger(propsData.max_sequence_length) ??
                        toPositiveInteger(propsData.context_length)
                    if (contextSize !== null) {
                        applyContextSize(contextSize, modelName, 'vLLM /props')
                        return
                    }
                }

                // LM Studio 原生 API
                const lmStudioData = await requestJson(getProxiedUrl(`${root}/api/v0/models`), { headers })
                const lmStudioModels = Array.isArray(lmStudioData?.data) ? lmStudioData.data :
                    (Array.isArray(lmStudioData) ? lmStudioData : [])
                const lmStudioModel = lmStudioModels.find((m: any) => m?.id === modelName || m?.name === modelName)
                if (lmStudioModel) {
                    const contextSize = toPositiveInteger(lmStudioModel.loaded_context_length) ??
                        toPositiveInteger(lmStudioModel.max_context_length) ??
                        extractContextSizeFromModelInfo(lmStudioModel)
                    if (contextSize !== null) {
                        applyContextSize(contextSize, modelName, 'LM Studio')
                        return
                    }
                }
            }
        } catch (error) {
            console.warn('獲取模型 context size 失敗:', error)
            // 靜默失敗，不影響使用者體驗
        }
    }

    // 獲取可用模型列表
    const fetchAvailableModels = async () => {
        setIsFetchingModels(true)
        setFetchError('')
        try {
            // 先依原始 URL 解析端點，再於開發環境透過 proxy 轉發最終 URL
            const { modelsUrl, isOllamaNative } = resolveEndpoints(selectedProvider.type, baseUrl)
            const actualModelsUrl = getProxiedUrl(modelsUrl)
            let modelsList: string[] = []
            let localContextSizes: Record<string, number> = {}

            if (isOllamaNative) {
                const headers: Record<string, string> = {}
                if (apiKey) {
                    headers['Authorization'] = `Bearer ${apiKey}`
                } else {
                    headers['X-Requested-With'] = 'XMLHttpRequest'
                }
                const response = await fetch(actualModelsUrl, {
                    method: 'GET',
                    headers
                })
                if (response.ok) {
                    const data = await response.json()
                    modelsList = (data.models || []).map((m: any) => m.name)
                } else {
                    throw new Error(`Status ${response.status}`)
                }
            } else if (selectedProvider.type === 'anthropic' || selectedProvider.type === 'synthetic') {
                const headers: Record<string, string> = {
                    'anthropic-version': '2023-06-01',
                    'dangerously-allow-browser': 'true'
                }
                if (apiKey) {
                    headers['x-api-key'] = apiKey
                }
                const response = await fetch(actualModelsUrl, {
                    method: 'GET',
                    headers
                })
                if (response.ok) {
                    const data = await response.json()
                    const rawModels = data.data || []
                    modelsList = rawModels.map((m: any) => m.id)
                    for (const rawModel of rawModels) {
                        const contextSize = extractContextSizeFromModelInfo(rawModel)
                        if (rawModel.id && contextSize !== null) localContextSizes[rawModel.id] = contextSize
                    }
                } else {
                    throw new Error(`Status ${response.status}`)
                }
            } else {
                const headers: Record<string, string> = {}
                if (apiKey) {
                    headers['Authorization'] = `Bearer ${apiKey}`
                } else if (selectedProvider.type === 'ollama' || selectedProvider.type === 'ollama-cloud') {
                    headers['X-Requested-With'] = 'XMLHttpRequest'
                }
                const response = await fetch(actualModelsUrl, {
                    method: 'GET',
                    headers
                })
                if (response.ok) {
                    const data = await response.json()
                    const rawModels = data.data || []
                    modelsList = rawModels.map((m: any) => m.id || m.name)
                    for (const rawModel of rawModels) {
                        const id = rawModel.id || rawModel.name
                        const contextSize = extractContextSizeFromModelInfo(rawModel)
                        if (id && contextSize !== null) localContextSizes[id] = contextSize
                    }
                } else {
                    throw new Error(`Status ${response.status}`)
                }
            }

            if (modelsList.length > 0) {
                setFetchedModels(modelsList)
                setModelContextSizes(localContextSizes)
                setIsManualInput(false)

                // 決定要使用的模型；取得模型清單的同時抓取該模型的 context size 並填入 Max Context Size
                let selectedModel = model
                if (!model || !modelsList.includes(model)) {
                    selectedModel = modelsList[0]
                    setModel(selectedModel)
                }

                const knownContextSize = localContextSizes[selectedModel]
                if (knownContextSize !== undefined) {
                    applyContextSize(knownContextSize, selectedModel, `${selectedProvider.type} /models`)
                } else {
                    await fetchModelContextSize(selectedModel)
                }
            } else {
                setFetchError('⚠️ ' + t('admin.llm.fetchModelsEmpty', '未能取得任何可用模型'))
            }
        } catch (error: any) {
            console.error('Fetch models error:', error)
            setFetchError(`❌ ${t('admin.llm.fetchModelsFailed', '獲取模型失敗，請檢查 API 設定與 CORS 限制。')}\n${describeConnectionError(error, selectedProvider.type, baseUrl)}`)
        } finally {
            setIsFetchingModels(false)
        }
    }

    // 保存設置
    const handleSave = async () => {
        try {
            await onSave({
                type: selectedProvider.type,
                baseUrl,
                apiKey,
                model,
                visionModel,
                temperature,
                maxTokens,
                maxCompletionTokens,
                topP,
                topK
            })
            onClose()
        } catch (error) {
            console.error('保存失敗:', error)
            alert(`${t('admin.llm.saveError')}：` + (error as any).message)
        }
    }

    const visionModels = fetchedModels.filter(m => {
        const lower = m.toLowerCase()
        return lower.includes('vision') || lower.includes('vl') || lower.includes('llava') || lower.includes('gemini') || lower.includes('claude') || lower.includes('gpt-4o') || lower.includes('pixtral')
    })

    return (
        <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Provider 選擇 */}
                <div>
                    <label className="block text-sm font-medium mb-2">{t('admin.llm.selectProvider')}</label>
                    <select
                        value={selectedProvider?.type || ''}
                        onChange={(e) => {
                            const provider = availableProviders.find(p => p.type === e.target.value)
                            if (provider) {
                                setSelectedProvider(provider)
                                setBaseUrl(provider.baseUrl)
                            }
                        }}
                        className="w-full px-3 py-2 border rounded-md bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                        {availableProviders.map(provider => (
                            <option key={provider.type} value={provider.type} className="text-gray-900 dark:text-white">
                                {t('providers.' + provider.type + '.name', provider.name)} {provider.requiresApiKey ? '🔑' : '🏠'}
                            </option>
                        ))}
                    </select>
                    {selectedProvider && (
                        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{t('providers.' + selectedProvider.type + '.description', selectedProvider.description)}</p>
                    )}
                </div>

                {/* API Key */}
                <div>
                    <label className="block text-sm font-medium mb-2">
                        {t('admin.llm.apiKey')} 🔑 {!selectedProvider?.requiresApiKey && ` (${t('admin.llm.optional', 'optional')})`}
                    </label>
                    <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder={selectedProvider?.requiresApiKey ? "sk-..." : t('admin.llm.apiKeyPlaceholder', 'API Key (可選)')}
                        className="w-full px-3 py-2 border rounded-md bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-gray-400 dark:placeholder-gray-500"
                    />
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                        {t('settings.apiKeyLocalHint', '您的 API Key 僅儲存於本機瀏覽器，不會上傳至任何伺服器。')}
                    </p>
                </div>

                {/* API URL */}
                <div className="col-span-1 md:col-span-2">
                    <label className="block text-sm font-medium mb-2">{t('admin.llm.baseUrl')}</label>
                    <input
                        type="text"
                        value={baseUrl}
                        onChange={(e) => setBaseUrl(e.target.value)}
                        placeholder="http://localhost:11434"
                        className="w-full px-3 py-2 border rounded-md bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-gray-400 dark:placeholder-gray-500"
                    />
                </div>

                {/* GitHub OAuth 區塊 */}
                {selectedProvider?.type === 'github-models' && (
                    <div className="col-span-1 md:col-span-2 p-4 border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 rounded-md space-y-3">
                        <h4 className="text-sm font-semibold text-blue-900 dark:text-blue-200 flex items-center gap-1">
                            <span>🐙 {t('admin.llm.githubOauthTitle', 'GitHub OAuth 快速登入')}</span>
                        </h4>
                        <p className="text-xs text-blue-700 dark:text-blue-300 leading-relaxed">
                            {t('admin.llm.githubOauthDesc1', '您可以透過自己註冊的 GitHub OAuth App 進行登入以自動取得 Token（回調網址需設定為')} <code>{window.location.origin}</code>{t('admin.llm.githubOauthDesc2', '，且不需設定 Client Secret）。')}
                        </p>
                        <div className="space-y-2">
                            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">GitHub Client ID</label>
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={clientId}
                                    onChange={(e) => {
                                        setClientId(e.target.value)
                                        localStorage.setItem('github_oauth_client_id_preset', e.target.value)
                                    }}
                                    placeholder={t('admin.llm.githubOauthIdPlaceholder', '例如: Ov23wx...')}
                                    className="flex-1 px-3 py-1 text-sm border rounded bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white"
                                />
                                <button
                                    type="button"
                                    onClick={handleGithubLogin}
                                    className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-medium transition-colors"
                                >
                                    {t('admin.llm.githubOauthLogin', '登入授權')}
                                </button>
                            </div>
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400 border-t border-blue-100 dark:border-blue-900/60 pt-2 mt-1">
                            <strong>{t('admin.llm.githubManualTitle', '手動建立方式：')}</strong>{t('admin.llm.githubManualDesc', '您可以至 GitHub 帳號設定的 Developer Settings -> Personal Access Tokens 建立一個 classic 權杖，並至少勾選 ')}<code>read:packages</code>{t('admin.llm.githubManualDesc2', ' 權限，然後直接在上方 API Key 欄位貼上該 ghp_... 權杖即可。')}
                        </div>
                    </div>
                )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Model */}
                <div>
                    <label className="block text-sm font-medium mb-2">{t('admin.llm.modelName')}</label>
                    <div className="flex gap-2">
                        {!isManualInput && fetchedModels.length > 0 ? (
                            <select
                                value={model}
                                onChange={async (e) => {
                                    const selectedModel = e.target.value
                                    setModel(selectedModel)
                                    // 優先使用模型列表 metadata 的 context size，沒有時再查詢 Provider
                                    const knownContextSize = modelContextSizes[selectedModel]
                                    if (knownContextSize !== undefined) {
                                        applyContextSize(knownContextSize, selectedModel, `${selectedProvider.type} /models`)
                                    } else {
                                        await fetchModelContextSize(selectedModel)
                                    }
                                }}
                                className="flex-1 px-3 py-2 border rounded-md bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                                {fetchedModels.map(modelName => (
                                    <option key={modelName} value={modelName} className="text-gray-900 dark:text-white">
                                        {modelName}
                                    </option>
                                ))}
                                {!fetchedModels.includes(model) && model && (
                                    <option value={model} className="text-gray-900 dark:text-white">
                                        {model} ({t('admin.llm.current')})
                                    </option>
                                )}
                            </select>
                        ) : (
                            <input
                                type="text"
                                value={model}
                                onChange={(e) => setModel(e.target.value)}
                                placeholder="llama3"
                                className="flex-1 px-3 py-2 border rounded-md bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-gray-400 dark:placeholder-gray-500"
                            />
                        )}

                        {fetchedModels.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setIsManualInput(!isManualInput)}
                                className="px-3 py-2 bg-gray-200 dark:bg-gray-600 hover:bg-gray-300 dark:hover:bg-gray-500 text-gray-700 dark:text-white rounded-md text-sm transition-colors"
                                title={isManualInput ? t('admin.llm.selectProvider') : t('admin.llm.modelName')}
                            >
                                {isManualInput ? '📋' : '✏️'}
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={fetchAvailableModels}
                            disabled={isFetchingModels}
                            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md font-medium transition-colors disabled:opacity-50 flex-shrink-0 text-sm"
                        >
                            {isFetchingModels ? '...' : t('admin.llm.fetchModels')}
                        </button>
                    </div>
                    {fetchError && (
                        <p className="text-xs text-red-400 mt-1 whitespace-pre-line">{fetchError}</p>
                    )}
                </div>

                {/* Vision Model */}
                <div>
                    <label className="block text-sm font-medium mb-2">{t('admin.llm.visionModel', 'Vision 模型 (可選)')}</label>
                    <div className="flex gap-2">
                        {visionModels.length > 0 ? (
                            <select
                                value={visionModel}
                                onChange={(e) => setVisionModel(e.target.value)}
                                className="flex-1 px-3 py-2 border rounded-md bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                                <option value="">{t('admin.llm.visionModelSameAsText', '同上方文字模型 (若支援多模態)')}</option>
                                {visionModels.map(modelName => (
                                    <option key={modelName} value={modelName} className="text-gray-900 dark:text-white">
                                        {modelName}
                                    </option>
                                ))}
                                {!visionModels.includes(visionModel) && visionModel && (
                                    <option value={visionModel} className="text-gray-900 dark:text-white">
                                        {visionModel} ({t('admin.llm.current')})
                                    </option>
                                )}
                            </select>
                        ) : (
                            <input
                                type="text"
                                value={visionModel}
                                onChange={(e) => setVisionModel(e.target.value)}
                                placeholder={t('admin.llm.visionModelPlaceholder', '若需專用模型請輸入，否則留空')}
                                className="flex-1 px-3 py-2 border rounded-md bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-gray-400 dark:placeholder-gray-500"
                            />
                        )}
                        {fetchedModels.length === 0 && (
                            <button
                                type="button"
                                onClick={fetchAvailableModels}
                                disabled={isFetchingModels}
                                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md font-medium transition-colors disabled:opacity-50 flex-shrink-0 text-sm"
                            >
                                {isFetchingModels ? '...' : t('admin.llm.fetchModels')}
                            </button>
                        )}
                    </div>
                </div>
            </div>

            <div className="border-t border-gray-200 dark:border-gray-700 pt-6 mb-6 mt-6">
                <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">
                    {t('admin.llm.advancedParams', '進階參數')}
                </h3>
                
                {/* 第一行：3 個滑桿參數 */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
                    {/* Temperature */}
                    <div>
                        <label className="block text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">
                            {t('admin.llm.temperature', 'Temperature')}: <span className="text-blue-600 dark:text-blue-400 font-semibold">{temperature}</span>
                        </label>
                        <input
                            type="range"
                            min="0"
                            max="2"
                            step="0.1"
                            value={temperature}
                            onChange={(e) => setTemperature(parseFloat(e.target.value))}
                            className="w-full h-2 bg-gray-200 dark:bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                        />
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{t('admin.llm.temperatureHint', '控制輸出隨機性')}</p>
                    </div>

                    {/* Top P */}
                    <div>
                        <label className="block text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">
                            {t('admin.llm.topP', 'Top P')}: <span className="text-blue-600 dark:text-blue-400 font-semibold">{topP}</span>
                        </label>
                        <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.05"
                            value={topP}
                            onChange={(e) => setTopP(parseFloat(e.target.value))}
                            className="w-full h-2 bg-gray-200 dark:bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                        />
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{t('admin.llm.topPHint', '核心採樣機率')}</p>
                    </div>

                    {/* Top K */}
                    <div>
                        <label className="block text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">
                            {t('admin.llm.topK', 'Top K')}: <span className="text-blue-600 dark:text-blue-400 font-semibold">{topK}</span>
                        </label>
                        <input
                            type="range"
                            min="1"
                            max="100"
                            step="1"
                            value={topK}
                            onChange={(e) => setTopK(parseInt(e.target.value))}
                            className="w-full h-2 bg-gray-200 dark:bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                        />
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{t('admin.llm.topKHint', '候選 Token 數量')}</p>
                    </div>
                </div>

                {/* 第二行：2 個數字輸入框 */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Context Size */}
                    <div>
                        <label className="block text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">
                            {t('admin.llm.contextSize', '最大上下文視窗')}
                        </label>
                        <input
                            type="number"
                            min="256"
                            max="262144"
                            step="256"
                            value={maxTokens}
                            onChange={(e) => {
                                const nextMaxTokens = parseInt(e.target.value)
                                setMaxTokens(nextMaxTokens)
                                if (Number.isFinite(nextMaxTokens) && nextMaxTokens > 0) {
                                    setMaxCompletionTokens(getHalfContextSize(nextMaxTokens))
                                }
                            }}
                            className="w-full px-4 py-2.5 border rounded-md bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        />
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{t('admin.llm.contextSizeHint', '對話歷史總長度 (Ollama 用 num_ctx)')}</p>
                    </div>

                    {/* Max Completion Tokens */}
                    <div>
                        <label className="block text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">
                            {t('admin.llm.maxCompletionTokens', 'Max Completion Tokens')}
                        </label>
                        <input
                            type="number"
                            min="256"
                            max={getHalfContextSize(maxTokens)}
                            step="128"
                            value={maxCompletionTokens}
                            onChange={(e) => {
                                const nextValue = parseInt(e.target.value)
                                if (Number.isFinite(nextValue)) {
                                    setMaxCompletionTokens(Math.min(Math.max(nextValue, 256), getHalfContextSize(maxTokens)))
                                }
                            }}
                            className="w-full px-4 py-2.5 border rounded-md bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        />
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{t('admin.llm.maxCompletionTokensHint', '單次回覆最大長度，預設為 Max Context Size 的一半 (OpenAI/Anthropic 用 max_tokens；Ollama 用 num_predict)')}</p>
                    </div>
                </div>
            </div>

            {/* Connection Status */}
            <div className="flex gap-2">
                <button
                    onClick={checkConnection}
                    disabled={isChecking}
                    className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-md disabled:opacity-50 flex items-center justify-center gap-2 text-white font-medium transition-colors"
                >
                    {isChecking ? (
                        <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            {t('admin.llm.testing')}
                        </>
                    ) : (
                        <>
                            <Check className="w-4 h-4" />
                            {t('admin.llm.testConnection')}
                        </>
                    )}
                </button>
                <button
                    onClick={handleSave}
                    className="flex-1 px-4 py-2 bg-green-600 hover:bg-green-700 rounded-md text-white font-medium transition-colors"
                >
                    {t('admin.llm.saveSettings')}
                </button>
            </div>

            {/* Connection Message */}
            {connectionStatus !== 'idle' && (
                <div className={`p-3 rounded-md flex items-start gap-2 text-sm border ${
                    connectionStatus === 'success' ? 'bg-green-100 dark:bg-green-900/60 text-green-800 dark:text-green-200 border-green-200 dark:border-green-700' :
                    connectionStatus === 'error' ? 'bg-red-100 dark:bg-red-900/60 text-red-800 dark:text-red-200 border-red-200 dark:border-red-700' :
                    'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-600'
                }`}>
                    {connectionStatus === 'success' ? (
                        <Check className="w-5 h-5 flex-shrink-0" />
                    ) : connectionStatus === 'error' ? (
                        <AlertCircle className="w-5 h-5 flex-shrink-0" />
                    ) : null}
                    <span className="break-all whitespace-pre-line">{connectionMessage}</span>
                </div>
            )}
        </div>
    )
}
