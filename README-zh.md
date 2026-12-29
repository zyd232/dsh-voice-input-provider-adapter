# dsh-voice-input-provider-adapter

[English](https://github.com/zyd232/dsh-voice-input-provider-adapter/blob/main/README.md) | [中文](https://github.com/zyd232/dsh-voice-input-provider-adapter/blob/main/README-zh.md)

**把自定义语音识别服务注入官方语音输入插件，在「识别服务」列表里直接选用。**

DSH 官方语音输入插件自带两个识别器：DeepSeek 云端识别（账号或 API Key）和本地 SenseVoice 模型。这个插件让你再加更多——任何 OpenAI 兼容的转写接口、DeepSeek 的 ASR 接口、或任意 JSON 接口——它们和官方识别器一起出现在同一个「识别服务」下拉框里。

## 做了什么

- **宿主侧**（`lib/index.js`）把每个启用的供应商注册到共享的 `speechToText` 注册表，id 为 `voice-input-providers:<id>`。官方语音输入 UI 会列出它、通过它转写，并用官方失败码文案报告错误。
- **客户端**（`lib/client.js`）为 bundle 贡献配置页（插件 → 语音输入供应商），用来管理供应商：添加、编辑、测试、启用/停用、删除。保存后宿主重新注册，语音输入列表经就绪度流实时更新，无需刷新。
- 供应商持久化在 `<profile>/voice-input-providers/providers.json`（修订号校验、原子写入）。API Key 存在那里，绝不回传给浏览器。

## 使用

1. 打开 **插件 → 语音输入供应商**，点击 **添加供应商**。
2. 填写名称、接口地址、API Key、模型，并选择格式（见下表）。
3. 点击 **测试**，发送一秒测试音确认接口有响应。
4. 点击 **保存**——供应商立即注册到宿主。
5. 打开语音输入设置（**插件 → 语音输入**），在「识别服务」列表中选择该供应商。

录音是规范的 16 kHz 单声道 PCM16 WAV。供应商列表存于 `<profile>/voice-input-providers/providers.json`；API Key 存在那里，绝不回传浏览器。没有 API Key 的供应商也能用于无需鉴权的接口（例如本地服务）；转写失败时，语音输入 UI 会显示诊断信息。

## 供应商格式

| 格式 | 请求 | 响应 | 覆盖 |
|---|---|---|---|
| `openai` | `POST {baseURL}/audio/transcriptions`，multipart `file` + `model`（+ `language`） | `{ text }` | OpenAI、Groq、SiliconFlow、Fireworks、本地 whisper.cpp / faster-whisper 服务等 |
| `deepseek` | `POST {baseURL}{path}`（默认 `/v1/tools/asr`），multipart `file` | `{ text }` | DeepSeek ASR |
| `custom` | `POST {baseURL}{path}`，JSON 请求体模板（`{{audioBase64}}` / `{{model}}` / `{{language}}` / `{{apiKey}}` 占位），可选请求头、可配响应文本路径 | 任意 JSON | 任意接口 |

录音是规范的 16 kHz 单声道 PCM16 WAV，由语音输入 UI 产生。

## 共存与防御

- 供应商 id 带 `voice-input-providers:` 命名空间，不会与 `deepseek-asr`、`sensevoice-local` 或其他插件的注册冲突。万一仍冲突，逐个捕获：已有注册胜出，本插件降级而不是激活失败。
- 卸载时，若当前选择指向自家供应商，会重置为 `auto`，官方自动识别此后照常工作。
- 存储文件修订号校验、原子替换；文件缺失或损坏时回退为空配置。
- 宿主服务（`speechToText`、`settings`、`webServer`）全部硬注入，没有语音输入插件的 profile 里本插件保持休眠。
- 客户端模块带幂等守卫，规避 0.4.0-rc.1 的 duplicate factory registration 问题。

## 安装

需要 DSH `>=0.4.0-rc.1` 与 Node `^22.19.0 || >=24.0.0`。

```powershell
dsh plugin --profile desktop add dsh-voice-input-provider-adapter
```

或挂载本地检出（本工作区的约定）：在 profile 的 `package.json` 依赖里加 `"dsh-voice-input-provider-adapter": "link:G:/LLM/Workspaces/dsh-plugins/dsh-voice-input-providers"`，列入 `dsh.profile.bundles`，并让 `node_modules` 下的 junction 指向源码目录；在包目录内 `pnpm install` 安装 peers，使 `@deepseek-ai/schemastery` 可解析。

## 配置

| 字段 | 默认 | 含义 |
|---|---|---|
| `storagePath` | `""` | 供应商存储路径。留空 = `<profile>/voice-input-providers/providers.json`。 |
| `timeoutMs` | `30000` | 识别请求超时（毫秒）。 |

两者均为 volatile：在 `cordis.patch.yml` 或设置表单里修改即时生效，无需重启。

## 移除

在插件页停用或移除本 bundle。已注册的供应商随插件释放，指向它们的选择回退为 `auto`。

## 截图

![语音输入供应商管理页](https://raw.githubusercontent.com/zyd232/dsh-voice-input-provider-adapter/main/docs/screenshots/dsh-voice-input-provider-adapter.jpg?v=2)

## 兼容性

每行把一段 DSH 版本区间——`@deepseek-ai/dsh-*` peer 与 `engines.dsh` 携带的区间——与其中验证过的插件版本配对。最新线保持开放，未来不碰 `speechToText` 接口的 DSH 仍能加载——接口真变了插件会让位而不是弄坏你的会话。`dsh.verifiedWith` 记录最新的已验证构建。

| DSH 版本区间 | 插件版本 | 说明 |
|---|---|---|
| `>=0.4.0-rc.1` | 0.1.0 – 0.1.4 | ✅ 已验证 |

_最后验证：DSH `0.4.0-rc.2`（此前为 `0.4.0-rc.1`）。_

## 许可证

MIT © zyd232
