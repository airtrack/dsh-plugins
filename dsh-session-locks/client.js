window.__ModuleLoader__.load({
  id: '@local/dsh-session-locks',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const NS = 'session-locks'
    const PANEL_ID = 'session-locks'
    const API_ROUTE = '/plugin-session-locks/api'
    const POLL_MS = 5_000
    const BURST_MS = 1_000
    const BURST_ROUNDS = 24

    /** Every visible string, in both languages this profile supports. */
    const DICT = {
      en: {
        'nav.label': 'Session locks',
        'title.page': 'Session write access',
        'title.subtitle': 'One host may write a session at a time. Release the other end’s session lock before switching devices.',
        'header.updated': 'Updated {time}',
        'header.refresh': 'Refresh',
        'badge.self': 'This host',
        'badge.desktop': 'Desktop',
        'badge.web': 'Web',
        'badge.other': 'Other host',
        'host.current.title': 'Current host',
        'host.current.desktop': 'Desktop (this page)',
        'host.current.web': 'Web (this page)',
        'host.current.other': 'Other host',
        'host.current.profile': 'profile {name}',
        'host.current.pid': 'PID {pid}',
        'host.desktop.title': 'Desktop DSH',
        'host.web.title': 'Web DSH',
        'host.notInstalled': 'Not installed',
        'host.running': 'Running',
        'host.notRunning': 'Not running',
        'host.notLoaded': 'launchd not loaded',
        'host.locks': '{count} session locks',
        'host.desktopDesc': 'DeepSeek Harness.app',
        'host.webDesc': 'launchd · {target}',
        'locks.title': 'Session write locks',
        'locks.subtitle': 'session.lock holders reported by lsof',
        'locks.count': '{count} session locks',
        'locks.none': 'No DSH host currently holds a session write lock. If a session is still read-only after switching, refresh and check again.',
        'locks.session': 'Session {id}',
        'locks.workspace': 'Workspace {name}',
        'locks.command': '{command} · PID {pid}',
        'locks.profile': 'profile {name}',
        'locks.unknownProfile': 'profile unknown',
        'actions.title': 'Switch device',
        'actions.subtitle': 'Both actions interrupt every session and turn on the target host, not only the session you are moving.',
        'actions.afterSwitch': 'After switching, close or leave the other end’s page: its reconnect follows the session and takes the lock back.',
        'action.quit.title': 'Quit desktop DSH',
        'action.quit.desc': 'Quits DeepSeek Harness through osascript. The desktop host disposes its sessions and the kernel then releases every lock it held. The first use may ask macOS for automation permission; the SIGTERM fallback needs none.',
        'action.quit.self': 'This page runs in the desktop app: it closes as soon as the action starts. Open the session on the other device first.',
        'action.quit.unavailable': 'The desktop app is not running, so there is nothing to quit.',
        'action.quit.notInstalled': 'DeepSeek Harness.app was not found.',
        'action.restart.title': 'Restart web DSH',
        'action.restart.desc': 'launchctl kickstart -k makes launchd send SIGTERM. DSH stops normally, KeepAlive starts it again, and it usually recovers within seconds.',
        'action.restart.self': 'This page runs in the web host: it disconnects during the restart and needs a refresh afterwards.',
        'action.restart.unavailable': 'The launchd job is not loaded, so it cannot be restarted.',
        'action.confirm': 'Confirm',
        'action.cancel': 'Cancel',
        'action.confirmNote': 'This interrupts every running session and turn on the target host.',
        'action.running': 'Running…',
        'action.force.link': 'Skip automation authorization and use SIGTERM',
        'action.force.title': 'Force-quit the lock-holding desktop host',
        'action.force.desc': 'Sends SIGTERM to the desktop host PIDs that lsof reported holding session.lock. This does not need automation authorization.',
        'action.force.confirmNote': 'The process stops immediately; the desktop app may report that its host disconnected.',
        'result.title': 'Last action',
        'result.running': 'Running',
        'result.completed': 'Completed',
        'result.partial': 'Partly completed',
        'result.failed': 'Failed',
        'result.released': '{count} session locks released',
        'result.remainingDesktop': '{count} desktop session locks remain',
        'result.remainingWeb': '{count} web session locks remain',
        'result.webPid': 'Web PID {from} → {to}',
        'result.noPid': 'no new PID',
        'step.quit': 'Ask the desktop app to quit',
        'step.quit-wait': 'Wait for the desktop host to release its locks',
        'step.sigterm': 'Send SIGTERM to the lock-holding host',
        'step.force-wait': 'Wait for the locks to be released',
        'step.launchd-check': 'Check the launchd job',
        'step.kickstart': 'Run launchctl kickstart -k',
        'step.kill': 'Fall back to launchctl kill SIGTERM',
        'step.restart-wait': 'Wait for launchd to start a new process',
        'hint.automation-denied': 'macOS denied the automation request. Allow DeepSeek Harness under System Settings > Privacy & Security > Automation, or use the SIGTERM fallback.',
        'hint.desktopQuitManually': 'You can also quit the desktop app directly with ⌘Q.',
        'hint.need-force': 'The desktop app is still running and holding locks. Use the SIGTERM fallback to stop the lock-holding host process.',
        'hint.app-still-running': 'The session locks are released, but desktop processes are still exiting. Refresh to confirm.',
        'hint.force-timeout': 'Session locks remained after SIGTERM. Check that host process in Activity Monitor.',
        'hint.force-failed': 'The signal could not be sent. Make sure the plugin runs as the same user.',
        'hint.restart-timeout': 'No new launchd process was observed. Check launchctl print gui/<uid>/dsh and ~/Library/LaunchAgents/dsh.plist.',
        'hint.restart-failed': 'launchctl refused the restart. Check the plist and its Label.',
        'hint.quit-failed': 'The osascript quit request failed. See the step details.',
        'hint.action-error': 'The action failed. Refresh and try again.',
        'summary.quit-ok': 'Desktop DSH quit; its locks are released.',
        'summary.quit-locks-released': 'Desktop session locks are released, but the app is still exiting.',
        'summary.quit-partial': 'The quit request was sent, but desktop session locks remain.',
        'summary.quit-not-running': 'Desktop DSH is not running, so there was nothing to quit.',
        'summary.quit-not-installed': 'The desktop app was not found.',
        'summary.quit-failed': 'The desktop app did not accept the quit request.',
        'summary.force-none': 'No desktop host process was available to terminate.',
        'summary.force-ok': 'The desktop host was terminated and its locks are released.',
        'summary.force-failed': 'Session locks remained after the forced stop.',
        'summary.force-signal-failed': 'The SIGTERM signal could not be sent.',
        'summary.restart-ok': 'Web DSH restarted and its locks are released.',
        'summary.restart-partial': 'The restart request was sent, but a new process was not confirmed.',
        'summary.restart-not-loaded': 'The launchd job is not loaded, so it cannot be restarted.',
        'summary.restart-failed': 'launchctl refused the restart.',
        'summary.action-error': 'The action failed.',
        'disconnected.title': 'Disconnected from the host',
        'disconnected.body': 'DSH is restarting or has exited. The web end usually recovers within seconds; refresh this page. Quitting the desktop end closes this page for good.',
        'disconnected.reload': 'Reload page',
        'footer.mechanism': 'A session write lock is a kernel flock on session.lock; the kernel releases it when the host process exits.',
        'footer.follow': 'If the other end still has the session open, it follows the session again on reconnect and takes the lock back. Close or leave that page before switching.',
        'footer.profile': 'DSH_PROFILE only selects this page’s “current host” label and warnings; both actions work on either end.',
        'footer.commands': 'Commands this panel runs',
        'footer.lsof': 'Inspect the locks:',
        'error.load': 'Could not read host state',
        'error.retry': 'Try again',
        'error.actionTitle': 'The action could not start.',
        'error.auth': 'Sign-in or authorization for this host is missing; reload the page.',
        'error.timeout': 'The host did not answer in time.',
        'error.network': 'Could not reach the host.',
        'error.hostHttp': 'The host rejected the state request (HTTP {status}).',
        'error.incompatible': 'The host returned an unexpected state payload. Reload the page or check that both halves of the plugin are installed.',
        'error.busy': 'Another action is already running. Wait for it to settle.',
        'empty.loading': 'Reading session locks…',
      },
      zh: {
        'nav.label': '会话写权',
        'title.page': '会话写权切换',
        'title.subtitle': '同一会话同一时间只允许一端写入。切换设备前，先让另一端放开会话锁。',
        'header.updated': '更新于 {time}',
        'header.refresh': '刷新',
        'badge.self': '本宿主',
        'badge.desktop': '桌面端',
        'badge.web': 'web 端',
        'badge.other': '其他宿主',
        'host.current.title': '当前宿主',
        'host.current.desktop': '桌面端（本页所在）',
        'host.current.web': 'web 端（本页所在）',
        'host.current.other': '其他宿主',
        'host.current.profile': 'profile {name}',
        'host.current.pid': 'PID {pid}',
        'host.desktop.title': '桌面端 DSH',
        'host.web.title': 'web 端 DSH',
        'host.notInstalled': '未安装',
        'host.running': '运行中',
        'host.notRunning': '未运行',
        'host.notLoaded': 'launchd 未加载',
        'host.locks': '{count} 个会话锁',
        'host.desktopDesc': 'DeepSeek Harness.app',
        'host.webDesc': 'launchd · {target}',
        'locks.title': '会话写锁',
        'locks.subtitle': 'lsof 查到的 session.lock 持有者',
        'locks.count': '{count} 个会话锁',
        'locks.none': '当前没有 DSH 宿主持有会话写锁。切换后如果仍只读，请点刷新再确认。',
        'locks.session': '会话 {id}',
        'locks.workspace': '工作区 {name}',
        'locks.command': '{command} · PID {pid}',
        'locks.profile': 'profile {name}',
        'locks.unknownProfile': 'profile 未知',
        'actions.title': '切换设备',
        'actions.subtitle': '两个操作都会中断目标宿主上所有正在运行的会话和 Turn，不只你要切换的那个会话。',
        'actions.afterSwitch': '切换后请关闭或离开另一端页面：它重连后会再次 follow 该会话并抢回写权。',
        'action.quit.title': '关闭桌面端 DSH',
        'action.quit.desc': '通过 osascript 正常退出 DeepSeek Harness。桌面宿主优雅收尾，内核随之释放它持有的全部会话锁。首次使用可能需要在 macOS 中授权自动化；SIGTERM 备用操作不需要授权。',
        'action.quit.self': '本页就在桌面端：执行后页面会立即关闭。请先在另一台设备上打开会话。',
        'action.quit.unavailable': '桌面端未运行，无需关闭。',
        'action.quit.notInstalled': '未找到 DeepSeek Harness.app。',
        'action.restart.title': '重启 web 端 DSH',
        'action.restart.desc': 'launchctl kickstart -k 让 launchd 先发 SIGTERM；DSH 正常退出后 KeepAlive 立即拉起，通常几秒内恢复。',
        'action.restart.self': '本页就在 web 端：执行后页面会断线，恢复后需要刷新。',
        'action.restart.unavailable': 'launchd 服务未加载，无法重启。',
        'action.confirm': '确认执行',
        'action.cancel': '取消',
        'action.confirmNote': '这会中断目标宿主上正在运行的所有会话和 Turn。',
        'action.running': '正在执行…',
        'action.force.link': '跳过自动化授权，改用 SIGTERM',
        'action.force.title': '强制结束持有锁的桌面端宿主',
        'action.force.desc': '对 lsof 查到、正持有 session.lock 的桌面端宿主 PID 发送 SIGTERM，不依赖自动化授权。',
        'action.force.confirmNote': '进程会立即终止；桌面应用可能显示宿主断开。',
        'result.title': '上次操作',
        'result.running': '正在执行',
        'result.completed': '已完成',
        'result.partial': '部分完成',
        'result.failed': '失败',
        'result.released': '已释放 {count} 个会话锁',
        'result.remainingDesktop': '桌面端仍有 {count} 个会话锁',
        'result.remainingWeb': 'web 端仍有 {count} 个会话锁',
        'result.webPid': 'web 端 PID {from} → {to}',
        'result.noPid': '未观察到新 PID',
        'step.quit': '请求桌面端正常退出',
        'step.quit-wait': '等待桌面端释放会话锁',
        'step.sigterm': '向持有锁的宿主发送 SIGTERM',
        'step.force-wait': '等待锁释放',
        'step.launchd-check': '检查 launchd 服务',
        'step.kickstart': '执行 launchctl kickstart -k',
        'step.kill': '改用 launchctl kill SIGTERM',
        'step.restart-wait': '等待 launchd 拉起新进程',
        'hint.automation-denied': 'macOS 拒绝了自动化请求。请在「系统设置 > 隐私与安全性 > 自动化」中允许 DeepSeek Harness，或使用 SIGTERM 备用操作。',
        'hint.desktopQuitManually': '本页就在桌面端，也可以直接用 ⌘Q 退出应用。',
        'hint.need-force': '桌面端仍在运行并持有锁。可用 SIGTERM 备用操作强制结束持有锁的宿主进程。',
        'hint.app-still-running': '会话锁已释放，但桌面端进程仍在退出；稍后刷新确认。',
        'hint.force-timeout': 'SIGTERM 后仍有会话锁未释放，请在「活动监视器」中检查该宿主进程。',
        'hint.force-failed': '无法向目标进程发送 SIGTERM，请确认插件运行在同一用户下。',
        'hint.restart-timeout': '未观察到 launchd 拉起新进程。请检查 launchctl print gui/<uid>/dsh 与 ~/Library/LaunchAgents/dsh.plist。',
        'hint.restart-failed': 'launchctl 拒绝了重启请求，请检查 plist 和其 Label。',
        'hint.quit-failed': 'osascript 退出请求失败，请查看步骤详情。',
        'hint.action-error': '操作执行时出错，请刷新后重试。',
        'summary.quit-ok': '桌面端已退出，锁已释放。',
        'summary.quit-locks-released': '桌面端会话锁已释放，但应用进程仍在退出。',
        'summary.quit-partial': '退出请求已发出，但仍有桌面端会话锁未释放。',
        'summary.quit-not-running': '桌面端未运行，无需关闭。',
        'summary.quit-not-installed': '未找到桌面端应用。',
        'summary.quit-failed': '桌面端没有接受退出请求。',
        'summary.force-none': '没有可终止的桌面端宿主进程。',
        'summary.force-ok': '已终止桌面端宿主，锁已释放。',
        'summary.force-failed': '强制终止后仍有会话锁未释放。',
        'summary.force-signal-failed': '无法发送 SIGTERM 信号。',
        'summary.restart-ok': 'web 端已重启，锁已释放。',
        'summary.restart-partial': '重启请求已发出，但未确认新进程启动。',
        'summary.restart-not-loaded': 'launchd 服务未加载，无法重启。',
        'summary.restart-failed': 'launchctl 重启失败。',
        'summary.action-error': '操作执行失败。',
        'disconnected.title': '与宿主断开连接',
        'disconnected.body': 'DSH 正在重启或已经退出。web 端通常几秒内恢复，请刷新页面；桌面端关闭后本页不会恢复。',
        'disconnected.reload': '刷新页面',
        'footer.mechanism': '会话写权是 session.lock 上的一把内核 flock，宿主进程退出时由内核自动释放。',
        'footer.follow': '另一端页面如果还停在该会话上，重连后会再次 follow 并抢回写权；切换前请先关闭或离开对方页面。',
        'footer.profile': 'DSH_PROFILE 只决定「当前宿主」的标注与警告；两个按钮在两端都可用。',
        'footer.commands': '面板实际执行的命令',
        'footer.lsof': '检查锁：',
        'error.load': '无法读取宿主状态',
        'error.retry': '重试',
        'error.actionTitle': '操作无法开始。',
        'error.auth': '当前宿主的登录或授权已失效，请刷新页面。',
        'error.timeout': '宿主没有及时响应。',
        'error.network': '无法连接宿主。',
        'error.hostHttp': '宿主拒绝了状态请求（HTTP {status}）。',
        'error.incompatible': '宿主返回了无法识别的状态数据。请刷新页面，或确认插件两端都已安装。',
        'error.busy': '另一个操作正在执行，请稍候再试。',
        'empty.loading': '正在读取会话锁…',
      },
    }

    /** Fill `{name}` placeholders in one translated string. */
    function fill(value, vars) {
      return String(value).replace(/\{(\w+)\}/g, (match, key) => (
        vars[key] === undefined ? match : String(vars[key])
      ))
    }

    /** One POST to the panel route; rejects when the Host refuses the call. */
    async function post(body, signal) {
      const response = await fetch(API_ROUTE, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
        credentials: 'same-origin',
        cache: 'no-store',
        signal,
      })
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (payload === null || typeof payload !== 'object') {
        const error = new Error(`HTTP ${response.status}`)
        error.status = response.status
        throw error
      }
      if (payload.ok !== true) {
        const error = new Error(typeof payload.message === 'string' ? payload.message : `HTTP ${response.status}`)
        error.status = response.status
        throw error
      }
      return payload.value
    }

    /** Fall back to the key text when a translated summary is missing. */
    function translateOr(t, key, fallback) {
      const value = t(key)
      return value === key ? fallback : value
    }

    // ---------------------------------------------------------------------
    // Icons
    // ---------------------------------------------------------------------

    let panelIconSeq = 0

    function PanelIcon({ size = 18, active = false }) {
      const maskId = useRef(null)
      if (maskId.current === null) {
        panelIconSeq += 1
        maskId.current = `slk-icon-mask-${panelIconSeq}`
      }
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 36 36',
        fill: 'none',
        'aria-hidden': true,
        style: {
          display: 'block',
          flex: 'none',
          color: active ? 'var(--dsw-alias-brand-primary)' : 'currentColor',
        },
      },
      h('path', {
        d: 'M11.6 18.4V14c0-4.3 2.8-7.4 6.9-7.4 3.6 0 6.1 2.1 6.8 5.4',
        stroke: 'currentColor',
        strokeWidth: active ? 3.6 : 3.2,
        strokeLinecap: 'round',
        opacity: 0.7,
      }),
      h('mask', {
        id: maskId.current,
        maskUnits: 'userSpaceOnUse',
        x: 0,
        y: 0,
        width: 36,
        height: 36,
      },
      h('rect', { x: 7.4, y: 18.4, width: 21.2, height: 13.4, rx: 4, fill: '#ffffff' }),
      h('circle', { cx: 18, cy: 24.1, r: 2, fill: '#000000' }),
      h('path', { d: 'M17.1 25.2h1.8L20.1 29h-4.2z', fill: '#000000' })),
      h('rect', {
        x: 7.4,
        y: 18.4,
        width: 21.2,
        height: 13.4,
        rx: 4,
        fill: 'currentColor',
        mask: `url(#${maskId.current})`,
      }))
    }

    function RefreshIcon() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': true, fill: 'none' },
        h('path', {
          d: 'M13 8a5 5 0 1 1-1.5-3.6M13 2.4V6H9.4',
          stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round',
        }))
    }

    function MonitorIcon() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': true, fill: 'none' },
        h('rect', { x: 1.8, y: 2.4, width: 12.4, height: 8.4, rx: 1.6, stroke: 'currentColor', strokeWidth: 1.4 }),
        h('path', { d: 'M5.4 13.6h5.2M8 10.8v2.8', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }))
    }

    function ServerIcon() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': true, fill: 'none' },
        h('rect', { x: 2, y: 2.2, width: 12, height: 4.6, rx: 1.3, stroke: 'currentColor', strokeWidth: 1.4 }),
        h('rect', { x: 2, y: 9.2, width: 12, height: 4.6, rx: 1.3, stroke: 'currentColor', strokeWidth: 1.4 }),
        h('circle', { cx: 4.6, cy: 4.5, r: 0.8, fill: 'currentColor' }),
        h('circle', { cx: 4.6, cy: 11.5, r: 0.8, fill: 'currentColor' }))
    }

    function WarnIcon() {
      return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', 'aria-hidden': true, fill: 'none', style: { flex: 'none', marginTop: '1px' } },
        h('path', { d: 'M8 1.9 14.6 13.4H1.4L8 1.9Z', stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round' }),
        h('path', { d: 'M8 6v3.6', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }),
        h('circle', { cx: 8, cy: 11.5, r: 0.85, fill: 'currentColor' }))
    }

    function LockIcon() {
      return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', 'aria-hidden': true, fill: 'none', style: { flex: 'none' } },
        h('rect', { x: 2.6, y: 7, width: 10.8, height: 7.2, rx: 1.8, stroke: 'currentColor', strokeWidth: 1.3 }),
        h('path', { d: 'M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }))
    }

    // ---------------------------------------------------------------------
    // Small view helpers
    // ---------------------------------------------------------------------

    function Chip({ tone = 'neutral', children }) {
      return h('span', { className: `slk_chip slk_chip_${tone}` }, children)
    }

    function StatusDot({ tone }) {
      return h('span', { className: `slk_dot slk_dot_${tone}`, 'aria-hidden': true })
    }

    function StepDot({ status }) {
      const tone = status === 'ok' ? 'ok'
        : status === 'failed' ? 'error'
          : status === 'warn' ? 'warn'
            : status === 'running' ? 'brand' : 'idle'
      return h(StatusDot, { tone })
    }

    function roleLabel(t, role) {
      if (role === 'desktop') return t('badge.desktop')
      if (role === 'web') return t('badge.web')
      return t('badge.other')
    }

    function roleTone(role) {
      if (role === 'desktop') return 'brand'
      if (role === 'web') return 'ok'
      return 'neutral'
    }

    function shortId(id) {
      return typeof id === 'string' && id.length > 8 ? `${id.slice(0, 8)}…` : id
    }

    // ---------------------------------------------------------------------
    // Page pieces
    // ---------------------------------------------------------------------

    function HostCard({ title, status, tone, lines, t }) {
      return h('div', { className: 'slk_host' },
        h('div', { className: 'slk_host_top' },
          h('span', { className: 'slk_host_title' }, title),
          h(Chip, { tone }, status)),
        lines.map((line, index) => h('div', {
          key: index,
          className: index === 0 ? 'slk_host_main' : 'slk_host_line',
        }, line)))
    }

    function Hosts({ snapshot, t }) {
      const self = snapshot.self
      const desktop = snapshot.hosts.desktop
      const web = snapshot.hosts.web
      const selfLabel = self.role === 'desktop'
        ? t('host.current.desktop')
        : self.role === 'web' ? t('host.current.web') : t('host.current.other')
      const desktopStatus = !desktop.installed
        ? t('host.notInstalled')
        : desktop.running ? t('host.running') : t('host.notRunning')
      const webStatus = !web.loaded
        ? t('host.notLoaded')
        : web.running ? t('host.running') : t('host.notRunning')
      return h('div', { className: 'slk_hosts' },
        h(HostCard, {
          t,
          title: t('host.current.title'),
          status: self.role === 'desktop' ? t('badge.desktop') : self.role === 'web' ? t('badge.web') : t('badge.other'),
          tone: self.role === 'desktop' ? 'brand' : self.role === 'web' ? 'ok' : 'neutral',
          lines: [
            selfLabel,
            h('span', { className: 'slk_mono' }, `${self.profile ? fill(t('host.current.profile'), { name: self.profile }) : '—'} · ${fill(t('host.current.pid'), { pid: self.pid })}`),
          ],
        }),
        h(HostCard, {
          t,
          title: t('host.desktop.title'),
          status: desktopStatus,
          tone: !desktop.installed ? 'neutral' : desktop.running ? 'brand' : 'neutral',
          lines: [
            fill(t('host.locks'), { count: desktop.lockCount }),
            h('span', { className: 'slk_mono' }, t('host.desktopDesc')),
          ],
        }),
        h(HostCard, {
          t,
          title: t('host.web.title'),
          status: webStatus,
          tone: !web.loaded ? 'error' : web.running ? 'ok' : 'warn',
          lines: [
            fill(t('host.locks'), { count: web.lockCount }),
            h('span', { className: 'slk_mono' }, fill(t('host.webDesc'), { target: web.target })),
          ],
        }))
    }

    function Holder({ holder, t }) {
      const chipTone = holder.isSelf ? 'brand' : roleTone(holder.role)
      return h('div', { className: 'slk_holder' },
        h('div', { className: 'slk_holder_head' },
          h(Chip, { tone: chipTone }, holder.isSelf ? t('badge.self') : roleLabel(t, holder.role)),
          h('span', { className: 'slk_holder_cmd' }, fill(t('locks.command'), { command: holder.command || '—', pid: holder.pid })),
          h('span', { className: 'slk_holder_profile' },
            holder.profile ? fill(t('locks.profile'), { name: holder.profile }) : t('locks.unknownProfile'))),
        h('div', { className: 'slk_sessions' },
          holder.sessions.map((session) => h('div', { className: 'slk_session', key: session.dir },
            h('span', { className: 'slk_session_icon' }, h(LockIcon, null)),
            h('span', { className: 'slk_mono', title: session.id }, fill(t('locks.session'), { id: shortId(session.id) })),
            h('span', { className: 'slk_session_ws', title: session.workspace },
              fill(t('locks.workspace'), { name: shortWorkspace(session.workspace) }))))))
    }

    /** Shorten one escaped workspace directory name for display. */
    function shortWorkspace(name) {
      const trimmed = String(name).replace(/^-+|-+$/g, '')
      return trimmed.length > 28 ? `…${trimmed.slice(-27)}` : trimmed
    }

    function Locks({ snapshot, t }) {
      const holders = snapshot.holders
      return h('section', { className: 'slk_section', 'aria-label': t('locks.title') },
        h('div', { className: 'slk_section_head' },
          h('div', { className: 'slk_section_titles' },
            h('h2', { className: 'slk_h2' }, t('locks.title')),
            h('p', { className: 'slk_hint' }, t('locks.subtitle'))),
          h(Chip, { tone: snapshot.lockCount > 0 ? 'warn' : 'ok' }, fill(t('locks.count'), { count: snapshot.lockCount }))),
        holders.length === 0
          ? h('div', { className: 'slk_card slk_empty' }, t('locks.none'))
          : holders.map((holder) => h(Holder, { key: holder.pid, holder, t })))
    }

    function ConfirmBlock({ title, note, running, onConfirm, onCancel, t, danger = true }) {
      const cancelRef = useRef(null)
      useEffect(() => { cancelRef.current?.focus?.() }, [])
      return h('div', { className: 'slk_confirm' },
        h('div', { className: 'slk_confirm_title' }, title),
        h('div', { className: 'slk_confirm_note' }, note),
        h('div', { className: 'slk_confirm_actions' },
          h('button', {
            type: 'button',
            ref: cancelRef,
            className: 'slk_btn',
            onClick: onCancel,
            disabled: running,
          }, t('action.cancel')),
          h('button', {
            type: 'button',
            className: `slk_btn ${danger ? 'slk_btn_danger_solid' : 'slk_btn_primary'}`,
            onClick: onConfirm,
            disabled: running,
          }, running ? t('action.running') : t('action.confirm'))))
    }

    function ActionCard({
      id, tone, icon, title, description, warning, disabledReason, confirm, onAsk, onCancel, onConfirm,
      running, blocked, t, extra,
    }) {
      const disabled = Boolean(disabledReason)
      return h('div', { id, className: `slk_card slk_action slk_action_${tone}` },
        h('div', { className: 'slk_action_head' },
          h('div', { className: `slk_action_icon slk_action_icon_${tone}` }, icon),
          h('div', { className: 'slk_action_body' },
            h('div', { className: 'slk_action_title_row' },
              h('h3', { className: 'slk_action_title' }, title),
              disabled ? h(Chip, { tone: 'neutral' }, disabledReason) : null),
            h('p', { className: 'slk_hint' }, description),
            warning ? h('div', { className: 'slk_warn' }, h(WarnIcon, null), h('span', null, warning)) : null,
            extra)),
        disabled ? null : (confirm
          ? h(ConfirmBlock, {
            title: confirm.title,
            note: confirm.note,
            running,
            onConfirm,
            onCancel,
            t,
          })
          : h('div', { className: 'slk_action_foot' },
            h('span', { className: 'slk_action_foot_note' }, t('action.confirmNote')),
            h('button', {
              type: 'button',
              className: `slk_btn ${tone === 'danger' ? 'slk_btn_danger' : 'slk_btn_primary'}`,
              onClick: onAsk,
              disabled: running || blocked,
              title: blocked && !running ? t('error.busy') : undefined,
            }, running ? t('action.running') : title))))
    }

    function ResultPanel({ record, snapshot, selfRole, onForceAsk, t }) {
      const statusTone = record.status === 'completed' ? 'ok'
        : record.status === 'partial' ? 'warn'
          : record.status === 'failed' ? 'error' : 'brand'
      const summary = record.status === 'running'
        ? t('action.running')
        : translateOr(t, `summary.${record.summary ?? 'action-error'}`, record.summary ?? '')
      const after = record.after ?? {}
      const remaining = record.action === 'restartWeb' ? after.webLockCount : after.desktopLockCount
      const actionTitle = record.action === 'quitDesktop'
        ? t('action.quit.title')
        : record.action === 'restartWeb' ? t('action.restart.title') : t('action.force.title')
      return h('section', { className: `slk_card slk_result slk_result_${statusTone}`, 'aria-live': 'polite' },
        h('div', { className: 'slk_section_head' },
          h('div', { className: 'slk_section_titles' },
            h('div', { className: 'slk_result_title_row' },
              h('h2', { className: 'slk_h2' }, t('result.title')),
              h(Chip, { tone: 'neutral' }, actionTitle)),
            h('p', { className: 'slk_hint' }, summary)),
          h(Chip, { tone: statusTone },
            record.status === 'running' ? t('result.running')
              : record.status === 'completed' ? t('result.completed')
                : record.status === 'partial' ? t('result.partial') : t('result.failed'))),
        h('div', { className: 'slk_metrics' },
          record.releasedLocks !== null && record.releasedLocks !== undefined
            ? h(Chip, { tone: record.releasedLocks > 0 ? 'ok' : 'neutral' }, fill(t('result.released'), { count: record.releasedLocks }))
            : null,
          typeof remaining === 'number'
            ? h(Chip, { tone: remaining > 0 ? 'warn' : 'ok' }, fill(
              record.action === 'restartWeb' ? t('result.remainingWeb') : t('result.remainingDesktop'),
              { count: remaining },
            ))
            : null,
          record.after && record.after.newPid !== undefined
            ? h('span', { className: 'slk_metric_mono' }, fill(t('result.webPid'), {
              from: record.before?.webPid ?? '—',
              to: record.after.newPid ?? t('result.noPid'),
            }))
            : null),
        h('div', { className: 'slk_steps' },
          (record.steps ?? []).map((step) => h('div', { key: `${step.code}-${step.startedAt}`, className: 'slk_step' },
            h(StepDot, { status: step.status }),
            h('span', { className: 'slk_step_title' }, translateOr(t, `step.${step.code}`, step.code)),
            step.detail ? h('span', { className: 'slk_step_detail slk_mono', title: step.detail }, step.detail) : null))),
        record.hint
          ? h('div', { className: `slk_warn ${record.hint === 'automation-denied' || record.hint === 'action-error' ? 'slk_warn_error' : ''}` },
            h(WarnIcon, null),
            h('span', null, [
              translateOr(t, `hint.${record.hint}`, record.hint),
              record.hint === 'automation-denied' && selfRole === 'desktop' ? ` ${t('hint.desktopQuitManually')}` : '',
            ].join('')))
          : null,
        record.error
          ? h('div', { className: 'slk_hint slk_mono slk_result_error_detail' }, record.error)
          : null,
        (record.hint === 'need-force' || record.hint === 'automation-denied') && snapshot.capabilities.forceQuit
          ? h('div', { className: 'slk_result_action' },
            h('button', {
              type: 'button',
              className: 'slk_btn slk_btn_danger',
              onClick: onForceAsk,
              disabled: record.status === 'running',
            }, t('action.force.title')))
          : null)
    }

    function Disconnected({ t }) {
      return h('div', { className: 'slk_banner', role: 'alert' },
        h(WarnIcon, null),
        h('div', { className: 'slk_banner_body' },
          h('div', { className: 'slk_banner_title' }, t('disconnected.title')),
          h('div', { className: 'slk_banner_text' }, t('disconnected.body'))),
        h('button', {
          type: 'button',
          className: 'slk_btn',
          onClick: () => { if (typeof window !== 'undefined') window.location.reload() },
        }, t('disconnected.reload')))
    }

    // ---------------------------------------------------------------------
    // Page
    // ---------------------------------------------------------------------

    function PanelPage({ locale }) {
      const { t, localeId } = useTranslation(locale)
      const [snapshot, setSnapshot] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState(null)
      const [actionError, setActionError] = useState(null)
      const [updatedAt, setUpdatedAt] = useState(null)
      const [confirming, setConfirming] = useState(null)
      const [pendingOp, setPendingOp] = useState(null)
      const [disconnected, setDisconnected] = useState(false)
      const [refreshing, setRefreshing] = useState(false)
      const alive = useRef(true)
      const inFlight = useRef(null)
      const requestSeq = useRef(0)
      const snapshotRef = useRef(null)
      const burstTimer = useRef(null)
      const failures = useRef(0)
      const starting = useRef(false)

      useEffect(() => {
        alive.current = true
        return () => {
          alive.current = false
          if (burstTimer.current !== null) clearTimeout(burstTimer.current)
          inFlight.current?.abort?.()
        }
      }, [])

      const applySnapshot = useCallback((value) => {
        snapshotRef.current = value
        setSnapshot(value)
        setUpdatedAt(Date.now())
        setError(null)
        setDisconnected(false)
        setActionError(null)
        failures.current = 0
      }, [])

      const refresh = useCallback(async (fresh = false) => {
        if (inFlight.current !== null) {
          if (!fresh) return
          inFlight.current.abort()
        }
        const controller = new AbortController()
        inFlight.current = controller
        const seq = requestSeq.current + 1
        requestSeq.current = seq
        const timer = window.setTimeout(() => controller.abort(), 15_000)
        try {
          const value = await post({ op: 'state', fresh: fresh === true }, controller.signal)
          if (!alive.current || seq !== requestSeq.current) return null
          applySnapshot(value)
          return value
        } catch (reason) {
          if (!alive.current || seq !== requestSeq.current) return null
          if (typeof reason?.status === 'number') {
            failures.current = 0
            setDisconnected(false)
            setError(reason.status === 401 || reason.status === 403
              ? t('error.auth')
              : `${fill(t('error.hostHttp'), { status: reason.status })} ${reason.message ?? ''}`.trim())
            return null
          }
          failures.current += 1
          if (failures.current >= 2) setDisconnected(true)
          if (snapshotRef.current === null) {
            setError(reason?.name === 'AbortError' ? t('error.timeout') : t('error.network'))
          }
          return null
        } finally {
          window.clearTimeout(timer)
          if (inFlight.current === controller) inFlight.current = null
          if (alive.current) setLoading(false)
        }
      }, [applySnapshot, t])

      const burst = useCallback(() => {
        if (burstTimer.current !== null) clearTimeout(burstTimer.current)
        let round = 0
        const tick = async () => {
          if (!alive.current) return
          round += 1
          const value = await refresh(true)
          if (!alive.current) return
          const status = value?.actions?.last?.status
          if (round >= BURST_ROUNDS || status === 'completed' || status === 'partial' || status === 'failed') return
          burstTimer.current = window.setTimeout(tick, BURST_MS)
        }
        void tick()
      }, [refresh])

      useEffect(() => {
        void refresh(false)
        const timer = window.setInterval(() => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
          void refresh(false)
        }, POLL_MS)
        const onVisible = () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'visible') void refresh(false)
        }
        const onFocus = () => { void refresh(false) }
        document.addEventListener('visibilitychange', onVisible)
        window.addEventListener('focus', onFocus)
        return () => {
          window.clearInterval(timer)
          document.removeEventListener('visibilitychange', onVisible)
          window.removeEventListener('focus', onFocus)
        }
      }, [refresh])

      const startAction = useCallback(async (op) => {
        if (starting.current) return
        starting.current = true
        setConfirming(null)
        setActionError(null)
        setPendingOp(op)
        const controller = new AbortController()
        const timer = window.setTimeout(() => controller.abort(), 12_000)
        try {
          const value = await post({ op }, controller.signal)
          const record = value && typeof value === 'object' ? value.record : null
          if (record !== null && alive.current) {
            setSnapshot((current) => current === null ? current : {
              ...current,
              actions: { running: true, last: record },
            })
          }
          burst()
        } catch (reason) {
          if (reason?.status === 409) {
            setActionError(t('error.busy'))
          } else if (reason?.status === 401 || reason?.status === 403) {
            setActionError(t('error.auth'))
          } else if (typeof reason?.status === 'number') {
            setActionError(reason.message || t('error.network'))
          } else {
            // A self-directed action can cut the connection before the
            // response lands; that is expected, not an action failure.
            const self = snapshotRef.current?.self
            const selfOp = (op === 'restartWeb' && self?.role === 'web')
              || (op === 'quitDesktop' && self?.role === 'desktop')
            if (selfOp) {
              setDisconnected(true)
              burst()
            } else if (reason?.name === 'AbortError') {
              setActionError(t('error.timeout'))
              burst()
            } else {
              setActionError(t('error.network'))
            }
          }
        } finally {
          starting.current = false
          window.clearTimeout(timer)
          if (alive.current) setPendingOp(null)
        }
      }, [burst, t])

      const lastRecord = snapshot?.actions?.last ?? null
      const showRecord = lastRecord !== null && (
        lastRecord.status === 'running' || (lastRecord.endedAt ?? 0) > Date.now() - 15 * 60 * 1000
      )
      const busy = pendingOp !== null || lastRecord?.status === 'running'
      const quitActive = pendingOp === 'quitDesktop' || pendingOp === 'forceQuit'
        || (lastRecord?.status === 'running' && (lastRecord.action === 'quitDesktop' || lastRecord.action === 'forceQuit'))
      const restartActive = pendingOp === 'restartWeb'
        || (lastRecord?.status === 'running' && lastRecord.action === 'restartWeb')
      let selfRole = snapshot?.self?.role ?? 'other'
      if (snapshot !== null && selfRole === 'other') {
        if (snapshot.hosts?.web?.pid === snapshot.self?.pid) selfRole = 'web'
        else if (snapshot.self?.profile === 'desktop') selfRole = 'desktop'
      }
      const targetSelf = (op) => (op === 'quitDesktop' && selfRole === 'desktop') || (op === 'restartWeb' && selfRole === 'web')

      const manualRefresh = useCallback(async () => {
        setRefreshing(true)
        try {
          await refresh(true)
        } finally {
          if (alive.current) setRefreshing(false)
        }
      }, [refresh])

      const refreshLabel = useMemo(() => {
        if (updatedAt === null) return ''
        let time
        try {
          time = new Intl.DateTimeFormat(localeId, {
            hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
          }).format(new Date(updatedAt))
        } catch {
          time = new Date(updatedAt).toLocaleTimeString()
        }
        return fill(t('header.updated'), { time })
      }, [updatedAt, localeId, t])

      const header = h('div', { className: 'slk_header' },
        h('div', { className: 'slk_titles' },
          h('h1', { className: 'slk_h1' }, t('title.page')),
          h('p', { className: 'slk_sub' }, t('title.subtitle'))),
        h('div', { className: 'slk_header_side' },
          h('span', { className: 'slk_updated' }, loading && snapshot === null ? t('empty.loading') : refreshLabel),
          h('button', {
            type: 'button',
            className: 'slk_btn slk_btn_compact',
            onClick: () => { void manualRefresh() },
            disabled: loading || refreshing,
            title: t('header.refresh'),
            'aria-label': t('header.refresh'),
          }, loading || refreshing
            ? h('span', { className: 'slk_spinner', 'aria-hidden': true })
            : h(RefreshIcon, null),
          h('span', null, t('header.refresh')))))

      if (snapshot === null) {
        return h('div', { className: 'slk_page' },
          h('div', { className: 'slk_shell' },
            header,
            disconnected ? h(Disconnected, { t }) : null,
            error
              ? h('div', { className: 'slk_card slk_error' },
                h('div', { className: 'slk_error_title' }, t('error.load')),
                h('div', { className: 'slk_hint slk_mono' }, error),
                h('button', { type: 'button', className: 'slk_btn', onClick: () => { void manualRefresh() } }, t('error.retry')))
              : h('div', { className: 'slk_card slk_empty' }, t('empty.loading'))))
      }

      if (!snapshot.self || !snapshot.hosts?.desktop || !snapshot.hosts?.web || !Array.isArray(snapshot.holders) || !snapshot.capabilities) {
        return h('div', { className: 'slk_page' },
          h('div', { className: 'slk_shell' },
            header,
            h('div', { className: 'slk_card slk_error' },
              h('div', { className: 'slk_error_title' }, t('error.load')),
              h('div', { className: 'slk_hint' }, t('error.incompatible')),
              h('button', { type: 'button', className: 'slk_btn', onClick: () => { void manualRefresh() } }, t('error.retry')))))
      }

      const askForce = () => {
        setConfirming('forceQuit')
        if (typeof window === 'undefined') return
        window.requestAnimationFrame(() => {
          document.getElementById('slk-quit-card')?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
        })
      }

      const quitConfirmNote = [
        t('action.confirmNote'),
        targetSelf('quitDesktop') ? t('action.quit.self') : '',
      ].filter(Boolean).join(' ')
      const forceConfirmNote = [
        t('action.confirmNote'),
        t('action.force.desc'),
        t('action.force.confirmNote'),
      ].filter(Boolean).join(' ')

      const quitCard = h(ActionCard, {
        key: 'quit',
        id: 'slk-quit-card',
        tone: 'danger',
        icon: h(MonitorIcon, null),
        title: t('action.quit.title'),
        description: t('action.quit.desc'),
        warning: targetSelf('quitDesktop') ? t('action.quit.self') : null,
        disabledReason: !snapshot.hosts.desktop.installed
          ? t('action.quit.notInstalled')
          : !snapshot.capabilities.quitDesktop ? t('action.quit.unavailable') : null,
        confirm: confirming === 'quitDesktop' || confirming === 'forceQuit'
          ? {
            title: confirming === 'forceQuit' ? t('action.force.title') : t('action.quit.title'),
            note: confirming === 'forceQuit' ? forceConfirmNote : quitConfirmNote,
          }
          : null,
        running: quitActive,
        blocked: busy,
        onAsk: () => setConfirming('quitDesktop'),
        onCancel: () => setConfirming(null),
        onConfirm: () => { void startAction(confirming === 'forceQuit' ? 'forceQuit' : 'quitDesktop') },
        t,
        extra: snapshot.capabilities.forceQuit && confirming === null
          ? h('button', {
            type: 'button',
            className: 'slk_link',
            onClick: askForce,
            disabled: busy,
          }, t('action.force.link'))
          : null,
      })

      const restartCard = h(ActionCard, {
        key: 'restart',
        tone: 'brand',
        icon: h(ServerIcon, null),
        title: t('action.restart.title'),
        description: t('action.restart.desc'),
        warning: targetSelf('restartWeb') ? t('action.restart.self') : null,
        disabledReason: !snapshot.capabilities.restartWeb ? t('action.restart.unavailable') : null,
        confirm: confirming === 'restartWeb'
          ? {
            title: t('action.restart.title'),
            note: [t('action.confirmNote'), targetSelf('restartWeb') ? t('action.restart.self') : '']
              .filter(Boolean).join(' '),
          }
          : null,
        running: restartActive,
        blocked: busy,
        onAsk: () => setConfirming('restartWeb'),
        onCancel: () => setConfirming(null),
        onConfirm: () => { void startAction('restartWeb') },
        t,
      })

      return h('div', { className: 'slk_page' },
        h('div', { className: 'slk_shell' },
          header,
          disconnected ? h(Disconnected, { t }) : null,
          error
            ? h('div', { className: 'slk_warn slk_warn_error', role: 'alert' },
              h(WarnIcon, null),
              h('span', null, `${t('error.load')} ${error}`))
            : null,
          actionError
            ? h('div', { className: 'slk_warn slk_warn_error', role: 'alert' },
              h(WarnIcon, null),
              h('span', null, `${t('error.actionTitle')} ${actionError}`))
            : null,
          h(Hosts, { snapshot, t }),
          h('section', { className: 'slk_section', 'aria-label': t('actions.title') },
            h('div', { className: 'slk_section_head' },
              h('div', { className: 'slk_section_titles' },
                h('h2', { className: 'slk_h2' }, t('actions.title')),
                h('p', { className: 'slk_hint' }, t('actions.subtitle')))),
            h('div', { className: 'slk_action_list' }, quitCard, restartCard),
            h('p', { className: 'slk_hint slk_after_switch' }, t('actions.afterSwitch'))),
          showRecord ? h(ResultPanel, {
            record: lastRecord,
            snapshot,
            selfRole,
            onForceAsk: askForce,
            t,
          }) : null,
          h(Locks, { snapshot, t }),
          h('footer', { className: 'slk_footer' },
            h('p', { className: 'slk_foot_line' }, t('footer.mechanism')),
            h('p', { className: 'slk_foot_line' }, t('footer.follow')),
            h('p', { className: 'slk_foot_line' }, t('footer.profile')),
            h('details', { className: 'slk_details' },
              h('summary', null, t('footer.commands')),
              ['quitDesktop', 'restartWeb', 'forceQuit'].map((key) => h('code', { key, className: 'slk_code' }, (snapshot.commands ?? {})[key])),
              h('div', { className: 'slk_details_note' },
                h('span', null, t('footer.lsof')),
                h('code', { className: 'slk_code slk_code_inline' }, (snapshot.commands ?? {}).lsof))))))
    }

    function useTranslation(locale) {
      const [localeId, setLocaleId] = useState(() => locale.getLocale().active)
      useEffect(() => locale.subscribe(() => setLocaleId(locale.getLocale().active)), [locale])
      const t = useMemo(() => locale.bind(NS), [locale, localeId])
      return { t, localeId }
    }

    const CSS = `
.slk_page { height: 100%; min-height: 0; overflow: auto; box-sizing: border-box; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 13px; }
.slk_shell { width: 100%; max-width: 980px; margin: 0 auto; box-sizing: border-box; padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 16px; }
.slk_header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.slk_titles { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.slk_h1 { margin: 0; font-size: 20px; line-height: 26px; font-weight: 600; letter-spacing: -0.01em; }
.slk_sub { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 18px; max-width: 620px; }
.slk_header_side { display: flex; align-items: center; gap: 10px; flex: none; }
.slk_updated { color: var(--dsw-alias-label-secondary); font-size: 11.5px; white-space: nowrap; }
.slk_btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; line-height: 1; cursor: pointer; white-space: nowrap; }
.slk_btn:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, var(--dsw-alias-bg-layer-1)); }
.slk_btn:disabled { opacity: 0.5; cursor: not-allowed; }
.slk_btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.slk_btn_compact { height: 28px; padding: 0 9px; }
.slk_btn_primary { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 38%, var(--dsw-alias-border-l1)); color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, var(--dsw-alias-bg-layer-1)); }
.slk_btn_primary:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 15%, var(--dsw-alias-bg-layer-1)); }
.slk_btn_danger { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, var(--dsw-alias-border-l1)); color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-layer-1)); }
.slk_btn_danger:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 14%, var(--dsw-alias-bg-layer-1)); }
.slk_btn_danger_solid { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-bg-base); background: var(--dsw-alias-state-error-primary); }
.slk_btn_danger_solid:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 86%, var(--dsw-alias-label-primary)); }
.slk_chip { display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 7px; border-radius: 999px; font-size: 11px; line-height: 1; white-space: nowrap; background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); color: var(--dsw-alias-label-secondary); }
.slk_chip_brand { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 13%, transparent); color: var(--dsw-alias-brand-primary); }
.slk_chip_ok { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 13%, transparent); color: var(--dsw-alias-state-success-primary); }
.slk_chip_warn { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 15%, transparent); color: var(--dsw-alias-state-warn-primary); }
.slk_chip_error { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 13%, transparent); color: var(--dsw-alias-state-error-primary); }
.slk_hosts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.slk_host { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 12px 14px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.slk_host_top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.slk_host_title { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.slk_host_main { font-size: 13.5px; font-weight: 600; line-height: 19px; overflow-wrap: anywhere; }
.slk_host_line { color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 17px; overflow-wrap: anywhere; }
.slk_section { display: flex; flex-direction: column; gap: 10px; }
.slk_section_head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.slk_section_titles { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.slk_h2 { margin: 0; font-size: 13px; line-height: 18px; font-weight: 600; }
.slk_hint { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 17px; }
.slk_card { border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; box-sizing: border-box; }
.slk_empty { padding: 22px 16px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 19px; }
.slk_holder { display: flex; flex-direction: column; gap: 9px; padding: 12px 14px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.slk_holder_head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.slk_holder_cmd { font-size: 12.5px; font-weight: 600; }
.slk_holder_profile { margin-left: auto; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.slk_sessions { display: flex; flex-direction: column; gap: 5px; padding-top: 2px; border-top: 1px dashed var(--dsw-alias-border-l1); }
.slk_session { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; padding-top: 4px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.slk_session_icon { display: inline-flex; color: var(--dsw-alias-state-warn-primary); }
.slk_session_ws { color: var(--dsw-alias-label-secondary); opacity: 0.85; overflow-wrap: anywhere; }
.slk_mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; }
.slk_action_list { display: flex; flex-direction: column; gap: 10px; }
.slk_after_switch { margin-top: -2px; }
.slk_action { gap: 12px; }
.slk_action_head { display: flex; align-items: flex-start; gap: 11px; }
.slk_action_icon { flex: none; width: 30px; height: 30px; border-radius: 8px; display: flex; align-items: center; justify-content: center; }
.slk_action_icon_danger { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 11%, transparent); }
.slk_action_icon_brand { color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 11%, transparent); }
.slk_action_body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.slk_action_title_row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.slk_action_title { margin: 0; font-size: 13.5px; line-height: 19px; font-weight: 600; }
.slk_action_foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.slk_action_foot_note { color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 16px; max-width: 520px; }
.slk_warn { display: flex; align-items: flex-start; gap: 8px; padding: 8px 10px; border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 11%, transparent); color: var(--dsw-alias-state-warn-primary); font-size: 12px; line-height: 17px; }
.slk_warn_error { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 11%, transparent); color: var(--dsw-alias-state-error-primary); }
.slk_link { align-self: flex-start; padding: 0; border: 0; background: none; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11.5px; line-height: 16px; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
.slk_link:hover { color: var(--dsw-alias-label-primary); }
.slk_link:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; border-radius: 4px; }
.slk_confirm { display: flex; flex-direction: column; gap: 7px; padding: 10px 12px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 36%, var(--dsw-alias-border-l1)); border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 6%, var(--dsw-alias-bg-layer-2)); }
.slk_confirm_title { font-size: 12.5px; font-weight: 600; }
.slk_confirm_note { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 17px; }
.slk_confirm_actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 2px; }
.slk_result { border-left-style: solid; border-left-width: 3px; }
.slk_result_ok { border-left-color: var(--dsw-alias-state-success-primary); }
.slk_result_warn { border-left-color: var(--dsw-alias-state-warn-primary); }
.slk_result_error { border-left-color: var(--dsw-alias-state-error-primary); }
.slk_result_brand { border-left-color: var(--dsw-alias-brand-primary); }
.slk_metrics { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.slk_metric_mono { color: var(--dsw-alias-label-secondary); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; }
.slk_steps { display: flex; flex-direction: column; gap: 5px; }
.slk_step { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; font-size: 12px; line-height: 17px; }
.slk_step_title { flex: none; }
.slk_step_detail { color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.slk_dot { display: inline-block; flex: none; width: 7px; height: 7px; margin-right: 2px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.slk_dot_ok { background: var(--dsw-alias-state-success-primary); }
.slk_dot_warn { background: var(--dsw-alias-state-warn-primary); }
.slk_dot_error { background: var(--dsw-alias-state-error-primary); }
.slk_dot_brand { background: var(--dsw-alias-brand-primary); }
.slk_dot_idle { background: var(--dsw-alias-state-idle-primary); }
.slk_result_action { display: flex; }
.slk_result_title_row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.slk_result_error_detail { color: var(--dsw-alias-state-error-primary); overflow-wrap: anywhere; }
.slk_banner { display: flex; align-items: flex-start; gap: 10px; padding: 11px 13px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 34%, var(--dsw-alias-border-l1)); border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 9%, var(--dsw-alias-bg-layer-1)); color: var(--dsw-alias-state-warn-primary); }
.slk_banner_body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.slk_banner_title { font-size: 12.5px; font-weight: 600; }
.slk_banner_text { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 17px; }
.slk_error { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 34%, var(--dsw-alias-border-l1)); }
.slk_error_title { font-size: 13px; font-weight: 600; color: var(--dsw-alias-state-error-primary); }
.slk_footer { display: flex; flex-direction: column; gap: 5px; padding-top: 4px; border-top: 1px solid var(--dsw-alias-border-l1); }
.slk_foot_line { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 17px; }
.slk_details { margin-top: 4px; }
.slk_details summary { cursor: pointer; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 18px; }
.slk_details summary:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; border-radius: 4px; }
.slk_code { display: block; margin: 6px 0 0; padding: 7px 9px; border-radius: 7px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; line-height: 16px; white-space: pre-wrap; word-break: break-all; }
.slk_code_inline { display: inline-block; margin: 0 0 0 6px; }
.slk_details_note { margin-top: 6px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 17px; }
.slk_spinner { width: 13px; height: 13px; border: 2px solid color-mix(in srgb, var(--dsw-alias-label-secondary) 30%, transparent); border-top-color: var(--dsw-alias-label-primary); border-radius: 50%; animation: slk_spin 0.8s linear infinite; }
@keyframes slk_spin { to { transform: rotate(360deg); } }
@media (max-width: 900px) {
  .slk_hosts { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 760px) {
  .slk_shell { padding: 16px 16px 36px; gap: 14px; }
  .slk_header_side { width: 100%; justify-content: space-between; }
  .slk_action_foot_note { max-width: none; }
  .slk_updated { white-space: normal; }
}
@media (prefers-reduced-motion: reduce) {
  .slk_spinner { animation: none; }
}
`

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)

        ctx.effect(() => ctx.locale.register(NS, { en: DICT.en, zh: DICT.zh }), 'session-locks: dictionaries')

        ctx.effect(() => {
          if (typeof document === 'undefined') return () => {}
          const style = document.createElement('style')
          style.setAttribute('data-plugin-css', '@local/dsh-session-locks')
          style.textContent = CSS
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'session-locks: stylesheet')

        function RegisteredPanel() {
          return h(PanelPage, { locale: ctx.locale })
        }

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 45,
          locale: NS,
          label: () => t('nav.label'),
        }, PanelIcon))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, RegisteredPanel))
      },
    }
  },
})
