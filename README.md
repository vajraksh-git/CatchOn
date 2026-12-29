# CatchOn

![CatchOn logo](public/catchon.svg)

**Miss a moment, not the whole lesson.**

A missed definition or erased board can make the rest of a derivation hard to follow. CatchOn gives students a running explanation of the current step and brings back the specific earlier material they need.

## What CatchOn does

- Samples authorized teacher audio and board images, filters quiet or duplicate samples, and accepts imported lesson material.
- Maintains a chronological lesson history and a graph of concepts, equations and prerequisites across board changes.
- Shows the current topic, explanation, earlier definitions and lesson progression on a synchronized projector.
- Offers a labelled, credential-free replay of a three-page calculus lesson.

## Architecture and stack

Next.js App Router, React and TypeScript power the studio and projector. Browser hooks use MediaRecorder, Canvas and Web Audio for capture. BroadcastChannel synchronizes the two views in one browser profile. Marked and KaTeX render explanations and mathematics.

The browser sends new material to same-origin Node.js route handlers. The server validates each packet, transcribes audio when present, reads the new content independently, and retrieves relevant lecture facts for a second reasoning pass. It checks citations and equations before merging the update into the active lesson. Provider credentials and prompts stay on the server.

| Path | Responsibility |
|---|---|
| `app/` | Pages, styling and API routes |
| `components/` and `hooks/` | Studio, projector, replay, media capture and scheduling |
| `server/inference/` | Provider adapters, fallback, budgets and health |
| `server/memory/` | Session state, prerequisite graph and retrieval |
| `server/validation/` | Packet, response and mathematical checks |

## Launch locally

Use Node.js 22.9 or later. From the project directory in PowerShell run

```powershell
git clone https://github.com/vajraksh-git/CatchOn.git
cd CatchOn
npm ci
npm run dev
```

Open [Teacher Studio](http://127.0.0.1:4173). Select **Open projector** in the same browser profile. With no model configured, select **Sample lecture replay** and advance through three pages of integration by parts. The third page recalls the definition from page one. Both displays label the prepared responses. The replay needs no model, credentials or media permissions.

For a local production run, stop the development server and run

```powershell
npm run build
npm start
```

The npm scripts bind to 127.0.0.1 on port 4173. Use the numeric loopback address for camera and microphone permissions.

## Configure inference

Next.js loads the ignored `.env` at startup. Copy the example only if you have no existing file. Add the settings you need and restart.

```powershell
if (-not (Test-Path -LiteralPath '.env')) { Copy-Item .env.example .env }
notepad .env
```

### Local models

Install Ollama and start it if it is not already running. Download the vision model once.

```powershell
ollama pull qwen3-vl:4b
ollama list
```

For teacher audio, install whisper.cpp and download a Whisper model. From its build directory, run the server with the path to the downloaded model. This example uses English.

```powershell
.\whisper-server.exe -m "C:\models\ggml-base.en.bin" --host 127.0.0.1 --port 8080
```

Add these settings to `.env`. Set both model names even when one model handles both tasks. A different text model can handle reasoning. Omit the Whisper setting for board or notes only.

```dotenv
OLLAMA_URL=http://127.0.0.1:11434
OLLAMA_TEXT_MODEL=qwen3-vl:4b
OLLAMA_VISION_MODEL=qwen3-vl:4b
WHISPER_URL=http://127.0.0.1:8080
```

Local inference has no per-call service fee. It requires sufficient memory and compute for the chosen models. CatchOn checks Ollama's installed model list before requesting a completion. Whisper accepts 16 kHz mono WAV segments. [Ollama model](https://ollama.com/library/qwen3-vl:4b) · [Qwen license](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct) · [Ollama structured output](https://docs.ollama.com/capabilities/structured-outputs) · [Whisper license](https://github.com/openai/whisper) · [whisper.cpp server](https://github.com/ggml-org/whisper.cpp/tree/master/examples/server)

### Hosted options

Hosted calls require a credential and explicit approval in `CATCHON_HOSTED_PROVIDERS`. For example, `CATCHON_HOSTED_PROVIDERS=groq` allows Groq alone. Use a comma-separated list for fallback. Only list providers whose terms allow your audience, institution and classroom material. An existing key alone never enables a hosted provider.

| Allowlist name | Credential | Text and vision | Transcription |
|---|---|---|---|
| huggingface | HF_TOKEN | Qwen/Qwen3.5-9B:cheapest | openai/whisper-large-v3 |
| groq | GROQ_API_KEY | qwen/qwen3.8-27b | whisper-large-v3-turbo |
| gemini | GEMINI_API_KEY | gemini-3.1-flash-lite | Same multimodal model |
| compatible | COMPATIBLE_API_KEY | Configured text and vision models | Configured audio model |

Groq offers a free plan with model-specific limits. Its cloud services require users to be at least 18. Check the account limits and model access before enabling it. [Groq agreement](https://console.groq.com/docs/legal/services-agreement) · [Rate limits](https://console.groq.com/docs/rate-limits) · [Vision model](https://console.groq.com/docs/model/qwen/qwen3.8-27b)

Gemini has a free tier for eligible models and regions. Its API requires users to be at least 18 and excludes applications directed at or likely to be accessed by minors. Leave it disabled for those classrooms. [Gemini terms](https://ai.google.dev/gemini-api/terms) · [Pricing and data use](https://ai.google.dev/gemini-api/docs/pricing)

Hugging Face routing depends on available credits and downstream providers. The earlier project probe returned HTTP 402. Check your routing and billing settings. Provider listings alone do not establish account availability. [Pricing](https://huggingface.co/docs/inference-providers/en/pricing) · [Routing](https://huggingface.co/docs/inference-providers/en/routing)

For a compatible provider, supply an HTTPS base such as `https://provider.example/v1`, its API key, supported model IDs and all three rates in `.env.example`. The adapter expects `chat/completions` with JSON mode, image URLs for vision and `audio/transcriptions` for audio. Rates are USD per million input tokens, million output tokens and audio minute. Use zero only for confirmed no-cost access.

## Follow a lecture

1. Enable the teacher microphone, preview the board camera, or use both. Crop to the board and confirm authorization.
2. Select **Start classroom session** once. CatchOn samples automatically, buffers short audio windows and skips silence, motion, blurry boards and unchanged frames. It processes one request at a time and retries transient failures. A short failed packet can be retried once while new audio buffers.
3. Use **Import lesson material** for notes, photos or recordings when capture is stopped. **End session** releases devices and retains the lesson. **New session** clears the lesson and cancels outstanding work.
4. Open **Lesson history** to inspect earlier pages. **Diagnostics** shows model status, latency, safe error details and the last submitted board crop.

The server reads each new observation independently, then retrieves relevant earlier facts for reconciliation. It retains definitions, notation, assumptions, equations, derivations, relationships and timestamps. Topic changes archive prior concepts. The browser sends the latest input and session ID. The server keeps the lecture in memory and returns updates. A same-tab reload restores the lesson from the server using an opaque ID in session storage. Capture requires a fresh authorization after reload.

## Privacy

Only the selected media, transcript and relevant earlier context can reach approved providers. Fallback can send material to more than one approved service. Clearing a session removes CatchOn's copy. External retention is governed by the providers' policies.

## Fallback and limits

Use `CATCHON_PROVIDER_ORDER` to prioritize enabled providers. The order cannot enable a disabled provider. For Hugging Face, Groq and Gemini, set the corresponding `HF_`, `GROQ_` or `GEMINI_` model variables in the example file. An empty text model uses the vision model for text. Choose models compatible with each adapter's request format.

`CATCHON_HOSTED_TIMEOUT_MS`, `OLLAMA_TIMEOUT_MS` and `WHISPER_TIMEOUT_MS` control individual calls in milliseconds. The server caps the entire analysis at 85 seconds. `CATCHON_COOLDOWN_MS` controls the default pause after failures. Rate limits, authentication errors and service outages have their own backoff rules.

By default, local providers run first, followed by the compatible adapter, Hugging Face, Groq and Gemini when approved. Each stage tries each eligible provider at most once. The server validates completions, tracks successes per modality, and skips providers during cooldowns after authentication, quota, availability, format or timeout failures. **Unverified** means the server has yet to complete a successful request for that capability.

| Setting | Default | Scope |
|---|---:|---|
| CATCHON_MAX_REQUESTS | 50 | All inference attempts, including failures |
| CATCHON_MAX_TOKENS | 150000 | Estimated or reported token use |
| CATCHON_MAX_USD | 0.50 | Estimated cost |
| CATCHON_OUTPUT_TOKENS | 2200 | Maximum completion length per reasoning call |

Limits apply across the Node process and reset on restart. Adjust them for longer local lectures. Failed requests reserve estimated usage. Provider-side billing may differ. A single process handles one inference request at a time and stores up to 32 sessions. Inactive sessions expire after eight hours. Restarting the server clears memory.

## Deploy on a Node.js host

Use a single persistent Node.js instance with a public HTTPS origin and a reverse proxy. Configure the following as server environment variables. Set the exact origin without a trailing slash. Generate a random access code in your hosting secret manager. Use a separate deployment code from provider credentials.

```dotenv
CATCHON_ORIGIN=https://catchon.example.org
CATCHON_ACCESS_CODE=<random-secret>
CATCHON_HOSTED_PROVIDERS=
```

Leave the allowlist empty for a replay-only deployment. For live analysis, add only approved credentials and model settings. Local models must run on the same machine as Next.js. Keep the ignored `.env` out of the deployment package. Set the origin before building so social image links resolve correctly.

```sh
npm ci
npm run build
node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 4173
```

Point the HTTPS proxy at `http://127.0.0.1:4173`. Preserve the public Host and Origin headers, allow up to 9 MB per request and use a timeout of at least 95 seconds. Restrict direct access to the Node port. On a managed platform with a private service port, the included Procfile runs `node node_modules/next/dist/bin/next start -H 0.0.0.0 -p "$PORT"` behind the platform's HTTPS ingress. [Next.js self-hosting](https://nextjs.org/docs/app/guides/self-hosting)

Open the public URL and enter the studio access code. The server checks origin and uses an HttpOnly, SameSite cookie with Secure on HTTPS. API limits include 10 login attempts and 30 analysis submissions per minute per process. The public replay needs no login. Verify that an anonymous request to `/api/status` returns 401 and that the projector and permissions work over HTTPS.

## Prototype limits

The production build and browser workflow have been tested with generated classroom material and simulated provider responses. Live model quality and availability depend on the configured services. Handwriting, poor audio and ambiguous symbols can lead to missed or incorrect explanations. Review important mathematical steps against the original board.

This prototype serves one classroom per operator and synchronizes screens within a single browser profile. It has no durable database or multi-instance session sharing. The sample lecture uses prepared responses and is visibly labelled on both displays.

## License

[MIT](LICENSE)
