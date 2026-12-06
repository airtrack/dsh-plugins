window.__ModuleLoader__.load({
  id: '@local/dsh-acp-client',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'acpClient'
    const CHAIN_SLOT = 'conversation.composer'
    const PICKER_SLOT = 'conversation.input.right'

    // ------------------------------------------------------------------ copy

    const en = {
      'picker.label': 'ACP agent',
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
      'composer.detach': 'Detach agent',
      'composer.model': 'Model',
      'composer.effort': 'Reasoning',
      'composer.mode': 'Mode',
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
      'tool.pending': 'pending',
      'tool.running': 'running',
      'tool.completed': 'done',
      'tool.failed': 'failed',
      'tool.show': 'Show details',
      'tool.hide': 'Hide details',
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
      'settings.enabled': 'Enabled',
      'settings.configPath': 'Configuration file: {path}',
      'settings.help': 'The command runs from the harness process, so use an absolute path (or set PATH in the environment) when the app cannot see your shell tools. Agents that need a login usually read an API-key environment variable; put it here. Environment values are stored in the file above with owner-only permissions and are shown only in this editor.',
      'settings.example': 'Example',
      'settings.testOk': 'Started: {name} {version} (ACP {protocol})',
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
      'composer.detach': '移除 Agent',
      'composer.model': '模型',
      'composer.effort': '推理',
      'composer.mode': '模式',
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
      'tool.pending': '等待中',
      'tool.running': '执行中',
      'tool.completed': '完成',
      'tool.failed': '失败',
      'tool.show': '展开详情',
      'tool.hide': '收起详情',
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
      'settings.enabled': '启用',
      'settings.configPath': '配置文件：{path}',
      'settings.help': '命令由 Harness 进程执行，因此当应用看不到你的 shell 工具时请使用绝对路径（或在环境变量里补 PATH）。需要登录的 Agent 通常读取 API Key 环境变量，填在这里即可。环境变量保存在上面的文件中，仅所有者可读写，并且只在这个编辑器里显示。',
      'settings.example': '示例',
      'settings.testOk': '已启动：{name} {version}（ACP {protocol}）',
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

    const store = {
      backends: [],
      sessions: new Map(),
      states: new Map(),
      // Drafts outlive the composer: a native approval takeover unmounts it.
      drafts: new Map(),
      version: 0,
      globalListeners: new Set(),
      sessionListeners: new Map(),
      chainRefresh: undefined,
      attachedSignature: undefined,
      sidebarStyle: undefined,
      sidebarRules: '',
      // Latest host running bit per Session, used to detect a real
      // running -> idle transition instead of a page-load baseline.
      observedRunning: new Map(),
      // The ACP composer is mounted only while the Session is selected.
      activeSessionId: undefined,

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
        this.renderSidebarStatus()
        this.bump()
      },
      clearActiveSession(sessionId) {
        if (this.activeSessionId === sessionId) this.activeSessionId = undefined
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
        this.renderSidebarStatus()
        this.bump()
      },
      draftOf(sessionId) {
        return this.drafts.get(sessionId) ?? ''
      },
      rememberDraft(sessionId, text) {
        if (text === '') this.drafts.delete(sessionId)
        else this.drafts.set(sessionId, text)
      },
      stateOf(sessionId) {
        return this.states.get(sessionId)
      },
      async refreshSessions() {
        const payload = await api('/sessions')
        this.backends = Array.isArray(payload.backends) ? payload.backends : []
        const previous = this.sessions
        const next = new Map()
        for (const [id, entry] of Object.entries(payload.sessions ?? {})) {
          const live = this.states.get(id)
          next.set(id, {
            ...entry,
            running: entry.running === true || live?.running === true,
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
        this.renderSidebarStatus()
        const signature = [...next.keys()].sort().join('|')
        const changed = signature !== this.attachedSignature
        this.attachedSignature = signature
        this.bump()
        if (changed) this.chainRefresh?.()
        return payload
      },
      /**
       * Replace the native Session-row leading status cell while the plugin has
       * its own state to show: a pulsing blue dot for a running ACP turn, or a
       * green dot for a completed turn the user has not viewed. The native cell
       * is a spinner when the harness Agent runs, a done dot after it, or the
       * idle leading seat; none of those describe an ACP turn. A pending warning
       * keeps the native cell because an approval/question outranks both.
       */
      renderSidebarStatus() {
        if (this.sidebarStyle === undefined) return
        const rules = []
        for (const [id, entry] of this.sessions) {
          const mode = entry.running === true ? 'running' : entry.completed === true ? 'completed' : undefined
          if (mode === undefined) continue
          const key = String(id).replaceAll('\\', '\\\\').replaceAll('"', '\\"')
          const row = `[data-row-key="session:${key}"]`
          const warning = `> span:first-child > span[data-state="warning"]`
          const color = mode === 'running'
            ? 'var(--dsw-alias-state-business-primary, #4d8dff)'
            : 'var(--dsw-alias-state-success-primary, #35c27a)'
          const animation = mode === 'running' ? 'animation: acp-pulse 1s ease-in-out infinite alternate;' : ''
          // A pending interaction outranks both; keep its native warning dot.
          rules.push(`${row}:not(:has(${warning})) > span:first-child > * { display: none !important; }`)
          rules.push(`${row}:not(:has(${warning})) > span:first-child::before { content: ""; display: block; flex: none; width: 8px; height: 8px; border-radius: 999px; corner-shape: round; clip-path: circle(50%); background: ${color}; ${animation} }`)
        }
        const next = rules.join('\n')
        if (next === this.sidebarRules) return
        this.sidebarRules = next
        this.sidebarStyle.textContent = next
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
          this.setSessionRunning(sessionId, state?.running === true, state?.lastTurn)
          return state
        } catch (error) {
          const previous = this.states.get(sessionId)
          if (previous === undefined || previous.__error !== error.message) {
            this.states.set(sessionId, { ...(previous ?? { attached: true, sessionId }), __error: error.message })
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
      async detach(sessionId) {
        const payload = await api('/detach', { method: 'POST', body: { sessionId } })
        this.states.delete(sessionId)
        this.drafts.delete(sessionId)
        await this.refreshSessions()
        this.bumpSession(sessionId)
        return payload.state
      },
      async prompt(sessionId, text) {
        await api('/prompt', { method: 'POST', body: { sessionId, text } })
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
      async answerPermission(sessionId, permissionId, optionId) {
        await api('/permission', { method: 'POST', body: { sessionId, permissionId, optionId } })
        await this.refreshState(sessionId)
      },
    }

    /** Same-origin JSON call against the host half. */
    async function api(path, { method = 'GET', body } = {}) {
      const response = await fetch(`/plugin-acp${path}`, {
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
/* Tool row: 28px chips before the 34px send circle. */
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
  display: grid; place-items: center; flex: none; width: 28px; height: 28px;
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
  display: grid; place-items: center; flex: none; width: 34px; height: 34px; border: 0;
  border-radius: 999px; background: var(--dsw-alias-button-info-fill, var(--dsw-alias-brand-primary, #4d8dff));
  corner-shape: round;
  color: var(--dsw-alias-label-on-color, #fff); cursor: pointer; transition: background-color 100ms ease;
  transform: translateY(-2px);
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
.acp-sidebar-dot { display: block; width: 8px; height: 8px; border-radius: 50%; corner-shape: round; clip-path: circle(50%); }
@keyframes acp-pulse { from { opacity: .35; } to { opacity: 1; } }
.acp-spacer { flex: 1 1 auto; }
.acp-chevron { flex: none; color: var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary, inherit)); transition: transform 120ms ease; }
.acp-chevron[data-open="true"] { transform: rotate(180deg); }
.acp-permission {
  display: flex; flex-direction: column; gap: 8px; margin: 0 8px; padding: 10px 12px;
  border: .5px solid var(--dsw-alias-state-warn-secondary, rgba(217,160,58,.5));
  border-radius: var(--dsw-radius-md, 12px);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d9a03a) 8%, transparent);
}
.acp-permission-title { font-size: 13px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary, inherit); }
.acp-permission-text { font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary, inherit); word-break: break-word; }
.acp-permission-actions { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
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
.acp-button[data-kind="reject"] { color: var(--dsw-alias-state-error-primary, #e5544b); }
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
.acp-tool-body { display: flex; flex-direction: column; gap: 6px; margin: 2px 8px 4px 22px; border-top: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,.2)); padding-top: 6px; }
.acp-tool-pre {
  margin: 0; padding: 8px; border-radius: var(--dsw-radius-xs, 4px); max-height: 240px; overflow: auto;
  background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,.08)); font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px; line-height: 1.5; white-space: pre-wrap; word-break: break-word;
}
.acp-tool-meta { font-size: 11px; color: var(--dsw-alias-label-tertiary, inherit); }
.acp-settings { display: flex; flex-direction: column; gap: 14px; }
.acp-settings-card { border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.25)); border-radius: var(--dsw-radius-md, 12px); padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.acp-field { display: flex; flex-direction: column; gap: 4px; }
.acp-field label { font-size: 12px; color: var(--dsw-alias-label-secondary, inherit); }
.acp-input, .acp-textarea-input {
  width: 100%; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.28));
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

    /**
     * Official leading-seat decoration for a Session row whose native harness
     * status is idle. The plugin's own turn state drives this dot; the CSS
     * rules below cover the native running/done cells that never mount a seat.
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
        className: 'acp-dot acp-sidebar-dot',
        'data-state': running ? 'busy' : 'completed',
        role: 'img',
        'aria-label': label,
        title: label,
      })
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

    // ------------------------------------------------------------------ backend picker

    function BackendPicker(props) {
      const { sessionId, t } = props
      const blank = props.useSession(snapshot => snapshot.blank)
      useAcpVersion()
      React.useEffect(() => { void store.refreshSessions().catch(() => {}) }, [])
      const [open, setOpen] = React.useState(false)
      const [align, setAlign] = React.useState('right')
      const [busy, setBusy] = React.useState(undefined)
      const [error, setError] = React.useState(undefined)
      const anchor = React.useRef(null)
      useOutsideClose(anchor, open, () => { setOpen(false); setError(undefined) })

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

      return h('div', { className: 'acp-root acp-anchor', ref: anchor },
        h('button', {
          type: 'button',
          className: 'acp-chip',
          title: t('picker.label'),
          'aria-haspopup': 'menu',
          'aria-expanded': open,
          disabled: busy !== undefined,
          // Pressing the chip must not pull focus out of the draft.
          onMouseDown: event => event.preventDefault(),
          onClick: () => {
            if (open !== true) setAlign(menuAlignOf(anchor))
            setOpen(value => !value)
            setError(undefined)
          },
        },
        h('span', { className: 'acp-dot', 'data-state': busy !== undefined ? 'connecting' : 'idle' }),
        h('span', { className: 'acp-chip-label' }, t('picker.label')),
        h(Chevron, { open })),
        open
          ? h('div', { className: 'acp-menu', 'data-align': align, role: 'menu' },
          h('div', { className: 'acp-menu-title' }, t('picker.menuTitle')),
          h('div', { className: 'acp-menu-hint' }, t('picker.menuHint')),
          backends.length === 0
            ? h('div', { className: 'acp-menu-hint' }, t('picker.empty'))
            : null,
          ...backends.map(backend => h('button', {
            key: backend.id,
            type: 'button',
            role: 'menuitem',
            className: 'acp-menu-item',
            disabled: busy !== undefined,
            onMouseDown: event => event.preventDefault(),
            onClick: () => { void pick(backend.id) },
          },
          h('span', { className: 'acp-dot', 'data-state': busy === backend.id ? 'connecting' : 'idle' }),
          h('span', { className: 'acp-chip-label' }, backend.name),
          busy === backend.id ? h('span', { className: 'acp-chip-caption' }, t('picker.connecting')) : null)),
          error !== undefined
            ? h('div', { className: 'acp-menu-error' }, `${t('picker.failed')}: ${error}`)
            : null)
          : null)
    }

    // ------------------------------------------------------------------ device

    /** The shell's own mobile predicate. Programmatic draft focus is a desktop
     *  convenience: on a phone it reopens the software keyboard (and the iOS
     *  page zoom behind it) without the user asking to type. */
    function isMobileDevice() {
      if (typeof navigator === 'undefined') return false
      const { userAgent = '', platform = '', maxTouchPoints = 0 } = navigator
      return /Android|iPhone|iPad|iPod/i.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)
    }

    // ------------------------------------------------------------------ composer

    const CHEVRON_PATH = 'M3 4.5L6 7.5L9 4.5'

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
      useOutsideClose(anchor, open, () => setOpen(false))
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
      return h('div', { className: 'acp-anchor', ref: anchor },
        h('button', {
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
        h(Chevron, { open })),
        open
          ? h('div', { className: 'acp-menu', 'data-align': align, role: 'menu' },
            h('div', { className: 'acp-menu-title' }, option.name ?? caption),
            ...choices.map((entry, index) => {
              const previous = index > 0 ? choices[index - 1] : undefined
              const showGroup = typeof entry.group === 'string' && entry.group !== '' && entry.group !== previous?.group
              return h(React.Fragment, { key: `${entry.value}-${index}` },
                showGroup ? h('div', { className: 'acp-menu-group' }, entry.group) : null,
                h('button', {
                  type: 'button',
                  role: 'menuitemradio',
                  'aria-checked': entry.value === option.currentValue,
                  className: 'acp-menu-item',
                  onMouseDown: keepFocus,
                  onClick: () => { void choose(entry.value) },
                },
                h('span', { className: 'acp-chip-label' }, String(entry.name ?? entry.value)),
                entry.value === option.currentValue ? h(CheckMark) : null))
            }))
          : null)
    }

    /** ACP session modes as the native select chip on the toolbar's left. */
    function ModeChip({ modes, currentModeId, t, sessionId, onError, keepFocus }) {
      const [open, setOpen] = React.useState(false)
      const [align, setAlign] = React.useState('right')
      const anchor = React.useRef(null)
      useOutsideClose(anchor, open, () => setOpen(false))
      const available = Array.isArray(modes?.availableModes) ? modes.availableModes : []
      const current = available.find(mode => mode.id === currentModeId)
        ?? available.find(mode => mode.id === modes?.currentModeId)
        ?? available[0]
      if (current === undefined) return null
      const choose = async (modeId) => {
        setOpen(false)
        if (modeId === current.id) return
        try {
          await store.setMode(sessionId, modeId)
        } catch (error) {
          onError?.(error?.message ?? String(error))
        }
      }
      return h('div', { className: 'acp-anchor', ref: anchor },
        h('button', {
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
        h(Chevron, { open })),
        open
          ? h('div', { className: 'acp-menu', 'data-align': align, role: 'menu' },
            h('div', { className: 'acp-menu-title' }, t('composer.mode')),
            ...available.map(mode => h('button', {
              key: mode.id,
              type: 'button',
              role: 'menuitemradio',
              'aria-checked': mode.id === current.id,
              className: 'acp-menu-item',
              title: mode.description,
              onMouseDown: keepFocus,
              onClick: () => { void choose(mode.id) },
            },
            h('span', { className: 'acp-chip-label' }, mode.name),
            mode.id === current.id ? h(CheckMark) : null)))
          : null)
    }

    /** The agent's plan as a compact chip with a checklist menu. */
    function PlanChip({ plan, t, keepFocus }) {
      const [open, setOpen] = React.useState(false)
      const [align, setAlign] = React.useState('right')
      const anchor = React.useRef(null)
      useOutsideClose(anchor, open, () => setOpen(false))
      const done = plan.filter(entry => entry.status === 'completed').length
      const current = plan.find(entry => entry.status === 'in_progress')
      return h('div', { className: 'acp-anchor', ref: anchor },
        h('button', {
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
        h(Chevron, { open })),
        open
          ? h('div', { className: 'acp-menu', 'data-align': align, role: 'menu' },
            h('div', { className: 'acp-menu-title' }, t('composer.plan')),
            ...plan.map((entry, index) => h('div', {
              key: `${index}-${entry.content.slice(0, 16)}`,
              className: 'acp-plan-row',
              role: 'listitem',
            },
            h('span', { className: 'acp-plan-status', 'data-status': entry.status, 'aria-hidden': true },
              entry.status === 'completed' ? '✓' : entry.status === 'in_progress' ? '●' : '○'),
            h('span', { className: 'acp-plan-text' }, entry.content),
            entry.priority === 'high' ? h('span', { className: 'acp-plan-priority' }, t('composer.priorityHigh')) : null)))
          : null)
    }

    /** The agent's commands: a 28px selection circle, like the native + control. */
    function CommandsButton({ commands, t, keepFocus, onInsert }) {
      const [open, setOpen] = React.useState(false)
      const [align, setAlign] = React.useState('left')
      const anchor = React.useRef(null)
      useOutsideClose(anchor, open, () => setOpen(false))
      return h('div', { className: 'acp-anchor', ref: anchor },
        h('button', {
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
        }, h(PlusIcon)),
        open
          ? h('div', { className: 'acp-menu acp-menu-commands', 'data-align': align, role: 'menu' },
            h('div', { className: 'acp-menu-title' }, t('composer.commands')),
            ...commands.map(command => h('button', {
              key: command.name,
              type: 'button',
              role: 'menuitem',
              className: 'acp-menu-item acp-command-item',
              onMouseDown: keepFocus,
              onClick: () => { setOpen(false); onInsert(command.name) },
            },
            h('span', { className: 'acp-command-name' }, `/${command.name}`),
            command.description !== '' ? h('span', { className: 'acp-command-description' }, command.description) : null)))
          : null)
    }

    function isAllowOption(option) {
      const kind = String(option.kind ?? '')
      if (kind.startsWith('allow')) return true
      if (kind.startsWith('reject')) return false
      return /allow|approve/i.test(`${option.optionId ?? ''} ${option.name ?? ''}`)
    }

    function PermissionPanel({ permission, t, sessionId, onError }) {
      const [busy, setBusy] = React.useState(false)
      const answer = async (optionId) => {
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
      const detail = toolCall?.title ?? toolCall?.rawInput
      const label = (option) => {
        if (option.kind === 'allow_once') return t('composer.allowOnce')
        if (option.kind === 'allow_always') return t('composer.allowAlways')
        if (option.kind === 'reject_always') return t('composer.rejectAlways')
        if (option.kind === 'reject_once') return t('composer.reject')
        return option.name ?? option.optionId
      }
      return h('div', { className: 'acp-permission' },
        h('div', { className: 'acp-permission-title' }, t('composer.permission')),
        h('div', { className: 'acp-permission-text' },
          permission.title !== '' ? permission.title : t('composer.permissionHint', { tool: permission.toolCallId })),
        detail !== undefined
          ? h('pre', { className: 'acp-tool-pre' }, typeof detail === 'string' ? detail : JSON.stringify(detail, null, 2))
          : null,
        h('div', { className: 'acp-permission-actions' },
          ...reject.map(option => h('button', {
            key: option.optionId,
            type: 'button',
            className: 'acp-button',
            'data-variant': 'ghost',
            disabled: busy,
            onClick: () => { void answer(option.optionId) },
          }, label(option))),
          ...allow.map(option => h('button', {
            key: option.optionId,
            type: 'button',
            className: 'acp-button',
            'data-variant': 'primary',
            disabled: busy,
            onClick: () => { void answer(option.optionId) },
          }, label(option))),
          reject.length === 0
            ? h('button', {
              type: 'button',
              className: 'acp-button',
              'data-variant': 'ghost',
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

    /** 34px submit circle: send arrow, pending spinner, or stop square. */
    function PrimaryButton({ mode, disabled, sending, label, onClick }) {
      return h('button', {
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
    }

    function AcpComposer(props) {
      const { sessionId, t } = props
      const state = useAcpState(sessionId)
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
      const [detaching, setDetaching] = React.useState(false)
      const [showLogs, setShowLogs] = React.useState(false)
      const [menuOpen, setMenuOpen] = React.useState(false)
      const [menuAlign, setMenuAlign] = React.useState('left')
      const textarea = React.useRef(null)
      const agentAnchor = React.useRef(null)
      useOutsideClose(agentAnchor, menuOpen, () => setMenuOpen(false))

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

      const backendName = props.matched?.backendName ?? state?.backendName ?? 'ACP'
      const running = state?.running === true
      const connected = state?.status !== 'error'
      const attached = state?.attached === true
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

      const send = async () => {
        const text = draft.trim()
        if (text === '' || running || sending) return
        setDraft('')
        setSending(true)
        setLocalError(undefined)
        try {
          await store.prompt(sessionId, text)
        } catch (promptError) {
          setDraft(text)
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
      const detach = async () => {
        setDetaching(true)
        setLocalError(undefined)
        try { await store.detach(sessionId) } catch (detachError) { setLocalError(detachError.message ?? String(detachError)) } finally { setDetaching(false) }
      }

      const insertCommand = (name) => {
        const base = draft
        const separator = base === '' || /\s$/u.test(base) ? '' : ' '
        setDraft(`${base}${separator}/${name} `)
        window.setTimeout(() => textarea.current?.focus(), 0)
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
          disabled: draft.trim() === '' || attached !== true || sending,
          sending,
          label: t('composer.send'),
          onClick: send,
        }

      return h('div', { className: 'acp-root acp-slot' },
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
        h('div', { className: 'acp-card' },
          Array.isArray(state?.permissions)
            ? state.permissions.map(permission => h(PermissionPanel, {
              key: permission.id, permission, t, sessionId, onError: setLocalError,
            }))
            : null,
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
              onKeyDown: (event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent?.isComposing) {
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
            commands.length > 0 || hasModes
              ? h('div', { className: 'acp-tools' },
                commands.length > 0
                  ? h(CommandsButton, { commands, t, keepFocus, onInsert: insertCommand })
                  : null,
                h(ModeChip, { modes, currentModeId, t, sessionId, onError: setLocalError, keepFocus }))
              : null,
            h('div', { className: 'acp-trailing' },
              h('div', { className: 'acp-anchor', ref: agentAnchor },
                h('button', {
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
                h('span', { className: 'acp-dot', 'data-state': running || sending ? 'busy' : connected ? 'idle' : 'error' }),
                h('span', { className: 'acp-chip-label' }, backendName),
                h(Chevron, { open: menuOpen })),
                menuOpen
                  ? h('div', { className: 'acp-menu', 'data-align': menuAlign, role: 'menu' },
                    h('div', { className: 'acp-menu-title' }, t('composer.agentMenu')),
                    h('button', {
                      type: 'button',
                      className: 'acp-menu-item',
                      onMouseDown: keepFocus,
                      onClick: () => { setShowLogs(value => !value); setMenuOpen(false) },
                    },
                    h('span', { className: 'acp-chip-label' }, t('composer.logs')),
                    showLogs ? h(CheckMark) : null),
                    h('button', {
                      type: 'button',
                      className: 'acp-menu-item',
                      'data-danger': 'true',
                      disabled: detaching || running,
                      onMouseDown: keepFocus,
                      onClick: () => { setMenuOpen(false); void detach() },
                    }, t('composer.detach')))
                  : null),
              ...configOptions.map(option => h(ConfigChip, {
                key: option.id, option, t, sessionId, onError: setLocalError, keepFocus,
              })),
              planEntries.length > 0 ? h(PlanChip, { plan: planEntries, t, keepFocus }) : null,
              h(PrimaryButton, primary))),
        ),
        h('div', { className: 'acp-dock' },
          h('span', { className: 'acp-status', 'data-tone': status.tone },
            h('span', { className: 'acp-dot', 'data-state': status.dot }),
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

    function AcpToolView(props) {
      const { phase, block, callId, toolName, t } = props
      const [open, setOpen] = React.useState(false)
      const settled = phase === 'result'
      const args = settled ? parseJson(block?.call?.argsRaw) : parseJson(block?.argsRaw)
      const meta = settled && block?.meta !== null && typeof block?.meta === 'object' ? block.meta.acp : undefined
      const title = meta?.title ?? args?.title ?? callId
      const kind = meta?.kind ?? args?.kind
      const status = meta?.status ?? (settled ? (block?.isError === true ? 'failed' : 'completed') : args?.status ?? 'pending')
      React.useEffect(() => {
        if (status === 'failed') setOpen(true)
      }, [status])
      if (toolName !== 'acp') return null
      const content = Array.isArray(meta?.content) ? meta.content : []
      const textBlocks = content
        .map(entry => entry?.type === 'content' ? entry.content : entry)
        .filter(entry => entry !== null && typeof entry === 'object' && entry.type === 'text')
        .map(entry => String(entry.text ?? ''))
      const diffs = content.filter(entry => entry?.type === 'diff')
      const rawInput = meta?.rawInput ?? args?.rawInput
      const rawOutput = meta?.rawOutput
      return h('div', { className: 'acp-root acp-tool', 'data-acp-tool': callId, 'data-state': status },
        h('div', {
          className: 'acp-tool-head', role: 'button', tabIndex: 0,
          onClick: () => setOpen(value => !value),
          onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setOpen(value => !value) } },
          'aria-expanded': open,
          title: open ? t('tool.hide') : t('tool.show'),
        },
        h('span', { className: 'acp-dot', 'data-state': status === 'completed' ? 'running' : status === 'failed' ? 'error' : status === 'in_progress' ? 'connecting' : 'idle' }),
        h('span', { className: 'acp-tool-title' }, String(title)),
        kind !== undefined && kind !== '' ? h('span', { className: 'acp-tool-kind' }, String(kind)) : null,
        h('span', { className: 'acp-spacer' }),
        h('span', { className: 'acp-tool-meta' }, toolStatusLabel(status, t)),
        h('span', { className: 'acp-tool-meta', 'aria-hidden': true }, open ? '▴' : '▾')),
        open
          ? h('div', { className: 'acp-tool-body' },
            ...textBlocks.map((text, index) => h('pre', { key: `text-${index}`, className: 'acp-tool-pre' }, text)),
            ...diffs.map((diff, index) => h('div', { key: `diff-${index}` },
              h('div', { className: 'acp-tool-meta' }, String(diff.path ?? '')),
              h('pre', { className: 'acp-tool-pre' }, `${diff.oldText ?? ''}\n→\n${diff.newText ?? ''}`))),
            rawInput !== undefined ? h('div', null,
              h('div', { className: 'acp-tool-meta' }, 'input'),
              h('pre', { className: 'acp-tool-pre' }, typeof rawInput === 'string' ? rawInput : JSON.stringify(rawInput, null, 2))) : null,
            rawOutput !== undefined ? h('div', null,
              h('div', { className: 'acp-tool-meta' }, 'output'),
              h('pre', { className: 'acp-tool-pre' }, typeof rawOutput === 'string' ? rawOutput : JSON.stringify(rawOutput, null, 2))) : null,
            settled && block?.error !== undefined
              ? h('div', { className: 'acp-fail' },
                `${block.error.name ?? 'error'}${block.error.code === undefined ? '' : ` (${block.error.code})`}`
                + (block.error.reason === undefined ? '' : `: ${block.error.reason}`))
              : null,
            textBlocks.length === 0 && diffs.length === 0 && rawInput === undefined && rawOutput === undefined
              ? h('div', { className: 'acp-tool-meta' }, toolStatusLabel(status, t)) : null)
          : null)
    }

    // ------------------------------------------------------------------ settings

    function AgentRow({ agent, index, onChange, onRemove, onTest, testing, result, t }) {
      const set = patch => onChange(index, { ...agent, ...patch })
      const [argsDraft, setArgsDraft] = React.useState((agent.args ?? []).join('\n'))
      React.useEffect(() => { setArgsDraft((agent.args ?? []).join('\n')) }, [agent.id])
      const envText = React.useMemo(() => JSON.stringify(agent.env ?? {}, null, 2), [agent.env])
      const [envDraft, setEnvDraft] = React.useState(envText)
      const [envError, setEnvError] = React.useState(undefined)
      React.useEffect(() => { setEnvDraft(envText); setEnvError(undefined) }, [envText])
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
            h('input', {
              className: 'acp-input', value: agent.name,
              onChange: event => set({ name: event.target.value }),
            })),
          h('label', { className: 'acp-actions', style: { paddingBottom: 6 } },
            h('input', { type: 'checkbox', checked: agent.enabled !== false, onChange: event => set({ enabled: event.target.checked }) }),
            t('settings.enabled'))),
        h('div', { className: 'acp-field' },
          h('label', null, t('settings.command')),
          h('input', {
            className: 'acp-input', value: agent.command, spellCheck: false,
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
          h('label', null, t('settings.env')),
          h('textarea', {
            className: 'acp-input acp-textarea-input', value: envDraft, spellCheck: false,
            onChange: event => commitEnv(event.target.value),
          }),
          envError !== undefined ? h('div', { className: 'acp-fail' }, envError) : null),
        h('div', { className: 'acp-actions' },
          h('button', { type: 'button', className: 'acp-button', disabled: testing, onClick: () => onTest(index) }, testing ? t('settings.testing') : t('settings.test')),
          h('button', { type: 'button', className: 'acp-button', 'data-kind': 'reject', onClick: () => onRemove(index) }, t('settings.remove')),
          result !== undefined
            ? h('span', { className: result.ok === true ? 'acp-ok' : 'acp-fail' },
              result.ok === true
                ? t('settings.testOk', {
                  name: result.agentInfo?.name ?? 'agent',
                  version: result.agentInfo?.version ?? '',
                  protocol: result.protocolVersion ?? '?',
                })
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
          setAgents(payload.agents)
          setStatus(t('settings.saved'))
          await store.refreshSessions().catch(() => {})
          store.chainRefresh?.()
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
            t,
            testing: testing[index] === true,
            result: results[index],
            onChange: (changedIndex, next) => setAgents(current => current.map((entry, entryIndex) => entryIndex === changedIndex ? next : entry)),
            onRemove: (removedIndex) => setAgents(current => current.filter((_, entryIndex) => entryIndex !== removedIndex)),
            onTest: (testedIndex) => { void test(testedIndex) },
          })),
        h('div', { className: 'acp-actions' },
          h('button', {
            type: 'button',
            className: 'acp-button',
            onClick: () => setAgents(current => [...current, {
              id: `agent-${Date.now().toString(36)}`,
              name: 'New agent',
              command: '',
              args: [],
              env: {},
              enabled: true,
            }]),
          }, t('settings.add')),
          h('button', {
            type: 'button',
            className: 'acp-button',
            onClick: () => {
              const examples = Array.isArray(config?.examples) ? config.examples : []
              setAgents(current => {
                const known = new Set(current.map(agent => agent.id))
                return [...current, ...examples.filter(example => !known.has(example.id)).map(example => ({ ...example }))]
              })
            },
          }, t('settings.addExample')),
          h('button', { type: 'button', className: 'acp-button', disabled: saving, onClick: () => { void save() } }, saving ? t('settings.saving') : t('settings.save')),
          h('button', { type: 'button', className: 'acp-button', onClick: () => { void load() } }, t('common.refresh')),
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
      // The running glyph of the native session list is a spinner for every
      // harness agent. ACP sessions use their own pulsing status dot, so the
      // dynamic rules below replace just that glyph in ACP rows.
      ctx.effect(() => {
        const element = document.createElement('style')
        element.setAttribute('data-plugin', '@local/dsh-acp-client/sidebar-status')
        document.head.append(element)
        store.sidebarStyle = element
        store.sidebarRules = ''
        store.renderSidebarStatus()
        return () => {
          element.remove()
          if (store.sidebarStyle === element) {
            store.sidebarStyle = undefined
            store.sidebarRules = ''
          }
        }
      }, 'acp-client: sidebar status stylesheet')
      const t = ctx.locale.bind(NS)

      // The chain slot needs a fresh registration to re-elect after an attach
      // or detach changes its synchronous selector.
      let disposeChain
      const mountChain = () => {
        disposeChain?.()
        disposeChain = ctx.slots.inject(CHAIN_SLOT, () => ctx.slots.register({
          name: CHAIN_SLOT,
          priority: 10,
          locale: NS,
          select: (owner) => {
            if (owner.sessionId === undefined) return null
            const entry = store.sessions.get(owner.sessionId)
            return entry === undefined ? null : { backendId: entry.backendId, backendName: entry.backendName }
          },
        }, AcpComposer))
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

      // The official leading seat only mounts while the native row is idle;
      // the CSS rules in renderSidebarStatus cover native running/done rows.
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

      void store.refreshSessions().catch(() => {})
      // Poll the roster quickly only while an ACP turn is running; the sidebar
      // dot for an off-screen ACP session has no composer to drive /state.
      ctx.effect(() => {
        let stopped = false
        let refreshing = false
        let last = Date.now()
        const tick = () => {
          if (stopped || refreshing) return
          const fast = [...store.sessions.values()].some(entry => entry.running === true)
          if (!fast && Date.now() - last < 30_000) return
          last = Date.now()
          refreshing = true
          void store.refreshSessions().catch(() => {}).finally(() => { refreshing = false })
        }
        const timer = window.setInterval(tick, 1000)
        return () => {
          stopped = true
          window.clearInterval(timer)
        }
      }, 'acp-client: session roster poll')
    }

    return {
      inject: ['slots', 'locale'],
      apply,
    }
  },
})
