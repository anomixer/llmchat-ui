> 🇹🇼 繁體中文: [readme.md](readme.md)

# LLMChat-UI

---

## English README

A modern, glassmorphic LLM client interface running entirely in your browser. It communicates directly with Ollama, OpenAI, DeepSeek, Groq, and custom OpenAI-compatible API endpoints without requiring any backend servers. Ideal for static hosting platforms like Vercel, Netlify, or GitHub Pages.

![Screenshot](./public/screenshot-2.png)

> [!NOTE]
> - This project is the pure client-side (serverless) version of the parent project [LLMChat](https://github.com/anomixer/llmchat). Developer API schemas, CORS troubleshooting knowledge, and release notes have been consolidated into [AGENTS.md](AGENTS.md).
> - **Note**: The pure client-side version does not support custom web search/crawler functionality for now.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fanomixer%2Fllmchat-ui)
[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/anomixer/llmchat-ui)

### 🌟 Key Features

- **Pure Client-Side Architecture**: Operates 100% inside your browser. All data (conversations, history, settings) is stored securely in your browser's local storage (`localStorage`).
- **Direct API Connectivity**: Direct connection to local Ollama (`http://localhost:11434`) or cloud providers (OpenAI, DeepSeek, Groq, or any OpenAI-compatible API URL).
- **DeepSeek R1 & Reasoning Support**: Beautiful display of reasoning steps for thinking models (e.g. DeepSeek R1), with collapsible reasoning/thinking blocks.
- **Glassmorphic UI**: High-end glassmorphism design with responsive dark/light/system theme modes, featuring a spacious 2x2 grid layout for AI provider configurations.
- **Rich Generation Controls**: Fine-tune your AI responses with Temperature, Top P, Top K, Max Context Size, and Max Completion Tokens. Max Completion Tokens defaults to half of Max Context Size; fetching or switching an Ollama model auto-fills Max Context Size from the engine's actually loaded context length (`/api/ps`), while Custom Providers / OpenAI-compatible endpoints read context metadata from the model list (falling back to probing common engine endpoints) when available.
- **Context Usage Indicator & Chat Compaction**: A live indicator next to the model selector shows the current conversation's token usage (`xxxK (nnn%)`), and the `/compact` command (or clicking the indicator) auto-summarizes history to free up context space and avoid hitting token limits on long conversations.
- **Rich Interaction**: Supports voice speech-to-text input, text-to-speech audio outputs, file attachments (context sharing), code blocks copy-pasting, and markdown rendering.
- **Multilingual UI**: 5 languages supported (zh-TW, zh-CN, English, Japanese, Korean), switchable instantly in the settings panel.
- **Keyboard Shortcuts**: Maximize efficiency with built-in hotkeys.
- **Data Portability**: Import and export your conversations to JSON or Markdown formats.

### 📋 Prerequisites

- **Node.js**: 16.0.0 or higher
- **NPM**: 8.0.0 or higher
- **Ollama**: If using a local LLM environment (ensure CORS is enabled: `OLLAMA_ORIGINS="*" ollama serve`).

### 🚀 Getting Started

#### 1. Install Dependencies
```bash
npm install
```

#### 2. Run Development Server
```bash
npm run dev
```
Open `http://localhost:3000` in your browser

#### 3. Connect to LLM Engine

**Option A: Local Ollama (Recommended for Beginners)**
```bash
# In another terminal, start Ollama (no CORS setup needed)
ollama serve

# Download a model (if you haven't)
ollama pull qwen2.5:7b
```
Frontend: Settings → Configure API → Select "Ollama" → URL `http://127.0.0.1:11434` → Test Connection → Fetch Models → Save

**Option B: vLLM (High Performance)**
```bash
# Install
pip install vllm

# Start (no CORS setup needed)
vllm serve Qwen/Qwen2.5-7B-Instruct
```
Frontend: Settings → Configure API → Select "vLLM" → URL `http://127.0.0.1:8000/v1` → Fetch Models → Save

**Option C: SGLang (Fast Inference)**
```bash
# Install
pip install "sglang[all]"

# Start (no CORS setup needed)
python -m sglang.launch_server --model-path Qwen/Qwen2.5-7B-Instruct --port 30000
```
Frontend: Settings → Configure API → Select "SGLang" → URL `http://127.0.0.1:30000/v1` → Fetch Models → Save

**Option D: LM Studio (GUI Interface)**
1. Download & Install: https://lmstudio.ai/
2. Local Server → Select Model → Start Server (port 1234)
3. Frontend: Settings → Configure API → Select "LM Studio" → URL `http://127.0.0.1:1234/v1` → Fetch Models → Save

**Option E: Cloud APIs (OpenAI / DeepSeek / Groq)**
- Get API Key (e.g., https://platform.openai.com/api-keys)
- Frontend: Settings → Configure API → Select Provider → Enter API Key → Fetch Models → Save

#### 4. Environment Variables (Optional)
```bash
cp .env.example .env
```
Customize default provider, URL, model name, etc.

**Development Environment Benefits**:
- ✅ **Automatic Proxy Forwarding**: When running `npm run dev` locally, the frontend automatically forwards requests to local engines (Ollama / vLLM / SGLang / LM Studio — any port or host) via Vite proxy, **completely avoiding CORS cross-origin issues** without needing to set `OLLAMA_ORIGINS` or `--allowed-origins`; Custom Provider / remote HTTP(S) API URLs are forwarded through the same dynamic `/proxy/api` dev proxy (development mode only).
- ✅ **Supported Default Ports**:
  - Ollama: `http://127.0.0.1:11434`
  - vLLM: `http://127.0.0.1:8000`
  - SGLang: `http://127.0.0.1:30000`
  - LM Studio: `http://127.0.0.1:1234`
  - llama-server: `http://127.0.0.1:8080`
- ✅ **Auto-Detection & Conversion**: Any HTTP(S) API URL (not limited to the default addresses above) is automatically wrapped as `/proxy/api?target=...` in development without manual configuration.
- ⚠️ **Deployment Reminder**: When deployed to static platforms like GitHub Pages / Vercel / Netlify, the proxy mechanism is no longer active. You must follow the "API Configuration & CORS" section below to configure CORS support for each engine.

### ⚙️ API configuration & CORS

Because LLMChat-UI runs entirely in the browser, direct cloud API connections (e.g., to OpenAI, DeepSeek, Google Gemini, or GitHub Models) might be blocked by CORS unless:
1. You use a local Ollama instance with CORS allowed (`OLLAMA_ORIGINS="*" ollama serve`).
2. You use a browser extension to bypass CORS policies (e.g., "Allow CORS: Access-Control-Allow-Origin").
3. You run a local CORS reverse-proxy for cloud APIs.
4. You configure your own proxy server endpoint in settings.
- **Development mode exception**: When running `npm run dev`, any HTTP(S) API URL is automatically forwarded through the Vite dev proxy (`/proxy/api`), so local engines on non-default ports, Custom Providers, and remote APIs avoid browser CORS in development. This proxy is inactive in production builds, where the API server must allow CORS (or sit behind a reverse proxy).
5. **Local inference engines (vLLM / SGLang / LM Studio)**:
   - **vLLM disallows cross-origin browser access by default** (`allowed_origins` defaults to an empty list). Connecting to a local vLLM from a deployed page (GitHub Pages / Vercel) will therefore be blocked by CORS — for both model listing and chat — **regardless of whether the URL is `localhost` or `127.0.0.1`**, because what matters is the *page's origin*, not the address. Start vLLM with an explicit allowlist:
     ```bash
     # Allow all origins (most permissive)
     vllm serve <model> --allowed-origins '["*"]'

     # Or allow only your deployed site (safer)
     vllm serve <model> --allowed-origins '["https://yourname.github.io"]'
     ```
     In Windows PowerShell, wrap the JSON array in single quotes; in cmd, write `--allowed-origins "[\"*\"]"`.
   - **SGLang and LM Studio have no built-in CORS switch** — put them behind a reverse proxy (Caddy / nginx) that adds CORS response headers, or run this UI locally (`npm run dev`) to avoid cross-origin requests entirely.
   - When a connection fails, this UI shows provider-specific fix instructions (including mixed-content and private-network-access detection).

*Tip: The client features an advanced endpoint resolver (`resolveEndpoints`). It automatically cleans up any base URL suffixes (such as `/chat/completions`, `/v1/chat/completions`, or `/v1beta/openai`) to correctly deduce the chat completion and model listing endpoints. This enables full compatibility with custom proxy servers, Google Gemini's OpenAI-compatible gateways, and Vercel/Cloudflare AI Gateways.*

*GitHub Models OAuth: If you use the GitHub Models provider, you can log in interactively via GitHub OAuth (PKCE) by entering your custom OAuth App Client ID, or manually paste a Personal Access Token (PAT) with `read:packages` permission.*

> [!WARNING]
> **Conflict with "Page Assist" and other Ollama Web UI extensions:**
> If you have extensions like [Page Assist](https://chromewebstore.google.com/detail/page-assist-a-web-ui-for/jfgfiigpkhlkbnfnbobbkinehhfdhndo) installed and enabled, they may intercept all API requests targeting Ollama. In Chrome's standard mode, this interception rewrites the `Origin` header to match the target host, tricking the server but causing Chrome to block the response with CORS errors (`net::ERR_CONNECTION_REFUSED` or missing headers). 
> **To resolve this, please temporarily disable Page Assist or configure it to ignore your custom Ollama domains, or run the browser in Incognito mode / Firefox.** *(A diagnostic warning is also displayed directly in the connection error message to assist you.)*

> [!WARNING]
> **Limitations with Ollama Cloud Models (`:cloud` suffix):**
> If you are using local Ollama but trying to run a cloud-hosted model (e.g. `llama3.2:cloud`) after authenticating with `ollama signin`, it **will fail in this pure frontend version (llmchat-ui)**. This is because Ollama redirects these requests to its external cloud servers, which triggers the browser's strict Cross-Origin Resource Sharing (CORS) enforcement and blocks the connection. To use Ollama's `:cloud` models, please use the backend-powered version (`llmchat`), as Node.js servers are not subject to browser CORS policies.

### ☁️ Cloud Deployments

#### Vercel
1. Sign up on [vercel.com](https://vercel.com).
2. Connect your GitHub repository.
3. Deploy! The project's `vercel.json` will be automatically loaded to configure build and output directories.

#### Netlify
1. Sign up on [netlify.com](https://netlify.com).
2. Connect your GitHub repository.
3. Deploy! The project's `netlify.toml` will be automatically loaded to configure build settings and SPA redirects.

#### GitHub Pages
1. Push your code to the `main` branch.
2. The GitHub Action in `.github/workflows/deploy.yml` will automatically build the site and deploy it to the `gh-pages` branch.
3. Go to Repository Settings -> Pages, and set the build source to the `gh-pages` branch.

---

