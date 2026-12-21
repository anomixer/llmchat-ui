 LLMChat-UI — AGENTS.md

> **本檔是 AI Agent 與開發者的單一參考文件**：專案概況、開發指令、程式碼結構、開發慣例、API 對接規格、連線除錯知識與完整更新日誌全部收在這裡。
> 給一般使用者的雙語說明（GitHub 首頁門面）請見 [readme.md](readme.md)（繁中）與 [readme_en.md](readme_en.md)（英文）。

---

## 📌 專案概況

- **是什麼**：LLMChat-UI 是純前端（無後端）的瀏覽器端 LLM 聊天客戶端，為母專案 [LLMChat](https://github.com/anomixer/llmchat) 的免伺服器版本。
- **技術棧**：React 18 + TypeScript + Vite + Tailwind（玻璃擬態 UI）+ i18next。
- **資料持久化**：對話、設定、API Key 全部存瀏覽器 `localStorage`（`llmchat_conversations` / `llmchat_settings`），不上傳任何第三方。
- **部署**：純靜態網站，可部署 Vercel / Netlify / GitHub Pages（對應 `vercel.json`、`netlify.toml`、`.github/workflows/deploy.yml`）。
- **版本號**：`vYYMMDD` 格式（如 `v261204`），與 `package.json` 的 `version` 同步；`Header` 顯示的版號取自 `constants.ts` 的 `APP_CONFIG`（讀 package.json，不硬編）。

## 🛠 常用指令

```bash
npm install       # 安裝依賴
npm run dev       # 開發伺服器（http://localhost:3000）
npm run build     # 生產建置（vite build）
npm run preview   # 預覽建置產物
```

型別檢查（**提交前必須 0 error**）：

```bash
npx tsc --noEmit
```

## 🗂 程式碼結構

```
src/
├── App.tsx                      # 主應用：AVAILABLE_PROVIDERS 供應商清單、對話流程、模型清單 fallback
├── constants.ts                 # APP_CONFIG（title/version）
├── MarkdownMsg.tsx              # Markdown 訊息渲染（語法高亮、一鍵複製）
├── components/
│   ├── Header.tsx               # 頂欄：模型選單、Context 用量指示器、設定入口
│   └── ProviderSettings.tsx     # API 設定彈窗：供應商選擇、連線測試、獲取模型、進階參數
├── hooks/
│   ├── useChatStreaming.ts      # 核心：串流請求與解析（Ollama NDJSON／OpenAI SSE／Anthropic SSE、
│   │                            #   <think> 標記與 reasoning_content、AbortController 中斷）
│   ├── useConversations.ts      # 對話管理 + localStorage 持久化
│   ├── useSpeech.ts             # 語音辨識輸入／語音朗讀
│   ├── useAutoScroll.ts         # 串流智能滾動
│   └── ...                      # useKeyboardShortcuts / useMobileView / useThemeEffects 等
├── utils/
│   ├── url.ts                   # resolveEndpoints：端點解析與 URL 清理（/v1、/chat/completions 等後綴）
│   ├── providers.ts             # ProviderType 與 AVAILABLE_PROVIDERS 定義
│   ├── connectionDiagnostics.ts # 連線錯誤診斷（CORS／混合內容／私有網路存取分類 + 修復指引）
│   ├── devProxy.ts              # 開發環境 Proxy URL 轉換（所有 HTTP(S) API URL 統一走 /proxy/api 動態代理）
│   └── id.ts                    # makeMessageId()（時間戳 + 遞增計數，防同毫秒碰撞）
├── i18n/index.ts                # i18next 初始化
└── locales/*.json               # 五語系：zh-TW / zh-CN / en / ja / ko
```

## 📏 開發慣例

1. **i18n 五語 0 缺口**：任何使用者可見字串都要同時補進 5 個 locale 檔（zh-TW／zh-CN／en／ja／ko）；呼叫時可用 `t('key', '繁中 fallback')`。
2. **ID 生成**：訊息／對話／語音／壓縮等一律用 `makeMessageId()`，嚴禁裸 `Date.now()` 當 ID（同毫秒碰撞）。
3. **版號與日誌**：改變行為時，`package.json` 版號升為當日 `vYYMMDD`，並在本檔「📜 更新日誌」段落頂部補一條目。
4. **提交前健檢**：`tsc --noEmit` 0 error + `npm run build` 通過。
5. **文件語言**：文件與註解以繁體中文書寫；提交前以「僅簡體字字集」掃描本次修改檔案，避免混入簡體字形。
6. **請求標頭策略**（v261204 起）：無 API Key 的 GET 請求，只有 Ollama 系（`ollama`／`ollama-cloud`）附加 `X-Requested-With: XMLHttpRequest` 觸發 CORS 預檢；其他 OpenAI 相容供應商（vLLM／SGLang／LM Studio／custom 等）用無自訂標頭的「簡單請求」，減少不必要的預檢失敗面。
7. **錯誤呈現**：HTTP 錯誤以 `[HTTP狀態碼]: 錯誤主體` 格式直接顯示在對話卡片；網路層（CORS／TypeError）錯誤一律經 `describeConnectionError()`（`src/utils/connectionDiagnostics.ts`）轉為含修復指引的診斷訊息。

---

## 🔌 API 對接規格

（原 `api.md` 全文整併）

LLMChat-UI 在瀏覽器端直接向外部 LLM API 發送請求。本節記錄請求格式與響應解析規格。

### 🎯 支援的供應商規格

1. **Ollama 原生 API 規格**
2. **OpenAI 相容 API 規格**（適用於 OpenAI、DeepSeek、Groq、vLLM、SGLang、LM Studio 或任何自定義相容端點）
3. **Anthropic 原生 API 規格**

### 🏠 1. Ollama 原生 API 規格

當供應商類型設定為 `ollama` 且 URL 不含 `/v1` 時，前端直接請求本地或指定的 Ollama 服務。

**獲取可用模型列表**
- 端點：`GET {baseUrl}/api/tags`
- 響應格式 (JSON)：
  ```json
  {
    "models": [
      { "name": "llama3:latest", "modified_at": "2025-11-20T15:30:00Z", "size": 4661224676 }
    ]
  }
  ```

**發送對話請求 (串流)**
- 端點：`POST {baseUrl}/api/chat`
- 標頭：`Content-Type: application/json`
- 請求參數 (JSON)：
  ```json
  {
    "model": "llama3:latest",
    "messages": [
      { "role": "user", "content": "你好" }
    ],
    "options": {
      "temperature": 0.7,
      "top_p": 0.9,
      "top_k": 40,
      "num_predict": 2048
    },
    "stream": true
  }
  ```
  注意：前端的 `maxTokens`（Max Context Size）映射為 `num_ctx`，**不是** `num_predict`（v260702 修正，避免 Ollama Cloud `:cloud` 模型與 Groq 等觸發 HTTP 400）。
- 響應格式 (NDJSON/JSON-lines)：每行一個獨立 JSON：
  ```json
  {"message": {"role": "assistant", "content": "你好"}, "done": false}
  {"message": {"role": "assistant", "content": "！"}, "done": false}
  {"done": true, "eval_count": 25}
  ```

### ☁️ 2. OpenAI 相容 API 規格

當供應商類型為 `openai`、`deepseek`、`groq`、`vllm`、`sglang`、`lm-studio`、`custom` 等時，前端調用此格式端點。

**獲取可用模型列表**
- 端點：`GET {baseUrl}/v1/models`
- 標頭：`Authorization: Bearer {apiKey}`（若需要金鑰）
- 響應格式 (JSON)：
  ```json
  {
    "data": [
      { "id": "gpt-4o", "object": "model", "owned_by": "openai" }
    ]
  }
  ```

**發送對話請求 (串流)**
- 端點：`POST {baseUrl}/v1/chat/completions`
- 標頭：`Content-Type: application/json`、`Authorization: Bearer {apiKey}`（若設定金鑰）
- 請求參數 (JSON)：
  ```json
  {
    "model": "gpt-4o",
    "messages": [
      { "role": "user", "content": "Hello" }
    ],
    "temperature": 0.7,
    "top_p": 0.9,
    "max_tokens": 2048,
    "stream": true
  }
  ```
- 多模態圖片上傳格式（若有附加圖片）：
  ```json
  {
    "model": "gpt-4o",
    "messages": [
      {
        "role": "user",
        "content": [
          { "type": "text", "text": "這張圖片是什麼？" },
          { "type": "image_url", "image_url": { "url": "data:image/png;base64,..." } }
        ]
      }
    ],
    "stream": true
  }
  ```
- 響應格式 (Server-Sent Events / SSE)：
  ```
  data: {"id": "chatcmpl-123", "choices": [{"delta": {"content": "Hello"}}]}
  data: {"id": "chatcmpl-123", "choices": [{"delta": {"content": "!"}}]}
  data: [DONE]
  ```

### 🧠 DeepSeek R1 思考過程解析

1. **Ollama 思考輸出**：Ollama 通常直接在 `content` 欄位輸出 `<think>思考內容</think>` 標記。前端串流解析器自動分離標記內文字並導向思考面板。
2. **DeepSeek 原生 API 思考輸出**：DeepSeek R1 SSE 串流在 choices 的 delta 中包含 `reasoning_content` 欄位，前端自動解析並流式渲染：
   ```
   data: {"choices": [{"delta": {"reasoning_content": "分析用戶問題..."}}]}
   ```

### 🦉 3. Anthropic Claude API 規格 (原生直連)

當供應商類型設定為 `anthropic` 或 `synthetic` 時，前端直接與 Anthropic 規格的端點通訊。

**獲取可用模型列表**
- 端點：`GET {baseUrl}/v1/models`
- 標頭：`x-api-key: {apiKey}`、`anthropic-version: 2023-06-01`、`dangerously-allow-browser: true`

**發送對話請求 (串流)**
- 端點：`POST {baseUrl}/v1/messages`
- 標頭：`Content-Type: application/json`、`x-api-key: {apiKey}`（若設定金鑰）、`anthropic-version: 2023-06-01`、`dangerously-allow-browser: true`
- 請求參數 (JSON)：
  ```json
  {
    "model": "claude-3-5-sonnet-20241022",
    "system": "你是一個有用的AI助手，請用繁體中文回答用戶的問題。",
    "messages": [
      { "role": "user", "content": "Hello" }
    ],
    "max_tokens": 4096,
    "temperature": 0.7,
    "top_p": 0.9,
    "top_k": 40,
    "stream": true
  }
  ```
- 響應格式 (SSE)：採用事件標籤，前端解析器提取事件中的文字增量：
  ```
  event: message_start
  data: {"type": "message_start", ...}

  event: content_block_start
  data: {"type": "content_block_start", ...}

  event: content_block_delta
  data: {"type": "content_block_delta", "delta": {"type": "text_delta", "text": "Hello"}}
  ```

### ❌ 錯誤處理說明

本專案為純前端架構。當直連的 API 發生非 200 之 HTTP 錯誤時，`useChatStreaming` 會自動讀取回應主體（Body），以 `[HTTP狀態碼]: 錯誤主體` 的格式拋出例外（例如 `[400]: {"error":"max_tokens exceeds..."}`），直接顯示在對話介面上供除錯。網路層錯誤（CORS 等，fetch 拋 `TypeError`）則經 `describeConnectionError()` 轉為含修復指引的診斷訊息。

---

## 🧰 連線除錯知識（CORS 與本地引擎）

（原 `api.md` CORS 章節 + readme 警告整併；純前端架構下所有請求由瀏覽器直接發出，能否放行取決於「頁面來源（Origin）」與伺服器的 CORS 回應標頭，**與 API 網址填 `localhost` 或 `127.0.0.1` 無關**。）

### 各引擎的 CORS 需求

| 引擎 | 預設行為 | 解法 |
|---|---|---|
| **vLLM** | `allowed_origins` 預設**空清單**，完全禁止瀏覽器跨來源 | `vllm serve <模型> --allowed-origins '["*"]'`，或只放行頁面 origin（如 `'["https://你的帳號.github.io"]'`）。PowerShell 用單引號包 JSON；cmd 寫 `"[\"*\"]"` |
| **Ollama** | 需明確設定 | `OLLAMA_ORIGINS="*" ollama serve`（或指定 origin） |
| **SGLang** | 無內建 CORS 開關 | 反向代理（Caddy／nginx）附加 `Access-Control-Allow-Origin`，或本機執行前端（同源） |
| **LM Studio** | 無內建 CORS 開關 | 同上 |

### 瀏覽器層的其他封鎖原因

- **混合內容（Mixed Content）**：HTTPS 頁面（如 GitHub Pages）→ HTTP 遠端 API 會被瀏覽器直接封鎖（localhost／127.0.0.1 除外，瀏覽器視為可信來源（trustworthy origin））。解法：HTTPS 端點、隧道（ngrok／cloudflared）、或本機執行前端。
- **私有／本地網路存取（Private Network Access）**：公開網頁 → localhost 的請求，Chrome 可能另外要求伺服器回應特別標頭或使用者授權。前端診斷會在 Console 出現此類錯誤時提示改本機執行。
- **Page Assist 等 Ollama 瀏覽器插件**：會攔截發往 Ollama 的請求並改寫 `Origin` 標頭，導致瀏覽器以 CORS 錯誤擋下回應（`net::ERR_CONNECTION_REFUSED` 或 CORS Header 缺失）。解法：停用插件、加入排除名單、或改用無痕模式。連線失敗時前端錯誤訊息也會主動提示此項。
- **Ollama `:cloud` 模型**：Ollama 代理雲端模型時發生跨網域重定向，觸發瀏覽器 CORS 嚴格封鎖，**純前端版無法使用**；必須改用有後台的 `llmchat`。

### 前端內建的診斷行為

- 設定面板「測試連接」與「獲取模型」失敗時：顯示供應商專屬修復指引（vLLM 啟動命令、SGLang/LM Studio 代理建議、Ollama `OLLAMA_ORIGINS`）。
- 對話請求被 CORS 擋下時：對話卡片顯示完整診斷步驟，而非裸的 "Failed to fetch"。
- 模型清單載入失敗時：自動 fallback 到該供應商的主流模型清單（允許手動鍵入任何非清單模型）。

---

## 📜 更新日誌

（原 `CHANGELOG.md` 全文整併）

### v261221 (2026-12-21)

- 🎨 **新增「單次輸出 Token 上限」參數與 UI 重新設計**：
  - 新增 `maxCompletionTokens` 參數，預設值為 Max Context Size 的一半（例：8192→4096、262144→131072，最低 256），獨立控制單次回覆的最大長度，解決「每次對話只生成約 4000 tokens 就停」的問題。
  - 當 Max Context Size 被手動修改或自動取得模型 context 時，Max Completion Tokens 同步重算為一半；輸入框的 `max` 也同步調整為 Max Context Size 的一半。
  - 重新設計進階參數 UI 為美觀的 2 行佈局：
    - 第一行：3 個滑桿（Temperature / Top P / Top K），桌面 1/3 寬，每個參數值以藍色粗體顯示。
    - 第二行：2 個數字輸入框（Max Context Size / Max Completion Tokens），桌面 1/2 寬。
  - 每個參數下方加入清楚的 Hint 說明文字（灰色小字），如「對話歷史總長度 (Ollama 用 num_ctx)」、「單次回覆最大長度 (OpenAI/Anthropic 用 max_tokens)」。
- 🤖 **自動獲取模型 Context Size**：
  - Ollama：先呼叫 `/api/ps` 讀取目前選定（或第一個）已載入模型的實際 `context_length`；模型未載入時才呼叫 `/api/show` 取得 Modelfile 明確設定的 `num_ctx`，並自動填入 Max Context Size 與一半的 Max Completion Tokens；即使目前模型仍在清單中，按「獲取模型」也會重新抓取並填入最新值。
  - Custom Provider／OpenAI 相容 Provider：取得模型列表時保留並解析各模型的 context metadata（`context_length`、`context_window`、`max_context_length`、`max_model_len` 等）；缺少時再靜默探測 `/models/{id}`、Ollama `/api/ps`／`/api/show`、vLLM `/props`、LM Studio `/api/v0/models`。找不到任何 context 資訊時保留現值。
  - 不採用 Ollama `model_info` 的 `<architecture>.context_length` 作為填入值，因為那是模型原生上限（例如 1M），不一定等於 Ollama 引擎實際載入的 context size（例如 256K）。
  - 切換模型時，同樣自動抓取該模型的 context size 並更新 UI。
  - 靜默失敗：若 API 呼叫失敗、模型 API 未提供 context 資訊或 Provider 不支援探測（例如 OpenAI／Anthropic 官方 API），不影響使用者體驗，保持現有值。
- 🐛 **修正開發模式各 Provider（本地引擎＋Custom Provider＋遠端 API）仍遇 CORS**：
  - `getProxiedUrl()` 於 `npm run dev` 時，將**所有** HTTP(S) API URL（含 Ollama／vLLM／SGLang／LM Studio／llama-server 任何埠口或主機、Custom Provider、遠端 OpenAI 相容 API）統一轉為 `/proxy/api?target=<encoded URL>`；不再依賴寫死的預設埠口對照表，正式部署（production build）仍直接使用原始 URL。
  - `vite.config.js` 移除靜態 `server.proxy` 埠口表，改以 `devApiProxy` middleware 透過 Node `http`／`https` 動態轉發，支援 request body、`Authorization` 等 header 與 SSE 串流，並在瀏覽器中止請求時終止 upstream 連線。
  - 呼叫端改為先以原始 URL 執行 `resolveEndpoints()` 算出 models／chat 端點，再對最終 URL 使用 `getProxiedUrl()`（Provider 設定、主畫面模型清單與 `useChatStreaming` 全部套用），避免 proxy 包裝破壞 `/v1` 路徑判斷。
  - `npm run dev` 後需重啟 Vite dev server（`vite.config.js` 變更不會熱重載）；部署後仍需由 API 端設定 CORS。
- 🐛 **修正單次輸出長度限制 Bug**：
  - **Anthropic 格式**：從硬編碼 `max_tokens: 4096` 改為使用 `settings.maxCompletionTokens`。
  - **OpenAI 相容格式**：從硬編碼 `max_tokens: 8192` 改為使用 `settings.maxCompletionTokens`。
  - **Ollama 格式**：串流請求的 `num_predict` 改為使用 `settings.maxCompletionTokens`，與 `num_ctx`（Context Size）分離。
  - 徹底解決「對話生成到 4000 左右就停止」的根本原因（之前誤把「單次輸出上限」與「總 Context Size」混淆）。
- 🗂️ **完整資料流與持久化**：
  - `ProviderSettings` 傳遞 `maxCompletionTokens` → `App.tsx` 儲存至 `localStorage`（`adminProviderSettings`）→ `useChatStreaming` 使用於實際 API 請求。
  - 補齊 `App.tsx` 所有同步點（初始狀態、預設設定、模型載入同步、`/compact` 壓縮設定），確保 `maxCompletionTokens` 不會在狀態同步時被重置為預設值。
  - 所有參數（`maxTokens` / `maxCompletionTokens` / `temperature` / `topP` / `topK`）正確儲存與讀取。
- 🌐 **語系更新**：五語系（zh-TW／zh-CN／en／ja／ko）補齊 `maxCompletionTokens` / `contextSizeHint` / `maxCompletionTokensHint` 等 key，將 `admin.llm.contextSize` 標籤翻譯為各語系（最大上下文視窗／最大上下文窗口／Max Context Size／最大コンテキストウィンドウ／최대 컨텍스트 윈도우），更新 `maxCompletionTokensHint` 說明「預設為 Max Context Size 的一半」，並同步更新 `settings.parameters.maxTokens` 的 Context Window 說明，0 缺口。
- 🧹 **程式碼清理**：移除 `App.tsx` 模型載入失敗時的無意義 `local-model` placeholder，改為空陣列（使用者可手動輸入模型名稱）。

---

### v261205 (2026-12-05)

- 🚀 **開發環境 Vite Proxy 自動轉發，完全解決本地 CORS 問題**：
  - **痛點**：本地 `npm run dev` 在 `localhost:3000`，打任何其他端口的本地 LLM 引擎（Ollama `11434`、vLLM `8000`、SGLang `30000`、LM Studio `1234`、llama-server `8080` 等）都是跨來源請求（不同端口），全部會遇到 CORS 預檢失敗。
  - **解決方案**：在 `vite.config.js` 加入開發環境 Proxy 轉發（`/proxy/ollama` → `http://127.0.0.1:11434` 等 6 個本地引擎端點），前端自動偵測開發環境並將本地 URL 轉為 proxy 路徑。
  - **新增檔案**：`src/utils/devProxy.ts`，提供 `getProxiedUrl()` 自動轉換（開發環境返回 `/proxy/*`，生產環境返回原 URL）。
  - **修改檔案**：`src/components/ProviderSettings.tsx` 與 `src/hooks/useChatStreaming.ts` 匯入並使用 `getProxiedUrl()`，連線測試、模型獲取、對話請求全部自動走 proxy。
  - **效果**：
    - ✅ 本地開發 `npm run dev` **完全不用設定 CORS**（Ollama 不用 `OLLAMA_ORIGINS`，vLLM 不用 `--allowed-origins`），只要本地引擎在預設端口執行，前端自動透過 Vite proxy 轉發。
    - ⚠️ GitHub Pages／Vercel／Netlify 等靜態部署後，proxy 機制失效（沒有 Vite dev server），仍需依照 v261204 的 CORS 設定指引啟動各引擎。
  - 📝 文件更新：README 雙語新增「開發環境優勢」章節，詳列支援的預設端口與自動轉換機制，並提醒部署環境 proxy 失效需設定 CORS。

---

### v261204 (2026-12-04)

- 🦙 **vLLM／本地引擎 CORS 診斷與修正**：
  - 對齊 vLLM 上游行為：vLLM **預設 `allowed_origins` 為空、完全禁止瀏覽器跨來源存取**，這是從 GitHub Pages 等部署頁面連線本機 vLLM（即使填 localhost／127.0.0.1）失敗的根本原因。現在連線測試／獲取模型失敗時，會直接給出供應商專屬修復指引：vLLM `--allowed-origins '["*"]'` 啟動命令、SGLang／LM Studio 反向代理建議、Ollama `OLLAMA_ORIGINS="*"`。
  - 新增 `src/utils/connectionDiagnostics.ts`：自動偵測「HTTPS 頁面 → HTTP 遠端 API」的混合內容（Mixed Content）封鎖，以及「HTTPS 頁面 → localhost」的私有網路存取（Private Network Access）政策可能；`useChatStreaming` 的對話請求被 CORS 擋下時，對話卡片不再僅顯示裸的 "Failed to fetch"，而是附可行動步驟的完整診斷。
  - 非 Ollama 的 OpenAI 相容供應商（vLLM／SGLang／LM Studio／Custom 等）在無 API Key 時不再附加 `X-Requested-With` 自訂標頭，改用無預檢的「簡單請求」，減少不必要的 CORS 失敗面（Ollama 系維持 v260611 的預檢行為）。
  - 🌐 五語系（zh-TW／zh-CN／en／ja／ko）新增 6 個診斷 key（`networkFailHint`／`mixedContentHint`／`privateNetworkHint`／`vllmCorsFix`／`localEngineCorsFix`／`ollamaCorsFix`），0 缺口。
  - 📝 文件同步：README 雙語補上「本地推理引擎 CORS 需求」章節（含 vLLM 啟動命令與 PowerShell／cmd 引號寫法）。
- 📚 **文件整併**：`api.md` 與 `CHANGELOG.md` 全數收進本檔（AGENTS.md），根目錄只留雙語 readme 作為 GitHub 門面；開發規格、除錯知識與版本歷史統一看本檔。

---

### v260820 (2026-08-20)

- 🔒 **型別健康 (TypeScript 0 error)**：
  - 新增 `src/vite-env.d.ts`，為 `import.meta.env` 的 4 個 `VITE_*` 變數提供型別（原 8 個 tsc error 清除）。
  - `ChatSettings` 補上 `systemPrompt` 欄位；簡化 `User` type（移除未使用的 createdAt/lastLoginAt）。
- 🐛 **Bug 修復**：訊息/對話/語音/壓縮共 8 處原先用 `Date.now()` 直接當 ID，同一毫秒會碰撞 → 改用 `makeMessageId()`（時間戳 + 遞增計數）確保唯一。
- 🧹 **死碼清除**：刪除孤兒元件 `LanguageSelector.tsx`、8 個未使用的 lucide import、以及純前端 guest 模式下恆為 false 的 `authLoading`/`authError` 與對應的 dead early-return。
- 📝 **文件重構與補完**：README 雙語拆為 `readme.md`（繁中）與 `readme_en.md`（英文）並互設交叉連結；CHANGELOG 收斂（178 → 128 行）；api.md 對照程式碼驗證一致；README 功能特色補上 v260809 的 **Context 用量指示器與 `/compact` 對話壓縮**（此前漏列）。
- 🌐 **國際化（i18n）完整覆蓋**：
  - 補全 `/compact` 對話壓縮（6 key）+ `system.summarizationPrompt` + `header.contextUsage`（Context 用量指示器 tooltip）的 5 語翻譯（zh-TW/zh-CN/en/ja/ko），此前 en/ja/ko 皆 fallback 成中文。
  - 全面掃描 code 所有 `t('key')` 使用點，補齊 `header.model.*`、`conversation.export.*`、`input.files.pdfNote` 等遺漏 key，五語 0 缺口。
  - Header 的 `app.title`/`app.version` 改用 `APP_CONFIG` 常數（版本號為動態值，不應硬編進語系檔而過時）。
  - 日文/韓文文句重寫為自然表達，移除混入英文的「Context の空き」等不自然句。
- ✅ **健檢**：前端 `tsc --noEmit` 由 baseline 10 → 0 error；`vite build` 通過；i18n 全面掃描 0 缺口。

---

### v260809 (2026-08-09)

- 📊 **新增 Context 用量指示器 (Context Token Usage Indicator)**:
  - 於左上方模型選單右側新增一個用量指示器，即時顯示當前對話已消耗的 Token 數量以及所佔最大上下文 (Max Context Size) 的百分比比例，格式為：`"xxxK (nnn%)"`。
  - 對話總 Token 包含了系統提示詞 (System Prompt)、歷史對話、以及當前正在串流中的文字，生成時可即時跳動更新。
- 🗜️ **對話壓縮功能 (`/compact`)**:
  - 當點擊 Context 用量指示器，或是使用者手動輸入 `/compact` 指令時，會自動觸發歷史對話壓縮（對話摘要）。
  - 系統會調用 AI 將目前的對話記錄摘要成一段緊湊的「歷史摘要」，並將其作為 `System Prompt` 注入或作為隱藏的歷史起點，隨後清空過往詳細對話，將上下文佔用比例重置到最低，解決長對話爆 Token 限制的問題。
- 🔄 **清除快取後模型載入同步邏輯修正**:
  - 修正了當瀏覽器快取被清空時，重新加載首頁導致選用模型跳回清單第一個模型的 Bug。引進了「階層式模型選擇解析」，優先沿用資料庫回傳的 `serverSettings.model`。
- 🐛 **Bug 修正 (發送端重複發送與 Token 估算跳動)**:
  - 修正了發送請求時，最新使用者 Prompt 被重複組裝到 `history` 載荷中發送兩次的 Bug，大幅節省 Token 消耗。
  - 修正了串流生成前後，由於未儲存的 `streamingMessage` 殘留以及助理 `msg.tokenCount` 低估所引起的「Token 用量顯示跳水/跳動」的問題。
- 📝 **文件同步更新**：同步更新 `package.json` 與更新日誌並更新版號。

---

### v260723 (2026-07-23)

- 🔑 **地端 LLM 引擎支援選填 API Key (Optional API Key for Local Engines)**:
  - 允許使用者在配置本地 `Ollama`、`vLLM`、`SGLang` 與 `LM Studio` 時輸入選填（Optional）的 API Key，以便支援前端有自建驗證代理（Reverse Proxy）或 API 閘道的部署環境。
- 📝 **文件同步更新**：同步更新 `package.json` 與更新日誌並更新版號。

---

### v260702 (2026-07-02)

- 🛠️ **模型設定與參數解析優化 (Fix Ollama Cloud & 400 parameter errors)**:
  - 修正了在對話發送時，`useChatStreaming` 錯誤地將 `maxTokens`（Context Size）套用到 `num_predict` 的問題。現在只會正確地將其套用為 `num_ctx`，解決了 Ollama Cloud 上 `:cloud` 模型及部分 OpenAI 相容 API（如 9router/Groq）因 Context 設太大而觸發單次輸出上限（HTTP 400 Bad Request）的 Bug。
- 👁️ **API 錯誤診斷機制大提升**:
  - 前端配合將底層詳細錯誤資訊直接呈現在對話卡片上，取代原本含糊的「抱歉，發生錯誤。請檢查後端服務是否正常運行。」，以 `[HTTP狀態碼]: 錯誤主體` 的格式（例如 `[400]: {"error":"max_tokens..."}`）顯示，供使用者即時診斷 API 連線與參數問題。
- 📅 **防止日期幻覺與 Ambiguity 警告 (Prevent Date Hallucination)**:
  - 在發送對話時，前端 `useChatStreaming` 會自動獲取當前系統時間並轉換為 `YYYY年M月D日` 格式注入 System Prompt，並在月日小於等於 12 且不相等時（如 7 月 2 日）附帶月日防混淆警告，引導 AI 正確理解當下日期。
- 🎨 **UI 介面微調 (Max Context Size 與選單寬度優化)**:
  - 將 UI 及多國語系 locale 檔中的「Max Tokens (Context Size)」全面更名為更精確的 **「Max Context Size」**。
  - 將頂部 Title 旁的模型選單下拉寬度由 `w-48`（192px）加寬至 **`w-80`（320px）**，並加上 `overflow-x-hidden`，徹底解決長模型名稱（如 `nvidia/minimaxai/minimax-m2.7`）在選單內折行或下方冒出左右滾動條的視覺問題。
- 📝 **文件同步更新**：同步更新 `README.md` 與更新日誌並更新版號。

---

### v260618 (2026-06-18)

- 🎨 **重構 AI 供應商配置介面與版面升級**：
  - 將配置視窗由原先的單欄式大幅拓寬並改為 **2x2 網格佈局**（左上：供應商選擇，右上：API 金鑰與認證；左下：純文字模型，右下：視覺/多模態模型），提供更清晰、寬敞且不會擁擠的視覺體驗。
- 👁️ **新增獨立的視覺模型 (Vision Model) 支援**：
  - 在設定介面中加入專屬的「視覺模型」選擇下拉選單。
  - 實作智慧動態切換：當用戶輸入框中未附加圖片時，系統依舊使用預設的純文字模型以節省成本；一旦偵測到附加圖片，將自動在背景把 API 請求切換為設定的視覺模型（例如平常對話用 `llama3`，傳圖時自動切為 `llava`）。
- 🎛️ **補齊進階生成參數**：
  - 在進階參數區塊中，除了原有的 Temperature 與 Max Tokens (Context Size) 外，重新加回了 **Top P** 與 **Top K** 兩個精細控制參數的滑桿。
  - 將上述參數完整串接到底層請求中，包含 Ollama NDJSON 規格、Anthropic 格式以及 OpenAI 相容 API 格式皆能正確傳遞。

---

### v260617 (2026-06-17)

- 🔌 **引進全新 API 端點解析器與 URL 清理機制**：
  - 實作了強大的 `resolveEndpoints` 輔助工具，能精確清理並解析各種 API URL 後綴（如 `/chat/completions`、`/v1/chat/completions`、`/api/chat` 等），自動提取正確的對話與模型列表端點，徹底解決當用戶將 Base URL 填寫為包含 `/chat/completions` 等路徑或使用 Google Gemini OpenAI 相容端點時 models API 報 404/連線失敗的問題。
- 🐙 **新增 GitHub Models 供應商支援**：
  - 在可選 AI Provider 列表中新增了 **GitHub Models** (`https://models.github.ai/v1`)，便於用戶接入 GitHub Marketplace 提供的各類先進 AI 模型。
- 🔑 **實作純前端 GitHub OAuth 快速登入功能 (PKCE 授權碼流程)**：
  - 在設定面板中新增了 GitHub OAuth 互動登入模組。使用者可以配置自己的 GitHub Client ID 並一鍵完成 OAuth 登入，登入後系統自動在背景透過安全的 PKCE 流程向 GitHub 伺服器兌換 Token 並填入設定，同時也提供了手動建立 Personal Access Token (PAT) 作為備用方案的引導。
- 🔄 **更新預設最新熱門模型庫**：
  - 更新了各大主要 AI Provider（包括 OpenAI, Gemini, Groq, xAI Grok 等）的預設 fallback 模型列表（例如新增了 OpenAI 的 `o1`/`o3-mini`、Gemini `2.0`/`2.5` 以及 Groq 的 `llama-3.3-70b-specdec`/`deepseek-r1` 等）。

---

### v260611 (2026-06-11)

- 🌐 **優化本地與遠端大模型 (Ollama, LM Studio 等) 的連線與 CORS 相容性**：
  - **移除了 GET 請求中不必要的 Content-Type 標頭**：在連線檢查與獲取模型列表的 `GET` 請求中移除 `'Content-Type': 'application/json'`。這使得無金鑰的本地或遠端伺服器請求能作為 CORS 的「簡單請求」發送，成功避免被 Cloudflare WAF 或代理伺服器安全規則阻擋而導致連線失敗。
  - **新增 X-Requested-With 標頭解決瀏覽器不送 Origin 的問題**：在無金鑰本機/遠端大模型 `GET` 請求中加入 `'X-Requested-With': 'XMLHttpRequest'` 自訂標頭。這會強制瀏覽器送出 `OPTIONS` 預檢請求，並確保發送正確的 `Origin: http://localhost:3000` 標頭，從而使 Ollama / Cloudflare 順利返回 CORS 跨來源放行回應。（v261204 起此行為僅保留給 Ollama 系供應商。）
  - **支援 Ollama 走 OpenAI 相容端點**：當選用 Ollama 且 API 網址設定以 `/v1` 結尾時（例如 `https://ollama.johantw.qzz.io/v1`），系統將自動選用 OpenAI 相容端點（`/v1/models` 與 `/v1/chat/completions`）進行通訊，以適應僅轉發 `/v1` 路徑的遠端反向代理；而無 `/v1` 時則維持原生 Ollama API 以確保向下相容性。
  - **惠及所有本地大模型伺服器**：LM Studio、vLLM、SGLang 等其他本地伺服器在無密鑰連線時，亦受惠於 GET CORS 預檢優化，連線與使用更為流暢。
  - **文件提示新增**：於 README 中新增針對 Page Assist 等瀏覽器插件的詳細衝突排除指南。詳細說明 Page Assist 插件如何在一般模式下自動攔截發往 Ollama 的請求並重寫 `Origin` 標頭為目標主機，從而導致瀏覽器 CORS 機制失敗並阻擋回應（顯示 `net::ERR_CONNECTION_REFUSED` 或 CORS Header 缺失）的底層原因與排除方法。
  - **錯誤提示優化**：在五國語系 (中/英/日/韓) 的 API 連線測試失敗錯誤提示 (`corsHint`) 中，主動補充檢查是否執行干擾之擴充功能 (如 Page Assist) 的提示，提升使用者的排查效率。

---

### v260602 (2026-06-02)

- 🚀 **純前端 Serverless 架構全面升級**：直接對齊 `llmchat` 最新版的前端優化與玻璃擬態樣式。全面移除 Node.js/Express 後端，支援以純靜態網頁部署至 Vercel、Netlify、GitHub Pages 等平台。
- 🗄️ **瀏覽器本地資料持久化 (localStorage)**：
  - 重構對話管理，將對話歷史儲存從後端伺服器轉移到瀏覽器本地儲存（`llmchat_conversations` 鍵值），支援自動還原儲存時的 timestamp 格式。
  - 將使用者偏好設定（語系、主題、Token 統計開關等）全數儲存至本地 `llmchat_settings`，刷新網頁立刻載入偏好。
  - 修正了主題模式衝突所導致的 Token 統計數據對比度問題：在 `tailwind.config.js` 加入 `darkMode: 'class'`，並將 `text-gray-600` 與 `dark:text-gray-300` 顯式綁定在 Token 統計數據 span 上，確保亮色與深色模式下均有清晰對比度。
- ⚡ **前端直連 AI 供應商 API (CORS Ready & Anthropic 支援)**：
  - 支援在瀏覽器端直接向本地 Ollama 或者是雲端 API (OpenAI, DeepSeek, Groq 等相容規格之 `/v1/chat/completions` 網址) 發送連線。
  - 改用瀏覽器原生 **AbortController** 中斷連線，在使用者雙擊「停止生成」時直接在客戶端中止 API 請求。
  - 解析器同時支援並相容 OpenAI SSE 規格、Ollama NDJSON 規格與 Anthropic 原生協定（含 `/v1/messages` 格式與 `content_block_delta` SSE 串流），並特別優化了 DeepSeek R1 思考過程的 `reasoning_content` 即時串流解析與折疊展示。
  - 在 `App.tsx` 的 `AVAILABLE_PROVIDERS` 中補全所有供應商，與母專案 `llmchat` 的 Provider Manager 完整對齊（包含 Gemini、Anthropic Claude、Mistral、xAI Grok、OpenRouter、Together、Moonshot 等）。
  - 對本地及無金鑰 Provider（Ollama, vLLM, LM Studio 等）動態設定免 API Key，其餘雲端服務則動態驗證 API Key。
  - 新增 API URL `/v1` 容錯清理，自動移除填寫的重複路徑以避免 404 連線錯誤。
- 🔧 **整合 API 設定彈窗 (ProviderSettings Modal) 與 5 語系 i18n**：
  - 在使用者偏好設定選單內新增「配置 API 與模型」按鈕，點擊喚起精美的玻璃擬態彈框進行大模型 API 的對接配置。
  - **模型名稱動態獲取與選擇（對齊母專案 llmchat）**：在設定彈框中新增了「獲取模型」按鈕。當點擊時，前端會直連該 Provider API（Ollama 使用 `/api/tags`，雲端使用 `/v1/models`）獲取可用模型清單，並自動將手動輸入框轉換為下拉式選單（`<select>`）以便使用者點選；同時提供一鍵切換回手動輸入（✏️/📋）的彈性機制。
  - 針對瀏覽器直連雲端 API 常遇到的 **CORS 跨來源限制**，加入 **模型清單 Fallback 機制**。當連線檢查或模型載入失敗時，系統會自動載入該供應商的主流模型（如 `gpt-4o`、`deepseek-chat`）以確保使用者能直接連線，且允許手動鍵入任何非清單模型。
  - 重構 `ProviderSettings.tsx` 中的連線測試機制，改為直接由前端 fetch 網址並回傳連線成功與否，若失敗會提供詳細的 CORS 偵錯建議。
  - 新增並補全了語系字串，使「配置 API 與模型」按鈕、彈窗標題與 `ProviderSettings.tsx` 中的所有欄位、連線檢查狀態與詳細錯誤訊息（包含 401 授權、CORS 錯誤、各狀態碼等），在五種語言（中/英/日/韓）下皆能正確多國語系化。
  - 移除了 `ProviderSettings.tsx` 內部重複的多餘標題，解決彈窗頂部出現雙重標題的問題。
- ⚙️ **顯示禁用的聯網搜尋按鈕**：
  - 在聊天輸入列中重新顯示地球（聯網搜尋）按鈕以對齊母專案排版。將其設定為禁用並支援滑鼠懸停 tooltip 提示："💡 純前端版暫不支援自訂聯網搜尋功能"（已翻譯為 5 國語言）。
- 🌐 **雙語說明 README 與 GitHub Pages 自動部署**：
  - 簡化 `vite.config.js`，移除了後端服務代理路由 (proxy)。
  - 將 `.env.example` 改寫為前端預設供應商與模型之變數。
  - 重構 `README.md` 為英中雙語結構，頂部提供快速跳轉連結，並新增 Vercel/Netlify/GitHub Pages 部署指南與啟用 CORS 跨來源連線（`OLLAMA_ORIGINS=*`）說明。
  - 修正了 `Header.tsx` 中的 GitHub 圖示路徑為相對路徑，解決子目錄託管環境下的圖示 404 問題，並將導覽列連結與 README 中的一鍵部署連結重定向至最新的前端專案庫 `https://github.com/anomixer/llmchat-ui`。
- ⚡ **極致編譯效能優化 (Code Splitting & Start Script)**：
  - 配置 `vite.config.js` 的 `manualChunks` 機制，將 `react-markdown` 與 `react-syntax-highlighter` 等重型庫抽離。
  - 首頁主 bundle 從原先的 `1.1MB` 驟降至 `126.67 kB`，消除編譯大型 chunks 警告，大幅改善靜態網站首屏載入速度。
  - 在 `package.json` 中新增 `start` 腳本對應到 `vite` 指令，方便使用者直接執行 `npm start` 啟動本地開發。

---

## 🗂️ 早期版本（v1.2.0 ~ v1.0.0，精簡摘要）

以下為 2025-11 初版開發版本，各以一行摘要重點：

- **v1.2.0 (2025-11-17)** — 純前端架構（移除後端、直連 Ollama API）、靜態部署（Vercel/Netlify）、Markdown 完整支援、串流智能滾動、程式碼一鍵複製。
- **v1.1.0 (2025-11-16)** — 玻璃擬態視覺、全螢幕沉浸、thinking 可收合顯示、GitHub 標誌連結。
- **v1.0.0 (2025-11-15)** — 初版全功能：多對話管理、實時串流、檔案上傳、語音、快捷鍵、JSON/MD 導出。