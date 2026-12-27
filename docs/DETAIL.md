# Voice input providers

Inject custom speech recognition services into the official voice input plugin.

## Use

1. Open **Plugins → Voice input providers** and click **Add provider**.
2. Fill in the name, API base URL, API key, and model. Pick a format:
   - **OpenAI-compatible** — `POST {baseURL}/audio/transcriptions` with multipart `file` + `model`. Covers OpenAI, Groq, SiliconFlow, Fireworks, and local whisper.cpp / faster-whisper servers.
   - **DeepSeek ASR** — `POST {baseURL}/v1/tools/asr` with multipart `file`.
   - **Custom JSON** — an arbitrary endpoint with a request body template (`{{audioBase64}}`, `{{model}}`, `{{language}}`, `{{apiKey}}`), optional headers, and a configurable response text path.
3. Click **Test** to send a one-second tone and confirm the endpoint answers.
4. Click **Save**. The provider is registered on the host immediately.
5. Open the voice input settings (Plugins → Voice input) and pick the provider from the 识别服务 list.

Recordings are canonical 16 kHz mono PCM16 WAV. The provider list lives in `<profile>/voice-input-providers/providers.json`; API keys stay there and are never sent to the browser.

## Notes

- Providers are registered as `voice-input-providers:<id>`, so they coexist with the official `deepseek-asr` and `sensevoice-local` services and never replace them.
- A provider with no API key still works for endpoints that need no auth (for example a local server); a failed transcription reports its diagnostic in the voice input UI.
- Disabling or removing the plugin disposes its providers; a selection pointing at one of them falls back to `auto`.
