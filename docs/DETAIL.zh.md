# 语音输入供应商

把自定义语音识别服务注入官方语音输入插件。

## 使用

1. 打开 **插件 → 语音输入供应商**，点击 **添加供应商**。
2. 填写名称、接口地址、API Key 和模型，选择格式：
   - **OpenAI 兼容** —— `POST {baseURL}/audio/transcriptions`，multipart `file` + `model`。覆盖 OpenAI、Groq、SiliconFlow、Fireworks 以及本地 whisper.cpp / faster-whisper 服务。
   - **DeepSeek ASR** —— `POST {baseURL}/v1/tools/asr`，multipart `file`。
   - **自定义 JSON** —— 任意接口，请求体模板（`{{audioBase64}}`、`{{model}}`、`{{language}}`、`{{apiKey}}` 占位），可选请求头，可配响应文本路径。
3. 点击 **测试**，发送一秒测试音确认接口有响应。
4. 点击 **保存**。供应商立即注册到宿主。
5. 打开语音输入设置（插件 → 语音输入），在「识别服务」列表中选择该供应商。

录音是规范的 16 kHz 单声道 PCM16 WAV。供应商列表存于 `<profile>/voice-input-providers/providers.json`；API Key 存在那里，绝不回传浏览器。

## 说明

- 供应商以 `voice-input-providers:<id>` 注册，与官方 `deepseek-asr`、`sensevoice-local` 共存，互不替换。
- 没有 API Key 的供应商也能用于无需鉴权的接口（例如本地服务）；转写失败时，语音输入 UI 会显示诊断信息。
- 停用或移除本插件会释放其供应商；指向它们的选择回退为 `auto`。
