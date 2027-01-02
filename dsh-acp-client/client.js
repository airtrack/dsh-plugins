window.__ModuleLoader__.load({
  id: '@local/dsh-acp-client',
  factory(require) {
    const React = require('react')
    let Primitives = {}
    try {
      Primitives = require('@deepseek-ai/dsh-client-ui-primitives') ?? {}
    } catch {
      // Headless unit test harnesses may omit `@deepseek-ai/dsh-client-ui-primitives`.
    }
    const h = React.createElement
    const NS = 'acpClient'
    const CHAIN_SLOT = 'conversation.composer'
    const PICKER_SLOT = 'conversation.input.right'

    // ------------------------------------------------------------------ copy

    const en = {
      'picker.label': 'ACP agent',
      'picker.shortLabel': 'ACP',
      'picker.agentValue': 'ACP · {name}',
      'picker.menuTitle': 'Use an external ACP agent',
      'picker.menuHint': 'The agent runs in this workspace with its own tools and model. This choice is final after the first message.',
      'picker.empty': 'No ACP agents configured yet. Add one under Settings → ACP agents.',
      'picker.settings': 'Configure agents…',
      'picker.connecting': 'Connecting…',
      'picker.failed': 'Could not start the agent',
      'picker.blankOnly': 'An ACP agent can only be picked for a session that has not started yet.',
      'composer.placeholder': 'Message {name}…',
      'composer.connecting': 'Connecting to {name}…',
      'composer.ready': 'Ready',
      'composer.running': 'Working…',
      'composer.backgroundTask': 'Waiting on {title}',
      'composer.backgroundTasks': 'Waiting on {count} background tasks',
      'sidebar.running': 'ACP agent running',
      'sidebar.completed': 'ACP turn finished, not viewed',
      'composer.error': 'Agent error',
      'composer.send': 'Send',
      'composer.stop': 'Stop',
      'composer.stopping': 'Stopping…',
      'composer.stopTimeout': 'The stop request was sent, but the agent has not finished yet.',
      'composer.wait': 'Wait for this turn to finish before sending another message.',
      'composer.cancel': 'Cancel',
      'composer.logs': 'Logs',
      'composer.logsHint': 'Recent ACP requests and agent stderr. Copy this when reporting a problem.',
      'composer.model': 'Model',
      'composer.effort': 'Reasoning',
      'composer.mode': 'Mode',
      'composer.modeDefault': ' · default',
      'composer.modeSetDefault': 'Use “{name}” for new sessions',
      'composer.modeClearDefault': 'Clear default mode ({name})',
      'composer.option': 'Option',
      'composer.plan': 'Plan',
      'composer.commands': 'Commands',
      'composer.priorityHigh': 'High',
      'composer.priorityMedium': 'Medium',
      'composer.priorityLow': 'Low',
      'composer.permission': 'Permission requested',
      'composer.permissionHint': 'The agent wants to run {tool}.',
      'composer.allowOnce': 'Allow once',
      'composer.allowAlways': 'Always allow',
      'composer.reject': 'Reject',
      'composer.rejectAlways': 'Always reject',
      'composer.contextReset': 'The agent could not restore its earlier remote context, so a new remote session was started. The transcript above is preserved.',
      'composer.inputHint': 'Enter to send · Shift+Enter for a new line',
      'composer.empty': 'Type a message to start.',
      'composer.attachedTo': 'ACP agent',
      'composer.usage': '{used} / {size} context',
      'composer.on': 'On',
      'composer.off': 'Off',
      'composer.agentMenu': 'ACP agent',
      'composer.attachImage': 'Attach image',
      'composer.imagesUnsupported': 'This ACP agent does not support image input.',
      'composer.imageTypeUnsupported': 'Unsupported image format ({type}). Use PNG, JPEG, WebP, or GIF.',
      'composer.imageTooLarge': 'Image is too large (max {size}).',
      'composer.tooManyImages': 'At most {count} images can be attached per message.',
      'composer.imagesTooLarge': 'Attached images exceed the {size} per-message limit.',
      'composer.imageUploading': 'Uploading…',
      'composer.imageUploadFailed': 'Upload failed — click to retry',
      'composer.imageWaitUpload': 'Wait for images to finish uploading before sending.',
      'composer.imageFixFailed': 'Remove or retry failed images before sending.',
      'composer.imageRemove': 'Remove {name}',
      'composer.imageOpen': 'Preview {name}',
      'composer.imagePreview': 'Image preview',
      'composer.imageClosePreview': 'Close preview',
      'composer.imageDropTitle': 'Drop images to attach',
      'composer.imageDefaultName': 'Image',
      'tool.pending': 'pending',
      'tool.running': 'running',
      'tool.completed': 'done',
      'tool.failed': 'failed',
      'tool.show': 'Show details',
      'tool.hide': 'Hide details',
      'tool.copy': 'Copy',
      'tool.copied': 'Copied',
      'tool.inspect': 'Inspect',
      'tool.truncated': '… ({total} chars total)',
      'tool.collapse': 'Collapse',
      'tool.expand': 'Expand ({count} more lines)',
      'tool.code': 'Code',
      'tool.wrap': 'Wrap',
      'tool.unwrap': 'Unwrap',
      'settings.nav': 'ACP agents',
      'settings.title': 'ACP agents',
      'settings.intro': 'External coding agents that speak the Agent Client Protocol. Pick one in a new session’s composer; its process starts lazily and its models and tools come from the agent itself.',
      'settings.empty': 'No agents configured. Add one below, or start from an example.',
      'settings.add': 'Add agent',
      'settings.addExample': 'Add examples',
      'settings.save': 'Save',
      'settings.saved': 'Saved',
      'settings.saving': 'Saving…',
      'settings.test': 'Test',
      'settings.testing': 'Testing…',
      'settings.remove': 'Remove',
      'settings.name': 'Name',
      'settings.command': 'Command',
      'settings.args': 'Arguments, one per line',
      'settings.env': 'Environment (JSON object)',
      'settings.defaultMode': 'Default mode for new sessions',
      'settings.defaultModeAgent': 'Follow agent default',
      'settings.defaultModePlaceholder': 'Mode id (leave empty for agent default)',
      'settings.defaultModeCustom': '{id} (custom)',
      'settings.defaultModeHint': 'Applied automatically when attaching a new session. You can also set or clear it from the mode menu in any ACP session.',
      'settings.enabled': 'Enabled',
      'settings.configPath': 'Configuration file: {path}',
      'settings.help': 'The command runs from the harness process, so use an absolute path (or set PATH in the environment) when the app cannot see your shell tools. Agents that need a login usually read an API-key environment variable; put it here. Environment values are stored in the file above with owner-only permissions and are shown only in this editor.',
      'settings.example': 'Example',
      'settings.testOk': 'Started: {name} {version} (ACP {protocol})',
      'settings.testImageYes': ' · images',
      'settings.testImageNo': ' · text only',
      'settings.testFail': 'Test failed: {message}',
      'settings.loadFail': 'Could not load configuration: {message}',
      'settings.saveFail': 'Could not save: {message}',
      'settings.invalidEnv': 'Environment must be a JSON object of string values.',
      'settings.toolNote': 'Filesystem reads/writes requested by the agent are served inside the session workspace; terminal and elicitation capabilities are declined.',
      'settings.proxyNote': 'Agent processes start with http_proxy / https_proxy = http://127.0.0.1:58080. Add either key to an agent’s environment to override it.',
      'common.close': 'Close',
      'common.refresh': 'Refresh',
    }

    const zh = {
      'picker.label': 'ACP 外部 Agent',
      'picker.shortLabel': 'ACP',
      'picker.agentValue': 'ACP · {name}',
      'picker.menuTitle': '使用外部 ACP Agent',
      'picker.menuHint': '该 Agent 在此工作区运行，使用它自己的工具与模型。发送第一条消息后不能再切换。',
      'picker.empty': '还没有配置 ACP Agent。请在「设置 → ACP 外部 Agent」中添加。',
      'picker.settings': '配置 Agent…',
      'picker.connecting': '连接中…',
      'picker.failed': 'Agent 启动失败',
      'picker.blankOnly': '只有尚未开始的空白会话才能选择 ACP Agent。',
      'composer.placeholder': '给 {name} 发消息…',
      'composer.connecting': '正在连接 {name}…',
      'composer.ready': '就绪',
      'composer.running': '执行中…',
      'composer.backgroundTask': '等待后台任务：{title}',
      'composer.backgroundTasks': '等待 {count} 个后台任务',
      'sidebar.running': 'ACP 执行中',
      'sidebar.completed': 'ACP 本轮已完成，待查看',
      'composer.error': 'Agent 出错',
      'composer.send': '发送',
      'composer.stop': '停止',
      'composer.stopping': '正在停止…',
      'composer.stopTimeout': '已发送停止请求，但 Agent 还没有结束。',
      'composer.wait': '请等这一轮结束后再发送。',
      'composer.cancel': '取消',
      'composer.logs': '日志',
      'composer.logsHint': '最近的 ACP 请求与 Agent stderr。反馈问题时可以复制这段。',
      'composer.model': '模型',
      'composer.effort': '推理',
      'composer.mode': '模式',
      'composer.modeDefault': ' · 默认',
      'composer.modeSetDefault': '将“{name}”设为新建会话默认',
      'composer.modeClearDefault': '取消新建默认模式（{name}）',
      'composer.option': '选项',
      'composer.plan': '计划',
      'composer.commands': '命令',
      'composer.priorityHigh': '高',
      'composer.priorityMedium': '中',
      'composer.priorityLow': '低',
      'composer.permission': '需要授权',
      'composer.permissionHint': 'Agent 想要执行 {tool}。',
      'composer.allowOnce': '允许一次',
      'composer.allowAlways': '总是允许',
      'composer.reject': '拒绝',
      'composer.rejectAlways': '总是拒绝',
      'composer.contextReset': 'Agent 无法恢复之前的远端上下文，已新建远端会话。上面的记录仍然保留。',
      'composer.inputHint': 'Enter 发送 · Shift+Enter 换行',
      'composer.empty': '输入一条消息开始。',
      'composer.attachedTo': 'ACP Agent',
      'composer.usage': '{used} / {size} 上下文',
      'composer.on': '开',
      'composer.off': '关',
      'composer.agentMenu': 'ACP Agent',
      'composer.attachImage': '添加图片',
      'composer.imagesUnsupported': '当前 ACP Agent 不支持图片输入。',
      'composer.imageTypeUnsupported': '不支持的图片格式（{type}），请使用 PNG、JPEG、WebP 或 GIF。',
      'composer.imageTooLarge': '图片体积超出限制（最大 {size}）。',
      'composer.tooManyImages': '单条消息最多添加 {count} 张图片。',
      'composer.imagesTooLarge': '图片总大小超出单条消息限制（{size}）。',
      'composer.imageUploading': '上传中…',
      'composer.imageUploadFailed': '上传失败，点击重试',
      'composer.imageWaitUpload': '请等待图片上传完成后再发送。',
      'composer.imageFixFailed': '请先移除或重试上传失败的图片。',
      'composer.imageRemove': '移除 {name}',
      'composer.imageOpen': '预览 {name}',
      'composer.imagePreview': '图片预览',
      'composer.imageClosePreview': '关闭预览',
      'composer.imageDropTitle': '松开以添加图片',
      'composer.imageDefaultName': '图片',
      'tool.pending': '等待中',
      'tool.running': '执行中',
      'tool.completed': '完成',
      'tool.failed': '失败',
      'tool.show': '展开详情',
      'tool.hide': '收起详情',
      'tool.copy': '复制',
      'tool.copied': '已复制',
      'tool.inspect': '查看轨迹',
      'tool.truncated': '…（共 {total} 字符）',
      'tool.collapse': '收起',
      'tool.expand': '展开其余 {count} 行',
      'tool.code': '代码',
      'tool.wrap': '自动换行',
      'tool.unwrap': '取消换行',
      'settings.nav': 'ACP 外部 Agent',
      'settings.title': 'ACP 外部 Agent',
      'settings.intro': '支持 Agent Client Protocol 的外部编码 Agent。在新会话的输入框里选择后，它会在需要时启动，模型和工具都来自该 Agent 自身。',
      'settings.empty': '还没有配置 Agent。可以在下面添加，或从示例开始。',
      'settings.add': '添加 Agent',
      'settings.addExample': '添加示例',
      'settings.save': '保存',
      'settings.saved': '已保存',
      'settings.saving': '保存中…',
      'settings.test': '测试',
      'settings.testing': '测试中…',
      'settings.remove': '移除',
      'settings.name': '名称',
      'settings.command': '命令',
      'settings.args': '参数，每行一个',
      'settings.env': '环境变量（JSON 对象）',
      'settings.defaultMode': '新建会话默认模式',
      'settings.defaultModeAgent': '跟随 Agent 默认',
      'settings.defaultModePlaceholder': '模式 ID（留空则跟随 Agent 默认）',
      'settings.defaultModeCustom': '{id}（自定义）',
      'settings.defaultModeHint': '新建 ACP 会话时自动切换到该模式；也可以在任意 ACP 会话的模式菜单中一键设置或取消。',
      'settings.enabled': '启用',
      'settings.configPath': '配置文件：{path}',
      'settings.help': '命令由 Harness 进程执行，因此当应用看不到你的 shell 工具时请使用绝对路径（或在环境变量里补 PATH）。需要登录的 Agent 通常读取 API Key 环境变量，填在这里即可。环境变量保存在上面的文件中，仅所有者可读写，并且只在这个编辑器里显示。',
      'settings.example': '示例',
      'settings.testOk': '已启动：{name} {version}（ACP {protocol}）',
      'settings.testImageYes': ' · 支持图片',
      'settings.testImageNo': ' · 仅文本',
      'settings.testFail': '测试失败：{message}',
      'settings.loadFail': '读取配置失败：{message}',
      'settings.saveFail': '保存失败：{message}',
      'settings.invalidEnv': '环境变量必须是字符串键值组成的 JSON 对象。',
      'settings.toolNote': 'Agent 请求的文件读写会被限制在会话工作区内；终端与 elicitation 能力会被拒绝。',
      'settings.proxyNote': 'Agent 进程默认带 http_proxy / https_proxy = http://127.0.0.1:58080；在环境变量里填同名键即可覆盖。',
      'common.close': '关闭',
      'common.refresh': '刷新',
    }

    // ------------------------------------------------------------------ store

    const EMPTY_IMAGES = Object.freeze([])
    const DEFAULT_IMAGE_LIMITS = Object.freeze({
      maxImageBytes: 50 * 1024 * 1024,
      maxImagesPerMessage: 20,
      maxMessageImageBytes: 50 * 1024 * 1024,
      mediaTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    })

    function createPreviewUrl(file) {
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && file !== undefined && file !== null) {
        try { return URL.createObjectURL(file) } catch { /* headless test stub */ }
      }
      return ''
    }

    function revokePreviewUrl(url) {
      if (typeof url === 'string' && url.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try { URL.revokeObjectURL(url) } catch { /* ignore */ }
      }
    }

    function inferImageMediaType(file) {
      const declared = String(file?.type ?? '').split(';', 1)[0].trim().toLowerCase()
      if (declared === 'image/jpg') return 'image/jpeg'
      if (declared !== '') return declared
      const name = String(file?.name ?? '').toLowerCase()
      if (name.endsWith('.png')) return 'image/png'
      if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg'
      if (name.endsWith('.webp')) return 'image/webp'
      if (name.endsWith('.gif')) return 'image/gif'
      return ''
    }

    function formatSize(bytes) {
      if (typeof Primitives.fileSizeText === 'function') return Primitives.fileSizeText(bytes)
      const n = Number(bytes) || 0
      if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(n % (1024 * 1024) === 0 ? 0 : 1)} MB`
      if (n >= 1024) return `${Math.round(n / 1024)} KB`
      return `${n} B`
    }

    const store = {
      backends: [],
      sessions: new Map(),
      states: new Map(),
      // Drafts outlive the composer: a native approval takeover unmounts it.
      drafts: new Map(),
      draftImages: new Map(),
      version: 0,
      globalListeners: new Set(),
      sessionListeners: new Map(),
      chainRefresh: undefined,
      sessionsLoaded: false,
      lastSessionsError: undefined,
      sessionsInFlight: undefined,
      // Latest host running bit per Session, used to detect a real
      // running -> idle transition instead of a page-load baseline.
      observedRunning: new Map(),
      // The ACP composer is mounted only while the Session is selected.
      activeSessionId: undefined,
      // Any Session currently showing in the native composer (e.g. BackendPicker).
      viewedSessionId: undefined,

      subscribe(listener) {
        this.globalListeners.add(listener)
        return () => { this.globalListeners.delete(listener) }
      },
      subscribeSession(sessionId, listener) {
        let set = this.sessionListeners.get(sessionId)
        if (set === undefined) {
          set = new Set()
          this.sessionListeners.set(sessionId, set)
        }
        set.add(listener)
        return () => {
          set.delete(listener)
          if (set.size === 0) this.sessionListeners.delete(sessionId)
        }
      },
      bump() {
        this.version += 1
        for (const listener of [...this.globalListeners]) {
          try { listener() } catch { /* a render listener must not break the store */ }
        }
      },
      bumpSession(sessionId) {
        const set = this.sessionListeners.get(sessionId)
        if (set === undefined) return
        for (const listener of [...set]) {
          try { listener() } catch { /* ignore */ }
        }
      },
      isAttached(sessionId) {
        return this.sessions.has(sessionId)
      },
      runningOf(sessionId) {
        return this.sessions.get(sessionId)?.running === true
      },
      completedOf(sessionId) {
        return this.sessions.get(sessionId)?.completed === true
      },
      setActiveSession(sessionId) {
        this.activeSessionId = sessionId
        const entry = this.sessions.get(sessionId)
        if (entry?.completed !== true) return
        entry.completed = false
        this.bump()
      },
      clearActiveSession(sessionId) {
        if (this.activeSessionId === sessionId) this.activeSessionId = undefined
      },
      setViewedSession(sessionId) {
        this.viewedSessionId = sessionId
      },
      clearViewedSession(sessionId) {
        if (this.viewedSessionId === sessionId) this.viewedSessionId = undefined
      },
      /**
       * Observe a host running bit. A completion is unread only when this
       * client saw the turn actually running, the turn ended as completed,
       * and the Session is not the selected one.
       */
      setSessionRunning(sessionId, running, lastTurn) {
        const entry = this.sessions.get(sessionId)
        const previous = this.observedRunning.get(sessionId)
        this.observedRunning.set(sessionId, running)
        if (entry === undefined) return
        let changed = false
        if (entry.running !== running) {
          entry.running = running
          changed = true
        }
        if (running === true) {
          if (entry.completed === true) {
            entry.completed = false
            changed = true
          }
        } else if (previous === true
          && this.activeSessionId !== sessionId
          && lastTurn?.reason === 'completed'
          && entry.completed !== true) {
          entry.completed = true
          changed = true
        }
        if (!changed) return
        this.bump()
      },
      draftOf(sessionId) {
        return this.drafts.get(sessionId) ?? ''
      },
      rememberDraft(sessionId, text) {
        if (text === '') this.drafts.delete(sessionId)
        else this.drafts.set(sessionId, text)
      },
      draftImagesOf(sessionId) {
        return this.draftImages.get(sessionId) ?? EMPTY_IMAGES
      },
      setDraftImages(sessionId, nextOrUpdater) {
        const current = this.draftImages.get(sessionId) ?? EMPTY_IMAGES
        const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(current) : nextOrUpdater
        if (!Array.isArray(next) || next.length === 0) this.draftImages.delete(sessionId)
        else this.draftImages.set(sessionId, next)
        this.bumpSession(sessionId)
        return next
      },
      stateOf(sessionId) {
        return this.states.get(sessionId)
      },
      async refreshSessions() {
        if (this.sessionsInFlight !== undefined) return this.sessionsInFlight
        const run = (async () => {
          try {
            const payload = await api('/sessions')
            this.backends = Array.isArray(payload.backends) ? payload.backends : []
            const backendDefaults = new Map(this.backends.map(entry => [entry.id, entry.defaultMode ?? null]))
            for (const [id, cached] of this.states) {
              if (cached?.backendId === undefined || !backendDefaults.has(cached.backendId)) continue
              const nextDefault = backendDefaults.get(cached.backendId)
              if ((cached.defaultMode ?? null) !== nextDefault) {
                this.states.set(id, { ...cached, defaultMode: nextDefault })
                this.bumpSession(id)
              }
            }
            this.sessionsLoaded = true
            this.lastSessionsError = undefined
            const previous = this.sessions
            const next = new Map()
            for (const [id, entry] of Object.entries(payload.sessions ?? {})) {
              const live = this.states.get(id)
              const isActive = id === this.activeSessionId
              // Only the mounted session drives live /state polling; once
              // deselected, its cached `states` entry stops updating, so the
              // server roster's `running` bit is authoritative off-screen.
              const running = entry.running === true || (isActive && live?.running === true)
              if (!isActive && live !== undefined && live.running === true && running !== true) {
                this.states.set(id, {
                  ...live,
                  running: false,
                  status: entry.status ?? (entry.lastTurn?.reason === 'error' ? 'error' : 'idle'),
                  ...(entry.lastTurn === undefined ? {} : { lastTurn: entry.lastTurn }),
                })
                this.bumpSession(id)
              }
              next.set(id, {
                ...entry,
                running,
                completed: previous.get(id)?.completed === true,
              })
            }
            this.sessions = next
            for (const [id, entry] of next) {
              this.setSessionRunning(id, entry.running === true, entry.lastTurn)
            }
            for (const id of [...this.observedRunning.keys()]) {
              if (!next.has(id)) this.observedRunning.delete(id)
            }
            const sigOf = (entry) => entry === undefined ? '' : `${entry.backendId ?? ''}:${entry.backendName ?? ''}`
            const focusId = this.activeSessionId ?? this.viewedSessionId
            // Only re-elect `conversation.composer` when the currently visible session
            // changes ACP attachment/backend, so background turns never unmount the active composer.
            const changed = focusId !== undefined
              ? sigOf(previous.get(focusId)) !== sigOf(next.get(focusId))
              : (previous.size === 0 && next.size > 0)
            this.bump()
            if (changed) this.chainRefresh?.()
            return payload
          } catch (error) {
            this.lastSessionsError = error?.message ?? String(error)
            throw error
          }
        })()
        let tracked
        tracked = run.finally(() => {
          if (this.sessionsInFlight === tracked) this.sessionsInFlight = undefined
        })
        this.sessionsInFlight = tracked
        return tracked
      },
      async refreshState(sessionId) {
        if (sessionId === undefined || sessionId === '') return undefined
        try {
          const payload = await api(`/state?sessionId=${encodeURIComponent(sessionId)}`)
          const state = payload.state
          const previous = this.states.get(sessionId)
          const previousKey = previous === undefined ? '' : JSON.stringify({ ...previous, stderrTail: undefined })
          const nextKey = JSON.stringify({ ...state, stderrTail: undefined })
          if (previousKey !== nextKey || previous === undefined) {
            this.states.set(sessionId, state)
            this.bumpSession(sessionId)
          }
          if ((state?.attached === true && !this.sessions.has(sessionId))
            || (state?.attached === false && this.sessions.has(sessionId))) {
            void this.refreshSessions().catch(() => {})
          }
          this.setSessionRunning(sessionId, state?.running === true, state?.lastTurn)
          return state
        } catch (error) {
          const previous = this.states.get(sessionId)
          const roster = this.sessions.get(sessionId)
          const fallback = previous ?? {
            attached: true,
            sessionId,
            ...(roster === undefined ? {} : {
              backendId: roster.backendId,
              backendName: roster.backendName,
              modelLabel: roster.model ?? null,
            }),
          }
          if (previous === undefined || previous.__error !== error.message) {
            this.states.set(sessionId, { ...fallback, __error: error.message })
            this.bumpSession(sessionId)
          }
          return this.states.get(sessionId)
        }
      },
      setState(sessionId, state) {
        this.states.set(sessionId, state)
        this.bumpSession(sessionId)
        this.setSessionRunning(sessionId, state?.running === true, state?.lastTurn)
      },
      async attach(sessionId, backendId) {
        const payload = await api('/attach', { method: 'POST', body: { sessionId, backendId } })
        this.states.set(sessionId, payload.state)
        await this.refreshSessions()
        this.bumpSession(sessionId)
        return payload.state
      },
      async uploadImage(sessionId, file, { mediaType, name } = {}) {
        const params = new URLSearchParams({
          sessionId: String(sessionId),
          mediaType: String(mediaType ?? ''),
        })
        if (typeof name === 'string' && name.trim() !== '') params.set('name', name.trim())
        const response = await fetch(apiUrl(`/images?${params.toString()}`), {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/octet-stream' },
          body: file,
        })
        let payload
        try {
          payload = await response.json()
        } catch {
          payload = undefined
        }
        if (!response.ok || payload?.ok === false) {
          const message = payload?.error?.message ?? `ACP image upload failed (${response.status})`
          const error = new Error(message)
          error.code = payload?.error?.code
          throw error
        }
        return payload
      },
      async deleteStagedImage(sessionId, receiptId) {
        if (typeof receiptId !== 'string' || receiptId === '') return
        await api('/images/delete', { method: 'POST', body: { sessionId, receiptId } }).catch(() => {})
      },
      async prompt(sessionId, text, images) {
        const body = Array.isArray(images) && images.length > 0
          ? { sessionId, text, images: images.map(entry => ({ receiptId: entry.receiptId })) }
          : { sessionId, text }
        await api('/prompt', { method: 'POST', body })
        this.setSessionRunning(sessionId, true)
        await this.refreshState(sessionId)
      },
      async cancel(sessionId) {
        await api('/cancel', { method: 'POST', body: { sessionId } })
        await this.refreshState(sessionId)
      },
      async setConfigOption(sessionId, configId, value) {
        const payload = await api('/config-option', { method: 'POST', body: { sessionId, configId, value } })
        const state = this.states.get(sessionId)
        if (state !== undefined) {
          this.setState(sessionId, {
            ...state,
            configOptions: payload.configOptions,
            ...(payload.modes === undefined ? {} : { modes: payload.modes }),
            ...(payload.currentModeId === undefined ? {} : { currentModeId: payload.currentModeId }),
          })
        }
        return payload
      },
      async setMode(sessionId, modeId) {
        const payload = await api('/mode', { method: 'POST', body: { sessionId, modeId } })
        const state = this.states.get(sessionId)
        if (state !== undefined) {
          this.setState(sessionId, {
            ...state,
            modes: payload.modes ?? state.modes,
            currentModeId: payload.currentModeId ?? modeId,
          })
        }
        return payload
      },
      async setDefaultMode(backendId, modeId) {
        const payload = await api('/default-mode', { method: 'POST', body: { backendId, modeId } })
        const nextDefault = payload.defaultMode ?? null
        let backendsChanged = false
        this.backends = this.backends.map(entry => {
          if (entry.id !== backendId) return entry
          if ((entry.defaultMode ?? null) === nextDefault) return entry
          backendsChanged = true
          const updated = { ...entry }
          if (nextDefault === null) delete updated.defaultMode
          else updated.defaultMode = nextDefault
          return updated
        })
        for (const [id, state] of this.states) {
          if (state?.backendId !== backendId) continue
          if ((state.defaultMode ?? null) === nextDefault) continue
          this.states.set(id, { ...state, defaultMode: nextDefault })
          this.bumpSession(id)
        }
        if (backendsChanged) this.bump()
        return payload
      },
      async answerPermission(sessionId, permissionId, optionId) {
        await api('/permission', { method: 'POST', body: { sessionId, permissionId, optionId } })
        await this.refreshState(sessionId)
      },
    }

    /** Resolve the host plugin route base, honoring subpath deployments (`<base>` or `__DSH_BASE_PATH__`). */
    function apiUrl(path) {
      const configured = typeof window !== 'undefined' ? window.__DSH_BASE_PATH__ : undefined
      if (typeof configured === 'string' && configured !== '' && configured !== '/') {
        const trimmed = configured.replace(/\/+$/u, '')
        return `${trimmed}/plugin-acp${path}`
      }
      const baseHref = typeof document !== 'undefined'
        ? document.querySelector?.('base')?.getAttribute?.('href')
        : undefined
      if (typeof baseHref === 'string' && baseHref !== '' && baseHref !== '/') {
        const normalized = baseHref.endsWith('/') ? baseHref : `${baseHref}/`
        return `${normalized.replace(/\/+$/u, '')}/plugin-acp${path}`
      }
      return `/plugin-acp${path}`
    }

    /** Same-origin JSON call against the host half. */
    async function api(path, { method = 'GET', body } = {}) {
      const response = await fetch(apiUrl(path), {
        method,
        credentials: 'same-origin',
        ...(body === undefined ? {} : {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      })
      let payload
      try {
        payload = await response.json()
      } catch {
        payload = undefined
      }
      if (!response.ok || payload?.ok === false) {
        const message = payload?.error?.message ?? `ACP request failed (${response.status})`
        const error = new Error(message)
        error.code = payload?.error?.code
        throw error
      }
      return payload
    }

    // ------------------------------------------------------------------ styles

    const CSS = `
/* Composer seat and card mirror the resident composer (ui-conversation
   InputBar.module.css) so an ACP session reads as the same chrome. */
.acp-root { color: var(--dsw-alias-label-primary, inherit); font: inherit; }
.acp-slot { display: flex; flex-direction: column; align-items: center; padding: 0 var(--dsh-composer-side-clearance, 16px) 4px; }
.acp-card {
  box-sizing: border-box; position: relative; display: flex; flex-direction: column; gap: 12px;
  width: 100%; min-width: 0; max-width: var(--dsh-composer-card-max-width, 912px); padding-top: 8px; border: 0;
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l2, rgba(128,128,128,.28));
  border-radius: var(--dsw-radius-panel, 20px);
  background: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-1, #1b1b1f));
  box-shadow: var(--dsw-elevation-soft, var(--dsw-shadow-lv2, 0 1px 2px rgba(0,0,0,.06)));
  font-size: var(--dsh-content-font-size, 14px);
  line-height: calc(24px + var(--dsh-content-font-delta, 0px));
  /* The toolbar collapses by the card's own width, like the resident
     composer's control row, so a narrow page keeps one control line. */
  container-type: inline-size;
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2, rgba(128,128,128,.35));
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2, rgba(128,128,128,.5));
}
.acp-card[data-drag-over="true"] {
  box-shadow: 0 0 0 1.5px var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary, #4d8dff)), var(--dsw-elevation-soft, var(--dsw-shadow-lv2, 0 1px 2px rgba(0,0,0,.06)));
}
.acp-drop-hint {
  position: absolute; inset: 4px; z-index: 4; display: grid; place-items: center;
  border-radius: calc(var(--dsw-radius-panel, 20px) - 4px);
  background: color-mix(in srgb, var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-1, #1b1b1f)) 88%, var(--dsw-alias-brand-primary, #4d8dff));
  color: var(--dsw-alias-label-primary, inherit); font-size: 13px; font-weight: 500;
  pointer-events: none;
}
/* Draft image preview rail inside the composer card, mirroring ComposerAttachments.module.css. */
.acp-image-rail {
  display: flex; align-items: center; gap: 8px; min-width: 0; padding: 2px 12px 0;
  margin-bottom: -6px; overflow-x: auto;
}
.acp-image-item { position: relative; flex: none; width: 64px; height: 64px; }
.acp-image-thumb {
  display: block; width: 64px; height: 64px; padding: 0; overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l2-darkmode-thin, var(--dsw-alias-border-l2, rgba(128,128,128,.3)));
  border-radius: var(--dsw-radius-xl, 14px);
  background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,.12));
  cursor: zoom-in;
}
.acp-image-thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
.acp-image-thumb[data-failed="true"] {
  border-color: var(--dsw-alias-state-error-primary, #e5544b); cursor: pointer;
}
.acp-image-thumb[data-failed="true"] img { opacity: .4; }
.acp-image-thumb[data-refused="true"] { cursor: default; }
.acp-image-fail-glyph {
  position: absolute; inset: 0; display: grid; place-items: center;
  color: var(--dsw-alias-state-error-primary, #e5544b); pointer-events: none;
}
.acp-image-progress {
  position: absolute; right: 8px; bottom: 6px; left: 8px; height: 2px; overflow: hidden;
  border-radius: 1px; background: var(--dsw-specific-file-upload-track, rgba(128,128,128,.35));
  pointer-events: none;
}
.acp-image-progress-bar {
  display: block; width: 35%; height: 100%; border-radius: inherit;
  background: var(--dsw-alias-brand-primary, #4d8dff);
  animation: acp-upload-slide 1.2s ease-in-out infinite alternate;
}
@keyframes acp-upload-slide { from { transform: translateX(-70%); } to { transform: translateX(220%); } }
.acp-image-remove {
  position: absolute; top: 4px; right: 4px; z-index: 1; display: grid; place-items: center;
  width: 18px; height: 18px; padding: 0; border: none; border-radius: 50%; corner-shape: round;
  background: var(--dsw-alias-button-contrast-fill, rgba(0,0,0,.72));
  color: var(--dsw-alias-label-primary-inverted, #fff); cursor: pointer;
  opacity: 0; transition: opacity 150ms ease;
}
.acp-image-remove:focus-visible { opacity: 1; }
@media (hover: hover) { .acp-image-item:hover .acp-image-remove { opacity: 1; } }
@media (hover: none), (pointer: coarse) { .acp-image-remove { opacity: 1; } }
.acp-file-input { display: none; }
.acp-lightbox-fallback {
  position: fixed; inset: 0; z-index: 2000; display: grid; place-items: center; padding: 24px;
  background: rgba(0,0,0,.78);
}
.acp-lightbox-fallback img { max-width: 92vw; max-height: 88vh; border-radius: 8px; }
.acp-tool-images { display: flex; flex-direction: column; gap: 4px; }
/* Touch screens: a focused text field under 16px makes iOS Safari zoom the
   page, and the card's 14px default sits below that line. The native InputBar
   raises its own card under the same query, so mirror it; a larger Settings
   font preference still wins. */
@media (pointer: coarse) {
  .acp-card { font-size: max(16px, var(--dsh-content-font-size, 14px)); }
}
/* Banner above the card, on the resident composer's notice geometry. */
.acp-banner {
  width: 100%; max-width: var(--dsh-composer-card-max-width, 912px); box-sizing: border-box;
  margin-bottom: 6px; padding: 4px 8px; border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,.12));
  color: var(--dsw-alias-label-secondary, inherit);
  font-size: 12px; line-height: 18px;
}
.acp-banner[data-tone="warn"] {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d9a03a) 12%, transparent);
  color: var(--dsw-alias-state-warn-primary, #d9a03a);
}
.acp-banner[data-tone="error"] {
  background: var(--dsw-alias-interactive-bg-hover-danger, color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5544b) 12%, transparent));
  color: var(--dsw-alias-state-error-primary, #e5544b); white-space: pre-wrap;
}
.acp-banner pre {
  margin: 6px 0 0; max-height: 220px; overflow: auto; white-space: pre-wrap; word-break: break-word;
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace); font-size: 11.5px; line-height: 1.5;
}
/* Draft surface: .scroll caps and scrolls, the textarea grows with its text. */
.acp-scroll { max-height: var(--dsh-composer-text-max-height, 336px); overflow-y: auto; margin-right: 4px; }
.acp-textarea {
  display: block; box-sizing: border-box; width: 100%; min-height: 36px; resize: none;
  padding: 4px 8px 0 14px; border: 0; outline: none; background: transparent;
  font-family: var(--dsw-font-family, inherit); font-size: inherit; line-height: inherit;
  color: var(--dsw-alias-label-primary, inherit);
  caret-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary, #4d8dff));
  overflow-y: hidden;
}
.acp-textarea::placeholder { color: var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary, inherit)); }
.acp-textarea:disabled { color: var(--dsw-alias-label-tertiary, inherit); cursor: not-allowed; }
/* Tool row: 28px/32px controls matching resident InputBar geometry. */
.acp-bar {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 12px; padding: 2px 8px 6px; min-width: 0;
}
/* Left seats mirror the resident InputBar: the + circle and the mode select
   read as the same controls as attachment and the permission preset. */
.acp-tools { display: flex; align-items: center; gap: 12px; min-width: 0; }
.acp-bar > .acp-trailing { margin-left: auto; }
.acp-trailing { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; flex: none; min-width: 0; max-width: 100%; }
.acp-add {
  display: grid; place-items: center; flex: none; width: 32px; height: 32px;
  padding: 0; border: none; border-radius: 999px;
  /* Full-round shapes opt out of the theme's superellipse corners
     (ui-theme corner-shape.css); without this a pill radius reads as a
     squircle, not a circle. */
  corner-shape: round;
  background: var(--dsw-specific-selector, var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,.12)));
  color: var(--dsw-alias-label-primary, inherit); cursor: pointer;
}
@media (hover: hover) {
  .acp-add:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover-solid, var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,.18)));
  }
}
.acp-add:focus-visible { box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4d8dff)); }
.acp-add:disabled { opacity: .5; cursor: default; }
.acp-chip.acp-chip-mode { font-weight: 500; }
.acp-chip {
  display: flex; align-items: center; gap: 4px; min-width: 0; max-width: 220px; height: 28px;
  padding: 0 4px 0 8px; border: 0; border-radius: var(--dsw-radius-sm, 8px); outline: none;
  background: transparent; color: var(--dsw-alias-label-secondary, inherit);
  font: inherit; font-size: 13px; line-height: 20px; font-weight: 400; white-space: nowrap; cursor: pointer;
}
.acp-chip-agent { gap: 6px; max-width: 240px; }
.acp-chip:focus-visible { box-shadow: 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4d8dff)); }
@media (hover: hover) { .acp-chip:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,.12)); } }
.acp-chip:disabled { color: var(--dsw-alias-label-dimmed, var(--dsw-alias-label-tertiary, inherit)); cursor: default; }
.acp-chip[data-static="true"] { cursor: default; }
.acp-chip-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.acp-chip-caption { flex: none; color: var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary, inherit)); }
.acp-chip-icon { display: none; flex: none; }
.acp-chip-picker-short { display: none; }
/* Narrow card (mobile web, side panels): the resident composer collapses its
   mode/model triggers to icons; the ACP toolbar does the same so the row stays
   one line instead of stacking chips. */
@container (max-width: 700px) {
  .acp-bar, .acp-tools, .acp-trailing { gap: 8px; }
  .acp-chip { max-width: 160px; }
  .acp-chip-caption { display: none; }
  .acp-chip-agent {
    width: 28px; height: 28px; padding: 0; justify-content: center; border-radius: 999px;
    corner-shape: round;
    background: var(--dsw-specific-selector, var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,.12)));
  }
  .acp-chip-agent .acp-chip-label,
  .acp-chip-agent .acp-chevron { display: none; }
}
@container (max-width: 560px) {
  .acp-chip-config .acp-chip-label { display: none; }
  .acp-chip-config .acp-chip-icon { display: inline-flex; }
  .acp-chip-config { max-width: none; }
  /* Blank-session picker inside the native InputBar .row: shorten to "ACP"
     so the trailing group stays on one line with the native controls. */
  .acp-chip-picker { padding: 0 4px 0 6px; }
  .acp-chip-picker-full { display: none; }
  .acp-chip-picker-short { display: inline; }
}
@container (max-width: 620px) {
  .acp-chip-mode .acp-chip-label { display: none; }
  .acp-chip-mode .acp-chip-icon { display: inline-flex; }
  .acp-chip-mode { max-width: none; }
}
@container (max-width: 340px) {
  .acp-bar, .acp-tools, .acp-trailing { gap: 6px; }
  .acp-chip-plan { display: none; }
}
.acp-send {
  display: grid; place-items: center; flex: none; width: 32px; height: 32px; border: 0;
  border-radius: 999px; background: var(--dsw-alias-button-info-fill, var(--dsw-alias-brand-primary, #4d8dff));
  corner-shape: round;
  color: var(--dsw-alias-label-on-color, #fff); cursor: pointer; transition: background-color 100ms ease;
}
@media (hover: hover) { .acp-send:hover:not(:disabled) { background: var(--dsw-alias-button-info-hover, var(--dsw-alias-brand-primary, #4d8dff)); } }
.acp-send:disabled { opacity: .4; cursor: default; }
.acp-send[data-sending="true"]:disabled { opacity: 1; cursor: progress; }
.acp-spin { animation: acp-sending 800ms linear infinite; }
@keyframes acp-sending { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .acp-spin { animation-duration: 2400ms; } }
/* Status strip below the card: the resident composer's dock geometry. */
.acp-dock {
  display: flex; align-items: center; justify-content: center; gap: 12px; max-width: 100%;
  padding-top: 4px; min-height: calc(22px + var(--dsh-content-font-delta-secondary, 0px));
}
.acp-status {
  display: inline-flex; align-items: center; gap: 6px; flex: none; padding: 1px 8px;
  border-radius: var(--dsw-radius-sm, 8px); color: var(--dsw-alias-label-tertiary, inherit);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px)); white-space: nowrap;
}
.acp-status[data-tone="error"] { color: var(--dsw-alias-state-error-primary, #e5544b); }
.acp-meter {
  display: inline-flex; align-items: center; gap: 6px; flex: none; padding: 1px 8px; border: 0;
  border-radius: var(--dsw-radius-sm, 8px); background: transparent;
  color: var(--dsw-alias-label-tertiary, inherit); font: inherit;
  font-size: var(--dsh-content-font-size-secondary, 13px); font-variant-numeric: tabular-nums;
  line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px)); white-space: nowrap; cursor: default;
}
.acp-meter-track { fill: none; stroke: var(--dsw-alias-border-l3, rgba(128,128,128,.3)); stroke-width: 2; }
.acp-meter-fill { fill: none; stroke: var(--dsw-alias-label-tertiary, #888); stroke-width: 2; stroke-linecap: round; }
.acp-dot { width: 6px; height: 6px; border-radius: 50%; corner-shape: round; background: var(--dsw-alias-label-dimmed, var(--dsw-alias-label-tertiary, #888)); flex: none; }
.acp-dot[data-state="busy"] { background: var(--dsw-alias-state-business-primary, #4d8dff); animation: acp-pulse 1s ease-in-out infinite alternate; }
.acp-dot[data-state="running"] { background: var(--dsw-alias-state-success-primary, #35c27a); }
.acp-dot[data-state="completed"] { background: var(--dsw-alias-state-success-primary, #35c27a); }
.acp-dot[data-state="error"] { background: var(--dsw-alias-state-error-primary, #e5544b); }
.acp-dot[data-state="connecting"] { background: var(--dsw-alias-state-warn-primary, #d9a03a); }
.acp-sidebar-dot-wrap { display: inline-flex; align-items: center; justify-content: center; flex: none; }
.acp-sidebar-dot { display: block; flex: none; }
@keyframes acp-pulse { from { opacity: .35; } to { opacity: 1; } }
.acp-spacer { flex: 1 1 auto; }
.acp-chevron { flex: none; color: var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary, inherit)); transition: transform 120ms ease; }
.acp-chevron[data-open="true"] { transform: rotate(180deg); }
.acp-permission {
  display: flex; flex-direction: column; width: 100%; max-width: var(--dsh-composer-card-max-width, 912px);
  overflow: hidden; box-sizing: border-box; margin: 0 0 8px;
  border: 1px solid var(--dsw-alias-state-warn-secondary, rgba(217,160,58,.5));
  border-radius: var(--dsw-radius-xl, 16px);
  background: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-1, #1b1b1f));
  box-shadow: var(--dsw-shadow-lv2, 0 1px 2px rgba(0,0,0,.06));
}
.acp-permission-strip {
  display: flex; align-items: center; gap: 8px; padding: 10px 16px;
  background: var(--dsw-alias-state-warn-tertiary, color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d9a03a) 12%, transparent));
  color: var(--dsw-alias-state-warn-primary, #d9a03a); font-size: 13px; line-height: 18px; font-weight: 500;
}
.acp-permission-body {
  display: flex; flex-direction: column; gap: 6px; box-sizing: border-box;
  max-height: var(--dsh-composer-text-max-height, 336px); overflow-y: auto; padding: 12px 16px 0;
}
.acp-permission-body:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4d8dff));
  outline-offset: -2px;
}
.acp-permission-headline {
  color: var(--dsw-alias-label-primary, inherit); font-size: 15px; font-weight: 500;
  line-height: 24px; word-break: break-word;
}
.acp-permission-command {
  color: var(--dsw-alias-label-tertiary, inherit);
  font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 13px; line-height: 20px; word-break: break-all;
}
.acp-permission-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: wrap; padding: 14px 16px; }
@media (hover: hover) {
  .acp-permission .acp-button-reject:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover-danger, rgba(229,84,75,.12));
    color: var(--dsw-alias-state-error-primary, #e5544b);
    --dsh-button-outline-color: transparent;
  }
}
.acp-button {
  box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  height: 28px; padding: 0 10px; border: none; border-radius: var(--dsw-radius-sm, 8px);
  background: transparent; color: var(--dsw-alias-label-primary, inherit);
  font: inherit; font-size: 12px; line-height: 18px; cursor: pointer;
}
.acp-button[data-variant="primary"] { background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #4d8dff)); color: var(--dsw-alias-label-primary-foreground, #fff); }
@media (hover: hover) { .acp-button[data-variant="primary"]:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover, var(--dsw-alias-brand-primary, #4d8dff)); } }
.acp-button[data-variant="outline"] { box-shadow: inset 0 0 0 .5px var(--dsw-alias-border-l3, rgba(128,128,128,.35)); }
@media (hover: hover) {
  .acp-button[data-variant="outline"]:hover:not(:disabled),
  .acp-button[data-variant="ghost"]:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,.12)); }
}
.acp-button:disabled { opacity: .4; cursor: not-allowed; }
/* Settings rows keep the outlined look for their action buttons. */
.acp-actions > .acp-button, .acp-button[data-kind] { box-shadow: inset 0 0 0 .5px var(--dsw-alias-border-l3, rgba(128,128,128,.35)); }
@media (hover: hover) {
  .acp-actions > .acp-button:hover:not(:disabled),
  .acp-button[data-kind]:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,.12)); }
}
.acp-button[data-kind="reject"], .acp-button-reject { color: var(--dsw-alias-state-error-primary, #e5544b); }
/* Menu surface matches the resident Menu primitive card. */
.acp-menu {
  position: absolute; z-index: 1100; box-sizing: border-box; display: flex; flex-direction: column;
  min-width: min(240px, calc(100vw - 24px)); max-width: min(420px, calc(100vw - 24px));
  max-height: min(360px, calc(100dvh - 96px)); overflow-y: auto; padding: 4px; border: 0;
  border-radius: var(--dsw-radius-lg, 12px);
  background: var(--dsw-specific-menu, var(--dsw-alias-bg-overlay, #202024));
  backdrop-filter: var(--dsw-menu-backdrop-filter, none);
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1, rgba(128,128,128,.2));
  box-shadow: var(--dsw-elevation-prominent, 0 10px 30px rgba(0,0,0,.25));
  color: var(--dsw-alias-label-primary, inherit);
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2, rgba(128,128,128,.35));
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2, rgba(128,128,128,.5));
}
.acp-menu[data-align="left"] { left: 0; bottom: calc(100% + 8px); }
.acp-menu[data-align="right"] { right: 0; bottom: calc(100% + 8px); }
.acp-menu-title { padding: 6px 8px; color: var(--dsw-alias-label-tertiary, inherit); font-size: 12px; line-height: 18px; }
.acp-menu-hint { padding: 0 8px 6px; color: var(--dsw-alias-label-tertiary, inherit); font-size: 12px; line-height: 18px; }
.acp-menu-item {
  display: flex; flex: none; align-items: center; gap: 8px; width: 100%; box-sizing: border-box;
  min-height: 32px; padding: 6px 8px; border: 0; border-radius: var(--dsw-radius-sm, 8px);
  background: transparent; color: inherit; font: inherit; font-size: 13px; line-height: 20px;
  text-align: left; cursor: pointer;
}
/* The command list is the only menu with multi-line rows; give it a readable
   width instead of the 240px chip menu default. */
.acp-menu-commands {
  width: min(400px, calc(100vw - 24px));
  min-width: min(300px, calc(100vw - 24px));
  max-width: min(400px, calc(100vw - 24px));
  max-height: min(420px, calc(100dvh - 96px));
}
@media (hover: hover) { .acp-menu-item:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,.14)); } }
.acp-menu-item[data-active="true"] { background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,.14)); }
.acp-menu-item[data-danger="true"] { color: var(--dsw-alias-state-error-primary, #e5544b); }
@media (hover: hover) { .acp-menu-item[data-danger="true"]:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-danger, rgba(229,84,75,.12)); } }
.acp-menu-item:disabled { opacity: .5; cursor: default; }
.acp-menu-check { flex: none; margin-left: auto; color: var(--dsw-alias-label-primary, inherit); }
.acp-menu-group { padding: 6px 8px 2px; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary, inherit); }
.acp-menu-sep { height: 1px; margin: 4px 6px; background: var(--dsw-alias-border-l1, rgba(128,128,128,.2)); }
.acp-menu-error { padding: 6px 8px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-error-primary, #e5544b); white-space: pre-wrap; }
.acp-anchor { position: relative; display: inline-flex; min-width: 0; }
.acp-plan-row {
  display: flex; align-items: flex-start; gap: 8px; padding: 6px 8px;
  color: var(--dsw-alias-label-secondary, inherit); font-size: 13px; line-height: 18px;
}
.acp-plan-status { flex: none; width: 14px; text-align: center; color: var(--dsw-alias-label-tertiary, inherit); }
.acp-plan-status[data-status="completed"] { color: var(--dsw-alias-state-success-primary, #35c27a); }
.acp-plan-status[data-status="in_progress"] { color: var(--dsw-alias-state-business-primary, #4d8dff); }
.acp-plan-text { min-width: 0; white-space: normal; overflow-wrap: anywhere; }
.acp-plan-priority { flex: none; margin-left: auto; font-size: 11px; line-height: 18px; color: var(--dsw-alias-label-tertiary, inherit); }
.acp-command-wrap { display: flex; flex-direction: column; gap: 2px; min-width: 0; white-space: normal; }
.acp-command-item { flex-direction: column; align-items: stretch; gap: 2px; }
.acp-command-name {
  display: block; min-width: 0; max-width: 100%; font-weight: 500;
  white-space: normal; overflow-wrap: anywhere;
}
.acp-command-description {
  display: block; min-width: 0; max-width: 100%; font-size: 12px; line-height: 18px;
  color: var(--dsw-alias-label-tertiary, inherit);
  white-space: normal; overflow-wrap: anywhere; word-break: break-word;
}
/* Fallback row for ACP calls with no native tool family: the harness row
   chrome (single line, no protocol badge) with an expandable detail body. */
.acp-tool { display: flex; flex-direction: column; gap: 2px; width: 100%; box-sizing: border-box; font-size: 13px; color: var(--dsw-alias-label-secondary, inherit); }
.acp-tool-head { display: flex; align-items: center; gap: 8px; padding: 4px 6px; border-radius: var(--dsw-radius-sm, 8px); cursor: pointer; }
@media (hover: hover) { .acp-tool-head:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,.12)); } }
.acp-tool-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.acp-tool-kind { font-size: 11px; color: var(--dsw-alias-label-tertiary, inherit); flex: none; }
.acp-tool-summary { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.acp-tool-body { display: flex; flex-direction: column; gap: 6px; margin: 2px 8px 4px 22px; border-top: .5px solid var(--dsw-alias-border-l1, rgba(128,128,128,.2)); padding-top: 6px; }
.acp-tool-body-native { display: flex; flex-direction: column; gap: 6px; padding-top: 4px; }
.acp-tool-pre {
  margin: 0; padding: 8px; border-radius: var(--dsw-radius-xs, 4px); max-height: 240px; overflow: auto;
  background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,.08)); font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px; line-height: 1.5; white-space: pre-wrap; word-break: break-word;
}
.acp-tool-meta { font-size: 11px; color: var(--dsw-alias-label-tertiary, inherit); }
.acp-settings { display: flex; flex-direction: column; gap: 14px; }
.acp-settings-card { border: .5px solid var(--dsw-alias-border-l2, rgba(128,128,128,.25)); border-radius: var(--dsw-radius-md, 12px); padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.acp-field { display: flex; flex-direction: column; gap: 4px; }
.acp-field label { font-size: 12px; color: var(--dsw-alias-label-secondary, inherit); }
.acp-switch-row { display: inline-flex; align-items: center; gap: 8px; padding-bottom: 6px; font-size: 13px; color: var(--dsw-alias-label-secondary, inherit); }
.acp-input, .acp-textarea-input {
  width: 100%; box-sizing: border-box; border: .5px solid var(--dsw-alias-border-l2, rgba(128,128,128,.28));
  background: var(--dsw-alias-bg-base, transparent); color: inherit; border-radius: var(--dsw-radius-xs, 4px);
  padding: 6px 8px; font: inherit; font-size: 13px;
}
.acp-textarea-input { min-height: 60px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
/* Same 16px floor as the composer: these are focusable text fields too, and
   without it editing an agent on a phone zooms the settings page. */
@media (pointer: coarse) {
  .acp-input, .acp-textarea-input { font-size: 16px; }
}
.acp-row { display: flex; gap: 10px; align-items: end; flex-wrap: wrap; }
.acp-row > .acp-field { flex: 1 1 160px; }
.acp-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.acp-muted { color: var(--dsw-alias-label-tertiary, inherit); font-size: 12px; line-height: 1.5; }
.acp-ok { color: var(--dsw-alias-state-success-primary, #35c27a); font-size: 12px; }
.acp-fail { color: var(--dsw-alias-state-error-primary, #e5544b); font-size: 12px; }
`

    // ------------------------------------------------------------------ hooks

    function useAcpState(sessionId) {
      const subscribe = React.useCallback(cb => store.subscribeSession(sessionId, cb), [sessionId])
      const getSnapshot = React.useCallback(() => store.stateOf(sessionId), [sessionId])
      return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
    }

    function useAcpDraftImages(sessionId) {
      const subscribe = React.useCallback(cb => store.subscribeSession(sessionId, cb), [sessionId])
      const getSnapshot = React.useCallback(() => store.draftImagesOf(sessionId), [sessionId])
      return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
    }

    function useAcpVersion() {
      return React.useSyncExternalStore(
        cb => store.subscribe(cb),
        () => store.version,
        () => store.version,
      )
    }

    /** Poll one session's ACP state; faster while a turn is running. */
    function useAcpPolling(sessionId) {
      React.useEffect(() => {
        if (sessionId === undefined || sessionId === '') return undefined
        let stopped = false
        let timer
        const tick = async () => {
          await store.refreshState(sessionId)
          if (stopped) return
          const state = store.stateOf(sessionId)
          timer = setTimeout(tick, state?.running === true ? 700 : 2500)
        }
        void tick()
        return () => {
          stopped = true
          clearTimeout(timer)
        }
      }, [sessionId])
    }

    /** Map ACP status dot semantics to native DSH `StateDot` (`ongoing`/`done`/`warning`/`error`/`idle`). */
    function StatusDot({ state, size, className }) {
      if (typeof Primitives.StateDot === 'function') {
        const mapped = state === 'busy' ? 'ongoing'
          : state === 'completed' || state === 'running' ? 'done'
            : state === 'connecting' ? 'warning'
              : state === 'error' ? 'error'
                : 'idle'
        return h(Primitives.StateDot, { state: mapped, size, className })
      }
      return h('span', { className: ['acp-dot', className].filter(Boolean).join(' '), 'data-state': state })
    }

    /**
     * Leading-seat decoration for a Session row whose native harness status
     * is idle. Delegates to native `StateDot` so running/unread appearance
     * stays aligned with `SessionStatusDots`.
     */
    function AcpSidebarDot(props) {
      const { sessionId, t } = props
      useAcpVersion()
      const running = store.runningOf(sessionId)
      const completed = store.completedOf(sessionId)
      if (!running && !completed) return null
      const label = typeof t === 'function'
        ? t(running ? 'sidebar.running' : 'sidebar.completed')
        : 'ACP'
      return h('span', {
        className: 'acp-sidebar-dot-wrap',
        'data-state': running ? 'busy' : 'completed',
        role: 'img',
        'aria-label': label,
        title: label,
      }, h(StatusDot, { state: running ? 'busy' : 'completed', className: 'acp-sidebar-dot' }))
    }

    /** Close a popover on an outside pointer press. */
    function useOutsideClose(ref, open, close) {
      React.useEffect(() => {
        if (!open) return undefined
        const onPointer = event => {
          if (ref.current !== null && !ref.current.contains(event.target)) close()
        }
        document.addEventListener('pointerdown', onPointer, true)
        return () => document.removeEventListener('pointerdown', onPointer, true)
      }, [open, ref, close])
    }

    /** Guard Enter/Escape handlers against active IME and same-tick compositionend commits. */
    function useCompositionGuard() {
      const composing = React.useRef(false)
      const ended = React.useRef(false)
      const clearTimer = React.useRef(undefined)
      React.useEffect(() => () => {
        if (clearTimer.current !== undefined) window.clearTimeout(clearTimer.current)
      }, [])
      return {
        isActive(event) {
          return composing.current
            || ended.current
            || event?.nativeEvent?.isComposing === true
            || event?.keyCode === 229
        },
        handlers: {
          onCompositionStartCapture() {
            if (clearTimer.current !== undefined) {
              window.clearTimeout(clearTimer.current)
              clearTimer.current = undefined
            }
            composing.current = true
            ended.current = false
          },
          onCompositionEndCapture() {
            composing.current = false
            ended.current = true
            if (clearTimer.current !== undefined) window.clearTimeout(clearTimer.current)
            clearTimer.current = window.setTimeout(() => {
              ended.current = false
              clearTimer.current = undefined
            }, 0)
          },
          onKeyUpCapture() {
            if (clearTimer.current !== undefined) {
              window.clearTimeout(clearTimer.current)
              clearTimer.current = undefined
            }
            ended.current = false
          },
        },
      }
    }

    // ------------------------------------------------------------------ backend picker

    function BackendPicker(props) {
      const { sessionId, t } = props
      const blank = props.useSession(snapshot => snapshot.blank)
      useAcpVersion()
      React.useEffect(() => {
        store.setViewedSession(sessionId)
        return () => store.clearViewedSession(sessionId)
      }, [sessionId])
      React.useEffect(() => { void store.refreshSessions().catch(() => {}) }, [sessionId])
      const [open, setOpen] = React.useState(false)
      const [busy, setBusy] = React.useState(undefined)
      const [error, setError] = React.useState(undefined)

      // An attached session is owned by the ACP composer; a session that
      // already ran cannot switch backends, so neither shows the picker.
      if (store.sessions.has(sessionId) || blank !== true) return null
      const backends = store.backends
      const pick = async (backendId) => {
        setBusy(backendId)
        setError(undefined)
        try {
          await store.attach(sessionId, backendId)
          setOpen(false)
        } catch (attachError) {
          setError(attachError.message ?? String(attachError))
        } finally {
          setBusy(undefined)
        }
      }

      const items = backends.map(backend => ({
        id: backend.id,
        label: busy === backend.id ? `${backend.name} · ${t('picker.connecting')}` : backend.name,
        icon: h(StatusDot, { state: busy === backend.id ? 'connecting' : 'idle' }),
        disabled: busy !== undefined,
      }))

      return h(PopupMenu, {
        open,
        onClose: () => { setOpen(false); setError(undefined) },
        align: 'right',
        side: 'top',
        className: 'acp-root',
        title: t('picker.menuTitle'),
        hint: t('picker.menuHint'),
        items,
        emptyMessage: backends.length === 0 ? t('picker.empty') : undefined,
        error: error !== undefined ? `${t('picker.failed')}: ${error}` : undefined,
        onSelect: id => { void pick(id) },
        anchor: h('button', {
          type: 'button',
          className: 'acp-chip acp-chip-picker',
          title: t('picker.label'),
          'aria-label': t('picker.label'),
          'aria-haspopup': 'menu',
          'aria-expanded': open,
          disabled: busy !== undefined,
          // Pressing the chip must not pull focus out of the draft.
          onMouseDown: event => event.preventDefault(),
          onClick: () => {
            setOpen(value => !value)
            setError(undefined)
          },
        },
        h(StatusDot, { state: busy !== undefined ? 'connecting' : 'idle' }),
        h('span', { className: 'acp-chip-label acp-chip-picker-full' }, t('picker.label')),
        h('span', { className: 'acp-chip-label acp-chip-picker-short', 'aria-hidden': true }, t('picker.shortLabel')),
        h(GlyphChevron, { open })),
      })
    }

    // ------------------------------------------------------------------ device

    /** The shell's own mobile predicate. Programmatic draft focus is a desktop
     *  convenience: on a phone it reopens the software keyboard (and the iOS
     *  page zoom behind it) without the user asking to type. */
    function isMobileDevice() {
      if (typeof navigator === 'undefined') return false
      const { userAgent = '', platform = '', maxTouchPoints = 0 } = navigator
      if (/Android|iPhone|iPad|iPod|HarmonyOS|OpenHarmony|Mobile/i.test(userAgent)) return true
      if (platform === 'MacIntel' && maxTouchPoints > 1) return true
      return typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(pointer: coarse) and (hover: none)').matches === true
    }

    /**
     * Guard an ACP session's shared conversation scrollport against
     * uncompensated older-history prepends.
     *
     * After a mobile lock-screen reconnect (or while scrolling up through long
     * ACP turns), DSH pages older history into `[data-slot="conversation.chat.flow"]`
     * via `loadOlder()` + `consumeOlder()`. Multiple upstream `ui-chat` and
     * browser-engine interactions can leave that prepend uncompensated or only
     * partially compensated:
     *   1. `'native'` consumption assumes CSS `overflow-anchor` will act when
     *      `scrollTop > 0.5` at dispatch time, but Chromium suppresses
     *      `overflow-anchor` at `scrollTop === 0`, when `ChatView`'s sibling
     *      `--dsh-chat-flow-gap` rule changes the first pre-existing row's
     *      `margin-top`, or when a turn is split across pages and Blink
     *      anchors onto `turn-process` above the newly inserted earlier steps.
     *   2. `'preserve'`/`'prepend'` anchors are dropped by `onIntent` if a
     *      follow-up `touchstart`/`pointerdown` lands before React commits
     *      (fatal on iOS Safari without `overflow-anchor`), or if a split-turn
     *      re-grouping moves `turn-process` / replaces a boundary group seat.
     *   3. Mobile momentum scrolling (notably iOS WebKit) can revert a single
     *      `scrollTop` write on the next frame, and async layout growth inside
     *      newly prepended turns (images, syntax-highlighted code blocks) can
     *      shift content down after the initial commit without `overflow-anchor`.
     *
     * Tracking visible non-`turn-process` reading anchors (with their
     * scroll-invariant `docTop = scrollTop + relTop`) lets the guard compute
     * the exact uncompensated shift above the reader on any prepend commit
     * (whole turns, split turns, moved/replaced boundary rows, or extended
     * process groups), verify the write survived the next compositor frame,
     * and absorb brief post-prepend layout growth above the viewport without
     * interfering with tail-following, turn-rail jumps, or user disclosures.
     */
    function useAcpPrependScrollGuard(rootRef, sessionId) {
      React.useEffect(() => {
        if (sessionId === undefined || sessionId === '') return undefined
        if (typeof MutationObserver !== 'function') return undefined
        const root = rootRef.current
        if (root === null || root === undefined || typeof root.closest !== 'function') return undefined
        const scroller = root.closest('[data-conversation-scroll]')
        if (scroller === null || scroller === undefined) return undefined

        const MIN_GROWTH_PX = 24
        const MIN_UNCOMPENSATED_PX = 32
        const POST_PREPEND_WINDOW_MS = 450
        const VERIFY_WINDOW_MS = 350
        const VERIFY_MAX_RECOVERIES = 3

        let observedFlow = null
        let flowObserver = null
        let discoveryObserver = null
        let viewSlotObserver = null
        let resizeObserver = null
        let resizeTimer = null
        let verifyRaf = null
        let savedAnchors = []
        let resizeBaseline = null
        let pendingVerify = null
        let touchActive = false

        const isFlowRow = (node) => (
          node !== null
          && typeof node === 'object'
          && typeof node.hasAttribute === 'function'
          && node.hasAttribute('data-chat-flow-key')
        )

        const isQuickVisibleRow = (node) => (
          isFlowRow(node)
          && node.isConnected !== false
          && !node.hasAttribute('hidden')
          && !node.hasAttribute('data-chat-empty')
        )

        const isHiddenOrEmpty = (node) => {
          if (node === null || node === undefined || node.isConnected === false) return true
          if (node.hasAttribute?.('hidden') || node.hasAttribute?.('data-chat-empty')) return true
          if (typeof node.closest === 'function' && node.closest('[hidden]') !== null) return true
          const rect = typeof node.getBoundingClientRect === 'function' ? node.getBoundingClientRect() : null
          return rect === null || rect.height <= 0
        }

        const isVisibleFlowRow = (node) => isFlowRow(node) && !isHiddenOrEmpty(node)

        const isEligibleAnchor = (node) => (
          isVisibleFlowRow(node)
          && node.getAttribute?.('data-chat-flow-kind') !== 'turn-process'
        )

        const isGuardBypassed = () => (
          scroller.querySelector?.('[data-chat-following-tail]') !== null
          || scroller.querySelector?.('nav [aria-busy="true"]') !== null
        )

        const scrollerTopOf = () => (
          typeof scroller.getBoundingClientRect === 'function' ? scroller.getBoundingClientRect().top : 0
        )

        const clampScrollTop = (value) => {
          const maxScrollTop = Math.max(0, (Number(scroller.scrollHeight) || 0) - (Number(scroller.clientHeight) || 0))
          return Math.min(maxScrollTop, Math.max(0, value))
        }

        const resolveCandidateAnchor = (row, viewportTop) => {
          if (!isEligibleAnchor(row)) return null
          if (row.hasAttribute?.('data-chat-group-key')) {
            const body = row.querySelector?.('[data-step-process-body]')
            if (body !== null && body !== undefined && !isHiddenOrEmpty(body)
              && (Number(body.scrollHeight) || 0) <= (Number(body.clientHeight) || 0) + 1) {
              const content = body.querySelector?.('[data-step-process-content]')
              for (const inner of content?.children ?? []) {
                if (!isEligibleAnchor(inner)) continue
                const rect = inner.getBoundingClientRect()
                if (rect.bottom > viewportTop) return inner
              }
            }
          }
          return row
        }

        const makeAnchorSnapshot = (el, viewportTop, scrollTop) => {
          const rect = el.getBoundingClientRect()
          const relTop = rect.top - viewportTop
          return {
            element: el,
            flowKey: el.getAttribute?.('data-chat-flow-key') ?? null,
            anchorKey: el.getAttribute?.('data-chat-anchor-key') ?? null,
            nodeKey: el.getAttribute?.('data-chat-node-key') ?? null,
            relTop,
            scrollTop,
            docTop: scrollTop + relTop,
          }
        }

        const captureAnchors = () => {
          const scrollTop = Number(scroller.scrollTop) || 0
          if (observedFlow === null || observedFlow.isConnected === false) {
            savedAnchors = []
            return
          }
          const children = observedFlow.children ?? []
          const count = children.length
          if (count === 0) {
            savedAnchors = []
            return
          }
          const viewportTop = scrollerTopOf()
          let start = 0
          if (count > 24) {
            let low = 0
            let high = count
            while (low < high) {
              const mid = (low + high) >>> 1
              let probe = mid
              while (probe < high) {
                const candidate = children[probe]
                if (isQuickVisibleRow(candidate)) {
                  const rect = candidate.getBoundingClientRect?.()
                  if (rect !== undefined && rect !== null && rect.height > 0) break
                }
                probe += 1
              }
              if (probe === high) {
                high = mid
                continue
              }
              const rect = children[probe].getBoundingClientRect()
              if (rect.bottom > viewportTop) high = probe
              else low = probe + 1
            }
            start = low
          }
          const collected = []
          for (let i = start; i < count && collected.length < 3; i += 1) {
            const child = children[i]
            if (!isEligibleAnchor(child)) continue
            const rect = child.getBoundingClientRect()
            if (rect.bottom <= viewportTop) continue
            const target = resolveCandidateAnchor(child, viewportTop)
            if (target !== null) collected.push(makeAnchorSnapshot(target, viewportTop, scrollTop))
          }
          if (collected.length === 0) {
            for (let i = 0; i < count && collected.length < 3; i += 1) {
              const child = children[i]
              if (!isEligibleAnchor(child)) continue
              const target = resolveCandidateAnchor(child, viewportTop)
              if (target !== null) collected.push(makeAnchorSnapshot(target, viewportTop, scrollTop))
            }
          }
          savedAnchors = collected
        }

        const findByAttr = (attr, value) => {
          if (value === null || value === '' || observedFlow === null) return null
          if (typeof observedFlow.querySelector === 'function') {
            const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
              ? CSS.escape(value)
              : String(value).replace(/["\\]/g, '\\$&')
            const hit = observedFlow.querySelector(`[${attr}="${escaped}"]`)
            if (hit !== null && isEligibleAnchor(hit)) return hit
          }
          for (const child of observedFlow.children ?? []) {
            if (child.getAttribute?.(attr) === value && isEligibleAnchor(child)) return child
          }
          return null
        }

        const isInObservedFlow = (node) => {
          if (node === null || node === undefined || observedFlow === null) return false
          if (node.isConnected === false) return false
          if (typeof observedFlow.contains === 'function') return observedFlow.contains(node)
          if (node.isConnected === true) return true
          return Array.prototype.includes.call(observedFlow.children ?? [], node)
        }

        const resolveSavedAnchor = (saved) => {
          if (saved.element !== null && isInObservedFlow(saved.element) && isEligibleAnchor(saved.element)) {
            return saved.element
          }
          return findByAttr('data-chat-anchor-key', saved.anchorKey)
            ?? findByAttr('data-chat-flow-key', saved.flowKey)
            ?? findByAttr('data-chat-node-key', saved.nodeKey)
        }

        const precedesNode = (candidate, anchor) => {
          if (candidate === anchor) return false
          if (typeof candidate.compareDocumentPosition === 'function') {
            try {
              return (candidate.compareDocumentPosition(anchor) & 4) !== 0
            } catch { /* fallback to sibling index comparison */ }
          }
          const children = observedFlow?.children ?? []
          const ci = Array.prototype.indexOf.call(children, candidate)
          const ai = Array.prototype.indexOf.call(children, anchor)
          return ci >= 0 && ai >= 0 && ci < ai
        }

        const collectAddedFlowRows = (records) => {
          const added = []
          const seen = new Set()
          const recordRow = (node) => {
            if (!seen.has(node)) {
              seen.add(node)
              added.push(node)
            }
          }
          for (const record of records) {
            const target = record.target
            const relevantTarget = target === undefined
              || target === observedFlow
              || target?.hasAttribute?.('data-step-process-content') === true
              || target?.hasAttribute?.('data-chat-flow') === true
            if (!relevantTarget) continue
            for (const node of record.addedNodes ?? []) {
              if (isFlowRow(node)) {
                recordRow(node)
              } else if (node !== null && typeof node === 'object' && node.nodeType === 1
                && typeof node.querySelectorAll === 'function') {
                for (const descendant of node.querySelectorAll('[data-chat-flow-key]')) {
                  recordRow(descendant)
                }
              }
            }
          }
          return added
        }

        const clearVerify = () => {
          if (verifyRaf !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(verifyRaf)
          verifyRaf = null
          pendingVerify = null
        }

        const stopResizeWindow = () => {
          resizeObserver?.disconnect()
          resizeObserver = null
          if (resizeTimer !== null) clearTimeout(resizeTimer)
          resizeTimer = null
          resizeBaseline = null
        }

        const reconcileResizeBaseline = () => {
          if (resizeBaseline === null || observedFlow === null || observedFlow.isConnected === false) return
          if (isGuardBypassed()) {
            stopResizeWindow()
            return
          }
          const anchorEl = isInObservedFlow(resizeBaseline.anchor.element) && isEligibleAnchor(resizeBaseline.anchor.element)
            ? resizeBaseline.anchor.element
            : null
          if (anchorEl === null) {
            stopResizeWindow()
            return
          }
          const viewportTop = scrollerTopOf()
          const curScrollTop = Number(scroller.scrollTop) || 0
          const curRelTop = anchorEl.getBoundingClientRect().top - viewportTop
          const curDocTop = curScrollTop + curRelTop
          const extraAbove = curDocTop - resizeBaseline.docTop
          if (Math.abs(extraAbove) <= 4) {
            resizeBaseline.scrollTop = curScrollTop
            return
          }
          if (extraAbove > MIN_GROWTH_PX) {
            const extraScrollGain = curScrollTop - resizeBaseline.scrollTop
            const extraUncompensated = extraAbove - Math.max(0, extraScrollGain)
            if (extraUncompensated > MIN_GROWTH_PX) {
              const target = clampScrollTop(curScrollTop + extraUncompensated)
              scroller.scrollTop = target
              const settledTop = Number(scroller.scrollTop) || 0
              const settledRel = anchorEl.getBoundingClientRect().top - viewportTop
              resizeBaseline = {
                anchor: makeAnchorSnapshot(anchorEl, viewportTop, settledTop),
                docTop: settledTop + settledRel,
                scrollTop: settledTop,
              }
              captureAnchors()
              return
            }
          }
          resizeBaseline.docTop = curDocTop
          resizeBaseline.scrollTop = curScrollTop
        }

        const startResizeWindow = (anchorEl) => {
          stopResizeWindow()
          if (typeof ResizeObserver !== 'function' || observedFlow === null) return
          const viewportTop = scrollerTopOf()
          const scrollTop = Number(scroller.scrollTop) || 0
          const snapshot = makeAnchorSnapshot(anchorEl, viewportTop, scrollTop)
          resizeBaseline = { anchor: snapshot, docTop: snapshot.docTop, scrollTop }
          const target = observedFlow.parentElement ?? observedFlow
          resizeObserver = new ResizeObserver(() => { reconcileResizeBaseline() })
          resizeObserver.observe(target)
          resizeTimer = setTimeout(stopResizeWindow, POST_PREPEND_WINDOW_MS)
        }

        const runVerifyStep = (source = 'raf') => {
          const job = pendingVerify
          if (job === null || observedFlow === null || observedFlow.isConnected === false || isGuardBypassed()) {
            clearVerify()
            return false
          }
          const now = Date.now()
          if (source !== 'touchend' && now > job.deadline && !(touchActive && job.waitingForTouchEnd)) {
            clearVerify()
            return false
          }
          const anchorEl = isInObservedFlow(job.anchor.element) && isEligibleAnchor(job.anchor.element)
            ? job.anchor.element
            : null
          if (anchorEl === null) {
            clearVerify()
            return false
          }
          const viewportTop = scrollerTopOf()
          const curScrollTop = Number(scroller.scrollTop) || 0
          const curRelTop = anchorEl.getBoundingClientRect().top - viewportTop
          const threshold = Math.max(180, job.applied * 0.45)
          const jumpBack = job.lastScrollTop - curScrollTop
          const visualDrop = curRelTop - job.expectedRelTop
          // Detect a discontinuous compositor / iOS WKChildScrollView snap-back
          // (either back to pre-prepend scrollTop or clamped to old maxScrollTop)
          // while letting smooth incremental user scrolling pass untouched.
          const reverted = jumpBack > threshold && visualDrop > threshold
          if (reverted && job.recoveries < VERIFY_MAX_RECOVERIES) {
            job.recoveries += 1
            if (scroller.style !== undefined) {
              const prevOverflowY = scroller.style.overflowY
              scroller.style.overflowY = 'hidden'
              void scroller.offsetHeight
              scroller.style.overflowY = prevOverflowY
            }
            const retryTarget = clampScrollTop(curScrollTop + (curRelTop - job.expectedRelTop))
            scroller.scrollTop = retryTarget
            const afterTop = Number(scroller.scrollTop) || retryTarget
            const afterRel = anchorEl.getBoundingClientRect().top - viewportTop
            job.lastScrollTop = afterTop
            if (resizeBaseline !== null) {
              resizeBaseline.docTop = afterTop + afterRel
              resizeBaseline.scrollTop = afterTop
            }
            captureAnchors()
            if (touchActive && source !== 'touchend' && now < job.touchDeadline) {
              job.waitingForTouchEnd = true
            }
            if (source === 'raf' && job.framesLeft > 1 && typeof requestAnimationFrame === 'function') {
              job.framesLeft -= 1
              verifyRaf = requestAnimationFrame(() => {
                verifyRaf = null
                runVerifyStep('raf')
              })
            } else if (source === 'touchend') {
              clearVerify()
            }
            return true
          }
          // Smooth user scrolling advances the baseline incrementally so normal
          // momentum never accumulates into a false snap-back signal.
          if (curScrollTop !== job.lastScrollTop) {
            job.expectedRelTop += job.lastScrollTop - curScrollTop
            job.lastScrollTop = curScrollTop
          }
          if (source === 'touchend') {
            clearVerify()
            return false
          }
          if (source === 'raf') {
            job.framesLeft -= 1
            if (job.framesLeft > 0 && now < job.deadline && typeof requestAnimationFrame === 'function') {
              verifyRaf = requestAnimationFrame(() => {
                verifyRaf = null
                runVerifyStep('raf')
              })
            } else if (!job.waitingForTouchEnd) {
              // Keep pendingVerify alive until job.deadline so a delayed
              // WKChildScrollView scroll event can still be caught in onScroll.
              verifyRaf = null
            }
          }
          return false
        }

        const scheduleVerify = (anchorSnapshot, targetScrollTop, expectedRelTop, applied) => {
          clearVerify()
          const now = Date.now()
          pendingVerify = {
            anchor: anchorSnapshot,
            lastScrollTop: targetScrollTop,
            expectedRelTop,
            applied,
            framesLeft: 6,
            recoveries: 0,
            waitingForTouchEnd: false,
            deadline: now + VERIFY_WINDOW_MS,
            touchDeadline: now + 1500,
          }
          if (typeof requestAnimationFrame === 'function') {
            verifyRaf = requestAnimationFrame(() => {
              verifyRaf = null
              runVerifyStep('raf')
            })
          }
        }

        const detachFlow = () => {
          clearVerify()
          stopResizeWindow()
          flowObserver?.disconnect()
          flowObserver = null
          viewSlotObserver?.disconnect()
          viewSlotObserver = null
          observedFlow = null
          savedAnchors = []
        }

        const stopDiscovery = () => {
          discoveryObserver?.disconnect()
          discoveryObserver = null
        }

        const findFlow = () => (
          scroller.querySelector?.('[data-slot="conversation.chat.flow"]')
          ?? scroller.querySelector?.('[data-chat-flow]:not([data-step-process-content])')
          ?? null
        )

        const handleFlowMutations = (records) => {
          if (observedFlow === null || observedFlow.isConnected === false) {
            detachFlow()
            startDiscovery()
            return
          }
          // Upgrade from fallback `.column[data-chat-flow]` once the flow slot mounts.
          if (observedFlow.getAttribute?.('data-slot') !== 'conversation.chat.flow') {
            const exact = scroller.querySelector?.('[data-slot="conversation.chat.flow"]')
            if (exact !== null && exact !== undefined && exact !== observedFlow) {
              attachFlow(exact)
              return
            }
          }
          // Tail-following views and active turn-rail jumps own their own
          // scroll position; never interfere with them.
          if (isGuardBypassed()) {
            clearVerify()
            stopResizeWindow()
            captureAnchors()
            return
          }
          const addedRows = collectAddedFlowRows(records)
          if (addedRows.length === 0) {
            if (savedAnchors.length === 0) captureAnchors()
            return
          }

          let matchedSaved = null
          let anchorEl = null
          for (const saved of savedAnchors) {
            const resolved = resolveSavedAnchor(saved)
            if (resolved !== null) {
              matchedSaved = saved
              anchorEl = resolved
              break
            }
          }
          if (matchedSaved === null || anchorEl === null) {
            captureAnchors()
            return
          }
          // Confirm at least one newly added visible flow row actually precedes
          // our reading anchor (rules out tail appends and pure disclosures).
          let insertedAboveAnchor = false
          for (const row of addedRows) {
            if (isVisibleFlowRow(row) && precedesNode(row, anchorEl)) {
              insertedAboveAnchor = true
              break
            }
          }
          if (!insertedAboveAnchor) {
            captureAnchors()
            return
          }

          const viewportTop = scrollerTopOf()
          const nowScrollTop = Number(scroller.scrollTop) || 0
          const nowRelTop = anchorEl.getBoundingClientRect().top - viewportTop
          const nowDocTop = nowScrollTop + nowRelTop
          const contentAddedAbove = nowDocTop - matchedSaved.docTop
          const scrollGain = nowScrollTop - matchedSaved.scrollTop
          const uncompensated = contentAddedAbove - Math.max(0, scrollGain)

          let expectedRelTop = nowRelTop
          if (contentAddedAbove > MIN_GROWTH_PX && uncompensated > MIN_UNCOMPENSATED_PX) {
            const target = clampScrollTop(nowScrollTop + uncompensated)
            const applied = target - nowScrollTop
            if (applied > 0) {
              expectedRelTop = nowRelTop - applied
              scroller.scrollTop = target
            }
          }
          if (contentAddedAbove > MIN_GROWTH_PX) {
            const finalScrollTop = Number(scroller.scrollTop) || 0
            const totalCompensation = finalScrollTop - matchedSaved.scrollTop
            if (totalCompensation > MIN_UNCOMPENSATED_PX) {
              scheduleVerify(
                makeAnchorSnapshot(anchorEl, viewportTop, finalScrollTop),
                finalScrollTop,
                expectedRelTop,
                totalCompensation,
              )
            }
            startResizeWindow(anchorEl)
          }
          captureAnchors()
        }

        const attachFlow = (flow) => {
          if (flow === null || flow === undefined || flow === observedFlow) return false
          detachFlow()
          observedFlow = flow
          flowObserver = new MutationObserver(handleFlowMutations)
          flowObserver.observe(flow, { childList: true, subtree: true })
          const viewSlot = flow.closest?.('[data-slot="conversation.view"]') ?? flow.parentElement
          if (viewSlot !== null && viewSlot !== undefined && viewSlot !== flow) {
            viewSlotObserver = new MutationObserver(() => {
              if (observedFlow !== null && observedFlow.isConnected === false) {
                detachFlow()
                startDiscovery()
              }
            })
            viewSlotObserver.observe(viewSlot, { childList: true })
          }
          captureAnchors()
          return true
        }

        const startDiscovery = () => {
          if (discoveryObserver !== null) return
          const existing = findFlow()
          if (attachFlow(existing)) return
          discoveryObserver = new MutationObserver(() => {
            const found = findFlow()
            if (attachFlow(found)) stopDiscovery()
          })
          discoveryObserver.observe(scroller, { childList: true, subtree: true })
        }

        const onScroll = () => {
          if (pendingVerify !== null && runVerifyStep('scroll')) return
          if (resizeBaseline !== null) reconcileResizeBaseline()
          captureAnchors()
        }

        const onGesture = (event) => {
          if (event?.type === 'touchstart') touchActive = true
          // Clicking an in-flow disclosure button should expand naturally without
          // triggering post-prepend height compensation.
          if (resizeBaseline !== null && event?.target?.closest?.('[data-chat-flow-key] button, [data-chat-flow-key] [role="button"], [data-chat-flow-key] summary') != null) {
            stopResizeWindow()
          }
          captureAnchors()
        }

        const onTouchEnd = (event) => {
          touchActive = Number(event?.touches?.length ?? 0) > 0
          if (!touchActive && pendingVerify?.waitingForTouchEnd === true) {
            runVerifyStep('touchend')
          }
          captureAnchors()
        }

        scroller.addEventListener?.('scroll', onScroll, { passive: true })
        scroller.addEventListener?.('touchstart', onGesture, { passive: true, capture: true })
        scroller.addEventListener?.('touchend', onTouchEnd, { passive: true, capture: true })
        scroller.addEventListener?.('touchcancel', onTouchEnd, { passive: true, capture: true })
        scroller.addEventListener?.('pointerdown', onGesture, { passive: true, capture: true })
        scroller.addEventListener?.('wheel', captureAnchors, { passive: true, capture: true })
        startDiscovery()

        return () => {
          scroller.removeEventListener?.('scroll', onScroll)
          scroller.removeEventListener?.('touchstart', onGesture, true)
          scroller.removeEventListener?.('touchend', onTouchEnd, true)
          scroller.removeEventListener?.('touchcancel', onTouchEnd, true)
          scroller.removeEventListener?.('pointerdown', onGesture, true)
          scroller.removeEventListener?.('wheel', captureAnchors, true)
          stopDiscovery()
          detachFlow()
        }
      }, [rootRef, sessionId])
    }

    // ------------------------------------------------------------------ composer

    const CHEVRON_PATH = 'M3 4.5L6 7.5L9 4.5'

    /** Render native `IconChevronDownOutlineRegular` when present, falling back to inline SVG. */
    function GlyphChevron({ open }) {
      if (typeof Primitives.IconChevronDownOutlineRegular === 'function') {
        return h(Primitives.IconChevronDownOutlineRegular, {
          size: 12,
          className: 'acp-chevron',
          'data-open': open === true ? 'true' : 'false',
        })
      }
      return h(Chevron, { open })
    }

    /** Render native `IconPlusOutlineMedium` when present, falling back to inline SVG. */
    function GlyphPlus() {
      if (typeof Primitives.IconPlusOutlineMedium === 'function') {
        return h(Primitives.IconPlusOutlineMedium, { size: 14 })
      }
      return h(PlusIcon)
    }

    function WithTooltip({ label, side = 'top', disabled, children }) {
      if (typeof Primitives.Tooltip === 'function' && typeof label === 'string' && label !== '') {
        return h(Primitives.Tooltip, { label, side, delayMs: 500, disabled, portal: true }, children)
      }
      return children
    }

    function NativeButton({ variant = 'outline', size = 'sm', kind, className, disabled, onClick, children }) {
      if (typeof Primitives.Button === 'function') {
        return h(Primitives.Button, {
          variant,
          size,
          disabled,
          className: [kind === 'reject' ? 'acp-button-reject' : undefined, className].filter(Boolean).join(' ') || undefined,
          onClick,
        }, children)
      }
      return h('button', {
        type: 'button',
        className: ['acp-button', className].filter(Boolean).join(' '),
        'data-variant': variant,
        ...(kind === undefined ? {} : { 'data-kind': kind }),
        disabled,
        onClick,
      }, children)
    }

    /**
     * Shared menu wrapper: uses portaled `@deepseek-ai/dsh-client-ui-primitives`
     * `Menu` for viewport-escape positioning, Escape/Tab/arrow navigation, and
     * theme surfaces, falling back to an anchored local menu in tests.
     */
    function PopupMenu({
      open, onClose, anchor, side = 'top', align = 'left', className, listClassName,
      title, hint, items = [], selectedId, selectedIds, onSelect, children, emptyMessage, error,
    }) {
      const containerRef = React.useRef(null)
      useOutsideClose(containerRef, open && typeof Primitives.Menu !== 'function', onClose)

      if (typeof Primitives.Menu === 'function') {
        const menuEntries = []
        if (title !== undefined) menuEntries.push({ type: 'label', id: '__acp-title', text: String(title) })
        if (hint !== undefined) menuEntries.push({ type: 'label', id: '__acp-hint', text: String(hint) })
        for (const entry of items) menuEntries.push(entry)
        return h(Primitives.Menu, {
          open,
          onClose,
          anchor,
          side,
          align: align === 'right' ? 'end' : 'start',
          portal: true,
          autoFocus: items.length > 0,
          selection: 'check',
          items: menuEntries,
          selectedId,
          selectedIds,
          onSelect,
          className,
          listClassName,
        },
        emptyMessage !== undefined ? h('div', { className: 'acp-menu-hint' }, emptyMessage) : null,
        children,
        error !== undefined ? h('div', { className: 'acp-menu-error' }, error) : null)
      }

      return h('div', { className: ['acp-anchor', className].filter(Boolean).join(' '), ref: containerRef },
        anchor,
        open
          ? h('div', { className: ['acp-menu', listClassName].filter(Boolean).join(' '), 'data-align': align, role: 'menu' },
            title !== undefined ? h('div', { className: 'acp-menu-title' }, title) : null,
            hint !== undefined ? h('div', { className: 'acp-menu-hint' }, hint) : null,
            emptyMessage !== undefined ? h('div', { className: 'acp-menu-hint' }, emptyMessage) : null,
            ...items.map((entry, idx) => {
              if (entry.type === 'label') return h('div', { key: entry.id ?? `lbl-${idx}`, className: 'acp-menu-group' }, entry.text)
              if (entry.type === 'separator') return h('div', { key: entry.id ?? `sep-${idx}`, className: 'acp-menu-sep', role: 'separator' })
              const isSelected = entry.id === selectedId || (Array.isArray(selectedIds) && selectedIds.includes(entry.id))
              return h('button', {
                key: entry.id,
                type: 'button',
                role: selectedId !== undefined ? 'menuitemradio' : 'menuitem',
                ...(selectedId !== undefined ? { 'aria-checked': isSelected } : {}),
                className: 'acp-menu-item',
                'data-danger': entry.danger ? 'true' : undefined,
                disabled: entry.disabled,
                onMouseDown: event => event.preventDefault(),
                onClick: () => { onSelect?.(entry.id) },
              },
              entry.icon ?? null,
              h('span', { className: 'acp-chip-label' }, entry.label),
              isSelected ? h(CheckMark) : null)
            }),
            children,
            error !== undefined ? h('div', { className: 'acp-menu-error' }, error) : null)
          : null)
    }

    /** 12px chevron shared by the composer chips (model-selector geometry). */
    function Chevron({ open }) {
      return h('svg', {
        className: 'acp-chevron',
        'data-open': open === true ? 'true' : 'false',
        viewBox: '0 0 12 12',
        width: 12,
        height: 12,
        'aria-hidden': true,
        focusable: false,
      }, h('path', {
        d: CHEVRON_PATH,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }))
    }

    /** 14px plus glyph for the command control (native selection circle). */
    function PlusIcon() {
      return h('svg', {
        viewBox: '0 0 16 16',
        width: 14,
        height: 14,
        'aria-hidden': true,
        focusable: false,
      }, h('path', {
        d: 'M8 3.25v9.5M3.25 8h9.5',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
      }))
    }


    /** 14px glyphs that let the toolbar collapse to icons on narrow screens. */
    function SvgIcon({ children }) {
      return h('svg', {
        viewBox: '0 0 16 16',
        width: 14,
        height: 14,
        'aria-hidden': true,
        focusable: false,
      }, children)
    }

    function ModelIcon() {
      const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }
      return h(SvgIcon, null,
        h('ellipse', { cx: 8, cy: 4, rx: 4.5, ry: 1.8, ...stroke }),
        h('path', { d: 'M3.5 4v4c0 1 2 1.8 4.5 1.8s4.5-.8 4.5-1.8V4', ...stroke }),
        h('path', { d: 'M3.5 8v4c0 1 2 1.8 4.5 1.8s4.5-.8 4.5-1.8V8', ...stroke }))
    }

    function EffortIcon() {
      const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }
      return h(SvgIcon, null,
        h('path', { d: 'M8 1.8a4.3 4.3 0 0 1 2.4 7.8c-.5.4-.9.9-.9 1.6H6.5c0-.7-.4-1.2-.9-1.6A4.3 4.3 0 0 1 8 1.8Z', ...stroke }),
        h('path', { d: 'M6.5 13.2h3', ...stroke }))
    }

    function ModeIcon() {
      const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }
      return h(SvgIcon, null,
        h('path', { d: 'M8 2.2 13.8 8 8 13.8 2.2 8Z', ...stroke }),
        h('circle', { cx: 8, cy: 8, r: 1.1, fill: 'currentColor', stroke: 'none' }))
    }

    function OptionIcon() {
      const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }
      return h(SvgIcon, null,
        h('path', { d: 'M3 5h10M3 11h10', ...stroke }),
        h('circle', { cx: 6, cy: 5, r: 1.5, ...stroke }),
        h('circle', { cx: 10, cy: 11, r: 1.5, ...stroke }))
    }

    function ImageIcon() {
      const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }
      return h(SvgIcon, null,
        h('rect', { x: 2.2, y: 3, width: 11.6, height: 10, rx: 1.8, ...stroke }),
        h('circle', { cx: 6, cy: 6.4, r: 1, fill: 'currentColor', stroke: 'none' }),
        h('path', { d: 'M3.2 11.4 6.4 8.4l2.4 2.2 2-1.8 2 2.6', ...stroke }))
    }

    function CloseGlyph() {
      if (typeof Primitives.IconCloseFillRegular === 'function') {
        return h(Primitives.IconCloseFillRegular, { size: 12 })
      }
      return h('svg', { viewBox: '0 0 12 12', width: 10, height: 10, 'aria-hidden': true, focusable: false },
        h('path', { d: 'M3 3l6 6M9 3 3 9', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }))
    }

    function RetryGlyph() {
      if (typeof Primitives.IconRefreshOutlineRegular === 'function') {
        return h(Primitives.IconRefreshOutlineRegular, { size: 16 })
      }
      return h('svg', { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, focusable: false },
        h('path', { d: 'M13 8a5 5 0 1 1-1.4-3.5M13 3v2.5h-2.5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function WarningGlyph() {
      if (typeof Primitives.IconWarningOutlineRegular === 'function') {
        return h(Primitives.IconWarningOutlineRegular, { size: 16 })
      }
      return h('svg', { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, focusable: false },
        h('path', { d: 'M8 2.5 14 13H2L8 2.5ZM8 6.5v3M8 11.2h.01', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function ImagePreviewRail({ images, t, onRemove, onRetry, onOpen }) {
      if (!Array.isArray(images) || images.length === 0) return null
      return h('div', { className: 'acp-image-rail', role: 'list', 'aria-label': t('composer.attachImage') },
        ...images.map((item) => {
          const name = item.name || t('composer.imageDefaultName')
          const failed = item.status === 'error'
          const uploading = item.status === 'uploading'
          const title = failed
            ? (item.refused ? (item.error || t('composer.imageUploadFailed')) : t('composer.imageUploadFailed'))
            : uploading
              ? t('composer.imageUploading')
              : t('composer.imageOpen', { name })
          return h('div', { key: item.id, className: 'acp-image-item', role: 'listitem' },
            h(WithTooltip, { label: title },
              h('button', {
                type: 'button',
                className: 'acp-image-thumb',
                'data-failed': failed ? 'true' : undefined,
                'data-refused': failed && item.refused ? 'true' : undefined,
                'aria-busy': uploading ? 'true' : undefined,
                'aria-label': title,
                onClick: () => {
                  if (failed) {
                    if (!item.refused) onRetry(item.id)
                    return
                  }
                  if (item.previewUrl !== '') onOpen(item)
                },
              },
              item.previewUrl !== '' ? h('img', { src: item.previewUrl, alt: name }) : h('span', { className: 'acp-tool-meta' }, name),
              failed
                ? h('span', { className: 'acp-image-fail-glyph', 'aria-hidden': true },
                  item.refused ? h(WarningGlyph) : h(RetryGlyph))
                : null)),
            uploading
              ? h('span', { className: 'acp-image-progress', 'aria-hidden': true },
                h('span', { className: 'acp-image-progress-bar' }))
              : null,
            h('button', {
              type: 'button',
              className: 'acp-image-remove',
              'aria-label': t('composer.imageRemove', { name }),
              title: t('composer.imageRemove', { name }),
              onClick: () => onRemove(item.id),
            }, h(CloseGlyph)))
        }))
    }

    /** Pick the compact glyph for one config option's category. */
    function ConfigIcon({ category }) {
      if (category === 'model') return h(ModelIcon)
      if (category === 'thought_level') return h(EffortIcon)
      return h(OptionIcon)
    }

    /** Trailing check on the selected row of a chip's menu. */
    function CheckMark() {
      return h('svg', {
        className: 'acp-menu-check',
        viewBox: '0 0 16 16',
        width: 14,
        height: 14,
        'aria-hidden': true,
        focusable: false,
      }, h('path', {
        d: 'M13.5 4.5L6.75 10.5L3 7.5',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }))
    }

    /** Locale key suffix for one ACP config option category. */
    function optionLabel(option) {
      return option.category === 'model' ? 'model'
        : option.category === 'thought_level' ? 'effort'
          : option.category === 'mode' ? 'mode'
            : 'option'
    }

    /** Display text of one ACP config option's current value. */
    function optionValue(option, t) {
      if (option.type === 'boolean') return option.currentValue === true ? t('composer.on') : t('composer.off')
      const entry = (option.options ?? []).find(candidate => candidate.value === option.currentValue)
      return entry?.name ?? option.currentValue ?? '—'
    }

    /** Side a chip's menu opens toward so it stays inside the window. */
    function menuAlignOf(anchor) {
      const node = anchor?.current
      if (node === null || node === undefined) return 'left'
      const rect = node.getBoundingClientRect()
      return rect.left + rect.width / 2 > window.innerWidth / 2 ? 'right' : 'left'
    }

    /** One ACP config option as a composer chip with an upward menu. */
    function ConfigChip({ option, t, sessionId, onError, keepFocus }) {
      const [open, setOpen] = React.useState(false)
      const [align, setAlign] = React.useState('left')
      const anchor = React.useRef(null)
      const current = optionValue(option, t)
      const caption = t(`composer.${optionLabel(option)}`)
      // The model label is self-describing; every other option keeps a caption
      // tone prefix so "high" or "default" cannot be read as the model.
      const showCaption = option.category !== 'model'
      const choices = option.type === 'boolean'
        ? [{ value: true, name: t('composer.on') }, { value: false, name: t('composer.off') }]
        : option.options ?? []
      const choose = async (value) => {
        setOpen(false)
        try {
          await store.setConfigOption(sessionId, option.id, value)
        } catch (error) {
          onError?.(error?.message ?? String(error))
        }
      }
      const items = []
      let selectedId
      choices.forEach((entry, index) => {
        const previous = index > 0 ? choices[index - 1] : undefined
        if (typeof entry.group === 'string' && entry.group !== '' && entry.group !== previous?.group) {
          items.push({ type: 'label', id: `group-${index}`, text: entry.group })
        }
        const id = String(index)
        if (entry.value === option.currentValue) selectedId = id
        items.push({ id, label: String(entry.name ?? entry.value) })
      })

      return h(PopupMenu, {
        open,
        onClose: () => setOpen(false),
        align,
        side: 'top',
        title: option.name ?? caption,
        items,
        selectedId,
        onSelect: id => {
          const entry = choices[Number(id)]
          if (entry !== undefined) void choose(entry.value)
        },
        anchor: h('button', {
          ref: anchor,
          type: 'button',
          className: 'acp-chip acp-chip-config',
          'aria-haspopup': 'menu',
          'aria-expanded': open,
          'aria-label': `${caption} · ${current}`,
          title: `${caption} · ${current}`,
          onMouseDown: keepFocus,
          onClick: () => {
            if (open !== true) setAlign(menuAlignOf(anchor))
            setOpen(value => !value)
          },
        },
        h('span', { className: 'acp-chip-icon', 'aria-hidden': true }, h(ConfigIcon, { category: option.category })),
        showCaption ? h('span', { className: 'acp-chip-caption' }, caption) : null,
        h('span', { className: 'acp-chip-label' }, String(current)),
        h(GlyphChevron, { open })),
      })
    }

    /** ACP session modes as the native select chip on the toolbar's left. */
    function ModeChip({ modes, currentModeId, defaultMode, backendId, t, sessionId, onError, keepFocus }) {
      const [open, setOpen] = React.useState(false)
      const [align, setAlign] = React.useState('right')
      const anchor = React.useRef(null)
      const available = Array.isArray(modes?.availableModes) ? modes.availableModes : []
      const current = available.find(mode => mode.id === currentModeId)
        ?? available.find(mode => mode.id === modes?.currentModeId)
        ?? available[0]
      if (current === undefined) return null
      const normalizedDefault = typeof defaultMode === 'string' && defaultMode !== '' ? defaultMode : null
      const isCurrentDefault = normalizedDefault === current.id
      const canSetDefault = typeof backendId === 'string' && backendId !== ''
      const choose = async (entryId) => {
        setOpen(false)
        if (entryId === 'action:set-default') {
          try {
            await store.setDefaultMode(backendId, current.id)
          } catch (error) {
            onError?.(error?.message ?? String(error))
          }
          return
        }
        if (entryId === 'action:clear-default') {
          try {
            await store.setDefaultMode(backendId, null)
          } catch (error) {
            onError?.(error?.message ?? String(error))
          }
          return
        }
        if (!entryId.startsWith('mode:')) return
        const modeId = entryId.slice('mode:'.length)
        if (modeId === current.id) return
        try {
          await store.setMode(sessionId, modeId)
        } catch (error) {
          onError?.(error?.message ?? String(error))
        }
      }
      const items = available.map(mode => ({
        id: `mode:${mode.id}`,
        label: mode.id === normalizedDefault
          ? `${mode.name}${t('composer.modeDefault')}`
          : mode.name,
      }))
      if (canSetDefault) {
        items.push({ type: 'separator', id: 'sep:default' })
        items.push(isCurrentDefault
          ? { id: 'action:clear-default', label: t('composer.modeClearDefault', { name: current.name }) }
          : { id: 'action:set-default', label: t('composer.modeSetDefault', { name: current.name }) })
      }
      return h(PopupMenu, {
        open,
        onClose: () => setOpen(false),
        align,
        side: 'top',
        title: t('composer.mode'),
        items,
        selectedId: `mode:${current.id}`,
        onSelect: id => { void choose(id) },
        anchor: h('button', {
          ref: anchor,
          type: 'button',
          className: 'acp-chip acp-chip-mode',
          title: `${t('composer.mode')} · ${current.name}`,
          'aria-label': `${t('composer.mode')} · ${current.name}`,
          'aria-haspopup': 'menu',
          'aria-expanded': open,
          onMouseDown: keepFocus,
          onClick: () => {
            if (open !== true) setAlign(menuAlignOf(anchor))
            setOpen(value => !value)
          },
        },
        h('span', { className: 'acp-chip-icon', 'aria-hidden': true }, h(ModeIcon)),
        h('span', { className: 'acp-chip-label' }, current.name),
        h(GlyphChevron, { open })),
      })
    }

    /** The agent's plan as a compact chip with a checklist menu. */
    function PlanChip({ plan, t, keepFocus }) {
      const [open, setOpen] = React.useState(false)
      const [align, setAlign] = React.useState('right')
      const anchor = React.useRef(null)
      const done = plan.filter(entry => entry.status === 'completed').length
      const current = plan.find(entry => entry.status === 'in_progress')
      return h(PopupMenu, {
        open,
        onClose: () => setOpen(false),
        align,
        side: 'top',
        title: t('composer.plan'),
        anchor: h('button', {
          ref: anchor,
          type: 'button',
          className: 'acp-chip acp-chip-plan',
          title: current?.content ?? t('composer.plan'),
          'aria-label': `${t('composer.plan')} ${done}/${plan.length}`,
          'aria-haspopup': 'menu',
          'aria-expanded': open,
          onMouseDown: keepFocus,
          onClick: () => {
            if (open !== true) setAlign(menuAlignOf(anchor))
            setOpen(value => !value)
          },
        },
        h('span', { className: 'acp-chip-caption' }, t('composer.plan')),
        h('span', { className: 'acp-chip-label' }, `${done}/${plan.length}`),
        h(GlyphChevron, { open })),
        children: plan.map((entry, index) => h('div', {
          key: `${index}-${entry.content.slice(0, 16)}`,
          className: 'acp-plan-row',
          role: 'listitem',
        },
        h('span', { className: 'acp-plan-status', 'data-status': entry.status, 'aria-hidden': true },
          entry.status === 'completed' ? '✓' : entry.status === 'in_progress' ? '●' : '○'),
        h('span', { className: 'acp-plan-text' }, entry.content),
        entry.priority === 'high' ? h('span', { className: 'acp-plan-priority' }, t('composer.priorityHigh')) : null)),
      })
    }

    /** The agent's commands: a 32px selection circle matching the native + control. */
    function CommandsButton({ commands, t, keepFocus, onInsert }) {
      const [open, setOpen] = React.useState(false)
      const [align, setAlign] = React.useState('left')
      const anchor = React.useRef(null)
      const trigger = h('button', {
        ref: anchor,
        type: 'button',
        className: 'acp-add',
        title: t('composer.commands'),
        'aria-label': t('composer.commands'),
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        onMouseDown: keepFocus,
        onClick: () => {
          if (open !== true) setAlign(menuAlignOf(anchor))
          setOpen(value => !value)
        },
      }, h(GlyphPlus))
      return h(PopupMenu, {
        open,
        onClose: () => setOpen(false),
        align,
        side: 'top',
        title: t('composer.commands'),
        listClassName: 'acp-menu-commands',
        items: commands.map(command => ({
          id: command.name,
          label: h('span', { className: 'acp-command-wrap' },
            h('span', { className: 'acp-command-name' }, `/${command.name}`),
            command.description !== '' ? h('span', { className: 'acp-command-description' }, command.description) : null),
        })),
        onSelect: name => { setOpen(false); onInsert(name) },
        anchor: h(WithTooltip, { label: t('composer.commands') }, trigger),
      })
    }

    function isAllowOption(option) {
      const kind = String(option.kind ?? '')
      if (kind.startsWith('allow')) return true
      if (kind.startsWith('reject')) return false
      return /allow|approve/i.test(`${option.optionId ?? ''} ${option.name ?? ''}`)
    }

    function renderJsonValue(label, payload, key, t) {
      if (typeof Primitives.JsonBlock === 'function') {
        return h(Primitives.JsonBlock, {
          key,
          label,
          payload,
          defaultOpen: true,
          truncatedLabel: total => t('tool.truncated', { total }),
        })
      }
      return h('div', { key },
        h('div', { className: 'acp-tool-meta' }, label),
        h('pre', { className: 'acp-tool-pre' }, typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2)))
    }

    function renderPermissionDetail(detail, headline, t) {
      if (detail === undefined || detail === null) return null
      if (typeof detail === 'string') {
        if (detail === '' || detail === headline) return null
        if (!detail.includes('\n') && typeof Primitives.CommandText === 'function') {
          return h(Primitives.CommandText, { text: detail, label: headline, className: 'acp-permission-command' })
        }
        if (typeof Primitives.CodeBlock === 'function') {
          return h(Primitives.CodeBlock, {
            code: detail,
            showHeader: false,
            copyLabel: t('tool.copy'),
            copiedLabel: t('tool.copied'),
          })
        }
        return h('pre', { className: 'acp-tool-pre' }, detail)
      }
      return renderJsonValue('input', detail, 'perm-detail', t)
    }

    function closestSelector(element, selector) {
      return typeof element?.closest === 'function' ? element.closest(selector) : null
    }

    function PermissionPanel({ permission, t, sessionId, onError }) {
      const [busy, setBusy] = React.useState(false)
      const ime = useCompositionGuard()
      const answer = async (optionId) => {
        if (busy) return
        setBusy(true)
        try {
          await store.answerPermission(sessionId, permission.id, optionId)
        } catch (error) {
          onError?.(error?.message ?? String(error))
        } finally {
          setBusy(false)
        }
      }
      const options = permission.options ?? []
      const allow = options.filter(isAllowOption)
      const reject = options.filter(option => !isAllowOption(option))
      const toolCall = permission.toolCall
      const headline = permission.title !== ''
        ? permission.title
        : t('composer.permissionHint', { tool: permission.toolCallId })
      const rawDetail = toolCall?.rawInput !== undefined
        ? toolCall.rawInput
        : (permission.title === '' ? toolCall?.title : undefined)
      const detailNode = renderPermissionDetail(rawDetail, headline, t)
      const defaultAllow = allow.find(option => option.kind === 'allow_once')
        ?? (allow.length === 1 ? allow[0] : undefined)
      const defaultRejectId = reject.find(option => option.kind === 'reject_once')?.optionId
        ?? (reject.length === 1 ? reject[0].optionId : reject.length === 0 ? null : undefined)
      const onKeyDown = (event) => {
        const element = event.target
        if (busy || event.defaultPrevented) return
        if (closestSelector(element, 'input, textarea, select, [contenteditable="true"], [contenteditable=""]') !== null) return
        if (event.key !== 'Enter' && event.key !== 'Escape') return
        if (event.key === 'Enter' && closestSelector(element, 'button, a[href], [role="button"]') !== null) return
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
        if (ime.isActive(event)) return
        if (event.key === 'Enter' && defaultAllow !== undefined) {
          event.preventDefault()
          event.stopPropagation()
          void answer(defaultAllow.optionId)
        } else if (event.key === 'Escape' && defaultRejectId !== undefined) {
          event.preventDefault()
          event.stopPropagation()
          void answer(defaultRejectId)
        }
      }
      const label = (option) => {
        if (option.kind === 'allow_once') return t('composer.allowOnce')
        if (option.kind === 'allow_always') return t('composer.allowAlways')
        if (option.kind === 'reject_always') return t('composer.rejectAlways')
        if (option.kind === 'reject_once') return t('composer.reject')
        return option.name ?? option.optionId
      }
      return h('div', {
        className: 'acp-permission',
        'data-permission-id': permission.id,
        'aria-busy': busy ? 'true' : undefined,
        onKeyDown,
        ...ime.handlers,
      },
      h('div', { className: 'acp-permission-strip' },
        h(StatusDot, { state: busy ? 'busy' : 'connecting' }),
        t('composer.permission')),
      h('div', {
        className: 'acp-permission-body',
        tabIndex: 0,
        role: 'group',
        'aria-label': headline,
      },
      h('div', { className: 'acp-permission-headline' }, headline),
      detailNode),
      h('div', { className: 'acp-permission-actions' },
        ...reject.map(option => h(NativeButton, {
          key: option.optionId,
          variant: 'outline',
          size: 'md',
          kind: 'reject',
          disabled: busy,
          onClick: () => { void answer(option.optionId) },
        }, label(option))),
        ...allow.map(option => h(NativeButton, {
          key: option.optionId,
          variant: 'primary',
          size: 'md',
          disabled: busy,
          onClick: () => { void answer(option.optionId) },
        }, label(option))),
        reject.length === 0
          ? h(NativeButton, {
            variant: 'outline',
            size: 'md',
            kind: 'reject',
            disabled: busy,
            onClick: () => { void answer(null) },
          }, t('composer.cancel'))
          : null))
    }

    /** Locale-grouped token count. */
    function formatCount(value) {
      const number = Number(value)
      return Number.isFinite(number) ? number.toLocaleString() : String(value ?? '')
    }

/** An ACP cumulative cost as a localized currency string. */
    function formatCost(cost) {
      if (cost === null || typeof cost !== 'object') return ''
      const amount = Number(cost.amount)
      const currency = String(cost.currency ?? '')
      if (!Number.isFinite(amount) || currency === '') return ''
      try {
        return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount)
      } catch {
        return `${currency} ${amount.toFixed(2)}`
      }
    }

    /** Occupancy reading of one ACP `usage_update`, when the agent reports one. */
    function usageReading(usage) {
      if (usage === null || typeof usage !== 'object') return undefined
      const used = Number(usage.used)
      const size = Number(usage.size)
      if (!Number.isFinite(used) || !Number.isFinite(size) || size <= 0) return undefined
      return { used, size, percent: Math.max(0, Math.min(100, Math.round(used / size * 100))) }
    }

    const METER_RADIUS = 5.5
    const METER_CIRCUMFERENCE = 2 * Math.PI * METER_RADIUS

    /** Context-occupancy ring below the card, on the resident meter geometry. */
    function ContextMeter({ reading, cost, t }) {
      const costLabel = formatCost(cost)
      return h('span', {
        className: 'acp-meter',
        title: t('composer.usage', { used: formatCount(reading.used), size: formatCount(reading.size) })
          + (costLabel === '' ? '' : ` · ${costLabel}`),
      },
      h('svg', { viewBox: '0 0 14 14', width: 14, height: 14, 'aria-hidden': true, focusable: false },
        h('circle', { className: 'acp-meter-track', cx: 7, cy: 7, r: METER_RADIUS }),
        h('circle', {
          className: 'acp-meter-fill',
          cx: 7,
          cy: 7,
          r: METER_RADIUS,
          strokeDasharray: `${METER_CIRCUMFERENCE * reading.percent / 100} ${METER_CIRCUMFERENCE}`,
          transform: 'rotate(-90 7 7)',
        })),
      h('span', null, `${reading.percent}%`))
    }

    /** 32px submit circle matching native InputBar geometry: send arrow, spinner, or stop square. */
    function PrimaryButton({ mode, disabled, sending, label, onClick }) {
      const button = h('button', {
        type: 'button',
        className: 'acp-send',
        title: label,
        'aria-label': label,
        'aria-busy': sending === true ? 'true' : undefined,
        'data-sending': sending === true ? 'true' : undefined,
        disabled,
        onClick,
      },
      mode === 'stop'
        ? h('svg', { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, focusable: false },
          h('rect', { x: 3, y: 3, width: 10, height: 10, rx: 3, fill: 'currentColor' }))
        : sending === true
          ? h('svg', { className: 'acp-spin', viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, focusable: false },
            h('circle', { cx: 8, cy: 8, r: 6, fill: 'none', stroke: 'currentColor', strokeOpacity: 0.35, strokeWidth: 2 }),
            h('path', { d: 'M8 2a6 6 0 0 1 6 6', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' }))
          : h('svg', { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, focusable: false },
            h('path', {
              d: 'M8.3125 0.980183C8.66767 1.0531 8.97902 1.20418 9.2627 1.43233C9.48724 1.61297 9.73029 1.85793 9.97949 2.10714L14.707 6.83468L13.293 8.24874L9 3.95577V15.0417H7V3.95577L2.70703 8.24874L1.29297 6.83468L6.02051 2.10714C6.26971 1.85793 6.51277 1.61297 6.7373 1.43233C6.97662 1.23986 7.28445 1.04402 7.6875 0.980183C7.8973 0.947006 8.1031 0.95516 8.3125 0.980183Z',
              fill: 'currentColor',
            })))
      return h(WithTooltip, { label, disabled }, button)
    }

    function AcpComposer(props) {
      const { sessionId, t } = props
      const state = useAcpState(sessionId)
      const images = useAcpDraftImages(sessionId)
      useAcpPolling(sessionId)
      // The chain slot mounts only for the selected Session; treat that as
      // viewing it and clear the unread completed dot.
      React.useEffect(() => {
        store.setActiveSession(sessionId)
        return () => store.clearActiveSession(sessionId)
      }, [sessionId])
      const [draft, setDraftState] = React.useState(() => store.draftOf(sessionId))
      const setDraft = React.useCallback((value) => {
        setDraftState(value)
        store.rememberDraft(sessionId, value)
      }, [sessionId])
      const [sending, setSending] = React.useState(false)
      const [stopping, setStopping] = React.useState(false)
      const [localError, setLocalError] = React.useState(undefined)
      const [showLogs, setShowLogs] = React.useState(false)
      const [menuOpen, setMenuOpen] = React.useState(false)
      const [menuAlign, setMenuAlign] = React.useState('left')
      const [dragOver, setDragOver] = React.useState(false)
      const [previewImage, setPreviewImage] = React.useState(null)
      const rootRef = React.useRef(null)
      const textarea = React.useRef(null)
      const fileInput = React.useRef(null)
      const dragDepth = React.useRef(0)
      const agentAnchor = React.useRef(null)
      const ime = useCompositionGuard()
      useAcpPrependScrollGuard(rootRef, sessionId)

      React.useEffect(() => {
        if (previewImage !== null && !images.some(item => item.id === previewImage.id)) {
          setPreviewImage(null)
        }
      }, [images, previewImage])

      // The textarea grows with its text; .acp-scroll is the capped scrollport.
      React.useEffect(() => {
        const node = textarea.current
        if (node === null) return
        node.style.height = 'auto'
        node.style.height = `${node.scrollHeight}px`
      }, [draft])

      React.useEffect(() => {
        // Touch devices get no automatic focus: raising the keyboard when a
        // session attaches or a turn ends is not what the user asked for.
        if (isMobileDevice()) return
        if (state?.attached === true && state?.running !== true && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
          textarea.current?.focus()
        }
      }, [state?.attached, state?.running])

      React.useEffect(() => {
        if (state?.running !== true) setStopping(false)
      }, [state?.running])

      const backendId = state?.backendId ?? props.matched?.backendId
      const backendName = props.matched?.backendName ?? state?.backendName ?? 'ACP'
      const defaultMode = state?.defaultMode !== undefined
        ? state.defaultMode
        : (store.backends.find(entry => entry.id === backendId)?.defaultMode ?? null)
      const running = state?.running === true
      const connected = state?.status !== 'error'
      const attached = state?.attached === true
      const imageLimits = state?.imageLimits !== null && state?.imageLimits !== undefined ? state.imageLimits : null
      const imageCapability = state?.capabilities?.image
      const canAttachImages = attached === true && imageLimits !== null && imageCapability !== false
      const effectiveLimits = imageLimits ?? DEFAULT_IMAGE_LIMITS
      const acceptImages = Array.isArray(effectiveLimits.mediaTypes) && effectiveLimits.mediaTypes.length > 0
        ? effectiveLimits.mediaTypes.join(',')
        : DEFAULT_IMAGE_LIMITS.mediaTypes.join(',')
      const reading = usageReading(state?.usage ?? null)
      const modes = state?.modes ?? null
      const currentModeId = state?.currentModeId ?? modes?.currentModeId
      const planEntries = Array.isArray(state?.plan) ? state.plan : []
      const commands = Array.isArray(state?.commands) ? state.commands : []
      const backgroundTasks = Array.isArray(state?.backgroundTasks) ? state.backgroundTasks : []
      const backgroundTaskTitle = String(backgroundTasks[0]?.title || backgroundTasks[0]?.taskId || backgroundTasks[0]?.callId || '').slice(0, 80)
      const hasModes = Array.isArray(modes?.availableModes) && modes.availableModes.length > 0
      // ACP session modes have their own left select; a config option in the
      // 'mode' category would duplicate that control.
      const configOptions = (Array.isArray(state?.configOptions) ? state.configOptions : [])
        .filter(option => !(option.category === 'mode' && modes !== null && Array.isArray(modes.availableModes) && modes.availableModes.length > 0))
      const error = localError ?? state?.lastError ?? state?.__error

      // Chip presses must not pull focus out of the draft (the resident
      // composer suppresses the same mousedown).
      const keepFocus = (event) => {
        if (document.activeElement === textarea.current) event.preventDefault()
      }

      const startImageUpload = React.useCallback((draftId, file, mediaType, name) => {
        void store.uploadImage(sessionId, file, { mediaType, name }).then(
          (payload) => {
            const exists = store.draftImagesOf(sessionId).some(entry => entry.id === draftId)
            if (!exists) {
              void store.deleteStagedImage(sessionId, payload.receiptId)
              return
            }
            store.setDraftImages(sessionId, current => current.map(entry => entry.id === draftId
              ? {
                ...entry,
                status: 'ready',
                receiptId: payload.receiptId,
                image: payload.image,
                error: undefined,
                refused: false,
              }
              : entry))
          },
          (uploadError) => {
            const exists = store.draftImagesOf(sessionId).some(entry => entry.id === draftId)
            if (!exists) return
            const refused = uploadError?.code === 'session/attachment-invalid'
            store.setDraftImages(sessionId, current => current.map(entry => entry.id === draftId
              ? {
                ...entry,
                status: 'error',
                error: uploadError?.message ?? String(uploadError),
                refused,
              }
              : entry))
          },
        )
      }, [sessionId])

      const addImageFiles = React.useCallback((rawFiles) => {
        const files = Array.from(rawFiles ?? []).filter(file => file !== null && file !== undefined)
        if (files.length === 0) return
        if (!canAttachImages) {
          setLocalError(t('composer.imagesUnsupported'))
          return
        }
        const allowed = Array.isArray(effectiveLimits.mediaTypes) ? effectiveLimits.mediaTypes : DEFAULT_IMAGE_LIMITS.mediaTypes
        const maxSingle = Math.min(effectiveLimits.maxImageBytes ?? DEFAULT_IMAGE_LIMITS.maxImageBytes, effectiveLimits.maxMessageImageBytes ?? DEFAULT_IMAGE_LIMITS.maxMessageImageBytes)
        const maxCount = effectiveLimits.maxImagesPerMessage ?? DEFAULT_IMAGE_LIMITS.maxImagesPerMessage
        const maxTotal = effectiveLimits.maxMessageImageBytes ?? DEFAULT_IMAGE_LIMITS.maxMessageImageBytes
        const existing = store.draftImagesOf(sessionId)
        let runningCount = existing.length
        let runningBytes = existing.reduce((sum, item) => sum + (Number(item.bytes) || 0), 0)
        const accepted = []
        let firstError
        for (const file of files) {
          const mediaType = inferImageMediaType(file)
          if (!allowed.includes(mediaType)) {
            firstError ??= t('composer.imageTypeUnsupported', { type: mediaType || file.name || 'unknown' })
            continue
          }
          const size = Number(file.size) || 0
          if (size > maxSingle) {
            firstError ??= t('composer.imageTooLarge', { size: formatSize(maxSingle) })
            continue
          }
          if (runningCount + 1 > maxCount) {
            firstError ??= t('composer.tooManyImages', { count: maxCount })
            continue
          }
          if (runningBytes + size > maxTotal) {
            firstError ??= t('composer.imagesTooLarge', { size: formatSize(maxTotal) })
            continue
          }
          runningCount += 1
          runningBytes += size
          accepted.push({
            id: `draft-img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
            file,
            name: typeof file.name === 'string' && file.name !== '' ? file.name : t('composer.imageDefaultName'),
            mediaType,
            bytes: size,
            previewUrl: createPreviewUrl(file),
            status: 'uploading',
          })
        }
        if (firstError !== undefined) setLocalError(firstError)
        else setLocalError(undefined)
        if (accepted.length === 0) return
        store.setDraftImages(sessionId, current => [...current, ...accepted])
        for (const item of accepted) {
          startImageUpload(item.id, item.file, item.mediaType, item.name)
        }
      }, [canAttachImages, effectiveLimits, sessionId, startImageUpload, t])

      const removeImage = React.useCallback((draftId) => {
        const existing = store.draftImagesOf(sessionId).find(entry => entry.id === draftId)
        if (existing === undefined) return
        revokePreviewUrl(existing.previewUrl)
        if (existing.receiptId !== undefined) void store.deleteStagedImage(sessionId, existing.receiptId)
        store.setDraftImages(sessionId, current => current.filter(entry => entry.id !== draftId))
      }, [sessionId])

      const retryImage = React.useCallback((draftId) => {
        const existing = store.draftImagesOf(sessionId).find(entry => entry.id === draftId)
        if (existing === undefined || existing.refused) return
        store.setDraftImages(sessionId, current => current.map(entry => entry.id === draftId
          ? { ...entry, status: 'uploading', error: undefined }
          : entry))
        startImageUpload(existing.id, existing.file, existing.mediaType, existing.name)
      }, [sessionId, startImageUpload])

      const uploadingCount = images.filter(item => item.status === 'uploading').length
      const failedCount = images.filter(item => item.status === 'error').length
      const hasDraftContent = draft.trim() !== '' || images.length > 0

      const send = async () => {
        const text = draft.trim()
        const currentImages = store.draftImagesOf(sessionId)
        if ((text === '' && currentImages.length === 0) || running || sending) return
        if (currentImages.some(item => item.status === 'uploading')) {
          setLocalError(t('composer.imageWaitUpload'))
          return
        }
        if (currentImages.some(item => item.status === 'error')) {
          setLocalError(t('composer.imageFixFailed'))
          return
        }
        const readyImages = currentImages.filter(item => item.status === 'ready')
        setDraft('')
        if (readyImages.length > 0) store.setDraftImages(sessionId, [])
        setSending(true)
        setLocalError(undefined)
        try {
          await store.prompt(sessionId, text, readyImages)
          for (const item of readyImages) revokePreviewUrl(item.previewUrl)
        } catch (promptError) {
          setDraft(text)
          if (readyImages.length > 0) {
            store.setDraftImages(sessionId, current => [...readyImages, ...current])
          }
          setLocalError(promptError.message ?? String(promptError))
        } finally {
          setSending(false)
          // Desktop restores the caret for the next message. On touch, leave
          // focus alone: re-focusing can raise the keyboard again (and the
          // page zoom behind it) while the reply is what the user asked for.
          if (!isMobileDevice()) window.setTimeout(() => textarea.current?.focus(), 0)
        }
      }
      const stop = async () => {
        if (stopping) return
        setStopping(true)
        setLocalError(undefined)
        try {
          await store.cancel(sessionId)
          window.setTimeout(() => {
            const current = store.stateOf(sessionId)
            if (current?.running === true) setLocalError(t('composer.stopTimeout'))
          }, 10_000)
        } catch (cancelError) {
          setStopping(false)
          setLocalError(cancelError.message ?? String(cancelError))
        }
      }

      const insertCommand = (name) => {
        const base = draft
        const separator = base === '' || /\s$/u.test(base) ? '' : ' '
        setDraft(`${base}${separator}/${name} `)
        window.setTimeout(() => textarea.current?.focus(), 0)
      }

      const onPaste = (event) => {
        const clipboard = event?.clipboardData
        if (clipboard === undefined || clipboard === null) return
        const pasted = []
        if (clipboard.items !== undefined && clipboard.items !== null) {
          for (const item of Array.from(clipboard.items)) {
            if (item?.kind === 'file') {
              const file = item.getAsFile?.()
              if (file !== null && file !== undefined) pasted.push(file)
            }
          }
        }
        if (pasted.length === 0 && clipboard.files !== undefined && clipboard.files !== null) {
          for (const file of Array.from(clipboard.files)) pasted.push(file)
        }
        const imageFiles = pasted.filter(file => inferImageMediaType(file).startsWith('image/'))
        if (imageFiles.length === 0) return
        event.preventDefault()
        addImageFiles(imageFiles)
      }

      const hasFilesTransfer = (transfer) => {
        if (transfer === undefined || transfer === null) return false
        const types = Array.from(transfer.types ?? [])
        return types.includes('Files') || (transfer.files?.length ?? 0) > 0
      }

      const onDragEnter = (event) => {
        if (!hasFilesTransfer(event?.dataTransfer)) return
        event.preventDefault()
        dragDepth.current += 1
        setDragOver(true)
      }

      const onDragOver = (event) => {
        if (!hasFilesTransfer(event?.dataTransfer)) return
        event.preventDefault()
        if (event.dataTransfer) event.dataTransfer.dropEffect = canAttachImages ? 'copy' : 'none'
      }

      const onDragLeave = (event) => {
        if (dragDepth.current <= 0) return
        dragDepth.current -= 1
        if (dragDepth.current === 0) setDragOver(false)
      }

      const onDrop = (event) => {
        dragDepth.current = 0
        setDragOver(false)
        if (!hasFilesTransfer(event?.dataTransfer)) return
        event.preventDefault()
        const dropped = Array.from(event.dataTransfer.files ?? [])
        if (dropped.length > 0) addImageFiles(dropped)
      }

      const status = state === undefined
        ? { tone: 'idle', dot: 'connecting', text: t('composer.connecting', { name: backendName }) }
        : running || sending
          ? {
            tone: 'idle',
            dot: 'busy',
            text: running && backgroundTasks.length > 0
              ? (backgroundTasks.length === 1
                ? t('composer.backgroundTask', { title: backgroundTaskTitle })
                : t('composer.backgroundTasks', { count: backgroundTasks.length }))
              : t('composer.running'),
          }
          : !connected
            ? { tone: 'error', dot: 'error', text: t('composer.error') }
            : { tone: 'idle', dot: 'idle', text: t('composer.ready') }
      const primary = running
        ? {
          mode: 'stop',
          disabled: stopping,
          sending: false,
          label: stopping ? t('composer.stopping') : t('composer.stop'),
          onClick: stop,
        }
        : {
          mode: 'send',
          disabled: !hasDraftContent || attached !== true || sending || uploadingCount > 0 || failedCount > 0,
          sending,
          label: t('composer.send'),
          onClick: send,
        }

      return h('div', { ref: rootRef, className: 'acp-root acp-slot' },
        showLogs === true
          ? h('div', { className: 'acp-banner' },
            h('div', null, t('composer.logsHint')),
            h('pre', null, [
              ...(Array.isArray(state?.debug) ? state.debug.map(entry => `${new Date(entry.time).toLocaleTimeString()}  ${entry.message}`) : []),
              ...(typeof state?.stderrTail === 'string' && state.stderrTail.trim() !== ''
                ? ['--- stderr ---', state.stderrTail.trim().slice(-4000)]
                : []),
            ].join('\n') || '—'))
          : null,
        state?.contextReset === true
          ? h('div', { className: 'acp-banner', 'data-tone': 'warn' }, t('composer.contextReset'))
          : null,
        error !== undefined && error !== null
          ? h('div', { className: 'acp-banner', 'data-tone': 'error' }, String(error))
          : null,
        Array.isArray(state?.permissions)
          ? state.permissions.map(permission => h(PermissionPanel, {
            key: permission.id, permission, t, sessionId, onError: setLocalError,
          }))
          : null,
        h('div', {
          className: 'acp-card',
          'data-drag-over': dragOver && canAttachImages ? 'true' : undefined,
          onDragEnter,
          onDragOver,
          onDragLeave,
          onDrop,
        },
        dragOver && canAttachImages
          ? h('div', { className: 'acp-drop-hint', 'aria-hidden': true }, t('composer.imageDropTitle'))
          : null,
        h(ImagePreviewRail, {
          images,
          t,
          onRemove: removeImage,
          onRetry: retryImage,
          onOpen: setPreviewImage,
        }),
        h('div', { className: 'acp-scroll' },
          h('textarea', {
            ref: textarea,
            className: 'acp-textarea',
            value: draft,
            placeholder: state === undefined
              ? t('composer.connecting', { name: backendName })
              : t('composer.placeholder', { name: backendName }),
            disabled: attached !== true,
            rows: 1,
            onChange: event => setDraft(event.target.value),
            onPaste,
            ...ime.handlers,
            onKeyDown: (event) => {
              if (event.key === 'Enter' && !event.shiftKey && !ime.isActive(event)) {
                event.preventDefault()
                if (running) {
                  // ACP has no steering queue: the draft waits for this turn.
                  const wait = t('composer.wait')
                  setLocalError(wait)
                  window.setTimeout(() => setLocalError(current => current === wait ? undefined : current), 4000)
                } else void send()
              }
            },
          })),
        h('div', { className: 'acp-bar' },
          canAttachImages || commands.length > 0 || hasModes
            ? h('div', { className: 'acp-tools' },
              canAttachImages
                ? h(React.Fragment, null,
                  h('input', {
                    ref: fileInput,
                    type: 'file',
                    className: 'acp-file-input',
                    accept: acceptImages,
                    multiple: true,
                    onChange: (event) => {
                      addImageFiles(event.target.files)
                      event.target.value = ''
                    },
                  }),
                  h(WithTooltip, { label: t('composer.attachImage') },
                    h('button', {
                      type: 'button',
                      className: 'acp-add acp-attach-image',
                      title: t('composer.attachImage'),
                      'aria-label': t('composer.attachImage'),
                      onMouseDown: keepFocus,
                      onClick: () => fileInput.current?.click?.(),
                    }, h(ImageIcon))))
                : null,
              commands.length > 0
                ? h(CommandsButton, { commands, t, keepFocus, onInsert: insertCommand })
                : null,
              h(ModeChip, { modes, currentModeId, defaultMode, backendId, t, sessionId, onError: setLocalError, keepFocus }))
            : null,
          h('div', { className: 'acp-trailing' },
            h(PopupMenu, {
              open: menuOpen,
              onClose: () => setMenuOpen(false),
              align: menuAlign,
              side: 'top',
              title: t('composer.agentMenu'),
              items: [
                { id: 'logs', label: t('composer.logs') },
              ],
              selectedIds: showLogs ? ['logs'] : [],
              onSelect: (id) => {
                setMenuOpen(false)
                if (id === 'logs') setShowLogs(value => !value)
              },
              anchor: h('button', {
                ref: agentAnchor,
                type: 'button',
                className: 'acp-chip acp-chip-agent',
                'aria-haspopup': 'menu',
                'aria-expanded': menuOpen,
                'aria-label': `${t('composer.attachedTo')} · ${backendName}`,
                title: `${t('composer.attachedTo')} · ${backendName}`,
                onMouseDown: keepFocus,
                onClick: () => {
                  if (menuOpen !== true) setMenuAlign(menuAlignOf(agentAnchor))
                  setMenuOpen(value => !value)
                },
              },
              h(StatusDot, { state: running || sending ? 'busy' : connected ? 'idle' : 'error' }),
              h('span', { className: 'acp-chip-label' }, backendName),
              h(GlyphChevron, { open: menuOpen })),
            }),
            ...configOptions.map(option => h(ConfigChip, {
              key: option.id, option, t, sessionId, onError: setLocalError, keepFocus,
            })),
            planEntries.length > 0 ? h(PlanChip, { plan: planEntries, t, keepFocus }) : null,
            h(PrimaryButton, primary))),
        ),
        previewImage !== null
          ? (typeof Primitives.ImageLightbox === 'function'
            ? h(Primitives.ImageLightbox, {
              src: previewImage.previewUrl,
              alt: previewImage.name || t('composer.imageDefaultName'),
              labels: { dialog: t('composer.imagePreview'), close: t('composer.imageClosePreview') },
              onClose: () => setPreviewImage(null),
            })
            : h('div', {
              className: 'acp-lightbox-fallback',
              role: 'dialog',
              'aria-modal': 'true',
              'aria-label': t('composer.imagePreview'),
              onClick: () => setPreviewImage(null),
            }, h('img', { src: previewImage.previewUrl, alt: previewImage.name || t('composer.imageDefaultName') })))
          : null,
        h('div', { className: 'acp-dock' },
          h('span', { className: 'acp-status', 'data-tone': status.tone },
            h(StatusDot, { state: status.dot }),
            status.text),
          reading !== undefined ? h(ContextMeter, { reading, cost: state?.usage?.cost, t }) : null))
    }

    // ------------------------------------------------------------------ tool view

    function parseJson(text) {
      if (typeof text !== 'string' || text.trim() === '') return undefined
      try { return JSON.parse(text) } catch { return undefined }
    }

    function toolStatusLabel(status, t) {
      if (status === 'completed') return t('tool.completed')
      if (status === 'failed') return t('tool.failed')
      if (status === 'in_progress') return t('tool.running')
      return t('tool.pending')
    }

    function NativeInput(props) {
      if (typeof Primitives.Input === 'function') return h(Primitives.Input, props)
      return h('input', { ...props, className: ['acp-input', props.className].filter(Boolean).join(' ') })
    }

    function NativeSwitch({ checked, onChange, label }) {
      if (typeof Primitives.Switch === 'function') {
        return h(Primitives.Switch, { checked, onChange, label })
      }
      return h('input', {
        type: 'checkbox',
        checked,
        'aria-label': label,
        onChange: event => onChange(event.target.checked),
      })
    }

    function toolStatusOf(props) {
      const { phase, block, callId } = props
      const settled = phase === 'result'
      const args = settled ? parseJson(block?.call?.argsRaw) : parseJson(block?.argsRaw)
      const meta = settled && block?.meta !== null && typeof block?.meta === 'object' ? block.meta.acp : undefined
      const title = meta?.title ?? args?.title ?? callId
      const kind = meta?.kind ?? args?.kind
      const status = meta?.status ?? (settled ? (block?.isError === true ? 'failed' : 'completed') : args?.status ?? 'pending')
      return { settled, args, meta, title, kind, status }
    }

    function renderAcpToolBody({ settled, block, textBlocks, resultImages, diffs, rawInput, rawOutput, status, inspect, loadImage, renderFactorySlot, t }) {
      const diffLabels = {
        codeLabel: t('tool.code'),
        wrapLabel: t('tool.wrap'),
        unwrapLabel: t('tool.unwrap'),
        copy: t('tool.copy'),
        copied: t('tool.copied'),
        collapseAria: t('tool.collapse'),
        expandAria: count => t('tool.expand', { count }),
        collapse: t('tool.collapse'),
        expand: count => t('tool.expand', { count }),
      }
      return [
        resultImages.length > 0
          ? (typeof renderFactorySlot === 'function' && typeof loadImage === 'function'
            ? h('div', { key: 'images', className: 'acp-tool-images' },
              renderFactorySlot('conversation.images.content', {
                images: resultImages,
                loadImage,
                align: 'start',
              }))
            : h('div', { key: 'images-meta', className: 'acp-tool-meta' },
              resultImages.map(entry => `${entry.attachment.mediaType ?? 'image'} (${entry.attachment.width ?? '?'}x${entry.attachment.height ?? '?'})`).join(', ')))
          : null,
        ...textBlocks.map((text, index) => h('pre', { key: `text-${index}`, className: 'acp-tool-pre' }, text)),
        diffs.length > 0 && typeof Primitives.DiffBlock === 'function'
          ? h(Primitives.DiffBlock, {
            key: 'diffs-native',
            diffs: diffs.map(diff => ({
              path: String(diff.path ?? ''),
              oldText: typeof diff.oldText === 'string' ? diff.oldText : null,
              newText: typeof diff.newText === 'string' ? diff.newText : '',
            })),
            maxLines: 9,
            labels: diffLabels,
          })
          : diffs.map((diff, index) => h('div', { key: `diff-${index}` },
            h('div', { className: 'acp-tool-meta' }, String(diff.path ?? '')),
            h('pre', { className: 'acp-tool-pre' }, `${diff.oldText ?? ''}\n→\n${diff.newText ?? ''}`))),
        rawInput !== undefined ? renderJsonValue('input', rawInput, 'json-in', t) : null,
        rawOutput !== undefined ? renderJsonValue('output', rawOutput, 'json-out', t) : null,
        settled && block?.error !== undefined
          ? h('div', { key: 'err', className: 'acp-fail' },
            `${block.error.name ?? 'error'}${block.error.code === undefined ? '' : ` (${block.error.code})`}`
            + (block.error.reason === undefined ? '' : `: ${block.error.reason}`))
          : null,
        resultImages.length === 0 && textBlocks.length === 0 && diffs.length === 0 && rawInput === undefined && rawOutput === undefined && !(settled && block?.error !== undefined)
          ? h('div', { key: 'empty', className: 'acp-tool-meta' }, toolStatusLabel(status, t))
          : null,
        typeof inspect === 'function' && typeof Primitives.InspectButton === 'function'
          ? h(Primitives.InspectButton, { key: 'inspect', label: t('tool.inspect'), onClick: inspect })
          : null,
      ]
    }

    function renderAcpToolView(props, open, toggle) {
      const { block, callId, inspect, loadImage, renderFactorySlot, t } = props
      const { settled, meta, title, kind, status } = toolStatusOf(props)
      const content = Array.isArray(meta?.content) ? meta.content : []
      const textBlocks = content
        .map(entry => entry?.type === 'content' ? entry.content : entry)
        .filter(entry => entry !== null && typeof entry === 'object' && entry.type === 'text')
        .map(entry => String(entry.text ?? ''))
      const resultImages = settled && Array.isArray(block?.content)
        ? block.content
          .filter(entry => entry !== null && typeof entry === 'object' && entry.type === 'image' && entry.attachment !== null && entry.attachment !== undefined)
          .map(entry => ({ attachment: entry.attachment }))
        : []
      const diffs = content.filter(entry => entry?.type === 'diff')
      const rawInput = meta?.rawInput ?? (settled ? parseJson(block?.call?.argsRaw) : parseJson(block?.argsRaw))?.rawInput
      const rawOutput = meta?.rawOutput
      const hasBody = resultImages.length > 0 || textBlocks.length > 0 || diffs.length > 0 || rawInput !== undefined || rawOutput !== undefined || (settled && block?.error !== undefined)
      const dotState = status === 'completed' ? 'running' : status === 'failed' ? 'error' : status === 'in_progress' ? 'connecting' : 'idle'
      const bodyNodes = open
        ? renderAcpToolBody({ settled, block, textBlocks, resultImages, diffs, rawInput, rawOutput, status, inspect, loadImage, renderFactorySlot, t })
        : undefined

      if (typeof Primitives.DisclosureRow === 'function') {
        return h('div', { className: 'acp-root acp-tool', 'data-inspect-scope': '', 'data-acp-tool': callId, 'data-state': status },
          h(Primitives.DisclosureRow, {
            icon: h(StatusDot, { state: dotState }),
            title: String(title),
            open: open && hasBody,
            expandable: hasBody,
            running: status === 'in_progress' || status === 'pending',
            expandOnRowClick: true,
            keepContentWhenOpen: true,
            onToggle: toggle,
            collapsedContent: h('span', { className: 'acp-tool-summary' },
              kind !== undefined && kind !== '' ? h('span', { className: 'acp-tool-kind' }, String(kind)) : null,
              h('span', { className: 'acp-tool-meta' }, toolStatusLabel(status, t))),
          }, open && hasBody ? h('div', { className: 'acp-tool-body-native' }, ...(bodyNodes ?? [])) : undefined))
      }

      return h('div', { className: 'acp-root acp-tool', 'data-inspect-scope': '', 'data-acp-tool': callId, 'data-state': status },
        h('div', {
          className: 'acp-tool-head', role: 'button', tabIndex: 0,
          onClick: toggle,
          onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle() } },
          'aria-expanded': open,
          title: open ? t('tool.hide') : t('tool.show'),
        },
        h(StatusDot, { state: dotState }),
        h('span', { className: 'acp-tool-title' }, String(title)),
        kind !== undefined && kind !== '' ? h('span', { className: 'acp-tool-kind' }, String(kind)) : null,
        h('span', { className: 'acp-spacer' }),
        h('span', { className: 'acp-tool-meta' }, toolStatusLabel(status, t)),
        h('span', { className: 'acp-tool-meta', 'aria-hidden': true }, open ? '▴' : '▾')),
        open ? h('div', { className: 'acp-tool-body' }, ...(bodyNodes ?? [])) : null)
    }

    function NativeDisclosedToolView(props) {
      const { expanded, toggle } = props.useDisclosure()
      return renderAcpToolView(props, expanded === true, toggle)
    }

    function FallbackDisclosedToolView(props) {
      const [open, setOpen] = React.useState(false)
      const { status } = toolStatusOf(props)
      React.useEffect(() => {
        if (status === 'failed') setOpen(true)
      }, [status])
      return renderAcpToolView(props, open, () => setOpen(value => !value))
    }

    function AcpToolView(props) {
      if (props.toolName !== 'acp') return null
      if (typeof props.useDisclosure === 'function') {
        return h(NativeDisclosedToolView, props)
      }
      return h(FallbackDisclosedToolView, props)
    }

    // ------------------------------------------------------------------ settings

    function AgentRow({ agent, index, knownModes, onChange, onRemove, onTest, testing, result, t }) {
      const set = patch => onChange(index, { ...agent, ...patch })
      const [argsDraft, setArgsDraft] = React.useState((agent.args ?? []).join('\n'))
      React.useEffect(() => { setArgsDraft((agent.args ?? []).join('\n')) }, [agent.id])
      const envText = React.useMemo(() => JSON.stringify(agent.env ?? {}, null, 2), [agent.env])
      const [envDraft, setEnvDraft] = React.useState(envText)
      const [envError, setEnvError] = React.useState(undefined)
      React.useEffect(() => { setEnvDraft(envText); setEnvError(undefined) }, [envText])
      const modes = Array.isArray(knownModes) ? knownModes : []
      const configuredMode = typeof agent.defaultMode === 'string' ? agent.defaultMode.trim() : ''
      const hasCustomMode = configuredMode !== '' && !modes.some(mode => mode.id === configuredMode)
      const commitEnv = (text) => {
        setEnvDraft(text)
        try {
          const value = text.trim() === '' ? {} : JSON.parse(text)
          if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('object required')
          for (const entry of Object.values(value)) {
            if (typeof entry !== 'string') throw new Error('string values required')
          }
          setEnvError(undefined)
          set({ env: value })
        } catch {
          setEnvError(t('settings.invalidEnv'))
        }
      }
      return h('div', { className: 'acp-settings-card' },
        h('div', { className: 'acp-row' },
          h('div', { className: 'acp-field', style: { flex: '2 1 220px' } },
            h('label', null, t('settings.name')),
            h(NativeInput, {
              value: agent.name,
              onChange: event => set({ name: event.target.value }),
            })),
          h('div', { className: 'acp-switch-row' },
            h(NativeSwitch, {
              checked: agent.enabled !== false,
              label: t('settings.enabled'),
              onChange: next => set({ enabled: next }),
            }),
            h('span', null, t('settings.enabled')))),
        h('div', { className: 'acp-field' },
          h('label', null, t('settings.command')),
          h(NativeInput, {
            value: agent.command,
            spellCheck: false,
            onChange: event => set({ command: event.target.value }),
          })),
        h('div', { className: 'acp-field' },
          h('label', null, t('settings.args')),
          h('textarea', {
            className: 'acp-textarea-input', value: argsDraft, spellCheck: false,
            onChange: event => {
              const text = event.target.value
              setArgsDraft(text)
              set({ args: text.split('\n').map(line => line.trim()).filter(line => line !== '') })
            },
          })),
        h('div', { className: 'acp-field' },
          h('label', null, t('settings.defaultMode')),
          modes.length > 0
            ? h('select', {
              className: 'acp-input',
              'aria-label': t('settings.defaultMode'),
              value: configuredMode,
              onChange: event => {
                const value = event.target.value
                set({ defaultMode: value === '' ? undefined : value })
              },
            },
            h('option', { value: '' }, t('settings.defaultModeAgent')),
            ...modes.map(mode => h('option', { key: mode.id, value: mode.id }, mode.name)),
            hasCustomMode
              ? h('option', { value: configuredMode }, t('settings.defaultModeCustom', { id: configuredMode }))
              : null)
            : h(NativeInput, {
              value: agent.defaultMode ?? '',
              placeholder: t('settings.defaultModePlaceholder'),
              'aria-label': t('settings.defaultMode'),
              spellCheck: false,
              onChange: event => {
                const value = event.target.value
                set({ defaultMode: value === '' ? undefined : value })
              },
            }),
          h('div', { className: 'acp-muted' }, t('settings.defaultModeHint'))),
        h('div', { className: 'acp-field' },
          h('label', null, t('settings.env')),
          h('textarea', {
            className: 'acp-input acp-textarea-input', value: envDraft, spellCheck: false,
            onChange: event => commitEnv(event.target.value),
          }),
          envError !== undefined ? h('div', { className: 'acp-fail' }, envError) : null),
        h('div', { className: 'acp-actions' },
          h(NativeButton, { variant: 'outline', disabled: testing, onClick: () => onTest(index) }, testing ? t('settings.testing') : t('settings.test')),
          h(NativeButton, { variant: 'outline', kind: 'reject', onClick: () => onRemove(index) }, t('settings.remove')),
          result !== undefined
            ? h('span', { className: result.ok === true ? 'acp-ok' : 'acp-fail' },
              result.ok === true
                ? t('settings.testOk', {
                  name: result.agentInfo?.name ?? 'agent',
                  version: result.agentInfo?.version ?? '',
                  protocol: result.protocolVersion ?? '?',
                }) + (result.capabilities?.promptCapabilities?.image === true
                  ? t('settings.testImageYes')
                  : t('settings.testImageNo'))
                : t('settings.testFail', { message: result.message ?? 'unknown error' }))
            : null))
    }

    function AgentsSection(props) {
      const { t } = props
      const [config, setConfig] = React.useState(undefined)
      const [agents, setAgents] = React.useState([])
      const [status, setStatus] = React.useState(undefined)
      const [error, setError] = React.useState(undefined)
      const [testing, setTesting] = React.useState({})
      const [results, setResults] = React.useState({})
      const [saving, setSaving] = React.useState(false)

      const load = React.useCallback(async () => {
        setError(undefined)
        try {
          const payload = await api('/config')
          setConfig(payload)
          setAgents(Array.isArray(payload.agents) ? payload.agents : [])
        } catch (loadError) {
          setError(t('settings.loadFail', { message: loadError.message ?? String(loadError) }))
        }
      }, [t])

      React.useEffect(() => { void load() }, [load])

      const save = async () => {
        setSaving(true)
        setError(undefined)
        setStatus(undefined)
        try {
          const payload = await api('/config', { method: 'PUT', body: { agents } })
          setConfig(payload)
          setAgents(payload.agents)
          setStatus(t('settings.saved'))
          await store.refreshSessions().catch(() => {})
        } catch (saveError) {
          setError(t('settings.saveFail', { message: saveError.message ?? String(saveError) }))
        } finally {
          setSaving(false)
        }
      }

      const test = async (index) => {
        const agent = agents[index]
        if (agent === undefined) return
        setTesting(previous => ({ ...previous, [index]: true }))
        setResults(previous => ({ ...previous, [index]: undefined }))
        try {
          const payload = await api('/test', { method: 'POST', body: { agent } })
          setResults(previous => ({ ...previous, [index]: payload }))
        } catch (testError) {
          setResults(previous => ({ ...previous, [index]: { ok: false, message: testError.message ?? String(testError) } }))
        } finally {
          setTesting(previous => ({ ...previous, [index]: false }))
        }
      }

      return h('div', { className: 'acp-root acp-settings' },
        h('div', null,
          h('div', { style: { fontSize: 15, fontWeight: 600 } }, t('settings.title')),
          h('div', { className: 'acp-muted', style: { marginTop: 4 } }, t('settings.intro'))),
        agents.length === 0
          ? h('div', { className: 'acp-muted' }, t('settings.empty'))
          : agents.map((agent, index) => h(AgentRow, {
            key: `${agent.id}-${index}`,
            agent,
            index,
            knownModes: config?.knownModes?.[agent.id] ?? [],
            t,
            testing: testing[index] === true,
            result: results[index],
            onChange: (changedIndex, next) => setAgents(current => current.map((entry, entryIndex) => entryIndex === changedIndex ? next : entry)),
            onRemove: (removedIndex) => setAgents(current => current.filter((_, entryIndex) => entryIndex !== removedIndex)),
            onTest: (testedIndex) => { void test(testedIndex) },
          })),
        h('div', { className: 'acp-actions' },
          h(NativeButton, {
            variant: 'outline',
            onClick: () => setAgents(current => [...current, {
              id: `agent-${Date.now().toString(36)}`,
              name: 'New agent',
              command: '',
              args: [],
              env: {},
              enabled: true,
            }]),
          }, t('settings.add')),
          h(NativeButton, {
            variant: 'outline',
            onClick: () => {
              const examples = Array.isArray(config?.examples) ? config.examples : []
              setAgents(current => {
                const known = new Set(current.map(agent => agent.id))
                return [...current, ...examples.filter(example => !known.has(example.id)).map(example => ({ ...example }))]
              })
            },
          }, t('settings.addExample')),
          h(NativeButton, { variant: 'primary', disabled: saving, onClick: () => { void save() } }, saving ? t('settings.saving') : t('settings.save')),
          h(NativeButton, { variant: 'outline', onClick: () => { void load() } }, t('common.refresh')),
          status !== undefined ? h('span', { className: 'acp-ok' }, status) : null),
        error !== undefined ? h('div', { className: 'acp-fail' }, error) : null,
        config?.path !== undefined ? h('div', { className: 'acp-muted' }, t('settings.configPath', { path: config.path })) : null,
        h('div', { className: 'acp-muted' }, t('settings.help')),
        h('div', { className: 'acp-muted' }, t('settings.proxyNote')),
        h('div', { className: 'acp-muted' }, t('settings.toolNote')))
    }

    // ------------------------------------------------------------------ apply

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'acp-client: dictionaries')
      ctx.effect(() => {
        const element = document.createElement('style')
        element.setAttribute('data-plugin', '@local/dsh-acp-client')
        element.textContent = CSS
        document.head.append(element)
        return () => element.remove()
      }, 'acp-client: stylesheet')
      const t = ctx.locale.bind(NS)

      // Register the replacement before disposing the previous one so a
      // sync re-evaluation cannot momentarily fall through to the native bar.
      let disposeChain
      const mountChain = () => {
        const nextDispose = ctx.slots.inject(CHAIN_SLOT, () => ctx.slots.register({
          name: CHAIN_SLOT,
          priority: 10,
          locale: NS,
          select: (owner) => {
            if (owner.sessionId === undefined) return null
            const entry = store.sessions.get(owner.sessionId)
            return entry === undefined ? null : { backendId: entry.backendId, backendName: entry.backendName }
          },
        }, AcpComposer))
        disposeChain?.()
        disposeChain = nextDispose
      }
      store.chainRefresh = mountChain
      mountChain()
      ctx.effect(() => () => { disposeChain?.() }, 'acp-client: composer chain')

      ctx.slots.inject(PICKER_SLOT, () => ctx.slots.register({
        name: PICKER_SLOT,
        id: 'acp-backend',
        order: 20,
        label: () => t('picker.label'),
        locale: NS,
      }, BackendPicker))

      ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
        name: 'tool.call.toolview',
        key: 'acp',
        locale: NS,
      }, AcpToolView))

      // Mount the ACP leading status dot while the native row is idle.
      ctx.slots.inject('sidebar.session.row.leading', () => ctx.slots.register({
        name: 'sidebar.session.row.leading',
        id: 'acp-running',
        order: 20,
        locale: NS,
      }, AcpSidebarDot))

      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: 'acp-agents',
        order: 30,
        label: () => t('settings.nav'),
        locale: NS,
      }, AgentsSection))

      // Poll quickly while an ACP turn is running (for off-screen sidebar
      // dots) or while bootstrapping after an early HTTP/auth failure.
      ctx.effect(() => {
        let stopped = false
        let last = Date.now()
        let failureCount = 0
        const retryDelay = () => {
          const delays = [1000, 2000, 5000, 10_000, 30_000]
          return delays[Math.min(Math.max(failureCount - 1, 0), delays.length - 1)]
        }
        const runRefresh = () => {
          if (stopped || store.sessionsInFlight !== undefined) return
          last = Date.now()
          void store.refreshSessions()
            .then(() => { failureCount = 0 })
            .catch(() => { failureCount += 1 })
        }
        runRefresh()
        const tick = () => {
          if (stopped || store.sessionsInFlight !== undefined) return
          const fast = [...store.sessions.values()].some(entry => entry.running === true)
          const bootstrapRetry = !store.sessionsLoaded || store.lastSessionsError !== undefined
          const interval = fast ? 1000 : bootstrapRetry ? retryDelay() : 30_000
          if (Date.now() - last + 50 < interval) return
          runRefresh()
        }
        const timer = window.setInterval(tick, 1000)
        const onFocus = () => {
          if (Date.now() - last >= 1000) runRefresh()
        }
        const onVisibility = () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'visible' && Date.now() - last >= 1000) {
            runRefresh()
          }
        }
        window.addEventListener?.('focus', onFocus)
        if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', onVisibility)
        return () => {
          stopped = true
          window.clearInterval(timer)
          window.removeEventListener?.('focus', onFocus)
          if (typeof document !== 'undefined') document.removeEventListener?.('visibilitychange', onVisibility)
        }
      }, 'acp-client: session roster poll')
    }

    return {
      inject: ['slots', 'locale'],
      apply,
    }
  },
})
