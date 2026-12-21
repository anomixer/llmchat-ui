> 🇬🇧 English: [readme_en.md](readme_en.md)

## 中文說明

一個運行於瀏覽器端的現代化大語言模型用戶端 (LLM Client)，採用**純前端靜態架構**。不需依賴後端 Node.js 伺服器，直接與本地的 Ollama、OpenAI、DeepSeek、Groq 或任何相容 OpenAI 格式的 API 終端直接連線，非常適合部署在 Vercel、Netlify、GitHub Pages 等靜態託管平台。

![介面截圖](./public/screenshot-1.png)

> [!NOTE]
> - 本專案是母專案 [LLMChat](https://github.com/anomixer/llmchat) 的純前端客戶端（免伺服器）版本。開發者 API 連線規格、CORS 除錯知識與版本演進歷程，已整併至 [AGENTS.md](AGENTS.md)。
> - 💡 純前端版暫不支援自訂聯網搜尋功能。

### 🌟 功能特色

- **純前端無後端架構**：100% 於瀏覽器內執行。所有的對話歷史記錄、API 設定、密鑰都安全地儲存於本地 `localStorage`，保障私隱。
- **多元 AI 供應商連線**：支援本地 Ollama (`http://localhost:11434`)，以及 OpenAI, DeepSeek, Groq 或者是任何自定義的 OpenAI 規格網址。
- **DeepSeek R1 思考過程顯示**：完整支援流式思考輸出，提供精美的可折疊思考區塊，方便閱讀推理過程。
- **現代玻璃擬態介面**：極致美學的毛玻璃設計，具備亮色、暗色與隨系統變換的自適應主題，並配備寬敞的 2x2 網格 AI 供應商配置介面。
- **進階生成參數控制**：支援 Temperature、Top P、Top K、Max Context Size 與 Max Completion Tokens；Max Completion Tokens 預設為 Max Context Size 的一半；獲取 Ollama 模型時會自動從引擎實際載入狀態（`/api/ps`）填入 Max Context Size，Custom Provider／OpenAI 相容端點則讀取模型列表的 context metadata（缺少時探測常見引擎端點）填入，切換或重新取得模型亦同步更新。
- **Context 用量指示器與對話壓縮**：模型選單旁即時顯示當前對話已消耗的 Token 佔用比例（`xxxK (nnn%)`），並提供 `/compact` 指令（或點擊指示器）將歷史對話自動摘要壓縮，釋放上下文空間、避免長對話爆 Token 上限。
- **多功能對話輔助**：支援語音辨識輸入、語音朗讀、文字與檔案上傳（作為對話上下文）、程式碼區塊一鍵複製等。
- **多語系介面**：支援 5 種語言（繁體中文、簡體中文、英文、日文、韓文），可在設定面板即時切換。
- **快捷鍵操作**：使用鍵盤快捷鍵快速新增對話、清除內容、開啟設定，提供專業使用者高效率工作流。
- **對話匯入與匯出**：可一鍵將對話記錄匯出為 JSON 與 Markdown 格式。

### 📋 系統需求

- **Node.js**: 16.0.0 或更高版本
- **NPM**: 8.0.0 或更高版本
- **Ollama**: 若欲連線本地模型，請確保已啟動且啟用 CORS (例如執行 `OLLAMA_ORIGINS="*" ollama serve`）。

### 🚀 快速開始

#### 1. 安裝套件
```bash
npm install
```

#### 2. 啟動開發伺服器
```bash
npm run dev
```
在瀏覽器中開啟 `http://localhost:3000`

#### 3. 連接 LLM 引擎

**方案 A：本地 Ollama（推薦新手）**
```bash
# 另開一個終端，啟動 Ollama（不用設 CORS）
ollama serve

# 下載模型（如果還沒有）
ollama pull qwen2.5:7b
```
前端：設定 → 配置 API → 選「Ollama」→ URL `http://127.0.0.1:11434` → 測試連接 → 獲取模型 → 儲存

**方案 B：vLLM（高性能推理）**
```bash
# 安裝
pip install vllm

# 啟動（不用設 CORS）
vllm serve Qwen/Qwen2.5-7B-Instruct
```
前端：設定 → 配置 API → 選「vLLM」→ URL `http://127.0.0.1:8000/v1` → 獲取模型 → 儲存

**方案 C：SGLang（快速推理）**
```bash
# 安裝
pip install "sglang[all]"

# 啟動（不用設 CORS）
python -m sglang.launch_server --model-path Qwen/Qwen2.5-7B-Instruct --port 30000
```
前端：設定 → 配置 API → 選「SGLang」→ URL `http://127.0.0.1:30000/v1` → 獲取模型 → 儲存

**方案 D：LM Studio（GUI 圖形介面）**
1. 下載安裝：https://lmstudio.ai/
2. Local Server → 選擇模型 → Start Server（端口 1234）
3. 前端：設定 → 配置 API → 選「LM Studio」→ URL `http://127.0.0.1:1234/v1` → 獲取模型 → 儲存

**方案 E：雲端 API（OpenAI / DeepSeek / Groq）**
- 取得 API Key（如 https://platform.openai.com/api-keys）
- 前端：設定 → 配置 API → 選對應供應商 → 填 API Key → 獲取模型 → 儲存

#### 4. 環境變數設定（可選）
```bash
cp .env.example .env
```
可調整預設供應商、URL、模型名稱等。

**開發環境優勢**：
- ✅ **自動 Proxy 轉發**：本地 `npm run dev` 時，前端會自動透過 Vite proxy 轉發請求到各本地引擎（Ollama / vLLM / SGLang / LM Studio，任何埠口或主機皆可），**完全避開 CORS 跨來源問題**，無需額外設定 `OLLAMA_ORIGINS` 或 `--allowed-origins`；Custom Provider／遠端 HTTP(S) API URL 也一併透過 `/proxy/api` 動態代理轉發（僅開發模式有效）。
- ✅ **支援的預設端口**：
  - Ollama: `http://127.0.0.1:11434`
  - vLLM: `http://127.0.0.1:8000`
  - SGLang: `http://127.0.0.1:30000`
  - LM Studio: `http://127.0.0.1:1234`
  - llama-server: `http://127.0.0.1:8080`
- ✅ **自動偵測並轉換**：任何 HTTP(S) API URL（不限於上述預設地址）在開發環境都會自動包裝為 `/proxy/api?target=...`，無需手動修改。
- ⚠️ **部署環境提醒**：當部署到 GitHub Pages / Vercel / Netlify 等靜態平台後，proxy 機制不再生效，此時仍需依照下方「CORS 與 API 金鑰說明」章節設定各引擎的 CORS 支援。

### ⚙️ CORS 與 API 金鑰說明

由於本專案為純前端應用：
1. **本地執行 Ollama**：在本地調用 Ollama 時，必須確保設定環境變數 `OLLAMA_ORIGINS="*"` 啟動，否則瀏覽器會因跨來源請求 (CORS) 阻擋連線。
2. **雲端 API／Custom Provider／各種本地引擎埠口**：開發模式 (`npm run dev`) 下，所有 HTTP(S) API URL 都會自動透過 Vite dev proxy（`/proxy/api`）轉發，因此不需額外安裝 CORS 繞過插件，也不受本地引擎預設埠口限制；但部署到靜態網站後 proxy 不再生效，仍須確認 API 端允許瀏覽器 CORS，或改用反向代理。所有密鑰與 Token 將安全儲存於您的本機網頁快取 (`localStorage`)，不會上傳到其他第三方伺服器。
3. **本地推理引擎（vLLM／SGLang／LM Studio）**：
   - **vLLM 預設「完全不允許」瀏覽器跨來源存取**（`allowed_origins` 預設為空清單）。因此從 GitHub Pages／Vercel 等已部署頁面連線本機 vLLM 時，獲取模型與發送對話都會被 CORS 阻擋——**這與 URL 填 `localhost` 或 `127.0.0.1` 無關**，因為阻擋與否取決於「頁面來源」（origin），而不是位址。啟動 vLLM 時需明確放行：
     ```bash
     # 允許所有來源（最寬鬆）
     vllm serve <模型> --allowed-origins '["*"]'

     # 或只放行你的部署網址（較安全）
     vllm serve <模型> --allowed-origins '["https://你的帳號.github.io"]'
     ```
     Windows PowerShell 請以單引號包住 JSON 陣列；cmd 則寫成 `--allowed-origins "[\"*\"]"`。
   - **SGLang 與 LM Studio 目前沒有內建 CORS 開關**，請用反向代理（Caddy／nginx）附加 CORS 回應標頭轉發，或改在本機執行本介面（`npm run dev`）以避開跨來源限制。
   - 本介面在連線失敗時，會依供應商顯示上述對應的修復指引（含混合內容、私有網路存取等環境偵測）。

*提示：專案配置了先進的智慧端點解析器 (`resolveEndpoints`)，會自動清理與辨識 API URL 後置的路徑（如 `/chat/completions`、`/v1/chat/completions` 或 `/v1beta/openai`），並自動拼接對應的 models 與 chat 接口。這能完美相容於各種自定義 Proxy 代理網址、Google Gemini OpenAI 相容 Gateway、以及 Vercel/Cloudflare AI Gateway。*

*GitHub Models OAuth 登入：本專案為 GitHub Models 設計了基於安全的 PKCE 授權碼流登入機制。您可以註冊自己的 GitHub OAuth App（回調與主頁網址皆設定為當前網頁 origin）並輸入 Client ID 來一鍵完成授權；或者，您也可以手動建立具有 `read:packages` 權限的 GitHub 個人存取權杖 (PAT) 並貼在 API Key 欄位使用。*

> [!WARNING]
> **與 Page Assist 等 Ollama 瀏覽器插件的相衝突問題：**
> 若您安裝並啟用了 [Page Assist](https://chromewebstore.google.com/detail/page-assist-a-web-ui-for/jfgfiigpkhlkbnfnbobbkinehhfdhndo) 等 Ollama 網頁輔助插件，它們會在 Chrome 一般模式下自動攔截所有發往 Ollama 的請求。此攔截機制會將請求的 `Origin` 標頭竄改為目標主機，雖然騙過了伺服器端，但會導致瀏覽器本身以 CORS 安全錯誤阻擋回應（顯示 `net::ERR_CONNECTION_REFUSED` 或 CORS Header 缺失）。
> **解決方法：請暫時停用 Page Assist 插件、將您的自訂 Ollama 網域加入排除名單，或者改用無痕模式/無安裝該插件的瀏覽器（如 Firefox）進行測試。** *(在 API 連線測試失敗時，系統也會在錯誤訊息中提供此項診斷提示，方便您快速定位問題。)*

> [!WARNING]
> **Ollama 雲端模型 (`:cloud` 後綴) 的使用限制：**
> 如果您在使用地端 Ollama 服務時，試圖選取帶有 `:cloud` 後綴的雲端模型（需事先透過 `ollama signin` 登入），**在純前端版本 (llmchat-ui) 中將無法使用並會引發連線錯誤**。原因是 Ollama 伺服器在代理這些模型時，會發生跨網域重定向，進而觸發瀏覽器嚴格的 CORS 安全阻擋。若您必須使用 Ollama 的 `:cloud` 雲端模型，請改用「有後台版本」的 `llmchat`，因為 Node.js 後端不受瀏覽器 CORS 政策的限制。

### ☁️ 部署說明

#### Vercel 部署
1. 註冊並登入 [vercel.com](https://vercel.com)。
2. 匯入您的 GitHub 專案。
3. 點選 Deploy 即完成！Vercel 將自動讀取專案中的 `vercel.json` 配置檔，套用預設的靜態網站與編譯設定進行發佈。

#### Netlify 部署
1. 註冊並登入 [netlify.com](https://netlify.com)。
2. 匯入您的 GitHub 專案。
3. 點選 Deploy，Netlify 將自動讀取專案中的 `netlify.toml` 設定檔，套用預設的靜態網站與 SPA 路由重定向配置進行發佈。

#### GitHub Pages 部署
1. 將代碼推送至 `main` 分支。
2. 專案中已配置 `.github/workflows/deploy.yml` 工作流，GitHub Actions 會自動執行編譯並發佈至 `gh-pages` 分支。
3. 前往 GitHub 專案設定 -> Pages，將來源分支設定為 `gh-pages` 即可完成部署與開啟線上 demo。

