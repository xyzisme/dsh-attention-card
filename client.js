window.__ModuleLoader__.load({
  id: 'dsh-attention-card',
  factory: function (require) {
    var React = require('react')
    var h = React.createElement

    var NS = 'attention-card'
    var PLUGIN_ID = 'dsh-attention-card'

    // 演示开关：为 true 时发布一条假的提问交互（sessionId 为 demo-session，
    // 不会影响真实会话），用来检查卡片样式。正常使用保持 false。
    var DEMO = false

    // 独立置顶小窗是否已经接上（宿主半边的桥能连上）。接上了就只在那个小窗里显示，
    // 页面里的这张卡片不再出现——否则两扇窗会叠在同一个角落。
    var topWindowState = {
      active: false,
      listeners: [],
      set: function (value) {
        if (this.active === value) return
        this.active = value
        for (var i = 0; i < this.listeners.length; i++) {
          try { this.listeners[i]() } catch (failure) { /* noop */ }
        }
      },
      subscribe: function (listener) {
        this.listeners.push(listener)
        var self = this
        return function () {
          var index = self.listeners.indexOf(listener)
          if (index !== -1) self.listeners.splice(index, 1)
        }
      },
    }

    var zh = {
      'approval.title': '需要你的批准',
      'approval.allow': '允许执行',
      'approval.reject': '拒绝',
      'approval.gone': '这个请求已经结束了',
      'question.title': '需要你的选择',
      'question.custom': '输入自定义回答…',
      'question.submit': '提交',
      'question.skip': '跳过',
      'question.empty': '这个问题没有可显示的内容',
      'working': '提交中…',
      'pill.label': '项待处理',
      'pill.title': '展开待处理请求',
      'collapse': '稍后处理',
      'failed': '操作失败',
    }

    var en = {
      'approval.title': 'Approval needed',
      'approval.allow': 'Allow',
      'approval.reject': 'Reject',
      'approval.gone': 'This request has already finished',
      'question.title': 'Your answer is needed',
      'question.custom': 'Type a custom answer…',
      'question.submit': 'Submit',
      'question.skip': 'Skip',
      'question.empty': 'This question has no content to show',
      'working': 'Sending…',
      'pill.label': 'pending',
      'pill.title': 'Show pending requests',
      'collapse': 'Later',
      'failed': 'The action failed',
    }

    // 布局只在这两行里改：卡片宽度、贴边距离。
    var CARD_WIDTH = '352px'
    var EDGE = '16px'

    var CSS = [
      // 不遮挡界面：整层穿透指针，只有卡片本身接收事件。
      '.dac-root{position:fixed;right:' + EDGE + ';bottom:' + EDGE + ';z-index:2147483000;display:flex;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:none;font:inherit;font-size:13px;line-height:1.6;-webkit-font-smoothing:antialiased}',
      // 卡片：低饱和表面 + 发丝描边 + 两层轻阴影，靠结构而不是靠阴影撑重量。
      '.dac-card{pointer-events:auto;box-sizing:border-box;width:' + CARD_WIDTH + ';max-width:calc(100vw - 32px);background:var(--dsw-alias-bg-overlay,#fff);color:var(--dsw-alias-label-primary,#111);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));border-radius:12px;box-shadow:0 10px 28px -8px rgba(0,0,0,.22),0 1px 2px rgba(0,0,0,.05);overflow:hidden;animation:dac-in .16s cubic-bezier(.2,.8,.2,1)}',
      '@keyframes dac-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}',
      '@media (prefers-reduced-motion:reduce){.dac-card,.dac-pill{animation:none}}',
      // 头部：图标 + 标题 + 关闭，14px 内边距，标题与正文同级字号但更重。
      '.dac-head{display:flex;align-items:flex-start;gap:9px;padding:13px 12px 0 14px}',
      '.dac-icon{flex:none;width:16px;height:16px;margin-top:2px;border-radius:5px;display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;line-height:1}',
      '.dac-icon-warn{color:var(--dsw-alias-state-warn-primary,#c2760a);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#c2760a) 14%,transparent)}',
      '.dac-icon-ask{color:var(--dsw-alias-brand-primary,#1a6ef5);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#1a6ef5) 12%,transparent)}',
      '.dac-titles{flex:1;min-width:0}',
      '.dac-title{font-weight:600;font-size:13px;letter-spacing:0}',
      '.dac-sub{margin-top:3px;color:var(--dsw-alias-label-secondary,#6b6b6b);font-size:11.5px}',
      '.dac-tool{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.045));border-radius:4px;padding:1px 5px}',
      '.dac-x{flex:none;width:22px;height:22px;margin:-2px -2px 0 0;border:0;background:transparent;color:var(--dsw-alias-label-secondary,#6b6b6b);font-size:15px;line-height:1;border-radius:6px;cursor:pointer;transition:background-color .12s ease,color .12s ease}',
      '.dac-x:hover{background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#111)}',
      '.dac-body{padding:9px 14px 14px;max-height:min(50vh,440px);overflow:auto}',
      '.dac-reason{margin:0 0 11px;color:var(--dsw-alias-label-secondary,#5c5c5c);font-size:12.5px;white-space:pre-wrap;word-break:break-word}',
      '.dac-question{margin:1px 0 8px;font-size:12.5px;word-break:break-word}',
      '.dac-q{margin-bottom:13px}',
      '.dac-qhead{font-size:11.5px;color:var(--dsw-alias-label-secondary,#6b6b6b);margin-bottom:2px}',
      '.dac-opts{display:flex;flex-direction:column;gap:5px;margin-bottom:8px}',
      '.dac-opt{display:flex;gap:8px;align-items:flex-start;text-align:left;width:100%;box-sizing:border-box;padding:7px 9px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.1));background:transparent;color:inherit;font:inherit;cursor:pointer;transition:background-color .12s ease,border-color .12s ease}',
      '.dac-opt:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.035));border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.18))}',
      '.dac-opt[data-on="true"]{border-color:var(--dsw-alias-brand-primary,#1a6ef5);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#1a6ef5) 7%,transparent)}',
      '.dac-mark{flex:none;width:13px;height:13px;margin-top:3px;border-radius:50%;border:1.5px solid var(--dsw-alias-border-l2,rgba(0,0,0,.28));font-size:8px;display:inline-flex;align-items:center;justify-content:center;color:#fff;transition:background-color .12s ease,border-color .12s ease}',
      '.dac-opt[data-on="true"] .dac-mark{background:var(--dsw-alias-brand-primary,#1a6ef5);border-color:var(--dsw-alias-brand-primary,#1a6ef5)}',
      '.dac-optlabel{min-width:0}',
      '.dac-optlabel-text{display:block;font-size:12.5px;line-height:1.5}',
      '.dac-optdesc{display:block;font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-secondary,#6b6b6b);margin-top:1px}',
      '.dac-input{width:100%;box-sizing:border-box;height:32px;padding:0 9px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.1));background:transparent;color:inherit;font:inherit;font-size:12.5px}',
      '.dac-input::placeholder{color:var(--dsw-alias-label-secondary,#9a9a9a)}',
      '.dac-input:focus{outline:none;border-color:var(--dsw-alias-brand-primary,#1a6ef5);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary,#1a6ef5) 16%,transparent)}',
      '.dac-actions{display:flex;gap:6px;justify-content:flex-end;margin-top:4px}',
      // 主按钮用前景色实心（浅色为黑、深色为白）：中性、像系统原生，不用品牌蓝喊。
      '.dac-btn{font:inherit;font-size:12.5px;font-weight:500;height:30px;padding:0 12px;border-radius:8px;cursor:pointer;border:1px solid transparent;transition:background-color .12s ease,border-color .12s ease,opacity .12s ease}',
      '.dac-btn:disabled{opacity:.5;cursor:default}',
      '.dac-btn-primary{background:var(--dsw-alias-label-primary,#141414);color:var(--dsw-alias-bg-base,#fff)}',
      '.dac-btn-primary:hover:not(:disabled){opacity:.86}',
      '.dac-btn-quiet{background:transparent;border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.2));color:var(--dsw-alias-label-secondary,#5c5c5c)}',
      '.dac-btn-quiet:hover:not(:disabled){color:var(--dsw-alias-label-primary,#111);border-color:var(--dsw-alias-label-secondary,rgba(0,0,0,.4))}',
      '.dac-error{margin:0 0 9px;font-size:12px;color:var(--dsw-alias-state-error-primary,#d33)}',
      '.dac-pill{pointer-events:auto;display:inline-flex;align-items:center;gap:7px;height:30px;padding:0 11px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-bg-overlay,#fff);color:var(--dsw-alias-label-primary,#111);font:inherit;font-size:12px;box-shadow:0 6px 18px -8px rgba(0,0,0,.3);cursor:pointer;animation:dac-in .16s cubic-bezier(.2,.8,.2,1)}',
      '.dac-pill:hover{border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.2))}',
      '.dac-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-warn-primary,#c2760a)}',
    ].join('\n')

    function installStyle() {
      var existing = document.querySelector('style[data-plugin-css="' + PLUGIN_ID + '/card.css"]')
      if (existing) return function () {}
      var tag = document.createElement('style')
      tag.dataset.plugin = PLUGIN_ID
      tag.dataset.pluginCss = PLUGIN_ID + '/card.css'
      tag.textContent = CSS
      document.head.appendChild(tag)
      return function () { tag.remove() }
    }

    function messageOf(error) {
      if (error === null || error === undefined) return ''
      if (typeof error === 'string') return error
      return String(error.message || error)
    }

    // 选项标签可能带「（推荐）」后缀；提交与显示都按宿主的口径去掉它。
    function cleanLabel(label) {
      return String(label).replace(/\s*(?:\((?:recommended|推荐)\)|（(?:recommended|推荐)）)\s*$/i, '')
    }

    function pickReason(item) {
      var display = item.displayReason
      if (display && typeof display === 'object') {
        var keys = ['zh', 'en']
        for (var i = 0; i < keys.length; i++) {
          var value = display[keys[i]]
          if (typeof value === 'string' && value !== '') return value
        }
        for (var key in display) {
          if (typeof display[key] === 'string' && display[key] !== '') return display[key]
        }
      }
      return typeof item.reason === 'string' ? item.reason : ''
    }

    function usePendingMap(store) {
      return React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    }

    // 单张卡片渲染失败时只吞掉那张卡片，绝不让它连累整个界面。
    class CardBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { failed: false }
      }

      static getDerivedStateFromError() {
        return { failed: true }
      }

      componentDidCatch() {
        // 静默降级：真实的卡片仍可在会话输入框上方操作。
      }

      render() {
        return this.state.failed ? null : this.props.children
      }
    }

    // ── 审批卡片 ───────────────────────────────────────────────────────────
    function ApprovalBody(props) {
      var item = props.item
      var t = props.t
      var busyState = React.useState(false)
      var busy = busyState[0]
      var setBusy = busyState[1]
      var errorState = React.useState(null)
      var error = errorState[0]
      var setError = errorState[1]
      var reason = pickReason(item)

      function send(outcome) {
        if (busy) return
        if (item.answerable === false) {
          setError(t('approval.gone'))
          return
        }
        setBusy(true)
        setError(null)
        var result
        try {
          result = item.answer(outcome)
        } catch (failure) {
          setBusy(false)
          setError(messageOf(failure) || t('failed'))
          return
        }
        Promise.resolve(result).catch(function (failure) {
          setBusy(false)
          setError(messageOf(failure) || t('failed'))
        })
      }

      return h('div', { className: 'dac-body' },
        reason ? h('p', { className: 'dac-reason' }, reason) : null,
        error ? h('p', { className: 'dac-error' }, error) : null,
        h('div', { className: 'dac-actions' },
          h('button', {
            type: 'button', className: 'dac-btn dac-btn-quiet', disabled: busy,
            onClick: function () { send('rejected') },
          }, t('approval.reject')),
          h('button', {
            type: 'button', className: 'dac-btn dac-btn-primary', disabled: busy,
            onClick: function () { send('allowed-once') },
          }, busy ? t('working') : t('approval.allow'))))
    }

    // ── 提问卡片 ───────────────────────────────────────────────────────────
    function QuestionBody(props) {
      var item = props.item
      var t = props.t
      var questions = Array.isArray(item.questions) ? item.questions : []
      var valuesState = React.useState(function () {
        return questions.map(function () { return { selected: [], custom: '' } })
      })
      var values = valuesState[0]
      var setValues = valuesState[1]
      var busyState = React.useState(false)
      var busy = busyState[0]
      var setBusy = busyState[1]
      var errorState = React.useState(null)
      var error = errorState[0]
      var setError = errorState[1]

      function setValue(index, next) {
        setValues(function (previous) {
          var copy = previous.slice()
          copy[index] = Object.assign({}, copy[index], next)
          return copy
        })
      }

      function send(answers) {
        if (busy) return
        setBusy(true)
        setError(null)
        var channel = 'waterfall'
        try {
          if (typeof item.snapshot === 'function') channel = item.snapshot().channel
        } catch (failure) {
          channel = 'waterfall'
        }
        var result
        try {
          result = item.answer({ answers: answers })
        } catch (failure) {
          setBusy(false)
          setError(messageOf(failure) || t('failed'))
          return
        }
        Promise.resolve(result).then(function () {
          // rpc 通道（请求在提交前已被判定为「已继续」）需要显式关闭卡片。
          if (channel === 'rpc' && typeof item.dismiss === 'function') {
            Promise.resolve(item.dismiss()).catch(function () {})
          }
        }).catch(function (failure) {
          setBusy(false)
          setError(messageOf(failure) || t('failed'))
        })
      }

      function answerOf(question, index, forceEmpty) {
        if (forceEmpty) return { id: question.id, selected: [] }
        var value = values[index] || { selected: [], custom: '' }
        var answer = { id: question.id, selected: value.selected.map(cleanLabel) }
        var custom = String(value.custom || '').trim()
        if (custom !== '') answer.custom = custom
        return answer
      }

      function submitAll(forceEmpty) {
        send(questions.map(function (question, index) {
          return answerOf(question, index, forceEmpty)
        }))
      }

      function choose(index, label, multi) {
        if (busy) return
        if (!multi) {
          setValue(index, { selected: [label] })
          // 只有一道单选题时，点选项就直接提交，最接近 GPT 的确认体验。
          if (questions.length === 1) {
            send([{ id: questions[0].id, selected: [cleanLabel(label)] }])
          }
          return
        }
        var current = (values[index] || { selected: [] }).selected
        var next = current.indexOf(label) === -1
          ? current.concat([label])
          : current.filter(function (value) { return value !== label })
        setValue(index, { selected: next })
      }

      if (questions.length === 0) {
        return h('div', { className: 'dac-body' }, h('p', { className: 'dac-reason' }, t('question.empty')))
      }

      var blocks = questions.map(function (question, index) {
        var value = values[index] || { selected: [], custom: '' }
        var options = Array.isArray(question.options) ? question.options : []
        var multi = question.multiSelect === true
        var header = question.header && question.header !== question.question ? question.header : ''
        return h('div', { className: 'dac-q', key: String(question.id || index) },
          header ? h('div', { className: 'dac-qhead' }, header) : null,
          h('p', { className: 'dac-question' }, String(question.question || '')),
          options.length > 0
            ? h('div', { className: 'dac-opts', role: multi ? 'group' : 'radiogroup' },
              options.map(function (option) {
                var label = String(option.label)
                var on = value.selected.indexOf(label) !== -1
                return h('button', {
                  key: label,
                  type: 'button',
                  className: 'dac-opt',
                  'data-on': on ? 'true' : 'false',
                  'aria-pressed': on ? 'true' : 'false',
                  disabled: busy,
                  onClick: function () { choose(index, label, multi) },
                },
                  h('span', { className: 'dac-mark', 'aria-hidden': 'true' }, on ? (multi ? '✓' : '') : ''),
                  h('span', { className: 'dac-optlabel' },
                    h('span', { className: 'dac-optlabel-text' }, cleanLabel(label)),
                    option.description
                      ? h('span', { className: 'dac-optdesc' }, String(option.description))
                      : null))
              }))
            : null,
          h('input', {
            className: 'dac-input',
            type: 'text',
            value: value.custom,
            disabled: busy,
            placeholder: t('question.custom'),
            onChange: function (event) { setValue(index, { custom: event.target.value }) },
            onKeyDown: function (event) {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                submitAll(false)
              }
            },
          }))
      })

      return h('div', { className: 'dac-body' },
        blocks,
        error ? h('p', { className: 'dac-error' }, error) : null,
        h('div', { className: 'dac-actions' },
          h('button', {
            type: 'button', className: 'dac-btn dac-btn-quiet', disabled: busy,
            onClick: function () { submitAll(true) },
          }, t('question.skip')),
          h('button', {
            type: 'button', className: 'dac-btn dac-btn-primary', disabled: busy,
            onClick: function () { submitAll(false) },
          }, busy ? t('working') : t('question.submit'))))
    }

    function AttentionCard(props) {
      var item = props.item
      var t = props.t
      var isApproval = item.kind === 'approval'
      var title = isApproval ? t('approval.title') : t('question.title')
      var tool = isApproval ? String(item.toolName || '') : ''
      return h('section', {
        className: 'dac-card',
        role: 'dialog',
        'aria-label': title,
        'data-kind': String(item.kind || ''),
      },
        h('header', { className: 'dac-head' },
          h('span', {
            className: 'dac-icon ' + (isApproval ? 'dac-icon-warn' : 'dac-icon-ask'),
            'aria-hidden': 'true',
          }, isApproval ? '!' : '?'),
          h('div', { className: 'dac-titles' },
            h('div', { className: 'dac-title' }, title),
            tool ? h('div', { className: 'dac-sub' }, h('code', { className: 'dac-tool' }, tool)) : null),
          h('button', {
            type: 'button',
            className: 'dac-x',
            onClick: props.onCollapse,
            'aria-label': t('collapse'),
            title: t('collapse'),
          }, '×')),
        isApproval ? h(ApprovalBody, { item: item, t: t }) : h(QuestionBody, { item: item, t: t }))
    }

    function Overlay(props) {
      var t = props.t
      var map = usePendingMap(props.store)
      var topActive = React.useSyncExternalStore(
        function (notify) { return topWindowState.subscribe(notify) },
        function () { return topWindowState.active },
        function () { return topWindowState.active })
      var items = React.useMemo(function () {
        var out = []
        map.forEach(function (value) {
          if (!value) return
          if (value.kind === 'approval' || value.kind === 'question' || value.kind === 'plan-review') {
            out.push(value)
          }
        })
        return out
      }, [map])
      var collapsedState = React.useState(false)
      var collapsed = collapsedState[0]
      var setCollapsed = collapsedState[1]
      var known = React.useRef({})

      React.useEffect(function () {
        var fresh = false
        for (var i = 0; i < items.length; i++) {
          var key = items[i].key
          if (!Object.prototype.hasOwnProperty.call(known.current, key)) {
            known.current[key] = true
            fresh = true
          }
        }
        if (fresh) setCollapsed(false)
      }, [items])

      // 独立置顶小窗在跑：由它显示，页面里不再重复一份。
      if (topActive) return null
      if (items.length === 0) return null

      if (collapsed) {
        return h('div', { className: 'dac-root', 'data-dsh-attention-card': '' },
          h('button', {
            type: 'button',
            className: 'dac-pill',
            title: t('pill.title'),
            onClick: function () { setCollapsed(false) },
          },
            h('span', { className: 'dac-dot', 'aria-hidden': 'true' }),
            items.length + ' ' + t('pill.label')))
      }

      return h('div', { className: 'dac-root', 'data-dsh-attention-card': '' },
        items.map(function (item) {
          return h(CardBoundary, { key: String(item.key) },
            h(AttentionCard, {
              item: item,
              t: t,
              onCollapse: function () { setCollapsed(true) },
            }))
        }))
    }

    // ── 独立置顶小窗（host/index.js 起的本地 HTTP 桥 + overlay.ps1 的 WPF 窗）──
    var TOPW_PORT = 47823
    var TOPW_BASE = 'http://127.0.0.1:' + TOPW_PORT

    function topWindowItem(interaction) {
      if (interaction.kind === 'approval') {
        return {
          key: String(interaction.key),
          kind: 'approval',
          toolName: String(interaction.toolName || ''),
          reason: pickReason(interaction),
        }
      }
      var list = Array.isArray(interaction.questions) ? interaction.questions : []
      return {
        key: String(interaction.key),
        kind: 'question',
        questions: list.map(function (question) {
          return {
            id: String(question.id || ''),
            question: String(question.question || ''),
            header: question.header ? String(question.header) : '',
            multiSelect: question.multiSelect === true,
            options: (Array.isArray(question.options) ? question.options : []).map(function (option) {
              return {
                label: String(option.label),
                description: option.description ? String(option.description) : '',
              }
            }),
          }
        }),
      }
    }

    function startTopWindowBridge(ctx) {
      var store = ctx.uiSession.pendingInteractions
      var cursor = 0
      var lastPosted = null
      var lastScheme = null
      var stopped = false
      var pendingRequest = null

      function currentColorScheme() {
        try {
          var value = String(getComputedStyle(document.documentElement).getPropertyValue('--dsw-alias-bg-base') || '').trim()
          if (value && CSS.supports('color', value)) {
            var canvas = document.createElement('canvas')
            canvas.width = canvas.height = 1
            var context = canvas.getContext('2d')
            context.fillStyle = value
            context.fillRect(0, 0, 1, 1)
            var pixel = context.getImageData(0, 0, 1, 1).data
            if (pixel[3] === 255) {
              return 0.2126 * pixel[0] + 0.7152 * pixel[1] + 0.0722 * pixel[2] < 128 ? 'dark' : 'light'
            }
          }
          if (window.matchMedia('(prefers-color-scheme: light)').matches) return 'light'
          return 'dark'
        } catch (failure) {
          return 'dark'
        }
      }

      function postTheme() {
        var scheme = currentColorScheme()
        if (scheme === lastScheme) return
        lastScheme = scheme
        try {
          fetch(TOPW_BASE + '/theme', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ scheme: scheme }),
            mode: 'cors',
          }).catch(function () { lastScheme = null })
        } catch (failure) { lastScheme = null }
      }

      function postState() {
        pollAnswers()
        var items = []
        store.getSnapshot().forEach(function (value) {
          if (value && (value.kind === 'approval' || value.kind === 'question' || value.kind === 'plan-review')) {
            items.push(topWindowItem(value))
          }
        })
        var body = JSON.stringify(items)
        if (body === lastPosted) return
        lastPosted = body
        try {
          fetch(TOPW_BASE + '/state', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: body,
            mode: 'cors',
          }).then(function (response) {
            if (!response.ok) {
              lastPosted = null
            } else {
              topWindowState.set(true)
            }
          }).catch(function () {
            lastPosted = null
            topWindowState.set(false)
          })
        } catch (failure) {
          lastPosted = null
          topWindowState.set(false)
        }
      }

      function applyAnswer(answer) {
        var target = null
        store.getSnapshot().forEach(function (value) {
          if (value && String(value.key) === String(answer.key)) target = value
        })
        if (!target) return
        try {
          if (answer.kind === 'approval') {
            if (target.kind !== 'approval' || target.answerable === false) return
            if (answer.outcome !== 'rejected' && answer.outcome !== 'allowed-once') return
            Promise.resolve(target.answer(answer.outcome === 'rejected' ? 'rejected' : 'allowed-once')).catch(function () {})
            return
          }
          if ((target.kind === 'question' || target.kind === 'plan-review') && answer.kind === 'question' && target.answerable !== false && Array.isArray(answer.answers)) {
            Promise.resolve(target.answer({ answers: answer.answers })).then(function () {
              try {
                if (typeof target.snapshot === 'function' && target.snapshot().channel === 'rpc' &&
                    typeof target.dismiss === 'function') {
                  Promise.resolve(target.dismiss()).catch(function () {})
                }
              } catch (failure) { /* noop */ }
            }).catch(function () {})
          }
        } catch (failure) { /* noop */ }
      }

      async function pollAnswers() {
        if (stopped || pendingRequest || !store.getSnapshot().size) return
        pendingRequest = new AbortController()
        var started = Date.now()
        try {
          var response = await fetch(TOPW_BASE + '/answers?wait=1&since=' + cursor, {
            mode: 'cors', signal: pendingRequest.signal,
          })
          if (!response.ok) return
          var data = await response.json()
          if (stopped || typeof data.seq !== 'number') return
          cursor = data.seq
          data.answers.forEach(applyAnswer)
        } catch (failure) {
          return // 定时器会重试
        } finally {
          pendingRequest = null
        }
        // 旧版桥会立即返回空列表，交给定时器重试，避免空转。
        if (data.answers.length || Date.now() - started >= 1000) pollAnswers()
      }

      ctx.effect(function () {
        var unsubscribe = store.subscribe(postState)
        postState()
        var media = window.matchMedia('(prefers-color-scheme: dark)')
        var observer = new MutationObserver(postTheme)
        observer.observe(document.documentElement, { attributes: true })
        if (document.body) observer.observe(document.body, { attributes: true })
        media.addEventListener('change', postTheme)
        postTheme()
        var timer = setInterval(function () {
          if (stopped) return
          postState()
          if (lastScheme === null) postTheme()
        }, 600)
        return function () {
          stopped = true
          if (pendingRequest) pendingRequest.abort()
          observer.disconnect()
          media.removeEventListener('change', postTheme)
          clearInterval(timer)
          try { unsubscribe() } catch (failure) { /* noop */ }
          try {
            fetch(TOPW_BASE + '/state', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: '[]',
              mode: 'cors',
              keepalive: true,
            }).catch(function () {})
          } catch (failure) { /* noop */ }
        }
      }, PLUGIN_ID + ': top window bridge')
    }

    function apply(ctx) {
      try {
        if (typeof document !== 'undefined' && document.head) {
          ctx.effect(installStyle, PLUGIN_ID + ': card stylesheet')
        }
      } catch (failure) {
        // 样式失败不应连累插件激活。
      }

      var t = function (key) { return zh[key] || key }
      try {
        if (ctx.locale && typeof ctx.locale.register === 'function') {
          ctx.effect(function () {
            var disposers = []
            disposers.push(ctx.locale.register(NS, 'zh', zh))
            disposers.push(ctx.locale.register(NS, 'en', en))
            return function () {
              for (var i = 0; i < disposers.length; i++) {
                try { disposers[i]() } catch (failure) { /* noop */ }
              }
            }
          }, PLUGIN_ID + ': dictionaries')
          if (typeof ctx.locale.bind === 'function') {
            var bound = ctx.locale.bind(NS)
            t = function (key) {
              var value
              try { value = bound(key) } catch (failure) { value = undefined }
              if (typeof value !== 'string' || value === '' || value === key) return zh[key] || key
              return value
            }
          }
        }
      } catch (failure) {
        // 没有 locale 服务时退回内置中文文案。
      }

      ctx.slots.inject('shell.overlay', function () {
        return ctx.slots.register({
          name: 'shell.overlay',
          id: PLUGIN_ID,
          order: 100,
          label: 'Pending requests',
        }, function OverlayEntry() {
          return h(Overlay, { store: ctx.uiSession.pendingInteractions, t: t })
        })
      })

      // ── 独立置顶小窗的桥：把待处理项推给宿主起的本地 HTTP 桥，并轮询小窗回传的答复 ──
      try { startTopWindowBridge(ctx) } catch (failure) { /* 桥不可用不影响页面内卡片 */ }

      if (DEMO) {
        ctx.effect(function () {
          var publish = ctx.uiSession.registerPendingInteraction(function () { return 0 })
          var remove = null
          try {
            var demo = {
              key: 'demo:question:' + String(Date.now()),
              kind: 'question',
              sessionId: 'demo-session',
              questions: [{
                id: 'demo-question',
                header: '演示',
                question: '这是一张演示卡片：右下角弹出、按钮直接生效、可收起成小胶囊。真实的审批和提问出现时，卡片会显示对应的内容和按钮。',
                options: [
                  { label: '看起来没问题', description: '单选点击后立即提交。' },
                  { label: '想改成居中模态框', description: '改一行样式即可。' },
                ],
                multiSelect: false,
              }],
              answer: function () {
                if (remove) { remove(); remove = null }
                return Promise.resolve()
              },
              dismiss: function () { return Promise.resolve() },
              snapshot: function () { return { channel: 'waterfall' } },
            }
            remove = publish(demo, function () { return Promise.resolve() })
          } catch (failure) {
            // 演示失败不影响真实能力。
          }
          return function () {
            if (remove) { remove(); remove = null }
          }
        }, PLUGIN_ID + ': demo interaction')
      }
    }

    return {
      inject: ['uiSession', 'slots', 'locale'],
      apply: apply,
    }
  },
})
