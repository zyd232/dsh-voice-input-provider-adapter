/**
 * dsh-voice-input-provider-adapter — smoke tests.
 *
 * The host half runs against a fake Cordis context (no real Host): activation
 * must register the three management routes, and saving a provider must turn
 * it into a `speechToText` registration under the bundle namespace. The client
 * half is exercised by invoking its loader factory against stubbed React,
 * document, slots, and locale.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { name, inject, Config, apply } from '../lib/index.js'

/** Minimal Cordis context: effects run inline, routes and providers are captured. */
function fakeCtx() {
  const routes = []
  const providers = new Map()
  const ctx = {
    logger: { warn() {}, debug() {} },
    settings: { documentPath: join(tmpdir(), 'dsh-vip-smoke-' + Math.random().toString(36).slice(2, 10), 'cordis.patch.yml'), writable: true },
    speechToText: {
      register(provider) {
        providers.set(provider.info.id, provider)
        return async () => providers.delete(provider.info.id)
      },
      snapshot() {
        return { providers: [...providers.values()].map((provider) => provider.info), selection: { mode: 'auto', providerId: 'auto', language: 'auto' } }
      },
      async configure() {},
    },
    webServer: {
      register(route) {
        routes.push(route)
        return () => routes.splice(routes.indexOf(route), 1)
      },
    },
    effect(fn) {
      return fn()
    },
    on() {},
    fiber: { entry: { options: { id: 'voice-input-providers' } } },
  }
  return { ctx, routes, providers }
}

function fakeReq(body, method = 'POST') {
  const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body), 'utf8')]
  let index = 0
  return {
    method,
    headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', origin: 'http://127.0.0.1', host: '127.0.0.1' },
    resume() {},
    iterator() {
      return {
        next: async () => (index < chunks.length ? { done: false, value: chunks[index++] } : { done: true }),
        [Symbol.asyncIterator]() {
          return this
        },
      }
    },
  }
}

function fakeRes() {
  const res = { statusCode: 0, headers: {}, body: undefined }
  res.setHeader = (key, value) => {
    res.headers[key] = value
  }
  res.end = (body) => {
    res.body = body === undefined ? undefined : JSON.parse(body)
  }
  return res
}

test('host half exports the bundle identity', () => {
  assert.equal(name, 'voice-input-providers')
  assert.ok(inject.includes('speechToText'))
  assert.ok(inject.includes('settings'))
  assert.ok(inject.includes('webServer'))
  assert.ok(Config)
})

test('host half activates and registers the management routes', async () => {
  const { ctx, routes } = fakeCtx()
  await apply(ctx, {})
  assert.deepEqual(
    routes.map((route) => route.path).sort(),
    ['/plugins/voice-input-providers/api/save', '/plugins/voice-input-providers/api/state', '/plugins/voice-input-providers/api/test'],
  )
})

test('saving a provider registers it on speechToText under the namespace', async () => {
  const { ctx, routes, providers } = fakeCtx()
  await apply(ctx, {})
  const save = routes.find((route) => route.path.endsWith('/api/save'))
  const saveRes = fakeRes()
  await save.handler(fakeReq({ providers: [{ id: 'smoke', name: 'Smoke', baseURL: 'https://example.com/v1', apiKey: 'k', model: 'm', format: 'openai', enabled: true }], revision: 0 }), saveRes)
  assert.equal(saveRes.statusCode, 200)
  assert.ok(providers.has('voice-input-providers:smoke'))
  const stateRes = fakeRes()
  await routes.find((route) => route.path.endsWith('/api/state')).handler(fakeReq(undefined, 'GET'), stateRes)
  assert.equal(stateRes.statusCode, 200)
  assert.equal(stateRes.body.providers[0].keyConfigured, true)
  assert.ok(!('apiKey' in stateRes.body.providers[0]))
})

test('client half registers the bundle config slot', async () => {
  globalThis.window = { __ModuleLoader__: { load(definition) { globalThis.__loadedClient = definition } } }
  globalThis.document = { baseURI: 'http://127.0.0.1/' }
  await import('../lib/client.js')
  const definition = globalThis.__loadedClient
  assert.ok(definition)
  const React = {
    createElement: (...args) => ({ type: args[0], props: args[1], children: args.slice(2) }),
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    useRef: (initial) => ({ current: initial === undefined ? null : initial }),
    useMemo: (factory) => factory(),
    useCallback: (callback) => callback,
    useEffect: () => {},
  }
  const require = (id) => {
    if (id === 'react') return React
    throw new Error(`unexpected require: ${id}`)
  }
  const registrations = []
  const ctx = {
    locale: { register: () => () => {}, bind: () => (key) => key },
    slots: {
      inject(_name, run) {
        return run()
      },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
    },
    effect(fn) {
      return fn()
    },
  }
  const client = definition.factory(require)
  await client.apply(ctx)
  assert.equal(registrations.length, 1)
  assert.equal(registrations[0].options.name, 'plugins.bundle.config')
  assert.equal(registrations[0].options.key, 'dsh-voice-input-provider-adapter')
})
