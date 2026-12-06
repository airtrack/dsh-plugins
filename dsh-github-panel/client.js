window.__ModuleLoader__.load({
  id: '@local/dsh-github-panel',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const ENDPOINT = '/plugin-github'
    const PAGE_SIZE = 100
    const HASH_PREFIX = '#github-panel/'

    /** Repository hash links keep a native navigation path beside React clicks. */
    function repoHash(owner, name) {
      return HASH_PREFIX + encodeURIComponent(owner) + '/' + encodeURIComponent(name)
    }

    function hashTarget() {
      if (typeof window === 'undefined') return null
      const raw = window.location.hash || ''
      if (raw.indexOf(HASH_PREFIX) !== 0) return null
      const rest = raw.slice(HASH_PREFIX.length)
      const slash = rest.indexOf('/')
      if (slash <= 0 || slash === rest.length - 1) return null
      try {
        const owner = decodeURIComponent(rest.slice(0, slash))
        const name = decodeURIComponent(rest.slice(slash + 1))
        if (owner === '' || name === '') return null
        return { kind: 'repo', owner, name }
      } catch {
        return null
      }
    }

    function clearHash() {
      try {
        window.history.replaceState(null, '', window.location.pathname + window.location.search)
      } catch {
        // A restricted webview may refuse history writes; the view still changes.
      }
    }

    /** Fire-and-forget diagnostics for the Host's bounded loopback log. */
    function reportDebug(event, detail) {
      try {
        fetch(ENDPOINT + '/debug/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ event, detail }),
          keepalive: true,
        }).catch(() => {})
      } catch {
        // Diagnostics must never break the page.
      }
    }

    const DICT = {
      en: {
        'nav.label': 'GitHub Repositories',
        'brand.name': 'GitHub',
        'header.search': 'Find a repository…',
        'header.signedInAs': 'Signed in as {login}',
        'header.profile': 'Open profile on GitHub',
        'header.signOut': 'Sign out',
        'header.refresh': 'Refresh repositories',
        'common.loading': 'Loading…',
        'common.retry': 'Try again',
        'common.cancel': 'Cancel',
        'common.copy': 'Copy',
        'common.copied': 'Copied',
        'common.back': 'Back to repositories',
        'error.crashTitle': 'The GitHub panel hit a rendering error',
        'error.crashHint': 'Copy the message below and report it so the panel can be fixed.',
        'common.open': 'Open on GitHub',
        'login.title': 'Sign in to GitHub',
        'login.subtitle': 'Connect your GitHub account to browse your own repositories inside DSH.',
        'login.tab.token': 'Access token',
        'login.tab.device': 'Device code',
        'login.token.label': 'Personal access token',
        'login.token.placeholder': 'ghp_… or github_pat_…',
        'login.token.hint': 'A classic token needs the repo and read:user scopes. A fine-grained token needs read access to your repositories.',
        'login.token.create': 'Create a token on GitHub',
        'login.token.submit': 'Sign in',
        'login.token.required': 'Paste an access token to continue.',
        'login.device.clientId': 'OAuth App client ID',
        'login.device.clientIdHint': 'Device flow never uses a client secret: create an OAuth App (any callback URL works) and paste its Client ID once.',
        'login.device.createApp': 'Create an OAuth App',
        'login.device.start': 'Generate device code',
        'login.device.codeLabel': 'Enter this code on GitHub',
        'login.device.open': 'Open github.com/login/device',
        'login.device.waiting': 'Waiting for you to authorize this device…',
        'login.device.authorized': 'Authorized. Loading your repositories…',
        'login.device.expired': 'The code expired. Generate a new one.',
        'login.device.denied': 'Authorization was denied.',
        'login.device.cancel': 'Cancel',
        'login.device.required': 'Paste your OAuth App client ID first.',
        'login.security': 'The token stays on this machine in the DSH data directory with 0600 permissions, is never sent to the model, and survives a DSH restart.',
        'login.error': 'Sign in failed.',
        'repos.title': 'Repositories',
        'repos.subtitle': '{count} repositories',
        'repos.refresh': 'Refresh',
        'repos.new': 'New repository',
        'repos.search': 'Filter repositories…',
        'repos.sort.updated': 'Last updated',
        'repos.sort.name': 'Name',
        'repos.sort.stars': 'Stars',
        'repos.filter.all': 'All',
        'repos.filter.public': 'Public',
        'repos.filter.private': 'Private',
        'repos.filter.sources': 'Sources',
        'repos.filter.forks': 'Forks',
        'repos.filter.archived': 'Archived',
        'repos.language': 'Language',
        'repos.language.all': 'All languages',
        'repos.empty.title': 'No repositories to show',
        'repos.empty.hint': 'No repositories match the current filters.',
        'repos.empty.all': 'This account has no repositories yet.',
        'repos.clearFilters': 'Clear filters',
        'repos.showing': 'Showing {shown} of {total}',
        'repos.totalHint': 'more available',
        'repos.loadMore': 'Load more',
        'repos.updated': 'Updated {time}',
        'repos.signedOut': 'Your GitHub session is no longer valid. Sign in again.',
        'repos.signInAgain': 'Sign in again',
        'repo.private': 'Private',
        'repo.public': 'Public',
        'repo.fork': 'Fork',
        'repo.archived': 'Archived',
        'repo.tab.code': 'Code',
        'repo.tab.issues': 'Issues',
        'repo.tab.pulls': 'Pull requests',
        'repo.tab.commits': 'Commits',
        'repo.star': 'Star',
        'repo.starred': 'Starred',
        'repo.noReadme': 'This repository has no README.',
        'repo.empty': 'This repository is empty.',
        'repo.latestCommit': 'Latest commit',
        'repo.about': 'About',
        'repo.about.website': 'Website',
        'repo.about.topics': 'Topics',
        'repo.about.languages': 'Languages',
        'repo.about.stars': 'stars',
        'repo.about.forks': 'forks',
        'repo.about.watchers': 'watching',
        'repo.about.license': 'License',
        'repo.about.updated': 'Updated',
        'repo.about.size': 'Size',
        'repo.about.noDescription': 'No description provided.',
        'repo.issues.open': 'Open',
        'repo.issues.closed': 'Closed',
        'repo.issues.empty': 'No open issues',
        'repo.issues.emptyClosed': 'No closed issues',
        'repo.issues.comments': '{count} comments',
        'repo.pulls.open': 'Open',
        'repo.pulls.closed': 'Closed',
        'repo.pulls.empty': 'No open pull requests',
        'repo.pulls.emptyClosed': 'No closed pull requests',
        'repo.commits.empty': 'No commits on this branch',
        'repo.commits.onBranch': 'History on {branch}',
        'repo.file.binary': 'This file is binary or larger than 512 KB, so it is not previewed here.',
        'repo.file.empty': 'This file is empty.',
        'repo.file.lines': 'Showing the first {count} lines',
        'repo.file.open': 'View file on GitHub',
        'repo.error.notFound': 'This repository was not found, or your token cannot access it.',
        'repo.error.generic': 'Could not load this repository.',
        'error.rateLimited': 'GitHub rate limit reached. Try again {time}.',
        'error.unauthorized': 'GitHub rejected the token. Check that it is valid and has not expired.',
        'error.network': 'Could not reach GitHub. Check your network and retry.',
        'error.generic': 'Something went wrong while talking to GitHub.',
        'error.localOnly': 'This panel only works when the DSH Web UI is opened on this machine.',
      },
      zh: {
        'nav.label': 'GitHub 仓库面板',
        'brand.name': 'GitHub',
        'header.search': '查找仓库…',
        'header.signedInAs': '当前登录 {login}',
        'header.profile': '在 GitHub 打开个人主页',
        'header.signOut': '退出登录',
        'header.refresh': '刷新仓库列表',
        'common.loading': '加载中…',
        'common.retry': '重试',
        'common.cancel': '取消',
        'common.copy': '复制',
        'common.copied': '已复制',
        'common.back': '返回仓库列表',
        'error.crashTitle': 'GitHub 面板渲染出错',
        'error.crashHint': '把下面的错误信息复制出来反馈，方便修复。',
        'common.open': '在 GitHub 打开',
        'login.title': '登录 GitHub',
        'login.subtitle': '连接你的 GitHub 账号，在 DSH 内浏览自己的仓库。',
        'login.tab.token': '访问令牌',
        'login.tab.device': '设备码',
        'login.token.label': '个人访问令牌',
        'login.token.placeholder': 'ghp_… 或 github_pat_…',
        'login.token.hint': '经典令牌需要 repo 与 read:user 权限；细粒度令牌需要对你仓库的只读权限。',
        'login.token.create': '在 GitHub 创建令牌',
        'login.token.submit': '登录',
        'login.token.required': '请先粘贴访问令牌。',
        'login.device.clientId': 'OAuth App Client ID',
        'login.device.clientIdHint': '设备码流程不需要 client secret：创建一个 OAuth App（回调地址随意），把它的 Client ID 粘贴到这里一次即可。',
        'login.device.createApp': '创建 OAuth App',
        'login.device.start': '生成设备码',
        'login.device.codeLabel': '在 GitHub 输入此设备码',
        'login.device.open': '打开 github.com/login/device',
        'login.device.waiting': '等待你在 GitHub 上完成授权…',
        'login.device.authorized': '授权成功，正在加载仓库…',
        'login.device.expired': '设备码已过期，请重新生成。',
        'login.device.denied': '授权被拒绝。',
        'login.device.cancel': '取消',
        'login.device.required': '请先填写 OAuth App Client ID。',
        'login.security': '令牌只保存在本机 DSH 数据目录中（0600 权限），不会进入模型上下文，DSH 重启后登录状态仍然保持。',
        'login.error': '登录失败。',
        'repos.title': '仓库',
        'repos.subtitle': '共 {count} 个仓库',
        'repos.refresh': '刷新',
        'repos.new': '新建仓库',
        'repos.search': '筛选仓库…',
        'repos.sort.updated': '最近更新',
        'repos.sort.name': '名称',
        'repos.sort.stars': '星标',
        'repos.filter.all': '全部',
        'repos.filter.public': '公开',
        'repos.filter.private': '私有',
        'repos.filter.sources': '源仓库',
        'repos.filter.forks': 'Fork',
        'repos.filter.archived': '已归档',
        'repos.language': '语言',
        'repos.language.all': '全部语言',
        'repos.empty.title': '没有可显示的仓库',
        'repos.empty.hint': '当前筛选条件下没有仓库。',
        'repos.empty.all': '这个账号还没有仓库。',
        'repos.clearFilters': '清除筛选',
        'repos.showing': '已显示 {shown} / {total}',
        'repos.totalHint': '还有更多',
        'repos.loadMore': '加载更多',
        'repos.updated': '{time}更新',
        'repos.signedOut': 'GitHub 登录状态已失效，请重新登录。',
        'repos.signInAgain': '重新登录',
        'repo.private': '私有',
        'repo.public': '公开',
        'repo.fork': 'Fork',
        'repo.archived': '已归档',
        'repo.tab.code': '代码',
        'repo.tab.issues': '议题',
        'repo.tab.pulls': '拉取请求',
        'repo.tab.commits': '提交',
        'repo.star': '星标',
        'repo.starred': '已星标',
        'repo.noReadme': '这个仓库没有 README。',
        'repo.empty': '这个仓库还是空的。',
        'repo.latestCommit': '最新提交',
        'repo.about': '关于',
        'repo.about.website': '网站',
        'repo.about.topics': '主题',
        'repo.about.languages': '语言',
        'repo.about.stars': '星标',
        'repo.about.forks': 'Fork',
        'repo.about.watchers': '关注',
        'repo.about.license': '许可证',
        'repo.about.updated': '更新于',
        'repo.about.size': '大小',
        'repo.about.noDescription': '没有填写简介。',
        'repo.issues.open': '打开',
        'repo.issues.closed': '已关闭',
        'repo.issues.empty': '没有打开的议题',
        'repo.issues.emptyClosed': '没有已关闭的议题',
        'repo.issues.comments': '{count} 条评论',
        'repo.pulls.open': '打开',
        'repo.pulls.closed': '已关闭',
        'repo.pulls.empty': '没有打开的拉取请求',
        'repo.pulls.emptyClosed': '没有已关闭的拉取请求',
        'repo.commits.empty': '这个分支还没有提交',
        'repo.commits.onBranch': '{branch} 的提交历史',
        'repo.file.binary': '该文件是二进制文件或大于 512 KB，未在此预览。',
        'repo.file.empty': '这个文件是空的。',
        'repo.file.lines': '仅显示前 {count} 行',
        'repo.file.open': '在 GitHub 查看文件',
        'repo.error.notFound': '找不到这个仓库，或者令牌没有访问权限。',
        'repo.error.generic': '无法加载这个仓库。',
        'error.rateLimited': 'GitHub 接口频率受限，请在 {time}后重试。',
        'error.unauthorized': 'GitHub 拒绝了该令牌，请确认它有效且未过期。',
        'error.network': '无法连接 GitHub，请检查网络后重试。',
        'error.generic': '访问 GitHub 时出现错误。',
        'error.localOnly': '这个面板只在打开本机 DSH Web 界面时可用。',
      },
    }

    const CSS = `
      .ghp-root {
        height: 100%;
        min-height: 100%;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
        font-size: 14px;
        line-height: 1.5;
        overflow: hidden;
      }
      .ghp-topbar {
        flex: none;
        display: flex;
        align-items: center;
        gap: 14px;
        height: 56px;
        padding: 0 22px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-layer-1);
        position: relative;
        z-index: 6;
      }
      .ghp-brand {
        display: inline-flex;
        align-items: center;
        gap: 9px;
        min-width: 0;
        color: var(--dsw-alias-label-primary);
      }
      .ghp-brand__mark {
        width: 28px;
        height: 28px;
        border-radius: 8px;
        display: grid;
        place-items: center;
        background: linear-gradient(135deg, #3b82f6, #8b5cf6);
        color: #ffffff;
        flex: none;
      }
      .ghp-brand__name {
        font-size: 15px;
        font-weight: 650;
        letter-spacing: -0.01em;
        white-space: nowrap;
      }
      .ghp-search {
        position: relative;
        flex: 1 1 auto;
        max-width: 460px;
        min-width: 120px;
      }
      .ghp-search__icon {
        position: absolute;
        left: 10px;
        top: 50%;
        transform: translateY(-50%);
        color: var(--dsw-alias-label-secondary);
        pointer-events: none;
        display: flex;
      }
      .ghp-input {
        box-sizing: border-box;
        width: 100%;
        height: 32px;
        padding: 0 12px;
        border-radius: 6px;
        border: 1px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-base);
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 13px;
        outline: none;
        transition: border-color 0.12s ease, box-shadow 0.12s ease;
      }
      .ghp-search .ghp-input { padding-left: 32px; }
      .ghp-input::placeholder { color: var(--dsw-alias-label-secondary); }
      .ghp-input:focus {
        border-color: var(--dsw-alias-brand-primary);
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent);
      }
      .ghp-topbar__spacer { flex: 1 1 auto; }
      .ghp-user {
        position: relative;
        flex: none;
      }
      .ghp-user__trigger {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        height: 34px;
        padding: 0 8px 0 4px;
        border: 1px solid transparent;
        border-radius: 999px;
        background: transparent;
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 13px;
        cursor: pointer;
      }
      .ghp-user__trigger:hover { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); }
      .ghp-avatar {
        border-radius: 50%;
        background: var(--dsw-alias-bg-layer-2);
        display: inline-grid;
        place-items: center;
        overflow: hidden;
        flex: none;
        color: var(--dsw-alias-label-secondary);
        font-weight: 600;
        border: 1px solid var(--dsw-alias-border-l1);
      }
      .ghp-avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .ghp-menu {
        position: absolute;
        right: 0;
        top: calc(100% + 8px);
        min-width: 228px;
        padding: 6px;
        background: var(--dsw-alias-bg-overlay);
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 10px;
        box-shadow: 0 12px 32px color-mix(in srgb, var(--dsw-alias-label-primary) 14%, transparent);
        z-index: 30;
      }
      .ghp-menu__meta {
        padding: 8px 10px 6px;
        font-size: 12px;
        color: var(--dsw-alias-label-secondary);
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        margin-bottom: 4px;
      }
      .ghp-menu__item {
        display: flex;
        width: 100%;
        align-items: center;
        gap: 9px;
        padding: 8px 10px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 13px;
        text-align: left;
        text-decoration: none;
        cursor: pointer;
      }
      .ghp-menu__item:hover { background: var(--dsw-alias-bg-layer-2); }
      .ghp-menu__item.is-danger { color: var(--dsw-alias-state-error-primary); }
      .ghp-body {
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        display: flex;
        flex-direction: column;
      }
      .ghp-container {
        width: 100%;
        max-width: 1280px;
        margin: 0 auto;
        padding: 26px 32px 64px;
        box-sizing: border-box;
      }
      .ghp-page-head {
        display: flex;
        align-items: flex-end;
        gap: 16px;
        flex-wrap: wrap;
        margin-bottom: 18px;
      }
      .ghp-page-title {
        margin: 0;
        font-size: 22px;
        font-weight: 600;
        letter-spacing: -0.015em;
        display: flex;
        align-items: baseline;
        gap: 10px;
      }
      .ghp-page-count {
        font-size: 13px;
        font-weight: 400;
        color: var(--dsw-alias-label-secondary);
      }
      .ghp-page-head__actions { margin-left: auto; display: flex; gap: 8px; align-items: center; }
      .ghp-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        height: 32px;
        padding: 0 12px;
        border-radius: 6px;
        border: 1px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 13px;
        font-weight: 500;
        text-decoration: none;
        cursor: pointer;
        white-space: nowrap;
        transition: background 0.12s ease, border-color 0.12s ease;
      }
      .ghp-btn:hover { border-color: var(--dsw-alias-state-idle-primary); }
      .ghp-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
      .ghp-btn[disabled], .ghp-btn[aria-disabled="true"] { opacity: 0.55; cursor: not-allowed; }
      .ghp-btn[aria-disabled="true"]:hover { border-color: var(--dsw-alias-border-l2); }
      .ghp-btn--primary {
        background: var(--dsw-alias-brand-primary);
        border-color: transparent;
        color: #ffffff;
      }
      .ghp-btn--primary:hover { border-color: transparent; filter: brightness(1.06); }
      .ghp-btn--ghost { background: transparent; }
      .ghp-btn--sm { height: 28px; padding: 0 9px; font-size: 12px; }
      .ghp-btn--icon { width: 32px; padding: 0; }
      .ghp-btn--icon.ghp-btn--sm { width: 28px; }
      .ghp-filterbar {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        padding: 10px 0 18px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        margin-bottom: 20px;
      }
      .ghp-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 28px;
        padding: 0 11px;
        border-radius: 999px;
        border: 1px solid var(--dsw-alias-border-l1);
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
      }
      .ghp-chip:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
      .ghp-chip.is-active {
        background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
        border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 40%, transparent);
        color: var(--dsw-alias-brand-primary);
        font-weight: 500;
      }
      .ghp-select {
        height: 28px;
        padding: 0 8px;
        border-radius: 6px;
        border: 1px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
      }
      .ghp-filterbar__spacer { flex: 1 1 auto; }
      .ghp-repo-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(330px, 1fr));
        gap: 16px;
      }
      .ghp-repo-card {
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        gap: 10px;
        min-height: 158px;
        padding: 16px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 10px;
        background: var(--dsw-alias-bg-layer-1);
        cursor: pointer;
        text-align: left;
        color: inherit;
        font: inherit;
        text-decoration: none;
        transition: border-color 0.12s ease, box-shadow 0.12s ease;
      }
      .ghp-repo-card__arrow {
        display: inline-flex;
        align-items: center;
        align-self: center;
        color: var(--dsw-alias-label-secondary);
      }
      .ghp-repo-card:hover .ghp-repo-card__arrow { color: var(--dsw-alias-brand-primary); }
      .ghp-repo-card:hover {
        border-color: var(--dsw-alias-brand-primary);
        box-shadow: 0 6px 20px color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent);
      }
      .ghp-repo-card:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
      .ghp-repo-card__top { display: flex; align-items: center; gap: 8px; min-width: 0; }
      .ghp-repo-card__name {
        font-size: 15px;
        font-weight: 600;
        color: var(--dsw-alias-brand-primary);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .ghp-repo-card__owner { font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .ghp-repo-card__desc {
        margin: 0;
        font-size: 13px;
        color: var(--dsw-alias-label-secondary);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        min-height: 38px;
      }
      .ghp-repo-card__foot {
        margin-top: auto;
        display: flex;
        align-items: center;
        gap: 14px;
        font-size: 12px;
        color: var(--dsw-alias-label-secondary);
        flex-wrap: wrap;
      }
      .ghp-repo-card__meta { display: inline-flex; align-items: center; gap: 5px; }
      .ghp-pill {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 20px;
        padding: 0 7px;
        border-radius: 999px;
        border: 1px solid var(--dsw-alias-border-l2);
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        font-weight: 500;
        white-space: nowrap;
        flex: none;
      }
      .ghp-pill--brand {
        border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, transparent);
        color: var(--dsw-alias-brand-primary);
        background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, transparent);
      }
      .ghp-pill--warn {
        border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 55%, transparent);
        color: var(--dsw-alias-state-warn-primary);
      }
      .ghp-dot { width: 9px; height: 9px; border-radius: 50%; flex: none; display: inline-block; background: var(--dsw-alias-state-idle-primary); }
      .ghp-repo-empty { padding: 56px 24px; display: flex; flex-direction: column; align-items: center; gap: 8px; color: var(--dsw-alias-label-secondary); }
      .ghp-repo-empty__title { color: var(--dsw-alias-label-primary); font-size: 15px; font-weight: 600; }
      .ghp-skeleton {
        background: var(--dsw-alias-bg-layer-2);
        border-radius: 6px;
        animation: ghp-shimmer 1.4s ease-in-out infinite;
      }
      @keyframes ghp-shimmer {
        0% { opacity: 0.55; }
        50% { opacity: 0.95; }
        100% { opacity: 0.55; }
      }
      .ghp-repo-head {
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        margin-bottom: 20px;
      }
      .ghp-breadcrumb {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 13px;
        color: var(--dsw-alias-label-secondary);
        flex-wrap: wrap;
        min-width: 0;
      }
      .ghp-breadcrumb__link {
        border: 0;
        background: transparent;
        color: inherit;
        font: inherit;
        padding: 0;
        cursor: pointer;
        text-decoration: none;
      }
      .ghp-breadcrumb__link:hover { color: var(--dsw-alias-brand-primary); text-decoration: underline; }
      .ghp-repo-title-row {
        display: flex;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
        padding: 10px 0 14px;
      }
      .ghp-repo-title {
        display: flex;
        align-items: center;
        gap: 9px;
        font-size: 20px;
        font-weight: 600;
        letter-spacing: -0.01em;
        min-width: 0;
        flex-wrap: wrap;
      }
      .ghp-repo-title__name { color: var(--dsw-alias-brand-primary); }
      .ghp-repo-title__sep { color: var(--dsw-alias-label-secondary); font-weight: 400; }
      .ghp-repo-desc {
        margin: 0;
        font-size: 13px;
        color: var(--dsw-alias-label-secondary);
        max-width: 820px;
      }
      .ghp-repo-actions { margin-left: auto; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
      .ghp-tabs {
        display: flex;
        gap: 2px;
        overflow-x: auto;
        scrollbar-width: none;
        margin-top: 12px;
      }
      .ghp-tabs::-webkit-scrollbar { display: none; }
      .ghp-tab {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 9px 12px;
        border: 0;
        border-bottom: 2px solid transparent;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 13px;
        cursor: pointer;
        white-space: nowrap;
        margin-bottom: -1px;
      }
      .ghp-tab:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); border-radius: 6px 6px 0 0; }
      .ghp-tab.is-active { color: var(--dsw-alias-label-primary); font-weight: 600; border-bottom-color: var(--dsw-alias-brand-primary); }
      .ghp-tab__count {
        font-size: 11px;
        padding: 0 6px;
        height: 17px;
        display: inline-grid;
        place-items: center;
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-secondary);
        font-weight: 500;
      }
      .ghp-repo-layout {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 296px;
        gap: 24px;
        align-items: start;
      }
      .ghp-stack { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
      .ghp-panel {
        background: var(--dsw-alias-bg-layer-1);
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 10px;
        overflow: hidden;
        min-width: 0;
      }
      .ghp-panel__head {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 14px;
        background: var(--dsw-alias-bg-layer-2);
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        font-size: 12px;
        color: var(--dsw-alias-label-secondary);
        min-height: 40px;
        box-sizing: border-box;
      }
      .ghp-panel__head strong { color: var(--dsw-alias-label-primary); font-weight: 600; }
      .ghp-panel__head__right { margin-left: auto; display: flex; align-items: center; gap: 8px; }
      .ghp-commit-bar {
        display: flex;
        align-items: center;
        gap: 9px;
        width: 100%;
        box-sizing: border-box;
        padding: 10px 14px;
        border: 0;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        font: inherit;
        font-size: 12px;
        text-align: left;
        color: var(--dsw-alias-label-secondary);
        background: var(--dsw-alias-bg-layer-1);
        cursor: pointer;
      }
      .ghp-commit-bar:hover { background: var(--dsw-alias-bg-layer-2); }
      .ghp-commit-bar:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
      .ghp-commit-bar__message {
        color: var(--dsw-alias-label-primary);
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-width: 100%;
      }
      .ghp-file-row {
        display: grid;
        grid-template-columns: 18px minmax(0, 1fr) auto;
        align-items: center;
        gap: 10px;
        width: 100%;
        padding: 8px 14px;
        border: 0;
        border-top: 1px solid var(--dsw-alias-border-l1);
        background: transparent;
        color: var(--dsw-alias-label-primary);
        font: inherit;
        font-size: 13px;
        text-align: left;
        cursor: pointer;
      }
      .ghp-file-row:first-child { border-top: 0; }
      .ghp-file-row:hover { background: var(--dsw-alias-bg-layer-2); }
      .ghp-file-row:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
      .ghp-file-row__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .ghp-file-row.is-dir .ghp-file-row__name { font-weight: 500; }
      .ghp-file-row__size { font-size: 11px; color: var(--dsw-alias-label-secondary); }
      .ghp-file-row__icon { display: flex; color: var(--dsw-alias-label-secondary); }
      .ghp-file-row.is-dir .ghp-file-row__icon { color: var(--dsw-alias-brand-primary); }
      .ghp-panel__empty {
        padding: 22px 16px;
        font-size: 13px;
        color: var(--dsw-alias-label-secondary);
      }
      .ghp-md {
        padding: 22px 26px 28px;
        font-size: 15px;
        line-height: 1.65;
        overflow-wrap: anywhere;
      }
      .ghp-md > :first-child { margin-top: 0; }
      .ghp-md > :last-child { margin-bottom: 0; }
      .ghp-md h1, .ghp-md h2, .ghp-md h3, .ghp-md h4, .ghp-md h5, .ghp-md h6 {
        margin: 26px 0 12px;
        font-weight: 600;
        line-height: 1.25;
      }
      .ghp-md h1 { font-size: 25px; padding-bottom: 8px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
      .ghp-md h2 { font-size: 21px; padding-bottom: 7px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
      .ghp-md h3 { font-size: 18px; }
      .ghp-md h4 { font-size: 16px; }
      .ghp-md p { margin: 0 0 14px; }
      .ghp-md ul, .ghp-md ol { margin: 0 0 14px; padding-left: 26px; }
      .ghp-md li { margin: 4px 0; }
      .ghp-md li > ul, .ghp-md li > ol { margin: 4px 0 0; }
      .ghp-md a { color: var(--dsw-alias-brand-primary); text-decoration: none; }
      .ghp-md a:hover { text-decoration: underline; }
      .ghp-md code {
        font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
        font-size: 0.88em;
        background: var(--dsw-alias-bg-layer-2);
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 5px;
        padding: 0.12em 0.35em;
      }
      .ghp-md pre {
        margin: 0 0 16px;
        padding: 14px 16px;
        border-radius: 8px;
        border: 1px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-layer-2);
        overflow-x: auto;
        line-height: 1.5;
      }
      .ghp-md pre code {
        background: transparent;
        border: 0;
        padding: 0;
        font-size: 12.5px;
        white-space: pre;
      }
      .ghp-md blockquote {
        margin: 0 0 16px;
        padding: 2px 16px;
        color: var(--dsw-alias-label-secondary);
        border-left: 3px solid var(--dsw-alias-border-l2);
      }
      .ghp-md hr { border: 0; border-top: 1px solid var(--dsw-alias-border-l1); margin: 22px 0; }
      .ghp-md img { max-width: 100%; height: auto; border-radius: 6px; }
      .ghp-md table { border-collapse: collapse; margin: 0 0 16px; display: block; overflow-x: auto; max-width: 100%; }
      .ghp-md th, .ghp-md td { border: 1px solid var(--dsw-alias-border-l1); padding: 6px 11px; font-size: 13px; }
      .ghp-md th { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
      .ghp-about { padding: 16px; display: flex; flex-direction: column; gap: 15px; }
      .ghp-about__desc { margin: 0; font-size: 13px; color: var(--dsw-alias-label-secondary); }
      .ghp-about__section { display: flex; flex-direction: column; gap: 7px; }
      .ghp-about__label {
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.07em;
        font-weight: 600;
        color: var(--dsw-alias-label-secondary);
      }
      .ghp-about__link { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--dsw-alias-brand-primary); text-decoration: none; overflow-wrap: anywhere; }
      .ghp-about__link:hover { text-decoration: underline; }
      .ghp-topic {
        display: inline-flex;
        align-items: center;
        height: 22px;
        padding: 0 8px;
        border-radius: 999px;
        background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent);
        color: var(--dsw-alias-brand-primary);
        font-size: 11px;
        font-weight: 500;
      }
      .ghp-topics { display: flex; flex-wrap: wrap; gap: 6px; }
      .ghp-langbar { display: flex; height: 8px; border-radius: 4px; overflow: hidden; background: var(--dsw-alias-bg-layer-2); }
      .ghp-langbar__seg { height: 100%; }
      .ghp-lang-list { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .ghp-lang-list__item { display: inline-flex; align-items: center; gap: 6px; }
      .ghp-stats { display: flex; flex-wrap: wrap; gap: 12px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .ghp-stats__item { display: inline-flex; align-items: center; gap: 5px; }
      .ghp-list { display: flex; flex-direction: column; }
      .ghp-list-row {
        display: flex;
        gap: 12px;
        padding: 12px 16px;
        border-top: 1px solid var(--dsw-alias-border-l1);
        align-items: flex-start;
      }
      .ghp-list-row:first-child { border-top: 0; }
      .ghp-list-row:hover { background: var(--dsw-alias-bg-layer-2); }
      .ghp-list-row__icon { color: var(--dsw-alias-state-success-primary); padding-top: 2px; flex: none; }
      .ghp-list-row__icon.is-issue { color: var(--dsw-alias-state-success-primary); }
      .ghp-list-row__icon.is-pull { color: var(--dsw-alias-brand-primary); }
      .ghp-list-row__body { min-width: 0; flex: 1 1 auto; display: flex; flex-direction: column; gap: 5px; }
      .ghp-list-row__title {
        font-size: 14px;
        font-weight: 500;
        color: var(--dsw-alias-label-primary);
        text-decoration: none;
        overflow-wrap: anywhere;
      }
      .ghp-list-row__title:hover { color: var(--dsw-alias-brand-primary); text-decoration: underline; }
      .ghp-list-row__meta { display: flex; flex-wrap: wrap; gap: 8px; font-size: 12px; color: var(--dsw-alias-label-secondary); align-items: center; }
      .ghp-labels { display: inline-flex; flex-wrap: wrap; gap: 5px; }
      .ghp-label {
        display: inline-flex;
        align-items: center;
        height: 20px;
        padding: 0 7px;
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-primary);
        font-size: 11px;
        font-weight: 500;
        border: 1px solid var(--dsw-alias-border-l1);
      }
      .ghp-label__dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; margin-right: 5px; }
      .ghp-state-toggle { display: inline-flex; gap: 4px; padding: 2px; border-radius: 7px; background: var(--dsw-alias-bg-layer-2); }
      .ghp-state-toggle__btn {
        border: 0;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 12px;
        padding: 4px 9px;
        border-radius: 5px;
        cursor: pointer;
      }
      .ghp-state-toggle__btn.is-active { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-weight: 600; box-shadow: 0 1px 2px color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); }
      .ghp-code {
        margin: 0;
        font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
        font-size: 12.5px;
        line-height: 1.55;
        overflow: auto;
        max-height: 68vh;
        background: var(--dsw-alias-bg-layer-1);
      }
      .ghp-code__line { display: flex; min-width: max-content; }
      .ghp-code__line:hover { background: var(--dsw-alias-bg-layer-2); }
      .ghp-code__num {
        width: 52px;
        flex: none;
        padding: 0 10px 0 0;
        text-align: right;
        color: var(--dsw-alias-label-secondary);
        opacity: 0.75;
        user-select: none;
        border-right: 1px solid var(--dsw-alias-border-l1);
        margin-right: 12px;
      }
      .ghp-code__text { white-space: pre; color: var(--dsw-alias-label-primary); padding-right: 18px; }
      .ghp-code__note { padding: 8px 14px; font-size: 12px; color: var(--dsw-alias-label-secondary); border-top: 1px solid var(--dsw-alias-border-l1); }
      .ghp-state-box {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 10px;
        padding: 48px 24px;
        text-align: center;
      }
      .ghp-state-box__title { font-size: 15px; font-weight: 600; }
      .ghp-state-box__hint { font-size: 13px; color: var(--dsw-alias-label-secondary); max-width: 460px; }
      .ghp-state-box.is-error .ghp-state-box__title { color: var(--dsw-alias-state-error-primary); }
      .ghp-spinner {
        display: inline-block;
        border-radius: 50%;
        border: 2px solid color-mix(in srgb, var(--dsw-alias-label-secondary) 30%, transparent);
        border-top-color: var(--dsw-alias-brand-primary);
        animation: ghp-spin 0.8s linear infinite;
      }
      @keyframes ghp-spin { to { transform: rotate(360deg); } }
      .ghp-icon-spin {
        animation: ghp-spin 0.9s linear infinite;
        transform-box: view-box;
        transform-origin: 8px 8px;
      }
      .ghp-toast {
        position: fixed;
        left: 50%;
        bottom: 28px;
        transform: translateX(-50%);
        z-index: 1000;
        padding: 9px 16px;
        border-radius: 999px;
        border: 1px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-overlay);
        color: var(--dsw-alias-label-primary);
        font-size: 13px;
        box-shadow: 0 10px 28px color-mix(in srgb, var(--dsw-alias-label-primary) 16%, transparent);
        max-width: 80vw;
      }
      .ghp-login {
        flex: 1 1 auto;
        min-height: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 18px;
        padding: 44px 24px;
        box-sizing: border-box;
      }
      .ghp-login__mark {
        width: 52px;
        height: 52px;
        border-radius: 14px;
        display: grid;
        place-items: center;
        background: linear-gradient(135deg, #3b82f6, #8b5cf6);
        color: #ffffff;
        box-shadow: 0 10px 26px color-mix(in srgb, var(--dsw-alias-brand-primary) 26%, transparent);
      }
      .ghp-login__card {
        width: 100%;
        max-width: 430px;
        box-sizing: border-box;
        padding: 24px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 12px;
        background: var(--dsw-alias-bg-layer-1);
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .ghp-login__title { margin: 0; font-size: 20px; font-weight: 600; text-align: center; }
      .ghp-login__subtitle { margin: -8px 0 0; font-size: 13px; color: var(--dsw-alias-label-secondary); text-align: center; line-height: 1.5; }
      .ghp-segmented { display: flex; gap: 3px; padding: 3px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); }
      .ghp-segmented__btn {
        flex: 1 1 0;
        height: 30px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
      }
      .ghp-segmented__btn.is-active { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-weight: 600; box-shadow: 0 1px 2px color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); }
      .ghp-field { display: flex; flex-direction: column; gap: 6px; }
      .ghp-field__label { font-size: 12px; font-weight: 600; }
      .ghp-field__hint { font-size: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.5; }
      .ghp-link { color: var(--dsw-alias-brand-primary); text-decoration: none; font-size: 12px; }
      .ghp-link:hover { text-decoration: underline; }
      .ghp-alert {
        padding: 9px 12px;
        border-radius: 7px;
        border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, transparent);
        background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
        color: var(--dsw-alias-state-error-primary);
        font-size: 12px;
        line-height: 1.5;
      }
      .ghp-login__security {
        max-width: 430px;
        font-size: 11.5px;
        line-height: 1.6;
        color: var(--dsw-alias-label-secondary);
        text-align: center;
        display: flex;
        align-items: flex-start;
        gap: 6px;
      }
      .ghp-device-code {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        padding: 14px;
        border: 1px dashed var(--dsw-alias-border-l2);
        border-radius: 9px;
        background: var(--dsw-alias-bg-layer-2);
      }
      .ghp-device-code__value {
        font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
        font-size: 21px;
        font-weight: 700;
        letter-spacing: 0.16em;
        color: var(--dsw-alias-label-primary);
      }
      .ghp-device-code__label { font-size: 11px; color: var(--dsw-alias-label-secondary); }
      .ghp-device-status { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.5; }
      .ghp-device-status.is-ok { color: var(--dsw-alias-state-success-primary); }
      .ghp-device-status.is-error { color: var(--dsw-alias-state-error-primary); }
      .ghp-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .ghp-row--end { justify-content: flex-end; }
      .ghp-grow { flex: 1 1 auto; min-width: 0; }
      .ghp-muted { color: var(--dsw-alias-label-secondary); }
      .ghp-small { font-size: 12px; }
      .ghp-kbd {
        font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
        font-size: 11px;
        padding: 1px 5px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-bottom-width: 2px;
        border-radius: 4px;
        color: var(--dsw-alias-label-secondary);
      }
      .ghp-repo-loadmore { display: flex; justify-content: center; padding-top: 20px; }
      @media (max-width: 1100px) {
        .ghp-repo-layout { grid-template-columns: minmax(0, 1fr) 260px; gap: 18px; }
        .ghp-container { padding: 22px 22px 56px; }
      }
      @media (max-width: 880px) {
        .ghp-repo-layout { grid-template-columns: minmax(0, 1fr); }
        .ghp-repo-grid { grid-template-columns: minmax(0, 1fr); }
        .ghp-brand__name { display: none; }
        .ghp-topbar { gap: 10px; padding: 0 14px; }
        .ghp-container { padding: 18px 14px 48px; }
      }
      @media (max-width: 620px) {
        .ghp-search { display: none; }
        .ghp-user__trigger span { display: none; }
        .ghp-repo-actions { margin-left: 0; width: 100%; }
      }
    `

    const LANGUAGE_COLORS = {
      JavaScript: '#f1e05a',
      TypeScript: '#3178c6',
      Python: '#3572a5',
      Go: '#00add8',
      Rust: '#dea584',
      Java: '#b07219',
      'C++': '#f34b7d',
      C: '#555555',
      'C#': '#178600',
      Ruby: '#701516',
      PHP: '#4f5d95',
      Swift: '#f05138',
      Kotlin: '#a97bff',
      Dart: '#00b4ab',
      Shell: '#89e051',
      HTML: '#e34c26',
      CSS: '#563d7c',
      SCSS: '#c6538c',
      Vue: '#41b883',
      Svelte: '#ff3e00',
      Lua: '#000080',
      Haskell: '#5e5086',
      Elixir: '#6e4a7e',
      Scala: '#c22d40',
      R: '#198ce7',
      Julia: '#a270ba',
      Zig: '#ec915c',
      Nix: '#7e7eff',
      Dockerfile: '#384d54',
      Makefile: '#427819',
      PowerShell: '#012456',
      Objective_C: '#438eff',
      Assembly: '#6e4c13',
      Perl: '#0298c3',
      Clojure: '#db5855',
      'Jupyter Notebook': '#da5b0b',
      MDX: '#fcb32c',
      Astro: '#ff5a03',
      Solid: '#2c4f7c',
    }

    class PanelError extends Error {
      constructor(message, code, status, extra) {
        super(message)
        this.name = 'PanelError'
        this.code = code
        this.status = status
        this.extra = extra || {}
      }
    }

    async function api(path, options = {}) {
      const init = { method: options.method || 'GET', cache: 'no-store', headers: {} }
      if (options.body !== undefined) {
        init.headers['Content-Type'] = 'application/json'
        init.body = JSON.stringify(options.body)
      }
      let response
      try {
        response = await fetch(ENDPOINT + path, init)
      } catch (error) {
        throw new PanelError('Could not reach the GitHub panel host', 'network', 0)
      }
      let data = null
      try {
        data = await response.json()
      } catch {
        data = null
      }
      if (!response.ok) {
        const payload = data && typeof data === 'object' ? data : {}
        throw new PanelError(
          typeof payload.error === 'string' ? payload.error : 'GitHub panel request failed',
          typeof payload.code === 'string' ? payload.code : 'generic',
          response.status,
          payload,
        )
      }
      return data || {}
    }

    function fill(template, values) {
      let text = String(template)
      for (const [key, value] of Object.entries(values || {})) {
        text = text.split('{' + key + '}').join(String(value))
      }
      return text
    }

    function formatCount(value) {
      const number = Number(value) || 0
      if (number >= 1000000) return (number / 1000000).toFixed(number >= 10000000 ? 0 : 1) + 'M'
      if (number >= 1000) return (number / 1000).toFixed(number >= 10000 ? 0 : 1) + 'k'
      return String(number)
    }

    function formatBytes(value) {
      const bytes = Number(value) || 0
      if (bytes < 1024) return bytes + ' B'
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0) + ' KB'
      return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
    }

    /**
     * The time a repository last changed from the user's point of view.
     *
     * GitHub's `updated_at` also moves for repository record edits, so it can
     * sit weeks behind the last commit; `pushed_at` follows the pushes that the
     * repository page reports as its latest commit.
     */
    function lastActivityAt(repo) {
      if (!repo) return null
      return repo.pushedAt || repo.updatedAt || null
    }

    function relativeTime(iso, lang) {
      if (!iso) return ''
      const timestamp = Date.parse(iso)
      if (!Number.isFinite(timestamp)) return ''
      const diff = timestamp - Date.now()
      const absolute = Math.abs(diff)
      const formatter = new Intl.RelativeTimeFormat(lang || 'en', { numeric: 'auto' })
      const minute = 60000
      const hour = 3600000
      const day = 86400000
      if (absolute < minute) return formatter.format(0, 'second')
      if (absolute < hour) return formatter.format(Math.round(diff / minute), 'minute')
      if (absolute < day) return formatter.format(Math.round(diff / hour), 'hour')
      if (absolute < day * 30) return formatter.format(Math.round(diff / day), 'day')
      if (absolute < day * 365) return formatter.format(Math.round(diff / (day * 30)), 'month')
      return formatter.format(Math.round(diff / (day * 365)), 'year')
    }

    function languageColor(name) {
      return LANGUAGE_COLORS[name] || '#8b949e'
    }

    function safeUrl(value) {
      if (typeof value !== 'string') return null
      const trimmed = value.trim()
      if (/^https?:\/\//i.test(trimmed)) return trimmed
      if (/^mailto:/i.test(trimmed)) return trimmed
      return null
    }

    function externalLink(href) {
      return { href, target: '_blank', rel: 'noreferrer noopener' }
    }

    function errorText(t, error, lang) {
      if (!error) return t('error.generic')
      if (error.code === 'local-only') return t('error.localOnly')
      if (error.code === 'unauthorized' || error.code === 'signed-out') return t('error.unauthorized')
      if (error.code === 'rate-limited') {
        const retry = error.extra && error.extra.retryAt
          ? relativeTime(new Date(error.extra.retryAt).toISOString(), lang)
          : ''
        return fill(t('error.rateLimited'), { time: retry || ' ' })
      }
      if (error.code === 'network') return t('error.network')
      if (error.code === 'not-found') return t('repo.error.notFound')
      return error.message || t('error.generic')
    }

    function useTranslation(locale) {
      const [revision, bump] = useState(0)
      useEffect(() => locale.subscribe(() => bump((value) => value + 1)), [locale])
      const t = locale.bind('github-panel')
      let active = 'en'
      try {
        active = locale.getLocale().active || 'en'
      } catch {
        active = 'en'
      }
      const lang = String(active).toLowerCase().startsWith('zh') ? 'zh-CN' : 'en'
      return { t: useCallback((key) => t(key), [t, revision]), lang }
    }

    function Icon({ name, size = 16, className, style }) {
      const common = {
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'none',
        'aria-hidden': true,
        className,
        style: { display: 'block', flex: 'none', ...(style || {}) },
      }
      const stroke = { stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }
      switch (name) {
        case 'branch':
          return h('svg', common,
            h('path', { d: 'M4.5 2.6v6.2c0 2.3 2 3.1 3.5 3.1s3.5-.8 3.5-3.1V5.4', ...stroke }),
            h('circle', { cx: 4.5, cy: 2, r: 1.5, ...stroke }),
            h('circle', { cx: 11.5, cy: 4, r: 1.5, ...stroke }),
            h('circle', { cx: 8, cy: 12.6, r: 1.4, ...stroke }))
        case 'repo':
          return h('svg', common,
            h('rect', { x: 3, y: 2, width: 10, height: 12, rx: 1.6, ...stroke }),
            h('path', { d: 'M6 2v12', ...stroke }),
            h('path', { d: 'M8.4 5.4h2.4M8.4 8h2.4', ...stroke }))
        case 'folder':
          return h('svg', common,
            h('path', { d: 'M2 4.4c0-.8.6-1.4 1.4-1.4h2.3l1.3 1.5h5.6c.8 0 1.4.6 1.4 1.4v5.7c0 .8-.6 1.4-1.4 1.4H3.4c-.8 0-1.4-.6-1.4-1.4V4.4Z', ...stroke }))
        case 'file':
          return h('svg', common,
            h('path', { d: 'M4 2h5l3 3v9H4V2Z', ...stroke }),
            h('path', { d: 'M9 2v3h3', ...stroke }))
        case 'issue':
          return h('svg', common,
            h('circle', { cx: 8, cy: 8, r: 5.6, ...stroke }),
            h('circle', { cx: 8, cy: 8, r: 1.4, fill: 'currentColor', stroke: 'none' }))
        case 'pull':
          return h('svg', common,
            h('circle', { cx: 4.4, cy: 3.4, r: 1.5, ...stroke }),
            h('circle', { cx: 4.4, cy: 12.6, r: 1.5, ...stroke }),
            h('circle', { cx: 11.6, cy: 12.6, r: 1.5, ...stroke }),
            h('path', { d: 'M4.4 4.9v6.2M11.6 11.1V6.2c0-1.6-1.2-2.8-2.8-2.8H7.4', ...stroke }),
            h('path', { d: 'M8.6 1.9 7.2 3.4l1.4 1.5', ...stroke }))
        case 'commit':
          return h('svg', common,
            h('circle', { cx: 8, cy: 8, r: 2.6, ...stroke }),
            h('path', { d: 'M1.5 8h3.9M10.6 8h3.9', ...stroke }))
        case 'star':
          return h('svg', common,
            h('path', { d: 'm8 1.9 1.85 3.75 4.14.6-3 2.92.71 4.13L8 11.35l-3.7 1.95.7-4.13-3-2.92 4.15-.6L8 1.9Z', ...stroke }))
        case 'star-fill':
          return h('svg', common,
            h('path', { d: 'm8 1.9 1.85 3.75 4.14.6-3 2.92.71 4.13L8 11.35l-3.7 1.95.7-4.13-3-2.92 4.15-.6L8 1.9Z', fill: 'currentColor', stroke: 'currentColor', strokeWidth: 1.2, strokeLinejoin: 'round' }))
        case 'search':
          return h('svg', common,
            h('circle', { cx: 7, cy: 7, r: 4.6, ...stroke }),
            h('path', { d: 'm10.4 10.4 3.1 3.1', ...stroke }))
        case 'refresh':
          return h('svg', common,
            h('path', { d: 'M13.2 6.3A5.4 5.4 0 1 0 13 10', ...stroke }),
            h('path', { d: 'M13.4 2.5v3.8H9.6', ...stroke }))
        case 'chevron-down':
          return h('svg', common, h('path', { d: 'm4 6 4 4 4-4', ...stroke }))
        case 'chevron-right':
          return h('svg', common, h('path', { d: 'm6 4 4 4-4 4', ...stroke }))
        case 'arrow-left':
          return h('svg', common, h('path', { d: 'M10 3 5 8l5 5M5 8h8', ...stroke }))
        case 'external':
          return h('svg', common,
            h('path', { d: 'M9.5 2.5h4v4', ...stroke }),
            h('path', { d: 'M13.5 2.5 7.5 8.5', ...stroke }),
            h('path', { d: 'M12 9.5v3.2c0 .5-.4.8-.8.8H3.3c-.4 0-.8-.3-.8-.8V4.8c0-.4.4-.8.8-.8h3.2', ...stroke }))
        case 'link':
          return h('svg', common,
            h('path', { d: 'M6.4 9.6a2.6 2.6 0 0 0 3.7 0l1.7-1.7A2.6 2.6 0 0 0 8.1 4.2L7.2 5', ...stroke }),
            h('path', { d: 'M9.6 6.4a2.6 2.6 0 0 0-3.7 0L4.2 8.1a2.6 2.6 0 0 0 3.7 3.7L8.8 11', ...stroke }))
        case 'eye':
          return h('svg', common,
            h('path', { d: 'M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8Z', ...stroke }),
            h('circle', { cx: 8, cy: 8, r: 2, ...stroke }))
        case 'fork':
          return h('svg', common,
            h('circle', { cx: 4.4, cy: 3.2, r: 1.5, ...stroke }),
            h('circle', { cx: 11.6, cy: 3.2, r: 1.5, ...stroke }),
            h('circle', { cx: 8, cy: 12.8, r: 1.5, ...stroke }),
            h('path', { d: 'M4.4 4.7v1.2c0 1.7 1.3 3 3 3h1.2c1.7 0 3-1.3 3-3V4.7M8 9v2.3', ...stroke }))
        case 'lock':
          return h('svg', common,
            h('rect', { x: 3.4, y: 7, width: 9.2, height: 7, rx: 1.4, ...stroke }),
            h('path', { d: 'M5.6 7V5.2a2.4 2.4 0 0 1 4.8 0V7', ...stroke }))
        case 'globe':
          return h('svg', common,
            h('circle', { cx: 8, cy: 8, r: 5.8, ...stroke }),
            h('path', { d: 'M2.2 8h11.6M8 2.2c1.6 1.6 2.4 3.6 2.4 5.8S9.6 12.2 8 13.8C6.4 12.2 5.6 10.2 5.6 8S6.4 3.8 8 2.2Z', ...stroke }))
        case 'book':
          return h('svg', common,
            h('path', { d: 'M2.4 3.4c1.9-.8 3.7-.8 5.6 0v10c-1.9-.8-3.7-.8-5.6 0v-10Z', ...stroke }),
            h('path', { d: 'M13.6 3.4c-1.9-.8-3.7-.8-5.6 0v10c1.9-.8 3.7-.8 5.6 0v-10Z', ...stroke }))
        case 'check':
          return h('svg', common, h('path', { d: 'm3 8.4 3.1 3.1L13 4.6', ...stroke }))
        case 'x':
          return h('svg', common, h('path', { d: 'M3.5 3.5l9 9m0-9-9 9', ...stroke }))
        case 'copy':
          return h('svg', common,
            h('rect', { x: 5.4, y: 5.4, width: 7.4, height: 7.4, rx: 1.4, ...stroke }),
            h('path', { d: 'M3.2 10.6V3.8c0-.6.5-1.1 1.1-1.1h6.8', ...stroke }))
        case 'plus':
          return h('svg', common, h('path', { d: 'M8 3v10M3 8h10', ...stroke }))
        case 'alert':
          return h('svg', common,
            h('circle', { cx: 8, cy: 8, r: 5.8, ...stroke }),
            h('path', { d: 'M8 4.6v4.2', ...stroke }),
            h('circle', { cx: 8, cy: 11.3, r: 0.8, fill: 'currentColor', stroke: 'none' }))
        case 'clock':
          return h('svg', common,
            h('circle', { cx: 8, cy: 8, r: 5.8, ...stroke }),
            h('path', { d: 'M8 4.6V8l2.3 1.5', ...stroke }))
        case 'code':
          return h('svg', common,
            h('path', { d: 'm5.6 4.4-3.2 3.6 3.2 3.6M10.4 4.4l3.2 3.6-3.2 3.6', ...stroke }))
        default:
          return h('svg', common, h('circle', { cx: 8, cy: 8, r: 5.4, ...stroke }))
      }
    }

    function StyleTag() {
      return h('style', null, CSS)
    }

    function Avatar({ url, alt, size = 24 }) {
      const [failed, setFailed] = useState(false)
      const letter = (alt || '?').slice(0, 1).toUpperCase()
      return h('span', {
        className: 'ghp-avatar',
        style: { width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.42)) },
        title: alt,
      }, !failed && url
        ? h('img', { src: url, alt: alt || '', loading: 'lazy', onError: () => setFailed(true) })
        : h('span', null, letter))
    }

    function Spinner({ size = 16 }) {
      return h('span', {
        className: 'ghp-spinner',
        style: { width: size, height: size },
        role: 'status',
        'aria-label': 'Loading',
      })
    }

    function StateBox({ title, hint, error, onRetry, retryLabel, icon }) {
      return h('div', { className: 'ghp-state-box' + (error ? ' is-error' : '') },
        icon || h('span', { className: 'ghp-muted' }, h(Icon, { name: error ? 'alert' : 'repo', size: 26 })),
        h('div', { className: 'ghp-state-box__title' }, title),
        hint ? h('div', { className: 'ghp-state-box__hint' }, hint) : null,
        onRetry ? h('button', { type: 'button', className: 'ghp-btn', onClick: onRetry }, retryLabel) : null)
    }

    function Badge({ children, tone }) {
      return h('span', { className: 'ghp-pill' + (tone ? ' ghp-pill--' + tone : '') }, children)
    }

    function MarkdownPreview({ text }) {
      let content
      try {
        content = renderMarkdown(text)
      } catch {
        content = h('pre', null, String(text || ''))
      }
      return h('div', { className: 'ghp-md' }, content)
    }

    class PanelErrorBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
        this.reset = this.reset.bind(this)
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      componentDidCatch(error, info) {
        reportDebug('panel-crash', {
          message: String((error && error.message) || error || ''),
          stack: String((error && error.stack) || ''),
          componentStack: String((info && info.componentStack) || ''),
        })
      }

      reset() {
        this.setState({ error: null })
        if (this.props.onReset) this.props.onReset()
      }

      render() {
        if (!this.state.error) return this.props.children
        const t = this.props.t
        const message = String((this.state.error && this.state.error.message) || this.state.error || 'Unknown error')
        const copy = () => {
          try {
            const text = message + '\n' + String((this.state.error && this.state.error.stack) || '')
            if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {})
          } catch {
            // Clipboard access is optional.
          }
        }
        return h('div', { className: 'ghp-login' },
          h('div', { className: 'ghp-panel', style: { width: '100%', maxWidth: 640 } },
            h(StateBox, {
              error: true,
              title: t('error.crashTitle'),
              hint: message,
              retryLabel: t('common.back'),
              onRetry: this.reset,
            }),
            h('div', { className: 'ghp-row', style: { padding: '0 16px 16px' } },
              h('span', { className: 'ghp-small ghp-muted ghp-grow' }, t('error.crashHint')),
              h('button', { type: 'button', className: 'ghp-btn ghp-btn--sm', onClick: copy },
                h(Icon, { name: 'copy', size: 13 }),
                t('common.copy')))))
      }
    }

    function BrandMark({ size = 28 }) {
      return h('span', { className: 'ghp-brand__mark', style: { width: size, height: size, borderRadius: Math.round(size * 0.28) } },
        h(Icon, { name: 'branch', size: Math.round(size * 0.62) }))
    }

    function LoginView({ initialClientId, onSignedIn, t, lang, notice }) {
      const [mode, setMode] = useState('token')
      const [token, setToken] = useState('')
      const [clientId, setClientId] = useState(initialClientId || '')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const [device, setDevice] = useState(null)
      const [deviceStatus, setDeviceStatus] = useState('idle')
      const [copied, setCopied] = useState(false)
      const timerRef = useRef(null)
      const cancelledRef = useRef(false)

      useEffect(() => {
        cancelledRef.current = false
        return () => {
          cancelledRef.current = true
          if (timerRef.current) clearTimeout(timerRef.current)
        }
      }, [])

      const clearTimer = useCallback(() => {
        if (timerRef.current) {
          clearTimeout(timerRef.current)
          timerRef.current = null
        }
      }, [])

      const pollDevice = useCallback(async () => {
        try {
          const result = await api('/device/poll', { method: 'POST', body: {} })
          if (cancelledRef.current) return
          if (result.status === 'authorized') {
            setDeviceStatus('authorized')
            onSignedIn(result.user)
            return
          }
          if (result.status === 'expired' || result.status === 'none') {
            setDeviceStatus('expired')
            return
          }
          if (result.status === 'denied') {
            setDeviceStatus('denied')
            return
          }
          timerRef.current = setTimeout(pollDevice, Math.max(5, Number(result.interval) || 5) * 1000)
        } catch (failure) {
          if (cancelledRef.current) return
          setError(failure)
          setDevice(null)
          setDeviceStatus('idle')
        }
      }, [onSignedIn])

      const submitToken = useCallback(async () => {
        if (token.trim() === '') {
          setError(new PanelError(t('login.token.required'), 'invalid-input', 400))
          return
        }
        setBusy(true)
        setError(null)
        try {
          const result = await api('/login', { method: 'POST', body: { token: token.trim() } })
          setToken('')
          onSignedIn(result.user)
        } catch (failure) {
          setError(failure)
        } finally {
          setBusy(false)
        }
      }, [onSignedIn, t, token])

      const startDevice = useCallback(async () => {
        const trimmed = clientId.trim()
        if (trimmed === '') {
          setError(new PanelError(t('login.device.required'), 'invalid-input', 400))
          return
        }
        clearTimer()
        setBusy(true)
        setError(null)
        setDevice(null)
        setDeviceStatus('idle')
        try {
          const result = await api('/device/start', { method: 'POST', body: { clientId: trimmed } })
          setDevice(result)
          setDeviceStatus('waiting')
          cancelledRef.current = false
          timerRef.current = setTimeout(pollDevice, Math.max(5, Number(result.interval) || 5) * 1000)
        } catch (failure) {
          setError(failure)
        } finally {
          setBusy(false)
        }
      }, [clearTimer, clientId, pollDevice, t])

      const cancelDevice = useCallback(() => {
        clearTimer()
        setDevice(null)
        setDeviceStatus('idle')
      }, [clearTimer])

      const copyCode = useCallback(async () => {
        if (!device) return
        try {
          await navigator.clipboard.writeText(device.userCode)
          setCopied(true)
          setTimeout(() => setCopied(false), 1800)
        } catch {
          setCopied(false)
        }
      }, [device])

      const deviceMessage = () => {
        if (deviceStatus === 'authorized') return h('span', { className: 'ghp-device-status is-ok' }, h(Icon, { name: 'check', size: 14 }), t('login.device.authorized'))
        if (deviceStatus === 'expired') return h('span', { className: 'ghp-device-status is-error' }, h(Icon, { name: 'alert', size: 14 }), t('login.device.expired'))
        if (deviceStatus === 'denied') return h('span', { className: 'ghp-device-status is-error' }, h(Icon, { name: 'x', size: 14 }), t('login.device.denied'))
        if (deviceStatus === 'waiting') return h('span', { className: 'ghp-device-status' }, h(Spinner, { size: 13 }), t('login.device.waiting'))
        return null
      }

      return h('div', { className: 'ghp-login' },
        h('div', { className: 'ghp-login__mark', style: { width: 52, height: 52 } }, h(Icon, { name: 'branch', size: 30 })),
        h('div', { className: 'ghp-login__card' },
          h('h1', { className: 'ghp-login__title' }, t('login.title')),
          h('p', { className: 'ghp-login__subtitle' }, t('login.subtitle')),
          notice ? h('div', { className: 'ghp-alert' }, notice) : null,
          h('div', { className: 'ghp-segmented' },
            h('button', {
              type: 'button',
              className: 'ghp-segmented__btn' + (mode === 'token' ? ' is-active' : ''),
              onClick: () => { setMode('token'); setError(null) },
            }, t('login.tab.token')),
            h('button', {
              type: 'button',
              className: 'ghp-segmented__btn' + (mode === 'device' ? ' is-active' : ''),
              onClick: () => { setMode('device'); setError(null) },
            }, t('login.tab.device'))),
          error ? h('div', { className: 'ghp-alert' }, errorText(t, error, lang)) : null,
          mode === 'token'
            ? h('div', { className: 'ghp-field' },
              h('label', { className: 'ghp-field__label', htmlFor: 'ghp-token-input' }, t('login.token.label')),
              h('input', {
                id: 'ghp-token-input',
                className: 'ghp-input',
                type: 'password',
                autoComplete: 'off',
                spellCheck: false,
                placeholder: t('login.token.placeholder'),
                value: token,
                onChange: (event) => setToken(event.target.value),
                onKeyDown: (event) => { if (event.key === 'Enter') submitToken() },
              }),
              h('div', { className: 'ghp-field__hint' }, t('login.token.hint')),
              h('a', { className: 'ghp-link', ...externalLink('https://github.com/settings/tokens/new?description=DSH%20GitHub%20Panel&scopes=repo,read:user') }, t('login.token.create') + ' ↗'),
              h('button', {
                type: 'button',
                className: 'ghp-btn ghp-btn--primary',
                style: { width: '100%', height: 36, marginTop: 4 },
                disabled: busy,
                onClick: submitToken,
              }, busy ? h(Spinner, { size: 14 }) : h(Icon, { name: 'branch', size: 15 }), t('login.token.submit')))
            : h('div', { className: 'ghp-field' },
              h('label', { className: 'ghp-field__label', htmlFor: 'ghp-client-input' }, t('login.device.clientId')),
              h('input', {
                id: 'ghp-client-input',
                className: 'ghp-input',
                type: 'text',
                autoComplete: 'off',
                spellCheck: false,
                placeholder: '0123456789abcdef0123',
                value: clientId,
                disabled: deviceStatus === 'waiting',
                onChange: (event) => setClientId(event.target.value),
              }),
              h('div', { className: 'ghp-field__hint' }, t('login.device.clientIdHint')),
              h('a', { className: 'ghp-link', ...externalLink('https://github.com/settings/applications/new') }, t('login.device.createApp') + ' ↗'),
              device
                ? h('div', { className: 'ghp-device-code' },
                  h('span', { className: 'ghp-device-code__label' }, t('login.device.codeLabel')),
                  h('span', { className: 'ghp-device-code__value' }, device.userCode),
                  h('div', { className: 'ghp-row' },
                    h('a', { className: 'ghp-btn ghp-btn--sm', ...externalLink(device.verificationUri || 'https://github.com/login/device') }, h(Icon, { name: 'external', size: 13 }), t('login.device.open')),
                    h('button', { type: 'button', className: 'ghp-btn ghp-btn--sm', onClick: copyCode }, h(Icon, { name: 'copy', size: 13 }), copied ? t('common.copied') : t('common.copy'))),
                  deviceMessage(),
                  deviceStatus === 'expired' || deviceStatus === 'denied'
                    ? h('button', { type: 'button', className: 'ghp-btn ghp-btn--sm', disabled: busy, onClick: startDevice }, t('login.device.start'))
                    : null,
                  h('button', { type: 'button', className: 'ghp-btn ghp-btn--sm ghp-btn--ghost', onClick: cancelDevice }, t('login.device.cancel')))
                : h('button', {
                  type: 'button',
                  className: 'ghp-btn ghp-btn--primary',
                  style: { width: '100%', height: 36, marginTop: 4 },
                  disabled: busy,
                  onClick: startDevice,
                }, busy ? h(Spinner, { size: 14 }) : h(Icon, { name: 'code', size: 15 }), t('login.device.start')))),
        h('div', { className: 'ghp-login__security' },
          h('span', { style: { paddingTop: 1 } }, h(Icon, { name: 'lock', size: 13 })),
          h('span', null, t('login.security'))))
    }

    function TopBar({ user, query, onQuery, onSignOut, t }) {
      const [open, setOpen] = useState(false)
      const menuRef = useRef(null)

      useEffect(() => {
        if (!open) return undefined
        const handler = (event) => {
          if (menuRef.current && !menuRef.current.contains(event.target)) setOpen(false)
        }
        document.addEventListener('click', handler)
        return () => document.removeEventListener('click', handler)
      }, [open])

      return h('header', { className: 'ghp-topbar' },
        h('div', { className: 'ghp-brand' },
          h(BrandMark, { size: 28 }),
          h('span', { className: 'ghp-brand__name' }, t('brand.name'))),
        h('div', { className: 'ghp-search' },
          h('span', { className: 'ghp-search__icon' }, h(Icon, { name: 'search', size: 14 })),
          h('input', {
            className: 'ghp-input',
            type: 'search',
            placeholder: t('header.search'),
            value: query,
            onChange: (event) => onQuery(event.target.value),
            'aria-label': t('header.search'),
          })),
        h('div', { className: 'ghp-topbar__spacer' }),
        h('div', { className: 'ghp-user', ref: menuRef },
          h('button', {
            type: 'button',
            className: 'ghp-user__trigger',
            onClick: () => setOpen((value) => !value),
            'aria-expanded': open,
            'aria-haspopup': 'menu',
          },
          h(Avatar, { url: user?.avatarUrl, alt: user?.login, size: 26 }),
          h('span', { className: 'ghp-muted ghp-small' }, user?.login || ''),
          h(Icon, { name: 'chevron-down', size: 12 })),
          open
            ? h('div', { className: 'ghp-menu', role: 'menu' },
              h('div', { className: 'ghp-menu__meta' }, fill(t('header.signedInAs'), { login: user?.login || '' })),
              h('a', { className: 'ghp-menu__item', role: 'menuitem', ...externalLink(user?.htmlUrl || 'https://github.com') },
                h(Icon, { name: 'external', size: 14 }),
                t('header.profile')),
              h('button', { type: 'button', className: 'ghp-menu__item is-danger', role: 'menuitem', onClick: () => { setOpen(false); onSignOut() } },
                h(Icon, { name: 'x', size: 14 }),
                t('header.signOut')))
            : null))
    }

    function RepoCard({ repo, me, onOpen, t, lang }) {
      const updated = relativeTime(lastActivityAt(repo), lang)
      return h('a', {
        className: 'ghp-repo-card',
        href: repoHash(repo.owner.login, repo.name),
        'aria-label': repo.fullName,
        onClick: () => onOpen(repo.owner.login, repo.name),
      },
      h('div', { className: 'ghp-repo-card__top' },
        h(Icon, { name: repo.private ? 'lock' : 'repo', size: 16, style: { color: 'var(--dsw-alias-label-secondary)' } }),
        h('span', { className: 'ghp-repo-card__name' }, repo.name),
        h('span', { style: { marginLeft: 'auto', display: 'flex', gap: 6, flex: 'none' } },
          repo.archived ? h(Badge, { tone: 'warn' }, t('repo.archived')) : null,
          h(Badge, { tone: repo.private ? 'warn' : undefined }, repo.private ? t('repo.private') : t('repo.public')))),
      repo.owner.login.toLowerCase() !== String(me || '').toLowerCase()
        ? h('div', { className: 'ghp-repo-card__owner' }, repo.owner.login)
        : null,
      h('p', { className: 'ghp-repo-card__desc' }, repo.description || t('repo.about.noDescription')),
      h('div', { className: 'ghp-repo-card__foot' },
        repo.language
          ? h('span', { className: 'ghp-repo-card__meta' },
            h('span', { className: 'ghp-dot', style: { background: languageColor(repo.language) } }),
            repo.language)
          : null,
        h('span', { className: 'ghp-repo-card__meta' }, h(Icon, { name: 'star', size: 13 }), formatCount(repo.stars)),
        h('span', { className: 'ghp-repo-card__meta' }, h(Icon, { name: 'fork', size: 13 }), formatCount(repo.forks)),
        h('span', { className: 'ghp-repo-card__meta', style: { marginLeft: 'auto' } },
          updated ? fill(t('repos.updated'), { time: updated }) : ''),
        h('span', { className: 'ghp-repo-card__arrow' }, h(Icon, { name: 'chevron-right', size: 14 }))))
    }

    function RepoCardSkeleton() {
      return h('div', { className: 'ghp-repo-card', style: { cursor: 'default' } },
        h('div', { className: 'ghp-skeleton', style: { width: '52%', height: 16 } }),
        h('div', { className: 'ghp-skeleton', style: { width: '100%', height: 12, marginTop: 4 } }),
        h('div', { className: 'ghp-skeleton', style: { width: '82%', height: 12 } }),
        h('div', { className: 'ghp-skeleton', style: { width: '64%', height: 12, marginTop: 'auto' } }))
    }

    const REPO_FILTERS = [
      { id: 'all' },
      { id: 'public' },
      { id: 'private' },
      { id: 'sources' },
      { id: 'forks' },
      { id: 'archived' },
    ]

    function RepoList({ user, query, onQuery, t, lang, onOpen, refreshKey, onSessionExpired }) {
      const [items, setItems] = useState([])
      const [page, setPage] = useState(1)
      const [hasMore, setHasMore] = useState(false)
      const [loading, setLoading] = useState(true)
      const [loadingMore, setLoadingMore] = useState(false)
      const [error, setError] = useState(null)
      const [filter, setFilter] = useState('all')
      const [sort, setSort] = useState('updated')
      const [language, setLanguage] = useState('')
      /** Page-one reload token: a new object refetches, `fresh` also skips the Host cache. */
      const [reload, setReload] = useState({ fresh: false })
      /** Counts page-one reloads so a "load more" response started before one is dropped. */
      const loadGeneration = useRef(0)

      useEffect(() => {
        let active = true
        loadGeneration.current += 1
        setLoading(true)
        setError(null)
        api('/repos?page=1' + (reload.fresh ? '&fresh=1' : '')).then((data) => {
          if (!active) return
          setItems(Array.isArray(data.items) ? data.items : [])
          setPage(1)
          setHasMore(Boolean(data.hasMore))
        }).catch((failure) => {
          if (!active) return
          if (failure.code === 'unauthorized' || failure.code === 'signed-out') {
            onSessionExpired()
            return
          }
          setError(failure)
        }).finally(() => {
          if (active) setLoading(false)
        })
        return () => { active = false }
      }, [refreshKey, reload, onSessionExpired])

      /** Refetch page one from GitHub instead of the Host's short-lived cache. */
      const handleRefresh = useCallback(() => {
        if (loading) return
        setReload({ fresh: true })
      }, [loading])

      const loadMore = useCallback(async () => {
        if (loadingMore) return
        const generation = loadGeneration.current
        setLoadingMore(true)
        try {
          const next = page + 1
          const data = await api('/repos?page=' + next)
          // A reload that started meanwhile already owns the list; drop this page.
          if (generation !== loadGeneration.current) return
          setItems((current) => {
            const seen = new Set(current.map((repo) => repo.id))
            const appended = (Array.isArray(data.items) ? data.items : []).filter((repo) => !seen.has(repo.id))
            return current.concat(appended)
          })
          setPage(next)
          setHasMore(Boolean(data.hasMore))
          setError(null)
        } catch (failure) {
          if (generation !== loadGeneration.current) return
          if (failure.code === 'unauthorized' || failure.code === 'signed-out') {
            onSessionExpired()
            return
          }
          setError(failure)
        } finally {
          setLoadingMore(false)
        }
      }, [loadingMore, onSessionExpired, page])

      const languages = useMemo(() => {
        const counts = new Map()
        for (const repo of items) {
          if (repo.language) counts.set(repo.language, (counts.get(repo.language) || 0) + 1)
        }
        return [...counts.entries()]
          .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
          .map(([name, count]) => ({ name, count }))
      }, [items])

      // A refresh can drop the repositories of the chosen language; keeping it
      // would filter the grid with a selection the language picker no longer offers.
      useEffect(() => {
        if (language !== '' && !languages.some((entry) => entry.name === language)) setLanguage('')
      }, [language, languages])

      const visible = useMemo(() => {
        const needle = query.trim().toLowerCase()
        let list = items.filter((repo) => {
          if (filter === 'public' && repo.private) return false
          if (filter === 'private' && !repo.private) return false
          if (filter === 'sources' && repo.fork) return false
          if (filter === 'forks' && !repo.fork) return false
          if (filter === 'archived' && !repo.archived) return false
          if (language && repo.language !== language) return false
          if (needle === '') return true
          const haystack = [repo.name, repo.fullName, repo.owner.login, repo.description]
            .concat(repo.topics || [])
            .join(' ')
            .toLowerCase()
          return haystack.includes(needle)
        })
        list = list.slice()
        if (sort === 'name') list.sort((left, right) => left.name.localeCompare(right.name))
        else if (sort === 'stars') list.sort((left, right) => right.stars - left.stars || left.name.localeCompare(right.name))
        else list.sort((left, right) => String(lastActivityAt(right) || '').localeCompare(String(lastActivityAt(left) || '')))
        return list
      }, [items, filter, language, query, sort])

      const filtersActive = filter !== 'all' || language !== '' || query.trim() !== ''
      /** A reload with repositories on screen keeps them visible instead of flashing skeletons. */
      const refreshing = loading && items.length > 0

      const head = h('div', { className: 'ghp-page-head' },
        h('h1', { className: 'ghp-page-title' },
          t('repos.title'),
          h('span', { className: 'ghp-page-count', 'aria-live': 'polite' }, loading ? t('common.loading') : fill(t('repos.subtitle'), { count: formatCount(visible.length) + (hasMore ? '+' : '') }))),
        h('div', { className: 'ghp-page-head__actions' },
          h('button', {
            type: 'button',
            className: 'ghp-btn',
            onClick: handleRefresh,
            // aria-disabled keeps keyboard focus on the control instead of
            // dropping it to the page body for the length of the request.
            'aria-disabled': loading ? 'true' : undefined,
            title: t('header.refresh'),
            'aria-busy': refreshing ? 'true' : undefined,
          },
          h(Icon, { name: 'refresh', size: 14, className: refreshing ? 'ghp-icon-spin' : undefined }),
          t('repos.refresh')),
          h('a', { className: 'ghp-btn', ...externalLink('https://github.com/new') }, h(Icon, { name: 'plus', size: 14 }), t('repos.new'))))

      const filterBar = h('div', { className: 'ghp-filterbar' },
        REPO_FILTERS.map((entry) => h('button', {
          key: entry.id,
          type: 'button',
          className: 'ghp-chip' + (filter === entry.id ? ' is-active' : ''),
          onClick: () => setFilter(entry.id),
        }, t('repos.filter.' + entry.id))),
        h('div', { className: 'ghp-filterbar__spacer' }),
        languages.length > 1
          ? h('select', {
            className: 'ghp-select',
            value: language,
            onChange: (event) => setLanguage(event.target.value),
            'aria-label': t('repos.language'),
          },
          h('option', { value: '' }, t('repos.language.all')),
          languages.map((entry) => h('option', { key: entry.name, value: entry.name }, entry.name + ' (' + entry.count + ')')))
          : null,
        h('select', {
          className: 'ghp-select',
          value: sort,
          onChange: (event) => setSort(event.target.value),
          'aria-label': t('repos.sort.updated'),
        },
        h('option', { value: 'updated' }, t('repos.sort.updated')),
        h('option', { value: 'name' }, t('repos.sort.name')),
        h('option', { value: 'stars' }, t('repos.sort.stars'))))

      let body
      if (loading && items.length === 0) {
        body = h('div', { className: 'ghp-repo-grid' }, [0, 1, 2, 3, 4, 5].map((index) => h(RepoCardSkeleton, { key: index })))
      } else if (error && items.length === 0) {
        body = h('div', { className: 'ghp-panel' },
          h(StateBox, {
            error: true,
            title: errorText(t, error, lang),
            hint: null,
            retryLabel: t('common.retry'),
            onRetry: handleRefresh,
          }))
      } else if (visible.length === 0) {
        body = h('div', { className: 'ghp-panel' },
          h('div', { className: 'ghp-repo-empty' },
            h(Icon, { name: 'repo', size: 30 }),
            h('div', { className: 'ghp-repo-empty__title' }, t('repos.empty.title')),
            h('div', { className: 'ghp-small' }, filtersActive ? t('repos.empty.hint') : t('repos.empty.all')),
            filtersActive
              ? h('button', {
                type: 'button',
                className: 'ghp-btn ghp-btn--sm',
                onClick: () => { setFilter('all'); setLanguage(''); if (onQuery) onQuery('') },
              }, t('repos.clearFilters'))
              : null))
      } else {
        body = h('div', null,
          h('div', { className: 'ghp-repo-grid' }, visible.map((repo) => h(RepoCard, {
            key: repo.id,
            repo,
            me: user?.login,
            onOpen,
            t,
            lang,
          }))),
          hasMore
            ? h('div', { className: 'ghp-repo-loadmore' },
              h('button', { type: 'button', className: 'ghp-btn', disabled: loadingMore || loading, onClick: loadMore },
                loadingMore ? h(Spinner, { size: 14 }) : null,
                t('repos.loadMore')))
            : null)
      }

      // A failed refresh keeps the repositories already on screen and reports
      // the failure above them instead of replacing them with an error page.
      const staleAlert = error && items.length > 0
        ? h('div', { className: 'ghp-alert', role: 'alert', style: { marginBottom: 16 } }, errorText(t, error, lang))
        : null

      return h('div', { className: 'ghp-container' }, head, filterBar, staleAlert, body)
    }

    function RepoAbout({ repo, languages, t, lang }) {
      const entries = Object.entries(languages || {})
        .filter(([, bytes]) => Number(bytes) > 0)
        .sort((left, right) => right[1] - left[1])
      const total = entries.reduce((sum, entry) => sum + entry[1], 0)
      const top = entries.slice(0, 6)
      const homepage = safeUrl(repo.homepage)

      return h('aside', { className: 'ghp-panel ghp-about' },
        h('div', { className: 'ghp-about__label' }, t('repo.about')),
        h('p', { className: 'ghp-about__desc' }, repo.description || t('repo.about.noDescription')),
        homepage
          ? h('a', { className: 'ghp-about__link', ...externalLink(homepage) },
            h(Icon, { name: 'globe', size: 14 }),
            homepage.replace(/^https?:\/\//i, '').replace(/\/$/, ''))
          : null,
        Array.isArray(repo.topics) && repo.topics.length > 0
          ? h('div', { className: 'ghp-about__section' },
            h('div', { className: 'ghp-about__label' }, t('repo.about.topics')),
            h('div', { className: 'ghp-topics' }, repo.topics.map((topic) => h('span', { key: topic, className: 'ghp-topic' }, topic))))
          : null,
        h('div', { className: 'ghp-stats' },
          h('span', { className: 'ghp-stats__item' }, h(Icon, { name: 'star', size: 14 }), formatCount(repo.stars), t('repo.about.stars')),
          h('span', { className: 'ghp-stats__item' }, h(Icon, { name: 'fork', size: 14 }), formatCount(repo.forks), t('repo.about.forks')),
          h('span', { className: 'ghp-stats__item' }, h(Icon, { name: 'eye', size: 14 }), formatCount(repo.subscribers), t('repo.about.watchers'))),
        total > 0
          ? h('div', { className: 'ghp-about__section' },
            h('div', { className: 'ghp-about__label' }, t('repo.about.languages')),
            h('div', { className: 'ghp-langbar' },
              top.map(([name, bytes]) => h('span', {
                key: name,
                className: 'ghp-langbar__seg',
                style: { width: Math.max(1.5, (bytes / total) * 100) + '%', background: languageColor(name) },
                title: name,
              }))),
            h('div', { className: 'ghp-lang-list' },
              entries.slice(0, 8).map(([name, bytes]) => h('span', { key: name, className: 'ghp-lang-list__item' },
                h('span', { className: 'ghp-dot', style: { background: languageColor(name) } }),
                name,
                h('span', { className: 'ghp-muted' }, ((bytes / total) * 100).toFixed(1) + '%')))))
          : null,
        repo.license && repo.license.name
          ? h('div', { className: 'ghp-about__section' },
            h('div', { className: 'ghp-about__label' }, t('repo.about.license')),
            h('span', { className: 'ghp-small' }, repo.license.name))
          : null,
        h('div', { className: 'ghp-about__section' },
          h('div', { className: 'ghp-about__label' }, t('repo.about.updated')),
          h('span', { className: 'ghp-small ghp-muted' }, relativeTime(lastActivityAt(repo), lang))),
        repo.sizeKb
          ? h('div', { className: 'ghp-about__section' },
            h('div', { className: 'ghp-about__label' }, t('repo.about.size')),
            h('span', { className: 'ghp-small ghp-muted' }, formatBytes(repo.sizeKb * 1024)))
          : null)
    }

    function FileContent({ file, repo, t, onRetry, onBack }) {
      if (file.loading) {
        return h('div', { className: 'ghp-panel' },
          h('div', { className: 'ghp-state-box' }, h(Spinner, { size: 18 }), h('span', { className: 'ghp-small ghp-muted' }, t('common.loading'))))
      }
      if (file.error) {
        return h('div', { className: 'ghp-panel' },
          h(StateBox, {
            error: true,
            title: errorText(t, file.error),
            retryLabel: t('common.retry'),
            onRetry: onRetry || (() => {}),
          }))
      }
      const data = file.data || {}
      const text = typeof data.text === 'string' ? data.text : ''
      const lines = text.split('\n')
      const limit = 1500
      const shown = lines.slice(0, limit)
      let body
      if (data.truncated) {
        body = h('div', { className: 'ghp-panel__empty' }, t('repo.file.binary'))
      } else if (text === '') {
        body = h('div', { className: 'ghp-panel__empty' }, t('repo.file.empty'))
      } else {
        body = h('div', null,
          h('div', { className: 'ghp-code' },
            shown.map((line, index) => h('div', { key: index, className: 'ghp-code__line' },
              h('span', { className: 'ghp-code__num' }, index + 1),
              h('span', { className: 'ghp-code__text' }, line === '' ? ' ' : line)))),
          lines.length > limit
            ? h('div', { className: 'ghp-code__note' }, fill(t('repo.file.lines'), { count: limit }))
            : null)
      }
      return h('section', { className: 'ghp-panel' },
        h('div', { className: 'ghp-panel__head' },
          h('button', {
            type: 'button',
            className: 'ghp-btn ghp-btn--icon ghp-btn--sm ghp-btn--ghost',
            title: t('common.cancel'),
            'aria-label': t('common.cancel'),
            onClick: onBack,
          }, h(Icon, { name: 'arrow-left', size: 14 })),
          h(Icon, { name: 'file', size: 14 }),
          h('strong', { style: { overflowWrap: 'anywhere' } }, data.path || file.path),
          h('span', { className: 'ghp-small' }, formatBytes(data.size)),
          h('div', { className: 'ghp-panel__head__right' },
            data.htmlUrl
              ? h('a', { className: 'ghp-link', ...externalLink(data.htmlUrl) }, t('repo.file.open') + ' ↗')
              : null)),
        body)
    }

    function RepoIssues({ owner, name, t, lang, onSessionExpired, onCount }) {
      const [stateFilter, setStateFilter] = useState('open')
      const [items, setItems] = useState([])
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState(null)
      const [reload, setReload] = useState(0)

      useEffect(() => {
        let active = true
        setLoading(true)
        setError(null)
        api('/issues?owner=' + encodeURIComponent(owner) + '&repo=' + encodeURIComponent(name) + '&state=' + stateFilter)
          .then((data) => {
            if (!active) return
            const list = Array.isArray(data.items) ? data.items : []
            setItems(list)
            if (stateFilter === 'open' && onCount) onCount(list.length)
          })
          .catch((failure) => {
            if (!active) return
            if (failure.code === 'unauthorized' || failure.code === 'signed-out') {
              onSessionExpired()
              return
            }
            setError(failure)
          })
          .finally(() => { if (active) setLoading(false) })
        return () => { active = false }
      }, [owner, name, stateFilter, reload, onCount, onSessionExpired])

      let body
      if (loading) body = h('div', { className: 'ghp-state-box' }, h(Spinner, { size: 18 }))
      else if (error) body = h(StateBox, { error: true, title: errorText(t, error, lang), retryLabel: t('common.retry'), onRetry: () => setReload((value) => value + 1) })
      else if (items.length === 0) {
        body = h('div', { className: 'ghp-state-box' },
          h(Icon, { name: 'issue', size: 26 }),
          h('div', { className: 'ghp-state-box__title' }, stateFilter === 'open' ? t('repo.issues.empty') : t('repo.issues.emptyClosed')))
      } else {
        body = h('div', { className: 'ghp-list' }, items.map((issue) => h('div', { key: issue.number, className: 'ghp-list-row' },
          h('span', { className: 'ghp-list-row__icon is-issue' }, h(Icon, { name: 'issue', size: 16 })),
          h('div', { className: 'ghp-list-row__body' },
            h('a', { className: 'ghp-list-row__title', ...externalLink(issue.htmlUrl) },
              issue.title,
              Array.isArray(issue.labels) && issue.labels.length > 0
                ? h('span', { className: 'ghp-labels', style: { marginLeft: 8 } },
                  issue.labels.map((label) => h('span', { key: label.name, className: 'ghp-label' },
                    h('span', { className: 'ghp-label__dot', style: { background: '#' + String(label.color || '8b949e').replace(/^#/, '') } }),
                    label.name)))
                : null),
            h('div', { className: 'ghp-list-row__meta' },
              h('span', null, '#' + issue.number),
              h('span', null, fill(t('repo.issues.comments'), { count: issue.comments })),
              h('span', null, relativeTime(issue.updatedAt, lang)))))))
      }

      return h('div', { className: 'ghp-panel' },
        h('div', { className: 'ghp-panel__head' },
          h('div', { className: 'ghp-state-toggle' },
            h('button', {
              type: 'button',
              className: 'ghp-state-toggle__btn' + (stateFilter === 'open' ? ' is-active' : ''),
              onClick: () => setStateFilter('open'),
            }, t('repo.issues.open')),
            h('button', {
              type: 'button',
              className: 'ghp-state-toggle__btn' + (stateFilter === 'closed' ? ' is-active' : ''),
              onClick: () => setStateFilter('closed'),
            }, t('repo.issues.closed')))),
        body)
    }

    function RepoPulls({ owner, name, t, lang, onSessionExpired, onCount }) {
      const [stateFilter, setStateFilter] = useState('open')
      const [items, setItems] = useState([])
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState(null)
      const [reload, setReload] = useState(0)

      useEffect(() => {
        let active = true
        setLoading(true)
        setError(null)
        api('/pulls?owner=' + encodeURIComponent(owner) + '&repo=' + encodeURIComponent(name) + '&state=' + stateFilter)
          .then((data) => {
            if (!active) return
            const list = Array.isArray(data.items) ? data.items : []
            setItems(list)
            if (stateFilter === 'open' && onCount) onCount(list.length)
          })
          .catch((failure) => {
            if (!active) return
            if (failure.code === 'unauthorized' || failure.code === 'signed-out') {
              onSessionExpired()
              return
            }
            setError(failure)
          })
          .finally(() => { if (active) setLoading(false) })
        return () => { active = false }
      }, [owner, name, stateFilter, reload, onCount, onSessionExpired])

      let body
      if (loading) body = h('div', { className: 'ghp-state-box' }, h(Spinner, { size: 18 }))
      else if (error) body = h(StateBox, { error: true, title: errorText(t, error, lang), retryLabel: t('common.retry'), onRetry: () => setReload((value) => value + 1) })
      else if (items.length === 0) {
        body = h('div', { className: 'ghp-state-box' },
          h(Icon, { name: 'pull', size: 26 }),
          h('div', { className: 'ghp-state-box__title' }, stateFilter === 'open' ? t('repo.pulls.empty') : t('repo.pulls.emptyClosed')))
      } else {
        body = h('div', { className: 'ghp-list' }, items.map((pull) => h('div', { key: pull.number, className: 'ghp-list-row' },
          h('span', { className: 'ghp-list-row__icon is-pull' }, h(Icon, { name: 'pull', size: 16 })),
          h('div', { className: 'ghp-list-row__body' },
            h('a', { className: 'ghp-list-row__title', ...externalLink(pull.htmlUrl) }, pull.title),
            h('div', { className: 'ghp-list-row__meta' },
              h('span', null, '#' + pull.number),
              h('span', null, pull.head + ' → ' + pull.base),
              h('span', null, relativeTime(pull.updatedAt, lang)))))))
      }

      return h('div', { className: 'ghp-panel' },
        h('div', { className: 'ghp-panel__head' },
          h('div', { className: 'ghp-state-toggle' },
            h('button', {
              type: 'button',
              className: 'ghp-state-toggle__btn' + (stateFilter === 'open' ? ' is-active' : ''),
              onClick: () => setStateFilter('open'),
            }, t('repo.pulls.open')),
            h('button', {
              type: 'button',
              className: 'ghp-state-toggle__btn' + (stateFilter === 'closed' ? ' is-active' : ''),
              onClick: () => setStateFilter('closed'),
            }, t('repo.pulls.closed')))),
        body)
    }

    function RepoCommits({ owner, name, branch, t, lang, onSessionExpired }) {
      const [items, setItems] = useState([])
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState(null)
      const [reload, setReload] = useState(0)

      useEffect(() => {
        let active = true
        setLoading(true)
        setError(null)
        api('/commits?owner=' + encodeURIComponent(owner) + '&repo=' + encodeURIComponent(name) + (branch ? '&ref=' + encodeURIComponent(branch) : ''))
          .then((data) => {
            if (!active) return
            setItems(Array.isArray(data.items) ? data.items : [])
          })
          .catch((failure) => {
            if (!active) return
            if (failure.code === 'unauthorized' || failure.code === 'signed-out') {
              onSessionExpired()
              return
            }
            setError(failure)
          })
          .finally(() => { if (active) setLoading(false) })
        return () => { active = false }
      }, [owner, name, branch, reload, onSessionExpired])

      let body
      if (loading) body = h('div', { className: 'ghp-state-box' }, h(Spinner, { size: 18 }))
      else if (error) body = h(StateBox, { error: true, title: errorText(t, error, lang), retryLabel: t('common.retry'), onRetry: () => setReload((value) => value + 1) })
      else if (items.length === 0) body = h('div', { className: 'ghp-state-box' }, h('div', { className: 'ghp-state-box__title' }, t('repo.commits.empty')))
      else {
        body = h('div', { className: 'ghp-list' }, items.map((commit) => h('div', { key: commit.sha, className: 'ghp-list-row' },
          h('span', { className: 'ghp-list-row__icon', style: { color: 'var(--dsw-alias-label-secondary)' } }, h(Icon, { name: 'commit', size: 16 })),
          h('div', { className: 'ghp-list-row__body' },
            h('a', { className: 'ghp-list-row__title', ...externalLink(commit.htmlUrl) }, commit.message),
            h('div', { className: 'ghp-list-row__meta' },
              h(Avatar, { url: commit.authorAvatarUrl, alt: commit.authorLogin || commit.authorName, size: 18 }),
              h('span', null, commit.authorLogin || commit.authorName),
              h('span', { className: 'ghp-kbd' }, commit.shortSha),
              h('span', null, relativeTime(commit.date, lang)))))))
      }

      return h('div', { className: 'ghp-panel' },
        h('div', { className: 'ghp-panel__head' },
          h(Icon, { name: 'commit', size: 14 }),
          h('strong', null, fill(t('repo.commits.onBranch'), { branch: branch || 'HEAD' })),
          h('div', { className: 'ghp-panel__head__right' },
            h('span', { className: 'ghp-small' }, items.length > 0 ? String(items.length) : ''))),
        body)
    }

    function RepoPage({ owner, name, onBack, onSessionExpired, t, lang, refreshKey }) {
      const [bundle, setBundle] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState(null)
      const [tab, setTab] = useState('code')
      const [dir, setDir] = useState({ path: '', entries: null, loading: false, error: null })
      const [file, setFile] = useState(null)
      const [starBusy, setStarBusy] = useState(false)
      const [toast, setToast] = useState(null)
      const [counts, setCounts] = useState({ issues: null, pulls: null })
      const [attempt, setAttempt] = useState(0)
      const toastTimer = useRef(null)

      useEffect(() => {
        let active = true
        setLoading(true)
        setError(null)
        setBundle(null)
        setDir({ path: '', entries: null, loading: false, error: null })
        setFile(null)
        setTab('code')
        setCounts({ issues: null, pulls: null })
        api('/repo?owner=' + encodeURIComponent(owner) + '&repo=' + encodeURIComponent(name))
          .then((data) => {
            if (!active) return
            setBundle(data)
            reportDebug('repo-opened', {
              owner,
              name,
              entries: Array.isArray(data.entries) ? data.entries.length : 0,
              readme: Boolean(data.readme),
              commits: Boolean(data.latestCommit),
            })
          })
          .catch((failure) => {
            if (!active) return
            if (failure.code === 'unauthorized' || failure.code === 'signed-out') {
              onSessionExpired()
              return
            }
            reportDebug('repo-load-failed', { owner, name, code: failure.code, message: String(failure.message || '') })
            setError(failure)
          })
          .finally(() => { if (active) setLoading(false) })
        return () => { active = false }
      }, [owner, name, refreshKey, attempt, onSessionExpired])

      useEffect(() => () => {
        if (toastTimer.current) clearTimeout(toastTimer.current)
      }, [])

      const showToast = useCallback((message) => {
        setToast(message)
        if (toastTimer.current) clearTimeout(toastTimer.current)
        toastTimer.current = setTimeout(() => setToast(null), 3200)
      }, [])

      const reportIssues = useCallback((count) => {
        setCounts((current) => (current.issues === count ? current : { ...current, issues: count }))
      }, [])

      const reportPulls = useCallback((count) => {
        setCounts((current) => (current.pulls === count ? current : { ...current, pulls: count }))
      }, [])

      const openDirectory = useCallback(async (path) => {
        const target = path === undefined ? '' : path
        setFile(null)
        if (target === '') {
          setDir({ path: '', entries: null, loading: false, error: null })
          return
        }
        setDir({ path: target, entries: null, loading: true, error: null })
        try {
          const data = await api('/contents?owner=' + encodeURIComponent(owner) + '&repo=' + encodeURIComponent(name) + '&path=' + encodeURIComponent(target))
          if (data.type === 'file') {
            setFile({ path: target, loading: false, data, error: null })
            setDir({ path: target, entries: null, loading: false, error: null })
            return
          }
          setDir({ path: target, entries: Array.isArray(data.entries) ? data.entries : [], loading: false, error: null })
        } catch (failure) {
          if (failure.code === 'unauthorized' || failure.code === 'signed-out') {
            onSessionExpired()
            return
          }
          setDir({ path: target, entries: [], loading: false, error: failure })
        }
      }, [name, onSessionExpired, owner])

      const openFile = useCallback(async (path) => {
        setFile({ path, loading: true, data: null, error: null })
        try {
          const data = await api('/contents?owner=' + encodeURIComponent(owner) + '&repo=' + encodeURIComponent(name) + '&path=' + encodeURIComponent(path))
          if (data.type === 'dir') {
            setFile(null)
            setDir({ path, entries: Array.isArray(data.entries) ? data.entries : [], loading: false, error: null })
            return
          }
          setFile({ path, loading: false, data, error: null })
        } catch (failure) {
          if (failure.code === 'unauthorized' || failure.code === 'signed-out') {
            onSessionExpired()
            return
          }
          setFile({ path, loading: false, data: null, error: failure })
        }
      }, [name, onSessionExpired, owner])

      const toggleStar = useCallback(async () => {
        if (!bundle || starBusy) return
        const next = !bundle.starred
        setStarBusy(true)
        try {
          await api('/star', {
            method: 'POST',
            body: { owner, repo: name, star: next },
          })
          setBundle((current) => current
            ? {
              ...current,
              starred: next,
              repo: { ...current.repo, stars: Math.max(0, (current.repo.stars || 0) + (next ? 1 : -1)) },
            }
            : current)
        } catch (failure) {
          showToast(errorText(t, failure, lang))
        } finally {
          setStarBusy(false)
        }
      }, [bundle, lang, name, owner, showToast, starBusy, t])

      if (loading) {
        return h('div', { className: 'ghp-container' },
          h('div', { className: 'ghp-skeleton', style: { width: '38%', height: 26, marginBottom: 18 } }),
          h('div', { className: 'ghp-skeleton', style: { width: '100%', height: 44, marginBottom: 22 } }),
          h('div', { className: 'ghp-skeleton', style: { width: '100%', height: 360 } }))
      }
      if (error || !bundle || !bundle.repo) {
        return h('div', { className: 'ghp-container' },
          h('div', { className: 'ghp-panel' },
            h(StateBox, {
              error: true,
              title: errorText(t, error || new PanelError(t('repo.error.generic'), 'generic', 0), lang),
              hint: error && error.code === 'not-found' ? t('repo.error.notFound') : null,
              retryLabel: t('common.retry'),
              onRetry: () => setAttempt((value) => value + 1),
            })))
      }

      const repo = bundle.repo
      const entries = dir.path === ''
        ? (Array.isArray(bundle.entries) ? bundle.entries : [])
        : (Array.isArray(dir.entries) ? dir.entries : [])
      const readme = bundle.readme
      const rootPath = ''
      const crumbs = dir.path === '' ? [] : dir.path.split('/')
      const parentPath = crumbs.slice(0, -1).join('/')
      const codeBusy = dir.loading || (file && file.loading)

      const tabs = [
        { id: 'code', label: t('repo.tab.code'), icon: 'code' },
        { id: 'issues', label: t('repo.tab.issues'), icon: 'issue', count: counts.issues },
        { id: 'pulls', label: t('repo.tab.pulls'), icon: 'pull', count: counts.pulls },
        { id: 'commits', label: t('repo.tab.commits'), icon: 'commit' },
      ]

      const pathTrail = h('div', { className: 'ghp-breadcrumb', style: { flex: 1, minWidth: 0 } },
        h('button', {
          type: 'button',
          className: 'ghp-breadcrumb__link',
          style: { fontWeight: 600, color: 'var(--dsw-alias-label-primary)' },
          onClick: () => openDirectory(rootPath),
        }, repo.name),
        crumbs.map((segment, index) => h(React.Fragment, { key: index },
          h('span', null, '/'),
          h('button', {
            type: 'button',
            className: 'ghp-breadcrumb__link',
            onClick: () => openDirectory(crumbs.slice(0, index + 1).join('/')),
          }, segment))),
        file && file.path
          ? h(React.Fragment, null, h('span', null, '/'), h('span', null, file.path.split('/').pop()))
          : null)

      const fileBrowser = h('div', null,
        dir.path === '' && bundle.latestCommit
          ? h('button', {
            type: 'button',
            className: 'ghp-commit-bar',
            onClick: () => setTab('commits'),
            title: t('repo.tab.commits'),
          },
            h(Avatar, { url: bundle.latestCommit.authorAvatarUrl, alt: bundle.latestCommit.authorLogin, size: 20 }),
            h('span', { className: 'ghp-commit-bar__message' }, bundle.latestCommit.message),
            h('span', { className: 'ghp-small ghp-muted' }, h(Icon, { name: 'commit', size: 13 })),
            h('span', { className: 'ghp-small ghp-muted' }, bundle.latestCommit.shortSha),
            h('span', { className: 'ghp-small ghp-muted', style: { marginLeft: 'auto' } }, relativeTime(bundle.latestCommit.date, lang)),
            h(Icon, { name: 'chevron-right', size: 13 }))
          : null,
        codeBusy
          ? h('div', { className: 'ghp-state-box' }, h(Spinner, { size: 18 }))
          : dir.error
            ? h(StateBox, { error: true, title: errorText(t, dir.error, lang), retryLabel: t('common.retry'), onRetry: () => openDirectory(dir.path) })
            : entries.length === 0
              ? h('div', { className: 'ghp-panel__empty' }, bundle.empty ? t('repo.empty') : t('repo.noReadme'))
              : h('div', null,
                dir.path !== ''
                  ? h('button', { type: 'button', className: 'ghp-file-row', onClick: () => openDirectory(parentPath) },
                    h('span', { className: 'ghp-file-row__icon' }, h(Icon, { name: 'arrow-left', size: 15 })),
                    h('span', { className: 'ghp-file-row__name' }, '..'),
                    h('span', { className: 'ghp-file-row__size' }, ''))
                  : null,
                entries.map((entry) => h('button', {
                  key: entry.path,
                  type: 'button',
                  className: 'ghp-file-row' + (entry.type === 'dir' ? ' is-dir' : ''),
                  onClick: () => { if (entry.type === 'dir') openDirectory(entry.path); else openFile(entry.path) },
                },
                h('span', { className: 'ghp-file-row__icon' }, h(Icon, { name: entry.type === 'dir' ? 'folder' : 'file', size: 15 })),
                h('span', { className: 'ghp-file-row__name' }, entry.name),
                h('span', { className: 'ghp-file-row__size' }, entry.type === 'file' ? formatBytes(entry.size) : '')))))

      const codePanel = h('div', { className: 'ghp-stack' },
        file
          ? h(FileContent, {
            file,
            repo,
            t,
            onRetry: () => openFile(file.path),
            onBack: () => setFile(null),
          })
          : h('section', { className: 'ghp-panel' },
            h('div', { className: 'ghp-panel__head' },
              h('span', { className: 'ghp-small', style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
                h(Icon, { name: 'branch', size: 13 }),
                repo.defaultBranch),
              h('span', { className: 'ghp-muted' }, '/'),
              pathTrail,
              h('div', { className: 'ghp-panel__head__right' },
                h('a', { className: 'ghp-link', ...externalLink(repo.htmlUrl + '/tree/' + repo.defaultBranch.split('/').map((part) => encodeURIComponent(part)).join('/')) }, t('common.open') + ' ↗'))),
            fileBrowser),
        dir.path === '' && file === null && readme
          ? h('section', { className: 'ghp-panel' },
            h('div', { className: 'ghp-panel__head' },
              h(Icon, { name: 'book', size: 14 }),
              h('strong', null, readme.path),
              h('div', { className: 'ghp-panel__head__right' },
                readme.htmlUrl
                  ? h('a', { className: 'ghp-link', ...externalLink(readme.htmlUrl) }, t('common.open') + ' ↗')
                  : null)),
            h(MarkdownPreview, { text: readme.text, t }))
          : null,
        dir.path === '' && file === null && !readme && !bundle.empty
          ? h('section', { className: 'ghp-panel' }, h('div', { className: 'ghp-panel__empty' }, t('repo.noReadme')))
          : null)

      let tabBody
      if (tab === 'issues') {
        tabBody = h(RepoIssues, {
          owner, name, t, lang, onSessionExpired,
          onCount: reportIssues,
        })
      } else if (tab === 'pulls') {
        tabBody = h(RepoPulls, {
          owner, name, t, lang, onSessionExpired,
          onCount: reportPulls,
        })
      } else if (tab === 'commits') {
        tabBody = h(RepoCommits, { owner, name, branch: repo.defaultBranch, t, lang, onSessionExpired })
      } else {
        tabBody = null
      }

      return h('div', { className: 'ghp-container' },
        h('div', { className: 'ghp-repo-head' },
          h('div', { className: 'ghp-row', style: { justifyContent: 'space-between', alignItems: 'flex-start' } },
            h('div', { className: 'ghp-repo-title' },
              h('button', {
                type: 'button',
                className: 'ghp-btn ghp-btn--icon ghp-btn--ghost ghp-btn--sm',
                onClick: onBack,
                title: t('repos.title'),
                'aria-label': t('repos.title'),
                style: { marginRight: 2 },
              }, h(Icon, { name: 'arrow-left', size: 15 })),
              h(Icon, { name: repo.private ? 'lock' : 'repo', size: 20, style: { color: 'var(--dsw-alias-label-secondary)' } }),
              h('span', { className: 'ghp-repo-title__name' }, repo.name),
              h(Badge, { tone: repo.private ? 'warn' : undefined }, repo.private ? t('repo.private') : t('repo.public')),
              repo.fork ? h(Badge, null, t('repo.fork')) : null,
              repo.archived ? h(Badge, { tone: 'warn' }, t('repo.archived')) : null),
            h('div', { className: 'ghp-repo-actions' },
              h('button', {
                type: 'button',
                className: 'ghp-btn' + (bundle.starred ? ' ghp-btn--primary' : ''),
                disabled: starBusy,
                onClick: toggleStar,
                title: bundle.starred ? t('repo.starred') : t('repo.star'),
              },
              h(Icon, { name: bundle.starred ? 'star-fill' : 'star', size: 14 }),
              bundle.starred ? t('repo.starred') : t('repo.star'),
              h('span', { className: 'ghp-small' }, formatCount(repo.stars))),
              h('a', { className: 'ghp-btn', ...externalLink(repo.htmlUrl) },
                h(Icon, { name: 'external', size: 14 }),
                t('common.open')))),
          h('div', { className: 'ghp-breadcrumb', style: { marginTop: 2 } },
            h('span', null, repo.owner.login),
            h('span', { className: 'ghp-muted' }, '/'),
            h('span', { style: { color: 'var(--dsw-alias-label-primary)', fontWeight: 500 } }, repo.name)),
          repo.description ? h('p', { className: 'ghp-repo-desc', style: { marginTop: 8 } }, repo.description) : null,
          h('div', { className: 'ghp-tabs' }, tabs.map((entry) => h('button', {
            key: entry.id,
            type: 'button',
            className: 'ghp-tab' + (tab === entry.id ? ' is-active' : ''),
            onClick: () => { setTab(entry.id); reportDebug('tab', { tab: entry.id, owner, name }) },
          },
          h(Icon, { name: entry.icon, size: 14 }),
          entry.label,
          entry.count !== null && entry.count !== undefined ? h('span', { className: 'ghp-tab__count' }, formatCount(entry.count)) : null)))),
        tab === 'code'
          ? h('div', { className: 'ghp-repo-layout' },
            codePanel,
            h(RepoAbout, { repo, languages: bundle.languages, t, lang }))
          : h('div', null, tabBody),
        toast ? h('div', { className: 'ghp-toast', role: 'status' }, toast) : null)
    }

    function renderInline(text, keyBase) {
      const nodes = []
      let rest = String(text ?? '')
      let count = 0
      const pattern = /(`[^`]*`)|(!\[[^\]]*\]\([^)\s]+\))|(\[[^\]]+\]\([^)\s]+\))|(\*\*[^*]+\*\*)|(__[^_]+__)|(\*[^*]+\*)|(_[^_]+_)/g
      while (rest !== '' && count < 240) {
        pattern.lastIndex = 0
        const match = pattern.exec(rest)
        if (!match) {
          nodes.push(rest)
          break
        }
        if (match.index > 0) nodes.push(rest.slice(0, match.index))
        const token = match[0]
        const key = keyBase + ':' + count
        count += 1
        if (token.charAt(0) === '`') {
          nodes.push(h('code', { key }, token.slice(1, -1)))
        } else if (token.indexOf('![') === 0) {
          const parsed = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(token)
          const src = parsed ? safeUrl(parsed[2]) : null
          if (src) nodes.push(h('img', { key, src, alt: parsed[1] || '', loading: 'lazy' }))
          else nodes.push(token)
        } else if (token.charAt(0) === '[') {
          const parsed = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token)
          const href = parsed ? safeUrl(parsed[2]) : null
          if (href) nodes.push(h('a', { key, ...externalLink(href) }, renderInline(parsed[1], key + 'l')))
          else nodes.push(token)
        } else if (token.indexOf('**') === 0 || token.indexOf('__') === 0) {
          nodes.push(h('strong', { key }, renderInline(token.slice(2, -2), key + 's')))
        } else {
          nodes.push(h('em', { key }, renderInline(token.slice(1, -1), key + 'e')))
        }
        rest = rest.slice(match.index + token.length)
      }
      return nodes
    }

    function splitTableRow(line) {
      return String(line)
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.trim())
    }

    function isMarkdownBlockStart(line) {
      return /^\s*(```|~~~)/.test(line)
        || /^#{1,6}\s+/.test(line)
        || /^\s*>/.test(line)
        || /^\s*([-*+]|\d+\.)\s+/.test(line)
        || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)
        || line.indexOf('|') !== -1
    }

    function renderMarkdown(source) {
      const lines = String(source || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
      const blocks = []
      let index = 0
      let key = 0
      const nextKey = () => 'md-' + (key += 1)
      while (index < lines.length) {
        const line = lines[index]
        if (/^\s*$/.test(line)) {
          index += 1
          continue
        }
        const fence = /^\s*(```+|~~~+)(.*)$/.exec(line)
        if (fence) {
          const marker = fence[1].charAt(0)
          const language = fence[2].trim().split(/\s+/)[0]
          const code = []
          index += 1
          const closing = new RegExp('^\\s*' + marker + '{3,}\\s*$')
          while (index < lines.length && !closing.test(lines[index])) {
            code.push(lines[index])
            index += 1
          }
          index += 1
          blocks.push(h('pre', { key: nextKey() },
            h('code', { className: language ? 'language-' + language : undefined }, code.join('\n'))))
          continue
        }
        const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
        if (heading) {
          blocks.push(h('h' + heading[1].length, { key: nextKey() }, renderInline(heading[2], nextKey())))
          index += 1
          continue
        }
        if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
          blocks.push(h('hr', { key: nextKey() }))
          index += 1
          continue
        }
        if (/^\s*>/.test(line)) {
          const quote = []
          while (index < lines.length && /^\s*>/.test(lines[index])) {
            quote.push(lines[index].replace(/^\s*>\s?/, ''))
            index += 1
          }
          blocks.push(h('blockquote', { key: nextKey() }, renderMarkdown(quote.join('\n'))))
          continue
        }
        if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
          const ordered = /^\s*\d+\.\s+/.test(line)
          const items = []
          while (index < lines.length && (/^\s*([-*+]|\d+\.)\s+/.test(lines[index]) || /^\s{2,}\S/.test(lines[index]))) {
            if (/^\s*([-*+]|\d+\.)\s+/.test(lines[index])) {
              items.push(lines[index].replace(/^\s*([-*+]|\d+\.)\s+/, ''))
            } else if (items.length > 0) {
              items[items.length - 1] += ' ' + lines[index].trim()
            }
            index += 1
          }
          blocks.push(h(ordered ? 'ol' : 'ul', { key: nextKey() },
            items.map((item, itemIndex) => {
              let content = item
              let prefix = null
              const task = /^\[([ xX])\]\s+/.exec(content)
              if (task) {
                prefix = task[1].toLowerCase() === 'x' ? '☑' : '☐'
                content = content.replace(/^\[([ xX])\]\s+/, '')
              }
              return h('li', { key: nextKey() + '-li' + itemIndex },
                prefix ? h('span', { style: { marginRight: 6 } }, prefix) : null,
                renderInline(content, nextKey() + 'li'))
            })))
          continue
        }
        if (line.indexOf('|') !== -1 && index + 1 < lines.length && lines[index + 1].indexOf('-') !== -1 && lines[index + 1].indexOf('|') !== -1 && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[index + 1])) {
          const header = splitTableRow(line)
          const aligns = splitTableRow(lines[index + 1]).map((cell) => {
            const left = cell.startsWith(':')
            const right = cell.endsWith(':')
            if (left && right) return 'center'
            if (right) return 'right'
            if (left) return 'left'
            return undefined
          })
          index += 2
          const rows = []
          while (index < lines.length && lines[index].indexOf('|') !== -1 && !/^\s*$/.test(lines[index])) {
            rows.push(splitTableRow(lines[index]))
            index += 1
          }
          blocks.push(h('table', { key: nextKey() },
            h('thead', null, h('tr', null, header.map((cell, cellIndex) => h('th', {
              key: 'th' + cellIndex,
              style: aligns[cellIndex] ? { textAlign: aligns[cellIndex] } : undefined,
            }, renderInline(cell, nextKey() + 'th' + cellIndex))))),
            h('tbody', null, rows.map((row, rowIndex) => h('tr', { key: 'tr' + rowIndex },
              row.map((cell, cellIndex) => h('td', {
                key: 'td' + cellIndex,
                style: aligns[cellIndex] ? { textAlign: aligns[cellIndex] } : undefined,
              }, renderInline(cell, nextKey() + 'td' + rowIndex + '-' + cellIndex))))))))
          continue
        }
        const paragraph = [line.trim()]
        index += 1
        while (index < lines.length && !/^\s*$/.test(lines[index]) && !isMarkdownBlockStart(lines[index])) {
          paragraph.push(lines[index].trim())
          index += 1
        }
        blocks.push(h('p', { key: nextKey() }, renderInline(paragraph.join(' '), nextKey())))
      }
      return blocks
    }

    function SidebarIcon({ size = 18, active = false }) {
      const stroke = { stroke: 'currentColor', strokeWidth: active ? 2 : 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' }
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        'aria-hidden': true,
        style: { display: 'block', color: active ? 'var(--dsw-alias-brand-primary)' : 'currentColor' },
      },
      h('path', { d: 'M8 5.4v6.2c0 4 4 3 4 7.4', ...stroke }),
      h('path', { d: 'M16 5.4v6.2c0 4-4 3-4 7.4', ...stroke }),
      h('circle', { cx: 8, cy: 4, r: 2.1, ...stroke }),
      h('circle', { cx: 16, cy: 4, r: 2.1, ...stroke }),
      h('circle', { cx: 12, cy: 20, r: 2.1, ...stroke }))
    }

    function App({ locale }) {
      const { t, lang } = useTranslation(locale)
      const [boot, setBoot] = useState({ loading: true, authenticated: false, user: null, clientId: '', error: null })
      const [view, setView] = useState({ kind: 'repos' })
      const [query, setQuery] = useState('')
      const [refreshKey, setRefreshKey] = useState(0)
      const [expired, setExpired] = useState(false)

      const loadState = useCallback(async () => {
        setBoot((current) => ({ ...current, loading: true, error: null }))
        try {
          const state = await api('/state')
          setBoot({
            loading: false,
            authenticated: Boolean(state.authenticated),
            user: state.user || null,
            clientId: state.clientId || '',
            error: null,
          })
        } catch (failure) {
          setBoot({ loading: false, authenticated: false, user: null, clientId: '', error: failure })
        }
      }, [])

      useEffect(() => {
        loadState()
      }, [loadState])

      const bodyRef = useRef(null)

      useEffect(() => {
        const applyHash = () => {
          const target = hashTarget()
          if (target) {
            reportDebug('hash-route', target)
            setView(target)
          }
        }
        applyHash()
        window.addEventListener('hashchange', applyHash)
        return () => window.removeEventListener('hashchange', applyHash)
      }, [])

      useEffect(() => {
        if (bodyRef.current) bodyRef.current.scrollTop = 0
      }, [view])

      const handleSignedIn = useCallback((user) => {
        setBoot((current) => ({
          loading: false,
          authenticated: true,
          user: user || current.user,
          clientId: current.clientId,
          error: null,
        }))
        setExpired(false)
        setView(hashTarget() || { kind: 'repos' })
        setQuery('')
        setRefreshKey((value) => value + 1)
      }, [])

      const handleSignOut = useCallback(async () => {
        try {
          await api('/logout', { method: 'POST', body: {} })
        } catch {
          // A failed logout must still leave the browser in a signed-out view.
        }
        setBoot((current) => ({ ...current, authenticated: false, user: null }))
        setExpired(false)
        setView({ kind: 'repos' })
        setQuery('')
        clearHash()
      }, [])

      const handleSessionExpired = useCallback(() => {
        setExpired(true)
        setBoot((current) => ({ ...current, authenticated: false, user: null }))
        setView({ kind: 'repos' })
        clearHash()
      }, [])

      const handleOpenRepo = useCallback((owner, name) => {
        const target = { kind: 'repo', owner, name }
        setView(target)
        reportDebug('open-repo', target)
        const next = repoHash(owner, name)
        if (window.location.hash !== next) {
          try {
            window.location.hash = next
          } catch {
            // Native hash navigation is an enhancement; React state already changed.
          }
        }
      }, [])

      const handleBack = useCallback(() => {
        setView({ kind: 'repos' })
        clearHash()
      }, [])

      const handleQuery = useCallback((value) => {
        setQuery(value)
        if (value.trim() !== '') setView({ kind: 'repos' })
      }, [])

      let content
      if (boot.loading) {
        content = h('div', { className: 'ghp-login' }, h(Spinner, { size: 22 }), h('div', { className: 'ghp-small ghp-muted' }, t('common.loading')))
      } else if (!boot.authenticated) {
        content = boot.error
          ? h('div', { className: 'ghp-login' },
            h(StateBox, {
              error: true,
              title: errorText(t, boot.error, lang),
              retryLabel: t('common.retry'),
              onRetry: loadState,
            }))
          : h(LoginView, {
            initialClientId: boot.clientId,
            onSignedIn: handleSignedIn,
            t,
            lang,
            notice: expired ? t('repos.signedOut') : null,
          })
      } else if (view.kind === 'repo') {
        content = h(RepoPage, {
          owner: view.owner,
          name: view.name,
          onBack: handleBack,
          onSessionExpired: handleSessionExpired,
          t,
          lang,
          refreshKey,
        })
      } else {
        content = h(RepoList, {
          user: boot.user,
          query,
          onQuery: handleQuery,
          t,
          lang,
          onOpen: handleOpenRepo,
          refreshKey,
          onSessionExpired: handleSessionExpired,
        })
      }

      return h('div', { className: 'ghp-root' },
        h(StyleTag),
        boot.authenticated && !boot.loading
          ? h(TopBar, {
            user: boot.user,
            query,
            onQuery: handleQuery,
            onSignOut: handleSignOut,
            t,
          })
          : null,
        h('div', { className: 'ghp-body', ref: bodyRef },
          h(PanelErrorBoundary, { t, onReset: handleBack }, content)))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const locale = ctx.locale
        ctx.effect(() => locale.register('github-panel', 'zh', DICT.zh), 'github-panel: zh dictionary')
        ctx.effect(() => locale.register('github-panel', 'en', DICT.en), 'github-panel: en dictionary')

        ctx.effect(() => {
          const onError = (event) => reportDebug('window-error', {
            message: String((event && event.message) || ''),
            source: String((event && event.filename) || ''),
            line: event && event.lineno,
            column: event && event.colno,
            stack: String((event && event.error && event.error.stack) || ''),
          })
          const onRejection = (event) => {
            const reason = event && event.reason
            reportDebug('unhandled-rejection', {
              reason: String((reason && (reason.stack || reason.message)) || reason || ''),
            })
          }
          window.addEventListener('error', onError)
          window.addEventListener('unhandledrejection', onRejection)
          return () => {
            window.removeEventListener('error', onError)
            window.removeEventListener('unhandledrejection', onRejection)
          }
        }, 'github-panel: browser error reporting')

        const navT = locale.bind('github-panel')

        function Panel() {
          return h(App, { locale })
        }

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'github-panel',
          order: 30,
          label: () => navT('nav.label'),
        }, SidebarIcon))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'github-panel',
        }, Panel))
      },
    }
  },
})
