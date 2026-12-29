import 'server-only'
import {configuredProviders, pipeline} from './pipeline.js'
import {classroom} from '../memory/sessions.js'

function limit(name: string, fallback: number) {
  const value = Number(process.env[name] ?? fallback)
  if (!Number.isFinite(value) || value < 0) throw Error('Invalid inference budget')
  return value
}

function runtime() {
  const env = process.env
  const approved = new Set((env.CATCHON_HOSTED_PROVIDERS || '').split(',').map(name => name.trim()))
  const providers = configuredProviders({
    CATCHON_PROVIDER_ORDER: env.CATCHON_PROVIDER_ORDER,
    CATCHON_HOSTED_TIMEOUT_MS: env.CATCHON_HOSTED_TIMEOUT_MS,
    OLLAMA_TIMEOUT_MS: env.OLLAMA_TIMEOUT_MS,
    WHISPER_TIMEOUT_MS: env.WHISPER_TIMEOUT_MS,
    HF_TEXT_MODEL: env.HF_TEXT_MODEL,
    HF_VISION_MODEL: env.HF_VISION_MODEL,
    HF_AUDIO_MODEL: env.HF_AUDIO_MODEL,
    GROQ_TEXT_MODEL: env.GROQ_TEXT_MODEL,
    GROQ_VISION_MODEL: env.GROQ_VISION_MODEL,
    GROQ_AUDIO_MODEL: env.GROQ_AUDIO_MODEL,
    GEMINI_TEXT_MODEL: env.GEMINI_TEXT_MODEL,
    GEMINI_VISION_MODEL: env.GEMINI_VISION_MODEL,
    GEMINI_AUDIO_MODEL: env.GEMINI_AUDIO_MODEL,
    HF_TOKEN: approved.has('huggingface') ? env.HF_TOKEN : undefined,
    GROQ_API_KEY: approved.has('groq') ? env.GROQ_API_KEY : undefined,
    GEMINI_API_KEY: approved.has('gemini') ? env.GEMINI_API_KEY : undefined,
    COMPATIBLE_API_URL: approved.has('compatible') ? env.COMPATIBLE_API_URL : undefined,
    COMPATIBLE_API_KEY: env.COMPATIBLE_API_KEY,
    COMPATIBLE_TEXT_MODEL: env.COMPATIBLE_TEXT_MODEL,
    COMPATIBLE_VISION_MODEL: env.COMPATIBLE_VISION_MODEL,
    COMPATIBLE_AUDIO_MODEL: env.COMPATIBLE_AUDIO_MODEL,
    COMPATIBLE_INPUT_RATE: env.COMPATIBLE_INPUT_RATE,
    COMPATIBLE_OUTPUT_RATE: env.COMPATIBLE_OUTPUT_RATE,
    COMPATIBLE_AUDIO_RATE: env.COMPATIBLE_AUDIO_RATE,
    OLLAMA_URL: env.OLLAMA_URL,
    OLLAMA_TEXT_MODEL: env.OLLAMA_TEXT_MODEL,
    OLLAMA_VISION_MODEL: env.OLLAMA_VISION_MODEL,
    WHISPER_URL: env.WHISPER_URL
  })
  const engine = pipeline(providers, {
    cooldown: limit('CATCHON_COOLDOWN_MS', 30000),
    requests: limit('CATCHON_MAX_REQUESTS', 50),
    tokens: limit('CATCHON_MAX_TOKENS', 150000),
    usd: limit('CATCHON_MAX_USD', 0.5),
    output: limit('CATCHON_OUTPUT_TOKENS', 2200)
  })
  return {engine, sessions: classroom(engine), ready: engine.providerStatus().some(p => p.configured && p.text.model)}
}

const state = globalThis as typeof globalThis & {catchOn?: ReturnType<typeof runtime>}
export function service() {
  return state.catchOn ??= runtime()
}
