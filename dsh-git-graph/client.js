window.__ModuleLoader__.load({
  id: '@local/dsh-git-graph',
  factory(require) {
    const React = require('react')
    let Primitives = {}
    try {
      Primitives = require('@deepseek-ai/dsh-client-ui-primitives') ?? {}
    } catch {
      // Optional in headless test harnesses that omit `@deepseek-ai/dsh-client-ui-primitives`.
    }
    const h = React.createElement
    const { Component, Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } = React
    const dshLanguageForPath = typeof Primitives.languageForPath === 'function' ? Primitives.languageForPath : null
    const dshUseCodeHighlighter = typeof Primitives.useCodeHighlighter === 'function' ? Primitives.useCodeHighlighter : null
    const NOOP_HIGHLIGHTER = () => undefined

    const NS = 'git-graph'
    const TAB_ID = '@local/dsh-git-graph'
    const TAB_KIND = 'git-graph'
    const DIFF_TAB_ID = '@local/dsh-git-graph/diff'
    const DIFF_TAB_KIND = 'git-graph-diff'
    const DIFF_ADDRESS_PREFIX = 'dsh-resource://git-graph-diff/v1/'
    const API_ROUTE = '/plugin-git-graph/api'
    const ROW_HEIGHT = 26
    const COL_WIDTH = 14
    const GRAPH_PAD_X = 11
    const PREFS_KEY = 'dsh.git-graph.prefs.v2'

    const DENIAL_MESSAGES = {
      401: 'Authentication is required',
      403: 'Access to Git Graph API was denied',
      503: 'Authentication is unavailable',
    }

    const GRAPH_PALETTE = [
      '#0085d9', // Ocean Blue
      '#d9008f', // Magenta
      '#00a86b', // Emerald
      '#e07b00', // Amber Orange
      '#8f3ce8', // Violet
      '#00a3b8', // Teal Cyan
      '#d9383a', // Crimson
      '#7aa800', // Lime
      '#c458c4', // Orchid
      '#3b6de8', // Cobalt
    ]
    const UNCOMMITTED_COLOR_INDEX = -1
    const UNCOMMITTED_COLOR = '#888e99'

    // -----------------------------------------------------------------------
    // Localization dictionaries (English & Chinese)
    // -----------------------------------------------------------------------

    const DICT = {
      en: {
        'tab.title': 'Git Graph',
        'guide.description': 'Commit graph, branches, diffs, and Git actions for this session workspace',
        'header.button': 'Git Graph',
        'header.open': 'Open Git Graph in the right sidebar',
        'header.close': 'Hide Git Graph',
        'common.refresh': 'Refresh',
        'common.cancel': 'Cancel',
        'common.confirm': 'Confirm',
        'common.close': 'Close',
        'common.copy': 'Copy',
        'common.copied': 'Copied',
        'common.loading': 'Loading…',
        'common.retry': 'Retry',
        'common.all': 'All',
        'common.none': 'None',
        'toolbar.repo': 'Repo',
        'toolbar.branches': 'Branches',
        'toolbar.allBranches': 'Show All',
        'toolbar.filterBranches': 'Filter branches…',
        'toolbar.localBranches': 'Local Branches',
        'toolbar.remoteBranches': 'Remote Branches',
        'toolbar.order': 'Order',
        'toolbar.order.date': 'Date',
        'toolbar.order.author-date': 'Author Date',
        'toolbar.order.topo': 'Topo',
        'toolbar.showRemotes': 'Show Remote Branches',
        'toolbar.showTags': 'Show Tags',
        'toolbar.showStashes': 'Show Stashes',
        'toolbar.search': 'Search commits (Ctrl/⌘+F)',
        'toolbar.fetch': 'Fetch',
        'toolbar.pull': 'Pull',
        'toolbar.push': 'Push',
        'toolbar.settings': 'View settings',
        'settings.graphStyle': 'Graph style',
        'settings.graphStyle.rounded': 'Rounded',
        'settings.graphStyle.angular': 'Angular',
        'settings.dateFormat': 'Date format',
        'settings.dateFormat.relative': 'Relative',
        'settings.dateFormat.datetime': 'Date & Time',
        'settings.detailLayout': 'Details layout',
        'settings.detailLayout.bottom': 'Bottom',
        'settings.detailLayout.right': 'Right',
        'settings.diffMode': 'Diff mode',
        'settings.diffMode.unified': 'Unified',
        'settings.diffMode.split': 'Side-by-Side',
        'search.placeholder': 'Search message, hash, author, or ref…',
        'search.case': 'Match case',
        'search.regex': 'Use regex',
        'search.filter': 'Filter matching rows only',
        'search.matches': '{current} / {total}',
        'search.noMatches': '0 matches',
        'search.prev': 'Previous match',
        'search.next': 'Next match',
        'col.graph': 'Graph',
        'col.description': 'Description',
        'col.date': 'Date',
        'col.author': 'Author',
        'col.commit': 'Commit',
        'row.uncommitted': 'Uncommitted Changes',
        'row.staged': '{count} staged',
        'row.modified': '{count} modified',
        'row.untracked': '{count} untracked',
        'row.conflicts': '{count} conflicts',
        'row.detached': 'HEAD (detached)',
        'row.loadMore': 'Load more commits',
        'row.loadingMore': 'Loading more…',
        'row.compareHint': 'Tip: Ctrl/⌘+Click another commit to compare',
        'state.noWorkspace': 'This session has no working directory.',
        'state.notRepoTitle': 'Not a Git repository',
        'state.notRepoHint': 'No Git repository was found in {cwd}.',
        'state.initRepo': 'Initialize Git Repository',
        'state.emptyRepoTitle': 'No commits yet',
        'state.emptyRepoHint': 'This repository has an unborn branch ({branch}). Make an initial commit from Uncommitted Changes.',
        'state.errorTitle': 'Could not load Git Graph',
        'state.crashTitle': 'Git Graph encountered a rendering error',
        'op.banner': 'Git {operation} in progress',
        'op.merging': 'merge',
        'op.rebasing': 'rebase',
        'op.cherry-picking': 'cherry-pick',
        'op.reverting': 'revert',
        'op.bisecting': 'bisect',
        'op.continue': 'Continue',
        'op.abort': 'Abort',
        'details.commit': 'Commit',
        'details.parents': 'Parents',
        'details.author': 'Author',
        'details.committer': 'Committer',
        'details.files': '{count} files changed',
        'details.filesFilter': 'Filter files…',
        'details.treeView': 'Tree view',
        'details.listView': 'List view',
        'details.openFile': 'Open file in DSH',
        'details.openDiffHint': 'Click a file to open its diff in a new tab',
        'details.noFiles': 'No changed files.',
        'details.selectFile': 'Select a file to inspect its diff',
        'details.comparing': 'Comparing commits',
        'details.swapCompare': 'Swap direction',
        'details.exitCompare': 'Exit compare',
        'diff.unified': 'Unified',
        'diff.split': 'Split',
        'diff.oldSide': 'Original',
        'diff.newSide': 'Modified',
        'diff.badge.staged': 'Staged',
        'diff.badge.working': 'Working',
        'diff.badge.untracked': 'Untracked',
        'diff.invalidTarget': 'Invalid diff target address.',
        'diff.binary': 'Binary file — diff preview unavailable.',
        'diff.empty': 'No textual changes in this file.',
        'diff.truncated': 'Diff output was truncated for performance.',
        'diff.loadFull': 'Load full diff',
        'diff.context': 'Context',
        'diff.context.all': 'Full file',
        'diff.restartForFullContext': 'Full-file context requires restarting DSH once to reload the updated plugin backend.',
        'wt.title': 'Uncommitted Changes',
        'wt.commitPlaceholder': 'Commit message… (Ctrl/⌘+Enter to commit)',
        'wt.amend': 'Amend last commit',
        'wt.commit': 'Commit',
        'wt.stash': 'Stash',
        'wt.stageAll': 'Stage All',
        'wt.unstageAll': 'Unstage All',
        'wt.section.conflicts': 'Merge Conflicts',
        'wt.section.staged': 'Staged Changes',
        'wt.section.unstaged': 'Changes',
        'wt.section.untracked': 'Untracked Files',
        'wt.stage': 'Stage',
        'wt.unstage': 'Unstage',
        'wt.discard': 'Discard',
        'wt.clean': 'Working tree is clean.',
        'menu.checkoutCommit': 'Checkout Commit (Detached)…',
        'menu.createBranch': 'Create Branch…',
        'menu.addTag': 'Add Tag…',
        'menu.cherryPick': 'Cherry Pick Commit…',
        'menu.revert': 'Revert Commit…',
        'menu.mergeInto': 'Merge into Current Branch…',
        'menu.rebaseOnto': 'Rebase Current Branch onto this…',
        'menu.resetHere': 'Reset Current Branch to here…',
        'menu.compareWithHead': 'Compare with HEAD',
        'menu.compareSelect': 'Select for Compare',
        'menu.compareWithSelected': 'Compare with {hash}',
        'menu.copyHash': 'Copy Commit Hash',
        'menu.copySubject': 'Copy Commit Subject',
        'menu.checkoutBranch': 'Checkout Branch',
        'menu.renameBranch': 'Rename Branch…',
        'menu.deleteBranch': 'Delete Branch…',
        'menu.pushBranch': 'Push Branch…',
        'menu.pullBranch': 'Pull Branch…',
        'menu.copyBranchName': 'Copy Branch Name',
        'menu.fetchRemote': 'Fetch Remote',
        'menu.deleteRemoteBranch': 'Delete Remote Branch…',
        'menu.viewTag': 'View Tag Details',
        'menu.pushTag': 'Push Tag…',
        'menu.deleteTag': 'Delete Tag…',
        'menu.copyTagName': 'Copy Tag Name',
        'menu.stashApply': 'Apply Stash…',
        'menu.stashPop': 'Pop Stash…',
        'menu.stashDrop': 'Drop Stash…',
        'menu.stashBranch': 'Create Branch from Stash…',
        'dialog.createBranch.title': 'Create Branch',
        'dialog.createBranch.name': 'Branch name',
        'dialog.createBranch.checkout': 'Checkout immediately',
        'dialog.renameBranch.title': 'Rename Branch',
        'dialog.renameBranch.newName': 'New branch name',
        'dialog.deleteBranch.title': 'Delete Branch',
        'dialog.deleteBranch.body': 'Delete local branch "{name}"?',
        'dialog.deleteBranch.force': 'Force delete (-D, even if not fully merged)',
        'dialog.deleteRemoteBranch.title': 'Delete Remote Branch',
        'dialog.deleteRemoteBranch.body': 'Permanently delete remote branch "{name}" on "{remote}"?',
        'dialog.merge.title': 'Merge into Current Branch',
        'dialog.merge.body': 'Merge "{target}" into "{current}"?',
        'dialog.merge.noFf': 'Create a new commit even if fast-forward is possible (--no-ff)',
        'dialog.merge.squash': 'Squash commits (--squash)',
        'dialog.merge.noCommit': 'Do not commit automatically (--no-commit)',
        'dialog.rebase.title': 'Rebase Current Branch',
        'dialog.rebase.body': 'Rebase "{current}" onto "{target}"?',
        'dialog.cherryPick.title': 'Cherry Pick Commit',
        'dialog.cherryPick.body': 'Apply commit {hash} onto the current branch?',
        'dialog.cherryPick.noCommit': 'Do not commit automatically (--no-commit)',
        'dialog.cherryPick.recordOrigin': 'Append cherry-pick source hash (-x)',
        'dialog.cherryPick.mainline': 'Mainline parent (for merge commits)',
        'dialog.revert.title': 'Revert Commit',
        'dialog.revert.body': 'Create a new commit that reverts {hash}?',
        'dialog.reset.title': 'Reset Current Branch',
        'dialog.reset.body': 'Reset "{current}" to {hash}:',
        'dialog.reset.soft': 'Soft — Keep all changes staged',
        'dialog.reset.mixed': 'Mixed — Keep changes in working directory (unstaged)',
        'dialog.reset.hard': 'Hard — Discard ALL working directory and index changes',
        'dialog.addTag.title': 'Add Tag',
        'dialog.addTag.name': 'Tag name',
        'dialog.addTag.message': 'Annotation message (leave blank for lightweight tag)',
        'dialog.addTag.push': 'Push tag to remote',
        'dialog.deleteTag.title': 'Delete Tag',
        'dialog.deleteTag.body': 'Delete tag "{name}"?',
        'dialog.deleteTag.remote': 'Also delete from remote',
        'dialog.tagDetails.title': 'Tag Details',
        'dialog.tagDetails.lightweight': 'Lightweight tag (no annotation message)',
        'dialog.push.title': 'Push',
        'dialog.push.remote': 'Remote',
        'dialog.push.branch': 'Branch',
        'dialog.push.setUpstream': 'Set upstream tracking (-u)',
        'dialog.push.forceWithLease': 'Force with lease (--force-with-lease)',
        'dialog.pull.title': 'Pull',
        'dialog.pull.rebase': 'Rebase instead of merge (--rebase)',
        'dialog.stashCreate.title': 'Stash Changes',
        'dialog.stashCreate.message': 'Stash message (optional)',
        'dialog.stashCreate.untracked': 'Include untracked files (-u)',
        'dialog.stashApply.title': 'Apply Stash',
        'dialog.stashPop.title': 'Pop Stash',
        'dialog.stashApply.index': 'Reinstate index (--index)',
        'dialog.stashDrop.title': 'Drop Stash',
        'dialog.stashDrop.body': 'Permanently drop {selector}?',
        'dialog.stashBranch.title': 'Create Branch from Stash',
        'dialog.discard.title': 'Discard Changes',
        'dialog.discard.body': 'Discard changes to "{path}"? This cannot be undone.',
        'dialog.discard.untrackedBody': 'Permanently delete untracked file "{path}"?',
        'dialog.checkoutCommit.title': 'Checkout Commit',
        'dialog.checkoutCommit.body': 'Checkout {hash} in detached HEAD state?',
        'toast.done': '{action} completed',
        'toast.copied': 'Copied {text}',
        'time.now': 'just now',
        'time.minutes': '{count}m ago',
        'time.hours': '{count}h ago',
        'time.days': '{count}d ago',
        'time.months': '{count}mo ago',
        'time.years': '{count}y ago',
      },
      zh: {
        'tab.title': 'Git Graph',
        'guide.description': '查看当前会话工作目录的 Git 提交图、分支、Diff 并执行 Git 操作',
        'header.button': 'Git Graph',
        'header.open': '在右侧栏打开 Git Graph',
        'header.close': '收起 Git Graph',
        'common.refresh': '刷新',
        'common.cancel': '取消',
        'common.confirm': '确认',
        'common.close': '关闭',
        'common.copy': '复制',
        'common.copied': '已复制',
        'common.loading': '加载中…',
        'common.retry': '重试',
        'common.all': '全部',
        'common.none': '无',
        'toolbar.repo': '仓库',
        'toolbar.branches': '分支',
        'toolbar.allBranches': '显示全部',
        'toolbar.filterBranches': '筛选分支…',
        'toolbar.localBranches': '本地分支',
        'toolbar.remoteBranches': '远程分支',
        'toolbar.order': '排序',
        'toolbar.order.date': '提交时间',
        'toolbar.order.author-date': '作者时间',
        'toolbar.order.topo': '拓扑顺序',
        'toolbar.showRemotes': '显示远程分支',
        'toolbar.showTags': '显示标签',
        'toolbar.showStashes': '显示储藏 (Stash)',
        'toolbar.search': '搜索提交 (Ctrl/⌘+F)',
        'toolbar.fetch': '拉取远程 (Fetch)',
        'toolbar.pull': '拉取 (Pull)',
        'toolbar.push': '推送 (Push)',
        'toolbar.settings': '视图设置',
        'settings.graphStyle': '图线样式',
        'settings.graphStyle.rounded': '圆滑曲线',
        'settings.graphStyle.angular': '折线',
        'settings.dateFormat': '时间格式',
        'settings.dateFormat.relative': '相对时间',
        'settings.dateFormat.datetime': '日期时间',
        'settings.detailLayout': '详情布局',
        'settings.detailLayout.bottom': '底部展开',
        'settings.detailLayout.right': '右侧分栏',
        'settings.diffMode': 'Diff 模式',
        'settings.diffMode.unified': '单栏 (Unified)',
        'settings.diffMode.split': '分栏 (Side-by-Side)',
        'search.placeholder': '搜索提交信息、哈希、作者或分支标签…',
        'search.case': '区分大小写',
        'search.regex': '正则表达式',
        'search.filter': '仅显示匹配行',
        'search.matches': '{current} / {total}',
        'search.noMatches': '无匹配',
        'search.prev': '上一条匹配',
        'search.next': '下一条匹配',
        'col.graph': '提交图',
        'col.description': '描述',
        'col.date': '日期',
        'col.author': '作者',
        'col.commit': '提交',
        'row.uncommitted': '未提交的更改',
        'row.staged': '{count} 已暂存',
        'row.modified': '{count} 已修改',
        'row.untracked': '{count} 未跟踪',
        'row.conflicts': '{count} 冲突',
        'row.detached': 'HEAD（游离）',
        'row.loadMore': '加载更多提交',
        'row.loadingMore': '正在加载…',
        'row.compareHint': '提示：按住 Ctrl/⌘ 点击另一条提交即可对比',
        'state.noWorkspace': '当前会话没有关联工作目录。',
        'state.notRepoTitle': '当前目录不是 Git 仓库',
        'state.notRepoHint': '在 {cwd} 中未检测到 Git 仓库。',
        'state.initRepo': '初始化 Git 仓库',
        'state.emptyRepoTitle': '暂无提交记录',
        'state.emptyRepoHint': '当前仓库处于初始分支（{branch}），还没有任何提交。可在「未提交的更改」中创建首次提交。',
        'state.errorTitle': '无法加载 Git Graph',
        'state.crashTitle': 'Git Graph 渲染出错',
        'op.banner': '正在进行 Git {operation}',
        'op.merging': '合并 (Merge)',
        'op.rebasing': '变基 (Rebase)',
        'op.cherry-picking': '拣选 (Cherry-Pick)',
        'op.reverting': '回滚 (Revert)',
        'op.bisecting': '二分查找 (Bisect)',
        'op.continue': '继续',
        'op.abort': '中止',
        'details.commit': '提交',
        'details.parents': '父提交',
        'details.author': '作者',
        'details.committer': '提交者',
        'details.files': '{count} 个文件变更',
        'details.filesFilter': '筛选文件…',
        'details.treeView': '树形视图',
        'details.listView': '列表视图',
        'details.openFile': '在 DSH 中打开文件',
        'details.openDiffHint': '点击文件在独立标签页打开左右分屏 Diff',
        'details.noFiles': '没有文件变更。',
        'details.selectFile': '点击左侧文件查看 Diff',
        'details.comparing': '对比两次提交',
        'details.swapCompare': '交换对比方向',
        'details.exitCompare': '退出对比',
        'diff.unified': '单栏',
        'diff.split': '分栏',
        'diff.oldSide': '修改前',
        'diff.newSide': '修改后',
        'diff.badge.staged': '已暂存',
        'diff.badge.working': '工作区',
        'diff.badge.untracked': '未跟踪',
        'diff.invalidTarget': '无效的 Diff 地址。',
        'diff.binary': '二进制文件，无法预览文本差异。',
        'diff.empty': '该文件无文本变更。',
        'diff.truncated': '差异内容过大，已截断显示。',
        'diff.loadFull': '加载完整 Diff',
        'diff.context': '上下文',
        'diff.context.all': '全量',
        'diff.restartForFullContext': '全量文件上下文需要重启一次 DSH 以加载更新后的插件后端。',
        'wt.title': '未提交的更改',
        'wt.commitPlaceholder': '输入提交说明…（Ctrl/⌘+Enter 提交）',
        'wt.amend': '修改上次提交 (Amend)',
        'wt.commit': '提交',
        'wt.stash': '储藏 (Stash)',
        'wt.stageAll': '全部暂存',
        'wt.unstageAll': '全部取消暂存',
        'wt.section.conflicts': '合并冲突',
        'wt.section.staged': '已暂存的更改',
        'wt.section.unstaged': '更改',
        'wt.section.untracked': '未跟踪的文件',
        'wt.stage': '暂存',
        'wt.unstage': '取消暂存',
        'wt.discard': '放弃更改',
        'wt.clean': '工作区干净，没有未提交的更改。',
        'menu.checkoutCommit': '检出此提交（游离 HEAD）…',
        'menu.createBranch': '在此创建分支…',
        'menu.addTag': '添加标签…',
        'menu.cherryPick': '拣选提交 (Cherry Pick)…',
        'menu.revert': '回滚此提交 (Revert)…',
        'menu.mergeInto': '合并到当前分支…',
        'menu.rebaseOnto': '将当前分支变基到此提交…',
        'menu.resetHere': '重置当前分支到此提交…',
        'menu.compareWithHead': '与 HEAD 对比',
        'menu.compareSelect': '选为对比基准',
        'menu.compareWithSelected': '与 {hash} 对比',
        'menu.copyHash': '复制提交哈希',
        'menu.copySubject': '复制提交标题',
        'menu.checkoutBranch': '检出分支',
        'menu.renameBranch': '重命名分支…',
        'menu.deleteBranch': '删除分支…',
        'menu.pushBranch': '推送分支…',
        'menu.pullBranch': '拉取分支…',
        'menu.copyBranchName': '复制分支名',
        'menu.fetchRemote': 'Fetch 此远程',
        'menu.deleteRemoteBranch': '删除远程分支…',
        'menu.viewTag': '查看标签详情',
        'menu.pushTag': '推送标签…',
        'menu.deleteTag': '删除标签…',
        'menu.copyTagName': '复制标签名',
        'menu.stashApply': '应用储藏 (Apply)…',
        'menu.stashPop': '弹出储藏 (Pop)…',
        'menu.stashDrop': '删除储藏 (Drop)…',
        'menu.stashBranch': '从储藏创建分支…',
        'dialog.createBranch.title': '创建分支',
        'dialog.createBranch.name': '分支名称',
        'dialog.createBranch.checkout': '创建后立即检出',
        'dialog.renameBranch.title': '重命名分支',
        'dialog.renameBranch.newName': '新分支名称',
        'dialog.deleteBranch.title': '删除分支',
        'dialog.deleteBranch.body': '确定删除本地分支「{name}」？',
        'dialog.deleteBranch.force': '强制删除（-D，即使尚未完全合并）',
        'dialog.deleteRemoteBranch.title': '删除远程分支',
        'dialog.deleteRemoteBranch.body': '确定永久删除远程「{remote}」上的分支「{name}」？',
        'dialog.merge.title': '合并到当前分支',
        'dialog.merge.body': '将「{target}」合并到「{current}」？',
        'dialog.merge.noFf': '即使可以快进也创建新的合并提交 (--no-ff)',
        'dialog.merge.squash': '压缩提交 (--squash)',
        'dialog.merge.noCommit': '合并但不自动提交 (--no-commit)',
        'dialog.rebase.title': '变基当前分支',
        'dialog.rebase.body': '确定将「{current}」变基到「{target}」之上？',
        'dialog.cherryPick.title': '拣选提交 (Cherry Pick)',
        'dialog.cherryPick.body': '将提交 {hash} 应用到当前分支？',
        'dialog.cherryPick.noCommit': '应用更改但不自动提交 (--no-commit)',
        'dialog.cherryPick.recordOrigin': '在提交信息中附带来源哈希 (-x)',
        'dialog.cherryPick.mainline': '主线父提交编号（合并提交必填）',
        'dialog.revert.title': '回滚提交 (Revert)',
        'dialog.revert.body': '确定创建一条新提交以撤销 {hash} 的更改？',
        'dialog.reset.title': '重置当前分支 (Reset)',
        'dialog.reset.body': '将分支「{current}」重置到 {hash}：',
        'dialog.reset.soft': 'Soft — 保留所有更改在暂存区',
        'dialog.reset.mixed': 'Mixed — 保留更改在工作区（取消暂存）',
        'dialog.reset.hard': 'Hard — 彻底丢弃工作区与暂存区的所有更改',
        'dialog.addTag.title': '添加标签',
        'dialog.addTag.name': '标签名称',
        'dialog.addTag.message': '附注说明（留空则创建轻量标签）',
        'dialog.addTag.push': '同时推送到远程',
        'dialog.deleteTag.title': '删除标签',
        'dialog.deleteTag.body': '确定删除标签「{name}」？',
        'dialog.deleteTag.remote': '同时从远程删除',
        'dialog.tagDetails.title': '标签详情',
        'dialog.tagDetails.lightweight': '轻量标签（无附注信息）',
        'dialog.push.title': '推送 (Push)',
        'dialog.push.remote': '远程仓库',
        'dialog.push.branch': '分支',
        'dialog.push.setUpstream': '设置上游跟踪 (-u)',
        'dialog.push.forceWithLease': '安全强推 (--force-with-lease)',
        'dialog.pull.title': '拉取 (Pull)',
        'dialog.pull.rebase': '使用变基拉取 (--rebase)',
        'dialog.stashCreate.title': '储藏更改 (Stash)',
        'dialog.stashCreate.message': '储藏备注（可选）',
        'dialog.stashCreate.untracked': '包含未跟踪的文件 (-u)',
        'dialog.stashApply.title': '应用储藏 (Apply)',
        'dialog.stashPop.title': '弹出储藏 (Pop)',
        'dialog.stashApply.index': '恢复暂存区状态 (--index)',
        'dialog.stashDrop.title': '删除储藏 (Drop)',
        'dialog.stashDrop.body': '确定永久删除 {selector}？',
        'dialog.stashBranch.title': '从储藏创建分支',
        'dialog.discard.title': '放弃更改',
        'dialog.discard.body': '确定放弃「{path}」的未提交更改？此操作无法撤销。',
        'dialog.discard.untrackedBody': '确定永久删除未跟踪文件「{path}」？',
        'dialog.checkoutCommit.title': '检出提交',
        'dialog.checkoutCommit.body': '确定以游离 HEAD 状态检出 {hash}？',
        'toast.done': '{action}已完成',
        'toast.copied': '已复制 {text}',
        'time.now': '刚刚',
        'time.minutes': '{count} 分钟前',
        'time.hours': '{count} 小时前',
        'time.days': '{count} 天前',
        'time.months': '{count} 个月前',
        'time.years': '{count} 年前',
      },
    }

    // -----------------------------------------------------------------------
    // Shared lightweight status cache (for tab title & session header badge)
    // -----------------------------------------------------------------------

    let sharedMeta = { byCwd: {}, dockError: null, dockTick: 0 }
    const sharedListeners = new Set()

    function publishMeta(updater) {
      sharedMeta = typeof updater === 'function' ? updater(sharedMeta) : { ...sharedMeta, ...updater }
      for (const listener of [...sharedListeners]) listener()
    }

    function subscribeMeta(listener) {
      sharedListeners.add(listener)
      return () => { sharedListeners.delete(listener) }
    }

    function useSharedMeta() {
      return useSyncExternalStore(subscribeMeta, () => sharedMeta, () => sharedMeta)
    }

    function setCwdSummary(cwd, summary) {
      if (!cwd) return
      publishMeta(prev => ({
        ...prev,
        byCwd: { ...prev.byCwd, [cwd]: summary },
      }))
    }

    // -----------------------------------------------------------------------
    // Preferences persisted in localStorage & shared across Graph + Diff tabs
    // -----------------------------------------------------------------------

    const DETAIL_HEIGHT_MIN_RATIO = 1 / 5
    const DETAIL_HEIGHT_MAX_RATIO = 2 / 3
    const DETAIL_HEIGHT_DEFAULT_RATIO = 0.36

    function clampDetailHeightRatio(v) {
      if (!Number.isFinite(v)) return DETAIL_HEIGHT_DEFAULT_RATIO
      return Math.min(DETAIL_HEIGHT_MAX_RATIO, Math.max(DETAIL_HEIGHT_MIN_RATIO, v))
    }

    const DEFAULT_PREFS = {
      graphStyle: 'rounded', // 'rounded' | 'angular'
      dateFormat: 'relative', // 'relative' | 'datetime'
      detailSplitRatio: 45, // percentage width of left commit-message pane in inline details
      detailHeightRatio: DETAIL_HEIGHT_DEFAULT_RATIO, // fraction of page height (1/5 .. 2/3)
      diffMode: 'split', // 'split' (default side-by-side) | 'unified'
      fileView: 'tree', // 'tree' | 'list'
      showRemoteBranches: true,
      showTags: true,
      showStashes: true,
      order: 'date', // 'date' | 'author-date' | 'topo'
    }

    function loadPrefs() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_PREFS }
        const raw = window.localStorage.getItem(PREFS_KEY)
        if (!raw) return { ...DEFAULT_PREFS }
        const parsed = JSON.parse(raw)
        return { ...DEFAULT_PREFS, ...(parsed && typeof parsed === 'object' ? parsed : {}) }
      } catch {
        return { ...DEFAULT_PREFS }
      }
    }

    function savePrefs(prefs) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
        }
      } catch {
        // Ignore storage quota or private-mode failures.
      }
    }

    let sharedPrefs = null
    const prefsListeners = new Set()

    function getSharedPrefs() {
      if (sharedPrefs === null) sharedPrefs = loadPrefs()
      return sharedPrefs
    }

    function updateSharedPrefs(patch) {
      sharedPrefs = { ...getSharedPrefs(), ...patch }
      savePrefs(sharedPrefs)
      for (const listener of [...prefsListeners]) listener()
    }

    function subscribePrefs(listener) {
      prefsListeners.add(listener)
      return () => { prefsListeners.delete(listener) }
    }

    function useSharedPrefs() {
      return useSyncExternalStore(subscribePrefs, getSharedPrefs, getSharedPrefs)
    }

    // -----------------------------------------------------------------------
    // Bounded in-memory view caches (preserve state across tab switches/remounts)
    // -----------------------------------------------------------------------

    const graphViewCache = new Map()
    const diffViewCache = new Map()
    const diffTabPrefsCache = new Map()
    const MAX_HIGHLIGHT_LINES = 5000

    function setBoundedCache(map, key, value, maxSize) {
      if (map.has(key)) map.delete(key)
      map.set(key, value)
      while (map.size > maxSize) {
        const oldest = map.keys().next().value
        map.delete(oldest)
      }
    }

    function buildGraphQueryKey(repoPath, prefs, branches) {
      return JSON.stringify({
        repoPath,
        order: prefs.order,
        showRemoteBranches: prefs.showRemoteBranches,
        showTags: prefs.showTags,
        showStashes: prefs.showStashes,
        branches: Array.isArray(branches) ? branches : [],
      })
    }

    function diffCacheKey(address, contextLines, full) {
      return `${address}::${String(contextLines)}::${full ? '1' : '0'}`
    }

    function normalizeRepoKey(repoPath) {
      if (typeof repoPath !== 'string' || repoPath === '') return ''
      const trimmed = repoPath.replace(/[\\/]+$/, '')
      return trimmed === '' ? '/' : trimmed
    }

    function deleteDiffCacheForAddress(address) {
      if (!address) return
      const prefix = `${address}::`
      for (const key of [...diffViewCache.keys()]) {
        if (key.startsWith(prefix)) diffViewCache.delete(key)
      }
    }

    function deleteWorkingDiffCache(repoPath = null) {
      const targetRepo = repoPath ? normalizeRepoKey(repoPath) : ''
      const workingPrefix = `${DIFF_ADDRESS_PREFIX}working/`
      for (const key of [...diffViewCache.keys()]) {
        if (!key.startsWith(workingPrefix)) continue
        if (!targetRepo) {
          diffViewCache.delete(key)
          continue
        }
        const sepIdx = key.indexOf('::')
        const addr = sepIdx >= 0 ? key.slice(0, sepIdx) : key
        const parsed = parseDiffAddress(addr)
        if (!parsed || normalizeRepoKey(parsed.repoPath) === targetRepo) {
          diffViewCache.delete(key)
        }
      }
    }

    // Pub/sub invalidation bus so Git Graph refresh, working-tree actions, and
    // re-clicking uncommitted files immediately reload open working-tree Diff tabs.
    const workingDiffListeners = new Set()

    function subscribeWorkingDiffInvalidation(listener) {
      workingDiffListeners.add(listener)
      return () => { workingDiffListeners.delete(listener) }
    }

    function invalidateWorkingDiffs({ repoPath = null, address = null } = {}) {
      if (address) {
        deleteDiffCacheForAddress(address)
      } else {
        deleteWorkingDiffCache(repoPath)
      }
      const event = {
        repoPath: repoPath ? normalizeRepoKey(repoPath) : null,
        address: address || null,
      }
      for (const listener of [...workingDiffListeners]) listener(event)
    }

    // -----------------------------------------------------------------------
    // Independent Diff tab resource-address codec
    // Format: dsh-resource://git-graph-diff/v1/<mode>/<spec1>/<spec2>/<repo>/<file>/<old>
    // -----------------------------------------------------------------------

    function fileBaseName(filePath) {
      const normalized = String(filePath || '').replace(/\\/g, '/')
      const slash = normalized.lastIndexOf('/')
      return slash >= 0 ? normalized.slice(slash + 1) : normalized
    }

    function diffAddress(spec) {
      const repoEnc = encodeURIComponent(spec.repoPath)
      const fileEnc = encodeURIComponent(spec.filePath)
      const oldEnc = spec.oldPath ? `r:${encodeURIComponent(spec.oldPath)}` : 'none'
      if (spec.mode === 'working') {
        return `${DIFF_ADDRESS_PREFIX}working/${encodeURIComponent(spec.working)}/worktree/${repoEnc}/${fileEnc}/${oldEnc}`
      }
      if (spec.mode === 'compare') {
        return `${DIFF_ADDRESS_PREFIX}compare/${encodeURIComponent(spec.fromHash)}/${encodeURIComponent(spec.toHash)}/${repoEnc}/${fileEnc}/${oldEnc}`
      }
      const stashFlag = spec.isStash === true ? 'stash' : 'commit'
      return `${DIFF_ADDRESS_PREFIX}commit/${encodeURIComponent(spec.hash)}/${stashFlag}/${repoEnc}/${fileEnc}/${oldEnc}`
    }

    function parseDiffAddress(address) {
      if (typeof address !== 'string' || !address.startsWith(DIFF_ADDRESS_PREFIX)) return undefined
      const parts = address.slice(DIFF_ADDRESS_PREFIX.length).split('/')
      if (parts.length !== 6) return undefined
      try {
        const [mode, spec1Raw, spec2Raw, repoRaw, fileRaw, oldRaw] = parts
        const repoPath = decodeURIComponent(repoRaw)
        const filePath = decodeURIComponent(fileRaw)
        if (!repoPath || !filePath) return undefined
        const oldPath = oldRaw.startsWith('r:') ? decodeURIComponent(oldRaw.slice(2)) : null
        if (mode === 'commit') {
          const hash = decodeURIComponent(spec1Raw)
          if (!hash) return undefined
          return { mode: 'commit', hash, isStash: spec2Raw === 'stash', repoPath, filePath, oldPath }
        }
        if (mode === 'compare') {
          const fromHash = decodeURIComponent(spec1Raw)
          const toHash = decodeURIComponent(spec2Raw)
          if (!fromHash || !toHash) return undefined
          return { mode: 'compare', fromHash, toHash, repoPath, filePath, oldPath }
        }
        if (mode === 'working') {
          const working = decodeURIComponent(spec1Raw)
          if (working !== 'staged' && working !== 'unstaged' && working !== 'untracked') return undefined
          return { mode: 'working', working, repoPath, filePath, oldPath }
        }
        return undefined
      } catch {
        return undefined
      }
    }

    function diffContextBadge(target, t) {
      if (!target) return ''
      if (target.mode === 'compare') {
        return `${target.fromHash.slice(0, 7)}→${target.toHash.slice(0, 7)}`
      }
      if (target.mode === 'working') {
        if (target.working === 'staged') return t('diff.badge.staged')
        if (target.working === 'untracked') return t('diff.badge.untracked')
        return t('diff.badge.working')
      }
      return target.isStash ? `stash ${target.hash.slice(0, 7)}` : target.hash.slice(0, 7)
    }

    function diffTabTitleText(target, t) {
      if (!target) return t('tab.title')
      const base = fileBaseName(target.filePath)
      const badge = diffContextBadge(target, t)
      return badge ? `${base} (${badge})` : base
    }

    // -----------------------------------------------------------------------
    // API client & helpers
    // -----------------------------------------------------------------------

    async function api(body, signal) {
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
      if (!payload || typeof payload !== 'object' || payload.ok !== true) {
        const message = payload && typeof payload.message === 'string'
          ? payload.message
          : (DENIAL_MESSAGES[response.status] ?? `HTTP ${response.status}`)
        const error = new Error(message)
        error.status = response.status
        error.code = payload?.code ?? 'http-error'
        throw error
      }
      return payload.value
    }

    const NO_SESSIONS_HOOK = () => undefined

    /** Read session's active working directory (projected workingDirectory first, else header cwd). */
    function selectSessionDirectory(state, sessionId) {
      if (!state || !sessionId) return undefined
      const p1 = state.projectionsBySession?.[sessionId]?.values?.workingDirectory
      if (typeof p1 === 'string' && p1 !== '') return p1
      const p2 = state.byId?.[sessionId]?.projectionValues?.workingDirectory
      if (typeof p2 === 'string' && p2 !== '') return p2
      const cwd = state.byId?.[sessionId]?.cwd
      return typeof cwd === 'string' && cwd !== '' ? cwd : undefined
    }

    function useSessionCwd(useSessions, sessionId) {
      const hook = typeof useSessions === 'function' ? useSessions : NO_SESSIONS_HOOK
      return hook(snapshot => selectSessionDirectory(snapshot, sessionId))
    }

    /** Encode `dsh-resource://file/session/<sessionId>/<path>` matching DSH's file-address grammar. */
    function sessionFileAddress(sessionId, filePath) {
      const encodeSeg = seg => encodeURIComponent(seg).replace(/%3A/gi, ':')
      const normalized = String(filePath).replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')
      return `dsh-resource://file/session/${encodeSeg(sessionId)}/${normalized.split('/').map(encodeSeg).join('/')}`
    }

    function joinRepoFile(repoPath, relPath) {
      const base = String(repoPath).replace(/[\\/]+$/, '')
      const rel = String(relPath).replace(/^[\\/]+/, '')
      return `${base}/${rel}`
    }

    function copyToClipboard(text) {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          return navigator.clipboard.writeText(text).then(() => true, () => fallbackCopy(text))
        }
      } catch {
        // fall through
      }
      return Promise.resolve(fallbackCopy(text))
    }

    function fallbackCopy(text) {
      try {
        if (typeof document === 'undefined') return false
        const ta = document.createElement('textarea')
        ta.value = text
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        const ok = document.execCommand('copy')
        ta.remove()
        return ok
      } catch {
        return false
      }
    }

    function formatDate(t, unixSeconds, mode) {
      if (!unixSeconds || unixSeconds <= 0) return '—'
      const date = new Date(unixSeconds * 1000)
      if (mode === 'datetime') {
        const y = date.getFullYear()
        const m = String(date.getMonth() + 1).padStart(2, '0')
        const d = String(date.getDate()).padStart(2, '0')
        const hh = String(date.getHours()).padStart(2, '0')
        const mm = String(date.getMinutes()).padStart(2, '0')
        return `${y}-${m}-${d} ${hh}:${mm}`
      }
      const deltaSec = Math.max(0, Math.floor(Date.now() / 1000) - unixSeconds)
      if (deltaSec < 60) return t('time.now')
      const minutes = Math.floor(deltaSec / 60)
      if (minutes < 60) return t('time.minutes', { count: minutes })
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return t('time.hours', { count: hours })
      const days = Math.floor(hours / 24)
      if (days < 30) return t('time.days', { count: days })
      const months = Math.floor(days / 30)
      if (months < 12) return t('time.months', { count: months })
      return t('time.years', { count: Math.floor(days / 365) })
    }

    function formatFullDate(unixSeconds) {
      if (!unixSeconds || unixSeconds <= 0) return ''
      try {
        return new Date(unixSeconds * 1000).toLocaleString()
      } catch {
        return new Date(unixSeconds * 1000).toISOString()
      }
    }

    function fill(template, vars) {
      return String(template).replace(/\{(\w+)\}/g, (match, key) => (vars[key] === undefined ? match : String(vars[key])))
    }

    // -----------------------------------------------------------------------
    // Pure DAG lane layout algorithm (mirrors lib/graph-layout.js)
    // -----------------------------------------------------------------------

    function laneColor(colorIndex) {
      if (colorIndex === UNCOMMITTED_COLOR_INDEX || typeof colorIndex !== 'number' || colorIndex < 0) {
        return UNCOMMITTED_COLOR
      }
      return GRAPH_PALETTE[colorIndex % GRAPH_PALETTE.length]
    }

    function firstFreeLane(lanes, minIndex = 0) {
      for (let i = minIndex; i < lanes.length; i += 1) {
        if (lanes[i] === null) return i
      }
      return lanes.length
    }

    function computeGraphLayout(commits, headHash) {
      let lanes = []
      let colorCursor = 0
      let maxCols = 1
      const rows = []

      const nextColor = (avoidColor = -99) => {
        let idx = colorCursor % GRAPH_PALETTE.length
        colorCursor += 1
        if (idx === avoidColor) {
          idx = colorCursor % GRAPH_PALETTE.length
          colorCursor += 1
        }
        return idx
      }

      for (let rowIndex = 0; rowIndex < commits.length; rowIndex += 1) {
        const commit = commits[rowIndex]
        const isUncommitted = commit.isUncommitted === true
        const isStash = commit.isStash === true
        const isHead = !isUncommitted && !isStash && headHash !== null && commit.hash === headHash

        const rawParents = Array.isArray(commit.parents) ? commit.parents : []
        const parents = []
        for (const p of rawParents) {
          if (typeof p === 'string' && p !== '' && !parents.includes(p)) parents.push(p)
        }
        const isMerge = !isUncommitted && !isStash && parents.length > 1

        const inLanes = lanes
        const matchingCols = []
        for (let col = 0; col < inLanes.length; col += 1) {
          if (inLanes[col] !== null && inLanes[col].hash === commit.hash) matchingCols.push(col)
        }

        const passThrough = []
        const topEdges = []
        const bottomEdges = []

        let nodeCol
        let nodeColor

        if (matchingCols.length > 0) {
          nodeCol = matchingCols[0]
          const primaryIncoming = inLanes[nodeCol]
          if (primaryIncoming.dashed && !isUncommitted) {
            const solidMatch = matchingCols.find(col => !inLanes[col].dashed)
            nodeColor = solidMatch !== undefined ? inLanes[solidMatch].colorIndex : nextColor()
          } else {
            nodeColor = primaryIncoming.colorIndex
          }
          for (const col of matchingCols) {
            const lane = inLanes[col]
            topEdges.push({ fromCol: col, toCol: nodeCol, colorIndex: lane.colorIndex, dashed: lane.dashed === true })
          }
        } else {
          nodeCol = firstFreeLane(inLanes, 0)
          nodeColor = isUncommitted ? UNCOMMITTED_COLOR_INDEX : nextColor()
        }

        const matchSet = new Set(matchingCols)
        const outLanes = inLanes.map((lane, col) => {
          if (lane === null || matchSet.has(col)) return null
          passThrough.push({ col, colorIndex: lane.colorIndex, dashed: lane.dashed === true })
          return lane
        })
        while (outLanes.length <= nodeCol) outLanes.push(null)

        if (parents.length > 0) {
          const p0 = parents[0]
          const existingP0 = outLanes.findIndex(lane => lane !== null && !lane.dashed && lane.hash === p0)
          if (existingP0 >= 0 && existingP0 < nodeCol && !isUncommitted) {
            bottomEdges.push({ fromCol: nodeCol, toCol: existingP0, colorIndex: nodeColor, dashed: false })
          } else {
            outLanes[nodeCol] = { hash: p0, colorIndex: nodeColor, dashed: isUncommitted }
            bottomEdges.push({ fromCol: nodeCol, toCol: nodeCol, colorIndex: nodeColor, dashed: isUncommitted })
          }

          for (let m = 1; m < parents.length; m += 1) {
            const pm = parents[m]
            const existingCol = outLanes.findIndex(lane => lane !== null && !lane.dashed && lane.hash === pm)
            if (existingCol >= 0) {
              bottomEdges.push({ fromCol: nodeCol, toCol: existingCol, colorIndex: outLanes[existingCol].colorIndex, dashed: false })
            } else {
              const newCol = firstFreeLane(outLanes, 0)
              const branchColor = nextColor(nodeColor)
              while (outLanes.length <= newCol) outLanes.push(null)
              outLanes[newCol] = { hash: pm, colorIndex: branchColor, dashed: false }
              bottomEdges.push({ fromCol: nodeCol, toCol: newCol, colorIndex: branchColor, dashed: false })
            }
          }
        }

        while (outLanes.length > 0 && outLanes[outLanes.length - 1] === null) outLanes.pop()
        const rowCols = Math.max(nodeCol + 1, inLanes.length, outLanes.length)
        if (rowCols > maxCols) maxCols = rowCols

        const outgoingRails = outLanes
          .map((lane, col) => (lane ? { col, colorIndex: lane.colorIndex, dashed: lane.dashed === true } : null))
          .filter(Boolean)

        rows.push({
          hash: commit.hash,
          col: nodeCol,
          colorIndex: nodeColor,
          isHead,
          isMerge,
          isStash,
          isUncommitted,
          passThrough,
          topEdges,
          bottomEdges,
          outgoingRails,
        })
        lanes = outLanes
      }

      return { rows, maxCols }
    }

    /** Combine local branch pills with matching remote tracking pills on the same commit (VS Code Git Graph style). */
    function groupCommitRefs(refs, isDetachedHead) {
      const list = Array.isArray(refs) ? refs : []
      const locals = list.filter(r => r.type === 'head')
      const remotes = list.filter(r => r.type === 'remote')
      const tags = list.filter(r => r.type === 'tag')
      const stashes = list.filter(r => r.type === 'stash')

      const consumedRemotes = new Set()
      const groupedBranches = []

      // Put current branch first.
      const orderedLocals = [...locals].sort((a, b) => (a.current === b.current ? a.name.localeCompare(b.name) : a.current ? -1 : 1))
      for (const local of orderedLocals) {
        const matchedRemotes = []
        for (const rem of remotes) {
          if (consumedRemotes.has(rem.name)) continue
          if (rem.branchName === local.name || local.upstream === rem.name) {
            matchedRemotes.push(rem)
            consumedRemotes.add(rem.name)
          }
        }
        groupedBranches.push({ kind: 'local', ref: local, remotes: matchedRemotes })
      }
      for (const rem of remotes) {
        if (!consumedRemotes.has(rem.name)) {
          groupedBranches.push({ kind: 'remote', ref: rem })
        }
      }

      return {
        detached: isDetachedHead,
        branches: groupedBranches,
        tags,
        stashes,
      }
    }

    /** Fast inline character prefix/suffix highlight between a deleted and an added line. */
    function computeInlineDiff(oldStr, newStr) {
      if (oldStr === newStr || oldStr.length > 2000 || newStr.length > 2000) {
        return { oldParts: [{ text: oldStr, changed: false }], newParts: [{ text: newStr, changed: false }] }
      }
      let start = 0
      const minLen = Math.min(oldStr.length, newStr.length)
      while (start < minLen && oldStr[start] === newStr[start]) start += 1
      let oldEnd = oldStr.length
      let newEnd = newStr.length
      while (oldEnd > start && newEnd > start && oldStr[oldEnd - 1] === newStr[newEnd - 1]) {
        oldEnd -= 1
        newEnd -= 1
      }
      const mk = (str, a, b) => {
        const out = []
        if (a > 0) out.push({ text: str.slice(0, a), changed: false })
        if (b > a) out.push({ text: str.slice(a, b), changed: true })
        if (b < str.length) out.push({ text: str.slice(b), changed: false })
        return out
      }
      return {
        oldParts: mk(oldStr, start, oldEnd),
        newParts: mk(newStr, start, newEnd),
      }
    }

    /** Build paired rows for side-by-side diff view with inline word/char highlights. */
    function buildSplitRows(hunkLines) {
      const rows = []
      let i = 0
      while (i < hunkLines.length) {
        const line = hunkLines[i]
        if (line.type === 'context' || line.type === 'meta') {
          rows.push({ kind: line.type, left: line, right: line })
          i += 1
          continue
        }
        const dels = []
        const adds = []
        while (i < hunkLines.length && hunkLines[i].type === 'del') {
          dels.push(hunkLines[i])
          i += 1
        }
        while (i < hunkLines.length && hunkLines[i].type === 'add') {
          adds.push(hunkLines[i])
          i += 1
        }
        const count = Math.max(dels.length, adds.length)
        for (let k = 0; k < count; k += 1) {
          const left = dels[k] ?? null
          const right = adds[k] ?? null
          let inline = null
          if (left && right) inline = computeInlineDiff(left.text, right.text)
          rows.push({ kind: 'change', left, right, inline })
        }
      }
      return rows
    }

    /** Build a collapsible directory tree from a flat file list (compressing single-child dirs). */
    function buildFileTree(files) {
      const root = { name: '', path: '', dirs: new Map(), files: [] }
      for (const file of files) {
        const segs = file.path.split('/')
        let cur = root
        let acc = ''
        for (let i = 0; i < segs.length - 1; i += 1) {
          const seg = segs[i]
          acc = acc ? `${acc}/${seg}` : seg
          let child = cur.dirs.get(seg)
          if (!child) {
            child = { name: seg, path: acc, dirs: new Map(), files: [] }
            cur.dirs.set(seg, child)
          }
          cur = child
        }
        cur.files.push({ ...file, basename: segs[segs.length - 1] })
      }

      const compact = (node) => {
        const dirs = [...node.dirs.values()]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(child => {
            let cur = compact(child)
            while (cur.files.length === 0 && cur.dirs.length === 1) {
              const only = cur.dirs[0]
              cur = {
                name: `${cur.name}/${only.name}`,
                path: only.path,
                dirs: only.dirs,
                files: only.files,
              }
            }
            return cur
          })
        const sortedFiles = [...node.files].sort((a, b) => a.basename.localeCompare(b.basename))
        return { name: node.name, path: node.path, dirs, files: sortedFiles }
      }
      return compact(root)
    }

    // -----------------------------------------------------------------------
    // Icons (Crisp inline SVGs — zero external icon dependency)
    // -----------------------------------------------------------------------

    function GitGraphIcon({ size = 16, active = false }) {
      const color = active ? 'var(--dsw-alias-state-business-primary, #3b82f6)' : 'currentColor'
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': true,
        style: { display: 'block', flex: 'none', color },
      },
      h('path', {
        d: 'M7 5v14M7 10c0 3 10 1 10 4v2',
        stroke: 'currentColor',
        strokeWidth: 1.9,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }),
      h('circle', { cx: 7, cy: 5, r: 2.3, stroke: 'currentColor', strokeWidth: 1.8, fill: 'var(--dsw-alias-bg-base, transparent)' }),
      h('circle', { cx: 7, cy: 19, r: 2.1, fill: 'currentColor' }),
      h('circle', { cx: 17, cy: 16, r: 2.1, fill: 'currentColor' }),
      h('circle', { cx: 17, cy: 7.5, r: 2.1, stroke: 'currentColor', strokeWidth: 1.7 }),
      h('path', { d: 'M17 9.8v4', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }))
    }

    function Icon({ name, size = 14 }) {
      const base = {
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        style: { display: 'block', flex: 'none' },
      }
      switch (name) {
        case 'branch':
          return h('svg', base,
            h('circle', { cx: 4.5, cy: 3.5, r: 1.6 }),
            h('circle', { cx: 4.5, cy: 12.5, r: 1.6 }),
            h('circle', { cx: 11.5, cy: 5.5, r: 1.6 }),
            h('path', { d: 'M4.5 5.2v5.6M11.5 7.2c0 2.5-7 1.4-7 3.8' }))
        case 'remote':
          return h('svg', base,
            h('path', { d: 'M4.2 11.8h7.7a2.6 2.6 0 0 0 .4-5.1A3.6 3.6 0 0 0 5.4 5.5a2.7 2.7 0 0 0-1.2 6.3z' }))
        case 'tag':
          return h('svg', base,
            h('path', { d: 'M2.2 8.4V3.2a1 1 0 0 1 1-1h5.2l5.4 5.4a1 1 0 0 1 0 1.4l-4.8 4.8a1 1 0 0 1-1.4 0L2.2 8.4z' }),
            h('circle', { cx: 5.2, cy: 5.2, r: 0.9, fill: 'currentColor', stroke: 'none' }))
        case 'stash':
          return h('svg', base,
            h('rect', { x: 2.2, y: 3, width: 11.6, height: 3, rx: 0.8 }),
            h('path', { d: 'M3.2 6v6.5a1 1 0 0 0 1 1h7.6a1 1 0 0 0 1-1V6M6.5 9h3' }))
        case 'search':
          return h('svg', base,
            h('circle', { cx: 7, cy: 7, r: 4.5 }),
            h('path', { d: 'M10.5 10.5L13.8 13.8' }))
        case 'refresh':
          return h('svg', base,
            h('path', { d: 'M13.2 8a5.2 5.2 0 1 1-1.6-3.7M13.4 2.5v3.6H9.8' }))
        case 'fetch':
          return h('svg', base,
            h('path', { d: 'M8 2.4v8.2M4.8 7.6L8 10.8l3.2-3.2M2.8 13.2h10.4' }))
        case 'pull':
          return h('svg', base,
            h('path', { d: 'M8 2.5v9.8M4.5 8.8L8 12.3l3.5-3.5' }))
        case 'push':
          return h('svg', base,
            h('path', { d: 'M8 13.5V3.7M4.5 7.2L8 3.7l3.5 3.5' }))
        case 'settings':
          return h('svg', base,
            h('circle', { cx: 8, cy: 8, r: 2.3 }),
            h('path', { d: 'M8 2v1.6M8 12.4V14M2 8h1.6M12.4 8H14M3.8 3.8l1.1 1.1M11.1 11.1l1.1 1.1M12.2 3.8l-1.1 1.1M4.9 11.1l-1.1 1.1' }))
        case 'close':
          return h('svg', base, h('path', { d: 'M4 4l8 8M12 4l-8 8' }))
        case 'copy':
          return h('svg', base,
            h('rect', { x: 5.2, y: 5.2, width: 8.2, height: 8.2, rx: 1.4 }),
            h('path', { d: 'M10.8 5.2V3.6a1 1 0 0 0-1-1H3.6a1 1 0 0 0-1 1v6.2a1 1 0 0 0 1 1h1.6' }))
        case 'chevronDown':
          return h('svg', base, h('path', { d: 'M4 6l4 4 4-4' }))
        case 'chevronRight':
          return h('svg', base, h('path', { d: 'M6 4l4 4-4 4' }))
        case 'chevronUp':
          return h('svg', base, h('path', { d: 'M4 10l4-4 4 4' }))
        case 'folder':
          return h('svg', base, h('path', { d: 'M2 4.2a1 1 0 0 1 1-1h3.2l1.3 1.5H13a1 1 0 0 1 1 1v6.1a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4.2z' }))
        case 'file':
          return h('svg', base,
            h('path', { d: 'M3.5 2.2h5.8L12.5 5.4v8.4a.8.8 0 0 1-.8.8H4.3a.8.8 0 0 1-.8-.8V2.2z' }),
            h('path', { d: 'M9.2 2.2v3.3h3.3' }))
        case 'external':
          return h('svg', base,
            h('path', { d: 'M9 2.5h4.5V7M13.3 2.7L7.2 8.8M11.5 9.5v3.2a.8.8 0 0 1-.8.8H3.3a.8.8 0 0 1-.8-.8V5.3a.8.8 0 0 1 .8-.8h3.2' }))
        case 'plus':
          return h('svg', base, h('path', { d: 'M8 3.2v9.6M3.2 8h9.6' }))
        case 'minus':
          return h('svg', base, h('path', { d: 'M3.2 8h9.6' }))
        case 'undo':
          return h('svg', base,
            h('path', { d: 'M4.5 5.5H10a3.5 3.5 0 1 1 0 7H6.5' }),
            h('path', { d: 'M6.8 3.2L4.2 5.5l2.6 2.3' }))
        case 'swap':
          return h('svg', base,
            h('path', { d: 'M3 5.5h10M10.5 3l2.5 2.5-2.5 2.5M13 10.5H3M5.5 8L3 10.5 5.5 13' }))
        case 'tree':
          return h('svg', base,
            h('path', { d: 'M3.5 3v10M3.5 6h4M3.5 11h4M9.5 6h3.5M9.5 11h3.5M6.5 3h6.5' }))
        case 'list':
          return h('svg', base,
            h('path', { d: 'M3 4h10M3 8h10M3 12h10' }))
        case 'split':
          return h('svg', base,
            h('rect', { x: 2, y: 2.5, width: 12, height: 11, rx: 1.4 }),
            h('path', { d: 'M8 2.5v11' }))
        case 'check':
          return h('svg', base, h('path', { d: 'M3.2 8.4l3 3L12.8 4.6' }))
        case 'repo':
          return h('svg', base,
            h('path', { d: 'M3.5 2.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z' }),
            h('path', { d: 'M5.5 2.5v11M7.8 5.8h3.5M7.8 8.5h2.5' }))
        case 'warn':
          return h('svg', base,
            h('path', { d: 'M8 2.2l6 10.8H2L8 2.2zM8 6.4v3' }),
            h('circle', { cx: 8, cy: 11.3, r: 0.7, fill: 'currentColor', stroke: 'none' }))
        default:
          return null
      }
    }

    // -----------------------------------------------------------------------
    // SVG Graph Cell Renderer (one seamless row slice)
    // -----------------------------------------------------------------------

    function edgePath(x1, y1, x2, y2, style) {
      if (x1 === x2) return `M ${x1} ${y1} L ${x2} ${y2}`
      if (style === 'angular') {
        const midY = (y1 + y2) / 2
        return `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`
      }
      // Smooth cubic Bezier curve matching VS Code Git Graph
      const cy1 = y1 + (y2 - y1) * 0.62
      const cy2 = y1 + (y2 - y1) * 0.38
      return `M ${x1} ${y1} C ${x1} ${cy1}, ${x2} ${cy2}, ${x2} ${y2}`
    }

    function GraphCell({ row, graphWidth, graphStyle }) {
      const cy = ROW_HEIGHT / 2
      const colX = col => GRAPH_PAD_X + col * COL_WIDTH
      const nodeX = colX(row.col)
      const color = laneColor(row.colorIndex)

      const elements = []
      let keyIdx = 0

      // 1. Pass-through rails (full row height)
      for (const rail of row.passThrough) {
        const x = colX(rail.col)
        elements.push(h('line', {
          key: `p-${keyIdx++}`,
          x1: x,
          y1: 0,
          x2: x,
          y2: ROW_HEIGHT,
          stroke: laneColor(rail.colorIndex),
          strokeWidth: 2,
          strokeDasharray: rail.dashed ? '2.5 2.5' : undefined,
        }))
      }

      // 2. Top incoming edges (y: 0 -> cy)
      for (const edge of row.topEdges) {
        elements.push(h('path', {
          key: `t-${keyIdx++}`,
          d: edgePath(colX(edge.fromCol), 0, colX(edge.toCol), cy, graphStyle),
          fill: 'none',
          stroke: laneColor(edge.colorIndex),
          strokeWidth: 2,
          strokeDasharray: edge.dashed ? '2.5 2.5' : undefined,
        }))
      }

      // 3. Bottom outgoing edges (y: cy -> ROW_HEIGHT)
      for (const edge of row.bottomEdges) {
        elements.push(h('path', {
          key: `b-${keyIdx++}`,
          d: edgePath(colX(edge.fromCol), cy, colX(edge.toCol), ROW_HEIGHT, graphStyle),
          fill: 'none',
          stroke: laneColor(edge.colorIndex),
          strokeWidth: 2,
          strokeDasharray: edge.dashed ? '2.5 2.5' : undefined,
        }))
      }

      // 4. Commit node glyph on top
      if (row.isUncommitted) {
        elements.push(h('circle', {
          key: 'node',
          cx: nodeX,
          cy,
          r: 4.2,
          fill: 'var(--dsw-alias-bg-base, #ffffff)',
          stroke: UNCOMMITTED_COLOR,
          strokeWidth: 1.8,
          strokeDasharray: '2.2 1.8',
        }))
      } else if (row.isStash) {
        elements.push(h('rect', {
          key: 'node',
          x: nodeX - 3.8,
          y: cy - 3.8,
          width: 7.6,
          height: 7.6,
          rx: 1.2,
          transform: `rotate(45 ${nodeX} ${cy})`,
          fill: 'var(--dsw-alias-bg-base, #ffffff)',
          stroke: color,
          strokeWidth: 2,
        }))
      } else if (row.isHead) {
        elements.push(h('circle', {
          key: 'head-halo',
          cx: nodeX,
          cy,
          r: 6.4,
          fill: color,
          fillOpacity: 0.22,
        }))
        elements.push(h('circle', {
          key: 'head-ring',
          cx: nodeX,
          cy,
          r: 4.5,
          fill: 'var(--dsw-alias-bg-base, #ffffff)',
          stroke: color,
          strokeWidth: 2.2,
        }))
        elements.push(h('circle', {
          key: 'head-core',
          cx: nodeX,
          cy,
          r: 1.9,
          fill: color,
        }))
      } else if (row.isMerge) {
        elements.push(h('circle', {
          key: 'merge-outer',
          cx: nodeX,
          cy,
          r: 4.2,
          fill: 'var(--dsw-alias-bg-base, #ffffff)',
          stroke: color,
          strokeWidth: 2,
        }))
        elements.push(h('circle', {
          key: 'merge-inner',
          cx: nodeX,
          cy,
          r: 1.5,
          fill: color,
        }))
      } else {
        elements.push(h('circle', {
          key: 'node',
          cx: nodeX,
          cy,
          r: 3.8,
          fill: color,
          stroke: 'var(--dsw-alias-bg-base, #ffffff)',
          strokeWidth: 1,
        }))
      }

      return h('svg', {
        className: 'gg_svg',
        width: graphWidth,
        height: ROW_HEIGHT,
        viewBox: `0 0 ${graphWidth} ${ROW_HEIGHT}`,
        'aria-hidden': true,
      }, elements)
    }

    /** Continuous vertical graph rails flowing past an inline-expanded commit details panel. */
    function GraphContinuationCell({ rails, graphWidth }) {
      const colX = col => GRAPH_PAD_X + col * COL_WIDTH
      return h('svg', {
        className: 'gg_svg_cont',
        width: graphWidth,
        height: '100%',
        'aria-hidden': true,
      }, (rails || []).map((rail, idx) => h('line', {
        key: idx,
        x1: colX(rail.col),
        y1: '0',
        x2: colX(rail.col),
        y2: '100%',
        stroke: laneColor(rail.colorIndex),
        strokeWidth: 2,
        strokeDasharray: rail.dashed ? '2.5 2.5' : undefined,
      })))
    }

    // -----------------------------------------------------------------------
    // Highlight helper for search queries
    // -----------------------------------------------------------------------

    function HighlightText({ text, matcher }) {
      if (!matcher || !text) return text
      const parts = []
      let lastIndex = 0
      const str = String(text)
      matcher.lastIndex = 0
      let match
      let guard = 0
      while ((match = matcher.exec(str)) !== null && guard < 40) {
        guard += 1
        if (match[0].length === 0) {
          matcher.lastIndex += 1
          continue
        }
        if (match.index > lastIndex) parts.push(str.slice(lastIndex, match.index))
        parts.push(h('mark', { key: `m-${match.index}`, className: 'gg_mark' }, match[0]))
        lastIndex = match.index + match[0].length
      }
      if (lastIndex === 0) return str
      if (lastIndex < str.length) parts.push(str.slice(lastIndex))
      return parts
    }

    // -----------------------------------------------------------------------
    // Ref Badges (Local, Combined Local+Remote, Remote, Tag, Stash, Detached)
    // -----------------------------------------------------------------------

    function RefBadges({ commit, isDetachedHead, laneHex, onRefContextMenu, onTagClick, t }) {
      const grouped = groupCommitRefs(commit.refs, isDetachedHead)
      const pills = []

      if (grouped.detached) {
        pills.push(h('span', {
          key: 'detached-head',
          className: 'gg_ref gg_ref_head_detached',
          style: { '--gg-ref': laneHex },
          title: t('row.detached'),
        }, h(Icon, { name: 'branch', size: 11 }), h('span', null, 'HEAD')))
      }

      for (const item of grouped.branches) {
        if (item.kind === 'local') {
          const { ref, remotes } = item
          const isCurrent = ref.current === true
          pills.push(h('span', {
            key: `b-${ref.name}`,
            className: isCurrent ? 'gg_ref gg_ref_local gg_ref_current' : 'gg_ref gg_ref_local',
            style: { '--gg-ref': laneHex },
            title: remotes.length > 0 ? `${ref.name} (${remotes.map(r => r.name).join(', ')})` : ref.name,
            onContextMenu: (e) => {
              e.preventDefault()
              e.stopPropagation()
              onRefContextMenu(e, { kind: 'localBranch', ref, commit })
            },
          },
          h(Icon, { name: 'branch', size: 11 }),
          h('span', { className: 'gg_ref_name' }, ref.name),
          remotes.length > 0
            ? h('span', {
              className: 'gg_ref_remote_tail',
              onContextMenu: (e) => {
                e.preventDefault()
                e.stopPropagation()
                onRefContextMenu(e, { kind: 'remoteBranch', ref: remotes[0], commit })
              },
            }, remotes.map(r => r.remote || r.name).join(', '))
            : null))
        } else {
          const { ref } = item
          pills.push(h('span', {
            key: `r-${ref.name}`,
            className: 'gg_ref gg_ref_remote',
            style: { '--gg-ref': laneHex },
            title: ref.name,
            onContextMenu: (e) => {
              e.preventDefault()
              e.stopPropagation()
              onRefContextMenu(e, { kind: 'remoteBranch', ref, commit })
            },
          },
          h(Icon, { name: 'remote', size: 11 }),
          h('span', { className: 'gg_ref_name' }, ref.name)))
        }
      }

      for (const tag of grouped.tags) {
        pills.push(h('span', {
          key: `t-${tag.name}`,
          className: 'gg_ref gg_ref_tag',
          title: tag.subject ? `${tag.name}: ${tag.subject}` : tag.name,
          onClick: (e) => {
            e.stopPropagation()
            onTagClick(tag.name)
          },
          onContextMenu: (e) => {
            e.preventDefault()
            e.stopPropagation()
            onRefContextMenu(e, { kind: 'tag', ref: tag, commit })
          },
        },
        h(Icon, { name: 'tag', size: 11 }),
        h('span', { className: 'gg_ref_name' }, tag.name)))
      }

      for (const stash of grouped.stashes) {
        pills.push(h('span', {
          key: `s-${stash.name}`,
          className: 'gg_ref gg_ref_stash',
          style: { '--gg-ref': laneHex },
          title: stash.name,
          onContextMenu: (e) => {
            e.preventDefault()
            e.stopPropagation()
            onRefContextMenu(e, { kind: 'stash', ref: stash, commit })
          },
        },
        h(Icon, { name: 'stash', size: 11 }),
        h('span', { className: 'gg_ref_name' }, stash.name)))
      }

      if (pills.length === 0) return null
      return h('span', { className: 'gg_refs' }, pills)
    }

    // -----------------------------------------------------------------------
    // File Status Badge & File Tree / List Components
    // -----------------------------------------------------------------------

    function StatusPill({ status }) {
      const code = String(status || 'M')[0].toUpperCase()
      const cls = code === 'A' || code === '?'
        ? 'gg_fstat gg_fstat_add'
        : code === 'D'
          ? 'gg_fstat gg_fstat_del'
          : code === 'R' || code === 'C'
            ? 'gg_fstat gg_fstat_ren'
            : code === 'U'
              ? 'gg_fstat gg_fstat_conf'
              : 'gg_fstat gg_fstat_mod'
      return h('span', { className: cls }, code === '?' ? 'U' : code)
    }

    function FileTreeNode({ node, depth, collapsedDirs, onToggleDir, selectedKey, onSelect, onOpenFile, t }) {
      const items = []
      for (const dir of node.dirs) {
        const isClosed = collapsedDirs.has(dir.path)
        items.push(h('button', {
          key: `d:${dir.path}`,
          type: 'button',
          className: 'gg_frow gg_fdir',
          style: { paddingLeft: `${8 + depth * 14}px` },
          onClick: () => onToggleDir(dir.path),
        },
        h(Icon, { name: isClosed ? 'chevronRight' : 'chevronDown', size: 12 }),
        h(Icon, { name: 'folder', size: 13 }),
        h('span', { className: 'gg_fname', title: dir.path }, dir.name)))

        if (!isClosed) {
          items.push(h(FileTreeNode, {
            key: `dc:${dir.path}`,
            node: dir,
            depth: depth + 1,
            collapsedDirs,
            onToggleDir,
            selectedKey,
            onSelect,
            onOpenFile,
            t,
          }))
        }
      }

      for (const file of node.files) {
        const active = selectedKey === file.path
        items.push(h('div', {
          key: `f:${file.path}`,
          role: 'button',
          tabIndex: 0,
          className: active ? 'gg_frow gg_ffile gg_frow_active' : 'gg_frow gg_ffile',
          style: { paddingLeft: `${20 + depth * 14}px` },
          title: file.oldPath ? `${file.oldPath} → ${file.path}` : file.path,
          onClick: () => onSelect(file),
          onKeyDown: (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onSelect(file)
            }
          },
        },
        h(StatusPill, { status: file.status }),
        h('span', { className: 'gg_fname' }, file.basename),
        file.binary
          ? h('span', { className: 'gg_fnum gg_fnum_bin' }, 'bin')
          : (file.insertions > 0 || file.deletions > 0
            ? h('span', { className: 'gg_fnum' },
              file.insertions > 0 ? h('span', { className: 'gg_num_add' }, `+${file.insertions}`) : null,
              file.deletions > 0 ? h('span', { className: 'gg_num_del' }, `-${file.deletions}`) : null)
            : null),
        onOpenFile && file.status !== 'D'
          ? h('button', {
            type: 'button',
            className: 'gg_fbtn',
            title: t('details.openFile'),
            onClick: (e) => {
              e.stopPropagation()
              onOpenFile(file.path)
            },
          }, h(Icon, { name: 'external', size: 12 }))
          : null))
      }

      return h(Fragment, null, items)
    }

    // -----------------------------------------------------------------------
    // Diff Viewer (Unified & Side-by-Side with DSH Shiki Syntax + Inline Diff)
    // -----------------------------------------------------------------------

    function resolveCodeLanguage(filePath) {
      if (!filePath) return undefined
      if (dshLanguageForPath) {
        const lang = dshLanguageForPath(filePath)
        if (lang) return lang
      }
      const base = fileBaseName(filePath).toLowerCase()
      if (base === 'makefile' || base === 'gnumakefile') return 'make'
      if (base === 'cmakelists.txt') return 'cmake'
      if (base === '.env' || base.startsWith('.env.')) return 'dotenv'
      if (base === '.bashrc' || base === '.zshrc' || base === '.profile') return 'shellscript'
      return undefined
    }

    function useDiffHighlighter(filePath) {
      const lang = resolveCodeLanguage(filePath)
      if (dshUseCodeHighlighter) {
        return dshUseCodeHighlighter(lang)
      }
      return NOOP_HIGHLIGHTER
    }

    function highlightHunkSide(lines, highlighter) {
      if (!lines || lines.length === 0 || lines.length > MAX_HIGHLIGHT_LINES || typeof highlighter !== 'function') return null
      const tokenized = highlighter(lines.map(l => l.text).join('\n'))
      if (!Array.isArray(tokenized)) return null
      const map = new Map()
      for (let i = 0; i < lines.length; i += 1) {
        // Shiki drops a single terminal empty token row; keep an empty array for that line.
        map.set(lines[i], tokenized[i] ?? [])
      }
      return map
    }

    /**
     * Intersect Shiki syntax-highlight spans with inline character-diff segments
     * so modified lines keep both syntax colors and character-level emphasis.
     */
    function mergeSyntaxAndInline(spans, inlineParts, expectedLen) {
      if (!Array.isArray(spans)) return null
      let spanLen = 0
      for (let i = 0; i < spans.length; i += 1) spanLen += spans[i].text.length
      if (spanLen !== expectedLen) return null
      if (!inlineParts) {
        return spans.map(s => ({ text: s.text, style: s.style, changed: false }))
      }
      const out = []
      let si = 0
      let sOff = 0
      let pi = 0
      let pOff = 0
      while (si < spans.length && pi < inlineParts.length) {
        const span = spans[si]
        const part = inlineParts[pi]
        const sRem = span.text.length - sOff
        const pRem = part.text.length - pOff
        if (sRem === 0) { si += 1; sOff = 0; continue }
        if (pRem === 0) { pi += 1; pOff = 0; continue }
        const take = Math.min(sRem, pRem)
        out.push({
          text: span.text.slice(sOff, sOff + take),
          style: span.style,
          changed: part.changed === true,
        })
        sOff += take
        pOff += take
        if (sOff === span.text.length) { si += 1; sOff = 0 }
        if (pOff === part.text.length) { pi += 1; pOff = 0 }
      }
      return out
    }

    function InlineParts({ parts }) {
      return parts.map((p, idx) => (p.changed
        ? h('span', { key: idx, className: 'gg_diff_inline' }, p.text)
        : p.text))
    }

    function DiffCodeContent({ text, spans, inlineParts }) {
      const merged = mergeSyntaxAndInline(spans, inlineParts, text.length)
      if (merged) {
        return h('span', { className: 'gg_diff_code_span', 'data-diff-code': '' },
          merged.map((seg, idx) => h('span', {
            key: idx,
            className: seg.changed ? 'gg_diff_inline' : undefined,
            style: seg.style,
          }, seg.text)))
      }
      if (inlineParts) {
        return h(InlineParts, { parts: inlineParts })
      }
      return text
    }

    function DiffViewer({
      diff,
      fallbackPath,
      loading,
      error,
      diffMode,
      contextLines,
      contextBadge,
      oldLabel,
      newLabel,
      onChangeDiffMode,
      onChangeContextLines,
      onRefresh,
      onLoadFull,
      onOpenFile,
      t,
    }) {
      const stats = useMemo(() => {
        let add = 0
        let del = 0
        for (const hunk of (diff?.hunks ?? [])) {
          for (const line of hunk.lines) {
            if (line.type === 'add') add += 1
            else if (line.type === 'del') del += 1
          }
        }
        return { add, del }
      }, [diff])

      const newFilePath = diff?.filePath || fallbackPath || ''
      const oldFilePath = diff?.oldPath || newFilePath
      const newHighlighter = useDiffHighlighter(newFilePath)
      const oldHighlighter = useDiffHighlighter(oldFilePath)

      const hunkHighlights = useMemo(() => {
        if (!diff || diff.binary || !diff.hunks || diff.hunks.length === 0) return []
        return diff.hunks.map((hunk) => {
          const oldLines = hunk.lines.filter(l => l.type === 'context' || l.type === 'del')
          const newLines = hunk.lines.filter(l => l.type === 'context' || l.type === 'add')
          return {
            old: highlightHunkSide(oldLines, oldHighlighter),
            new: highlightHunkSide(newLines, newHighlighter),
          }
        })
      }, [diff, oldHighlighter, newHighlighter])

      const pathLabel = diff
        ? (diff.oldPath ? `${diff.oldPath} → ${diff.filePath}` : diff.filePath)
        : (fallbackPath || '')

      const header = h('div', { className: 'gg_diff_head' },
        h('div', { className: 'gg_diff_title_wrap' },
          h(Icon, { name: 'split', size: 13 }),
          h('span', { className: 'gg_diff_path', title: pathLabel }, pathLabel),
          contextBadge ? h('span', { className: 'gg_sha_pill' }, contextBadge) : null,
          diff && !diff.binary && (stats.add > 0 || stats.del > 0)
            ? h('span', { className: 'gg_fnum' },
              stats.add > 0 ? h('span', { className: 'gg_num_add' }, `+${stats.add}`) : null,
              stats.del > 0 ? h('span', { className: 'gg_num_del' }, `-${stats.del}`) : null)
            : null),
        h('div', { className: 'gg_diff_controls' },
          typeof onChangeContextLines === 'function'
            ? h('select', {
              className: 'gg_select_sm',
              value: String(contextLines ?? 3),
              title: t('diff.context'),
              onChange: (e) => {
                const v = e.target.value
                onChangeContextLines(v === 'all' ? 'all' : Number(v))
              },
            },
            h('option', { value: '3' }, `${t('diff.context')}: 3`),
            h('option', { value: '10' }, `${t('diff.context')}: 10`),
            h('option', { value: '25' }, `${t('diff.context')}: 25`),
            h('option', { value: 'all' }, `${t('diff.context')}: ${t('diff.context.all')}`))
            : null,
          h('div', { className: 'gg_seg' },
            h('button', {
              type: 'button',
              className: diffMode === 'split' ? 'gg_seg_btn is-active' : 'gg_seg_btn',
              onClick: () => onChangeDiffMode('split'),
            }, t('diff.split')),
            h('button', {
              type: 'button',
              className: diffMode === 'unified' ? 'gg_seg_btn is-active' : 'gg_seg_btn',
              onClick: () => onChangeDiffMode('unified'),
            }, t('diff.unified'))),
          typeof onRefresh === 'function'
            ? h('button', {
              type: 'button',
              className: 'gg_iconbtn',
              disabled: loading,
              title: t('common.refresh'),
              onClick: onRefresh,
            }, h(Icon, { name: 'refresh', size: 13 }))
            : null,
          onOpenFile && diff
            ? h('button', {
              type: 'button',
              className: 'gg_iconbtn',
              title: t('details.openFile'),
              onClick: () => onOpenFile(diff.filePath),
            }, h(Icon, { name: 'external', size: 13 }))
            : null))

      if (loading && !diff) {
        return h('div', { className: 'gg_diff_wrap' },
          header,
          h('div', { className: 'gg_diff_empty' }, h('span', { className: 'gg_spinner' }), h('span', null, t('common.loading'))))
      }
      if (error) {
        return h('div', { className: 'gg_diff_wrap' },
          header,
          h('div', { className: 'gg_diff_empty gg_diff_err' },
            h('span', null, error),
            typeof onRefresh === 'function'
              ? h('button', { type: 'button', className: 'gg_btn gg_btn_sm', onClick: onRefresh }, t('common.retry'))
              : null))
      }
      if (!diff) {
        return h('div', { className: 'gg_diff_wrap' },
          header,
          h('div', { className: 'gg_diff_empty' }, t('details.selectFile')))
      }

      if (diff.binary) {
        return h('div', { className: 'gg_diff_wrap' },
          header,
          h('div', { className: 'gg_diff_empty' }, t('diff.binary')))
      }

      if (!diff.hunks || diff.hunks.length === 0) {
        return h('div', { className: 'gg_diff_wrap' },
          header,
          h('div', { className: 'gg_diff_empty' }, t('diff.empty')))
      }

      const body = diffMode === 'split'
        ? h('table', { className: 'gg_diff_table gg_diff_split' },
          h('colgroup', null,
            h('col', { className: 'gg_col_num' }),
            h('col', { className: 'gg_col_code' }),
            h('col', { className: 'gg_col_num' }),
            h('col', { className: 'gg_col_code' })),
          h('thead', { className: 'gg_diff_sides' },
            h('tr', null,
              h('th', { colSpan: 2, className: 'gg_diff_side_th' }, oldLabel || t('diff.oldSide')),
              h('th', { colSpan: 2, className: 'gg_diff_side_th gg_d_mid' }, newLabel || t('diff.newSide')))),
          h('tbody', null,
            diff.hunks.map((hunk, hIdx) => {
              const splitRows = buildSplitRows(hunk.lines)
              const hi = hunkHighlights[hIdx]
              return h(Fragment, { key: hIdx },
                h('tr', { className: 'gg_diff_hunk' },
                  h('td', { colSpan: 4 }, hunk.header)),
                splitRows.map((sr, rIdx) => {
                  const lClass = sr.left
                    ? (sr.left.type === 'del' ? 'gg_d_del' : sr.left.type === 'meta' ? 'gg_d_meta' : '')
                    : 'gg_d_pad'
                  const rClass = sr.right
                    ? (sr.right.type === 'add' ? 'gg_d_add' : sr.right.type === 'meta' ? 'gg_d_meta' : '')
                    : 'gg_d_pad'
                  const lSpans = sr.left && sr.left.type !== 'meta' ? hi?.old?.get(sr.left) : null
                  const rSpans = sr.right && sr.right.type !== 'meta' ? hi?.new?.get(sr.right) : null
                  return h('tr', { key: `${hIdx}-${rIdx}`, className: 'gg_diff_row' },
                    h('td', { className: `gg_d_num ${lClass}` }, sr.left?.oldNum ?? ''),
                    h('td', { className: `gg_d_code ${lClass}` },
                      sr.left
                        ? h(DiffCodeContent, { text: sr.left.text, spans: lSpans, inlineParts: sr.inline?.oldParts ?? null })
                        : ''),
                    h('td', { className: `gg_d_num gg_d_mid ${rClass}` }, sr.right?.newNum ?? ''),
                    h('td', { className: `gg_d_code ${rClass}` },
                      sr.right
                        ? h(DiffCodeContent, { text: sr.right.text, spans: rSpans, inlineParts: sr.inline?.newParts ?? null })
                        : ''))
                }))
            })))
        : h('table', { className: 'gg_diff_table gg_diff_unified' },
          h('tbody', null,
            diff.hunks.map((hunk, hIdx) => {
              const hi = hunkHighlights[hIdx]
              const inlineMap = new Map()
              let k = 0
              while (k < hunk.lines.length) {
                if (hunk.lines[k].type === 'del') {
                  const delStart = k
                  while (k < hunk.lines.length && hunk.lines[k].type === 'del') k += 1
                  const addStart = k
                  while (k < hunk.lines.length && hunk.lines[k].type === 'add') k += 1
                  const pairCount = Math.min(addStart - delStart, k - addStart)
                  for (let p = 0; p < pairCount; p += 1) {
                    const pair = computeInlineDiff(hunk.lines[delStart + p].text, hunk.lines[addStart + p].text)
                    inlineMap.set(delStart + p, pair.oldParts)
                    inlineMap.set(addStart + p, pair.newParts)
                  }
                } else {
                  k += 1
                }
              }
              return h(Fragment, { key: hIdx },
                h('tr', { className: 'gg_diff_hunk' },
                  h('td', { colSpan: 4 }, hunk.header)),
                hunk.lines.map((line, lIdx) => {
                  const cls = line.type === 'add'
                    ? 'gg_d_add'
                    : line.type === 'del'
                      ? 'gg_d_del'
                      : line.type === 'meta'
                        ? 'gg_d_meta'
                        : ''
                  const sign = line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' '
                  const parts = inlineMap.get(lIdx) ?? null
                  const spans = line.type === 'meta'
                    ? null
                    : (line.type === 'add' ? hi?.new?.get(line) : hi?.old?.get(line))
                  return h('tr', { key: `${hIdx}-${lIdx}`, className: `gg_diff_row ${cls}` },
                    h('td', { className: 'gg_d_num' }, line.oldNum ?? ''),
                    h('td', { className: 'gg_d_num' }, line.newNum ?? ''),
                    h('td', { className: 'gg_d_sign' }, sign),
                    h('td', { className: 'gg_d_code' },
                      h(DiffCodeContent, { text: line.text, spans, inlineParts: parts })))
                }))
            })))

      return h('div', { className: 'gg_diff_wrap' },
        header,
        contextLines === 'all' && diff.fullContext !== true
          ? h('div', { className: 'gg_diff_trunc' },
            h('span', null, t('diff.restartForFullContext')))
          : null,
        diff.truncated
          ? h('div', { className: 'gg_diff_trunc' },
            h('span', null, t('diff.truncated')),
            h('button', { type: 'button', className: 'gg_btn gg_btn_sm', onClick: onLoadFull }, t('diff.loadFull')))
          : null,
        h('div', { className: 'gg_diff_scroll' }, body))
    }

    // -----------------------------------------------------------------------
    // Context Menu (clamped to viewport)
    // -----------------------------------------------------------------------

    function ContextMenu({ menu, onClose }) {
      const ref = useRef(null)
      const [pos, setPos] = useState({ left: menu.x, top: menu.y })

      useEffect(() => {
        const el = ref.current
        if (!el || typeof window === 'undefined') return
        const rect = el.getBoundingClientRect()
        const left = Math.max(8, Math.min(menu.x, window.innerWidth - rect.width - 8))
        const top = Math.max(8, Math.min(menu.y, window.innerHeight - rect.height - 8))
        setPos({ left, top })
      }, [menu.x, menu.y])

      useEffect(() => {
        if (typeof window === 'undefined') return () => {}
        const onDown = (e) => {
          if (ref.current && !ref.current.contains(e.target)) onClose()
        }
        const onKey = (e) => {
          if (e.key === 'Escape') onClose()
        }
        window.addEventListener('mousedown', onDown, true)
        window.addEventListener('keydown', onKey)
        return () => {
          window.removeEventListener('mousedown', onDown, true)
          window.removeEventListener('keydown', onKey)
        }
      }, [onClose])

      return h('div', {
        ref,
        className: 'gg_menu',
        role: 'menu',
        style: { left: `${pos.left}px`, top: `${pos.top}px` },
      },
      menu.title ? h('div', { className: 'gg_menu_head' }, menu.title) : null,
      menu.items.map((item, idx) => {
        if (item.divider) return h('div', { key: `sep-${idx}`, className: 'gg_menu_sep' })
        return h('button', {
          key: item.id ?? idx,
          type: 'button',
          role: 'menuitem',
          disabled: item.disabled === true,
          className: item.danger ? 'gg_menu_item is-danger' : 'gg_menu_item',
          onClick: () => {
            onClose()
            item.onClick()
          },
        },
        item.icon ? h(Icon, { name: item.icon, size: 13 }) : h('span', { className: 'gg_menu_spacer' }),
        h('span', { className: 'gg_menu_label' }, item.label))
      }))
    }

    // -----------------------------------------------------------------------
    // Modal Action Dialog
    // -----------------------------------------------------------------------

    function ActionDialog({ dialog, remotes, busy, onClose, onSubmit, t }) {
      const [text, setText] = useState(dialog.initialText ?? '')
      const [message, setMessage] = useState(dialog.initialMessage ?? '')
      const [check1, setCheck1] = useState(dialog.initialCheck1 ?? false)
      const [check2, setCheck2] = useState(dialog.initialCheck2 ?? false)
      const [check3, setCheck3] = useState(dialog.initialCheck3 ?? false)
      const [mode, setMode] = useState(dialog.initialMode ?? 'mixed')
      const [remote, setRemote] = useState(dialog.initialRemote ?? (remotes[0]?.name ?? 'origin'))
      const [mainline, setMainline] = useState(1)

      useEffect(() => {
        if (typeof window === 'undefined') return () => {}
        const onKey = (e) => {
          if (e.key === 'Escape' && !busy) onClose()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [busy, onClose])

      const submit = (e) => {
        if (e) e.preventDefault()
        if (busy) return
        onSubmit({ text: text.trim(), message: message.trim(), check1, check2, check3, mode, remote, mainline })
      }

      const needsText = dialog.kind === 'createBranch' || dialog.kind === 'renameBranch'
        || dialog.kind === 'addTag' || dialog.kind === 'stashBranch'
      const canSubmit = !busy && (!needsText || text.trim() !== '')

      return h('div', {
        className: 'gg_modal_backdrop',
        onMouseDown: (e) => { if (e.target === e.currentTarget && !busy) onClose() },
      },
      h('form', { className: 'gg_modal', onSubmit: submit, role: 'dialog', 'aria-modal': true },
        h('div', { className: 'gg_modal_head' },
          h('strong', null, dialog.title),
          h('button', { type: 'button', className: 'gg_iconbtn', onClick: onClose, disabled: busy, 'aria-label': t('common.close') },
            h(Icon, { name: 'close', size: 14 }))),
        h('div', { className: 'gg_modal_body' },
          dialog.body ? h('p', { className: 'gg_modal_text' }, dialog.body) : null,

          dialog.kind === 'tagDetails'
            ? h('div', { className: 'gg_tag_info' },
              h('div', { className: 'gg_kv' }, h('span', null, 'Tag'), h('code', null, dialog.tagDetails.name)),
              h('div', { className: 'gg_kv' }, h('span', null, 'Commit'), h('code', null, dialog.tagDetails.hash)),
              dialog.tagDetails.annotated
                ? h(Fragment, null,
                  h('div', { className: 'gg_kv' }, h('span', null, 'Tagger'), h('span', null, `${dialog.tagDetails.taggerName} <${dialog.tagDetails.taggerEmail}>`)),
                  h('div', { className: 'gg_kv' }, h('span', null, 'Date'), h('span', null, formatFullDate(dialog.tagDetails.taggerDate))),
                  h('pre', { className: 'gg_tag_msg' }, dialog.tagDetails.message || ''))
                : h('p', { className: 'gg_modal_muted' }, t('dialog.tagDetails.lightweight')))
            : null,

          needsText
            ? h('label', { className: 'gg_field' },
              h('span', null, dialog.textLabel),
              h('input', {
                className: 'gg_input',
                type: 'text',
                autoFocus: true,
                value: text,
                placeholder: dialog.textPlaceholder ?? '',
                onChange: e => setText(e.target.value),
              }))
            : null,

          dialog.kind === 'addTag' || dialog.kind === 'stashCreate'
            ? h('label', { className: 'gg_field' },
              h('span', null, dialog.messageLabel),
              h('textarea', {
                className: 'gg_textarea',
                rows: 3,
                value: message,
                onChange: e => setMessage(e.target.value),
              }))
            : null,

          (dialog.kind === 'push' || dialog.kind === 'pull' || dialog.kind === 'pushTag') && remotes.length > 0
            ? h('label', { className: 'gg_field' },
              h('span', null, t('dialog.push.remote')),
              h('select', { className: 'gg_select_full', value: remote, onChange: e => setRemote(e.target.value) },
                remotes.map(r => h('option', { key: r.name, value: r.name }, `${r.name} (${r.pushUrl || r.fetchUrl})`))))
            : null,

          dialog.kind === 'reset'
            ? h('div', { className: 'gg_radios' },
              ['soft', 'mixed', 'hard'].map(m => h('label', {
                key: m,
                className: mode === m ? `gg_radio is-active ${m === 'hard' ? 'is-danger' : ''}` : 'gg_radio',
              },
              h('input', { type: 'radio', name: 'resetMode', checked: mode === m, onChange: () => setMode(m) }),
              h('span', null, t(`dialog.reset.${m}`)))))
            : null,

          (dialog.kind === 'cherryPick' || dialog.kind === 'revert') && dialog.isMerge
            ? h('label', { className: 'gg_field' },
              h('span', null, t('dialog.cherryPick.mainline')),
              h('select', { className: 'gg_select_full', value: mainline, onChange: e => setMainline(Number(e.target.value)) },
                (dialog.parents || []).map((p, idx) => h('option', { key: p, value: idx + 1 }, `Parent ${idx + 1}: ${p.slice(0, 7)}`))))
            : null,

          dialog.check1Label
            ? h('label', { className: 'gg_checkbox' },
              h('input', { type: 'checkbox', checked: check1, onChange: e => setCheck1(e.target.checked) }),
              h('span', null, dialog.check1Label))
            : null,
          dialog.check2Label
            ? h('label', { className: 'gg_checkbox' },
              h('input', { type: 'checkbox', checked: check2, onChange: e => setCheck2(e.target.checked) }),
              h('span', null, dialog.check2Label))
            : null,
          dialog.check3Label
            ? h('label', { className: 'gg_checkbox' },
              h('input', { type: 'checkbox', checked: check3, onChange: e => setCheck3(e.target.checked) }),
              h('span', null, dialog.check3Label))
            : null,

          (dialog.kind === 'addTag' || dialog.kind === 'deleteTag') && check1 && remotes.length > 0
            ? h('label', { className: 'gg_field' },
              h('span', null, t('dialog.push.remote')),
              h('select', { className: 'gg_select_full', value: remote, onChange: e => setRemote(e.target.value) },
                remotes.map(r => h('option', { key: r.name, value: r.name }, r.name))))
            : null),

        h('div', { className: 'gg_modal_foot' },
          dialog.kind === 'tagDetails'
            ? h('button', { type: 'button', className: 'gg_btn gg_btn_primary', onClick: onClose }, t('common.close'))
            : h(Fragment, null,
              h('button', { type: 'button', className: 'gg_btn', onClick: onClose, disabled: busy }, t('common.cancel')),
              h('button', {
                type: 'submit',
                className: dialog.danger || (dialog.kind === 'reset' && mode === 'hard') ? 'gg_btn gg_btn_danger' : 'gg_btn gg_btn_primary',
                disabled: !canSubmit,
              }, busy ? t('common.loading') : (dialog.confirmLabel || t('common.confirm')))))))
    }

    // -----------------------------------------------------------------------
    // Commit Details / Compare / Working Tree Detail Drawer
    // -----------------------------------------------------------------------

    function DetailsDrawer({
      detailMode, // 'commit' | 'compare' | 'uncommitted'
      commitDetails,
      compareData,
      status,
      prefs,
      actionBusy,
      onOpenFileDiff,
      onToggleFileView,
      onJumpToCommit,
      onSwapCompare,
      onClose,
      onCopy,
      onOpenFile,
      onQuickAction,
      onStage,
      onUnstage,
      onDiscard,
      onCommit,
      onOpenStashDialog,
      t,
    }) {
      const [fileFilter, setFileFilter] = useState('')
      const [collapsedDirs, setCollapsedDirs] = useState(() => new Set())
      const [commitMsg, setCommitMsg] = useState('')
      const [amend, setAmend] = useState(false)
      const savedRatio = Number.isFinite(prefs?.detailSplitRatio)
        ? Math.min(78, Math.max(20, prefs.detailSplitRatio))
        : 45
      const [splitRatio, setSplitRatio] = useState(savedRatio)
      const [resizingSplit, setResizingSplit] = useState(false)
      const splitContainerRef = useRef(null)
      const splitRatioRef = useRef(savedRatio)

      useEffect(() => {
        if (!resizingSplit) {
          splitRatioRef.current = savedRatio
          setSplitRatio(savedRatio)
        }
      }, [savedRatio, resizingSplit])

      const startSplitResize = useCallback((e) => {
        if (typeof window === 'undefined') return
        e.preventDefault()
        e.stopPropagation()
        const box = splitContainerRef.current?.getBoundingClientRect()
        if (!box || box.width <= 0) return
        setResizingSplit(true)
        const docBody = splitContainerRef.current?.ownerDocument?.body
        const prevSelect = docBody ? docBody.style.userSelect : ''
        const prevCursor = docBody ? docBody.style.cursor : ''
        if (docBody) {
          docBody.style.userSelect = 'none'
          docBody.style.cursor = 'col-resize'
        }
        const onMove = (ev) => {
          const pct = ((ev.clientX - box.left) / box.width) * 100
          const clamped = Math.round(Math.min(78, Math.max(20, pct)) * 10) / 10
          splitRatioRef.current = clamped
          setSplitRatio(clamped)
        }
        const onUp = () => {
          setResizingSplit(false)
          if (docBody) {
            docBody.style.userSelect = prevSelect
            docBody.style.cursor = prevCursor
          }
          window.removeEventListener('mousemove', onMove)
          window.removeEventListener('mouseup', onUp)
          updateSharedPrefs({ detailSplitRatio: splitRatioRef.current })
        }
        window.addEventListener('mousemove', onMove)
        window.addEventListener('mouseup', onUp)
      }, [])

      const resetSplitRatio = useCallback(() => {
        splitRatioRef.current = 45
        setSplitRatio(45)
        updateSharedPrefs({ detailSplitRatio: 45 })
      }, [])

      const activeDetailKey = detailMode === 'compare'
        ? `${compareData?.from?.hash ?? ''}:${compareData?.to?.hash ?? ''}`
        : (commitDetails?.hash ?? detailMode ?? '')
      useEffect(() => {
        setFileFilter('')
        setCollapsedDirs(new Set())
      }, [activeDetailKey])

      const toggleDir = useCallback((dirPath) => {
        setCollapsedDirs(prev => {
          const next = new Set(prev)
          if (next.has(dirPath)) next.delete(dirPath)
          else next.add(dirPath)
          return next
        })
      }, [])

      const files = detailMode === 'compare'
        ? (compareData?.files ?? [])
        : detailMode === 'commit'
          ? (commitDetails?.files ?? [])
          : []

      const filteredFiles = useMemo(() => {
        const q = fileFilter.trim().toLowerCase()
        if (!q) return files
        return files.filter(f => f.path.toLowerCase().includes(q) || (f.oldPath && f.oldPath.toLowerCase().includes(q)))
      }, [files, fileFilter])

      const tree = useMemo(() => buildFileTree(filteredFiles), [filteredFiles])

      const renderWorkingTree = () => {
        const sections = [
          { id: 'conflicts', label: t('wt.section.conflicts'), items: status?.conflicts ?? [], working: 'unstaged' },
          { id: 'staged', label: t('wt.section.staged'), items: status?.staged ?? [], working: 'staged' },
          { id: 'unstaged', label: t('wt.section.unstaged'), items: status?.unstaged ?? [], working: 'unstaged' },
          { id: 'untracked', label: t('wt.section.untracked'), items: status?.untracked ?? [], working: 'untracked' },
        ]
        const total = status?.totalChanges ?? 0

        const submitCommit = () => {
          if (actionBusy) return
          if (!amend && commitMsg.trim() === '') return
          onCommit({ message: commitMsg, amend, stageAll: (status?.staged?.length ?? 0) === 0 })
            .then(ok => { if (ok) { setCommitMsg(''); setAmend(false) } })
        }

        return h('div', { className: 'gg_detail_body' },
          h('div', { className: 'gg_detail_col' },
            h('div', { className: 'gg_wt_commit' },
              h('textarea', {
                className: 'gg_textarea gg_wt_msg',
                rows: 2,
                value: commitMsg,
                placeholder: t('wt.commitPlaceholder'),
                onChange: e => setCommitMsg(e.target.value),
                onKeyDown: (e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault()
                    submitCommit()
                  }
                },
              }),
              h('div', { className: 'gg_wt_commit_row' },
                h('label', { className: 'gg_checkbox gg_checkbox_sm' },
                  h('input', { type: 'checkbox', checked: amend, onChange: e => setAmend(e.target.checked) }),
                  h('span', null, t('wt.amend'))),
                h('div', { className: 'gg_wt_commit_btns' },
                  h('button', {
                    type: 'button',
                    className: 'gg_btn gg_btn_sm',
                    disabled: actionBusy || total === 0,
                    onClick: onOpenStashDialog,
                  }, h(Icon, { name: 'stash', size: 12 }), t('wt.stash')),
                  h('button', {
                    type: 'button',
                    className: 'gg_btn gg_btn_sm gg_btn_primary',
                    disabled: actionBusy || (!amend && (commitMsg.trim() === '' || total === 0)),
                    onClick: submitCommit,
                  }, t('wt.commit'))))),

            h('div', { className: 'gg_files_bar' },
              h('span', { className: 'gg_files_summary' }, `${total} ${t('details.files', { count: total }).replace(/^\d+\s*/, '')}`),
              h('div', { className: 'gg_files_tools' },
                h('span', { className: 'gg_diff_hint' }, t('details.openDiffHint')),
                h('button', {
                  type: 'button',
                  className: 'gg_btn gg_btn_xs',
                  disabled: actionBusy || ((status?.unstaged?.length ?? 0) + (status?.untracked?.length ?? 0)) === 0,
                  onClick: () => onStage({ all: true }),
                }, t('wt.stageAll')),
                h('button', {
                  type: 'button',
                  className: 'gg_btn gg_btn_xs',
                  disabled: actionBusy || (status?.staged?.length ?? 0) === 0,
                  onClick: () => onUnstage({ all: true }),
                }, t('wt.unstageAll')))),

            h('div', { className: 'gg_files_scroll' },
              total === 0
                ? h('div', { className: 'gg_empty_sm' }, t('wt.clean'))
                : sections.map(sec => {
                  if (sec.items.length === 0) return null
                  return h('div', { key: sec.id, className: 'gg_wt_sec' },
                    h('div', { className: 'gg_wt_sec_head' },
                      h('span', null, sec.label),
                      h('span', { className: 'gg_count_pill' }, String(sec.items.length))),
                    sec.items.map(file => h('div', {
                      key: `${sec.id}:${file.path}`,
                      role: 'button',
                      tabIndex: 0,
                      className: 'gg_frow gg_ffile',
                      style: { paddingLeft: '10px' },
                      title: file.oldPath ? `${file.oldPath} → ${file.path}` : file.path,
                      onClick: () => onOpenFileDiff({ ...file, working: sec.working }),
                      onKeyDown: (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onOpenFileDiff({ ...file, working: sec.working })
                        }
                      },
                    },
                    h(StatusPill, { status: file.status }),
                    h('span', { className: 'gg_fname' }, file.path),
                    h('span', { className: 'gg_wt_row_acts' },
                      sec.id === 'staged'
                        ? h('button', {
                          type: 'button',
                          className: 'gg_fbtn',
                          title: t('wt.unstage'),
                          disabled: actionBusy,
                          onClick: (e) => { e.stopPropagation(); onUnstage({ filePath: file.path }) },
                        }, h(Icon, { name: 'minus', size: 12 }))
                        : h(Fragment, null,
                          h('button', {
                            type: 'button',
                            className: 'gg_fbtn',
                            title: t('wt.stage'),
                            disabled: actionBusy,
                            onClick: (e) => { e.stopPropagation(); onStage({ filePath: file.path }) },
                          }, h(Icon, { name: 'plus', size: 12 })),
                          h('button', {
                            type: 'button',
                            className: 'gg_fbtn gg_fbtn_danger',
                            title: t('wt.discard'),
                            disabled: actionBusy,
                            onClick: (e) => { e.stopPropagation(); onDiscard(file.path, sec.id === 'untracked') },
                          }, h(Icon, { name: 'undo', size: 12 }))),
                      onOpenFile && file.status !== 'D'
                        ? h('button', {
                          type: 'button',
                          className: 'gg_fbtn',
                          title: t('details.openFile'),
                          onClick: (e) => { e.stopPropagation(); onOpenFile(file.path) },
                        }, h(Icon, { name: 'external', size: 12 }))
                        : null))))
                }))))
      }

      const renderHeader = () => {
        if (detailMode === 'commit') return null
        if (detailMode === 'uncommitted') {
          return h('div', { className: 'gg_detail_head' },
            h('div', { className: 'gg_detail_title' },
              h('strong', null, t('wt.title')),
              status?.headBranch ? h('span', { className: 'gg_meta_chip' }, status.headBranch) : null),
            h('button', { type: 'button', className: 'gg_iconbtn', onClick: onClose, title: t('common.close') },
              h(Icon, { name: 'close', size: 14 })))
        }
        if (detailMode === 'compare' && compareData) {
          return h('div', { className: 'gg_detail_head' },
            h('div', { className: 'gg_detail_title' },
              h('strong', null, t('details.comparing')),
              h('code', { className: 'gg_sha_pill' }, compareData.from.shortHash),
              h('span', { className: 'gg_muted' }, '→'),
              h('code', { className: 'gg_sha_pill' }, compareData.to.shortHash),
              h('span', { className: 'gg_stats_inline' },
                t('details.files', { count: compareData.stats.filesChanged }),
                ' ',
                h('span', { className: 'gg_num_add' }, `+${compareData.stats.insertions}`),
                ' ',
                h('span', { className: 'gg_num_del' }, `-${compareData.stats.deletions}`))),
            h('div', { className: 'gg_detail_actions' },
              h('button', { type: 'button', className: 'gg_btn gg_btn_xs', onClick: onSwapCompare, title: t('details.swapCompare') },
                h(Icon, { name: 'swap', size: 12 }), t('details.swapCompare')),
              h('button', { type: 'button', className: 'gg_iconbtn', onClick: onClose, title: t('details.exitCompare') },
                h(Icon, { name: 'close', size: 14 }))))
        }
        return h('div', { className: 'gg_detail_head' },
          h('span', { className: 'gg_muted' }, t('common.loading')),
          h('button', { type: 'button', className: 'gg_iconbtn', onClick: onClose, title: t('common.close') },
            h(Icon, { name: 'close', size: 14 })))
      }

      const stats = detailMode === 'compare' ? compareData?.stats : commitDetails?.stats

      return h('section', { className: 'gg_detail', 'aria-label': t('details.commit') },
        renderHeader(),
        detailMode === 'uncommitted'
          ? renderWorkingTree()
          : h('div', {
            ref: splitContainerRef,
            className: resizingSplit ? 'gg_detail_body gg_detail_info_files is-resizing' : 'gg_detail_body gg_detail_info_files',
          },
          h('div', { className: 'gg_detail_meta_pane', style: { width: `${splitRatio}%` } },
            detailMode === 'commit' && !commitDetails
              ? h('div', { className: 'gg_meta_card gg_meta_loading_row' },
                h('span', { className: 'gg_muted' }, t('common.loading')),
                h('button', {
                  type: 'button',
                  className: 'gg_iconbtn gg_close_mobile',
                  title: t('common.close'),
                  onClick: onClose,
                }, h(Icon, { name: 'close', size: 13 })))
              : null,
            detailMode === 'commit' && commitDetails
              ? h('div', { className: 'gg_meta_card' },
                h('div', { className: 'gg_meta_row gg_meta_row_head' },
                  h('span', { className: 'gg_meta_k' }, t('details.commit')),
                  h('code', { className: 'gg_meta_v gg_mono gg_meta_sha', title: commitDetails.hash }, commitDetails.hash),
                  h('button', { type: 'button', className: 'gg_fbtn', onClick: () => onCopy(commitDetails.hash), title: t('common.copy') },
                    h(Icon, { name: 'copy', size: 11 })),
                  h('button', {
                    type: 'button',
                    className: 'gg_iconbtn gg_close_mobile',
                    title: t('common.close'),
                    onClick: onClose,
                  }, h(Icon, { name: 'close', size: 13 }))),
                commitDetails.parents.length > 0
                  ? h('div', { className: 'gg_meta_row' },
                    h('span', { className: 'gg_meta_k' }, t('details.parents')),
                    h('span', { className: 'gg_meta_v gg_parents' },
                      commitDetails.parents.map(p => h('button', {
                        key: p,
                        type: 'button',
                        className: 'gg_parent_link',
                        onClick: () => onJumpToCommit(p),
                      }, p.slice(0, 7)))))
                  : null,
                h('div', { className: 'gg_meta_row' },
                  h('span', { className: 'gg_meta_k' }, t('details.author')),
                  h('span', { className: 'gg_meta_v' },
                    commitDetails.author,
                    commitDetails.authorEmail ? h('span', { className: 'gg_meta_email' }, ` <${commitDetails.authorEmail}>`) : null,
                    ` · ${formatFullDate(commitDetails.authorDate)}`)),
                commitDetails.committer && (commitDetails.committer !== commitDetails.author || commitDetails.date !== commitDetails.authorDate)
                  ? h('div', { className: 'gg_meta_row' },
                    h('span', { className: 'gg_meta_k' }, t('details.committer')),
                    h('span', { className: 'gg_meta_v' },
                      commitDetails.committer,
                      commitDetails.committerEmail ? h('span', { className: 'gg_meta_email' }, ` <${commitDetails.committerEmail}>`) : null,
                      ` · ${formatFullDate(commitDetails.date)}`))
                  : null,
                h('pre', { className: 'gg_commit_body' },
                  commitDetails.body ? `${commitDetails.subject}\n\n${commitDetails.body}` : commitDetails.subject))
              : null,

            detailMode === 'compare' && compareData
              ? h('div', { className: 'gg_meta_card' },
                h('div', { className: 'gg_meta_row' },
                  h('span', { className: 'gg_meta_k' }, 'From'),
                  h('button', { type: 'button', className: 'gg_parent_link', onClick: () => onJumpToCommit(compareData.from.hash) }, compareData.from.shortHash),
                  h('span', { className: 'gg_meta_v gg_ellipsis' }, compareData.from.subject)),
                h('div', { className: 'gg_meta_row' },
                  h('span', { className: 'gg_meta_k' }, 'To'),
                  h('button', { type: 'button', className: 'gg_parent_link', onClick: () => onJumpToCommit(compareData.to.hash) }, compareData.to.shortHash),
                  h('span', { className: 'gg_meta_v gg_ellipsis' }, compareData.to.subject)))
              : null),

          h('div', {
            className: resizingSplit ? 'gg_detail_resizer is-active' : 'gg_detail_resizer',
            role: 'separator',
            'aria-orientation': 'vertical',
            onMouseDown: startSplitResize,
            onDoubleClick: resetSplitRatio,
          }),

          h('div', { className: 'gg_detail_files_pane' },
            h('div', { className: 'gg_files_bar' },
              h('span', { className: 'gg_files_summary' },
                stats
                  ? h(Fragment, null,
                    t('details.files', { count: stats.filesChanged }),
                    ' ',
                    h('span', { className: 'gg_num_add' }, `+${stats.insertions}`),
                    ' ',
                    h('span', { className: 'gg_num_del' }, `-${stats.deletions}`))
                  : t('common.loading')),
              h('div', { className: 'gg_files_tools' },
                h('span', { className: 'gg_diff_hint' }, t('details.openDiffHint')),
                h('button', {
                  type: 'button',
                  className: 'gg_iconbtn',
                  title: prefs.fileView === 'tree' ? t('details.listView') : t('details.treeView'),
                  onClick: onToggleFileView,
                }, h(Icon, { name: prefs.fileView === 'tree' ? 'list' : 'tree', size: 13 })),
                detailMode === 'commit'
                  ? h('button', {
                    type: 'button',
                    className: 'gg_iconbtn gg_close_desktop',
                    title: t('common.close'),
                    onClick: onClose,
                  }, h(Icon, { name: 'close', size: 13 }))
                  : null)),

              files.length > 6
                ? h('div', { className: 'gg_files_filter' },
                  h('input', {
                    type: 'text',
                    className: 'gg_input gg_input_sm',
                    value: fileFilter,
                    placeholder: t('details.filesFilter'),
                    onChange: e => setFileFilter(e.target.value),
                  }))
                : null,

              h('div', { className: 'gg_files_scroll' },
                filteredFiles.length === 0
                  ? h('div', { className: 'gg_empty_sm' }, t('details.noFiles'))
                  : prefs.fileView === 'tree'
                    ? h(FileTreeNode, {
                      node: tree,
                      depth: 0,
                      collapsedDirs,
                      onToggleDir: toggleDir,
                      selectedKey: null,
                      onSelect: onOpenFileDiff,
                      onOpenFile,
                      t,
                    })
                    : filteredFiles.map(file => h('div', {
                      key: file.path,
                      role: 'button',
                      tabIndex: 0,
                      className: 'gg_frow gg_ffile',
                      style: { paddingLeft: '10px' },
                      title: file.oldPath ? `${file.oldPath} → ${file.path}` : file.path,
                      onClick: () => onOpenFileDiff(file),
                      onKeyDown: (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onOpenFileDiff(file)
                        }
                      },
                    },
                    h(StatusPill, { status: file.status }),
                    h('span', { className: 'gg_fname' }, file.path),
                    file.binary
                      ? h('span', { className: 'gg_fnum gg_fnum_bin' }, 'bin')
                      : (file.insertions > 0 || file.deletions > 0
                        ? h('span', { className: 'gg_fnum' },
                          file.insertions > 0 ? h('span', { className: 'gg_num_add' }, `+${file.insertions}`) : null,
                          file.deletions > 0 ? h('span', { className: 'gg_num_del' }, `-${file.deletions}`) : null)
                        : null),
                    onOpenFile && file.status !== 'D'
                      ? h('button', {
                        type: 'button',
                        className: 'gg_fbtn',
                        title: t('details.openFile'),
                        onClick: (e) => { e.stopPropagation(); onOpenFile(file.path) },
                      }, h(Icon, { name: 'external', size: 12 }))
                      : null))))))
    }

    // -----------------------------------------------------------------------
    // Branch Filter Dropdown & Settings Popover
    // -----------------------------------------------------------------------

    function BranchDropdown({ branches, remoteBranches, showRemotes, selectedBranches, onChange, t }) {
      const [open, setOpen] = useState(false)
      const [filter, setFilter] = useState('')
      const wrapRef = useRef(null)

      useEffect(() => {
        if (!open || typeof window === 'undefined') return () => {}
        const onDown = (e) => {
          if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false)
        }
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
        window.addEventListener('mousedown', onDown, true)
        window.addEventListener('keydown', onKey)
        return () => {
          window.removeEventListener('mousedown', onDown, true)
          window.removeEventListener('keydown', onKey)
        }
      }, [open])

      const q = filter.trim().toLowerCase()
      const filteredLocals = branches.filter(b => !q || b.name.toLowerCase().includes(q))
      const filteredRemotes = showRemotes ? remoteBranches.filter(b => !q || b.name.toLowerCase().includes(q)) : []

      const label = selectedBranches.length === 0
        ? t('toolbar.allBranches')
        : selectedBranches.length === 1
          ? selectedBranches[0]
          : `${selectedBranches[0]} +${selectedBranches.length - 1}`

      const toggleOne = (name) => {
        const set = new Set(selectedBranches)
        if (set.has(name)) set.delete(name)
        else set.add(name)
        onChange([...set])
      }

      return h('div', { className: 'gg_pop_wrap', ref: wrapRef },
        h('button', {
          type: 'button',
          className: selectedBranches.length > 0 ? 'gg_tb_btn is-active' : 'gg_tb_btn',
          onClick: () => setOpen(v => !v),
          title: t('toolbar.branches'),
          'aria-expanded': open,
        },
        h(Icon, { name: 'branch', size: 13 }),
        h('span', { className: 'gg_tb_text' }, label),
        h(Icon, { name: 'chevronDown', size: 11 })),

        open
          ? h('div', { className: 'gg_popover gg_branch_pop' },
            h('input', {
              type: 'text',
              className: 'gg_input gg_input_sm',
              value: filter,
              autoFocus: true,
              placeholder: t('toolbar.filterBranches'),
              onChange: e => setFilter(e.target.value),
            }),
            h('div', { className: 'gg_pop_list' },
              h('button', {
                type: 'button',
                className: selectedBranches.length === 0 ? 'gg_pop_item is-active' : 'gg_pop_item',
                onClick: () => { onChange([]); setOpen(false) },
              },
              h('span', { className: 'gg_pop_check' }, selectedBranches.length === 0 ? h(Icon, { name: 'check', size: 12 }) : null),
              h('span', null, t('toolbar.allBranches'))),
              filteredLocals.length > 0 ? h('div', { className: 'gg_pop_sec' }, t('toolbar.localBranches')) : null,
              filteredLocals.map(b => {
                const picked = selectedBranches.includes(b.name)
                return h('button', {
                  key: `l:${b.name}`,
                  type: 'button',
                  className: picked ? 'gg_pop_item is-active' : 'gg_pop_item',
                  onClick: () => toggleOne(b.name),
                },
                h('span', { className: 'gg_pop_check' }, picked ? h(Icon, { name: 'check', size: 12 }) : null),
                h('span', { className: b.current ? 'gg_pop_bold gg_ellipsis' : 'gg_ellipsis' }, b.name),
                b.current ? h('span', { className: 'gg_head_tag' }, 'HEAD') : null)
              }),
              filteredRemotes.length > 0 ? h('div', { className: 'gg_pop_sec' }, t('toolbar.remoteBranches')) : null,
              filteredRemotes.map(b => {
                const picked = selectedBranches.includes(b.name)
                return h('button', {
                  key: `r:${b.name}`,
                  type: 'button',
                  className: picked ? 'gg_pop_item is-active' : 'gg_pop_item',
                  onClick: () => toggleOne(b.name),
                },
                h('span', { className: 'gg_pop_check' }, picked ? h(Icon, { name: 'check', size: 12 }) : null),
                h('span', { className: 'gg_ellipsis' }, b.name))
              })))
          : null)
    }

    function SettingsPopover({ prefs, onUpdatePrefs, t }) {
      const [open, setOpen] = useState(false)
      const wrapRef = useRef(null)

      useEffect(() => {
        if (!open || typeof window === 'undefined') return () => {}
        const onDown = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false) }
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
        window.addEventListener('mousedown', onDown, true)
        window.addEventListener('keydown', onKey)
        return () => {
          window.removeEventListener('mousedown', onDown, true)
          window.removeEventListener('keydown', onKey)
        }
      }, [open])

      return h('div', { className: 'gg_pop_wrap', ref: wrapRef },
        h('button', {
          type: 'button',
          className: open ? 'gg_iconbtn is-active' : 'gg_iconbtn',
          title: t('toolbar.settings'),
          onClick: () => setOpen(v => !v),
        }, h(Icon, { name: 'settings', size: 14 })),

        open
          ? h('div', { className: 'gg_popover gg_settings_pop' },
            h('div', { className: 'gg_set_row' },
              h('span', null, t('toolbar.order')),
              h('select', {
                className: 'gg_select_sm',
                value: prefs.order,
                onChange: e => onUpdatePrefs({ order: e.target.value }),
              },
              h('option', { value: 'date' }, t('toolbar.order.date')),
              h('option', { value: 'author-date' }, t('toolbar.order.author-date')),
              h('option', { value: 'topo' }, t('toolbar.order.topo')))),
            h('div', { className: 'gg_set_row' },
              h('span', null, t('settings.graphStyle')),
              h('div', { className: 'gg_seg' },
                h('button', { type: 'button', className: prefs.graphStyle === 'rounded' ? 'gg_seg_btn is-active' : 'gg_seg_btn', onClick: () => onUpdatePrefs({ graphStyle: 'rounded' }) }, t('settings.graphStyle.rounded')),
                h('button', { type: 'button', className: prefs.graphStyle === 'angular' ? 'gg_seg_btn is-active' : 'gg_seg_btn', onClick: () => onUpdatePrefs({ graphStyle: 'angular' }) }, t('settings.graphStyle.angular')))),
            h('div', { className: 'gg_set_row' },
              h('span', null, t('settings.dateFormat')),
              h('div', { className: 'gg_seg' },
                h('button', { type: 'button', className: prefs.dateFormat === 'relative' ? 'gg_seg_btn is-active' : 'gg_seg_btn', onClick: () => onUpdatePrefs({ dateFormat: 'relative' }) }, t('settings.dateFormat.relative')),
                h('button', { type: 'button', className: prefs.dateFormat === 'datetime' ? 'gg_seg_btn is-active' : 'gg_seg_btn', onClick: () => onUpdatePrefs({ dateFormat: 'datetime' }) }, t('settings.dateFormat.datetime')))),
            h('div', { className: 'gg_set_row' },
              h('span', null, t('settings.diffMode')),
              h('div', { className: 'gg_seg' },
                h('button', { type: 'button', className: prefs.diffMode === 'split' ? 'gg_seg_btn is-active' : 'gg_seg_btn', onClick: () => onUpdatePrefs({ diffMode: 'split' }) }, t('settings.diffMode.split')),
                h('button', { type: 'button', className: prefs.diffMode === 'unified' ? 'gg_seg_btn is-active' : 'gg_seg_btn', onClick: () => onUpdatePrefs({ diffMode: 'unified' }) }, t('settings.diffMode.unified')))),
            h('div', { className: 'gg_set_checks' },
              h('label', { className: 'gg_checkbox gg_checkbox_sm' },
                h('input', { type: 'checkbox', checked: prefs.showRemoteBranches, onChange: e => onUpdatePrefs({ showRemoteBranches: e.target.checked }) }),
                h('span', null, t('toolbar.showRemotes'))),
              h('label', { className: 'gg_checkbox gg_checkbox_sm' },
                h('input', { type: 'checkbox', checked: prefs.showTags, onChange: e => onUpdatePrefs({ showTags: e.target.checked }) }),
                h('span', null, t('toolbar.showTags'))),
              h('label', { className: 'gg_checkbox gg_checkbox_sm' },
                h('input', { type: 'checkbox', checked: prefs.showStashes, onChange: e => onUpdatePrefs({ showStashes: e.target.checked }) }),
                h('span', null, t('toolbar.showStashes')))))
          : null)
    }

    // -----------------------------------------------------------------------
    // Error Boundary & Style Bridge
    // -----------------------------------------------------------------------

    class PaneErrorBoundary extends Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }
      static getDerivedStateFromError(error) {
        return { error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }
      }
      render() {
        if (this.state.error !== null) {
          return h('div', { className: 'gg_root gg_state_wrap' },
            h('strong', null, this.props.t ? this.props.t('state.crashTitle') : 'Git Graph error'),
            h('p', { className: 'gg_state_hint' }, this.state.error),
            h('button', {
              type: 'button',
              className: 'gg_btn',
              onClick: () => this.setState({ error: null }),
            }, this.props.t ? this.props.t('common.retry') : 'Retry'))
        }
        return this.props.children
      }
    }

    function StyleBridge({ rootRef }) {
      useEffect(() => {
        const doc = rootRef.current?.ownerDocument
        if (!doc || !doc.head) return undefined
        if (doc.head.querySelector('style[data-plugin-css="@local/dsh-git-graph"]')) return undefined
        const style = doc.createElement('style')
        style.setAttribute('data-plugin-css', '@local/dsh-git-graph')
        style.textContent = CSS
        doc.head.appendChild(style)
        return () => { style.remove() }
      }, [rootRef])
      return null
    }

    // -----------------------------------------------------------------------
    // Main Git Graph Workspace Component (rendered per session tab)
    // -----------------------------------------------------------------------

    function GitGraphWorkspace({ cwd, sessionId, tabActions, openResourceFallback, t }) {
      const prefs = useSharedPrefs()
      const cacheKey = cwd ? `${sessionId || ''}::${cwd}` : ''
      const initialCacheRef = useRef(undefined)
      if (initialCacheRef.current === undefined) {
        initialCacheRef.current = cacheKey ? (graphViewCache.get(cacheKey) ?? null) : null
      }
      const initialCache = initialCacheRef.current

      const [repos, setRepos] = useState(() => initialCache?.repos ?? [])
      const [activeRepo, setActiveRepo] = useState(() => initialCache?.activeRepo ?? null)
      const [notRepo, setNotRepo] = useState(() => initialCache?.notRepo ?? false)
      const [graph, setGraph] = useState(() => initialCache?.graph ?? null)
      const [loading, setLoading] = useState(() => (initialCache ? false : true))
      const [loadingMore, setLoadingMore] = useState(false)
      const [error, setError] = useState(null)
      const [selectedBranches, setSelectedBranches] = useState(() => initialCache?.selectedBranches ?? [])

      // Search state
      const [searchOpen, setSearchOpen] = useState(false)
      const [searchQuery, setSearchQuery] = useState('')
      const [searchCase, setSearchCase] = useState(false)
      const [searchRegex, setSearchRegex] = useState(false)
      const [searchFilterOnly, setSearchFilterOnly] = useState(false)
      const [matchIdx, setMatchIdx] = useState(0)

      // Selection, details & compare state
      const [detailMode, setDetailMode] = useState(() => initialCache?.detailMode ?? null) // null | 'commit' | 'compare' | 'uncommitted'
      const [selectedHash, setSelectedHash] = useState(() => initialCache?.selectedHash ?? null)
      const [compareAnchor, setCompareAnchor] = useState(() => initialCache?.compareAnchor ?? null)
      const [commitDetails, setCommitDetails] = useState(() => initialCache?.commitDetails ?? null)
      const [compareData, setCompareData] = useState(() => initialCache?.compareData ?? null)

      const savedHeightRatio = clampDetailHeightRatio(prefs.detailHeightRatio)
      const [detailHeightRatio, setDetailHeightRatio] = useState(savedHeightRatio)
      const [resizingDetailHeight, setResizingDetailHeight] = useState(false)
      const [paneHeight, setPaneHeight] = useState(0)

      const rootRef = useRef(null)
      const inlineCardRef = useRef(null)
      const detailHeightRatioRef = useRef(savedHeightRatio)
      const searchInputRef = useRef(null)
      const rowRefs = useRef(new Map())
      const hydratedCacheKeyRef = useRef(initialCache ? cacheKey : null)
      const loadedQueryKeyRef = useRef(initialCache?.queryKey ?? null)

      useEffect(() => {
        if (!resizingDetailHeight) {
          detailHeightRatioRef.current = savedHeightRatio
          setDetailHeightRatio(savedHeightRatio)
        }
      }, [savedHeightRatio, resizingDetailHeight])

      useEffect(() => {
        const el = rootRef.current
        const measure = () => {
          const hPx = el?.getBoundingClientRect?.().height || (typeof window !== 'undefined' ? window.innerHeight : 0) || 0
          if (hPx > 0) setPaneHeight(prev => (Math.abs(prev - hPx) > 1 ? hPx : prev))
        }
        measure()
        if (typeof ResizeObserver === 'function' && el) {
          const ro = new ResizeObserver(measure)
          ro.observe(el)
          return () => ro.disconnect()
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('resize', measure)
          return () => window.removeEventListener('resize', measure)
        }
        return undefined
      }, [cwd, notRepo])

      const startDetailHeightResize = useCallback((e) => {
        if (typeof window === 'undefined') return
        e.preventDefault()
        e.stopPropagation()
        const pageH = rootRef.current?.getBoundingClientRect?.().height || window.innerHeight || 0
        if (pageH <= 0) return
        const startH = inlineCardRef.current?.getBoundingClientRect?.().height || (pageH * detailHeightRatioRef.current)
        const startY = e.clientY
        const minH = pageH * DETAIL_HEIGHT_MIN_RATIO
        const maxH = pageH * DETAIL_HEIGHT_MAX_RATIO
        setResizingDetailHeight(true)
        const docBody = rootRef.current?.ownerDocument?.body
        const prevSelect = docBody ? docBody.style.userSelect : ''
        const prevCursor = docBody ? docBody.style.cursor : ''
        if (docBody) {
          docBody.style.userSelect = 'none'
          docBody.style.cursor = 'row-resize'
        }
        const onMove = (ev) => {
          const nextH = Math.min(maxH, Math.max(minH, startH + (ev.clientY - startY)))
          const nextRatio = clampDetailHeightRatio(nextH / pageH)
          detailHeightRatioRef.current = nextRatio
          setDetailHeightRatio(nextRatio)
        }
        const onUp = () => {
          setResizingDetailHeight(false)
          if (docBody) {
            docBody.style.userSelect = prevSelect
            docBody.style.cursor = prevCursor
          }
          window.removeEventListener('mousemove', onMove)
          window.removeEventListener('mouseup', onUp)
          updateSharedPrefs({ detailHeightRatio: Math.round(detailHeightRatioRef.current * 1000) / 1000 })
        }
        window.addEventListener('mousemove', onMove)
        window.addEventListener('mouseup', onUp)
      }, [])

      const resetDetailHeight = useCallback(() => {
        detailHeightRatioRef.current = DETAIL_HEIGHT_DEFAULT_RATIO
        setDetailHeightRatio(DETAIL_HEIGHT_DEFAULT_RATIO)
        updateSharedPrefs({ detailHeightRatio: DETAIL_HEIGHT_DEFAULT_RATIO })
      }, [])

      // Menus, dialogs, toasts
      const [contextMenu, setContextMenu] = useState(null)
      const [dialog, setDialog] = useState(null)
      const [actionBusy, setActionBusy] = useState(false)
      const [fetching, setFetching] = useState(false)
      const [toast, setToast] = useState(null)
      const toastTimer = useRef(null)

      const requestSeq = useRef(0)
      const discoverSeq = useRef(0)
      const activeRepoRef = useRef(activeRepo)
      activeRepoRef.current = activeRepo

      const showToast = useCallback((kind, text) => {
        if (toastTimer.current) clearTimeout(toastTimer.current)
        setToast({ kind, text })
        toastTimer.current = setTimeout(() => {
          toastTimer.current = null
          setToast(null)
        }, kind === 'error' ? 7000 : 3500)
      }, [])

      useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current) }, [])

      const updatePrefs = updateSharedPrefs

      // Fetch graph data for a repo
      const loadGraph = useCallback(async (repoPath, options = {}) => {
        if (!cwd || !repoPath) return
        const seq = requestSeq.current + 1
        requestSeq.current = seq
        const append = options.append === true
        const skip = append ? (options.skip ?? 0) : 0
        const queryBranches = options.branches ?? selectedBranches
        if (!append) {
          loadedQueryKeyRef.current = buildGraphQueryKey(repoPath, prefs, queryBranches)
        }
        if (append) setLoadingMore(true)
        else setLoading(true)
        setError(null)
        try {
          const data = await api({
            op: 'graph',
            cwd,
            repoPath,
            skip,
            branches: queryBranches,
            showRemoteBranches: prefs.showRemoteBranches,
            showTags: prefs.showTags,
            showStashes: prefs.showStashes,
            order: prefs.order,
          })
          if (seq !== requestSeq.current) return
          setGraph(prev => {
            if (!append || !prev || prev.repoPath !== data.repoPath) return data
            const seen = new Set(prev.commits.map(c => c.hash))
            const merged = [...prev.commits]
            for (const c of data.commits) {
              if (!seen.has(c.hash)) {
                seen.add(c.hash)
                merged.push(c)
              }
            }
            return { ...data, commits: merged }
          })
          setCwdSummary(cwd, {
            branch: data.status.headBranch || (data.status.detached ? 'HEAD' : null),
            detached: data.status.detached,
            totalChanges: data.status.totalChanges,
            ahead: data.status.ahead,
            behind: data.status.behind,
            operation: data.status.operation,
          })
        } catch (err) {
          if (seq !== requestSeq.current) return
          setError(err instanceof Error ? err.message : String(err))
        } finally {
          if (seq === requestSeq.current) {
            setLoading(false)
            setLoadingMore(false)
          }
        }
      }, [cwd, prefs.order, prefs.showRemoteBranches, prefs.showStashes, prefs.showTags, selectedBranches])

      // Discover repos when session cwd changes or on manual refresh
      const discoverReposForCwd = useCallback(async (preferredRepo = null) => {
        if (!cwd) return
        const seq = discoverSeq.current + 1
        discoverSeq.current = seq
        setLoading(true)
        setError(null)
        try {
          const info = await api({ op: 'discover', cwd })
          if (seq !== discoverSeq.current) return
          const nextRepos = Array.isArray(info.repos) ? info.repos : []
          setRepos(nextRepos)
          const desired = preferredRepo ?? activeRepoRef.current
          const target = desired && nextRepos.some(r => r.path === desired)
            ? desired
            : info.primaryRepo
          if (!target) {
            activeRepoRef.current = null
            loadedQueryKeyRef.current = null
            setActiveRepo(null)
            setNotRepo(true)
            setGraph(null)
            setSelectedBranches([])
            setDetailMode(null)
            setSelectedHash(null)
            setCompareAnchor(null)
            setCommitDetails(null)
            setCompareData(null)
            setLoading(false)
            setCwdSummary(cwd, null)
            return
          }
          setNotRepo(false)
          if (activeRepoRef.current === target) {
            await loadGraph(target, { append: false })
            return
          }
          if (activeRepoRef.current !== null) {
            setSelectedBranches([])
            setDetailMode(null)
            setSelectedHash(null)
            setCompareAnchor(null)
            setCommitDetails(null)
            setCompareData(null)
          }
          loadedQueryKeyRef.current = null
          activeRepoRef.current = target
          setActiveRepo(target)
        } catch (err) {
          if (seq !== discoverSeq.current) return
          setError(err instanceof Error ? err.message : String(err))
          setLoading(false)
        }
      }, [cwd, loadGraph])

      // Hydrate from cache or discover repos when session cwd changes (never resets on tab switch)
      useEffect(() => {
        if (cacheKey && hydratedCacheKeyRef.current === cacheKey) return
        discoverSeq.current += 1
        const cached = cacheKey ? graphViewCache.get(cacheKey) : null
        hydratedCacheKeyRef.current = cacheKey || null
        if (cached) {
          loadedQueryKeyRef.current = cached.queryKey ?? null
          activeRepoRef.current = cached.activeRepo ?? null
          setRepos(cached.repos ?? [])
          setActiveRepo(cached.activeRepo ?? null)
          setNotRepo(cached.notRepo === true)
          setGraph(cached.graph ?? null)
          setSelectedBranches(cached.selectedBranches ?? [])
          setDetailMode(cached.detailMode ?? null)
          setSelectedHash(cached.selectedHash ?? null)
          setCompareAnchor(cached.compareAnchor ?? null)
          setCommitDetails(cached.commitDetails ?? null)
          setCompareData(cached.compareData ?? null)
          setLoading(false)
          setError(null)
          return
        }
        loadedQueryKeyRef.current = null
        activeRepoRef.current = null
        setSelectedBranches([])
        setActiveRepo(null)
        setNotRepo(false)
        setGraph(null)
        setDetailMode(null)
        setSelectedHash(null)
        setCompareAnchor(null)
        setCommitDetails(null)
        setCompareData(null)
        if (cwd) void discoverReposForCwd()
      }, [cacheKey, cwd])

      // Single authoritative loader whenever activeRepo or query options actually change
      const currentQueryKey = activeRepo ? buildGraphQueryKey(activeRepo, prefs, selectedBranches) : null
      useEffect(() => {
        if (!activeRepo || !currentQueryKey) return
        if (loadedQueryKeyRef.current === currentQueryKey) return
        loadedQueryKeyRef.current = currentQueryKey
        void loadGraph(activeRepo, { append: false })
      }, [activeRepo, currentQueryKey, loadGraph])

      // Keep in-memory session cache up to date so switching tabs/remounting restores exact state
      useEffect(() => {
        if (!cacheKey || (!graph && !notRepo)) return
        setBoundedCache(graphViewCache, cacheKey, {
          repos,
          activeRepo,
          notRepo,
          graph,
          selectedBranches,
          detailMode,
          selectedHash,
          compareAnchor,
          commitDetails,
          compareData,
          queryKey: loadedQueryKeyRef.current,
        }, 20)
      }, [cacheKey, repos, activeRepo, notRepo, graph, selectedBranches, detailMode, selectedHash, compareAnchor, commitDetails, compareData])

      const refreshCurrent = useCallback(() => {
        invalidateWorkingDiffs({ repoPath: activeRepo })
        void discoverReposForCwd()
      }, [activeRepo, discoverReposForCwd])

      // Bind DSH right-sidebar refresh shortcut command (manual refresh only)
      useEffect(() => {
        if (!tabActions || typeof tabActions.bindCommands !== 'function') return undefined
        return tabActions.bindCommands({ refresh: refreshCurrent })
      }, [tabActions, refreshCurrent])

      // Open single commit details (metadata, full message, and changed files)
      const openCommitDetails = useCallback(async (commit) => {
        if (!activeRepo || !commit) return
        setDetailMode('commit')
        setSelectedHash(commit.hash)
        setCompareAnchor(null)
        setCompareData(null)
        setCommitDetails(null)
        try {
          const details = await api({
            op: 'commitDetails',
            cwd,
            repoPath: activeRepo,
            hash: commit.hash,
            isStash: commit.isStash === true,
          })
          setCommitDetails(details)
        } catch (err) {
          showToast('error', err instanceof Error ? err.message : String(err))
        }
      }, [activeRepo, cwd, showToast])

      // Open commit-to-commit comparison
      const openCompare = useCallback(async (fromHash, toHash) => {
        if (!activeRepo || !fromHash || !toHash || fromHash === toHash) return
        setDetailMode('compare')
        setSelectedHash(toHash)
        setCompareAnchor(fromHash)
        setCommitDetails(null)
        setCompareData(null)
        try {
          const data = await api({
            op: 'compareCommits',
            cwd,
            repoPath: activeRepo,
            fromHash,
            toHash,
          })
          setCompareData(data)
        } catch (err) {
          showToast('error', err instanceof Error ? err.message : String(err))
        }
      }, [activeRepo, cwd, showToast])

      // Open uncommitted changes view
      const openUncommitted = useCallback(() => {
        setDetailMode('uncommitted')
        setSelectedHash('__UNCOMMITTED__')
        setCompareAnchor(null)
        setCommitDetails(null)
        setCompareData(null)
      }, [])

      // Build unified display rows (optional Uncommitted row + commits)
      const displayCommits = useMemo(() => {
        if (!graph) return []
        const list = []
        if (graph.status && graph.status.totalChanges > 0) {
          list.push({
            hash: '__UNCOMMITTED__',
            shortHash: '*',
            parents: graph.status.headOid ? [graph.status.headOid] : [],
            author: '*',
            authorEmail: '',
            date: 0,
            subject: t('row.uncommitted'),
            isUncommitted: true,
            isStash: false,
            refs: [],
          })
        }
        for (const c of graph.commits) list.push(c)
        return list
      }, [graph, t])

      // Search matcher & matches
      const searchMatcher = useMemo(() => {
        const q = searchQuery.trim()
        if (!q) return null
        try {
          const pattern = searchRegex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          return new RegExp(pattern, searchCase ? 'g' : 'gi')
        } catch {
          return null
        }
      }, [searchQuery, searchCase, searchRegex])

      const matchedHashes = useMemo(() => {
        if (!searchMatcher) return null
        const hits = []
        for (const c of displayCommits) {
          if (c.isUncommitted) continue
          const refNames = (c.refs || []).map(r => r.name).join(' ')
          const haystack = `${c.subject}\n${c.hash}\n${c.author}\n${c.authorEmail}\n${refNames}`
          searchMatcher.lastIndex = 0
          if (searchMatcher.test(haystack)) hits.push(c.hash)
        }
        return hits
      }, [displayCommits, searchMatcher])

      const matchedSet = useMemo(() => (matchedHashes ? new Set(matchedHashes) : null), [matchedHashes])

      const visibleCommits = useMemo(() => {
        if (!searchFilterOnly || !matchedSet) return displayCommits
        return displayCommits.filter(c => matchedSet.has(c.hash))
      }, [displayCommits, searchFilterOnly, matchedSet])

      // Compute DAG lane layout for visible commits
      const layout = useMemo(() => {
        return computeGraphLayout(visibleCommits, graph?.status?.headOid ?? null)
      }, [visibleCommits, graph?.status?.headOid])

      const graphWidth = Math.max(40, GRAPH_PAD_X * 2 + Math.max(0, layout.maxCols - 1) * COL_WIDTH + 6)

      // Scroll to a commit hash and select it
      const jumpToCommit = useCallback((hash) => {
        const found = visibleCommits.find(c => c.hash === hash || c.hash.startsWith(hash))
        if (!found) {
          showToast('info', `Commit ${hash.slice(0, 7)} is not in the currently loaded range`)
          return
        }
        const el = rowRefs.current.get(found.hash)
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ block: 'center', behavior: 'smooth' })
        }
        void openCommitDetails(found)
      }, [visibleCommits, openCommitDetails, showToast])

      // Search prev/next navigation
      const stepMatch = useCallback((dir) => {
        if (!matchedHashes || matchedHashes.length === 0) return
        setMatchIdx(prev => {
          const next = (prev + dir + matchedHashes.length) % matchedHashes.length
          const hash = matchedHashes[next]
          const el = rowRefs.current.get(hash)
          if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' })
          setSelectedHash(hash)
          return next
        })
      }, [matchedHashes])

      useEffect(() => {
        setMatchIdx(0)
      }, [searchQuery, searchCase, searchRegex])

      // Keyboard navigation (Ctrl/Cmd+F, Up/Down, Enter, Escape)
      const handleRootKeyDown = useCallback((e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
          e.preventDefault()
          setSearchOpen(true)
          setTimeout(() => searchInputRef.current?.focus(), 0)
          return
        }
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) {
          return
        }
        if (e.key === 'Escape') {
          if (contextMenu) { setContextMenu(null); return }
          if (searchOpen) { setSearchOpen(false); setSearchQuery(''); return }
          if (detailMode) { setDetailMode(null); setCompareAnchor(null); return }
        }
        if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && visibleCommits.length > 0) {
          e.preventDefault()
          const curIdx = visibleCommits.findIndex(c => c.hash === selectedHash)
          const delta = e.key === 'ArrowDown' ? 1 : -1
          const nextIdx = curIdx < 0 ? 0 : Math.min(Math.max(curIdx + delta, 0), visibleCommits.length - 1)
          const target = visibleCommits[nextIdx]
          if (target) {
            setSelectedHash(target.hash)
            const el = rowRefs.current.get(target.hash)
            if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' })
            if (detailMode === 'commit' && !target.isUncommitted) void openCommitDetails(target)
            else if (detailMode && target.isUncommitted) openUncommitted()
          }
        }
        if (e.key === 'Enter' && selectedHash) {
          const target = visibleCommits.find(c => c.hash === selectedHash)
          if (target) {
            if (target.isUncommitted) {
              if (detailMode === 'uncommitted') setDetailMode(null)
              else openUncommitted()
            } else if ((detailMode === 'commit' || detailMode === 'compare') && selectedHash === target.hash) {
              setDetailMode(null)
              setCompareAnchor(null)
            } else {
              void openCommitDetails(target)
            }
          }
        }
      }, [contextMenu, detailMode, openCommitDetails, openUncommitted, searchOpen, selectedHash, visibleCommits])

      // Execute a mutating git action and refresh
      const runAction = useCallback(async (op, params, label) => {
        if (!activeRepo && op !== 'initRepo') return false
        setActionBusy(true)
        try {
          const res = await api({ op, cwd, ...(activeRepo ? { repoPath: activeRepo } : {}), ...params })
          showToast('ok', res?.output ? `${label}: ${res.output.split('\n')[0]}` : fill(t('toast.done'), { action: label }))
          if (op === 'initRepo') {
            await discoverReposForCwd(res?.repoPath ?? cwd)
          } else {
            invalidateWorkingDiffs({ repoPath: activeRepo })
            await loadGraph(activeRepo, { append: false })
            if (op === 'commit' && detailMode === 'uncommitted') {
              setDetailMode(null)
            }
          }
          return true
        } catch (err) {
          showToast('error', err instanceof Error ? err.message : String(err))
          return false
        } finally {
          setActionBusy(false)
        }
      }, [activeRepo, cwd, detailMode, discoverReposForCwd, loadGraph, showToast, t])

      const handleCopy = useCallback((value) => {
        void copyToClipboard(value).then(() => {
          showToast('ok', fill(t('toast.copied'), { text: value.length > 24 ? `${value.slice(0, 24)}…` : value }))
        })
      }, [showToast, t])

      const openResourceAddress = useCallback((address) => {
        if (!address) return
        if (tabActions && typeof tabActions.openResource === 'function') {
          tabActions.openResource(address)
          return
        }
        if (typeof openResourceFallback === 'function') {
          openResourceFallback(address)
        }
      }, [openResourceFallback, tabActions])

      const canOpenResource = (tabActions && typeof tabActions.openResource === 'function')
        || typeof openResourceFallback === 'function'

      const handleOpenFileInDsh = useCallback((relPath) => {
        if (!activeRepo || !sessionId || !canOpenResource) return
        const full = joinRepoFile(activeRepo, relPath)
        openResourceAddress(sessionFileAddress(sessionId, full))
      }, [activeRepo, canOpenResource, openResourceAddress, sessionId])

      const openFileDiffTab = useCallback((file) => {
        if (!activeRepo || !file || !file.path) return
        let address = null
        let isWorking = false
        if (detailMode === 'uncommitted' || file.working) {
          isWorking = true
          address = diffAddress({
            mode: 'working',
            working: file.working || 'unstaged',
            repoPath: activeRepo,
            filePath: file.path,
            oldPath: file.oldPath || null,
          })
        } else if (detailMode === 'compare' && compareData) {
          address = diffAddress({
            mode: 'compare',
            fromHash: compareData.from.hash,
            toHash: compareData.to.hash,
            repoPath: activeRepo,
            filePath: file.path,
            oldPath: file.oldPath || null,
          })
        } else if (commitDetails) {
          address = diffAddress({
            mode: 'commit',
            hash: commitDetails.hash,
            isStash: commitDetails.isStash === true,
            repoPath: activeRepo,
            filePath: file.path,
            oldPath: file.oldPath || null,
          })
        }
        if (address) {
          if (isWorking) invalidateWorkingDiffs({ repoPath: activeRepo, address })
          openResourceAddress(address)
        }
      }, [activeRepo, commitDetails, compareData, detailMode, openResourceAddress])

      // Dialog triggers
      const openDialogFor = useCallback((kind, target) => {
        const curBranch = graph?.status?.headBranch || 'HEAD'
        if (kind === 'createBranch') {
          setDialog({
            kind: 'createBranch',
            title: t('dialog.createBranch.title'),
            body: `Start point: ${target.shortHash} — ${target.subject}`,
            textLabel: t('dialog.createBranch.name'),
            textPlaceholder: 'feature/my-branch',
            check1Label: t('dialog.createBranch.checkout'),
            initialCheck1: true,
            payload: { startPoint: target.hash },
          })
        } else if (kind === 'renameBranch') {
          setDialog({
            kind: 'renameBranch',
            title: t('dialog.renameBranch.title'),
            textLabel: t('dialog.renameBranch.newName'),
            initialText: target.name,
            payload: { oldName: target.name },
          })
        } else if (kind === 'deleteBranch') {
          setDialog({
            kind: 'deleteBranch',
            title: t('dialog.deleteBranch.title'),
            body: fill(t('dialog.deleteBranch.body'), { name: target.name }),
            check1Label: t('dialog.deleteBranch.force'),
            danger: true,
            payload: { name: target.name },
          })
        } else if (kind === 'deleteRemoteBranch') {
          setDialog({
            kind: 'deleteRemoteBranch',
            title: t('dialog.deleteRemoteBranch.title'),
            body: fill(t('dialog.deleteRemoteBranch.body'), { name: target.branchName, remote: target.remote }),
            danger: true,
            payload: { name: target.branchName, remote: target.remote },
          })
        } else if (kind === 'merge') {
          setDialog({
            kind: 'merge',
            title: t('dialog.merge.title'),
            body: fill(t('dialog.merge.body'), { target: target.label, current: curBranch }),
            check1Label: t('dialog.merge.noFf'),
            check2Label: t('dialog.merge.squash'),
            check3Label: t('dialog.merge.noCommit'),
            payload: { target: target.ref },
          })
        } else if (kind === 'rebase') {
          setDialog({
            kind: 'rebase',
            title: t('dialog.rebase.title'),
            body: fill(t('dialog.rebase.body'), { current: curBranch, target: target.label }),
            payload: { target: target.ref },
          })
        } else if (kind === 'cherryPick') {
          setDialog({
            kind: 'cherryPick',
            title: t('dialog.cherryPick.title'),
            body: fill(t('dialog.cherryPick.body'), { hash: target.shortHash }),
            check1Label: t('dialog.cherryPick.noCommit'),
            check2Label: t('dialog.cherryPick.recordOrigin'),
            isMerge: (target.parents?.length ?? 0) > 1,
            parents: target.parents ?? [],
            payload: { hash: target.hash },
          })
        } else if (kind === 'revert') {
          setDialog({
            kind: 'revert',
            title: t('dialog.revert.title'),
            body: fill(t('dialog.revert.body'), { hash: target.shortHash }),
            isMerge: (target.parents?.length ?? 0) > 1,
            parents: target.parents ?? [],
            payload: { hash: target.hash },
          })
        } else if (kind === 'reset') {
          setDialog({
            kind: 'reset',
            title: t('dialog.reset.title'),
            body: fill(t('dialog.reset.body'), { current: curBranch, hash: target.shortHash }),
            initialMode: 'mixed',
            payload: { hash: target.hash },
          })
        } else if (kind === 'checkoutCommit') {
          setDialog({
            kind: 'checkoutCommit',
            title: t('dialog.checkoutCommit.title'),
            body: fill(t('dialog.checkoutCommit.body'), { hash: target.shortHash }),
            payload: { kind: 'commit', hash: target.hash },
          })
        } else if (kind === 'addTag') {
          setDialog({
            kind: 'addTag',
            title: t('dialog.addTag.title'),
            body: `Target commit: ${target.shortHash} — ${target.subject}`,
            textLabel: t('dialog.addTag.name'),
            textPlaceholder: 'v1.0.0',
            messageLabel: t('dialog.addTag.message'),
            check1Label: (graph?.remotes?.length ?? 0) > 0 ? t('dialog.addTag.push') : null,
            payload: { hash: target.hash },
          })
        } else if (kind === 'deleteTag') {
          setDialog({
            kind: 'deleteTag',
            title: t('dialog.deleteTag.title'),
            body: fill(t('dialog.deleteTag.body'), { name: target.name }),
            check1Label: (graph?.remotes?.length ?? 0) > 0 ? t('dialog.deleteTag.remote') : null,
            danger: true,
            payload: { name: target.name },
          })
        } else if (kind === 'pushTag') {
          setDialog({
            kind: 'pushTag',
            title: t('menu.pushTag').replace(/…$/, ''),
            body: `Tag: ${target.name}`,
            payload: { name: target.name },
          })
        } else if (kind === 'push') {
          setDialog({
            kind: 'push',
            title: t('dialog.push.title'),
            body: target?.branch ? `${t('dialog.push.branch')}: ${target.branch}` : `${t('dialog.push.branch')}: ${curBranch}`,
            check1Label: t('dialog.push.setUpstream'),
            initialCheck1: !graph?.status?.upstream,
            check2Label: t('dialog.push.forceWithLease'),
            payload: { branch: target?.branch ?? graph?.status?.headBranch ?? undefined },
          })
        } else if (kind === 'pull') {
          setDialog({
            kind: 'pull',
            title: t('dialog.pull.title'),
            check1Label: t('dialog.pull.rebase'),
            payload: { branch: target?.branch },
          })
        } else if (kind === 'stashCreate') {
          setDialog({
            kind: 'stashCreate',
            title: t('dialog.stashCreate.title'),
            messageLabel: t('dialog.stashCreate.message'),
            check1Label: t('dialog.stashCreate.untracked'),
            initialCheck1: true,
            payload: {},
          })
        } else if (kind === 'stashApply' || kind === 'stashPop') {
          setDialog({
            kind,
            title: t(kind === 'stashPop' ? 'dialog.stashPop.title' : 'dialog.stashApply.title'),
            body: target.selector,
            check1Label: t('dialog.stashApply.index'),
            payload: { selector: target.selector },
          })
        } else if (kind === 'stashDrop') {
          setDialog({
            kind: 'stashDrop',
            title: t('dialog.stashDrop.title'),
            body: fill(t('dialog.stashDrop.body'), { selector: target.selector }),
            danger: true,
            payload: { selector: target.selector },
          })
        } else if (kind === 'stashBranch') {
          setDialog({
            kind: 'stashBranch',
            title: t('dialog.stashBranch.title'),
            body: target.selector,
            textLabel: t('dialog.createBranch.name'),
            payload: { selector: target.selector },
          })
        } else if (kind === 'discard') {
          setDialog({
            kind: 'discard',
            title: t('dialog.discard.title'),
            body: fill(t(target.untracked ? 'dialog.discard.untrackedBody' : 'dialog.discard.body'), { path: target.filePath }),
            danger: true,
            payload: target,
          })
        }
      }, [graph, t])

      const handleViewTag = useCallback(async (tagName) => {
        if (!activeRepo) return
        try {
          const info = await api({ op: 'tagDetails', cwd, repoPath: activeRepo, tag: tagName })
          setDialog({
            kind: 'tagDetails',
            title: t('dialog.tagDetails.title'),
            tagDetails: info,
          })
        } catch (err) {
          showToast('error', err instanceof Error ? err.message : String(err))
        }
      }, [activeRepo, cwd, showToast, t])

      const handleDialogSubmit = useCallback(async (values) => {
        if (!dialog) return
        const { kind, payload, title } = dialog
        let ok = false
        if (kind === 'createBranch') {
          ok = await runAction('createBranch', { name: values.text, startPoint: payload.startPoint, checkout: values.check1 }, title)
        } else if (kind === 'renameBranch') {
          ok = await runAction('renameBranch', { oldName: payload.oldName, newName: values.text }, title)
        } else if (kind === 'deleteBranch') {
          ok = await runAction('deleteBranch', { name: payload.name, force: values.check1 }, title)
        } else if (kind === 'deleteRemoteBranch') {
          ok = await runAction('deleteBranch', { name: payload.name, remote: payload.remote }, title)
        } else if (kind === 'merge') {
          ok = await runAction('merge', { target: payload.target, noFastForward: values.check1, squash: values.check2, noCommit: values.check3 }, title)
        } else if (kind === 'rebase') {
          ok = await runAction('rebase', { target: payload.target }, title)
        } else if (kind === 'cherryPick') {
          ok = await runAction('cherryPick', {
            hash: payload.hash,
            noCommit: values.check1,
            recordOrigin: values.check2,
            ...(dialog.isMerge ? { mainline: values.mainline } : {}),
          }, title)
        } else if (kind === 'revert') {
          ok = await runAction('revertCommit', {
            hash: payload.hash,
            ...(dialog.isMerge ? { mainline: values.mainline } : {}),
          }, title)
        } else if (kind === 'reset') {
          ok = await runAction('resetBranch', { hash: payload.hash, mode: values.mode }, title)
        } else if (kind === 'checkoutCommit') {
          ok = await runAction('checkout', { kind: 'commit', hash: payload.hash }, title)
        } else if (kind === 'addTag') {
          ok = await runAction('createTag', {
            name: values.text,
            hash: payload.hash,
            message: values.message,
            pushToRemote: values.check1 ? values.remote : undefined,
          }, title)
        } else if (kind === 'deleteTag') {
          ok = await runAction('deleteTag', {
            name: payload.name,
            deleteFromRemote: values.check1 ? values.remote : undefined,
          }, title)
        } else if (kind === 'pushTag') {
          ok = await runAction('pushTag', { name: payload.name, remote: values.remote }, title)
        } else if (kind === 'push') {
          ok = await runAction('push', {
            remote: values.remote,
            branch: payload.branch,
            setUpstream: values.check1,
            forceWithLease: values.check2,
          }, title)
        } else if (kind === 'pull') {
          ok = await runAction('pull', {
            remote: values.remote,
            branch: payload.branch,
            rebase: values.check1,
          }, title)
        } else if (kind === 'stashCreate') {
          ok = await runAction('stashCreate', { message: values.message, includeUntracked: values.check1 }, title)
        } else if (kind === 'stashApply') {
          ok = await runAction('stashApply', { selector: payload.selector, reinstateIndex: values.check1 }, title)
        } else if (kind === 'stashPop') {
          ok = await runAction('stashPop', { selector: payload.selector, reinstateIndex: values.check1 }, title)
        } else if (kind === 'stashDrop') {
          ok = await runAction('stashDrop', { selector: payload.selector }, title)
        } else if (kind === 'stashBranch') {
          ok = await runAction('stashBranch', { selector: payload.selector, name: values.text }, title)
        } else if (kind === 'discard') {
          ok = await runAction('discard', { filePath: payload.filePath, untracked: payload.untracked }, title)
        }
        if (ok) setDialog(null)
      }, [dialog, runAction])

      // Context menu builders
      const openCommitMenu = useCallback((e, commit) => {
        e.preventDefault()
        if (commit.isUncommitted) return
        if (commit.isStash) {
          const sel = commit.stashSelector || 'stash@{0}'
          setContextMenu({
            x: e.clientX,
            y: e.clientY,
            title: sel,
            items: [
              { id: 'apply', label: t('menu.stashApply'), icon: 'stash', onClick: () => openDialogFor('stashApply', { selector: sel }) },
              { id: 'pop', label: t('menu.stashPop'), icon: 'stash', onClick: () => openDialogFor('stashPop', { selector: sel }) },
              { id: 'branch', label: t('menu.stashBranch'), icon: 'branch', onClick: () => openDialogFor('stashBranch', { selector: sel }) },
              { divider: true },
              { id: 'drop', label: t('menu.stashDrop'), danger: true, onClick: () => openDialogFor('stashDrop', { selector: sel }) },
            ],
          })
          return
        }
        const headOid = graph?.status?.headOid
        const items = [
          { id: 'addTag', label: t('menu.addTag'), icon: 'tag', onClick: () => openDialogFor('addTag', commit) },
          { id: 'createBranch', label: t('menu.createBranch'), icon: 'branch', onClick: () => openDialogFor('createBranch', commit) },
          { divider: true },
          { id: 'checkout', label: t('menu.checkoutCommit'), onClick: () => openDialogFor('checkoutCommit', commit) },
          { id: 'cherryPick', label: t('menu.cherryPick'), onClick: () => openDialogFor('cherryPick', commit) },
          { id: 'revert', label: t('menu.revert'), onClick: () => openDialogFor('revert', commit) },
          { id: 'merge', label: t('menu.mergeInto'), onClick: () => openDialogFor('merge', { ref: commit.hash, label: commit.shortHash }) },
          { id: 'rebase', label: t('menu.rebaseOnto'), onClick: () => openDialogFor('rebase', { ref: commit.hash, label: commit.shortHash }) },
          { id: 'reset', label: t('menu.resetHere'), danger: true, onClick: () => openDialogFor('reset', commit) },
          { divider: true },
          ...(headOid && headOid !== commit.hash
            ? [{ id: 'cmpHead', label: t('menu.compareWithHead'), icon: 'swap', onClick: () => void openCompare(commit.hash, headOid) }]
            : []),
          ...(selectedHash && selectedHash !== '__UNCOMMITTED__' && selectedHash !== commit.hash
            ? [{ id: 'cmpSel', label: fill(t('menu.compareWithSelected'), { hash: selectedHash.slice(0, 7) }), icon: 'swap', onClick: () => void openCompare(selectedHash, commit.hash) }]
            : [{ id: 'cmpPick', label: t('menu.compareSelect'), icon: 'swap', onClick: () => { setSelectedHash(commit.hash); showToast('ok', t('row.compareHint')) } }]),
          { divider: true },
          { id: 'copyHash', label: t('menu.copyHash'), icon: 'copy', onClick: () => handleCopy(commit.hash) },
          { id: 'copySubj', label: t('menu.copySubject'), icon: 'copy', onClick: () => handleCopy(commit.subject) },
        ]
        setContextMenu({ x: e.clientX, y: e.clientY, title: `${commit.shortHash} — ${commit.subject.slice(0, 36)}`, items })
      }, [graph, handleCopy, openCompare, openDialogFor, selectedHash, showToast, t])

      const openRefMenu = useCallback((e, { kind, ref, commit }) => {
        if (kind === 'localBranch') {
          const items = [
            ...(!ref.current ? [{ id: 'co', label: t('menu.checkoutBranch'), icon: 'branch', onClick: () => void runAction('checkout', { kind: 'local', ref: ref.name }, t('menu.checkoutBranch')) }] : []),
            { id: 'rename', label: t('menu.renameBranch'), onClick: () => openDialogFor('renameBranch', ref) },
            ...(!ref.current ? [{ id: 'del', label: t('menu.deleteBranch'), danger: true, onClick: () => openDialogFor('deleteBranch', ref) }] : []),
            { divider: true },
            ...(!ref.current ? [
              { id: 'merge', label: t('menu.mergeInto'), onClick: () => openDialogFor('merge', { ref: ref.name, label: ref.name }) },
              { id: 'rebase', label: t('menu.rebaseOnto'), onClick: () => openDialogFor('rebase', { ref: ref.name, label: ref.name }) },
              { divider: true },
            ] : []),
            ...((graph?.remotes?.length ?? 0) > 0 ? [
              { id: 'push', label: t('menu.pushBranch'), icon: 'push', onClick: () => openDialogFor('push', { branch: ref.name }) },
              ...(ref.current ? [{ id: 'pull', label: t('menu.pullBranch'), icon: 'pull', onClick: () => openDialogFor('pull', { branch: ref.name }) }] : []),
              { divider: true },
            ] : []),
            { id: 'copy', label: t('menu.copyBranchName'), icon: 'copy', onClick: () => handleCopy(ref.name) },
          ]
          setContextMenu({ x: e.clientX, y: e.clientY, title: ref.name, items })
        } else if (kind === 'remoteBranch') {
          setContextMenu({
            x: e.clientX,
            y: e.clientY,
            title: ref.name,
            items: [
              { id: 'co', label: t('menu.checkoutBranch'), icon: 'branch', onClick: () => void runAction('checkout', { kind: 'remote', ref: ref.name }, t('menu.checkoutBranch')) },
              { id: 'merge', label: t('menu.mergeInto'), onClick: () => openDialogFor('merge', { ref: ref.name, label: ref.name }) },
              { id: 'rebase', label: t('menu.rebaseOnto'), onClick: () => openDialogFor('rebase', { ref: ref.name, label: ref.name }) },
              { divider: true },
              { id: 'fetch', label: t('menu.fetchRemote'), icon: 'fetch', onClick: () => void runAction('fetch', { remote: ref.remote }, t('toolbar.fetch')) },
              { id: 'del', label: t('menu.deleteRemoteBranch'), danger: true, onClick: () => openDialogFor('deleteRemoteBranch', ref) },
              { divider: true },
              { id: 'copy', label: t('menu.copyBranchName'), icon: 'copy', onClick: () => handleCopy(ref.name) },
            ],
          })
        } else if (kind === 'tag') {
          setContextMenu({
            x: e.clientX,
            y: e.clientY,
            title: ref.name,
            items: [
              { id: 'view', label: t('menu.viewTag'), icon: 'tag', onClick: () => void handleViewTag(ref.name) },
              ...((graph?.remotes?.length ?? 0) > 0 ? [{ id: 'push', label: t('menu.pushTag'), icon: 'push', onClick: () => openDialogFor('pushTag', ref) }] : []),
              { id: 'del', label: t('menu.deleteTag'), danger: true, onClick: () => openDialogFor('deleteTag', ref) },
              { divider: true },
              { id: 'copy', label: t('menu.copyTagName'), icon: 'copy', onClick: () => handleCopy(ref.name) },
            ],
          })
        } else if (kind === 'stash') {
          openCommitMenu(e, commit)
        }
      }, [graph, handleCopy, handleViewTag, openCommitMenu, openDialogFor, runAction, t])

      const handleFetchAll = useCallback(async () => {
        if (!activeRepo || fetching) return
        setFetching(true)
        try {
          await runAction('fetch', { prune: true }, t('toolbar.fetch'))
        } finally {
          setFetching(false)
        }
      }, [activeRepo, fetching, runAction, t])

      // Row click handler (click = toggle inline details right below the row, Ctrl/Cmd/Shift+click = compare!)
      const handleRowClick = useCallback((e, commit) => {
        if (commit.isUncommitted) {
          if (detailMode === 'uncommitted' && selectedHash === '__UNCOMMITTED__') {
            setDetailMode(null)
            return
          }
          openUncommitted()
          return
        }
        if ((e.metaKey || e.ctrlKey || e.shiftKey) && selectedHash && selectedHash !== '__UNCOMMITTED__' && selectedHash !== commit.hash) {
          void openCompare(selectedHash, commit.hash)
          return
        }
        if ((detailMode === 'commit' || detailMode === 'compare') && selectedHash === commit.hash) {
          setDetailMode(null)
          setCompareAnchor(null)
          return
        }
        void openCommitDetails(commit)
      }, [detailMode, openCommitDetails, openCompare, openUncommitted, selectedHash])

      // Empty states: no workspace / not a git repo
      if (!cwd) {
        return h('div', { ref: rootRef, className: 'gg_root' },
          h(StyleBridge, { rootRef }),
          h('div', { className: 'gg_state_wrap' },
            h(GitGraphIcon, { size: 28 }),
            h('p', { className: 'gg_state_title' }, t('state.noWorkspace'))))
      }

      if (notRepo) {
        return h('div', { ref: rootRef, className: 'gg_root' },
          h(StyleBridge, { rootRef }),
          h('div', { className: 'gg_state_wrap' },
            h(GitGraphIcon, { size: 30 }),
            h('strong', { className: 'gg_state_title' }, t('state.notRepoTitle')),
            h('p', { className: 'gg_state_hint' }, fill(t('state.notRepoHint'), { cwd })),
            h('div', { className: 'gg_state_actions' },
              h('button', {
                type: 'button',
                className: 'gg_btn gg_btn_primary',
                disabled: actionBusy || loading,
                onClick: () => void runAction('initRepo', {}, t('state.initRepo')),
              }, t('state.initRepo')),
              h('button', {
                type: 'button',
                className: 'gg_btn',
                disabled: loading || actionBusy,
                onClick: refreshCurrent,
              }, h(Icon, { name: 'refresh', size: 13 }), t('common.refresh')))))
      }

      const status = graph?.status
      const hasRemotes = (graph?.remotes?.length ?? 0) > 0
      const expandedHash = detailMode === 'uncommitted'
        ? '__UNCOMMITTED__'
        : (detailMode === 'commit' || detailMode === 'compare')
          ? selectedHash
          : null

      return h('div', { ref: rootRef, className: 'gg_root', tabIndex: -1, onKeyDown: handleRootKeyDown, 'data-plugin': 'git-graph' },
        h(StyleBridge, { rootRef }),

        // 1. Top Control Bar (VS Code Git Graph style)
        h('header', { className: 'gg_toolbar' },
          h('div', { className: 'gg_tb_group' },
            repos.length > 1
              ? h('label', { className: 'gg_tb_repo_wrap', title: activeRepo || '' },
                h(Icon, { name: 'repo', size: 13 }),
                h('select', {
                  className: 'gg_select_sm gg_repo_sel',
                  value: activeRepo || '',
                  onChange: (e) => {
                    const next = e.target.value
                    activeRepoRef.current = next
                    setActiveRepo(next)
                    setSelectedBranches([])
                    setDetailMode(null)
                    setSelectedHash(null)
                    setCompareAnchor(null)
                    setCommitDetails(null)
                    setCompareData(null)
                  },
                }, repos.map(r => h('option', { key: r.path, value: r.path }, r.relative === '.' ? r.name : `${r.name} (${r.relative})`))))
              : h('span', { className: 'gg_repo_chip', title: activeRepo || cwd },
                h(Icon, { name: 'repo', size: 13 }),
                h('span', { className: 'gg_ellipsis' }, graph?.repoName || (activeRepo ? activeRepo.split(/[\\/]/).pop() : ''))),

            h(BranchDropdown, {
              branches: graph?.branches ?? [],
              remoteBranches: graph?.remoteBranches ?? [],
              showRemotes: prefs.showRemoteBranches,
              selectedBranches,
              onChange: setSelectedBranches,
              t,
            })),

          h('div', { className: 'gg_tb_spacer' }),

          h('div', { className: 'gg_tb_group' },
            h('button', {
              type: 'button',
              className: searchOpen ? 'gg_iconbtn is-active' : 'gg_iconbtn',
              title: t('toolbar.search'),
              onClick: () => {
                setSearchOpen(v => {
                  const next = !v
                  if (next) setTimeout(() => searchInputRef.current?.focus(), 0)
                  else setSearchQuery('')
                  return next
                })
              },
            }, h(Icon, { name: 'search', size: 14 })),

            hasRemotes
              ? h(Fragment, null,
                h('button', {
                  type: 'button',
                  className: 'gg_tb_btn',
                  disabled: fetching || actionBusy,
                  title: t('toolbar.fetch'),
                  onClick: handleFetchAll,
                },
                fetching ? h('span', { className: 'gg_spinner gg_spinner_xs' }) : h(Icon, { name: 'fetch', size: 13 }),
                h('span', { className: 'gg_tb_label' }, 'Fetch')),
                h('button', {
                  type: 'button',
                  className: 'gg_tb_btn',
                  disabled: actionBusy,
                  title: t('toolbar.pull'),
                  onClick: () => openDialogFor('pull', {}),
                },
                h(Icon, { name: 'pull', size: 13 }),
                (status?.behind ?? 0) > 0 ? h('span', { className: 'gg_ab_badge' }, String(status.behind)) : null),
                h('button', {
                  type: 'button',
                  className: 'gg_tb_btn',
                  disabled: actionBusy,
                  title: t('toolbar.push'),
                  onClick: () => openDialogFor('push', {}),
                },
                h(Icon, { name: 'push', size: 13 }),
                (status?.ahead ?? 0) > 0 ? h('span', { className: 'gg_ab_badge gg_ab_ahead' }, String(status.ahead)) : null))
              : null,

            h('button', {
              type: 'button',
              className: 'gg_iconbtn',
              disabled: loading,
              title: t('common.refresh'),
              onClick: refreshCurrent,
            }, h(Icon, { name: 'refresh', size: 14 })),

            h(SettingsPopover, { prefs, onUpdatePrefs: updatePrefs, t }))),

        // 2. In-progress Merge/Rebase/Cherry-Pick Banner
        status?.operation
          ? h('div', { className: 'gg_op_banner', role: 'status' },
            h(Icon, { name: 'warn', size: 14 }),
            h('span', { className: 'gg_op_text' }, fill(t('op.banner'), { operation: t(`op.${status.operation}`) })),
            h('div', { className: 'gg_op_actions' },
              status.operation !== 'bisecting'
                ? h(Fragment, null,
                  h('button', {
                    type: 'button',
                    className: 'gg_btn gg_btn_xs gg_btn_primary',
                    disabled: actionBusy,
                    onClick: () => void runAction('continueOperation', { operation: status.operation }, t('op.continue')),
                  }, t('op.continue')),
                  h('button', {
                    type: 'button',
                    className: 'gg_btn gg_btn_xs gg_btn_danger',
                    disabled: actionBusy,
                    onClick: () => void runAction('abortOperation', { operation: status.operation }, t('op.abort')),
                  }, t('op.abort')))
                : null))
          : null,

        // 3. Expandable Search Bar
        searchOpen
          ? h('div', { className: 'gg_search_bar' },
            h(Icon, { name: 'search', size: 13 }),
            h('input', {
              ref: searchInputRef,
              type: 'text',
              className: 'gg_search_input',
              value: searchQuery,
              placeholder: t('search.placeholder'),
              onChange: e => setSearchQuery(e.target.value),
              onKeyDown: (e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  stepMatch(e.shiftKey ? -1 : 1)
                } else if (e.key === 'Escape') {
                  setSearchOpen(false)
                  setSearchQuery('')
                }
              },
            }),
            h('button', {
              type: 'button',
              className: searchCase ? 'gg_search_flag is-active' : 'gg_search_flag',
              title: t('search.case'),
              onClick: () => setSearchCase(v => !v),
            }, 'Aa'),
            h('button', {
              type: 'button',
              className: searchRegex ? 'gg_search_flag is-active' : 'gg_search_flag',
              title: t('search.regex'),
              onClick: () => setSearchRegex(v => !v),
            }, '.*'),
            h('button', {
              type: 'button',
              className: searchFilterOnly ? 'gg_search_flag is-active' : 'gg_search_flag',
              title: t('search.filter'),
              onClick: () => setSearchFilterOnly(v => !v),
            }, 'Filter'),
            searchQuery.trim() !== ''
              ? h('span', { className: 'gg_search_count' },
                matchedHashes && matchedHashes.length > 0
                  ? fill(t('search.matches'), { current: Math.min(matchIdx + 1, matchedHashes.length), total: matchedHashes.length })
                  : t('search.noMatches'))
              : null,
            h('button', { type: 'button', className: 'gg_iconbtn', title: t('search.prev'), disabled: !matchedHashes?.length, onClick: () => stepMatch(-1) },
              h(Icon, { name: 'chevronUp', size: 13 })),
            h('button', { type: 'button', className: 'gg_iconbtn', title: t('search.next'), disabled: !matchedHashes?.length, onClick: () => stepMatch(1) },
              h(Icon, { name: 'chevronDown', size: 13 })),
            h('button', { type: 'button', className: 'gg_iconbtn', title: t('common.close'), onClick: () => { setSearchOpen(false); setSearchQuery('') } },
              h(Icon, { name: 'close', size: 13 })))
          : null,

        // 4. Main Commit Table with Inline Accordion Details (at most one expanded row at a time)
        h('div', { className: 'gg_body' },
          h('div', { className: 'gg_table_pane' },
            error && !graph
              ? h('div', { className: 'gg_state_wrap' },
                h('strong', { className: 'gg_state_title' }, t('state.errorTitle')),
                h('p', { className: 'gg_state_hint' }, error),
                h('button', { type: 'button', className: 'gg_btn', onClick: refreshCurrent }, t('common.retry')))
              : loading && !graph
                ? h('div', { className: 'gg_state_wrap' }, h('span', { className: 'gg_spinner' }), h('span', null, t('common.loading')))
                : h('div', { className: 'gg_table_scroll' },
                  h('div', {
                    className: 'gg_thead',
                    style: { '--gg-graph-w': `${graphWidth}px` },
                  },
                  h('div', { className: 'gg_th gg_c_graph' }, t('col.graph')),
                  h('div', { className: 'gg_th gg_c_desc' }, t('col.description')),
                  h('div', { className: 'gg_th gg_c_date' }, t('col.date')),
                  h('div', { className: 'gg_th gg_c_author' }, t('col.author')),
                  h('div', { className: 'gg_th gg_c_sha' }, t('col.commit'))),

                  visibleCommits.length === 0
                    ? h('div', { className: 'gg_state_wrap' },
                      h('strong', { className: 'gg_state_title' }, t('state.emptyRepoTitle')),
                      h('p', { className: 'gg_state_hint' }, fill(t('state.emptyRepoHint'), { branch: status?.headBranch || 'main' })))
                    : h('div', { className: 'gg_tbody', role: 'list', style: { '--gg-graph-w': `${graphWidth}px` } },
                      visibleCommits.map((commit, idx) => {
                        const row = layout.rows[idx]
                        const isSelected = selectedHash === commit.hash
                        const isExpanded = expandedHash === commit.hash
                        const isComparePeer = compareAnchor === commit.hash
                        const isMatch = matchedSet !== null && matchedSet.has(commit.hash)
                        const isCurrentMatch = matchedHashes && matchedHashes[matchIdx] === commit.hash
                        const isDetachedHead = row.isHead && status?.detached === true
                        const rowClasses = [
                          'gg_row',
                          commit.isUncommitted ? 'gg_row_uncommitted' : '',
                          row.isHead ? 'gg_row_head' : '',
                          isSelected ? 'is-selected' : '',
                          isExpanded ? 'is-expanded' : '',
                          isComparePeer ? 'is-compare' : '',
                          isMatch ? 'is-match' : '',
                          isCurrentMatch ? 'is-match-current' : '',
                        ].filter(Boolean).join(' ')

                        const rowEl = h('div', {
                          key: commit.hash,
                          ref: (el) => {
                            if (el) rowRefs.current.set(commit.hash, el)
                            else rowRefs.current.delete(commit.hash)
                          },
                          role: 'listitem',
                          'aria-expanded': isExpanded,
                          className: rowClasses,
                          onClick: e => handleRowClick(e, commit),
                          onContextMenu: e => openCommitMenu(e, commit),
                        },
                        h('div', { className: 'gg_td gg_c_graph' },
                          h(GraphCell, { row, graphWidth, graphStyle: prefs.graphStyle })),
                        h('div', { className: 'gg_td gg_c_desc' },
                          isComparePeer ? h('span', { className: 'gg_cmp_badge' }, 'A') : null,
                          detailMode === 'compare' && isSelected ? h('span', { className: 'gg_cmp_badge gg_cmp_b' }, 'B') : null,
                          commit.isUncommitted
                            ? h('div', { className: 'gg_uncommitted_cell' },
                              h('span', { className: 'gg_uncommitted_label' }, t('row.uncommitted')),
                              status.conflicts.length > 0 ? h('span', { className: 'gg_wt_pill gg_wt_pill_err' }, fill(t('row.conflicts'), { count: status.conflicts.length })) : null,
                              status.staged.length > 0 ? h('span', { className: 'gg_wt_pill gg_wt_pill_add' }, fill(t('row.staged'), { count: status.staged.length })) : null,
                              status.unstaged.length > 0 ? h('span', { className: 'gg_wt_pill gg_wt_pill_mod' }, fill(t('row.modified'), { count: status.unstaged.length })) : null,
                              status.untracked.length > 0 ? h('span', { className: 'gg_wt_pill' }, fill(t('row.untracked'), { count: status.untracked.length })) : null)
                            : h(Fragment, null,
                              h(RefBadges, {
                                commit,
                                isDetachedHead,
                                laneHex: laneColor(row.colorIndex),
                                onRefContextMenu: openRefMenu,
                                onTagClick: handleViewTag,
                                t,
                              }),
                              h('span', { className: 'gg_subj', title: commit.subject },
                                h(HighlightText, { text: commit.subject, matcher: searchMatcher })))),
                        h('div', {
                          className: 'gg_td gg_c_date',
                          title: commit.isUncommitted ? '' : formatFullDate(commit.date),
                        }, commit.isUncommitted ? '' : formatDate(t, commit.date, prefs.dateFormat)),
                        h('div', {
                          className: 'gg_td gg_c_author',
                          title: commit.authorEmail ? `${commit.author} <${commit.authorEmail}>` : commit.author,
                        }, commit.isUncommitted ? '*' : h(HighlightText, { text: commit.author, matcher: searchMatcher })),
                        h('div', { className: 'gg_td gg_c_sha' },
                          commit.isUncommitted
                            ? h('span', { className: 'gg_muted' }, '*')
                            : h(Fragment, null,
                              h('code', { className: 'gg_sha_text' }, h(HighlightText, { text: commit.shortHash, matcher: searchMatcher })),
                              h('button', {
                                type: 'button',
                                className: 'gg_sha_copy',
                                title: t('menu.copyHash'),
                                onClick: (e) => { e.stopPropagation(); handleCopy(commit.hash) },
                              }, h(Icon, { name: 'copy', size: 11 })))))

                        if (!isExpanded) return rowEl

                        const clampedHeightRatio = clampDetailHeightRatio(detailHeightRatio)
                        const inlineCardStyle = paneHeight > 0
                          ? { height: `${Math.round(paneHeight * clampedHeightRatio)}px` }
                          : { height: `clamp(20vh, ${(clampedHeightRatio * 100).toFixed(2)}vh, 66.67vh)` }

                        return h(Fragment, { key: commit.hash },
                          rowEl,
                          h('div', {
                            className: 'gg_inline_row',
                            'data-expanded-hash': commit.hash,
                            style: { '--gg-inline-accent': laneColor(row.colorIndex) },
                          },
                          h('div', { className: 'gg_inline_gutter' },
                            h(GraphContinuationCell, { rails: row.outgoingRails, graphWidth })),
                          h('div', {
                            ref: inlineCardRef,
                            className: detailMode === 'uncommitted' ? 'gg_inline_card gg_inline_card_wt' : 'gg_inline_card',
                            style: inlineCardStyle,
                          },
                          h(DetailsDrawer, {
                            detailMode,
                            commitDetails,
                            compareData,
                            status,
                            prefs,
                            actionBusy,
                            onOpenFileDiff: openFileDiffTab,
                            onToggleFileView: () => updatePrefs({ fileView: prefs.fileView === 'tree' ? 'list' : 'tree' }),
                            onJumpToCommit: jumpToCommit,
                            onSwapCompare: () => { if (compareData) void openCompare(compareData.to.hash, compareData.from.hash) },
                            onClose: () => { setDetailMode(null); setCompareAnchor(null) },
                            onCopy: handleCopy,
                            onOpenFile: canOpenResource ? handleOpenFileInDsh : null,
                            onQuickAction: (kind, target) => openDialogFor(kind, target),
                            onStage: params => void runAction('stage', params, t('wt.stage')),
                            onUnstage: params => void runAction('unstage', params, t('wt.unstage')),
                            onDiscard: (filePath, untracked) => openDialogFor('discard', { filePath, untracked }),
                            onCommit: params => runAction('commit', params, t('wt.commit')),
                            onOpenStashDialog: () => openDialogFor('stashCreate', {}),
                            t,
                          })),
                          h('div', {
                            className: resizingDetailHeight ? 'gg_inline_resizer_b is-active' : 'gg_inline_resizer_b',
                            role: 'separator',
                            'aria-orientation': 'horizontal',
                            onMouseDown: startDetailHeightResize,
                            onDoubleClick: resetDetailHeight,
                          })))
                      })),

                  graph?.hasMore
                    ? h('div', { className: 'gg_more_wrap' },
                      h('button', {
                        type: 'button',
                        className: 'gg_btn gg_btn_sm',
                        disabled: loadingMore,
                        onClick: () => void loadGraph(activeRepo, { append: true, skip: graph.commits.filter(c => !c.isStash).length }),
                      }, loadingMore ? t('row.loadingMore') : t('row.loadMore')))
                    : null))),

        // 5. Overlays: Context Menu, Modal Dialog, Toast
        contextMenu ? h(ContextMenu, { menu: contextMenu, onClose: () => setContextMenu(null) }) : null,
        dialog
          ? h(ActionDialog, {
            key: `${dialog.kind}:${dialog.title}`,
            dialog,
            remotes: graph?.remotes ?? [],
            busy: actionBusy,
            onClose: () => setDialog(null),
            onSubmit: handleDialogSubmit,
            t,
          })
          : null,
        toast
          ? h('div', {
            className: toast.kind === 'error' ? 'gg_toast gg_toast_err' : 'gg_toast',
            role: 'status',
          },
          h('span', { className: 'gg_toast_text' }, toast.text),
          h('button', { type: 'button', className: 'gg_iconbtn', onClick: () => setToast(null) },
            h(Icon, { name: 'close', size: 12 })))
          : null)
    }

    // -----------------------------------------------------------------------
    // Independent Full-Page Diff Tab (defaults to Side-by-Side)
    // -----------------------------------------------------------------------

    function GitGraphDiffWorkspace({ address, navigationRevision = null, cwd, sessionId, tabActions, openResourceFallback, t }) {
      const target = useMemo(() => parseDiffAddress(address), [address])
      const isWorkingTarget = target?.mode === 'working'
      const prefs = useSharedPrefs()
      const initialSnapRef = useRef(undefined)
      if (initialSnapRef.current === undefined) {
        const savedPrefs = address ? diffTabPrefsCache.get(address) : null
        const initContext = savedPrefs?.contextLines ?? 3
        const initFull = savedPrefs?.full ?? false
        const initKey = address ? diffCacheKey(address, initContext, initFull) : ''
        // Working-tree diffs are mutable on disk; never hydrate a stale cached snapshot on mount.
        const cachedDiff = initKey && !isWorkingTarget ? (diffViewCache.get(initKey) ?? null) : null
        initialSnapRef.current = { initContext, initFull, initKey, cachedDiff }
      }
      const { initContext, initFull, initKey, cachedDiff } = initialSnapRef.current

      const [contextLines, setContextLines] = useState(() => initContext)
      const [full, setFull] = useState(() => initFull)
      const [diff, setDiff] = useState(() => cachedDiff)
      const [loading, setLoading] = useState(() => (cachedDiff === null))
      const [error, setError] = useState(null)
      const rootRef = useRef(null)
      const reqSeq = useRef(0)
      const prevAddressRef = useRef(address)
      const prevNavRevRef = useRef(navigationRevision)
      const pendingForceRef = useRef(false)
      const loadedKeyRef = useRef(cachedDiff ? initKey : null)

      // Only reset per-tab options when a mounted tab actually switches to a different address
      useEffect(() => {
        if (prevAddressRef.current === address) return
        prevAddressRef.current = address
        prevNavRevRef.current = navigationRevision
        const saved = address ? diffTabPrefsCache.get(address) : null
        setContextLines(saved?.contextLines ?? 3)
        setFull(saved?.full ?? false)
        loadedKeyRef.current = null
      }, [address, navigationRevision])

      useEffect(() => {
        if (!address) return
        setBoundedCache(diffTabPrefsCache, address, { contextLines, full }, 80)
      }, [address, contextLines, full])

      const loadDiff = useCallback(async (opts = {}) => {
        if (!target) {
          reqSeq.current += 1
          pendingForceRef.current = false
          setDiff(null)
          setLoading(false)
          setError(t('diff.invalidTarget'))
          return
        }
        const nextContext = opts.contextLines ?? contextLines
        const nextFull = opts.full ?? full
        const key = diffCacheKey(address, nextContext, nextFull)
        const allowCache = opts.force !== true && target.mode !== 'working'
        if (allowCache) {
          const cached = diffViewCache.get(key)
          if (cached) {
            reqSeq.current += 1
            pendingForceRef.current = false
            loadedKeyRef.current = key
            setDiff(cached)
            setError(null)
            setLoading(false)
            return
          }
        }
        const effectiveCwd = cwd || target.repoPath
        const seq = reqSeq.current + 1
        reqSeq.current = seq
        setLoading(true)
        setError(null)
        try {
          const payload = {
            op: 'fileDiff',
            cwd: effectiveCwd,
            repoPath: target.repoPath,
            filePath: target.filePath,
            oldPath: target.oldPath || undefined,
            contextLines: nextContext,
            full: nextFull,
          }
          if (target.mode === 'working') {
            payload.working = target.working
          } else if (target.mode === 'compare') {
            payload.fromHash = target.fromHash
            payload.toHash = target.toHash
          } else {
            payload.hash = target.hash
            payload.isStash = target.isStash === true
          }
          const res = await api(payload)
          if (seq !== reqSeq.current) return
          if (target.mode !== 'working' && !(nextContext === 'all' && res.fullContext !== true)) {
            setBoundedCache(diffViewCache, key, res, 80)
          }
          loadedKeyRef.current = key
          setDiff(res)
        } catch (err) {
          if (seq !== reqSeq.current) return
          setError(err instanceof Error ? err.message : String(err))
          setDiff(null)
        } finally {
          if (seq === reqSeq.current) {
            pendingForceRef.current = false
            setLoading(false)
          }
        }
      }, [address, contextLines, cwd, full, t, target])

      const currentCacheKey = address ? diffCacheKey(address, contextLines, full) : ''
      useEffect(() => {
        if (!currentCacheKey) return
        if (loadedKeyRef.current === currentCacheKey) return
        void loadDiff()
      }, [currentCacheKey, loadDiff])

      // Reload mounted working-tree diff tabs when Git Graph refreshes, runs a
      // git action, or re-opens this working file.
      useEffect(() => {
        if (!isWorkingTarget || !target) return undefined
        const targetRepo = normalizeRepoKey(target.repoPath)
        return subscribeWorkingDiffInvalidation((event) => {
          if (event.address && event.address !== address) return
          if (!event.address && event.repoPath && event.repoPath !== targetRepo) return
          pendingForceRef.current = true
          loadedKeyRef.current = null
          void loadDiff({ force: true })
        })
      }, [address, isWorkingTarget, loadDiff, target])

      // Also refresh a mounted working-tree diff tab if DSH re-navigates to the
      // same resource address (bumping navigation.revision) from another caller.
      useEffect(() => {
        if (prevNavRevRef.current === navigationRevision) return
        prevNavRevRef.current = navigationRevision
        if (!isWorkingTarget || !currentCacheKey) return
        if (pendingForceRef.current) {
          pendingForceRef.current = false
          return
        }
        loadedKeyRef.current = null
        void loadDiff({ force: true })
      }, [currentCacheKey, isWorkingTarget, loadDiff, navigationRevision])

      const refreshDiff = useCallback(() => {
        if (address) deleteDiffCacheForAddress(address)
        loadedKeyRef.current = null
        void loadDiff({ force: true })
      }, [address, loadDiff])

      useEffect(() => {
        if (!tabActions || typeof tabActions.bindCommands !== 'function') return undefined
        return tabActions.bindCommands({ refresh: refreshDiff })
      }, [tabActions, refreshDiff])

      const openFileInDsh = useCallback((relPath) => {
        if (!target || !sessionId) return
        const fileUri = sessionFileAddress(sessionId, joinRepoFile(target.repoPath, relPath))
        if (tabActions && typeof tabActions.openResource === 'function') {
          tabActions.openResource(fileUri)
        } else if (typeof openResourceFallback === 'function') {
          openResourceFallback(fileUri)
        }
      }, [openResourceFallback, sessionId, tabActions, target])

      const canOpenFile = Boolean(sessionId && ((tabActions && typeof tabActions.openResource === 'function') || typeof openResourceFallback === 'function'))

      const sideLabels = useMemo(() => {
        if (!target) return { oldLabel: t('diff.oldSide'), newLabel: t('diff.newSide') }
        if (target.mode === 'compare') {
          return {
            oldLabel: `${t('diff.oldSide')} (${target.fromHash.slice(0, 7)})`,
            newLabel: `${t('diff.newSide')} (${target.toHash.slice(0, 7)})`,
          }
        }
        if (target.mode === 'working') {
          if (target.working === 'staged') {
            return { oldLabel: 'HEAD', newLabel: t('diff.badge.staged') }
          }
          if (target.working === 'untracked') {
            return { oldLabel: '∅', newLabel: t('diff.badge.untracked') }
          }
          return { oldLabel: 'Index', newLabel: t('diff.badge.working') }
        }
        const short = target.hash.slice(0, 7)
        return {
          oldLabel: `${t('diff.oldSide')} (${short}^)`,
          newLabel: target.isStash ? `${t('diff.newSide')} (stash ${short})` : `${t('diff.newSide')} (${short})`,
        }
      }, [t, target])

      if (!target) {
        return h('div', { ref: rootRef, className: 'gg_root', 'data-plugin': 'git-graph-diff' },
          h(StyleBridge, { rootRef }),
          h('div', { className: 'gg_state_wrap' },
            h('strong', { className: 'gg_state_title' }, t('diff.invalidTarget'))))
      }

      const fallbackPath = target.oldPath ? `${target.oldPath} → ${target.filePath}` : target.filePath

      return h('div', { ref: rootRef, className: 'gg_root gg_diff_page', 'data-plugin': 'git-graph-diff' },
        h(StyleBridge, { rootRef }),
        h(DiffViewer, {
          diff,
          fallbackPath,
          loading,
          error,
          diffMode: prefs.diffMode,
          contextLines,
          contextBadge: diffContextBadge(target, t),
          oldLabel: sideLabels.oldLabel,
          newLabel: sideLabels.newLabel,
          onChangeDiffMode: diffMode => updateSharedPrefs({ diffMode }),
          onChangeContextLines: (next) => {
            setContextLines(next)
            setFull(false)
          },
          onRefresh: refreshDiff,
          onLoadFull: () => setFull(true),
          onOpenFile: canOpenFile ? openFileInDsh : null,
          t,
        }))
    }

    // -----------------------------------------------------------------------
    // Right-Sidebar Tab Body, Tab Title, and Session Header Button
    // -----------------------------------------------------------------------

    function GitGraphTabBody(props) {
      const { t, sessionId, useSessions, useTabInfo, openResourceFallback } = props
      const cwd = useSessionCwd(useSessions, sessionId)
      const tabInfo = typeof useTabInfo === 'function' ? useTabInfo() : null
      const tabActions = tabInfo?.tab?.actions ?? null
      return h(PaneErrorBoundary, { t },
        h(GitGraphWorkspace, { cwd, sessionId, tabActions, openResourceFallback, t }))
    }

    function GitGraphTabTitle(props) {
      const { t, sessionId, useSessions } = props
      const cwd = useSessionCwd(useSessions, sessionId)
      const { byCwd } = useSharedMeta()
      const info = cwd ? byCwd[cwd] : null
      return h('span', { className: 'gg_tab_title' },
        h(GitGraphIcon, { size: 13 }),
        h('span', { className: 'gg_tab_title_text' }, t('tab.title')),
        info?.branch ? h('span', { className: 'gg_tab_branch' }, info.branch) : null,
        (info?.totalChanges ?? 0) > 0 ? h('span', { className: 'gg_tab_dirty', 'aria-hidden': true }) : null)
    }

    function GitGraphDiffTabBody(props) {
      const { t, sessionId, useSessions, useTabInfo, openResourceFallback } = props
      const cwd = useSessionCwd(useSessions, sessionId)
      const tabInfo = typeof useTabInfo === 'function' ? useTabInfo() : null
      const tabActions = tabInfo?.tab?.actions ?? null
      const address = tabInfo?.tab?.navigation?.address || tabInfo?.tab?.contentId || props.address || ''
      const navigationRevision = tabInfo?.tab?.navigation?.revision ?? null
      return h(PaneErrorBoundary, { t },
        h(GitGraphDiffWorkspace, { address, navigationRevision, cwd, sessionId, tabActions, openResourceFallback, t }))
    }

    function GitGraphDiffTabTitle(props) {
      const { t, useTabInfo } = props
      const tabInfo = typeof useTabInfo === 'function' ? useTabInfo() : null
      const address = tabInfo?.tab?.navigation?.address || tabInfo?.tab?.contentId || props.address || ''
      const target = parseDiffAddress(address)
      const name = target ? fileBaseName(target.filePath) : t('tab.title')
      const badge = target ? diffContextBadge(target, t) : ''
      return h('span', { className: 'gg_tab_title', title: target ? target.filePath : name },
        h(Icon, { name: 'split', size: 13 }),
        h('span', { className: 'gg_tab_title_text' }, name),
        badge ? h('span', { className: 'gg_tab_branch' }, badge) : null)
    }

    let pendingOpenTimer = null

    function isGitGraphActive(ctx) {
      const sidebar = ctx.get('sidebarRight')
      if (!sidebar) return false
      try {
        if (sidebar.isExpanded() !== true) return false
        const active = typeof sidebar.active === 'function' ? sidebar.active() : undefined
        return active?.kind === TAB_KIND
      } catch {
        return false
      }
    }

    function reportDockError(message) {
      console.error(`dsh-git-graph: ${message}`)
      publishMeta(prev => ({ ...prev, dockError: message, dockTick: Date.now() }))
    }

    function toggleGitGraphTab(ctx) {
      if (pendingOpenTimer !== null) {
        clearTimeout(pendingOpenTimer)
        pendingOpenTimer = null
      }
      const sidebar = ctx.get('sidebarRight')
      if (!sidebar) {
        reportDockError('sidebarRight service is undefined')
        return
      }
      try {
        // Only hide when the right sidebar is expanded AND Git Graph is already the active tab.
        // If another tab (e.g. Files or Terminal) is active, switch directly to Git Graph.
        if (isGitGraphActive(ctx)) {
          const active = typeof sidebar.active === 'function' ? sidebar.active() : undefined
          if (active && typeof sidebar.hide === 'function') sidebar.hide(active.id)
          else sidebar.toggleExpanded()
          publishMeta(prev => ({ ...prev, dockError: null, dockTick: Date.now() }))
          return
        }
        sidebar.openTab(TAB_KIND)
        if (sidebar.isExpanded() !== true) {
          pendingOpenTimer = setTimeout(() => {
            pendingOpenTimer = null
            if (sidebar.isExpanded() === true) {
              publishMeta(prev => ({ ...prev, dockError: null, dockTick: Date.now() }))
              return
            }
            try {
              sidebar.openTab(TAB_KIND)
            } catch (err) {
              reportDockError(err instanceof Error ? err.message : String(err))
              return
            }
            if (sidebar.isExpanded() === true) publishMeta(prev => ({ ...prev, dockError: null, dockTick: Date.now() }))
            else reportDockError('openTab had no effect')
          }, 120)
          return
        }
        publishMeta(prev => ({ ...prev, dockError: null, dockTick: Date.now() }))
      } catch (err) {
        reportDockError(err instanceof Error ? err.message : String(err))
      }
    }

    function GitGraphHeaderButton(props) {
      const { t, sessionId, useSessions, isActive, toggleTab } = props
      const cwd = useSessionCwd(useSessions, sessionId)
      const { byCwd, dockError } = useSharedMeta()
      const info = cwd ? byCwd[cwd] : null
      const active = typeof isActive === 'function' ? isActive() === true : false
      const tooltip = dockError || (active ? t('header.close') : t('header.open'))

      return h('button', {
        type: 'button',
        className: 'gg_header_btn',
        title: tooltip,
        'aria-label': dockError ? `${t('header.button')}: ${dockError}` : t('header.button'),
        'aria-pressed': active,
        'data-plugin': 'git-graph',
        onClick: () => { if (typeof toggleTab === 'function') toggleTab() },
      },
      h('span', { className: 'gg_header_icon' },
        h(GitGraphIcon, { size: 15, active }),
        (info?.totalChanges ?? 0) > 0 ? h('span', { className: 'gg_header_dot', 'aria-hidden': true }) : null),
      h('span', { className: 'gg_header_label' }, t('header.button')))
    }

    // -----------------------------------------------------------------------
    // Stylesheet (Theme-aware via DSH --dsw-alias-* design tokens)
    // -----------------------------------------------------------------------

    const CSS = `
.gg_root {
  container-type: inline-size;
  container-name: gg;
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  width: 100%;
  box-sizing: border-box;
  overflow: hidden;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
  font-size: 12.5px;
  line-height: 1.4;
  outline: none;
}
.gg_root *, .gg_root *::before, .gg_root *::after { box-sizing: border-box; }
.gg_mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
.gg_ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gg_muted { color: var(--dsw-alias-label-secondary); }
.gg_clickable { cursor: pointer; }

/* Toolbar */
.gg_toolbar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 4px 10px;
  background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1));
  border-bottom: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  flex-wrap: wrap;
}
.gg_tb_group { display: flex; align-items: center; gap: 4px; min-width: 0; }
.gg_tb_spacer { flex: 1 1 auto; }
.gg_repo_chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 180px;
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  font-weight: 600;
  font-size: 12px;
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent);
}
.gg_tb_repo_wrap {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding-left: 6px;
  border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  border-radius: 6px;
  background: var(--dsw-alias-bg-base);
  height: 26px;
}
.gg_repo_sel { border: 0 !important; background: transparent !important; max-width: 180px; height: 24px !important; }
.gg_tb_btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  border-radius: 6px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}
.gg_tb_btn:hover { background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent)); }
.gg_tb_btn.is-active {
  border-color: var(--dsw-alias-state-business-primary, #3b82f6);
  color: var(--dsw-alias-state-business-primary, #3b82f6);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 10%, transparent);
}
.gg_tb_btn:disabled { opacity: 0.5; cursor: default; }
.gg_tb_text { max-width: 130px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gg_ab_badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 15px;
  height: 15px;
  padding: 0 4px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 18%, transparent);
  color: var(--dsw-alias-state-warn-primary, #d97706);
}
.gg_ab_ahead {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 18%, transparent);
  color: var(--dsw-alias-state-business-primary, #3b82f6);
}

/* Operation in-progress banner */
.gg_op_banner {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 12%, var(--dsw-alias-bg-base));
  border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 35%, transparent);
  color: var(--dsw-alias-state-warn-primary, #d97706);
  font-size: 12px;
  font-weight: 500;
}
.gg_op_text { flex: 1; }
.gg_op_actions { display: flex; gap: 6px; }

/* Search Bar */
.gg_search_bar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  background: var(--dsw-alias-bg-layer-1);
  border-bottom: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  color: var(--dsw-alias-label-secondary);
}
.gg_search_input {
  flex: 1;
  min-width: 80px;
  height: 24px;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  outline: none;
}
.gg_search_flag {
  height: 22px;
  padding: 0 6px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.gg_search_flag:hover { background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent)); }
.gg_search_flag.is-active {
  color: var(--dsw-alias-state-business-primary, #3b82f6);
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 45%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 12%, transparent);
}
.gg_search_count { font-size: 11px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.gg_mark {
  background: color-mix(in srgb, #f59e0b 38%, transparent);
  color: inherit;
  border-radius: 2px;
  padding: 0 1px;
}

/* Main body */
.gg_body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.gg_table_pane {
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* Commit Table */
.gg_table_scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
}
.gg_thead, .gg_row {
  display: grid;
  grid-template-columns: var(--gg-graph-w, 56px) minmax(140px, 1fr) 112px 110px 76px;
  align-items: center;
  width: 100%;
}
.gg_thead {
  position: sticky;
  top: 0;
  z-index: 3;
  height: 26px;
  background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1));
  border-bottom: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
  user-select: none;
}
.gg_th { padding: 0 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gg_tbody { display: flex; flex-direction: column; }
.gg_row {
  height: ${ROW_HEIGHT}px;
  cursor: pointer;
  user-select: none;
  border-bottom: 1px solid transparent;
}
.gg_row:hover { background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent)); }
.gg_row.is-selected {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 14%, transparent);
}
.gg_row.is-compare {
  background: color-mix(in srgb, #8f3ce8 14%, transparent);
}
.gg_row.is-match { background: color-mix(in srgb, #f59e0b 10%, transparent); }
.gg_row.is-match-current {
  background: color-mix(in srgb, #f59e0b 24%, transparent);
  box-shadow: inset 2px 0 0 #f59e0b;
}
.gg_row_head .gg_subj { font-weight: 600; }
.gg_td { padding: 0 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.gg_c_graph { padding: 0 !important; display: flex; align-items: center; overflow: visible !important; }
.gg_svg { display: block; flex: none; }
.gg_c_desc { display: flex; align-items: center; gap: 5px; }
.gg_subj { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.gg_c_date { font-size: 11.5px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.gg_c_author { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.gg_c_sha {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
}
.gg_sha_text { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
.gg_sha_copy {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  opacity: 0;
  cursor: pointer;
}
.gg_row:hover .gg_sha_copy { opacity: 1; }
.gg_sha_copy:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.16)); color: var(--dsw-alias-label-primary); }

/* Responsive columns when docked narrow */
@container gg (max-width: 560px) {
  .gg_thead, .gg_row { grid-template-columns: var(--gg-graph-w, 52px) minmax(120px, 1fr) 82px 66px; }
  .gg_c_author { display: none; }
  .gg_tb_label { display: none; }
}
@container gg (max-width: 400px) {
  .gg_thead, .gg_row { grid-template-columns: var(--gg-graph-w, 48px) minmax(110px, 1fr) 62px; }
  .gg_c_date, .gg_c_author { display: none; }
}

/* Ref Pills (VS Code Git Graph styling) */
.gg_refs { display: inline-flex; align-items: center; gap: 4px; flex: none; max-width: 55%; overflow: hidden; }
.gg_ref {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 18px;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  flex: none;
  border: 1px solid color-mix(in srgb, var(--gg-ref, #3b82f6) 55%, transparent);
  background: color-mix(in srgb, var(--gg-ref, #3b82f6) 14%, var(--dsw-alias-bg-base));
  color: var(--dsw-alias-label-primary);
}
.gg_ref_current {
  border-color: var(--gg-ref, #3b82f6);
  background: var(--gg-ref, #3b82f6);
  color: #ffffff;
  font-weight: 600;
}
.gg_ref_head_detached {
  border-color: var(--dsw-alias-state-warn-primary, #d97706);
  background: var(--dsw-alias-state-warn-primary, #d97706);
  color: #ffffff;
  font-weight: 600;
}
.gg_ref_remote {
  opacity: 0.88;
  border-style: dashed;
}
.gg_ref_remote_tail {
  margin-left: 2px;
  padding-left: 4px;
  border-left: 1px solid color-mix(in srgb, currentColor 35%, transparent);
  opacity: 0.85;
  font-size: 10px;
}
.gg_ref_tag {
  border-color: color-mix(in srgb, #e07b00 60%, transparent);
  background: color-mix(in srgb, #e07b00 14%, var(--dsw-alias-bg-base));
  color: var(--dsw-alias-label-primary);
}
.gg_ref_stash {
  border-style: dotted;
  border-color: var(--gg-ref, #8f3ce8);
}
.gg_ref_name { max-width: 150px; overflow: hidden; text-overflow: ellipsis; }

.gg_cmp_badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 4px;
  background: #8f3ce8;
  color: #ffffff;
  font-size: 10px;
  font-weight: 700;
  flex: none;
}
.gg_cmp_b { background: var(--dsw-alias-state-business-primary, #3b82f6); }

/* Uncommitted row */
.gg_uncommitted_cell { display: flex; align-items: center; gap: 5px; min-width: 0; overflow: hidden; }
.gg_uncommitted_label { font-style: italic; font-weight: 600; color: var(--dsw-alias-label-primary); white-space: nowrap; }
.gg_wt_pill {
  display: inline-flex;
  align-items: center;
  height: 17px;
  padding: 0 5px;
  border-radius: 999px;
  font-size: 10.5px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}
.gg_wt_pill_add { background: color-mix(in srgb, #16a34a 16%, transparent); color: var(--dsw-alias-state-success-primary, #16a34a); }
.gg_wt_pill_mod { background: color-mix(in srgb, #d97706 16%, transparent); color: var(--dsw-alias-state-warn-primary, #d97706); }
.gg_wt_pill_err { background: color-mix(in srgb, #dc2626 16%, transparent); color: var(--dsw-alias-state-error-primary, #dc2626); }

.gg_more_wrap { display: flex; justify-content: center; padding: 10px; }

/* Inline Accordion Details (frameless, expanded directly below the clicked commit row) */
.gg_row.is-expanded {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 15%, transparent);
}
.gg_inline_row {
  position: relative;
  display: grid;
  grid-template-columns: var(--gg-graph-w, 56px) minmax(0, 1fr);
  align-items: stretch;
  width: 100%;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 2%, var(--dsw-alias-bg-base));
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.gg_inline_gutter {
  position: relative;
  width: var(--gg-graph-w, 56px);
  min-height: 100%;
  overflow: visible;
}
.gg_svg_cont {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
}
.gg_inline_card {
  min-width: 0;
  margin: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.gg_inline_resizer_b {
  position: absolute;
  left: var(--gg-graph-w, 56px);
  right: 0;
  bottom: -4px;
  height: 7px;
  cursor: row-resize;
  z-index: 3;
  user-select: none;
}
.gg_inline_resizer_b::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 3px;
  height: 1px;
  background: transparent;
  transition: background 0.12s ease, height 0.12s ease, top 0.12s ease;
}
.gg_inline_resizer_b:hover::after,
.gg_inline_resizer_b.is-active::after {
  top: 2px;
  height: 2px;
  background: var(--dsw-alias-state-business-primary, #3b82f6);
}
.gg_detail { display: flex; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; }
.gg_detail_head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 10px;
  background: transparent;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.gg_detail_title { display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1; overflow: hidden; }
.gg_detail_subj { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; }
.gg_detail_actions { display: flex; align-items: center; gap: 4px; flex: none; }
.gg_sha_pill {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 14%, transparent);
  color: var(--dsw-alias-state-business-primary, #3b82f6);
  flex: none;
}
.gg_meta_chip {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
  color: var(--dsw-alias-label-secondary);
}
.gg_stats_inline { font-size: 11.5px; color: var(--dsw-alias-label-secondary); white-space: nowrap; margin-left: 4px; }

.gg_detail_body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.gg_detail_col {
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.gg_detail_info_files {
  display: flex;
  flex-direction: row;
  align-items: stretch;
}
.gg_detail_meta_pane {
  flex: none;
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 140px;
  overflow-y: auto;
}
.gg_detail_resizer {
  position: relative;
  flex: none;
  width: 7px;
  margin: 0 -3px;
  cursor: col-resize;
  z-index: 2;
  user-select: none;
}
.gg_detail_resizer::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 3px;
  width: 1px;
  background: var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  transition: background 0.12s ease, width 0.12s ease, left 0.12s ease;
}
.gg_detail_resizer:hover::after,
.gg_detail_resizer.is-active::after {
  left: 2px;
  width: 2px;
  background: var(--dsw-alias-state-business-primary, #3b82f6);
}
.gg_detail_files_pane {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}
.gg_close_mobile { display: none; }
.gg_meta_loading_row { flex-direction: row; align-items: center; justify-content: space-between; }
.gg_meta_row_head { align-items: center; }

@container gg (max-width: 600px) {
  .gg_inline_card {
    height: auto !important;
    max-height: 68vh;
  }
  .gg_inline_resizer_b { display: none; }
  .gg_detail {
    height: auto;
    max-height: 68vh;
  }
  .gg_detail_body {
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }
  .gg_detail_col {
    flex: none;
    overflow: visible;
  }
  .gg_detail_info_files {
    flex-direction: column;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }
  .gg_detail_meta_pane {
    width: 100% !important;
    min-width: 0;
    max-height: none;
    overflow: visible;
    border-bottom: 1px solid var(--dsw-alias-border-l1);
  }
  .gg_detail_resizer { display: none; }
  .gg_detail_files_pane {
    flex: none;
    overflow: visible;
  }
  .gg_files_scroll {
    flex: none;
    overflow: visible;
    padding-bottom: 6px;
  }
  .gg_close_desktop { display: none; }
  .gg_close_mobile { display: inline-flex; width: 22px; height: 22px; }
  .gg_diff_hint { display: none; }
  .gg_meta_card { padding: 10px 10px 10px 8px; gap: 5px; }
  .gg_meta_k { width: 50px; }
  .gg_meta_sha { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .gg_meta_email { display: none; }
  .gg_commit_body { font-size: 13px; line-height: 1.55; margin-top: 8px; padding-top: 8px; }
  .gg_files_bar { padding: 7px 10px; }
  .gg_frow { min-height: 32px; height: auto; padding-top: 4px; padding-bottom: 4px; font-size: 12.5px; }
}
@container gg (max-width: 480px) {
  .gg_inline_row {
    grid-template-columns: minmax(0, 1fr);
    border-left: 3px solid var(--gg-inline-accent, var(--dsw-alias-state-business-primary, #3b82f6));
  }
  .gg_inline_gutter { display: none; }
  .gg_meta_card { padding: 10px 12px; }
  .gg_files_bar { padding: 7px 12px; }
}

.gg_meta_card {
  flex: 1 1 auto;
  padding: 8px 12px 10px 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11.5px;
}
.gg_diff_hint {
  font-size: 11px;
  color: var(--dsw-alias-label-caption, var(--dsw-alias-label-secondary));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.gg_meta_row { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
.gg_meta_k { flex: none; width: 62px; color: var(--dsw-alias-label-secondary); font-size: 11px; }
.gg_meta_v { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.gg_parents { display: flex; gap: 5px; flex-wrap: wrap; }
.gg_parent_link {
  border: 0;
  padding: 0 4px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 12%, transparent);
  color: var(--dsw-alias-state-business-primary, #3b82f6);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  cursor: pointer;
}
.gg_parent_link:hover { text-decoration: underline; }
.gg_commit_body {
  margin: 6px 0 0;
  padding: 8px 0 0;
  border-top: 1px solid var(--dsw-alias-border-l1);
  border-radius: 0;
  background: transparent;
  font: inherit;
  font-size: 12px;
  line-height: 1.55;
  color: var(--dsw-alias-label-primary);
  white-space: pre-wrap;
  word-break: break-word;
}

/* File list / tree */
.gg_files_bar {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 4px 8px 4px 10px;
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  background: transparent;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.gg_files_tools { display: flex; align-items: center; gap: 4px; }
.gg_files_filter { flex: none; padding: 4px 8px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.gg_files_scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 2px 0; }
.gg_frow {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  height: 24px;
  padding-right: 6px;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.gg_frow:hover { background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent)); }
.gg_frow_active { background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 14%, transparent) !important; }
.gg_fdir { color: var(--dsw-alias-label-secondary); }
.gg_fname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gg_fstat {
  flex: none;
  width: 15px;
  text-align: center;
  font-size: 10.5px;
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.gg_fstat_add { color: var(--dsw-alias-state-success-primary, #16a34a); }
.gg_fstat_mod { color: var(--dsw-alias-state-warn-primary, #d97706); }
.gg_fstat_del { color: var(--dsw-alias-state-error-primary, #dc2626); }
.gg_fstat_ren { color: #8f3ce8; }
.gg_fstat_conf { color: var(--dsw-alias-state-error-primary, #dc2626); }
.gg_fnum { display: inline-flex; gap: 4px; font-size: 10.5px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; flex: none; }
.gg_fnum_bin { color: var(--dsw-alias-label-secondary); }
.gg_num_add { color: var(--dsw-alias-state-success-primary, #16a34a); }
.gg_num_del { color: var(--dsw-alias-state-error-primary, #dc2626); }
.gg_fbtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  flex: none;
}
.gg_fbtn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.16)); color: var(--dsw-alias-label-primary); }
.gg_fbtn_danger:hover { color: var(--dsw-alias-state-error-primary, #dc2626); }

/* Working Tree commit box */
.gg_wt_commit {
  flex: none;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
}
.gg_wt_msg { min-height: 48px; resize: vertical; }
.gg_wt_commit_row { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
.gg_wt_commit_btns { display: flex; gap: 5px; }
.gg_wt_sec { margin-bottom: 4px; }
.gg_wt_sec_head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
  text-transform: uppercase;
  letter-spacing: 0.02em;
}
.gg_count_pill {
  padding: 0 5px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
  font-size: 10px;
}
.gg_wt_row_acts { display: inline-flex; align-items: center; gap: 1px; }

/* Diff Viewer (Standalone Independent Tab) */
.gg_diff_page { height: 100%; }
.gg_diff_wrap { display: flex; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; }
.gg_diff_head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 36px;
  padding: 5px 10px;
  background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1));
  border-bottom: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  flex-wrap: wrap;
}
.gg_diff_title_wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1 1 200px;
  overflow: hidden;
}
.gg_diff_path {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.gg_diff_controls { display: flex; align-items: center; gap: 6px; flex: none; }
.gg_diff_trunc {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 10px;
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 12%, transparent);
  color: var(--dsw-alias-state-warn-primary, #d97706);
  font-size: 11.5px;
}
.gg_diff_scroll { flex: 1 1 auto; min-height: 0; overflow: auto; }
.gg_diff_table {
  width: 100%;
  border-collapse: collapse;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 19px;
  tab-size: 4;
}
.gg_diff_split { table-layout: fixed; }
.gg_col_num { width: 48px; }
.gg_col_code { width: calc(50% - 48px); }
.gg_diff_sides {
  position: sticky;
  top: 0;
  z-index: 2;
}
.gg_diff_side_th {
  padding: 4px 10px;
  text-align: left;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1));
  border-bottom: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.gg_diff_hunk td {
  padding: 3px 10px;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 10%, var(--dsw-alias-bg-base));
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.gg_d_num {
  width: 44px;
  min-width: 40px;
  padding: 0 7px;
  text-align: right;
  color: var(--dsw-alias-label-caption, var(--dsw-alias-label-secondary));
  user-select: none;
  vertical-align: top;
  border-right: 1px solid var(--dsw-alias-border-l1);
}
.gg_d_mid {
  border-left: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
}
.gg_diff_row { height: 20px; }
.gg_d_sign { width: 18px; text-align: center; user-select: none; vertical-align: top; }
.gg_d_code { padding: 0 8px; white-space: pre; vertical-align: top; }
.gg_diff_split .gg_d_code { white-space: pre-wrap; word-break: break-word; overflow-wrap: anywhere; }
.gg_d_add { background: var(--dsw-alias-file-diff-added-bg, color-mix(in srgb, #16a34a 14%, transparent)); }
.gg_d_add .gg_diff_inline { background: color-mix(in srgb, var(--dsw-alias-file-diff-added-marker, #16a34a) 28%, transparent); border-radius: 2px; }
.gg_d_del { background: var(--dsw-alias-file-diff-deleted-bg, color-mix(in srgb, #dc2626 14%, transparent)); }
.gg_d_del .gg_diff_inline { background: color-mix(in srgb, var(--dsw-alias-file-diff-deleted-marker, #dc2626) 28%, transparent); border-radius: 2px; }
.gg_d_num.gg_d_add {
  background: var(--dsw-alias-file-diff-added-gutter, color-mix(in srgb, #16a34a 18%, transparent));
  color: var(--dsw-alias-file-diff-added-marker, #16a34a);
  box-shadow: inset 3px 0 0 var(--dsw-alias-file-diff-added-marker, #16a34a);
}
.gg_d_num.gg_d_del {
  background: var(--dsw-alias-file-diff-deleted-gutter, color-mix(in srgb, #dc2626 18%, transparent));
  color: var(--dsw-alias-file-diff-deleted-marker, #dc2626);
  box-shadow: inset 3px 0 0 var(--dsw-alias-file-diff-deleted-marker, #dc2626);
}
.gg_diff_unified .gg_diff_row.gg_d_add .gg_d_num,
.gg_diff_unified .gg_diff_row.gg_d_add .gg_d_sign {
  background: var(--dsw-alias-file-diff-added-gutter, color-mix(in srgb, #16a34a 18%, transparent));
  color: var(--dsw-alias-file-diff-added-marker, #16a34a);
}
.gg_diff_unified .gg_diff_row.gg_d_del .gg_d_num,
.gg_diff_unified .gg_diff_row.gg_d_del .gg_d_sign {
  background: var(--dsw-alias-file-diff-deleted-gutter, color-mix(in srgb, #dc2626 18%, transparent));
  color: var(--dsw-alias-file-diff-deleted-marker, #dc2626);
}
.gg_diff_unified .gg_diff_row.gg_d_add .gg_d_num:first-child {
  box-shadow: inset 3px 0 0 var(--dsw-alias-file-diff-added-marker, #16a34a);
}
.gg_diff_unified .gg_diff_row.gg_d_del .gg_d_num:first-child {
  box-shadow: inset 3px 0 0 var(--dsw-alias-file-diff-deleted-marker, #dc2626);
}
.gg_d_meta { color: var(--dsw-alias-label-secondary); font-style: italic; }
.gg_d_pad { background: color-mix(in srgb, var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-label-primary)) 35%, transparent); }
.gg_diff_empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 28px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  text-align: center;
}
.gg_diff_err { color: var(--dsw-alias-state-error-primary, #dc2626); }

/* Popovers, Context Menu & Dialogs */
.gg_pop_wrap { position: relative; }
.gg_popover {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 40;
  padding: 8px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1));
  border: 1px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.22);
}
.gg_branch_pop { width: 250px; display: flex; flex-direction: column; gap: 6px; }
.gg_settings_pop { left: auto; right: 0; width: 276px; display: flex; flex-direction: column; gap: 8px; }
.gg_pop_list { max-height: 260px; overflow-y: auto; display: flex; flex-direction: column; gap: 1px; }
.gg_pop_sec {
  padding: 6px 6px 2px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
  text-transform: uppercase;
}
.gg_pop_item {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 5px 6px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.gg_pop_item:hover { background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent)); }
.gg_pop_item.is-active { color: var(--dsw-alias-state-business-primary, #3b82f6); }
.gg_pop_check { width: 14px; display: inline-flex; justify-content: center; flex: none; }
.gg_pop_bold { font-weight: 600; }
.gg_head_tag {
  margin-left: auto;
  font-size: 10px;
  padding: 0 4px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 15%, transparent);
  color: var(--dsw-alias-state-business-primary, #3b82f6);
}
.gg_set_row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; }
.gg_set_checks { display: flex; flex-direction: column; gap: 5px; padding-top: 4px; border-top: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1)); }

.gg_menu {
  position: fixed;
  z-index: 90;
  min-width: 210px;
  max-width: 290px;
  padding: 4px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1));
  border: 1px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
}
.gg_menu_head {
  padding: 5px 8px;
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
  border-bottom: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  margin-bottom: 3px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.gg_menu_item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.gg_menu_item:hover { background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent)); }
.gg_menu_item.is-danger { color: var(--dsw-alias-state-error-primary, #dc2626); }
.gg_menu_spacer { width: 13px; flex: none; }
.gg_menu_sep { height: 1px; margin: 3px 4px; background: var(--dsw-alias-border-l2, var(--dsw-alias-border-l1)); }

.gg_modal_backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.42);
}
.gg_modal {
  width: 100%;
  max-width: 430px;
  border-radius: 10px;
  background: var(--dsw-alias-bg-base);
  border: 1px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.32);
  overflow: hidden;
}
.gg_modal_head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  font-size: 13.5px;
}
.gg_modal_body { padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
.gg_modal_text { margin: 0; font-size: 12.5px; line-height: 1.5; word-break: break-word; }
.gg_modal_muted { margin: 0; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.gg_modal_foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 10px 14px;
  border-top: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
}
.gg_field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.gg_radios { display: flex; flex-direction: column; gap: 6px; }
.gg_radio {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 9px;
  border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  border-radius: 7px;
  cursor: pointer;
  font-size: 12px;
}
.gg_radio.is-active {
  border-color: var(--dsw-alias-state-business-primary, #3b82f6);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 9%, transparent);
}
.gg_radio.is-active.is-danger {
  border-color: var(--dsw-alias-state-error-primary, #dc2626);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #dc2626) 9%, transparent);
}
.gg_checkbox { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; cursor: pointer; }
.gg_checkbox_sm { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.gg_tag_info { display: flex; flex-direction: column; gap: 6px; font-size: 12px; }
.gg_kv { display: flex; gap: 8px; align-items: baseline; }
.gg_kv > span:first-child { width: 58px; flex: none; color: var(--dsw-alias-label-secondary); }
.gg_tag_msg {
  margin: 4px 0 0;
  padding: 8px;
  border-radius: 6px;
  background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1));
  font: inherit;
  white-space: pre-wrap;
}

/* Controls */
.gg_btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}
.gg_btn:hover { background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent)); }
.gg_btn:disabled { opacity: 0.5; cursor: default; }
.gg_btn_sm { height: 24px; padding: 0 8px; font-size: 11.5px; }
.gg_btn_xs { height: 22px; padding: 0 7px; font-size: 11px; }
.gg_btn_primary {
  border-color: transparent;
  background: var(--dsw-alias-state-business-primary, #2563eb);
  color: #ffffff;
}
.gg_btn_primary:hover { filter: brightness(1.08); background: var(--dsw-alias-state-business-primary, #2563eb); }
.gg_btn_danger {
  border-color: transparent;
  background: var(--dsw-alias-state-error-primary, #dc2626);
  color: #ffffff;
}
.gg_btn_danger:hover { filter: brightness(1.08); background: var(--dsw-alias-state-error-primary, #dc2626); }
.gg_iconbtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  flex: none;
}
.gg_iconbtn:hover { background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent)); color: var(--dsw-alias-label-primary); }
.gg_iconbtn.is-active { color: var(--dsw-alias-state-business-primary, #3b82f6); background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 12%, transparent); }
.gg_iconbtn:disabled { opacity: 0.45; cursor: default; }
.gg_input, .gg_textarea, .gg_select_full, .gg_select_sm {
  width: 100%;
  border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  border-radius: 6px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  outline: none;
}
.gg_input, .gg_select_full { height: 30px; padding: 0 8px; }
.gg_input_sm, .gg_select_sm { height: 24px; padding: 0 6px; font-size: 11.5px; width: auto; }
.gg_branch_pop .gg_input_sm, .gg_files_filter .gg_input_sm { width: 100%; }
.gg_textarea { padding: 6px 8px; }
.gg_input:focus, .gg_textarea:focus { border-color: var(--dsw-alias-state-business-primary, #3b82f6); }

.gg_seg {
  display: inline-flex;
  padding: 2px;
  gap: 2px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
  background: var(--dsw-alias-bg-base);
}
.gg_seg_btn {
  height: 20px;
  padding: 0 7px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.gg_seg_btn.is-active {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 16%, transparent);
  color: var(--dsw-alias-state-business-primary, #3b82f6);
  font-weight: 600;
}

/* States & Toast */
.gg_state_wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 36px 20px;
  text-align: center;
  color: var(--dsw-alias-label-secondary);
}
.gg_state_title { margin: 0; font-size: 13.5px; color: var(--dsw-alias-label-primary); }
.gg_state_hint { margin: 0; max-width: 420px; font-size: 12px; line-height: 1.5; word-break: break-word; }
.gg_state_actions { display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: center; }
.gg_empty_sm { padding: 18px 10px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.gg_spinner {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--dsw-alias-label-secondary) 28%, transparent);
  border-top-color: var(--dsw-alias-state-business-primary, #3b82f6);
  animation: gg-spin 0.75s linear infinite;
}
.gg_spinner_xs { width: 12px; height: 12px; border-width: 1.8px; }
@keyframes gg-spin { to { transform: rotate(360deg); } }

.gg_toast {
  position: absolute;
  right: 12px;
  bottom: 12px;
  z-index: 80;
  max-width: min(440px, calc(100% - 24px));
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1));
  border: 1px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.24);
  font-size: 12px;
}
.gg_toast_err {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #dc2626) 50%, transparent);
  color: var(--dsw-alias-state-error-primary, #dc2626);
}
.gg_toast_text { flex: 1; white-space: pre-wrap; word-break: break-word; max-height: 120px; overflow-y: auto; }

/* DSH Tab Chip Title & Session Header Utility Button */
.gg_tab_title { display: inline-flex; align-items: center; gap: 5px; min-width: 0; }
.gg_tab_title_text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gg_tab_branch {
  max-width: 84px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0 5px;
  height: 16px;
  line-height: 16px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 500;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 14%, transparent);
  color: var(--dsw-alias-state-business-primary, #3b82f6);
}
.gg_tab_dirty {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-state-warn-primary, #d97706);
  flex: none;
}

.gg_header_btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}
.gg_header_btn:hover {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent));
}
.gg_header_btn[aria-pressed='true'] {
  color: var(--dsw-alias-state-business-primary, #3b82f6);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 12%, transparent);
}
.gg_header_btn:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #3b82f6); outline-offset: 2px; }
.gg_header_icon { position: relative; display: inline-flex; align-items: center; }
.gg_header_dot {
  position: absolute;
  top: -2px;
  right: -3px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-state-warn-primary, #d97706);
}
.gg_header_label { max-width: 100px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 900px) {
  .gg_header_label { display: none; }
  .gg_header_btn { padding: 0 6px; }
}
@media (prefers-reduced-motion: reduce) {
  .gg_spinner { animation: none; }
}
`

    // -----------------------------------------------------------------------
    // Client plugin entry
    // -----------------------------------------------------------------------

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)

        ctx.effect(() => ctx.locale.register(NS, { en: DICT.en, zh: DICT.zh }), 'git-graph: dictionaries')

        ctx.effect(() => {
          if (typeof document === 'undefined') return () => {}
          const style = document.createElement('style')
          style.setAttribute('data-plugin-css', '@local/dsh-git-graph')
          style.textContent = CSS
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'git-graph: stylesheet')

        // Wait for sidebarRightTabs before registering the tab definitions so
        // load order never drops either tab type.
        ctx.inject(['sidebarRightTabs'], (scope) => {
          scope.effect(() => scope.sidebarRightTabs.register({
            id: TAB_ID,
            kind: TAB_KIND,
            keepMounted: true,
            priority: 'extension',
            title: () => t('tab.title'),
            guide: [{
              id: 'git-graph',
              order: 35,
              title: () => t('tab.title'),
              description: () => t('guide.description'),
              icon: GitGraphIcon,
            }],
          }), 'git-graph: right-sidebar tab type')

          scope.effect(() => scope.sidebarRightTabs.register({
            id: DIFF_TAB_ID,
            kind: DIFF_TAB_KIND,
            keepMounted: true,
            priority: 'extension',
            patterns: ['dsh-resource://git-graph-diff/**'],
            canOpen: address => parseDiffAddress(address) !== undefined,
            title: address => diffTabTitleText(parseDiffAddress(address), t),
          }), 'git-graph: right-sidebar diff tab type')
        })

        const openResourceFallback = (address) => {
          const sidebar = ctx.get('sidebarRight')
          if (sidebar && typeof sidebar.openResource === 'function') {
            sidebar.openResource(address)
          }
        }

        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
          locale: NS,
          inject: () => ({ openResourceFallback }),
        }, GitGraphTabBody))

        ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab.title',
          key: TAB_ID,
          locale: NS,
        }, GitGraphTabTitle))

        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: DIFF_TAB_ID,
          locale: NS,
          inject: () => ({ openResourceFallback }),
        }, GitGraphDiffTabBody))

        ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab.title',
          key: DIFF_TAB_ID,
          locale: NS,
        }, GitGraphDiffTabTitle))

        ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'git-graph',
          order: -5,
          locale: NS,
          inject: () => ({
            isActive: () => isGitGraphActive(ctx),
            toggleTab: () => toggleGitGraphTab(ctx),
          }),
        }, GitGraphHeaderButton))

        ctx.effect(() => () => {
          if (pendingOpenTimer !== null) {
            clearTimeout(pendingOpenTimer)
            pendingOpenTimer = null
          }
        }, 'git-graph: cleanup timers')
      },
    }
  },
})
