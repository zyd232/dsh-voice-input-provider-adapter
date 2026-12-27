/**
 * dsh-voice-input-provider-adapter — host half.
 *
 * Injects user-defined speech recognition providers into the shared
 * `speechToText` registry that the official voice input bundle reads, so every
 * enabled custom provider shows up in the 识别服务 list next to the official
 * `deepseek-asr` and `sensevoice-local` rows.
 *
 * Decoupling & defense:
 *  - only the public `SpeechProvider` contract is used (`info`, optional
 *    `preparation`, `transcribe`); nothing inside the voice input bundle is
 *    read, patched, or reordered;
 *  - provider ids carry the `voice-input-providers:` namespace, so they never
 *    collide with official or other plugins' registrations. A collision that
 *    still happens is caught per provider: the existing registration wins and
 *    this plugin degrades instead of failing activation;
 *  - on unload, a saved selection pointing at one of our providers is reset to
 *    `auto`, so the official automatic choice keeps working afterwards;
 *  - the store file is revision-checked and atomically replaced; a missing or
 *    corrupt file falls back to an empty state instead of throwing;
 *  - every service (`speechToText`, `settings`, `webServer`) is a hard inject,
 *    so a profile without the voice input bundle leaves this plugin inactive;
 *  - transcription errors are plain `Error`s carrying a `code`, mapped onto the
 *    official failure vocabulary, so no cross-package class identity is needed.
 *
 * @module dsh-voice-input-provider-adapter
 */
import Schema from '@deepseek-ai/schemastery'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

/** Settings namespace == bundle row id == provider id namespace. */
export const name = 'voice-input-providers'

/** Services resolved before `apply` runs. */
export const inject = ['speechToText', 'settings', 'webServer']

export const Config = Schema.object({
  storagePath: Schema.string()
    .default('')
    .description('供应商配置的存储路径（JSON）。留空 = <profile 目录>/voice-input-providers/providers.json。')
    .volatile(),
  timeoutMs: Schema.number()
    .step(1000)
    .min(1000)
    .max(300000)
    .default(30000)
    .description('识别请求超时（毫秒）。')
    .volatile(),
})

/** Bundle row id, provider id namespace, and client locale namespace. */
const NS = 'voice-input-providers'
/** Web API root served to the browser half. */
const ROOT = '/plugins/voice-input-providers'
/** Request shapes a provider can use. */
const FORMATS = ['openai', 'deepseek', 'custom']
/** Largest response body read from a provider. */
const MAX_RESPONSE_BYTES = 256 * 1024
/** HTTP status → official failure code vocabulary. */
const STATUS_FAILURES = new Map([
  [400, 'invalid-audio'],
  [401, 'api-key-invalid'],
  [402, 'quota-exceeded'],
  [404, 'service-unavailable'],
  [408, 'timeout'],
  [413, 'invalid-audio'],
  [429, 'rate-limited'],
  [503, 'rate-limited'],
  [504, 'timeout'],
])
/** Default request paths for the multipart and JSON formats. */
const DEFAULT_PATHS = { deepseek: '/v1/tools/asr', custom: '/' }
const DEFAULT_BODY_TEMPLATE = JSON.stringify(
  { model: '{{model}}', audio: '{{audioBase64}}', language: '{{language}}' },
  null,
  2,
)

const SLUG = /^[a-z0-9][a-z0-9._-]*$/

/** A normalized failure carrying an official failure code in `code`. */
class ProviderError extends Error {
  constructor(code, message, options) {
    super(message, options)
    this.name = 'ProviderError'
    this.code = code
  }
}

/** Name a transport failure with its underlying cause, which fetch wraps. */
function describeError(error) {
  if (!(error instanceof Error)) return String(error)
  const cause = error.cause instanceof Error ? error.cause.message : undefined
  return cause === undefined ? error.message : `${error.message} (${cause})`
}

const trimmed = (value, limit) =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= limit ? value.trim() : undefined

/** Validate and normalize one provider row; `previous` fills an untouched API key. */
function normalizeProvider(raw, previous) {
  if (!raw || typeof raw !== 'object') throw new ProviderError('provider-invalid', '供应商配置无效')
  const id = trimmed(raw.id, 100)
  if (id === undefined || !SLUG.test(id)) throw new ProviderError('provider-id-invalid', '供应商 id 须为小写字母/数字开头的 slug')
  const name = trimmed(raw.name, 120)
  if (name === undefined) throw new ProviderError('provider-name-invalid', '供应商名称无效')
  const baseURL = trimmed(raw.baseURL, 2048)
  if (baseURL === undefined) throw new ProviderError('provider-base-url-invalid', '接口地址无效')
  let url
  try {
    url = new URL(baseURL)
  } catch {
    throw new ProviderError('provider-base-url-invalid', '接口地址须为 http(s) URL')
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new ProviderError('provider-base-url-invalid', '接口地址须为 http(s) URL')
  const apiKey = raw.apiKey === undefined ? previous?.apiKey ?? '' : typeof raw.apiKey === 'string' && raw.apiKey.length <= 8192 ? raw.apiKey : undefined
  if (apiKey === undefined || /[\r\n]/.test(apiKey)) throw new ProviderError('provider-api-key-invalid', 'API Key 无效')
  const model = trimmed(raw.model, 200)
  if (model === undefined) throw new ProviderError('provider-model-invalid', '模型无效')
  const format = FORMATS.includes(raw.format) ? raw.format : 'openai'
  const path =
    format === 'openai' ? '' : trimmed(raw.path, 500) ?? DEFAULT_PATHS[format] ?? '/'
  const headers = format === 'custom' ? normalizeHeaders(raw.headers) : []
  const bodyTemplate =
    format === 'custom'
      ? raw.bodyTemplate === undefined
        ? previous?.bodyTemplate ?? DEFAULT_BODY_TEMPLATE
        : typeof raw.bodyTemplate === 'string' && raw.bodyTemplate.length <= 8192
          ? raw.bodyTemplate
          : undefined
      : ''
  if (bodyTemplate === undefined) throw new ProviderError('provider-body-template-invalid', '请求体模板无效')
  const textPath = format === 'custom' ? trimmed(raw.textPath, 200) ?? 'text' : 'text'
  const languages = normalizeLanguages(raw.languages)
  const enabled = raw.enabled !== false
  return {
    id,
    name,
    baseURL: baseURL.replace(/\/+$/, ''),
    apiKey: apiKey.trim(),
    model,
    format,
    path,
    headers,
    bodyTemplate,
    textPath,
    languages,
    enabled,
  }
}

function normalizeHeaders(value) {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new ProviderError('provider-headers-invalid', '请求头无效')
  return value
    .filter((header) => header && typeof header.name === 'string' && header.name.trim() && typeof header.value === 'string')
    .map((header) => ({ name: header.name.trim(), value: header.value }))
}

function normalizeLanguages(value) {
  if (value === undefined) return ['auto']
  if (!Array.isArray(value)) throw new ProviderError('provider-languages-invalid', '语言列表无效')
  const set = new Set(value.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim()))
  set.add('auto')
  return [...set]
}

/** Validate and normalize the whole store input; `previous` fills untouched secrets. */
function normalizeState(input, previous = { providers: [] }) {
  if (!input || !Array.isArray(input.providers) || input.providers.length > 30) {
    throw new ProviderError('providers-invalid', '供应商列表无效（最多 30 个）')
  }
  const byId = new Map(previous.providers.map((provider) => [provider.id, provider]))
  const providers = input.providers.map((raw) => normalizeProvider(raw, byId.get(raw?.id)))
  if (new Set(providers.map((provider) => provider.id)).size !== providers.length) {
    throw new ProviderError('provider-duplicate-id', '供应商 id 重复')
  }
  return { providers }
}

/** Revision-checked, atomic file replacement; no caller receives a secret-bearing snapshot. */
class ProviderStore {
  state = { providers: [] }
  revision = 0
  listeners = new Set()
  queue = Promise.resolve()
  closed = false
  canWrite = () => true
  constructor(path, log) {
    this.path = path
    this.log = log
  }
  async load() {
    try {
      const file = JSON.parse(await readFile(this.path, 'utf8'))
      this.state = normalizeState(file)
      this.revision = Number.isSafeInteger(file.revision) ? file.revision : 1
    } catch (error) {
      if (error.code !== 'ENOENT') {
        this.log?.warn?.(`voice-input-providers: 存储文件不可读，回退为空配置：${describeError(error)}`)
      }
      this.state = { providers: [] }
      this.revision = 0
    }
    return this
  }
  active(id) {
    return structuredClone(this.state.providers.find((provider) => provider.id === id))
  }
  publicState() {
    return {
      providers: this.state.providers.map(({ apiKey, ...rest }) => ({
        ...structuredClone(rest),
        keyConfigured: !!apiKey,
      })),
      revision: this.revision,
    }
  }
  subscribe(listener) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  save(input, expectedRevision) {
    const job = this.queue.then(async () => {
      if (this.closed) throw new ProviderError('store-disposed', '存储已释放', { cause: undefined })
      if (!this.canWrite()) throw new ProviderError('settings-read-only', '当前连接只读', { cause: undefined })
      if (expectedRevision !== this.revision) throw new ProviderError('store-changed', '配置已被其他窗口修改', { cause: undefined })
      const state = normalizeState(input, this.state)
      const revision = this.revision + 1
      await mkdir(dirname(this.path), { recursive: true })
      const temp = `${this.path}.${randomUUID()}.tmp`
      try {
        await writeFile(temp, JSON.stringify({ ...state, revision }, null, 2), { mode: 0o600, flag: 'wx' })
        if (this.closed) throw new ProviderError('store-disposed', '存储已释放', { cause: undefined })
        await rename(temp, this.path)
      } finally {
        await unlink(temp).catch(() => {})
      }
      this.state = state
      this.revision = revision
      for (const listener of this.listeners) listener()
      return this.publicState()
    })
    this.queue = job.catch(() => {})
    return job
  }
}

/** Readiness published to the voice input UI; cloud providers have no resources to download. */
class Readiness {
  constructor(state) {
    this.state = state
    this.listeners = new Set()
  }
  snapshot() {
    return this.state
  }
  subscribe(listener) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  prepare() {}
  async cancel() {}
  set(state) {
    this.state = state
    for (const listener of this.listeners) listener()
  }
}

/** Encode multipart fields plus the canonical WAV `file` part. */
function multipartBody(fields, audio) {
  const boundary = `dsh-asr-${randomUUID()}`
  const head = fields.map(([name, value]) => `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`)
  const tail = `\r\n--${boundary}--\r\n`
  return {
    body: Buffer.concat([
      ...head.map((part) => Buffer.from(part, 'utf8')),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="recording.wav"\r\nContent-Type: audio/wav\r\n\r\n`, 'utf8'),
      audio,
      Buffer.from(tail, 'utf8'),
    ]),
    contentType: `multipart/form-data; boundary=${boundary}`,
  }
}

function renderTemplate(template, values) {
  return template.replace(/\{\{(audioBase64|model|language|apiKey)\}\}/g, (_, key) => String(values[key] ?? ''))
}

function customHeaders(provider) {
  const headers = { 'content-type': 'application/json' }
  if (provider.apiKey) headers.authorization = `Bearer ${provider.apiKey}`
  for (const header of provider.headers) headers[header.name] = renderTemplate(header.value, { apiKey: provider.apiKey })
  return headers
}

/** Build the HTTP request one provider expects for this recording. */
function buildRequest(provider, input) {
  const base = provider.baseURL.replace(/\/+$/, '')
  const language = input.language === 'auto' ? undefined : input.language
  if (provider.format === 'openai') {
    const fields = [['model', provider.model], ...(language ? [['language', language]] : [])]
    const { body, contentType } = multipartBody(fields, input.audio)
    return {
      url: `${base}/audio/transcriptions`,
      method: 'POST',
      headers: { ...(provider.apiKey ? { authorization: `Bearer ${provider.apiKey}` } : {}), 'content-type': contentType },
      body,
    }
  }
  if (provider.format === 'deepseek') {
    const { body, contentType } = multipartBody([], input.audio)
    return {
      url: base + (provider.path || DEFAULT_PATHS.deepseek),
      method: 'POST',
      headers: { ...(provider.apiKey ? { authorization: `Bearer ${provider.apiKey}` } : {}), 'content-type': contentType },
      body,
    }
  }
  const body = renderTemplate(provider.bodyTemplate || DEFAULT_BODY_TEMPLATE, {
    audioBase64: Buffer.from(input.audio.buffer, input.audio.byteOffset, input.audio.byteLength).toString('base64'),
    model: provider.model,
    language: language ?? 'auto',
    apiKey: provider.apiKey,
  })
  return { url: base + (provider.path || DEFAULT_PATHS.custom), method: 'POST', headers: customHeaders(provider), body }
}

/** Read the body up to `limit` bytes; throwing out of the loop cancels the body. */
async function readBounded(response, limit) {
  const chunks = []
  let total = 0
  for await (const chunk of response.body ?? []) {
    total += chunk.byteLength
    if (total > limit) throw new ProviderError('response-too-large', `响应超过 ${limit} 字节`)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function getPath(value, path) {
  if (!path) return value
  let current = value
  for (const part of path.split('.')) {
    if (current === null || current === undefined) return undefined
    current = current[part]
  }
  return current
}

/** Send one request and classify the outcome; the caller's abort propagates. */
async function attempt(request, signal, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs)
  const combined = signal === undefined ? timeout : AbortSignal.any([signal, timeout])
  let response
  try {
    response = await fetch(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      redirect: 'error',
      signal: combined,
    })
  } catch (error) {
    if (timeout.aborted && !signal?.aborted) return { kind: 'timeout' }
    if (signal?.aborted) return { kind: 'aborted' }
    return { kind: 'network', error }
  }
  let text
  try {
    text = await readBounded(response, MAX_RESPONSE_BYTES)
  } catch (error) {
    return { kind: 'network', error }
  }
  let json
  try {
    json = JSON.parse(text)
  } catch {
    json = undefined
  }
  if (response.status === 200) {
    const value = getPath(json, request.textPath ?? 'text')
    // An empty transcript is a legitimate result (silence, a test tone): the
    // voice input UI reports it with its own `empty` notice, so accept any
    // string and only reject shapes that carry no text at all.
    if (typeof value === 'string') return { kind: 'text', text: value }
    if (typeof value === 'number') return { kind: 'text', text: String(value) }
    return { kind: 'invalid', detail: text.slice(0, 200) }
  }
  const message = json && typeof json === 'object' ? json.error?.message ?? json.message ?? json.error : undefined
  return { kind: 'http', status: response.status, detail: typeof message === 'string' ? message.slice(0, 200) : undefined }
}

/** Transcribe one recording through one provider; every failure carries an official code. */
async function transcribeProvider(provider, input, signal, timeoutMs) {
  const started = performance.now()
  const audioSeconds = Math.max(0, (input.audio.byteLength - 44) / 32000)
  const request = { ...buildRequest(provider, input), textPath: provider.textPath }
  const outcome = await attempt(request, signal, timeoutMs)
  const inferenceSeconds = (performance.now() - started) / 1000
  switch (outcome.kind) {
    case 'text':
      return { text: outcome.text, audioSeconds, inferenceSeconds }
    case 'timeout':
      throw new ProviderError('timeout', `识别超时（${timeoutMs} ms 无响应）`)
    case 'aborted':
      throw new ProviderError('service-unavailable', '识别已取消')
    case 'network':
      throw new ProviderError('service-unavailable', `识别请求失败：${describeError(outcome.error)}`)
    case 'invalid':
      throw new ProviderError('service-error', `识别结果无效：${outcome.detail || '空响应'}`)
    default: {
      const code = STATUS_FAILURES.get(outcome.status) ?? 'service-error'
      throw new ProviderError(code, `识别服务返回 HTTP ${outcome.status}${outcome.detail ? `：${outcome.detail}` : ''}`)
    }
  }
}

/** A canonical 16 kHz mono PCM16 WAV tone used by the connectivity test. */
function testWav(seconds = 1, frequency = 440) {
  const sampleRate = 16000
  const samples = Math.round(sampleRate * seconds)
  const data = Buffer.alloc(samples * 2)
  for (let i = 0; i < samples; i++) {
    data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * frequency * i) / sampleRate) * 12000), i * 2)
  }
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

function reply(res, status, body) {
  res.statusCode = status
  res.setHeader('cache-control', 'no-store')
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

export async function readBody(req) {
  let size = 0
  const chunks = []
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > 2 * 1024 * 1024) {
      req.resume()
      throw new ProviderError('request-body-too-large', '请求体过大')
    }
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new ProviderError('request-body-invalid', '请求体不是合法 JSON')
  }
}

/** Same-origin gate; origin-less desktop writes carry a dedicated header. */
export function sameOrigin(req, mutation = false) {
  if (['cross-site', 'same-site'].includes(String(req.headers['sec-fetch-site']))) return false
  if (req.headers.origin === undefined) {
    return !mutation || (req.headers['sec-fetch-site'] === undefined && req.headers['x-dsh-voice-providers'] === '1')
  }
  try {
    const origin = new URL(req.headers.origin)
    return ['http:', 'https:'].includes(origin.protocol) && origin.host === req.headers.host
  } catch {
    return false
  }
}

/** Namespaced provider id; never collides with official or other plugins' rows. */
function providerId(provider) {
  return `${NS}:${provider.id}`
}

/** Fingerprint of everything a registration captures; unchanged rows are kept. */
function fingerprint(provider) {
  return JSON.stringify([provider.name, provider.baseURL, provider.apiKey, provider.model, provider.format, provider.path, provider.headers, provider.bodyTemplate, provider.textPath, provider.languages, provider.enabled])
}

function makeProvider(provider, timeoutMs) {
  // Optimistic readiness: an enabled provider is recordable right away, and a
  // failed transcription flips it to `failed` with the diagnostic so the voice
  // input UI explains the refusal. Keyless local servers stay usable.
  const readiness = new Readiness({ phase: 'ready' })
  return {
    info: {
      id: providerId(provider),
      name: provider.name,
      location: 'cloud',
      languages: provider.languages,
    },
    preparation: readiness,
    transcribe: async (input, signal) => {
      try {
        const result = await transcribeProvider(provider, input, signal, timeoutMs)
        readiness.set({ phase: 'ready' })
        return result
      } catch (error) {
        readiness.set({ phase: 'failed', message: error instanceof Error ? error.message : String(error) })
        throw error
      }
    },
  }
}

/**
 * Install the providers.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {Record<string, unknown>} config - mounted config.
 */
export async function apply(ctx, config) {
  const raw = config !== null && typeof config === 'object' ? config : {}
  const timeoutMs = typeof raw.timeoutMs === 'number' && raw.timeoutMs >= 1000 && raw.timeoutMs <= 300000 ? raw.timeoutMs : 30000
  const storagePath =
    typeof raw.storagePath === 'string' && raw.storagePath.trim()
      ? raw.storagePath.trim()
      : resolve(dirname(ctx.settings.documentPath), NS, 'providers.json')
  const store = new ProviderStore(storagePath, ctx.logger)
  store.canWrite = () => ctx.settings.writable !== false
  await store.load()

  /** Namespaced provider id → disposer, and the fingerprint each was registered with. */
  const registrations = new Map()
  const fingerprints = new Map()
  let syncQueue = Promise.resolve()

  /** Dispose changed/removed registrations and register the rest; collisions never throw out. */
  const sync = () => {
    syncQueue = syncQueue
      .then(async () => {
        const keep = new Set()
        for (const provider of store.state.providers) {
          const id = providerId(provider)
          const mark = fingerprint(provider)
          const existing = registrations.get(id)
          if (existing !== undefined && fingerprints.get(id) === mark) {
            keep.add(id)
            continue
          }
          if (existing !== undefined) {
            try {
              await existing()
            } catch {
              // the old registration is gone either way
            }
          }
          if (!provider.enabled) {
            registrations.delete(id)
            fingerprints.delete(id)
            continue
          }
          try {
            registrations.set(id, ctx.speechToText.register(makeProvider(provider, timeoutMs)))
            fingerprints.set(id, mark)
            keep.add(id)
          } catch (error) {
            ctx.logger?.warn?.(`voice-input-providers: 注册 ${id} 失败（与现有供应商冲突？官方实现优先）：${describeError(error)}`)
            registrations.delete(id)
            fingerprints.delete(id)
          }
        }
        for (const [id, dispose] of registrations) {
          if (keep.has(id)) continue
          try {
            await dispose()
          } catch {
            // already removed
          }
          registrations.delete(id)
          fingerprints.delete(id)
        }
      })
      .catch((error) => ctx.logger?.warn?.(`voice-input-providers: 同步失败：${describeError(error)}`))
    return syncQueue
  }

  const unsubscribe = store.subscribe(() => {
    sync()
  })

  ctx.effect(
    () => {
      sync()
      return async () => {
        unsubscribe()
        const pending = [...registrations.values()].map((dispose) => {
          try {
            return dispose()
          } catch {
            return Promise.resolve()
          }
        })
        registrations.clear()
        fingerprints.clear()
        store.closed = true
        await Promise.allSettled(pending)
        // Fall back to the official automatic choice when the saved selection
        // points at a provider this plugin owned, so official recognition keeps
        // working after removal.
        try {
          const selection = ctx.speechToText.snapshot().selection
          if (typeof selection.providerId === 'string' && selection.providerId.startsWith(`${NS}:`)) {
            await ctx.speechToText.configure({ providerId: 'auto' })
          }
        } catch {
          // settings may be read-only or the entry absent; best effort only
        }
      }
    },
    'voice-input-providers: registrations',
  )

  for (const [action, method] of [
    ['state', 'GET'],
    ['save', 'POST'],
    ['test', 'POST'],
  ]) {
    ctx.effect(
      () =>
        ctx.webServer.register({
          kind: 'exact',
          path: `${ROOT}/api/${action}`,
          async handler(req, res) {
            const read = action === 'state'
            if (req.method !== (read ? 'GET' : 'POST')) {
              reply(res, 405, { error: 'method-not-allowed' })
              return
            }
            if (!sameOrigin(req, !read)) {
              reply(res, 403, { error: 'cross-origin-denied' })
              return
            }
            if (!read && !String(req.headers['content-type']).startsWith('application/json')) {
              reply(res, 415, { error: 'invalid-content-type' })
              return
            }
            try {
              if (read) {
                reply(res, 200, store.publicState())
                return
              }
              const body = await readBody(req)
              if (action === 'save') {
                const state = await store.save(body, body.revision)
                await sync()
                reply(res, 200, state)
                return
              }
              const provider = normalizeProvider(body.provider, store.active(body.provider?.id))
              const result = await transcribeProvider(provider, { audio: testWav(), language: 'auto' }, undefined, timeoutMs)
              reply(res, 200, { ok: true, text: result.text })
            } catch (error) {
              const status = error instanceof ProviderError ? (error.code === 'store-changed' ? 409 : error.code === 'settings-read-only' ? 403 : error.code === 'store-disposed' ? 503 : 502) : 500
              reply(res, status, { error: error instanceof Error ? error.message : String(error), code: error instanceof ProviderError ? error.code : undefined })
            }
          },
        }),
      `voice-input-providers: ${action} route`,
    )
  }
}
