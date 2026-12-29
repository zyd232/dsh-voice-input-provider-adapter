# dsh-voice-input-provider-adapter

[English](https://github.com/zyd232/dsh-voice-input-provider-adapter/blob/main/README.md) | [中文](https://github.com/zyd232/dsh-voice-input-provider-adapter/blob/main/README-zh.md)

**Inject your own speech recognition services into the official voice input plugin, and pick them from the recognition service list.**

DSH's official voice input bundle ships two recognizers: DeepSeek cloud ASR (account or API key) and a local SenseVoice model. This plugin lets you add more — any OpenAI-compatible transcription endpoint, DeepSeek's ASR API, or an arbitrary JSON API — and they show up in the same 识别服务 dropdown beside the official ones.

## What it does

- **Host half** (`lib/index.js`) registers every enabled provider on the shared `speechToText` registry as `voice-input-providers:<id>`, so the official voice input UI lists it, records through it, and reports its failures with the official failure vocabulary.
- **Client half** (`lib/client.js`) contributes the bundle's configuration page (Plugins → Voice input providers) to manage providers: add, edit, test, enable/disable, remove. Saving re-registers on the host; the voice input list updates live through its readiness stream, no reload needed.
- Providers persist in `<profile>/voice-input-providers/providers.json` (revision-checked, atomic writes). API keys stay there and are never echoed to the browser.

## Use

1. Open **Plugins → Voice input providers** and click **Add provider**.
2. Fill in the name, API base URL, API key, and model, then pick a format (see the table below).
3. Click **Test** to send a one-second tone and confirm the endpoint answers.
4. Click **Save** — the provider is registered on the host immediately.
5. Open the voice input settings (**Plugins → Voice input**) and pick the provider from the 识别服务 list.

Recordings are canonical 16 kHz mono PCM16 WAV. The provider list lives in `<profile>/voice-input-providers/providers.json`; API keys stay there and are never sent to the browser. A provider with no API key still works for endpoints that need no auth (for example a local server); a failed transcription reports its diagnostic in the voice input UI.

## Provider formats

| Format | Request | Response | Covers |
|---|---|---|---|
| `openai` | `POST {baseURL}/audio/transcriptions`, multipart `file` + `model` (+ `language`) | `{ text }` | OpenAI, Groq, SiliconFlow, Fireworks, local whisper.cpp / faster-whisper servers, … |
| `deepseek` | `POST {baseURL}{path}` (default `/v1/tools/asr`), multipart `file` | `{ text }` | DeepSeek ASR |
| `custom` | `POST {baseURL}{path}`, JSON body template with `{{audioBase64}}` / `{{model}}` / `{{language}}` / `{{apiKey}}`, optional headers, configurable response text path | any JSON | Arbitrary APIs |

Recordings are canonical 16 kHz mono PCM16 WAV, produced by the voice input UI.

## Coexistence and defense

- Provider ids carry the `voice-input-providers:` namespace, so they never collide with `deepseek-asr`, `sensevoice-local`, or other plugins' registrations. A collision that still happens is caught per provider: the existing registration wins and this plugin degrades instead of failing activation.
- On unload, a saved selection pointing at one of our providers is reset to `auto`, so official automatic recognition keeps working afterwards.
- The store file is revision-checked and atomically replaced; a missing or corrupt file falls back to an empty state.
- Every host service (`speechToText`, `settings`, `webServer`) is a hard inject, so a profile without the voice input bundle leaves this plugin inactive.
- The client module guards against the 0.4.0-rc.1 duplicate factory registration issue.

## Install

Requires DSH `>=0.4.0-rc.1` and Node `^22.19.0 || >=24.0.0`.

```powershell
dsh plugin --profile desktop add dsh-voice-input-provider-adapter
```

Or mount a local checkout (the convention used in this workspace): add it to the profile's `package.json` dependencies as `"dsh-voice-input-provider-adapter": "link:G:/LLM/Workspaces/dsh-plugins/dsh-voice-input-providers"`, list it in `dsh.profile.bundles`, and let the junction in `node_modules` point at the source directory. Install peers inside the package directory (`pnpm install`) so `@deepseek-ai/schemastery` resolves.

## Configuration

| Field | Default | Meaning |
|---|---|---|
| `storagePath` | `""` | Provider store path. Empty = `<profile>/voice-input-providers/providers.json`. |
| `timeoutMs` | `30000` | Recognition request timeout in milliseconds. |

Both are volatile: editing them in `cordis.patch.yml` or the settings form applies without a restart.

## Removal

Disable or remove the bundle in Plugins. Registered providers are disposed with the plugin, and a selection pointing at one of them falls back to `auto`.

## Screenshot

![Voice input providers management page](https://raw.githubusercontent.com/zyd232/dsh-voice-input-provider-adapter/main/docs/screenshots/dsh-voice-input-provider-adapter.jpg?v=2)

## Compatibility

Each row pairs a DSH version range — the arms the `@deepseek-ai/dsh-*` peers and `engines.dsh` carry — with the plugin releases verified inside it. The newest line stays open, so a future DSH release that doesn't touch the `speechToText` seams still loads; a changed seam makes the plugin step aside instead of breaking your session. `dsh.verifiedWith` records the newest verified build.

| DSH version range | Plugin version | Notes |
|---|---|---|
| `>=0.4.0-rc.1` | 0.1.0 – 0.1.4 | ✅ Verified |

_Last verified: DSH `0.4.0-rc.2` (previously `0.4.0-rc.1`)._

## License

MIT © zyd232
