/**
 * dsh-voice-input-provider-adapter — browser half.
 *
 * Hand-written client bundle in the loader's lazy-CJS factory format
 * (`window.__ModuleLoader__.load({ id: <package name>, factory })`), which is
 * what the client module system serves for a package declaring `dsh.client`
 * and exporting `./client`. No build step: the artifact IS this file.
 *
 * It contributes one `plugins.bundle.config` entry (keyed by the package name)
 * so the provider management page renders on the bundle's own Plugins page,
 * beside the description and above its rows. Saving posts to the host's
 * `/plugins/voice-input-providers/api/*` routes; the host re-registers the
 * providers and the voice input list updates through its `speech/follow`
 * stream without a reload.
 *
 * Style follows dsh-tool-drawer: React.createElement, host `--dsw-alias-*`
 * theme tokens with light-dark() fallbacks, inline styles, and the shared
 * SwitchButton / StatusDot / Hint controls. Primitives are required inside a
 * try/catch so a host without them degrades to inline notices.
 *
 * Double execution stays harmless without a module guard: a single-bundle
 * client never takes the chunk path that DSH 0.4.0-rc.1's boot combo and
 * pending import double-run, and the registrations are idempotent anyway
 * (keyed slots replace their occupant, each locale dictionary registers
 * inside its own try/catch).
 */
window.__ModuleLoader__.load({
  id: 'dsh-voice-input-provider-adapter',
  factory: (require) => {
    var React = require('react')
    // Host primitives supply the anchored Toast the notices use when present;
    // a host without them degrades to an inline notice paragraph.
    var primitives = null
    try {
      primitives = require('@deepseek-ai/dsh-client-ui-primitives/client')
    } catch (error) {
      primitives = null
    }

    /** Must equal the bundle row id and the host provider id namespace. */
    var NS = 'voice-input-providers'
    /** Must equal the package name; keys the bundle's config slot cell. */
    var PKG = 'dsh-voice-input-provider-adapter'
    var API = new URL('/plugins/voice-input-providers/api/', document.baseURI)
    var inject = ['slots', 'locale']

    var MESSAGES = {
      en: {
        summary: 'Configure the custom speech recognition providers injected into voice input.',
        intro:
          'Custom recognition providers injected into the official voice input plugin. They appear in the recognition service list next to DeepSeek cloud and local SenseVoice, and never replace them.',
        loading: 'Loading providers…',
        loadFailed: 'Unable to load providers. Enable the plugin and reopen its settings.',
        add: 'Add provider',
        save: 'Save',
        saving: 'Saving…',
        saved: 'Saved',
        saveFailed: 'Save failed',
        test: 'Test',
        testing: 'Testing…',
        testOk: 'Connection OK',
        testFailed: 'Test failed',
        edit: 'Edit',
        collapse: 'Collapse',
        remove: 'Remove',
        enabled: 'Enabled',
        enabledOn: 'On',
        enabledOff: 'Off',
        fieldName: 'Name',
        fieldBaseURL: 'API base URL',
        fieldApiKey: 'API key',
        apiKeyConfigured: 'Configured — leave blank to keep it',
        apiKeyPlaceholder: 'API key',
        fieldModel: 'Model',
        fieldFormat: 'Format',
        formatOpenai: 'OpenAI-compatible (/audio/transcriptions)',
        formatDeepseek: 'DeepSeek ASR (multipart)',
        formatCustom: 'Custom JSON template',
        fieldPath: 'Request path',
        fieldHeaders: 'Request headers (one Name: value per line)',
        fieldBodyTemplate: 'Request body template',
        fieldTextPath: 'Response text path',
        fieldLanguages: 'Languages (comma-separated)',
        languagesHint: 'Must include auto. Other languages reach the provider when the voice input language selector offers them.',
        bodyTemplateHint: 'Wrap placeholders in double braces: audioBase64, model, language, apiKey.',
        headersHint: 'For example: Authorization: Bearer your-key. {{apiKey}} is substituted.',
        empty: 'No custom providers yet. Add one to inject it into the voice input list.',
        selectionHint: 'Pick a provider under Plugins → Voice input → recognition service.',
        close: 'Close',
      },
      zh: {
        summary: '配置注入语音输入的自定义语音识别服务。',
        intro:
          '为官方语音输入插件注入自定义识别服务。它们会出现在「识别服务」列表中，与 DeepSeek 云端识别和本地 SenseVoice 共存，且不会替换官方服务。',
        loading: '正在读取供应商…',
        loadFailed: '无法读取供应商配置。请确认插件已启用后重新打开设置。',
        add: '添加供应商',
        save: '保存',
        saving: '保存中…',
        saved: '已保存',
        saveFailed: '保存失败',
        test: '测试',
        testing: '测试中…',
        testOk: '连接正常',
        testFailed: '测试失败',
        edit: '编辑',
        collapse: '收起',
        remove: '删除',
        enabled: '启用',
        enabledOn: '已启用',
        enabledOff: '已关闭',
        fieldName: '名称',
        fieldBaseURL: '接口地址',
        fieldApiKey: 'API Key',
        apiKeyConfigured: '已配置——留空保持不变',
        apiKeyPlaceholder: 'API Key',
        fieldModel: '模型',
        fieldFormat: '协议格式',
        formatOpenai: 'OpenAI 兼容（/audio/transcriptions）',
        formatDeepseek: 'DeepSeek ASR（multipart）',
        formatCustom: '自定义 JSON 模板',
        fieldPath: '请求路径',
        fieldHeaders: '请求头（每行一条 Name: value）',
        fieldBodyTemplate: '请求体模板',
        fieldTextPath: '响应文本路径',
        fieldLanguages: '语言（逗号分隔）',
        languagesHint: '必须包含 auto。其余语言会在语音输入的语言选择器提供时传给供应商。',
        bodyTemplateHint: '占位符用双花括号包裹：audioBase64、model、language、apiKey。',
        headersHint: '例如 Authorization: Bearer your-key；{{apiKey}} 会被替换。',
        empty: '还没有自定义供应商。添加一个即可注入语音输入列表。',
        selectionHint: '在 插件 → 语音输入 → 识别服务 中选择供应商。',
        close: '关闭',
      },
    }

    var h = React.createElement
    // Palette: host --dsw-alias-* tokens first, then a light-dark() fallback
    // pair so both DSH themes degrade gracefully.
    var TOK = {
      bg: 'var(--dsw-alias-bg-base, light-dark(#fafafa, #0f0f0f))',
      surface: 'var(--dsw-alias-bg-layer-1, light-dark(#ffffff, #212123))',
      surface2: 'var(--dsw-alias-bg-layer-2, light-dark(#f5f5f5, #292929))',
      border: 'var(--dsw-alias-border-l1, light-dark(#e5e5e5, #3c3c3d))',
      borderStrong: 'var(--dsw-alias-border-l2, light-dark(#d4d4d4, #4a4a4c))',
      text: 'var(--dsw-alias-label-primary, light-dark(#292929, #f5f5f5))',
      muted: 'var(--dsw-alias-label-secondary, light-dark(#65676b, #a2a4a6))',
      accent: 'var(--dsw-alias-brand-primary, light-dark(#4176e6, #7aaaff))',
      success: 'var(--dsw-alias-state-success-primary, light-dark(#2f7d4f, #4ed17e))',
      error: 'var(--dsw-alias-state-error-primary, light-dark(#b4232d, #f87171))',
      font: 'var(--dsw-font-family, inherit)',
      mono: 'var(--ds-font-family-code, var(--dsh-font-family-code, ui-monospace, monospace))',
    }
    var pageStyle = { display: 'flex', flexDirection: 'column', gap: '12px', color: TOK.text, fontFamily: TOK.font, maxWidth: '720px' }
    var introStyle = { fontSize: '13px', color: TOK.muted, lineHeight: 1.6, margin: 0 }
    var cardStyle = { border: '1px solid ' + TOK.border, borderRadius: '10px', background: TOK.surface, overflow: 'hidden' }
    var cardHeaderStyle = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '10px 12px' }
    var cardTitleStyle = { display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }
    var cardNameStyle = { fontSize: '14px', fontWeight: 600, color: TOK.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
    var actionsStyle = { display: 'flex', alignItems: 'center', gap: '6px', flex: '0 0 auto' }
    var formStyle = { display: 'flex', flexDirection: 'column', gap: '10px', padding: '12px', borderTop: '1px solid ' + TOK.border, background: TOK.surface2 }
    var rowStyle = { display: 'flex', flexDirection: 'column', gap: '4px' }
    var labelStyle = { fontSize: '13px', fontWeight: 600, color: TOK.text }
    var hintStyle = { fontSize: '12px', color: TOK.muted, lineHeight: 1.5 }
    var controlHeight = '34px'
    var inputStyle = {
      height: controlHeight,
      boxSizing: 'border-box',
      padding: '0 10px',
      fontSize: '13px',
      borderRadius: '8px',
      border: '1px solid ' + TOK.borderStrong,
      background: TOK.bg,
      color: TOK.text,
      fontFamily: TOK.font,
      outline: 'none',
      width: '100%',
    }
    var areaStyle = Object.assign({}, inputStyle, { height: 'auto', minHeight: '72px', padding: '8px 10px', resize: 'vertical', fontFamily: TOK.mono, fontSize: '12px', lineHeight: 1.5 })
    var buttonStyle = Object.assign({}, inputStyle, {
      width: 'auto',
      flex: '0 0 auto',
      whiteSpace: 'nowrap',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '6px',
      cursor: 'pointer',
      fontWeight: 600,
    })
    // Small buttons keep the compact padding/font of a card action but share
    // the control height, so every button on the page lines up.
    var smallButtonStyle = Object.assign({}, buttonStyle, { padding: '0 10px', fontSize: '12px', borderRadius: '7px' })
    var badgeStyle = { fontSize: '11px', fontWeight: 600, color: TOK.accent, border: '1px solid ' + TOK.accent, borderRadius: '999px', padding: '1px 8px', whiteSpace: 'nowrap' }
    var emptyStyle = { fontSize: '13px', color: TOK.muted, padding: '12px', border: '1px dashed ' + TOK.border, borderRadius: '10px' }
    var footerStyle = { display: 'flex', alignItems: 'center', gap: '10px' }
    var noticeStyle = { fontSize: '13px', lineHeight: 1.5, padding: '8px 12px', borderRadius: '8px', border: '1px solid ' + TOK.border }

    function Hint(text) {
      return text ? h('div', { style: hintStyle }, text) : null
    }

    /** Solid status dot with a soft glow: green when a key is configured, red when not. */
    function StatusDot(props) {
      var on = props.on === true
      var tone = on ? TOK.success : TOK.error
      return h('span', {
        'aria-hidden': true,
        title: on ? 'key' : 'no key',
        style: { flex: '0 0 auto', width: '8px', height: '8px', borderRadius: '50%', background: tone, boxShadow: '0 0 6px 1px ' + tone },
      })
    }

    function Badge(props) {
      return h('span', { style: badgeStyle }, props.children)
    }

    /** The shared switch control: status dot plus the state's own label. */
    function SwitchButton(props) {
      var on = props.value === true
      return h(
        'button',
        {
          type: 'button',
          role: 'switch',
          'aria-checked': on,
          'aria-label': props.ariaLabel,
          title: props.title,
          disabled: props.disabled === true,
          onClick: function () {
            props.onChange(!on)
          },
          style: Object.assign({}, smallButtonStyle, {
            minWidth: '64px',
            color: on ? TOK.success : TOK.muted,
            borderColor: on ? TOK.success : TOK.borderStrong,
          }),
        },
        on ? props.onLabel : props.offLabel,
      )
    }

    function Field(props) {
      return h(
        'label',
        { style: rowStyle },
        h('span', { style: labelStyle }, props.label),
        props.children,
        Hint(props.hint),
      )
    }

    function TextInput(props) {
      return h('input', {
        type: props.type || 'text',
        value: props.value == null ? '' : props.value,
        placeholder: props.placeholder,
        disabled: props.disabled === true,
        onChange: function (event) {
          props.onChange(event.target.value)
        },
        style: inputStyle,
      })
    }

    function TextArea(props) {
      return h('textarea', {
        value: props.value == null ? '' : props.value,
        rows: props.rows || 3,
        placeholder: props.placeholder,
        onChange: function (event) {
          props.onChange(event.target.value)
        },
        style: areaStyle,
      })
    }

    function Select(props) {
      return h(
        'select',
        {
          value: props.value,
          onChange: function (event) {
            props.onChange(event.target.value)
          },
          style: inputStyle,
        },
        props.options.map(function (option) {
          return h('option', { key: option[0], value: option[0] }, option[1])
        }),
      )
    }

    function headersToText(headers) {
      return Array.isArray(headers) ? headers.map(function (header) { return header.name + ': ' + header.value }).join('\n') : ''
    }

    function textToHeaders(text) {
      return String(text || '')
        .split('\n')
        .map(function (line) { return line.trim() })
        .filter(Boolean)
        .map(function (line) {
          var index = line.indexOf(':')
          return index < 0 ? { name: line, value: '' } : { name: line.slice(0, index).trim(), value: line.slice(index + 1).trim() }
        })
    }

    function languagesToText(languages) {
      return Array.isArray(languages) ? languages.join(', ') : 'auto'
    }

    function textToLanguages(text) {
      var parts = String(text || '')
        .split(/[,，]/)
        .map(function (part) { return part.trim() })
        .filter(Boolean)
      if (!parts.includes('auto')) parts.push('auto')
      return parts
    }

    function formatLabel(format, t) {
      return format === 'deepseek' ? t('formatDeepseek') : format === 'custom' ? t('formatCustom') : t('formatOpenai')
    }

    function newProvider() {
      return { id: 'p' + Date.now().toString(36), name: '', baseURL: '', apiKey: '', keyConfigured: false, model: '', format: 'openai', path: '', headers: [], bodyTemplate: '', textPath: 'text', languages: ['auto'], enabled: true }
    }

    function ProviderCard(props) {
      var provider = props.provider
      var t = props.t
      var open = props.open
      var update = function (patch) {
        props.onChange(provider.id, patch)
      }
      return h(
        'div',
        { style: cardStyle },
        h(
          'div',
          { style: cardHeaderStyle },
          h(
            'div',
            { style: cardTitleStyle },
            h(StatusDot, { on: provider.keyConfigured === true || !!provider.apiKey }),
            h('strong', { style: cardNameStyle }, provider.name || t('fieldName')),
            h(Badge, null, formatLabel(provider.format, t)),
          ),
          h(
            'div',
            { style: actionsStyle },
            h('button', { type: 'button', style: smallButtonStyle, onClick: function () { props.onToggle(provider.id) } }, open ? t('collapse') : t('edit')),
            h('button', { type: 'button', style: smallButtonStyle, disabled: props.testing === true, onClick: function () { props.onTest(provider) } }, props.testing === true ? t('testing') : t('test')),
            h(SwitchButton, {
              value: provider.enabled !== false,
              ariaLabel: t('enabled'),
              title: provider.enabled !== false ? t('enabledOn') : t('enabledOff'),
              onLabel: t('enabledOn'),
              offLabel: t('enabledOff'),
              onChange: function (value) { update({ enabled: value }) },
            }),
            h('button', { type: 'button', style: smallButtonStyle, onClick: function () { props.onRemove(provider.id) } }, t('remove')),
          ),
        ),
        open === true
          ? h(
              'div',
              { style: formStyle },
              h(Field, { label: t('fieldName') }, h(TextInput, { value: provider.name, onChange: function (value) { update({ name: value }) } })),
              h(Field, { label: t('fieldBaseURL') }, h(TextInput, { value: provider.baseURL, placeholder: 'https://api.example.com/v1', onChange: function (value) { update({ baseURL: value }) } })),
              h(Field, { label: t('fieldApiKey'), hint: provider.keyConfigured === true ? t('apiKeyConfigured') : null }, h(TextInput, { type: 'password', value: provider.apiKey || '', placeholder: t('apiKeyPlaceholder'), onChange: function (value) { update({ apiKey: value }) } })),
              h(Field, { label: t('fieldModel') }, h(TextInput, { value: provider.model, onChange: function (value) { update({ model: value }) } })),
              h(Field, { label: t('fieldFormat') }, h(Select, {
                value: provider.format,
                options: [['openai', t('formatOpenai')], ['deepseek', t('formatDeepseek')], ['custom', t('formatCustom')]],
                onChange: function (value) { update({ format: value, path: value === 'openai' ? '' : provider.path }) },
              })),
              provider.format !== 'openai'
                ? h(Field, { label: t('fieldPath') }, h(TextInput, { value: provider.path || '', placeholder: provider.format === 'deepseek' ? '/v1/tools/asr' : '/', onChange: function (value) { update({ path: value }) } }))
                : null,
              provider.format === 'custom'
                ? h(Field, { label: t('fieldHeaders'), hint: t('headersHint') }, h(TextArea, { value: headersToText(provider.headers), rows: 2, onChange: function (value) { update({ headers: textToHeaders(value) }) } }))
                : null,
              provider.format === 'custom'
                ? h(Field, { label: t('fieldBodyTemplate'), hint: t('bodyTemplateHint') }, h(TextArea, { value: provider.bodyTemplate || '', rows: 6, onChange: function (value) { update({ bodyTemplate: value }) } }))
                : null,
              provider.format === 'custom'
                ? h(Field, { label: t('fieldTextPath') }, h(TextInput, { value: provider.textPath || 'text', onChange: function (value) { update({ textPath: value }) } }))
                : null,
              h(Field, { label: t('fieldLanguages'), hint: t('languagesHint') }, h(TextInput, { value: languagesToText(provider.languages), onChange: function (value) { update({ languages: textToLanguages(value) }) } })),
            )
          : null,
      )
    }

    function Notice(props) {
      var notice = props.notice
      var Toast = primitives && primitives.Toast
      if (Toast) {
        return h(Toast, {
          key: notice.sequence,
          text: notice.text,
          ...(notice.error ? { icon: h(primitives.IconWarningOutlineRegular) } : { tone: 'success' }),
          holdMs: notice.error ? 8000 : 4000,
          onDone: function () {
            props.onDone(notice.sequence)
          },
        })
      }
      return h('div', { role: 'status', style: Object.assign({}, noticeStyle, { color: notice.error ? TOK.error : TOK.success, borderColor: notice.error ? TOK.error : TOK.success }) }, notice.text)
    }

    function Manager(props) {
      var t = props.t
      var _state = React.useState(null)
      var state = _state[0]
      var setState = _state[1]
      var _draft = React.useState([])
      var draft = _draft[0]
      var setDraft = _draft[1]
      var _open = React.useState(null)
      var open = _open[0]
      var setOpen = _open[1]
      var _testing = React.useState(null)
      var testing = _testing[0]
      var setTesting = _testing[1]
      var _saving = React.useState(false)
      var saving = _saving[0]
      var setSaving = _saving[1]
      var _notice = React.useState(null)
      var notice = _notice[0]
      var setNotice = _notice[1]
      var sequence = React.useRef(0)

      var notify = React.useCallback(function (text, error) {
        setNotice({ text: text, error: error === true, sequence: ++sequence.current })
      }, [])

      var load = React.useCallback(function () {
        var controller = new AbortController()
        fetch(new URL('state', API), { signal: controller.signal, cache: 'no-store' })
          .then(function (response) {
            if (!response.ok) throw new Error('state-unavailable')
            return response.json()
          })
          .then(function (data) {
            setState(data)
            setDraft((data.providers || []).map(function (provider) {
              return Object.assign({}, provider, { apiKey: '', keyConfigured: provider.keyConfigured === true })
            }))
          })
          .catch(function (error) {
            if (error.name !== 'AbortError') notify(t('loadFailed'), true)
          })
        return function () { controller.abort() }
      }, [API, notify, t])

      React.useEffect(load, [load])

      /** Canonical form of a provider row for dirty checks, so an untouched
       *  API key (draft `''` vs. the host's redacted absence) compares equal. */
      function canonical(provider) {
        var rest = Object.assign({}, provider)
        delete rest.apiKey
        delete rest.keyConfigured
        return JSON.stringify([rest, provider.apiKey || null, provider.keyConfigured === true])
      }
      var dirty = React.useMemo(function () {
        if (state === null) return false
        return draft.map(canonical).join('|') !== state.providers.map(canonical).join('|')
      }, [draft, state])

      var onChange = React.useCallback(function (id, patch) {
        setDraft(function (list) { return list.map(function (provider) { return provider.id === id ? Object.assign({}, provider, patch) : provider }) })
      }, [])

      var onAdd = React.useCallback(function () {
        var provider = newProvider()
        setDraft(function (list) { return list.concat([provider]) })
        setOpen(provider.id)
      }, [])

      var onRemove = React.useCallback(function (id) {
        setDraft(function (list) { return list.filter(function (provider) { return provider.id !== id }) })
        setOpen(function (current) { return current === id ? null : current })
      }, [])

      var onToggle = React.useCallback(function (id) {
        setOpen(function (current) { return current === id ? null : id })
      }, [])

      var onTest = React.useCallback(function (provider) {
        setTesting(provider.id)
        fetch(new URL('test', API), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-dsh-voice-providers': '1' },
          body: JSON.stringify({ provider: toPayload(provider) }),
        })
          .then(function (response) { return response.json() })
          .then(function (data) {
            notify(data.ok ? t('testOk') + (data.text ? '：' + data.text.slice(0, 80) : '') : t('testFailed') + (data.error ? '：' + data.error : ''), data.ok !== true)
          })
          .catch(function () { notify(t('testFailed'), true) })
          .finally(function () { setTesting(null) })
      }, [API, notify, t])

      var onSave = React.useCallback(function () {
        setSaving(true)
        fetch(new URL('save', API), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-dsh-voice-providers': '1' },
          body: JSON.stringify({ providers: draft.map(toPayload), revision: state.revision }),
        })
          .then(function (response) { return response.json() })
          .then(function (data) {
            if (data && data.error) throw new Error(data.error)
            setState(data)
            setDraft((data.providers || []).map(function (provider) {
              return Object.assign({}, provider, { apiKey: '', keyConfigured: provider.keyConfigured === true })
            }))
            notify(t('saved'), false)
          })
          .catch(function (error) { notify(t('saveFailed') + (error.message ? '：' + error.message : ''), true) })
          .finally(function () { setSaving(false) })
      }, [API, draft, state, notify, t])

      return h(
        'div',
        { style: pageStyle },
        h('p', { style: introStyle }, t('intro')),
        state === null
          ? h('p', { style: hintStyle }, t('loading'))
          : draft.length === 0
            ? h('div', { style: emptyStyle }, t('empty'))
            : h(
                'div',
                { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
                draft.map(function (provider) {
                  return h(ProviderCard, {
                    key: provider.id,
                    provider: provider,
                    t: t,
                    open: open === provider.id,
                    testing: testing === provider.id,
                    onChange: onChange,
                    onToggle: onToggle,
                    onRemove: onRemove,
                    onTest: onTest,
                  })
                }),
              ),
        h(
          'div',
          { style: footerStyle },
          h('button', { type: 'button', style: buttonStyle, onClick: onAdd, disabled: state === null }, t('add')),
          dirty === true ? h('button', { type: 'button', style: Object.assign({}, buttonStyle, { background: TOK.accent, color: 'light-dark(#ffffff, #101418)', borderColor: TOK.accent }), onClick: onSave, disabled: saving === true }, saving ? t('saving') : t('save')) : null,
        ),
        h('p', { style: hintStyle }, t('selectionHint')),
        notice ? h(Notice, { notice: notice, onDone: function (id) { setNotice(function (current) { return current && current.sequence === id ? null : current }) } }) : null,
      )
    }

    /** Map a draft provider to the save/test payload: an untouched key stays untouched. */
    function toPayload(provider) {
      var keyConfigured = provider.keyConfigured === true
      var apiKey = provider.apiKey || ''
      var payload = Object.assign({}, provider)
      delete payload.keyConfigured
      payload.apiKey = apiKey ? apiKey : keyConfigured ? undefined : ''
      if (payload.format !== 'custom') {
        payload.headers = []
        payload.bodyTemplate = ''
        payload.textPath = 'text'
      }
      if (payload.format === 'openai') payload.path = ''
      return payload
    }

    function Settings(props) {
      if (props.view === 'summary') return h('span', null, props.t('summary'))
      return h(Manager, props)
    }

    function apply(ctx) {
      var locale = ctx.locale
      var t = locale && typeof locale.bind === 'function' ? locale.bind(NS) : function (key) { return key }

      if (locale && typeof locale.register === 'function') {
        ctx.effect(
          function () {
            var disposers = []
            for (var id of ['en', 'zh']) {
              try {
                disposers.push(locale.register(NS, id, MESSAGES[id]))
              } catch (error) {
                // keep the remaining locales; the fallback chain covers the gap
              }
            }
            return function () {
              for (var dispose of disposers) {
                try {
                  dispose()
                } catch (error) {
                  // disposers are idempotent; ignore
                }
              }
            }
          },
          'voice-input-providers: dictionaries',
        )
      }

      if (ctx.slots && typeof ctx.slots.inject === 'function') {
        ctx.effect(
          function () {
            return ctx.slots.inject('plugins.bundle.config', function () {
              return ctx.slots.register({ name: 'plugins.bundle.config', key: PKG, locale: NS }, Settings)
            })
          },
          'voice-input-providers: bundle config',
        )
      }
    }

    return { inject: inject, apply: apply }
  },
})
