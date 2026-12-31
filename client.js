window.__ModuleLoader__.load({
  id: 'dsh-todo-hub',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useSyncExternalStore, useContext, createContext, Fragment } = React;

    const NS = 'dsh-todo-hub';
    const PANEL = 'todo-hub';
    const API = 'dsh-todo-hub/api';
    const PAGE_POLL = 60_000;
    const BADGE_POLL = 300_000;
    const INBOX = 'inbox';
    const UPLOAD_LIMIT = 50 * 1024 * 1024;
    const IMAGE_NAME = /\.(png|jpe?g|gif|webp)$/i;
    // 重复待办的撤销提示多留一会儿，撤销是找回步骤勾选的唯一办法。
    const UNDO_TOAST = 20_000;
    const REMIND_TICK = 30_000;
    const REMIND_REFRESH = 300_000;
    // DSH 没开时错过的提醒，只补这么久以内的。
    const REMIND_WINDOW = 24 * 3_600_000;
    // 跟进有变化后标出来的时长，与服务端 CHANGED_MS 一致。
    const CHANGED_WINDOW = 48 * 3_600_000;
    // 详情宽度范围；页面里还要给导航和清单留地方。样式里的数字与这里一致。
    const DETAIL_MIN = 400;
    const DETAIL_MAX = 960;
    const DETAIL_STEP = 24;
    const NAV_WIDTH = 216;
    const LIST_MIN = 480;
    const COMMON_ZONES = ['Asia/Shanghai', 'Asia/Hong_Kong', 'Asia/Taipei', 'Asia/Tokyo', 'Asia/Singapore', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles'];

    // ---------------------------------------------------------------- 文案
    const zh = {
      title: '待办', inbox: '收件箱', today: '今天', upcoming: '即将到来', all: '全部', idea: '想法', done: '已完成', plans: '方案', followView: '跟进',
      projects: '项目', settings: '设置', addProject: '添加项目', openNav: '打开导航', close: '关闭', back: '返回', cancel: '取消', save: '保存',
      inboxSub: '个人待办，存在 {repo}', upcomingSub: '按日期排列', allSub: '所有未完成，含没有日期的', ideaSub: '还没决定做不做',
      doneSub: '按完成时间倒序', plansSub: '跨天要做完的一组事', projectSub: '{repo} · {dir}', noDir: '未关联本机目录',
      search: '搜索待办', filter: '筛选', sort: '排序', multi: '多选', list: '清单', boardView: '看板', refresh: '刷新',
      anyProject: '全部项目', priority: '优先级', type: '类型', actor: '谁来做', any: '不限', clearFilters: '清除筛选',
      sort_due: '按日期', sort_priority: '按优先级', sort_updated: '按更新时间',
      quick: '添加待办，回车保存', quickIdea: '记一个想法，回车保存', quickNone: '还没有可写入的项目',
      date: '日期', project: '项目', plan: '方案', none: '无', noPlan: '不归入方案', tomorrow: '明天', nextMonday: '下周一', pickDate: '选择日期', clearDate: '清除日期',
      yesterday: '昨天', weekday: '周{w}', weekdays: '日,一,二,三,四,五,六', dateLong: '{m} 月 {d} 日 周{w}', monthDay: '{m} 月 {d} 日',
      overdue: '逾期', dueToday: '今天到期', doing: '进行中', review: '待验收', loose: '未归入方案', noDate: '无日期', todo: '待办', searchResult: '搜索结果',
      thisWeek: '本周', earlier: '更早', confirm: '确定',
      todaySummary: '逾期 {overdue}，今天到期 {today}', dueCountHint: '逾期和今天到期的条数',
      searchSub: '全部项目，含已完成 · {n} 条', noMatch: '没有找到「{query}」', emptyFiltered: '没有符合筛选条件的待办', onlyUndated: '只看没有日期的',
      quickNotReady: '仓库准备好后才能在这里添加', quickError: '这个项目暂时读不到，不能添加', reopened: '已重新打开「{title}」', addTask: '添加',
      colorNames: '蓝色,绿色,紫色,橙色,粉色,青色,黄色,靛蓝', commonZones: '常用', allZones: '全部时区',
      st_idea: '想法', st_ready: '待办', st_: '待办', st_doing: '进行中', st_review: '待验收', st_blocked: '受阻', st_done: '已完成', st_wontdo: '不做',
      by_me: '你做', by_ai: 'AI 做', by_both: 'AI 起草', by_none: '未指定', type_feature: '需求', type_bug: '缺陷', type_task: '事项',
      markDone: '标记完成', reopen: '重新打开', changeDate: '改日期', askAi: '交给 AI', openSource: '在 {source} 打开', more: '更多', wontdo: '不做', finish: '完成',
      undated: '还有 {n} 条没安排日期', arrange: '去安排', emptyHere: '这里还没有待办', emptyProject: '按 N 记第一条，或在会话里对 AI 说「记一条待办」。',
      todayDone: '今天的事做完了', todayDoneHint: '接下来的安排在「即将到来」里。', showMore: '还有 {n} 条', emptyIdea: '想到什么先记在这里，决定做了再改成待办。',
      completed: '已完成「{title}」', markedWontdo: '已标记不做「{title}」', undo: '撤销', saved: '已保存', created: '已记下', createdIn: '已记到「{name}」',
      conflict: '内容在别处改过了，已刷新', failed: '没有保存：{reason}', aiFailed: '没能交给 AI：{reason}', copyFailed: '复制失败', dismiss: '知道了',
      selected: '已选 {n} 条', status: '状态', exitMulti: '退出多选', batchOk: '已修改 {n} 条', batchFail: '{n} 条没改成：{titles}', selectItem: '选择：{title}',
      description: '说明', edit: '编辑', noBody: '没有说明', steps: '步骤 {done}/{total}', notes: '备注与记录', addNote: '添加备注或进展…', addNoteButton: '添加',
      copy: '复制', copied: '已复制', loading: '读取中', retry: '重试', titleLabel: '标题', bodyLabel: '正文', due: '日期', overdueMark: '{date}（逾期）', addDate: '添加日期',
      resizeDetail: '拖动调整详情宽度，双击恢复默认',
      draftKept: '这条刚在别处改过。已读到最新内容，你输入的文字还在，确认后再保存。',
      aiAuthor: 'AI', aiResult: 'AI 结果', readOnly: '这个仓库还没准备好，只能查看。', goPrepare: '去准备',
      stale: '连不上服务器，显示的是 {time} 的数据，暂时不能修改。', staleReason: '读取失败：{reason}。显示的是 {time} 的数据，暂时不能修改。', staleEmpty: '读不到数据：{reason}', openSettings: '打开设置',
      projectFailed: '{name}：{reason}', daysLeft: '还剩 {n} 天', lastDay: '今天截止', expired: '已过期 {n} 天', planDue: '{date}截止',
      next: '下一步：{title}', blockedCount: '受阻 {n}', overdueCount: '逾期 {n}', showDone: '显示已完成', planGoal: '目标与说明',
      emptyPlans: '还没有方案', emptyPlansHint: '在会话里对 AI 说「给某项目建一个方案」。',
      move: '移动到', laneMore: '还有 {n} 条', laneAdd: '在「{name}」里新建', laneEmpty: '空',
      aiPrompt: '处理这条待办：{project} #{number}「{title}」。\n先用 todo_hub_read（view=task, project={repo}, number={number}）读内容，按 todo-hub skill 的流程和里面的步骤帮我推进：能由你做的直接准备好，需要我亲自做的告诉我怎么做。对外发布、发消息由我来。进展用 todo_hub_write 写回。',
      // 引导和设置
      welcome: '开始使用待办', welcomeLead: '待办保存在你自己的 Gitea 或 GitHub 仓库里。连接一次，四步完成。',
      step1: '连接账号', step2: '选收件箱', step3: '选项目', step4: '准备仓库', nextStep: '下一步', prevStep: '上一步', skip: '跳过', later: '暂不处理', start: '确认并开始使用', finishNow: '开始使用',
      sourceType: '来源', serverName: '名称', serverUrl: '服务器地址', token: '访问令牌', tokenKeep: '不填就继续用现在的令牌',
      tokenHelp_gitea: '在 Gitea「设置 → 应用 → 生成令牌」创建。仓库和组织访问范围选「全部」，权限选：issue 读写、repository 只读、user 只读。',
      tokenHelp_github: '创建 fine-grained token：选好账号或组织，只勾选需要的仓库，权限里把 Issues 设为读写。一个令牌只管一个账号或组织，要跨组织就再加一个连接。',
      tokenStore: '令牌只保存在 DSH 的凭据库里，不写进配置文件。', openTokenPage: '打开创建页面', testConn: '测试连接', connected: '已连接，登录账号 {user}',
      insecure: '这个地址用的是 http，令牌会明文传输。', defaultServerName: '我的 {source}', testing: '连接中…', saving: '保存中…',
      inboxHelp: '不属于任何项目的事（比如「给房东转房租」）记在收件箱里。选一个私有仓库来存放。', searchRepo: '搜索仓库', private: '私有', public: '公开',
      publicWarn: '公开仓库里的待办任何人都能看到。不想公开，就换成私有仓库。', noRepo: '没有找到仓库', newRepo: '去 {source} 新建一个仓库', reload: '刷新列表',
      displayName: '显示名', localDir: '本机目录', noLocalDir: '不关联本机目录', dirHelp: '本机目录用于「交给 AI」时在对应项目里开会话，可以以后再填。',
      pickedCount: '已选 {n} 个项目', prepareHelp: '待办用标签记录状态、类型和优先级。缺标签的仓库，确认后才会写入。只新建标签，不改动已有待办。',
      willCreate: '将新建或调整 {n} 个标签', isReady: '已就绪', checking: '检查中…', showDetail: '查看明细', hideDetail: '收起',
      settingsLead: '改完立即生效，不用重启。', backToTodo: '返回待办', servers: '连接', add: '添加', test: '测试', editServer: '编辑', remove: '移除', confirmRemove: '确认移除？',
      account: '账号 {user}', tokenSet: '令牌已设置', tokenMissing: '没有令牌', tokenBad: '令牌已失效', ok: '正常', unreachable: '连不上',
      addServerFirst: '先添加一个连接。', chooseServer: '连接', repoLabel: '仓库', color: '颜色', enabled: '启用 {name}', prepare: '准备仓库', reorder: '拖动或按上下键调整顺序：{name}',
      removeNote: '移除项目只是从待办里拿掉，不会动仓库。停用后不显示，配置保留。', change: '更换', choose: '选择', noInbox: '还没有设置收件箱',
      preferences: '偏好', timeZone: '时区', followSystem: '跟随系统（{zone}）', zoneHelp: '决定「今天」和「逾期」怎么算。',
      configSummary: '待办的服务器、项目和时区设置', prepared: '仓库已准备好', nothingToDo: '不需要改动',
      repeat: '重复', repeatNone: '不重复', repeatNeedDate: '先添加日期', skipOnce: '跳过这次', rolled: '已完成「{title}」这一次，下次 {date}', rolledSteps: '已完成「{title}」这一次，步骤已清空，下次 {date}', batchRolled: '已完成 {n} 条，其中 {r} 条重复待办排到了下一次', undoRolled: '撤销重复项', repeatByWeek: '按所选星期重复', repeatByMonth: '按所选日期重复', clearDateAll: '清除日期（同时取消重复和提醒）', remindDenied: '系统通知被拒绝了。到「系统设置 → 通知 → DeepSeek Harness」里允许后再试。', skipped: '已跳过「{title}」，下次 {date}', undone: '已撤销', rollRecord: '完成记录',
      remind: '提醒', remindNone: '不提醒', remindTime: '其他时间', remindTitle: '待办提醒', remindMany: '{n} 条待办到时间了', remindSection: '提醒', remindHelp: '到点在这台电脑上弹系统通知。关掉窗口仍会提醒，退出 DSH 后不响，下次打开补发 24 小时内的。', remindTest: '发送测试通知', remindTestBody: '看到这条说明提醒可以正常弹出。点一下应该回到待办页面。', remindSent: '已发送。没看到弹窗的话，到「系统设置 → 通知 → DeepSeek Harness」里允许通知。', remindUnavailable: '这个页面弹不了系统通知，请在 DSH 桌面应用里使用。',
      attachments: '附件', addFile: '添加图片或文件', dropHint: '也可以拖进来，或直接粘贴截图', dropNow: '松手上传', uploading: '正在上传 {name}…', tooBig: '{name} 超过 50 MB，没有上传', uploadFailed: '{name} 没传上去：{reason}', download: '下载', downloadFailed: '下载失败：{reason}', removeFile: '删除 {name}', viewImage: '查看大图 {name}', imageFailed: '图片读不出来，可以在 {source} 里打开', screenshot: '截图',
      every_day: '每天', every_week: '每周', every_month: '每月', every_year: '每年', everyN_day: '每 {n} 天', everyN_week: '每 {n} 周', everyN_month: '每 {n} 个月', everyN_year: '每 {n} 年',
      repeatOnWeek: '每周{days}', repeatOnMonth: '每月 {days} 号', repeatDays: '（{days}）', listSeparator: '、', pickWeekdays: '星期几（可多选）', pickMonthDays: '几号（可多选）', weekShort: '周{w}',
      follow: '跟进', followNone: '不跟进', followNoRepeat: '重复待办不能设跟进', followNoState: '还没有状态', followNever: '还没查过', followLast: '{date} {result}', followNext: '下次 {date}', followUntil: '到 {date} 为止',
      follow_same: '没变化', follow_changed: '有变化', follow_failed: '没查成', followEnd_final: '已有结果，停止跟进', followEnd_expired: '已到期，停止跟进', followChanged: '有变化', followResume: '重新跟进：{every}',
      followHow: '在正文写一节「## 跟进」，说明去哪查、什么算变化，AI 才知道怎么查。', followOff: '每日巡查没有打开，不会自动查。', followOffLink: '去打开', followPaused: '每日巡查现在没在运行，不会自动查。',
      notice_changed: '跟进有变化：{state}', notice_failed: '连续几次没查成，需要看一下', notice_expired: '跟进到期，仍没有结果', noticeMany: '{n} 条待办有新情况',
      followSub: '等外部结果的事，每天自动查', followGroup_changed: '有变化', followGroup_failed: '没查成', followGroup_same: '没有新变化', followGroup_never: '还没查', followGroup_stopped: '已停止',
      followNavNews: '{n} 条在跟进，{m} 条有新情况', followNavEnded: '{m} 条有新情况',
      emptyFollow: '没有在跟进的事', emptyFollowHint: '在待办详情里设「跟进」，或对 AI 说「这个每天帮我查一下」。', checkNow: '现在查一遍', checking_follow: '正在查…', allChecked: '今天都查过了',
      briefName: '今日简报', briefAt: '{time} 更新', briefRunning: '正在整理今天的简报…', briefUpdating: '正在更新…', briefNext: '今天的简报 {time} 生成', briefIdle: '今天的简报还没生成', briefFailed: '这次没有生成出简报，可以看过程或再试一次。', briefStopped: '每日简报现在没在运行。', briefNow: '现在生成', briefRefresh: '现在更新', briefRetry: '重试',
      briefFocus: '今天先做', briefStep: '第一步', briefAdjust: '建议调整', briefAdvice: '建议', restOverdue: '其余逾期', restToday: '其余今天到期', briefRoutine: '每天例行', briefReview: '周复盘（{date}）', briefEmpty: '今天没有特别要排的事。', moveTo: '改到 {date}', moved: '「{title}」已改到 {date}', seeRun: '看过程', oldReviews: '往期周复盘（在 {source} 打开）', fold: '收起', unfold: '展开', foldBrief: '收起简报，只看清单', unfoldBrief: '展开简报',
      briefNotice: '今日简报好了',
      daily: '每天自动做', dailyHelp: '到点让 AI 做，结果直接显示在待办里，不用去会话里翻。每次会用一些 token；DSH 没运行时不做，下次打开补最近一次。工作区在自动化任务里改，模型在对应的会话里换。',
      daily_patrol: '每日巡查', daily_brief: '每日简报', dailyHelp_patrol: '查一遍设了「跟进」的待办：没变化只记一笔，有变化才通知。只查和记录，不会替你提交或回复。', dailyHelp_brief: '整理今天的重点和改期建议，周日加周复盘。只写简报，不改待办。简报存在收件箱里；多台电脑只在一台打开。',
      dailyNeedInbox: '先选收件箱才能打开', dailyTime: '{name}时间', dailyNext: '下次 {time}', dailyRunning: '正在进行', dailyIsOff: '未打开', dailyIsPaused: '已在自动化任务里暂停', dailyIsArchived: '会话已归档，不会再运行。重新打开会换一个新会话。', dailyCustom: '时间规则在自动化任务里改过', dailyUnavailable: '当前 DSH 没有启用定时任务，不能使用。', dailyFailed: '读不到状态：{reason}',
    };
    const en = {
      title: 'To-do', inbox: 'Inbox', today: 'Today', upcoming: 'Upcoming', all: 'All', idea: 'Ideas', done: 'Completed', plans: 'Plans', followView: 'Follow-ups',
      projects: 'Projects', settings: 'Settings', addProject: 'Add project', openNav: 'Open navigation', close: 'Close', back: 'Back', cancel: 'Cancel', save: 'Save',
      inboxSub: 'Personal to-dos, stored in {repo}', upcomingSub: 'By date', allSub: 'Everything open, including undated', ideaSub: 'Not decided yet',
      doneSub: 'Most recently completed first', plansSub: 'Work that spans several days', projectSub: '{repo} · {dir}', noDir: 'no local folder',
      search: 'Search', filter: 'Filter', sort: 'Sort', multi: 'Select', list: 'List', boardView: 'Board', refresh: 'Refresh',
      anyProject: 'All projects', priority: 'Priority', type: 'Type', actor: 'Who', any: 'Any', clearFilters: 'Clear filters',
      sort_due: 'By date', sort_priority: 'By priority', sort_updated: 'By last update',
      quick: 'Add a to-do, press Enter', quickIdea: 'Note an idea, press Enter', quickNone: 'No writable project yet',
      date: 'Date', project: 'Project', plan: 'Plan', none: 'None', noPlan: 'No plan', tomorrow: 'Tomorrow', nextMonday: 'Next Monday', pickDate: 'Pick a date', clearDate: 'Clear date',
      yesterday: 'Yesterday', weekday: '{w}', weekdays: 'Sun,Mon,Tue,Wed,Thu,Fri,Sat', dateLong: '{w} {m}/{d}', monthDay: '{m}/{d}',
      overdue: 'Overdue', dueToday: 'Due today', doing: 'In progress', review: 'To review', loose: 'Not in a plan', noDate: 'No date', todo: 'To do', searchResult: 'Search results',
      thisWeek: 'This week', earlier: 'Earlier', confirm: 'Set',
      todaySummary: '{overdue} overdue, {today} due today', dueCountHint: 'Overdue plus due today',
      searchSub: 'All projects, including completed · {n}', noMatch: 'Nothing matches “{query}”', emptyFiltered: 'Nothing matches the filters', onlyUndated: 'Undated only',
      quickNotReady: 'Prepare the repository to add items here', quickError: 'This project cannot be read right now', reopened: 'Reopened “{title}”', addTask: 'Add',
      colorNames: 'Blue,Green,Purple,Orange,Pink,Teal,Yellow,Indigo', commonZones: 'Common', allZones: 'All time zones',
      st_idea: 'Idea', st_ready: 'To do', st_: 'To do', st_doing: 'In progress', st_review: 'To review', st_blocked: 'Blocked', st_done: 'Done', st_wontdo: 'Won’t do',
      by_me: 'You', by_ai: 'AI', by_both: 'AI drafts', by_none: 'Unassigned', type_feature: 'Feature', type_bug: 'Bug', type_task: 'Task',
      markDone: 'Mark done', reopen: 'Reopen', changeDate: 'Change date', askAi: 'Hand to AI', openSource: 'Open in {source}', more: 'More', wontdo: 'Won’t do', finish: 'Done',
      undated: '{n} items have no date', arrange: 'Schedule them', emptyHere: 'Nothing here yet', emptyProject: 'Press N to add one, or ask the AI in any session.',
      todayDone: 'All clear for today', todayDoneHint: 'See Upcoming for what is next.', showMore: '{n} more', emptyIdea: 'Park ideas here; turn them into to-dos later.',
      completed: 'Completed “{title}”', markedWontdo: 'Marked won’t do “{title}”', undo: 'Undo', saved: 'Saved', created: 'Added', createdIn: 'Added to {name}',
      conflict: 'Changed elsewhere. Refreshed.', failed: 'Not saved: {reason}', aiFailed: 'Could not hand to AI: {reason}', copyFailed: 'Copy failed', dismiss: 'Dismiss',
      selected: '{n} selected', status: 'Status', exitMulti: 'Stop selecting', batchOk: '{n} updated', batchFail: '{n} failed: {titles}', selectItem: 'Select: {title}',
      description: 'Description', edit: 'Edit', noBody: 'No description', steps: 'Steps {done}/{total}', notes: 'Notes', addNote: 'Add a note or progress…', addNoteButton: 'Add',
      copy: 'Copy', copied: 'Copied', loading: 'Loading', retry: 'Retry', titleLabel: 'Title', bodyLabel: 'Description', due: 'Date', overdueMark: '{date} (overdue)', addDate: 'Add date',
      resizeDetail: 'Drag to resize details, double-click to reset',
      draftKept: 'This changed elsewhere. The latest version is loaded and your text is kept; check it and save again.',
      aiAuthor: 'AI', aiResult: 'AI result', readOnly: 'This repository is not prepared yet, so it is read-only.', goPrepare: 'Prepare',
      stale: 'Server unreachable. Showing data from {time}; editing is off.', staleReason: 'Reading failed: {reason}. Showing data from {time}; editing is off.', staleEmpty: 'Cannot read data: {reason}', openSettings: 'Open settings',
      projectFailed: '{name}: {reason}', daysLeft: '{n} days left', lastDay: 'Due today', expired: '{n} days past', planDue: 'Due {date}',
      next: 'Next: {title}', blockedCount: '{n} blocked', overdueCount: '{n} overdue', showDone: 'Show completed', planGoal: 'Goals and notes',
      emptyPlans: 'No plans yet', emptyPlansHint: 'Ask the AI in any session to create a plan.',
      move: 'Move to', laneMore: '{n} more', laneAdd: 'Add to {name}', laneEmpty: 'Empty',
      aiPrompt: 'Work on this to-do: {project} #{number} "{title}".\nRead it with todo_hub_read (view=task, project={repo}, number={number}) and move it forward following the todo-hub skill: prepare what you can, and tell me how to do the parts only I can do. I will publish and send messages myself. Write progress back with todo_hub_write.',
      welcome: 'Set up To-do', welcomeLead: 'Your to-dos live in your own Gitea or GitHub repositories. Connect once, four steps.',
      step1: 'Connect', step2: 'Pick an inbox', step3: 'Pick projects', step4: 'Prepare', nextStep: 'Next', prevStep: 'Back', skip: 'Skip', later: 'Not now', start: 'Confirm and start', finishNow: 'Start',
      sourceType: 'Source', serverName: 'Name', serverUrl: 'Server URL', token: 'Access token', tokenKeep: 'Leave empty to keep the current token',
      tokenHelp_github: 'Use a fine-grained token: choose the owner, select only the repositories you need, and set Issues to read and write. One token covers one account or organisation; add another connection for more.',
      tokenHelp_gitea: 'Create it in Gitea under Settings → Applications. Allow all repositories and organisations, with: issue read and write, repository read, user read.',
      tokenStore: 'The token is kept only in the DSH credential store.', openTokenPage: 'Open token page', testConn: 'Test connection', connected: 'Connected as {user}',
      insecure: 'This address uses http, so the token is sent unencrypted.', defaultServerName: 'My {source}', testing: 'Connecting…', saving: 'Saving…',
      inboxHelp: 'Things that belong to no project go to the inbox. Pick a private repository for it.', searchRepo: 'Search repositories', private: 'Private', public: 'Public',
      publicWarn: 'Anyone can read the to-dos in a public repository. Pick a private one to keep them to yourself.', noRepo: 'No repository found', newRepo: 'Create one in {source}', reload: 'Reload',
      displayName: 'Display name', localDir: 'Local folder', noLocalDir: 'No local folder', dirHelp: '“Hand to AI” starts a session in this folder. You can set it later.',
      pickedCount: '{n} projects selected', prepareHelp: 'Status, type and priority are stored as labels. Repositories that are missing some are only written to after you confirm. Existing items are not changed.',
      willCreate: '{n} labels to create or adjust', isReady: 'Ready', checking: 'Checking…', showDetail: 'Details', hideDetail: 'Hide',
      settingsLead: 'Changes apply immediately.', backToTodo: 'Back', servers: 'Connections', add: 'Add', test: 'Test', editServer: 'Edit', remove: 'Remove', confirmRemove: 'Confirm removal?',
      account: 'as {user}', tokenSet: 'token set', tokenMissing: 'no token', tokenBad: 'Token rejected', ok: 'OK', unreachable: 'Unreachable',
      addServerFirst: 'Add a connection first.', chooseServer: 'Connection', repoLabel: 'Repository', color: 'Color', enabled: 'Enable {name}', prepare: 'Prepare', reorder: 'Drag or use arrow keys to reorder {name}',
      removeNote: 'Removing a project only takes it off this list; the repository is untouched. Disabled projects are hidden.', change: 'Change', choose: 'Choose', noInbox: 'No inbox yet',
      preferences: 'Preferences', timeZone: 'Time zone', followSystem: 'System ({zone})', zoneHelp: 'Decides what counts as today and overdue.',
      configSummary: 'Servers, projects and time zone for To-do', prepared: 'Repository prepared', nothingToDo: 'Nothing to change',
      repeat: 'Repeat', repeatNone: 'Does not repeat', repeatNeedDate: 'Add a date first', skipOnce: 'Skip this time', rolled: 'Completed this “{title}”, next {date}', rolledSteps: 'Completed this “{title}”, steps unticked, next {date}', batchRolled: '{n} completed, {r} repeating ones moved to the next date', undoRolled: 'Undo repeats', repeatByWeek: 'Repeat on these weekdays', repeatByMonth: 'Repeat on these days', clearDateAll: 'Clear date (also removes repeat and reminder)', remindDenied: 'Notifications are blocked. Allow them under System Settings → Notifications → DeepSeek Harness.', skipped: 'Skipped “{title}”, next {date}', undone: 'Undone', rollRecord: 'Completion',
      remind: 'Reminder', remindNone: 'No reminder', remindTime: 'Other time', remindTitle: 'To-do reminder', remindMany: '{n} to-dos are due', remindSection: 'Reminders', remindHelp: 'Shows a system notification on this computer. Closing the window keeps reminders; quitting DSH stops them, and those missed in the last 24 hours are shown on the next start.', remindTest: 'Send a test notification', remindTestBody: 'Reminders work if you can see this. Clicking it should open the To-do page.', remindSent: 'Sent. If nothing appeared, allow notifications under System Settings → Notifications → DeepSeek Harness.', remindUnavailable: 'This page cannot show system notifications. Use the DSH desktop app.',
      attachments: 'Attachments', addFile: 'Add images or files', dropHint: 'You can also drop files here or paste a screenshot', dropNow: 'Drop to upload', uploading: 'Uploading {name}…', tooBig: '{name} is over 50 MB and was not uploaded', uploadFailed: '{name} was not uploaded: {reason}', download: 'Download', downloadFailed: 'Download failed: {reason}', removeFile: 'Delete {name}', viewImage: 'View {name}', imageFailed: 'Cannot show this image. Open it in {source}.', screenshot: 'Screenshot',
      every_day: 'Daily', every_week: 'Weekly', every_month: 'Monthly', every_year: 'Yearly', everyN_day: 'Every {n} days', everyN_week: 'Every {n} weeks', everyN_month: 'Every {n} months', everyN_year: 'Every {n} years',
      repeatOnWeek: 'Weekly on {days}', repeatOnMonth: 'Monthly on {days}', repeatDays: ' ({days})', listSeparator: ', ', pickWeekdays: 'Weekdays', pickMonthDays: 'Days of the month', weekShort: '{w}',
      follow: 'Follow-up', followNone: 'No follow-up', followNoRepeat: 'Not available for repeating to-dos', followNoState: 'No status yet', followNever: 'Not checked yet', followLast: '{date} {result}', followNext: 'next {date}', followUntil: 'until {date}',
      follow_same: 'no change', follow_changed: 'changed', follow_failed: 'check failed', followEnd_final: 'Outcome known, stopped', followEnd_expired: 'Expired, stopped', followChanged: 'Changed', followResume: 'Follow up again: {every}',
      followHow: 'Add a “## Follow-up” section to the description saying where to look and what counts as a change.', followOff: 'The daily check is off, so nothing is checked automatically.', followOffLink: 'Turn on', followPaused: 'The daily check is not running, so nothing is checked automatically.',
      notice_changed: 'Follow-up changed: {state}', notice_failed: 'Several checks in a row failed', notice_expired: 'Follow-up expired without an outcome', noticeMany: '{n} to-dos have news',
      followSub: 'Waiting on outside results, checked daily', followGroup_changed: 'Changed', followGroup_failed: 'Check failed', followGroup_same: 'Nothing new', followGroup_never: 'Not checked yet', followGroup_stopped: 'Stopped',
      followNavNews: '{n} being followed, {m} with news', followNavEnded: '{m} with news',
      emptyFollow: 'Nothing to follow up', emptyFollowHint: 'Set “Follow-up” on a to-do, or ask the AI to check something daily.', checkNow: 'Check now', checking_follow: 'Checking…', allChecked: 'All checked today',
      briefName: 'Today’s brief', briefAt: 'Updated {time}', briefRunning: 'Writing today’s brief…', briefUpdating: 'Updating…', briefNext: 'Today’s brief is due {time}', briefIdle: 'No brief for today yet', briefFailed: 'No brief came out of the last run. See what happened or try again.', briefStopped: 'The daily brief is not running.', briefNow: 'Write now', briefRefresh: 'Update now', briefRetry: 'Retry',
      briefFocus: 'Do first', briefStep: 'First step', briefAdjust: 'Suggested changes', briefAdvice: 'Suggestion', restOverdue: 'Also overdue', restToday: 'Also due today', briefRoutine: 'Daily routine', briefReview: 'Weekly review ({date})', briefEmpty: 'Nothing needs special attention today.', moveTo: 'Move to {date}', moved: '“{title}” moved to {date}', seeRun: 'See the run', oldReviews: 'Past reviews (open in {source})', fold: 'Collapse', unfold: 'Expand', foldBrief: 'Hide the brief, show the plain list', unfoldBrief: 'Show the brief',
      briefNotice: 'Today’s brief is ready',
      daily: 'Done daily', dailyHelp: 'The AI does these on time and the results show up in To-do, so there is no session to dig through. Each run uses some tokens. Nothing runs while DSH is closed; the latest missed run happens on the next start. Change the workspace in automation tasks, and the model in that session.',
      daily_patrol: 'Daily check', daily_brief: 'Daily brief', dailyHelp_patrol: 'Checks every to-do with a follow-up. No change is only recorded; changes notify you. It never submits or replies for you.', dailyHelp_brief: 'Sums up today’s focus and date suggestions, plus a weekly review on Sundays. It never changes to-dos. Stored in your inbox; turn it on on one computer only.',
      dailyNeedInbox: 'Pick an inbox first', dailyTime: '{name} time', dailyNext: 'Next {time}', dailyRunning: 'Running', dailyIsOff: 'Off', dailyIsPaused: 'Paused in automation tasks', dailyIsArchived: 'Its session is archived, so it no longer runs. Turning it on again uses a new session.', dailyCustom: 'The schedule was changed in automation tasks', dailyUnavailable: 'Scheduled tasks are not available in this DSH.', dailyFailed: 'Cannot read the status: {reason}',
    };

    const format = (template, params) =>
      String(template).replace(/\{(\w+)\}/g, (all, key) => (params && key in params ? params[key] : all));

    // ---------------------------------------------------------------- 纯函数
    const dayNumber = (iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
    const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);
    const addDays = (iso, n) => new Date((dayNumber(iso) + n) * 86_400_000).toISOString().slice(0, 10);
    const weekdayOf = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();
    const mondayOf = (iso) => addDays(iso, -((weekdayOf(iso) + 6) % 7));
    const shortDate = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

    const yearDate = (iso, today) => (iso.slice(0, 4) === today.slice(0, 4) ? shortDate(iso) : `${iso.slice(0, 4)}/${shortDate(iso)}`);

    /** 页面宽 page 时，详情能用的宽度；放不下时至少给 DETAIL_MIN。 */
    const clampDetailWidth = (width, page) => {
      const max = Math.max(DETAIL_MIN, Math.min(DETAIL_MAX, page - NAV_WIDTH - LIST_MIN));
      return Math.round(Math.min(max, Math.max(DETAIL_MIN, width)));
    };

    /** 重复规则的说明。weekdays 按周日起排列。 */
    const repeatText = (repeat, t, weekdays) => {
      if (!repeat) return t('repeatNone');
      const { every, unit, days } = repeat;
      const names = days?.map((d) => (unit === 'week' ? t('weekShort', { w: weekdays[d % 7] }) : d));
      const list = names?.join(t('listSeparator'));
      if (every === 1) {
        // 中文「每周一、四」里「周」只出现一次。
        if (unit === 'week' && list) return t('repeatOnWeek', { days: days.map((d) => weekdays[d % 7]).join(t('listSeparator')) });
        if (unit === 'month' && list) return t('repeatOnMonth', { days: list });
        return t(`every_${unit}`);
      }
      return t(`everyN_${unit}`, { n: every }) + (list ? t('repeatDays', { days: list }) : '');
    };

    /** 现在该弹的提醒：到点了、没超过补发时限、还没做完。 */
    const dueReminders = (tasks, now) => tasks.filter((task) => task.state === 'open' && task.status !== 'idea'
      && task.remindAt && task.remindAt <= now && now - task.remindAt < REMIND_WINDOW);

    /** 该弹的全部通知：到点的提醒，加上跟进的变化、连续失败和到期。id 用来登记，两类互不冲突。 */
    const dueNotices = (tasks, now) => [
      ...dueReminders(tasks, now).map((task) => ({ id: task.key, at: task.remindAt, kind: 'remind', task })),
      ...tasks.filter((task) => task.state === 'open' && task.follow?.notice
        && task.follow.notice.at <= now && now - task.follow.notice.at < REMIND_WINDOW)
        .map((task) => ({ id: `${task.key}@follow`, at: task.follow.notice.at, kind: task.follow.notice.kind, task })),
    ];
    const hasNews = (task, now) => task.state === 'open' && task.follow?.notice?.kind === 'changed' && now - task.follow.notice.at < CHANGED_WINDOW;
    /** 跟进里需要看一眼的情况：48 小时内的变化或到期，或最近一次没查成。 */
    const followNews = (task, now) => {
      if (task.state !== 'open' || !task.follow) return null;
      if (hasNews(task, now)) return 'changed';
      if (task.follow.notice?.kind === 'expired' && now - task.follow.notice.at < CHANGED_WINDOW) return 'expired';
      return !task.follow.ended && task.follow.last?.result === 'failed' ? 'failed' : null;
    };

    /** 当天第一次生成时通知一次，当天重写不再弹。 */
    const briefNotice = (brief, now) => (brief && brief.first <= now && now - brief.first < REMIND_WINDOW
      ? { id: `brief@${brief.date}`, at: brief.first, kind: 'brief' } : null);

    const FOLLOW_GROUPS = ['changed', 'failed', 'same', 'never', 'stopped'];
    // 有了最终结果的会同时停止跟进，刚出结果时仍要排在「有变化」里。
    const followGroup = (task, now) => (hasNews(task, now) ? 'changed' : task.follow.ended ? 'stopped'
      : task.follow.last?.result === 'failed' ? 'failed' : task.follow.last ? 'same' : 'never');
    const followSections = (tasks, now) => {
      const following = tasks.filter((task) => task.state === 'open' && task.follow)
        .sort((a, b) => a.follow.next.localeCompare(b.follow.next) || a.number - b.number);
      return FOLLOW_GROUPS.map((id) => ({ id, tasks: following.filter((task) => followGroup(task, now) === id) })).filter((s) => s.tasks.length);
    };

    const fileSize = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
    const assetUrl = (ref, asset, commentId) => new URL(`${API}/asset?${new URLSearchParams({
      projectId: ref.projectId, number: ref.number, id: asset.id, ...(commentId ? { comment: commentId } : {}),
    })}`, document.baseURI).href;

    const isOpen = (task) => task.state === 'open';
    const isActive = (task) => task.state === 'open' && task.status !== 'idea';
    const isUpcoming = (task, today) => isActive(task) && !!task.due && task.due > today;

    /** 侧栏各项的数量：还没处理完的条数，不受页面筛选和搜索影响。 */
    function navCounts(data, now) {
      const open = data.tasks.filter(isActive);
      const byKey = new Map(data.tasks.map((task) => [task.key, task]));
      return {
        today: [...data.buckets.overdue, ...data.buckets.today].filter((key) => byKey.get(key) && isOpen(byKey.get(key))).length,
        upcoming: data.tasks.filter((task) => isUpcoming(task, data.today)).length,
        all: open.length,
        idea: data.tasks.filter((task) => isOpen(task) && task.status === 'idea').length,
        plans: data.plans.filter((plan) => plan.state === 'open').length,
        follow: data.tasks.filter((task) => isOpen(task) && task.follow && !task.follow.ended).length,
        followNews: data.tasks.filter((task) => followNews(task, now)).length,
        projects: Object.fromEntries(data.projects.map((p) => [p.id, open.filter((task) => task.projectId === p.id).length])),
      };
    }

    function matches(task, filters) {
      if (filters.project && task.projectId !== filters.project) return false;
      if (filters.priority && task.priority !== filters.priority) return false;
      if (filters.type && task.type !== filters.type) return false;
      if (filters.by && task.by !== filters.by) return false;
      if (filters.undated && task.due) return false;
      return true;
    }

    const COMPARE = {
      due: (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.priority || 'P9').localeCompare(b.priority || 'P9') || a.number - b.number,
      priority: (a, b) => (a.priority || 'P9').localeCompare(b.priority || 'P9') || (a.due || '9999').localeCompare(b.due || '9999') || a.number - b.number,
      updated: (a, b) => (b.updated || '').localeCompare(a.updated || ''),
    };

    /** 当前视图要显示的分组。title 为 [文案键, 参数] 或字符串。 */
    function sectionsFor(view, data, { filters, sort, query }) {
      const byKey = new Map(data.tasks.map((task) => [task.key, task]));
      const compare = COMPARE[sort] || COMPARE.due;
      const pick = (list) => list.filter((task) => matches(task, filters)).sort(compare);
      const section = (id, title, list, tone) => ({ id, title, tone, tasks: list });
      const needle = (query || '').trim().toLowerCase();
      if (needle) {
        return [section('search', ['searchResult'], pick(data.tasks.filter((t) => t.title.toLowerCase().includes(needle))))].filter((s) => s.tasks.length);
      }
      const byProject = (list) => data.projects.map((p) => section(p.id, p.name, pick(list.filter((t) => t.projectId === p.id))));
      let out;
      if (view === 'today') {
        const bucket = (name) => pick((data.buckets[name] || []).map((key) => byKey.get(key)).filter((t) => t && isOpen(t)));
        out = [section('overdue', ['overdue'], bucket('overdue'), 'red'), section('today', ['dueToday'], bucket('today')),
          section('doing', ['doing'], bucket('doing')), section('review', ['review'], bucket('review'))];
      } else if (view === 'upcoming') {
        const later = pick(data.tasks.filter((t) => isUpcoming(t, data.today)));
        const days = [...new Set(later.map((t) => t.due))].sort();
        out = days.map((day) => section(day, ['day', day], later.filter((t) => t.due === day)));
      } else if (view === 'all') {
        out = byProject(data.tasks.filter(isActive));
      } else if (view === 'idea') {
        out = byProject(data.tasks.filter((t) => isOpen(t) && t.status === 'idea'));
      } else if (view === 'done') {
        const closed = data.tasks.filter((t) => !isOpen(t) && matches(t, filters))
          .sort((a, b) => (b.closedAt || '').localeCompare(a.closedAt || ''));
        const week = mondayOf(data.today);
        out = [section('today', ['today'], closed.filter((t) => t.closed === data.today)),
          section('week', ['thisWeek'], closed.filter((t) => t.closed !== data.today && t.closed >= week)),
          section('older', ['earlier'], closed.filter((t) => !(t.closed >= week)))];
      } else {
        const mine = data.tasks.filter((t) => t.projectId === view && isActive(t));
        const plans = data.plans.filter((p) => p.projectId === view && p.state === 'open');
        const inPlan = new Set(plans.map((p) => p.id));
        out = plans.map((p) => section(`plan-${p.id}`, p.title, pick(mine.filter((t) => t.plan?.id === p.id))));
        out.push(section('loose', [plans.length ? 'loose' : 'todo'], pick(mine.filter((t) => !t.plan || !inPlan.has(t.plan.id)))));
      }
      return out.filter((s) => s.tasks.length);
    }

    /**
     * 把简报并进「今天」：重点单独排在最前，其余分组不再重复列；建议挂在对应的待办上，清单里没有的另成一组。
     * 待办改过日期或做完后，建议作废。
     */
    function mergeBrief(sections, data) {
      const { brief } = data;
      const byKey = new Map(data.tasks.map((task) => [task.key, task]));
      const focus = (brief?.focus ?? []).flatMap((item) => (byKey.has(item.key) ? [{ item, task: byKey.get(item.key) }] : []));
      const advice = new Map((brief?.adjust ?? []).filter((item) => {
        const task = byKey.get(item.key);
        return task && isOpen(task) && (task.due ?? null) === item.from;
      }).map((item) => [item.key, item]));
      const taken = new Set(focus.map(({ task }) => task.key));
      const REST = { overdue: 'restOverdue', today: 'restToday' };
      const rest = sections.map((s) => {
        const tasks = s.tasks.filter((task) => !taken.has(task.key));
        return tasks.length < s.tasks.length && REST[s.id] ? { ...s, title: [REST[s.id]], tasks } : { ...s, tasks };
      }).filter((s) => s.tasks.length);
      const shown = new Set([...taken, ...rest.flatMap((s) => s.tasks.map((task) => task.key))]);
      const extra = [...advice.keys()].filter((key) => !shown.has(key)).map((key) => byKey.get(key));
      if (extra.length) rest.push({ id: 'adjust', title: ['briefAdjust'], tasks: extra });
      return { focus, rest, advice };
    }

    const LANES = ['ready', 'doing', 'review', 'blocked', 'done'];
    const laneOf = (task) => {
      if (task.state !== 'open') return task.status === 'done' ? 'done' : null;
      if (task.status === 'idea') return null;
      return task.status || 'ready';
    };

    /** 与服务端 checklist() 同一套规则，勾选序号才能对上。 */
    const CHECK_LINE = /^(\s*[-*] \[)([ xX])(\] )(.*)$/;

    function parseMarkdown(source) {
      const lines = String(source || '').split('\n').map((line) => line.replace(/\r$/, ''));
      const blocks = [];
      let checkIndex = 0;
      let i = 0;
      const isFence = (line) => line.trimStart().startsWith('```');
      const isItem = (line) => /^\s*([-*]|\d+\.) /.test(line);
      const isRow = (line) => /^\s*\|.*\|\s*$/.test(line);
      const cells = (line) => line.trim().slice(1, -1).split('|').map((cell) => cell.trim());
      while (i < lines.length) {
        const line = lines[i];
        if (isFence(line)) {
          const code = [];
          for (i += 1; i < lines.length && !isFence(lines[i]); i += 1) code.push(lines[i]);
          i += 1;
          blocks.push({ type: 'code', text: code.join('\n') });
        } else if (!line.trim()) {
          i += 1;
        } else if (/^#{1,6} /.test(line)) {
          blocks.push({ type: 'heading', text: line.replace(/^#+ /, '') });
          i += 1;
        } else if (/^\s*---+\s*$/.test(line)) {
          blocks.push({ type: 'rule' });
          i += 1;
        } else if (isRow(line)) {
          const rows = [];
          for (; i < lines.length && isRow(lines[i]); i += 1) {
            if (!/^[\s|:-]+$/.test(lines[i])) rows.push(cells(lines[i]));
          }
          blocks.push({ type: 'table', rows });
        } else if (isItem(line)) {
          const items = [];
          const ordered = /^\s*\d+\./.test(line);
          for (; i < lines.length && isItem(lines[i]); i += 1) {
            const check = CHECK_LINE.exec(lines[i]);
            if (check) {
              items.push({ text: check[4], checked: check[2] !== ' ', index: checkIndex });
              checkIndex += 1;
            } else {
              items.push({ text: lines[i].replace(/^\s*([-*]|\d+\.) /, '') });
            }
          }
          blocks.push({ type: 'list', ordered, items });
        } else if (line.startsWith('>')) {
          const quote = [];
          for (; i < lines.length && lines[i].startsWith('>'); i += 1) quote.push(lines[i].replace(/^> ?/, ''));
          blocks.push({ type: 'quote', text: quote.join('\n') });
        } else {
          const paragraph = [];
          for (; i < lines.length && lines[i].trim() && !isFence(lines[i]) && !isItem(lines[i])
            && !isRow(lines[i]) && !/^(#{1,6} |>)/.test(lines[i]) && !/^\s*---+\s*$/.test(lines[i]); i += 1) {
            paragraph.push(lines[i]);
          }
          blocks.push({ type: 'paragraph', text: paragraph.join('\n') });
        }
      }
      return blocks;
    }

    /** 行内语法；链接只认 http(s)。 */
    function parseInline(text) {
      const pattern = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\[[^\]]+\]\(https?:\/\/[^\s)]+\))|(<https?:\/\/[^\s>]+>)|(https?:\/\/[^\s<>）」，。]+)/g;
      const parts = [];
      let last = 0;
      for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
        if (match.index > last) parts.push({ type: 'text', text: text.slice(last, match.index) });
        const token = match[0];
        if (match[1]) parts.push({ type: 'code', text: token.slice(1, -1) });
        else if (match[2]) parts.push({ type: 'strong', text: token.slice(2, -2) });
        else if (match[3]) {
          const [, label, href] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
          parts.push({ type: 'link', text: label, href });
        } else {
          const href = match[4] ? token.slice(1, -1) : token;
          parts.push({ type: 'link', text: href, href });
        }
        last = match.index + token.length;
      }
      if (last < text.length) parts.push({ type: 'text', text: text.slice(last) });
      return parts;
    }

    const inline = (text) => parseInline(text).map((part, key) => {
      if (part.type === 'code') return h('code', { key }, part.text);
      if (part.type === 'strong') return h('strong', { key }, part.text);
      if (part.type === 'link') return h('a', { key, href: part.href, target: '_blank', rel: 'noreferrer' }, part.text);
      return part.text;
    });

    // ---------------------------------------------------------------- 数据
    async function api(path, body) {
      let response;
      try {
        response = await fetch(new URL(`${API}${path}`, document.baseURI), body === undefined ? undefined : {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        });
      } catch (error) {
        throw Object.assign(new Error(error.message), { status: 0 });
      }
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(new Error(payload.error || `HTTP ${response.status}`), { status: response.status });
      return payload;
    }

    async function uploadFile(ref, file, name) {
      const response = await fetch(new URL(`${API}/asset?${new URLSearchParams({ projectId: ref.projectId, number: ref.number, name })}`, document.baseURI), {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Todo-Hub-Upload': '1' }, body: file,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
      return payload;
    }

    function createStore(t) {
      let state = {
        data: null, fetchedAt: null, stale: false, error: null, errorKind: null, loading: false,
        settings: null, settingsError: null, pending: {}, toast: null, onboarding: null,
        detailWidth: null, focus: null, daily: null, dailyError: null,
      };
      const listeners = new Set();
      let timer = null;
      let toastTimer = null;
      let pollers = [];
      let running = null;
      let sequence = 0;
      let layoutRead = null;
      let layoutChanged = false;
      let layoutWrite = Promise.resolve();
      const set = (patch) => {
        state = { ...state, ...patch };
        listeners.forEach((listener) => listener());
      };
      const setPending = (key, value) => {
        const { [key]: _, ...rest } = state.pending;
        set({ pending: value ? { ...rest, [key]: value } : rest });
      };

      function load(fresh) {
        if (running && !fresh) return running;
        set({ loading: true });
        // 只有最新一次读取能写状态，避免写操作之前发出的旧响应把页面弹回去。
        const id = ++sequence;
        const request = api(`/overview${fresh ? '?fresh=1' : ''}`)
          .then((result) => {
            if (id !== sequence) return;
            set({
              // 配置改过之后读不到数据时，不能继续显示旧的。
              data: result.data ?? (result.stale ? state.data : null), fetchedAt: result.fetchedAt,
              stale: result.stale, error: result.error, errorKind: result.errorKind ?? null, loading: false,
            });
          })
          .catch((error) => {
            if (id === sequence) set({ stale: true, error: error.message, errorKind: 'network', loading: false });
          })
          .finally(() => {
            if (running === request) running = null;
          });
        running = request;
        return request;
      }

      function schedule() {
        clearInterval(timer);
        timer = null;
        if (!pollers.length) return;
        timer = setInterval(() => {
          if (!document.hidden) void load(false);
        }, Math.min(...pollers));
      }

      /** toast: { message, tone, action, actionLabel }。错误要用户看到并关掉，其余几秒后消失。 */
      function toast(message, options = {}) {
        clearTimeout(toastTimer);
        set({ toast: { message, ...options } });
        if (options.tone !== 'error') toastTimer = setTimeout(() => set({ toast: null }), options.duration ?? 5000);
      }

      function patchTask(task) {
        if (!state.data) return;
        const tasks = state.data.tasks.some((x) => x.key === task.key)
          ? state.data.tasks.map((x) => (x.key === task.key ? { ...x, ...task } : x))
          : [...state.data.tasks, task];
        set({ data: { ...state.data, tasks } });
      }

      return {
        load,
        toast,
        drafts: new Map(),
        dismiss: () => set({ toast: null }),
        /** 详情宽度只读一次；读不到就用默认宽度。 */
        loadLayout() {
          layoutRead ??= api('/layout')
            .then(({ detailWidth }) => {
              // 读回来之前用户已经拖过，以用户的为准。
              if (!layoutChanged) set({ detailWidth: detailWidth ?? null });
            })
            .catch(() => { layoutRead = null; });
          return layoutRead;
        },
        /** null 恢复默认。保存失败不打扰，本次打开期间照样生效。 */
        setDetailWidth(width) {
          layoutChanged = true;
          set({ detailWidth: width });
          // 依次写，且总是写最新值，连续按键时旧值不会后到。
          layoutWrite = layoutWrite.then(() => api('/layout', { detailWidth: state.detailWidth })).catch(() => {});
        },
        set,
        getSnapshot: () => state,
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        /** 页面和角标各自订阅轮询间隔，取最短的。 */
        poll(interval) {
          pollers.push(interval);
          schedule();
          if (!state.fetchedAt || Date.now() - state.fetchedAt > 30_000) void load(false);
          return () => {
            pollers.splice(pollers.indexOf(interval), 1);
            schedule();
          };
        },
        async once(key, work) {
          if (state.pending[key]) return undefined;
          setPending(key, { action: 'busy' });
          try {
            return await work();
          } finally {
            setPending(key, null);
          }
        },
        /** 一次写操作。成功返回结果；失败说明原因并返回 { error, status }。 */
        async act(key, body, { quiet } = {}) {
          if (state.pending[key]) return { error: 'busy', status: 0 };
          setPending(key, body);
          try {
            const result = await api('/action', body);
            if (result.task) patchTask(result.task);
            void load(true);
            if (!quiet) toast(t('saved'));
            return result;
          } catch (error) {
            await load(true);
            if (error.status === 409) toast(t('conflict'), { tone: 'warn' });
            else toast(t('failed', { reason: error.message }), { tone: 'error' });
            return { error: error.message, status: error.status };
          } finally {
            setPending(key, null);
          }
        },
        async batch(items, op, titles) {
          if (state.pending.batch) return;
          setPending('batch', { action: 'batch' });
          try {
            const { ok, failed, rolled = [] } = await api('/batch', { items, op });
            await load(true);
            if (failed.length) {
              const names = failed.map((f) => `${titles.get(`${f.projectId}#${f.number}`) || `#${f.number}`}（${f.message}）`);
              toast(t('batchFail', { n: failed.length, titles: names.join('；') }), { tone: 'error' });
            } else if (rolled.length) {
              const undoable = rolled.filter((r) => r.undo);
              toast(t('batchRolled', { n: ok, r: rolled.length }), {
                duration: UNDO_TOAST,
                actionLabel: undoable.length ? t('undoRolled') : undefined,
                action: undoable.length ? async () => {
                  set({ toast: null });
                  try {
                    for (const r of undoable) await api('/action', { action: 'undoRoll', projectId: r.projectId, number: r.number, token: r.undo });
                    toast(t('undone'));
                  } catch (error) {
                    toast(t('failed', { reason: error.message }), { tone: 'error' });
                  }
                  await load(true);
                } : undefined,
              });
            } else toast(t('batchOk', { n: ok }));
          } catch (error) {
            toast(t('failed', { reason: error.message }), { tone: 'error' });
          } finally {
            setPending('batch', null);
          }
        },
        async loadSettings() {
          try {
            set({ settings: await api('/settings'), settingsError: null });
          } catch (error) {
            set({ settingsError: error.message });
          }
          return state.settings;
        },
        async loadDaily() {
          try {
            set({ daily: await api('/daily'), dailyError: null });
          } catch (error) {
            set({ dailyError: error.message });
          }
        },
        /** 开关和时间。出错抛给表单显示。 */
        async saveDaily(body) {
          set({ daily: await api('/daily', body), dailyError: null });
        },
        /** 马上做一次。 */
        async runDaily(name) {
          try {
            set({ daily: await api('/daily/run', { name }), dailyError: null });
          } catch (error) {
            toast(t('failed', { reason: error.message }), { tone: 'error' });
          }
        },
        /** 改设置：返回的新设置直接生效；出错抛给表单显示。 */
        async save(path, body) {
          try {
            const result = await api(path, { ...body, revision: state.settings.revision });
            if (result.revision !== undefined) set({ settings: result });
            void load(true);
            return result;
          } catch (error) {
            if (error.status === 409) await this.loadSettings();
            throw error;
          }
        },
        dispose() {
          clearInterval(timer);
          clearTimeout(toastTimer);
          pollers = [];
          listeners.clear();
        },
      };
    }

    // ---------------------------------------------------------------- 提醒
    /** 系统通知只在桌面应用里发。 */
    function createReminder(store, ctx, t) {
      const handled = new Set();
      const idOf = (notice) => `${notice.id}@${notice.at}`;
      let busy = false;
      const available = () => window.location?.protocol === 'dsh-app:'
        && typeof window.Notification === 'function' && window.Notification.permission !== 'denied';

      /** focus: { key } 打开那一条，{ view } 打开视图。 */
      function show(title, body, focus) {
        const notice = new window.Notification(title, { body });
        notice.onclick = () => {
          notice.close();
          window.focus();
          ctx.layout.selectPanel(PANEL);
          store.set({ focus });
        };
      }

      const waiting = () => {
        const { data } = store.getSnapshot();
        const brief = briefNotice(data?.brief, Date.now());
        return [...dueNotices(data?.tasks ?? [], Date.now()), ...brief ? [brief] : []].filter((notice) => !handled.has(idOf(notice)));
      };
      const reasonOf = ({ kind, task }) => (kind === 'remind' ? t('remindTitle') : t(`notice_${kind}`, { state: task.follow.state ?? '' }));

      async function check() {
        if (busy || !available()) return;
        busy = true;
        try {
          const { fetchedAt } = store.getSnapshot();
          // 窗口隐藏时页面不轮询，这里自己保持数据新鲜。
          if (!fetchedAt || Date.now() - fetchedAt > REMIND_REFRESH) await store.load(false);
          if (!waiting().length) return;
          // 弹之前按最新数据再看一遍，别处可能已经做完了。
          await store.load(true);
          const due = waiting();
          if (!due.length) return;
          const { claimed } = await api('/reminders/claim', { items: due.map(({ id, at }) => ({ key: id, at })) });
          due.forEach((notice) => handled.add(idOf(notice)));
          const fresh = due.filter((notice) => claimed.includes(notice.id));
          if (fresh.some((notice) => notice.kind === 'brief')) {
            const { data } = store.getSnapshot();
            const titles = data.brief.focus.map((item) => data.tasks.find((task) => task.key === item.key)?.title).filter(Boolean);
            show(t('briefNotice'), titles.join('\n'), { view: 'today' });
          }
          const mine = fresh.filter((notice) => notice.kind !== 'brief');
          if (!mine.length) return;
          const projects = store.getSnapshot().data.projects;
          if (mine.length === 1) {
            const [{ task }] = mine;
            show(task.title, `${reasonOf(mine[0])} · ${projects.find((p) => p.id === task.projectId)?.name ?? ''}`, { key: task.key });
          } else if (mine.every((notice) => notice.kind === 'remind')) {
            show(t('remindMany', { n: mine.length }), mine.map(({ task }) => task.title).join('\n'), { view: 'today' });
          } else {
            // 跟进的待办不一定在「今天」里，打开第一条有新情况的。
            const first = mine.find((notice) => notice.kind !== 'remind');
            show(t('noticeMany', { n: mine.length }), mine.map((notice) => `${notice.task.title}：${reasonOf(notice)}`).join('\n'), { key: first.task.key });
          }
        } catch {
          // 这次没成，下一轮再试。
        } finally {
          busy = false;
        }
      }

      return {
        start() {
          const timer = setInterval(check, REMIND_TICK);
          void check();
          return () => clearInterval(timer);
        },
        /** 返回说明结果的文案键。 */
        test() {
          if (window.Notification?.permission === 'denied') return 'remindDenied';
          if (!available()) return 'remindUnavailable';
          show(t('remindTitle'), t('remindTestBody'), { view: 'today' });
          return 'remindSent';
        },
      };
    }

    // ---------------------------------------------------------------- 图标
    const ICONS = {
      board: 'M4 5.5h16v13H4zM8 10l1.5 1.5L12.5 8.5M15 10h2M8 15h9', inbox: 'M4 13l2.5-8h11L20 13v6H4zM4 13h5l1 2h4l1-2h5',
      today: 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4M12 13v4', upcoming: 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4M9 15h6M13 13l2 2-2 2',
      all: 'M9 7h11M9 12h11M9 17h11M4 7h1M4 12h1M4 17h1', idea: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5.9 1.2.9 2.1h5.2c0-.9.3-1.6.9-2.1A6 6 0 0 0 12 3z',
      done: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.5l2.8 2.8L16 10', plans: 'M5 21V4h12l-2 4 2 4H5',
      gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1',
      plus: 'M12 5v14M5 12h14', search: 'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM16 16l4 4', filter: 'M4 6h16M7 12h10M10 18h4',
      sort: 'M8 5v14M5 16l3 3 3-3M16 19V5M13 8l3-3 3 3', multi: 'M4 6h7v7H4zM15 8h5M15 16h5M5.5 17.5l2 2 3.5-4',
      check: 'M5 12.5l4.5 4.5L19 7.5', close: 'M6 6l12 12M18 6L6 18', spark: 'M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z',
      cal: 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4', flag: 'M5 21V4h13l-3 4.5L18 13H5', ext: 'M14 5h5v5M19 5l-8 8M18 14v5H5V6h5',
      more: 'M5 12h.01M12 12h.01M19 12h.01', menu: 'M4 7h16M4 12h16M4 17h16', steps: 'M5 5h14v14H5zM8.5 12l2.5 2.5 4.5-5',
      copy: 'M9 9h11v11H9zM5 15H4V4h11v1', warn: 'M12 4l9 16H3zM12 10v4M12 17h.01', grip: 'M9 7h.01M15 7h.01M9 12h.01M15 12h.01M9 17h.01M15 17h.01',
      refresh: 'M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5', left: 'M15 6l-6 6 6 6',
      clip: 'M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4L14.5 7',
      bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0',
      follow: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
      repeat: 'M17 4l3 3-3 3M20 7H7a3 3 0 0 0-3 3v1M7 20l-3-3 3-3M4 17h13a3 3 0 0 0 3-3v-1',
    };
    const icon = (name, size = 16) => h('svg', {
      width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      strokeWidth: name === 'more' || name === 'grip' ? 2.6 : 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
    }, h('path', { d: ICONS[name] }));
    const dot = (color) => h('i', { className: 'th-dot', style: { background: color } });

    // ---------------------------------------------------------------- 样式
    const css = `
.th{--bg:var(--dsw-alias-bg-base);--card:var(--dsw-alias-bg-layer-1);--pop:var(--dsw-alias-bg-layer-2);--line:var(--dsw-alias-border-l1);--line2:var(--dsw-alias-border-l2);--fg:var(--dsw-alias-label-primary);--fg2:var(--dsw-alias-label-secondary);--brand:var(--dsw-alias-brand-primary);--on-brand:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-base));--error:var(--dsw-alias-state-error-primary);--warn:var(--dsw-alias-state-warn-primary);--success:var(--dsw-alias-state-success-primary);--dim:var(--fg2);--faint:color-mix(in srgb,var(--fg) 4%,transparent);--hover:color-mix(in srgb,var(--fg) 5%,transparent);--sel:color-mix(in srgb,var(--fg) 8%,transparent);--red-text:color-mix(in srgb,var(--error) 80%,var(--fg));--orange-text:color-mix(in srgb,var(--warn) 52%,var(--fg));--green-text:color-mix(in srgb,var(--success) 52%,var(--fg));--shadow:var(--dsw-elevation-panel,0 8px 28px color-mix(in srgb,#000 18%,transparent));position:relative;display:flex;height:100%;min-height:0;min-width:0;background:var(--bg);color:var(--fg);font-size:14px;line-height:1.5;overflow:hidden;container:th/inline-size;scrollbar-width:thin;scrollbar-color:var(--line2) transparent}
.th *{box-sizing:border-box}
.th button,.th input,.th select,.th textarea{font:inherit;color:inherit}
.th button{cursor:pointer;background:none;border:0;padding:0}
.th button:disabled,.th select:disabled,.th input:disabled,.th textarea:disabled{cursor:default;opacity:.45}
.th input,.th select,.th textarea{outline:none}
.th :focus-visible{outline:2px solid var(--brand);outline-offset:1px}
.th a{color:var(--fg);text-decoration:underline;text-underline-offset:2px}
.th h1,.th h2,.th h3,.th p,.th dl,.th dd,.th ul,.th ol{margin:0;padding:0}
.th svg{flex:none;display:block}
.th-dot{width:8px;height:8px;border-radius:50%;flex:none;display:inline-block}
.th-nav{width:216px;flex:none;display:flex;flex-direction:column;border-right:1px solid var(--line2);padding:16px 10px 10px;overflow:auto;background:var(--bg)}
.th-nav-title{padding:0 8px 12px;font-size:16px;font-weight:700}
.th .th-item{display:flex;flex:none;align-items:center;gap:10px;width:100%;padding:6px 8px;border-radius:8px;text-align:left;font-size:13.5px}
.th .th-item:hover{background:var(--hover)}
.th .th-item[aria-current=page]{background:var(--sel);font-weight:600}
.th-item .th-dot{margin:0 4px}
.th-item>span:not(.n){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.th-item .n{margin-left:auto;font-size:12px;color:var(--dim);font-weight:400}
.th-item .n.red{color:var(--red-text);font-weight:600}
.th-item .th-news{display:inline-block;width:6px;height:6px;margin-right:6px;border-radius:50%;background:var(--warn);vertical-align:middle}
.th-nav-head{display:flex;align-items:center;padding:18px 8px 4px;font-size:11px;font-weight:600;color:var(--dim)}
.th-nav-head button{margin-left:auto;color:var(--dim);border-radius:6px;padding:2px}
.th .th-nav-head button:hover{background:var(--hover);color:var(--fg)}
.th-nav-foot{margin-top:auto;padding-top:12px}
.th-main{flex:1;min-width:0;display:flex;flex-direction:column;position:relative}
.th-head{padding:20px 28px 0}
.th-col{max-width:760px;margin:0 auto;width:100%}
.th-main.wide .th-col{max-width:none}
.th-titlerow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.th-titles{flex:1 1 160px;min-width:0}
.th-titlerow h1{font-size:22px;line-height:1.3;font-weight:700}
.th-sub{font-size:12px;color:var(--dim);margin-top:2px}
.th-spacer{flex:1}
.th .th-ib{height:30px;min-width:30px;display:inline-flex;align-items:center;justify-content:center;gap:6px;border-radius:8px;padding:0 8px;color:var(--fg2);font-size:12.5px;white-space:nowrap}
.th .th-ib:hover:not(:disabled):not(.on){background:var(--hover);color:var(--fg)}
.th .th-ib.on{background:var(--sel);color:var(--fg)}
.th-seg{display:flex;border:1px solid var(--line2);border-radius:8px;padding:2px;gap:2px}
.th .th-seg button{padding:2px 10px;border-radius:6px;font-size:12.5px;color:var(--dim)}
.th .th-seg button:hover{background:var(--hover);color:var(--fg)}
.th .th-seg button[aria-pressed=true]{background:var(--sel);color:var(--fg);font-weight:600}
.th-search{display:flex;align-items:center;gap:6px;height:30px;border:1px solid var(--line2);border-radius:8px;padding:0 8px;color:var(--dim);width:170px}
.th .th-search input{border:0;background:none;width:100%;font-size:12.5px;padding:0;min-width:0}
.th .th-search input:focus-visible{outline:0}
.th-search:focus-within{border-color:var(--fg2)}
.th-kbd{font:11px var(--dsw-font-family-mono,monospace);border:1px solid var(--line2);border-radius:4px;padding:0 4px;color:var(--dim)}
.th-quick{margin-top:14px;border:1px solid var(--line2);border-radius:12px;background:var(--card);padding:8px 10px}
.th-quick:focus-within{border-color:var(--fg2);box-shadow:var(--shadow)}
.th-quick-line{display:flex;align-items:center;gap:8px;color:var(--dim)}
.th .th-quick input{flex:1;border:0;background:none;height:26px;min-width:0;color:var(--fg);padding:0}
.th .th-quick input:focus-visible{outline:0}
.th-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;align-items:center}
.th .th-chip{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--line2);border-radius:999px;padding:0 10px;font-size:12px;color:var(--fg2);height:24px;white-space:nowrap}
.th .th-chip:hover:not(:disabled){background:var(--hover)}
.th .th-chip.set{color:var(--fg);border-color:var(--fg2)}
.th-scroll{flex:1;min-height:0;overflow:auto;scrollbar-gutter:stable both-edges;padding:4px 20px 96px}
.th-sec{margin-top:18px}
.th-sec-head{display:flex;align-items:center;gap:8px;padding:0 4px 4px;font-size:12.5px;font-weight:700;border-bottom:1px solid var(--line2)}
.th-sec-head h2{font:inherit}
.th-sec-head.red{color:var(--red-text)}
.th-sec-head .n{font-weight:400;color:var(--dim)}
.th-row{display:flex;gap:10px;padding:9px 6px 9px 4px;border-radius:8px;cursor:pointer;position:relative;align-items:flex-start;transition:opacity .2s}
.th-row+.th-row::before{content:'';position:absolute;top:0;left:32px;right:6px;border-top:1px solid var(--line)}
.th-row:hover{background:var(--hover)}
.th-row.sel{background:var(--sel)}
.th-row.pending{opacity:.5}
.th .th-check{width:18px;height:18px;margin-top:1px;border-radius:50%;border:1.5px solid var(--dim);display:flex;align-items:center;justify-content:center;color:transparent;flex:none;position:relative;transition:background-color .15s}
.th .th-check::before{content:'';position:absolute;inset:-6px}
.th .th-check.high{border-color:var(--warn);background:color-mix(in srgb,var(--warn) 10%,transparent)}
.th .th-check:hover:not(:disabled):not(.done){color:var(--dim)}
.th .th-check.done{background:var(--success);border-color:var(--success);color:var(--bg)}
.th-box{width:16px;height:16px;margin-top:2px;border-radius:5px;border:1.5px solid var(--dim);display:flex;align-items:center;justify-content:center;flex:none;color:transparent}
.th-box.on{background:var(--brand);border-color:var(--brand);color:var(--on-brand)}
.th-body{flex:1;min-width:0}
.th-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.th-row.closed .th-name{text-decoration:line-through;color:var(--dim)}
.th-meta{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--dim);margin-top:1px}
.th-meta>span{display:inline-flex;align-items:center;gap:5px}
.th-tag{border-radius:5px;padding:0 6px;font-size:11.5px;background:var(--faint);white-space:nowrap}
.th-tag.orange{color:var(--orange-text);background:color-mix(in srgb,var(--warn) 14%,transparent)}
.th-tag.green{color:var(--green-text);background:color-mix(in srgb,var(--success) 12%,transparent)}
.th-tag.red{color:var(--red-text);background:color-mix(in srgb,var(--error) 10%,transparent)}
.th-date{font-size:12px;color:var(--dim);white-space:nowrap;margin-top:1px}
.th-date.red{color:var(--red-text);font-weight:600}
.th-date.today{color:var(--fg);font-weight:600}
.th-acts{display:flex;gap:2px;flex:none;align-self:center;visibility:hidden}
.th-row:hover .th-acts,.th-row:focus-within .th-acts{visibility:visible}
.th .th-acts .th-ib{height:26px;min-width:26px}
.th-hint{display:flex;align-items:center;gap:8px;margin-top:20px;padding:10px 12px;border-radius:10px;background:var(--faint);font-size:12.5px;color:var(--fg2)}
.th .th-link{font-weight:600;text-decoration:underline;text-underline-offset:2px}
.th-empty{margin-top:48px;text-align:center;color:var(--dim);display:flex;flex-direction:column;align-items:center;gap:6px}
.th-empty strong{color:var(--fg);font-size:15px}
.th-empty>svg{color:var(--success)}
.th-skel{height:40px;border-radius:9px;background:var(--faint);margin-top:10px;animation:th-pulse 1.2s ease-in-out infinite}
@keyframes th-pulse{50%{opacity:.35}}
.th-banner{display:flex;gap:10px;align-items:center;border-radius:10px;padding:8px 12px;margin-top:12px;font-size:12.5px;background:color-mix(in srgb,var(--warn) 12%,transparent);color:var(--orange-text)}
.th-banner.error{background:color-mix(in srgb,var(--error) 10%,transparent);color:var(--red-text)}
.th-banner>span{flex:1;min-width:0;overflow-wrap:anywhere}
.th-detail{position:relative;width:clamp(400px,var(--detail-w,clamp(400px,32cqi,680px)),max(400px,min(960px,100cqi - 696px)));flex:none;border-left:1px solid var(--line2);display:flex;flex-direction:column;background:var(--card);min-height:0}
.th-resize{position:absolute;top:0;bottom:0;left:-1px;width:7px;z-index:1;cursor:col-resize;touch-action:none}
.th-resize::after{content:'';position:absolute;top:0;bottom:0;left:0;width:2px;background:var(--brand);opacity:0;transition:opacity .15s}
.th-resize:hover::after{opacity:.5}
.th .th-resize:focus-visible{outline:0}
.th-resize:focus-visible::after,.th-resize.dragging::after{opacity:1}
.th-dhead{display:flex;align-items:center;gap:6px;padding:10px 12px 6px 20px;font-size:12px;color:var(--dim)}
.th-detail:focus{outline:none}
.th-dbody{flex:1;min-height:0;overflow:auto;padding:4px 20px 24px;overflow-wrap:anywhere}
.th-dtitle{display:flex;gap:10px;align-items:flex-start}
.th .th-dtitle .th-check{margin-top:4px}
.th .th-dtitle textarea{flex:1;min-width:0;border:1px solid transparent;border-radius:8px;background:none;resize:none;font-size:17px;font-weight:700;line-height:1.45;padding:0 6px;margin-left:-6px;field-sizing:content}
.th .th-dtitle textarea:hover{border-color:var(--line2)}
.th .th-dtitle textarea:focus{border-color:var(--fg2)}
.th-props{display:grid;grid-template-columns:64px 1fr;row-gap:2px;margin-top:14px;font-size:13px;align-items:center}
.th-props dt{color:var(--dim)}
.th .th-prop{display:inline-flex;align-items:center;gap:7px;padding:3px 8px;margin-left:-8px;border-radius:7px;max-width:100%;text-align:left}
.th .th-prop:hover:not(:disabled){background:var(--hover)}
.th .th-prop.red{color:var(--red-text)}
.th-props .th-help{margin:0 0 4px}
.th-h{font-size:12px;font-weight:700;color:var(--dim);margin:22px 0 6px;display:flex;align-items:center;gap:8px}
.th .th-h button{margin-left:auto;font-weight:400}
.th-md h3{font-size:13.5px;margin:14px 0 6px}
.th-md p{margin:6px 0;white-space:pre-line}
.th-md ul,.th-md ol{margin:6px 0;padding-left:20px}
.th-md ul.checks,.th-md ol.checks{list-style:none;padding-left:0}
.th-md li{margin:4px 0}
.th-md label{display:flex;gap:9px;align-items:flex-start;cursor:pointer}
.th .th-md input[type=checkbox]{margin:4px 0 0;accent-color:var(--success)}
.th-md label.on span{color:var(--dim);text-decoration:line-through}
.th-md code{font-family:var(--dsw-font-family-mono,monospace);font-size:12px;background:var(--hover);border-radius:4px;padding:1px 4px}
.th-md blockquote{margin:8px 0;padding-left:12px;border-left:2px solid var(--line2);color:var(--dim);white-space:pre-line}
.th-md hr{border:0;border-top:1px solid var(--line);margin:16px 0}
.th-md table{border-collapse:collapse;width:100%;margin:8px 0;font-size:12px}
.th-md td,.th-md th{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}
.th-code{position:relative;border:1px solid var(--line);border-radius:10px;background:var(--faint);margin:8px 0}
.th-code pre{margin:0;padding:10px 44px 10px 12px;white-space:pre-wrap;font:inherit;font-size:13px}
.th .th-code .th-ib{position:absolute;right:4px;top:4px}
.th-files{display:flex;flex-direction:column;gap:8px}
.th-file{border:1px solid var(--line2);border-radius:10px;overflow:hidden;background:var(--faint)}
.th .th-file .th-preview{display:block;width:100%;cursor:zoom-in}
.th-preview img{display:block;width:100%;max-height:260px;object-fit:contain}
.th-file-line{display:flex;align-items:center;gap:8px;padding:4px 6px 4px 10px;font-size:12.5px}
.th-file-line .name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.th-file-line small{color:var(--dim);white-space:nowrap}
.th-file-missing{padding:14px 10px;font-size:12px;color:var(--dim)}
.th-detail.dropping::after{content:attr(data-drop);position:absolute;inset:8px;z-index:30;display:flex;align-items:center;justify-content:center;border:2px dashed var(--brand);border-radius:12px;background:color-mix(in srgb,var(--card) 88%,transparent);font-weight:600;pointer-events:none}
.th .th-zoom{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;padding:24px;background:color-mix(in srgb,#000 82%,transparent);cursor:zoom-out}
.th-zoom img{max-width:100%;max-height:100%;object-fit:contain}
.th-note{display:flex;gap:10px;padding:7px 0;font-size:13px}
.th-note>div{min-width:0;white-space:pre-wrap}
.th-note small{color:var(--dim);display:block}
.th-avatar{width:22px;height:22px;border-radius:50%;background:var(--sel);display:flex;align-items:center;justify-content:center;font-size:10.5px;font-weight:700;flex:none}
.th .th-ta{width:100%;border:1px solid var(--line2);border-radius:10px;background:none;padding:8px 10px;resize:vertical;margin-top:6px}
.th .th-ta:focus{border-color:var(--fg2)}
.th-dfoot{display:flex;gap:8px;padding:10px 16px;border-top:1px solid var(--line2);align-items:center}
.th .th-btn{height:32px;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--line2);border-radius:9px;padding:0 14px;font-size:13px;background:var(--card);white-space:nowrap}
.th .th-btn:hover:not(:disabled){background:color-mix(in srgb,var(--fg) 5%,var(--card))}
.th .th-btn.primary{background:var(--dsw-alias-button-primary-fill,var(--brand));color:var(--on-brand);border-color:transparent;font-weight:600}
.th .th-btn.primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,color-mix(in srgb,var(--fg) 82%,var(--bg)))}
.th .th-btn.small{height:26px;font-size:12px;padding:0 9px}
.th .th-btn.danger{color:var(--red-text)}
.th-actions{display:flex;gap:8px;margin-top:14px;align-items:center;flex-wrap:wrap}
.th-board{display:grid;grid-template-columns:repeat(5,minmax(168px,1fr));gap:10px;margin-top:14px;align-items:start;min-width:880px}
.th-lane{background:var(--faint);border-radius:12px;padding:8px;min-height:120px}
.th-lane.over{outline:2px dashed var(--fg2);outline-offset:-2px}
.th-lane-head{display:flex;align-items:center;gap:7px;padding:2px 6px;font-size:12.5px;font-weight:700;min-height:26px}
.th-lane-head .n{font-weight:400;color:var(--dim)}
.th .th-lane-head .th-ib{margin-left:auto;height:22px;min-width:22px}
.th-card{position:relative;background:var(--pop);border:1px solid var(--line2);border-radius:10px;padding:10px;margin-top:8px;cursor:pointer}
.th-card:hover{border-color:var(--fg2)}
.th-card.sel{border-color:var(--brand);box-shadow:0 0 0 1px var(--brand)}
.th-card.pending{opacity:.5}
.th-card .th-meta{margin-top:6px;gap:8px}
.th .th-card .th-move{position:absolute;right:4px;bottom:4px;height:24px;min-width:24px;background:var(--pop);opacity:0}
.th .th-card .th-move:hover:not(:disabled){background:color-mix(in srgb,var(--fg) 5%,var(--pop))}
.th .th-card:hover .th-move,.th .th-card:focus-within .th-move{opacity:1}
.th-float{position:absolute;left:50%;bottom:20px;transform:translateX(-50%);z-index:40;background:var(--brand);color:var(--on-brand);border-radius:12px;box-shadow:var(--shadow);padding:6px 8px 6px 16px;display:flex;gap:4px;align-items:center;font-size:13px;width:max-content;max-width:calc(100% - 24px);flex-wrap:wrap}
.th-float>span{min-width:0;overflow-wrap:anywhere;margin-right:6px}
.th .th-float button{padding:4px 10px;border-radius:8px;font-weight:600;display:inline-flex;gap:6px;align-items:center}
.th .th-float button:hover:not(:disabled){background:color-mix(in srgb,var(--on-brand) 16%,transparent)}
.th .th-float :focus-visible{outline-color:var(--on-brand)}
.th-float.error{background:var(--pop);color:var(--red-text);border:1px solid var(--error)}
.th .th-float.error button:hover:not(:disabled){background:color-mix(in srgb,var(--error) 10%,transparent)}
.th .th-float.error :focus-visible{outline-color:var(--error)}
.th-menu{position:absolute;z-index:60;background:var(--pop);border:1px solid var(--line2);border-radius:10px;box-shadow:var(--shadow);padding:4px;min-width:176px;max-width:280px;max-height:320px;overflow:auto}
.th-menu{max-height:min(460px,calc(100% - 16px))}
.th .th-menu button{display:flex;width:100%;align-items:center;gap:8px;padding:5px 10px;border-radius:6px;font-size:13px;text-align:left}
.th .th-menu button:hover,.th .th-menu button:focus-visible{background:var(--hover)}
.th-menu button .hint{margin-left:auto;color:var(--dim);font-size:12px;padding-left:12px}
.th-menu button .tick{width:14px;flex:none}
.th-menu-title{font-size:11px;color:var(--dim);font-weight:600;padding:6px 10px 2px}
.th .th-menu input{width:calc(100% - 12px);margin:2px 6px 6px;height:30px;border:1px solid var(--line2);border-radius:7px;background:var(--card);padding:0 8px}
.th-datefield{display:flex;gap:4px;padding:2px 6px 4px}
.th-days{display:grid;grid-template-columns:repeat(7,30px);gap:2px;padding:2px 6px 6px}
.th .th-menu .th-days button{width:30px;height:28px;justify-content:center;padding:0;font-size:12px;border:1px solid var(--line2)}
.th .th-menu .th-days button[aria-pressed=true]{background:var(--brand);color:var(--on-brand);border-color:transparent}
.th .th-menu .th-days-ok{justify-content:center;font-weight:600}
.th .th-datefield input{flex:1;min-width:0;width:auto;margin:0}
.th .th-menu .th-datefield button{width:auto;flex:none;border:1px solid var(--line2);height:30px}
.th .th-plan{display:block;width:100%;text-align:left;border:1px solid var(--line2);border-radius:12px;padding:16px;margin-top:12px;background:var(--card)}
.th button.th-plan:hover{border-color:var(--fg2)}
.th-planhead{display:flex;gap:10px;align-items:center;font-size:15px;font-weight:600;flex-wrap:wrap}
.th-planhead small{font-weight:400;font-size:12px;color:var(--dim);margin-left:auto}
.th-bar{display:block;height:6px;border-radius:9px;background:var(--sel);margin:12px 0 8px;overflow:hidden}
.th-bar>i{display:block;height:100%;background:var(--success);border-radius:9px}
.th-sec-head .th-spacer+span{font-weight:400;font-size:12px;color:var(--dim)}
.th .th-sec-head .th-ib{height:24px;min-width:24px;padding:0 4px;color:var(--dim)}
.th .th-sec-head .th-btn{margin-bottom:2px;font-weight:400}
.th-fold svg{transform:rotate(-90deg);transition:transform .15s}
.th-fold[aria-expanded=true] svg{transform:rotate(90deg)}
.th-row.noted{flex-wrap:wrap;row-gap:4px}
.th-row.noted>.th-body{flex-basis:0}
.th-row.focus{row-gap:0}
.th-row.focus:not(.closed) .th-name{font-weight:600}
.th-under{flex:0 0 100%;min-width:0;padding-left:28px;font-size:13px;color:var(--fg2);overflow-wrap:anywhere}
.th-under b{font-weight:600;color:var(--fg);margin-right:8px}
.th-advice{display:flex;align-items:center;gap:12px}
.th-advice>span{flex:1;min-width:0;font-size:12.5px}
.th-advice>.th-btn{flex:none;color:var(--fg)}
.th-reason{font-size:12px;color:var(--dim);margin-bottom:2px}
.th-reason>span{margin-right:10px;white-space:nowrap}
.th-reason .th-dot{margin-right:5px}
.th-copy{display:flex;align-items:flex-start;gap:4px;margin-top:6px;border-radius:8px;background:var(--faint);cursor:default}
.th .th-copy-text{flex:1;min-width:0;padding:5px 0 5px 10px;text-align:left;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.th .th-copy-text[aria-expanded=true]{white-space:pre-wrap;padding:8px 0 8px 10px}
.th-info{display:flex;gap:10px;padding:9px 6px 9px 4px;position:relative;font-size:12.5px;color:var(--fg2);overflow-wrap:anywhere}
.th-info::before{content:'';position:absolute;top:0;left:32px;right:6px;border-top:1px solid var(--line)}
.th-sec-head+.th-info::before{display:none}
.th-info>svg{width:18px;margin-top:1px;color:var(--dim)}
.th-info b{font-weight:600;color:var(--fg);margin-right:8px}
.th .th-title-btn{text-align:left;font-weight:600;color:var(--fg);margin-right:8px}
.th .th-title-btn:hover{text-decoration:underline;text-underline-offset:2px}
.th-clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:12.5px;color:var(--fg2);margin-top:2px;overflow-wrap:anywhere}
.th-page{flex:1;min-width:0;overflow:auto;padding:36px 28px 60px}
.th-sheet{max-width:640px;margin:0 auto}
.th-sheet h1{font-size:22px}
.th-lead{color:var(--dim);margin-top:4px!important;font-size:13.5px}
.th-steps{display:flex;gap:8px;margin:24px 0 20px}
.th-steps>div{flex:1;border-top:3px solid var(--line2);padding-top:8px;font-size:12.5px;color:var(--dim)}
.th-steps>div[aria-current=step]{border-color:var(--brand);color:var(--fg);font-weight:700}
.th-steps>div.past{border-color:var(--success);color:var(--fg2)}
.th-panel{border:1px solid var(--line2);border-radius:14px;padding:20px;background:var(--card)}
.th-field{display:block;margin-bottom:14px}
.th-field>span{display:block;font-size:12.5px;font-weight:600;margin-bottom:4px}
.th-field small,.th-help{display:block;color:var(--dim);font-size:12px;margin-top:4px}
.th .th-input{width:100%;height:34px;border:1px solid var(--line2);border-radius:9px;background:var(--card);padding:0 10px;min-width:0}
.th .th-input:focus{border-color:var(--fg2)}
.th-ok{display:flex;gap:8px;align-items:center;color:var(--green-text);font-size:13px}
.th-error{color:var(--red-text);font-size:12.5px;margin-top:8px!important;overflow-wrap:anywhere}
.th-table{border:1px solid var(--line2);border-radius:12px;overflow:hidden;background:var(--card)}
.th-tr{display:flex;align-items:center;gap:10px;padding:10px 12px;border-top:1px solid var(--line);flex-wrap:wrap}
.th-tr:first-child{border-top:0}
.th-tr .th-body{min-width:140px;overflow-wrap:anywhere}
.th-tr small{display:block;color:var(--dim);font-size:12px}
.th .th-tr select.th-input{width:220px}
.th .th-input.th-time{width:110px}
.th-repos{max-height:280px;overflow:auto;margin-top:10px}
.th .th-pick{width:100%;text-align:left;padding:9px 12px}
.th .th-pick:hover{background:var(--hover)}
.th-radio{width:16px;height:16px;border-radius:50%;border:1.5px solid var(--dim);flex:none}
.th-radio.on{border:5px solid var(--brand)}
.th .th-switch{width:30px;height:18px;border-radius:9px;background:var(--sel);position:relative;flex:none}
.th-switch::after{content:'';position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--dim);transition:left .15s}
.th .th-switch[aria-checked=true]{background:var(--success)}
.th-switch[aria-checked=true]::after{left:14px;background:var(--bg)}
.th-set-h{display:flex;align-items:center;margin:28px 0 8px;font-size:15px;font-weight:700}
.th .th-set-h .th-btn{margin-left:auto}
.th-swatches{display:flex;gap:8px;flex-wrap:wrap}
.th .th-swatch{width:22px;height:22px;border-radius:50%}
.th .th-swatch[aria-pressed=true]{box-shadow:0 0 0 2px var(--card),0 0 0 4px var(--fg)}
.th .th-grip{color:var(--dim);cursor:grab}
.th-form{padding:14px 12px;border-top:1px solid var(--line);background:var(--faint)}
.th .only-narrow{display:none}
.th-scrim{display:none}
.th .th-scrim.detail{z-index:15}
.th.embedded{height:auto;overflow:visible;display:block}
.th.embedded .th-page{padding:0;overflow:visible}
@container th (max-width:1120px){
.th-detail{position:absolute;top:0;bottom:0;right:0;z-index:20;width:min(520px,100%);box-shadow:var(--shadow)}
.th-resize{display:none}
.th-scrim.detail{display:block;position:absolute;inset:0;z-index:15;background:color-mix(in srgb,var(--fg) 14%,transparent)}
}
@container th (max-width:860px){
.th-nav{position:absolute;top:0;bottom:0;left:0;z-index:25;display:none}
.th-nav.open{display:flex;box-shadow:var(--shadow)}
.th .only-narrow{display:inline-flex}
.th-scrim{display:block;position:absolute;inset:0;z-index:15;background:color-mix(in srgb,var(--fg) 14%,transparent)}
.th-head{padding:16px 16px 0}.th-scroll{padding:4px 8px 96px}
.th-search{width:120px}.th-search .th-kbd{display:none}
.th-page{padding:24px 16px 40px}
}
@media (hover:none){.th-acts{visibility:visible}.th .th-card .th-move{opacity:1}}
@media (prefers-reduced-motion:reduce){.th *{animation:none!important;transition:none!important}}
`;

    // ---------------------------------------------------------------- 组件
    function makeViews(store, ctx, t, reminder) {
      const useStore = () => useSyncExternalStore(store.subscribe, store.getSnapshot);
      const MenuContext = createContext(() => {});

      const weekdayName = (iso) => t('weekdays').split(',')[weekdayOf(iso)];
      const longDate = (iso) => t('dateLong', { m: Number(iso.slice(5, 7)), d: Number(iso.slice(8, 10)), w: weekdayName(iso) });

      function dueText(due, today) {
        if (!due) return { text: '', tone: '' };
        const diff = daysBetween(today, due);
        const text = diff === 0 ? t('today') : diff === 1 ? t('tomorrow') : diff === -1 ? t('yesterday')
          : diff > 1 && diff < 7 ? t('weekday', { w: weekdayName(due) })
            : yearDate(due, today);
        return { text, tone: diff < 0 ? 'red' : diff === 0 ? 'today' : '' };
      }

      const sectionTitle = (title, today) => {
        if (!Array.isArray(title)) return title;
        if (title[0] !== 'day') return t(title[0]);
        const date = title[1];
        const full = date.slice(0, 4) === today.slice(0, 4) ? longDate(date) : `${date.slice(0, 4)} · ${longDate(date)}`;
        return daysBetween(today, date) === 1 ? `${t('tomorrow')} · ${full}` : full;
      };

      // ------------------------------------------------------------ 弹出菜单
      /** 在日历里点选直接生效；手动输入的要按回车或点确定，避免输到一半就提交。 */
      function DateField({ value, onSubmit }) {
        const [draft, setDraft] = useState(value || '');
        const typed = useRef(false);
        const complete = (v) => /^(19|2\d)\d\d-\d\d-\d\d$/.test(v);
        return h('div', { className: 'th-datefield' },
          h('input', {
            type: 'date', 'aria-label': t('pickDate'), value: draft,
            onKeyDown: (e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (complete(e.target.value)) onSubmit(e.target.value);
              } else if (e.key.length === 1 || e.key.startsWith('Arrow')) {
                typed.current = true;
                e.stopPropagation();
              }
            },
            onChange: (e) => {
              setDraft(e.target.value);
              if (!typed.current && complete(e.target.value)) onSubmit(e.target.value);
            },
          }),
          h('button', { type: 'button', disabled: !complete(draft) || draft === value, onClick: () => onSubmit(draft) }, t('confirm')));
      }

      function TimeField({ value, onSubmit }) {
        const [draft, setDraft] = useState(value || '');
        const ready = /^\d\d:\d\d$/.test(draft);
        return h('div', { className: 'th-datefield' },
          h('input', {
            type: 'time', 'aria-label': t('remindTime'), value: draft, onChange: (e) => setDraft(e.target.value),
            onKeyDown: (e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (ready) onSubmit(draft);
              } else if (e.key.startsWith('Arrow')) e.stopPropagation();
            },
          }),
          h('button', { type: 'button', disabled: !ready || draft === value, onClick: () => onSubmit(draft) }, t('confirm')));
      }

      /** 星期或日期多选，点确定才提交。 */
      function DaysField({ options, value, submitLabel, onSubmit }) {
        const [picked, setPicked] = useState(value);
        const flip = (day) => setPicked((list) => (list.includes(day) ? list.filter((d) => d !== day) : [...list, day].sort((a, b) => a - b)));
        return h(Fragment, null,
          h('div', { className: 'th-days' }, options.map(([day, label]) => h('button', {
            key: day, type: 'button', 'aria-pressed': picked.includes(day), onClick: () => flip(day),
          }, label))),
          h('button', { type: 'button', className: 'th-days-ok', disabled: !picked.length, onClick: () => onSubmit(picked) }, submitLabel));
      }

      /** 整个面板同时只开一个菜单，按触发元素定位在面板内。 */
      function useMenu(root) {
        const [menu, setMenu] = useState(null);
        const ref = useRef(null);
        const open = (anchor, spec) => {
          if (!anchor || !root.current) return;
          const box = root.current.getBoundingClientRect();
          const at = anchor.getBoundingClientRect();
          setMenu({ ...spec, anchor, left: at.left - box.left, top: at.bottom - box.top + 4, above: at.top - box.top - 4 });
        };
        const close = (refocus) => {
          if (refocus) menu?.anchor?.focus?.();
          setMenu(null);
        };
        useEffect(() => {
          const node = ref.current;
          if (!menu || !node || !root.current) return undefined;
          const box = root.current.getBoundingClientRect();
          // 超出面板时往回收或翻到上面。
          node.style.left = `${Math.max(8, Math.min(menu.left, box.width - node.offsetWidth - 8))}px`;
          if (menu.top + node.offsetHeight > box.height - 8) {
            node.style.top = `${Math.max(8, menu.above - node.offsetHeight)}px`;
          }
          node.querySelector('button,input')?.focus();
          const outside = (e) => {
            if (!node.contains(e.target) && !menu.anchor.contains(e.target)) setMenu(null);
          };
          document.addEventListener('pointerdown', outside, true);
          return () => document.removeEventListener('pointerdown', outside, true);
        }, [menu]);
        const element = menu ? h('div', {
          ref, className: 'th-menu', role: 'menu', 'aria-label': menu.title, style: { left: menu.left, top: menu.top },
          onKeyDown: (e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              close(true);
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const items = [...ref.current.querySelectorAll('button,input')];
              const index = items.indexOf(document.activeElement);
              items[(index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
            }
          },
        }, menu.groups.map((group, g) => h(Fragment, { key: g },
          group.title ? h('div', { className: 'th-menu-title' }, group.title) : null,
          group.items.map((item, i) => h('button', {
            key: i, type: 'button', role: item.checked === undefined ? 'menuitem' : 'menuitemradio',
            'aria-checked': item.checked === undefined ? undefined : !!item.checked,
            onClick: () => { close(true); item.onSelect(); },
          }, h('span', { className: 'tick' }, item.checked ? icon('check', 13) : null), item.label,
          item.hint ? h('span', { className: 'hint' }, item.hint) : null)),
          group.date ? h(DateField, {
            value: group.date.value,
            onSubmit: (date) => { close(true); group.date.onSelect(date); },
          }) : null,
          group.time ? h(TimeField, {
            value: group.time.value,
            onSubmit: (time) => { close(true); group.time.onSelect(time); },
          }) : null,
          group.days ? h(DaysField, {
            ...group.days,
            onSubmit: (days) => { close(true); group.days.onSelect(days); },
          }) : null))) : null;
        return { open, close, element, isOpen: !!menu };
      }

      const dateMenu = (value, today, onSelect, hasRules) => {
        const monday = addDays(mondayOf(today), 7);
        const option = (label, date) => ({ label, hint: longDate(date), checked: value === date, onSelect: () => onSelect(date) });
        const items = [option(t('today'), today), option(t('tomorrow'), addDays(today, 1)), option(t('nextMonday'), monday)];
        if (value) items.push({ label: t(hasRules ? 'clearDateAll' : 'clearDate'), onSelect: () => onSelect(null) });
        return { title: t('date'), groups: [{ items, date: { value, onSelect } }] };
      };
      const weekdayNames = () => t('weekdays').split(',');
      const repeatLabel = (repeat) => repeatText(repeat, t, weekdayNames());
      /** 页面只设间隔 1；「每 3 个月」这类由 AI 工具设置。 */
      const repeatMenu = (task, onSelect, onSkip) => {
        const current = task.repeat;
        const picked = (unit) => current?.every === 1 && current.unit === unit;
        // 已经是这个单位时再点一次什么都不改，避免把多选的日子丢掉。
        const option = (unit) => ({ label: t(`every_${unit}`), checked: picked(unit), onSelect: () => { if (!picked(unit)) onSelect({ unit }); } });
        const weekdays = weekdayNames();
        // 只带出已经设好的日子；预先勾上当天，容易在不知情时多出一天。
        const days = (unit, title, submitLabel, options) => ({
          title,
          items: [],
          days: { options, submitLabel, value: current?.unit === unit && current.days ? current.days : [], onSelect: (value) => onSelect({ unit, every: current?.unit === unit ? current.every : 1, days: value }) },
        });
        return {
          title: t('repeat'),
          groups: [
            { items: [
              ...current ? [{ label: t('skipOnce'), onSelect: onSkip }] : [],
              { label: t('repeatNone'), checked: !current, onSelect: () => onSelect(null) },
              ...['day', 'week', 'month', 'year'].map(option),
            ] },
            days('week', t('pickWeekdays'), t('repeatByWeek'), [1, 2, 3, 4, 5, 6, 7].map((d) => [d, weekdays[d % 7]])),
            days('month', t('pickMonthDays'), t('repeatByMonth'), Array.from({ length: 31 }, (_, i) => [i + 1, i + 1])),
          ],
        };
      };
      const remindMenu = (value, onSelect) => ({
        title: t('remind'),
        groups: [{
          items: [[null, t('remindNone')], ['09:00', '09:00'], ['12:00', '12:00'], ['18:00', '18:00'], ['21:00', '21:00']]
            .map(([id, label]) => ({ label, checked: id === (value ?? null), onSelect: () => onSelect(id) })),
          time: { value, onSelect },
        }],
      });
      const everyLabel = (every) => repeatText({ every, unit: 'day' }, t, weekdayNames());
      /** 页面给常用频率；其他间隔和到期日由 AI 工具设置。 */
      const followMenu = (follow, onSelect) => ({
        title: t('follow'),
        groups: [{
          items: [{ label: t('followNone'), checked: !follow, onSelect: () => { if (follow) onSelect(null); } },
            ...[...new Set([1, 3, 7, ...(follow ? [follow.every] : [])])].sort((a, b) => a - b).map((every) => ({
              label: follow?.ended ? t('followResume', { every: everyLabel(every) }) : everyLabel(every),
              checked: !follow?.ended && follow?.every === every,
              onSelect: () => { if (follow?.ended || follow?.every !== every) onSelect({ every }); },
            }))],
        }],
      });
      const followSummary = (follow, today) => [
        follow.state || t('followNoState'),
        follow.last ? `${t('followLast', { date: yearDate(follow.last.at, today), result: t(`follow_${follow.last.result}`) })}${follow.last.reason ? `（${follow.last.reason}）` : ''}` : t('followNever'),
        follow.ended ? t(`followEnd_${follow.ended}`) : t('followNext', { date: yearDate(follow.next, today) }),
        follow.until && !follow.ended ? t('followUntil', { date: yearDate(follow.until, today) }) : '',
      ].filter(Boolean).join(' · ');
      const choiceMenu = (title, options, value, onSelect) => ({
        title,
        groups: [{ items: options.map(([id, label]) => ({ label, checked: id === value, onSelect: () => onSelect(id) })) }],
      });
      const PRIORITY_OPTIONS = () => [['', t('none')], ['P0', 'P0'], ['P1', 'P1'], ['P2', 'P2'], ['P3', 'P3']];
      const STATUS_OPTIONS = () => ['ready', 'doing', 'review', 'blocked', 'idea'].map((s) => [s, t(`st_${s}`)]);

      // ------------------------------------------------------------ 操作
      const projectOf = (data, id) => data.projects.find((p) => p.id === id);
      const sourceName = (data, project) => data.servers.find((s) => s.id === project?.serverId)?.source ?? 'Gitea';
      const writable = (state, task) => {
        const project = projectOf(state.data, task.projectId);
        return !state.stale && !!project?.ready && !project.error;
      };
      const ref = (task) => ({ projectId: task.projectId, number: task.number });

      async function reopen(task, status) {
        return store.act(task.key, { ...ref(task), action: 'reopen', status: status || 'ready' }, { quiet: true });
      }

      /** 完成或不做；成功后给撤销入口。 */
      async function closeTask(task, action = 'done') {
        const previous = task.status;
        const result = await store.act(task.key, { ...ref(task), action, ifUpdated: task.updated }, { quiet: true });
        if (result.error) return;
        if (result.roll) return rolled(task, result.roll);
        store.toast(t(action === 'done' ? 'completed' : 'markedWontdo', { title: task.title }), {
          actionLabel: t('undo'), action: () => { store.dismiss(); void reopen(result.task, previous); },
        });
      }

      /** 重复待办滚到下一次后的提示。 */
      function rolled(task, roll) {
        const date = shortDate(roll.to);
        const key = roll.skipped ? 'skipped' : task.checklist.total ? 'rolledSteps' : 'rolled';
        const message = t(key, { title: task.title, date });
        store.toast(roll.warning ? `${message}（${roll.warning}）` : message, {
          tone: roll.warning ? 'warn' : undefined,
          duration: UNDO_TOAST,
          actionLabel: roll.undo ? t('undo') : undefined,
          action: roll.undo ? async () => {
            store.dismiss();
            const result = await store.act(task.key, { ...ref(task), action: 'undoRoll', token: roll.undo }, { quiet: true });
            if (!result.error) store.toast(t('undone'));
          } : undefined,
        });
      }

      async function skipOnce(task) {
        const result = await store.act(task.key, { ...ref(task), action: 'skip', ifUpdated: task.updated }, { quiet: true });
        if (!result.error && result.roll) rolled(task, result.roll);
      }

      async function reopenWithUndo(task, status) {
        const result = await reopen(task, status);
        if (result.error) return;
        store.toast(t('reopened', { title: task.title }), {
          actionLabel: t('undo'), action: () => {
            store.dismiss();
            void store.act(task.key, { ...ref(task), action: task.status === 'wontdo' ? 'wontdo' : 'done' }, { quiet: true });
          },
        });
      }

      const toggleDone = (task) => (isOpen(task) ? closeTask(task) : reopenWithUndo(task, 'ready'));
      const change = (task, changes) => store.act(task.key, { ...ref(task), action: 'update', changes, ifUpdated: task.updated });

      /** 看板拖动或菜单只改状态，不会让 AI 开工。 */
      function moveTo(task, lane) {
        if (lane === 'done') return closeTask(task);
        if (!isOpen(task)) return reopenWithUndo(task, lane);
        return change(task, { status: lane });
      }

      /** 刚建的工作区要等前端收到后才能开会话。 */
      async function waitForWorkspace(id) {
        const list = ctx.get('workspaces')?.list;
        for (let i = 0; list && i < 30; i += 1) {
          if (list.getSnapshot().items.some((item) => item.workspaceId === id)) return;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }

      /** startSession 自己会切到会话页。之后不能再切面板，否则会取消这次导航。 */
      function handToAi(task, project) {
        return store.once(`ai:${task.key}`, async () => {
          try {
            const { workspaceId } = await api('/workspace', { projectId: task.projectId });
            await waitForWorkspace(workspaceId);
            ctx.uiWorkspace.startSession(workspaceId, {
              prompt: t('aiPrompt', { project: project.name, repo: project.repo, number: task.number, title: task.title }),
              whenDraftExists: 'append',
            });
          } catch (error) {
            store.toast(t('aiFailed', { reason: error.message }), { tone: 'error' });
          }
        });
      }

      // ------------------------------------------------------------ 清单
      function CheckButton({ task, state }) {
        const pending = state.pending[task.key];
        const closing = pending?.action === 'done' || pending?.action === 'wontdo';
        const on = closing || (!isOpen(task) && pending?.action !== 'reopen');
        const label = t(isOpen(task) ? 'markDone' : 'reopen');
        return h('button', {
          type: 'button', className: `th-check${on ? ' done' : ''}${task.priority === 'P0' || task.priority === 'P1' ? ' high' : ''}`,
          disabled: !!pending || !writable(state, task), 'aria-label': `${label}：${task.title}`, title: label,
          onClick: (e) => { e.stopPropagation(); void toggleDone(task); },
        }, icon('check', 11));
      }

      function Meta({ task, state, showProject, showPlan, showDone }) {
        const project = projectOf(state.data, task.projectId);
        const { done, total } = task.checklist;
        const tone = { doing: ' green', blocked: ' orange' }[task.status] || '';
        return h('div', { className: 'th-meta' },
          showProject && project ? h('span', null, dot(project.color), project.name) : null,
          ['doing', 'review', 'blocked', 'idea', 'wontdo', ...(showDone ? ['done'] : [])].includes(task.status)
            ? h('span', { className: `th-tag${tone}` }, t(`st_${task.status}`)) : null,
          showPlan && task.plan ? h('span', null, icon('plans', 12), task.plan.title) : null,
          task.priority === 'P0' || task.priority === 'P1' ? h('span', { className: 'th-tag orange' }, task.priority) : null,
          total ? h('span', null, icon('steps', 12), `${done}/${total}`) : null,
          task.repeat && isOpen(task) ? h('span', { title: repeatLabel(task.repeat) }, icon('repeat', 12), repeatLabel(task.repeat)) : null,
          task.remind && isOpen(task) ? h('span', { title: t('remind') }, icon('bell', 12), task.remind) : null,
          hasNews(task, Date.now()) ? h('span', { className: 'th-tag green' }, t('followChanged')) : null,
          task.follow && isOpen(task) ? h('span', { title: `${t('follow')}：${followSummary(task.follow, state.data.today)}` }, icon('follow', 12), task.follow.state || everyLabel(task.follow.every)) : null,
          task.by ? h('span', null, t(`by_${task.by}`)) : null);
      }

      /** 可复制的文案：平时一行，点开看全文。 */
      function CopyLine({ value }) {
        const [open, setOpen] = useState(false);
        return h('div', { className: 'th-copy', onClick: (e) => e.stopPropagation() },
          h('button', { type: 'button', className: 'th-copy-text', 'aria-expanded': open, title: t(open ? 'fold' : 'unfold'), onClick: () => setOpen(!open) }, value),
          h(CopyButton, { value }));
      }

      /** focus、advice 是简报对这条待办的说明和建议。 */
      function Row({ task, state, ui, focus, advice }) {
        const menu = useContext(MenuContext);
        const { picking, picked } = ui;
        const chosen = picked.has(task.key);
        const due = isOpen(task) ? dueText(task.due, state.data.today) : { text: task.closed ? shortDate(task.closed) : '', tone: '' };
        const activate = () => (picking ? ui.toggle(task.key) : ui.open(task.key));
        const canWrite = writable(state, task) && !state.pending[task.key];
        const project = focus ? projectOf(state.data, task.projectId) : null;
        const steps = focus && isOpen(task) && !picking;
        const advised = advice && isOpen(task) && !picking;
        return h('div', {
          className: `th-row${focus ? ' focus' : ''}${focus || advised ? ' noted' : ''}${state.pending[task.key] ? ' pending' : ''}${isOpen(task) ? '' : ' closed'}${ui.sel === task.key || chosen ? ' sel' : ''}`,
          tabIndex: 0, 'data-key': task.key, onClick: activate,
          onKeyDown: (e) => {
            if (e.target !== e.currentTarget) return;
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              activate();
            }
          },
        },
        picking
          ? h('span', { className: `th-box${chosen ? ' on' : ''}`, role: 'checkbox', 'aria-checked': chosen, 'aria-label': t('selectItem', { title: task.title }) }, icon('check', 11))
          : h(CheckButton, { task, state }),
        h('div', { className: 'th-body' },
          h('div', { className: 'th-name' }, task.title),
          focus ? null : h(Meta, { task, state, showProject: ui.showProject, showPlan: ui.showPlan, showDone: ui.searching })),
        picking || !isOpen(task) ? null : h('div', { className: 'th-acts', onClick: (e) => e.stopPropagation() },
          h('button', {
            type: 'button', className: 'th-ib', disabled: !canWrite, title: t('changeDate'), 'aria-label': `${t('changeDate')}：${task.title}`,
            onClick: (e) => menu(e.currentTarget, dateMenu(task.due, state.data.today, (due_) => change(task, { due: due_ }), !!(task.repeat || task.remind))),
          }, icon('cal', 14)),
          h('button', {
            type: 'button', className: 'th-ib', title: t('askAi'), 'aria-label': `${t('askAi')}：${task.title}`,
            disabled: !!state.pending[`ai:${task.key}`], onClick: () => handToAi(task, projectOf(state.data, task.projectId)),
          }, icon('spark', 14))),
        due.text ? h('span', { className: `th-date ${due.tone}` }, due.text) : null,
        focus ? h('div', { className: 'th-under' },
          h('div', { className: 'th-reason' }, project ? h('span', null, dot(project.color), project.name) : null, focus.reason),
          steps && focus.step ? h('div', null, h('b', null, t('briefStep')), focus.step) : null,
          steps && focus.copy ? h(CopyLine, { value: focus.copy }) : null) : null,
        advised ? h('div', { className: 'th-under th-advice' }, h('span', null, h('b', null, t('briefAdvice')), advice.reason),
          h('button', {
            type: 'button', className: 'th-btn small', disabled: !canWrite,
            onClick: (e) => { e.stopPropagation(); void (advice.wontdo ? closeTask(task, 'wontdo') : moveDue(task, advice.to)); },
          }, advice.wontdo ? t('wontdo') : t('moveTo', { date: shortDate(advice.to) }))) : null);
      }

      const Empty = ({ title, hint, mark }) => h('div', { className: 'th-empty' }, mark ? icon(mark, 34) : null, h('strong', null, title), hint);

      function Sections({ sections, state, ui, limit, advice }) {
        const [all, setAll] = useState(false);
        let budget = all || !limit ? Infinity : limit;
        const total = sections.reduce((n, s) => n + s.tasks.length, 0);
        const shown = sections.map((s) => {
          const tasks = s.tasks.slice(0, Math.max(0, budget));
          budget -= tasks.length;
          return { ...s, shownTasks: tasks };
        }).filter((s) => s.shownTasks.length);
        return h(Fragment, null,
          shown.map((s) => h('section', { key: s.id, className: 'th-sec' },
            h('div', { className: `th-sec-head${s.tone ? ` ${s.tone}` : ''}` },
              h('h2', null, sectionTitle(s.title, state.data.today)), h('span', { className: 'n' }, s.tasks.length)),
            s.shownTasks.map((task) => h(Row, { key: task.key, task, state, ui, advice: advice?.get(task.key) })))),
          !all && limit && total > limit
            ? h('div', { className: 'th-actions' }, h('button', { type: 'button', className: 'th-btn small', onClick: () => setAll(true) }, t('showMore', { n: total - limit })))
            : null);
      }

      // ------------------------------------------------------------ 看板
      function Card({ task, state, ui }) {
        const menu = useContext(MenuContext);
        const project = projectOf(state.data, task.projectId);
        const due = isOpen(task) ? dueText(task.due, state.data.today) : { text: task.closed ? shortDate(task.closed) : '', tone: '' };
        const locked = !writable(state, task) || !!state.pending[task.key];
        return h('article', {
          className: `th-card${state.pending[task.key] ? ' pending' : ''}${ui.sel === task.key ? ' sel' : ''}`,
          draggable: !locked, tabIndex: 0, 'data-key': task.key,
          onDragStart: (e) => e.dataTransfer.setData('text/plain', task.key),
          onClick: () => ui.open(task.key),
          onKeyDown: (e) => { if (e.target === e.currentTarget && e.key === 'Enter') ui.open(task.key); },
        },
        h('div', null, task.title),
        h('div', { className: 'th-meta' },
          ui.showProject && project ? h('span', null, dot(project.color), project.name) : null,
          due.text ? h('span', { className: `th-date ${due.tone}` }, due.text) : null,
          task.checklist.total ? h('span', null, icon('steps', 12), `${task.checklist.done}/${task.checklist.total}`) : null,
          task.repeat && isOpen(task) ? h('span', { title: repeatLabel(task.repeat) }, icon('repeat', 12)) : null,
          hasNews(task, Date.now()) ? h('span', { className: 'th-tag green' }, t('followChanged')) : null,
          task.follow && isOpen(task) ? h('span', { title: `${t('follow')}：${followSummary(task.follow, state.data.today)}` }, icon('follow', 12)) : null,
          task.priority === 'P0' || task.priority === 'P1' ? h('span', { className: 'th-tag orange' }, task.priority) : null),
        h('button', {
          type: 'button', className: 'th-ib th-move', disabled: locked, title: t('move'), 'aria-label': `${t('move')}：${task.title}`,
          onClick: (e) => {
            e.stopPropagation();
            menu(e.currentTarget, choiceMenu(t('move'), LANES.map((l) => [l, t(`st_${l}`)]), laneOf(task), (lane) => lane !== laneOf(task) && moveTo(task, lane)));
          },
        }, icon('more', 14)));
      }

      function Lane({ lane, tasks, state, ui }) {
        const [over, setOver] = useState(false);
        const [all, setAll] = useState(false);
        const limit = lane === 'done' ? 6 : 30;
        const shown = all ? tasks : tasks.slice(0, limit);
        const name = t(`st_${lane}`);
        return h('section', {
          className: `th-lane${over ? ' over' : ''}`, 'aria-label': name,
          onDragOver: (e) => { e.preventDefault(); setOver(true); },
          onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); },
          onDrop: (e) => {
            e.preventDefault();
            setOver(false);
            const task = state.data.tasks.find((x) => x.key === e.dataTransfer.getData('text/plain'));
            if (task && writable(state, task) && laneOf(task) !== lane) void moveTo(task, lane);
          },
        },
        h('div', { className: 'th-lane-head' }, h('span', null, name), h('span', { className: 'n' }, tasks.length),
          lane === 'done' ? null : h('button', {
            type: 'button', className: 'th-ib', 'aria-label': t('laneAdd', { name }), title: t('laneAdd', { name }), onClick: () => ui.quickInto(lane),
          }, icon('plus', 14))),
        shown.map((task) => h(Card, { key: task.key, task, state, ui })),
        tasks.length ? null : h('div', { className: 'th-meta' }, t('laneEmpty')),
        shown.length < tasks.length
          ? h('div', { className: 'th-actions' }, h('button', { type: 'button', className: 'th-btn small', onClick: () => setAll(true) }, t('laneMore', { n: tasks.length - shown.length })))
          : null);
      }

      function Board({ tasks, state, ui }) {
        return h('div', { className: 'th-board' }, LANES.map((lane) => {
          const list = tasks.filter((task) => laneOf(task) === lane)
            .sort(lane === 'done' ? (a, b) => (b.closedAt || '').localeCompare(a.closedAt || '') : COMPARE.due);
          return h(Lane, { key: lane, lane, tasks: list, state, ui });
        }));
      }

      // ------------------------------------------------------------ 方案
      const planKey = (plan) => `${plan.projectId}/${plan.id}`;

      function planTime(plan) {
        if (!plan.due) return '';
        const date = t('planDue', { date: t('monthDay', { m: Number(plan.due.slice(5, 7)), d: Number(plan.due.slice(8, 10)) }) });
        const rest = plan.daysLeft > 0 ? t('daysLeft', { n: plan.daysLeft }) : plan.daysLeft === 0 ? t('lastDay') : t('expired', { n: -plan.daysLeft });
        return `${date} · ${rest}`;
      }

      function PlanSummary({ plan, state }) {
        const project = projectOf(state.data, plan.projectId);
        return h(Fragment, null,
          h('span', { className: 'th-planhead' }, dot(project?.color), plan.title,
            h('small', null, [project?.name, planTime(plan)].filter(Boolean).join(' · '))),
          h('span', {
            className: 'th-bar', role: 'progressbar', 'aria-label': plan.title,
            'aria-valuemin': 0, 'aria-valuemax': plan.total, 'aria-valuenow': plan.done,
          }, h('i', { style: { width: `${plan.total ? (plan.done / plan.total) * 100 : 0}%` } })),
          h('span', { className: 'th-meta' },
            h('span', null, `${plan.done} / ${plan.total}`),
            plan.next ? h('span', null, t('next', { title: plan.next.title })) : null,
            plan.overdue ? h('span', { className: 'th-tag red' }, t('overdueCount', { n: plan.overdue })) : null,
            plan.blocked ? h('span', { className: 'th-tag orange' }, t('blockedCount', { n: plan.blocked })) : null));
      }

      function PlanDetail({ plan, state, ui, mode, filters }) {
        const [showDone, setShowDone] = useState(false);
        const [showGoal, setShowGoal] = useState(false);
        const tasks = state.data.tasks.filter((x) => x.projectId === plan.projectId && x.plan?.id === plan.id
          && x.status !== 'wontdo' && matches(x, filters));
        const listed = tasks.filter((x) => showDone || isOpen(x));
        const weeks = [...new Set(listed.map((x) => (x.due ? mondayOf(x.due) : '')))].sort((a, b) => (a || '9').localeCompare(b || '9'));
        const sections = weeks.map((week) => ({
          id: week || 'none', title: week ? `${shortDate(week)} – ${shortDate(addDays(week, 6))}` : t('noDate'),
          tasks: listed.filter((x) => (x.due ? mondayOf(x.due) : '') === week).sort(COMPARE.due),
        }));
        return h(Fragment, null,
          h('div', { className: 'th-actions' },
            h('button', { type: 'button', className: 'th-btn small', onClick: () => ui.openPlan(null) }, icon('left', 13), t('back')),
            plan.description ? h('button', { type: 'button', className: 'th-btn small', 'aria-expanded': showGoal, onClick: () => setShowGoal(!showGoal) }, t('planGoal')) : null,
            h('span', { className: 'th-spacer' }),
            mode === 'list' ? h('label', { className: 'th-meta' },
              h('input', { type: 'checkbox', checked: showDone, onChange: (e) => setShowDone(e.target.checked) }), t('showDone')) : null),
          h('div', { className: 'th-plan' }, h(PlanSummary, { plan, state })),
          showGoal ? h(Markdown, { source: plan.description }) : null,
          mode === 'board' ? h(Board, { tasks, state, ui }) : h(Sections, { sections, state, ui }));
      }

      // ------------------------------------------------------------ 详情
      function CopyButton({ value }) {
        const [copied, setCopied] = useState(false);
        return h('button', {
          type: 'button', className: 'th-ib', title: t(copied ? 'copied' : 'copy'), 'aria-label': t('copy'),
          onClick: async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch {
              store.toast(t('copyFailed'), { tone: 'error' });
            }
          },
        }, icon(copied ? 'check' : 'copy', 14));
      }

      function Markdown({ source, onCheck, disabled, checks }) {
        return h('div', { className: 'th-md' }, parseMarkdown(source).map((block, key) => {
          if (block.type === 'heading') return h('h3', { key }, inline(block.text));
          if (block.type === 'paragraph') return h('p', { key }, inline(block.text));
          if (block.type === 'quote') return h('blockquote', { key }, inline(block.text));
          if (block.type === 'rule') return h('hr', { key });
          if (block.type === 'code') {
            return h('div', { key, className: 'th-code' }, h(CopyButton, { value: block.text }), h('pre', null, block.text));
          }
          if (block.type === 'table') {
            return h('table', { key }, h('tbody', null, block.rows.map((row, r) => h('tr', { key: r },
              row.map((cell, c) => h(r === 0 ? 'th' : 'td', { key: c }, inline(cell)))))));
          }
          const allChecks = block.items.every((item) => item.index !== undefined);
          return h(block.ordered ? 'ol' : 'ul', { key, className: allChecks ? 'checks' : undefined },
            block.items.map((item, n) => {
              if (item.index === undefined) return h('li', { key: n }, inline(item.text));
              const checked = checks?.[item.index] ?? item.checked;
              return h('li', { key: n }, h('label', { className: checked ? 'on' : undefined },
                h('input', { type: 'checkbox', checked, disabled: disabled || !onCheck, onChange: (e) => onCheck?.(item, e.target.checked) }),
                h('span', null, inline(item.text))));
            }));
        }));
      }

      /** 详情左边缘的拖动条。拖动中只改样式变量，松手才保存。 */
      function DetailResizer({ panel }) {
        const [span, setSpan] = useState({ now: DETAIL_MIN, max: DETAIL_MAX });
        const [dragging, setDragging] = useState(false);
        const drag = useRef(null);
        const pageWidth = () => panel.current.closest('.th').clientWidth;
        const show = (width) => {
          if (width) panel.current.style.setProperty('--detail-w', `${width}px`);
          else panel.current.style.removeProperty('--detail-w');
        };
        const finish = (commit) => {
          const current = drag.current;
          if (!current) return;
          drag.current = null;
          window.removeEventListener('keydown', current.onKey, true);
          setDragging(false);
          if (commit && current.next !== null) store.setDetailWidth(current.next);
          else show(store.getSnapshot().detailWidth);
        };
        useEffect(() => {
          const node = panel.current;
          const measure = () => setSpan({ now: node.offsetWidth, max: clampDetailWidth(DETAIL_MAX, node.closest('.th').clientWidth) });
          const observer = new ResizeObserver(measure);
          observer.observe(node);
          observer.observe(node.closest('.th'));
          return () => {
            observer.disconnect();
            if (drag.current) window.removeEventListener('keydown', drag.current.onKey, true);
          };
        }, []);
        return h('div', {
          className: `th-resize${dragging ? ' dragging' : ''}`, role: 'separator', tabIndex: 0,
          'aria-orientation': 'vertical', 'aria-label': t('resizeDetail'), title: t('resizeDetail'),
          'aria-valuenow': span.now, 'aria-valuemin': DETAIL_MIN, 'aria-valuemax': span.max,
          onPointerDown: (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            // 拖动中按 Esc 只取消拖动，不能顺带关掉详情。
            const onKey = (event) => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              finish(false);
            };
            window.addEventListener('keydown', onKey, true);
            drag.current = { x: e.clientX, width: panel.current.offsetWidth, next: null, onKey };
          },
          onPointerMove: (e) => {
            const current = drag.current;
            if (!current) return;
            const delta = current.x - e.clientX;
            if (current.next === null) {
              if (Math.abs(delta) < 3) return;
              setDragging(true);
            }
            current.next = clampDetailWidth(current.width + delta, pageWidth());
            show(current.next);
          },
          onPointerUp: () => finish(true),
          onPointerCancel: () => finish(false),
          onLostPointerCapture: () => finish(false),
          onDoubleClick: () => store.setDetailWidth(null),
          onKeyDown: (e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const step = e.key === 'ArrowLeft' ? DETAIL_STEP : -DETAIL_STEP;
            store.setDetailWidth(clampDetailWidth(panel.current.offsetWidth + step, pageWidth()));
          },
        });
      }

      async function download(url, name) {
        try {
          const response = await fetch(url);
          if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || `HTTP ${response.status}`);
          const href = URL.createObjectURL(await response.blob());
          const link = document.createElement('a');
          link.href = href;
          link.download = name;
          link.click();
          setTimeout(() => URL.revokeObjectURL(href), 10_000);
        } catch (error) {
          store.toast(t('downloadFailed', { reason: error.message }), { tone: 'error' });
        }
      }

      /** 附件清单；onRemove 省略时只读。 */
      function Files({ assets, task, source, commentId, onZoom, onRemove, disabled }) {
        const [broken, setBroken] = useState({});
        if (!assets?.length) return null;
        return h('div', { className: 'th-files' }, assets.map((asset) => {
          const url = assetUrl(task, asset, commentId);
          return h('div', { key: asset.id, className: 'th-file' },
            !IMAGE_NAME.test(asset.name) ? null : broken[asset.id] ? h('div', { className: 'th-file-missing' }, t('imageFailed', { source }))
              : h('button', { type: 'button', className: 'th-preview', 'aria-label': t('viewImage', { name: asset.name }), onClick: () => onZoom({ url, name: asset.name }) },
                h('img', { src: url, alt: asset.name, loading: 'lazy', onError: () => setBroken((b) => ({ ...b, [asset.id]: true })) })),
            h('div', { className: 'th-file-line' }, icon('clip', 13), h('span', { className: 'name', title: asset.name }, asset.name),
              h('small', null, fileSize(asset.size)),
              h('button', { type: 'button', className: 'th-btn small', onClick: () => download(url, asset.name) }, t('download')),
              onRemove ? h(ConfirmButton, { label: t('remove'), disabled, onConfirm: () => onRemove(asset) }) : null));
        }));
      }

      function Zoom({ image, onClose }) {
        const node = useRef(null);
        useEffect(() => {
          const before = document.activeElement;
          node.current?.focus();
          return () => before?.focus?.();
        }, []);
        return h('div', {
          ref: node, className: 'th-zoom', role: 'dialog', 'aria-label': image.name, tabIndex: -1, onClick: onClose,
          onKeyDown: (e) => {
            // 大图里没有别的可操作项，Tab 不能走到后面的详情。
            if (e.key === 'Tab') e.preventDefault();
            // Esc 只关大图，不能顺带关掉详情。
            if (e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation();
            onClose();
          },
        }, h('img', { src: image.url, alt: image.name }));
      }

      function Detail({ task, state, onClose, autoFocus, goSettings }) {
        const menu = useContext(MenuContext);
        const [detail, setDetail] = useState(null);
        const [error, setError] = useState(null);
        const [attempt, setAttempt] = useState(0);
        const [titleDraft, setTitle] = useState(null);
        // 草稿按待办保存，关掉详情或切到别的条目再回来还在。
        const [draft] = useState(() => store.drafts.get(task.key) || {});
        const [bodyDraft, setBody] = useState(draft.body ?? null);
        const [note, setNote] = useState(draft.note ?? '');
        const baseBody = useRef(draft.base);
        const panel = useRef(null);
        useEffect(() => {
          if (bodyDraft === null && !note) store.drafts.delete(task.key);
          else store.drafts.set(task.key, { body: bodyDraft, note, base: baseBody.current });
        }, [bodyDraft, note]);
        useEffect(() => { if (autoFocus) panel.current?.focus(); }, []);
        const following = isOpen(task) && !!task.follow && !task.follow.ended;
        useEffect(() => { if (following) void store.loadDaily(); }, [following]);
        const [clash, setClash] = useState(false);
        const [checks, setChecks] = useState({});
        useEffect(() => {
          let live = true;
          setError(null);
          api(`/task?projectId=${encodeURIComponent(task.projectId)}&number=${task.number}`)
            .then((result) => {
              if (!live) return;
              setDetail(result);
              setChecks({});
            })
            .catch((e) => live && setError(e.message));
          return () => { live = false; };
        }, [task.updated, attempt]);

        const project = projectOf(state.data, task.projectId);
        const source = sourceName(state.data, project);
        const pending = !!state.pending[task.key];
        const canWrite = writable(state, task);
        const canAttach = !!project?.supports?.attachments;
        const locked = !canWrite || pending;
        const open = isOpen(task);
        const current = { ...task, updated: detail && detail.updated > task.updated ? detail.updated : task.updated };
        const plans = state.data.plans.filter((p) => p.projectId === task.projectId && (p.state === 'open' || p.id === task.plan?.id));
        const due = dueText(task.due, state.data.today);

        /** 保存文字；冲突时保留输入。 */
        const saveText = async (changes, keep) => {
          const result = await change(current, changes);
          if (result.error) {
            if (result.status === 409) setClash(true);
            setAttempt((n) => n + 1);
            return false;
          }
          setClash(false);
          keep(null);
          return true;
        };
        const saveTitle = () => {
          if (titleDraft === null) return;
          const value = titleDraft.replace(/\s*\n\s*/g, ' ').trim();
          if (!value || value === task.title) setTitle(null);
          else void saveText({ title: value }, setTitle);
        };
        const saveBody = () => {
          // 编辑期间正文被别处改过：先提示，再点一次才覆盖。
          if (baseBody.current !== undefined && detail.body !== baseBody.current) {
            baseBody.current = detail.body;
            setClash(true);
            return;
          }
          void saveText({ body: bodyDraft }, setBody);
        };
        const toggle = async (item, checked) => {
          setChecks((c) => ({ ...c, [item.index]: checked }));
          const result = await store.act(task.key, { ...ref(task), action: 'check', index: item.index, checked, expect: item.text });
          if (result.error) setChecks(({ [item.index]: _, ...rest }) => rest);
          setAttempt((n) => n + 1);
        };
        const [zoom, setZoom] = useState(null);
        const [sending, setSending] = useState(null);
        const [dropping, setDropping] = useState(false);
        const picker = useRef(null);
        const sendQueue = useRef(Promise.resolve());
        /** 一个个传；关掉详情后仍会传完，失败用提示告知。 */
        const addFiles = (files) => {
          for (const file of files) {
            sendQueue.current = sendQueue.current.then(async () => {
              // 粘贴的截图一律叫 image.png，换个能区分的名字。
              const name = file.name === 'image.png' || !file.name
                ? `${t('screenshot')} ${new Date().toLocaleString('sv').replaceAll(':', '')}.png` : file.name;
              if (file.size > UPLOAD_LIMIT) return store.toast(t('tooBig', { name }), { tone: 'error' });
              setSending(name);
              try {
                await uploadFile(ref(task), file, name);
              } catch (error) {
                store.toast(t('uploadFailed', { name, reason: error.message }), { tone: 'error' });
              }
              setSending(null);
              setAttempt((n) => n + 1);
              await store.load(true);
              return undefined;
            });
          }
        };
        const removeFile = async (asset) => {
          await store.act(task.key, { ...ref(task), action: 'removeAsset', assetId: asset.id });
          setAttempt((n) => n + 1);
        };
        const hasFiles = (e) => canWrite && canAttach && [...e.dataTransfer.types].includes('Files');
        const addNote = async () => {
          const result = await store.act(task.key, { ...ref(task), action: 'note', text: note });
          if (result.error) return;
          setNote('');
          setAttempt((n) => n + 1);
        };
        const prop = (label, node) => h(Fragment, null, h('dt', null, label), h('dd', null, node));
        const pickProp = (text, spec, extra = {}) => h('button', {
          type: 'button', className: `th-prop${extra.tone ? ` ${extra.tone}` : ''}`, disabled: locked || extra.disabled,
          onClick: (e) => menu(e.currentTarget, spec()),
        }, extra.icon ? icon(extra.icon, 14) : null, text);
        const statusText = t(`st_${task.status || 'ready'}`);

        return h('aside', {
          className: `th-detail${dropping ? ' dropping' : ''}`, 'aria-label': task.title, ref: panel, tabIndex: -1, 'data-drop': t('dropNow'),
          style: state.detailWidth ? { '--detail-w': `${state.detailWidth}px` } : undefined,
          // DSH 在整个页面上接拖放和粘贴；详情里的文件要拦下来，否则会同时进对话输入框。
          onDragEnter: (e) => { if (hasFiles(e)) e.stopPropagation(); },
          onDragOver: (e) => { if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); setDropping(true); } },
          onDragLeave: (e) => {
            if (hasFiles(e)) e.stopPropagation();
            if (!e.currentTarget.contains(e.relatedTarget)) setDropping(false);
          },
          onDrop: (e) => {
            if (!hasFiles(e)) return;
            e.preventDefault();
            e.stopPropagation();
            setDropping(false);
            addFiles([...e.dataTransfer.files]);
          },
          onPaste: (e) => {
            const files = [...(e.clipboardData?.files ?? [])];
            if (!files.length || !canWrite || !canAttach) return;
            e.preventDefault();
            e.stopPropagation();
            addFiles(files);
          },
        },
          zoom ? h(Zoom, { image: zoom, onClose: () => setZoom(null) }) : null,
          h(DetailResizer, { panel }),
          h('div', { className: 'th-dhead' }, dot(project?.color), h('span', null, `${project?.name} · #${task.number}`), h('span', { className: 'th-spacer' }),
            task.url ? h('a', { className: 'th-ib', href: task.url, target: '_blank', rel: 'noreferrer', title: t('openSource', { source }), 'aria-label': t('openSource', { source }) }, icon('ext')) : null,
            open ? h('button', {
              type: 'button', className: 'th-ib', disabled: locked, title: t('more'), 'aria-label': t('more'),
              onClick: (e) => menu(e.currentTarget, { title: t('more'), groups: [{ items: [
                ...task.repeat ? [{ label: t('skipOnce'), onSelect: () => skipOnce(current) }] : [],
                { label: t('wontdo'), onSelect: () => closeTask(current, 'wontdo') },
              ] }] }),
            }, icon('more')) : null,
            h('button', { type: 'button', className: 'th-ib', 'aria-label': t('close'), title: t('close'), onClick: onClose }, icon('close'))),
          h('div', { className: 'th-dbody' },
            h('div', { className: 'th-dtitle' }, h(CheckButton, { task: current, state }),
              h('textarea', {
                rows: 1, 'aria-label': t('titleLabel'), value: titleDraft ?? task.title, disabled: !canWrite, maxLength: 250,
                onChange: (e) => setTitle(e.target.value), onBlur: saveTitle,
                onKeyDown: (e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    e.target.blur();
                  } else if (e.key === 'Escape') {
                    e.stopPropagation();
                    setTitle(null);
                  }
                },
              })),
            clash ? h('div', { className: 'th-banner', role: 'alert' }, icon('warn', 14), h('span', null, t('draftKept'))) : null,
            !canWrite && !state.stale && project && !project.ready ? h('div', { className: 'th-banner' }, h('span', null, t('readOnly'))) : null,
            h('dl', { className: 'th-props' },
              prop(t('status'), pickProp(statusText, () => choiceMenu(t('status'), STATUS_OPTIONS(), task.status || 'ready', (status) => change(current, { status })), { disabled: !open })),
              prop(t('due'), pickProp(task.due ? (due.tone === 'red' && open ? t('overdueMark', { date: due.text }) : due.text) : t('addDate'),
                () => dateMenu(task.due, state.data.today, (value) => change(current, { due: value }), !!(task.repeat || task.remind)),
                { icon: 'cal', tone: due.tone === 'red' && open ? 'red' : '' })),
              prop(t('repeat'), pickProp(task.repeat ? repeatLabel(task.repeat) : task.due ? t('repeatNone') : t('repeatNeedDate'),
                () => repeatMenu(task, (repeat) => change(current, { repeat }), () => skipOnce(current)), { icon: 'repeat', disabled: !open || !task.due })),
              prop(t('follow'), pickProp(task.follow ? everyLabel(task.follow.every) : t(task.repeat ? 'followNoRepeat' : 'followNone'),
                () => followMenu(task.follow, (follow) => change(current, { follow })), { icon: 'follow', disabled: !open || !!task.repeat })),
              task.follow ? prop('', h('small', { className: 'th-help' }, followSummary(task.follow, state.data.today))) : null,
              prop(t('remind'), pickProp(task.remind ?? (task.due ? t('remindNone') : t('repeatNeedDate')),
                () => remindMenu(task.remind, (remind) => change(current, { remind })), { icon: 'bell', disabled: !open || !task.due })),
              prop(t('priority'), pickProp(task.priority || t('none'),
                () => choiceMenu(t('priority'), PRIORITY_OPTIONS(), task.priority, (p) => change(current, { priority: p || null })), { icon: 'flag' })),
              prop(t('plan'), pickProp(task.plan?.title || t('none'),
                () => choiceMenu(t('plan'), [[null, t('noPlan')], ...plans.map((p) => [p.id, p.title])], task.plan?.id ?? null, (id) => change(current, { planId: id })))),
              prop(t('actor'), pickProp(t(`by_${task.by || 'none'}`),
                () => choiceMenu(t('actor'), [['', t('by_none')], ['me', t('by_me')], ['ai', t('by_ai')], ['both', t('by_both')]], task.by, (by) => change(current, { by: by || null }))))),
            following && state.daily && state.daily.patrol.state !== 'on' ? h('div', { className: 'th-banner', role: 'status' }, icon('warn', 14),
              h('span', null, t(state.daily.patrol.state === 'off' ? 'followOff' : 'followPaused')),
              h('button', { type: 'button', className: 'th-btn small', onClick: goSettings }, t('followOffLink'))) : null,
            following && detail && !/^#{1,6}\s+(跟进|Follow[- ]?up)\s*$/im.test(detail.body) ? h('small', { className: 'th-help' }, t('followHow')) : null,
            error ? h('div', { className: 'th-banner error', role: 'alert' }, h('span', null, error),
              h('button', { type: 'button', className: 'th-btn small', onClick: () => setAttempt((n) => n + 1) }, t('retry'))) : null,
            !detail ? (error ? null : h('div', { className: 'th-skel', 'aria-label': t('loading') })) : h(Fragment, null,
              h('div', { className: 'th-h' }, t('description'),
                bodyDraft === null ? h('button', { type: 'button', className: 'th-btn small', disabled: locked, onClick: () => { baseBody.current = detail.body; setBody(detail.body); } }, t('edit')) : null),
              bodyDraft === null
                ? (detail.body ? h(Markdown, { source: detail.body, disabled: locked, checks, onCheck: canWrite ? toggle : null })
                  : h('p', { className: 'th-meta' }, t('noBody')))
                : h(Fragment, null,
                  h('textarea', {
                    className: 'th-ta', rows: Math.min(20, Math.max(6, bodyDraft.split('\n').length + 1)), autoFocus: true,
                    'aria-label': t('bodyLabel'), value: bodyDraft, onChange: (e) => setBody(e.target.value),
                    onKeyDown: (e) => {
                      if (e.key !== 'Escape') return;
                      e.stopPropagation();
                      if (bodyDraft === detail.body) setBody(null);
                      else e.target.blur();
                    },
                  }),
                  h('div', { className: 'th-actions' },
                    h('button', { type: 'button', className: 'th-btn primary small', disabled: locked, onClick: saveBody }, t('save')),
                    h('button', { type: 'button', className: 'th-btn small', onClick: () => { setBody(null); setClash(false); } }, t('cancel')))),
              canAttach ? h(Fragment, null,
                h('div', { className: 'th-h' }, t('attachments')),
                h(Files, { assets: detail.assets, task, source, onZoom: setZoom, onRemove: canWrite ? removeFile : null, disabled: locked }),
                h('input', {
                  ref: picker, type: 'file', multiple: true, hidden: true,
                  onChange: (e) => { addFiles([...e.target.files]); e.target.value = ''; },
                }),
                h('div', { className: 'th-actions' },
                  h('button', { type: 'button', className: 'th-btn small', disabled: !canWrite, onClick: () => picker.current.click() }, icon('clip', 13), t('addFile')),
                  h('span', { className: 'th-meta', role: 'status' }, sending ? t('uploading', { name: sending }) : t('dropHint')))) : null,
              h('div', { className: 'th-h' }, t('notes')),
              detail.comments.map((c, key) => h('div', { key, className: 'th-note' },
                h('span', { className: 'th-avatar', 'aria-hidden': true }, c.roll ? icon('repeat', 12) : c.ai ? 'AI' : (c.author[0] || '?').toUpperCase()),
                h('div', null, h('small', null, `${c.report ? t('aiResult') : c.roll ? t('rollRecord') : c.ai ? t('aiAuthor') : c.author} · ${c.created ? new Date(c.created).toLocaleString() : ''}`), c.body,
                  h(Files, { assets: c.assets, task, source, commentId: c.id, onZoom: setZoom })))),
              h('textarea', {
                className: 'th-ta', rows: 2, placeholder: t('addNote'), 'aria-label': t('addNote'),
                value: note, disabled: !canWrite, onChange: (e) => setNote(e.target.value),
                onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.target.blur(); } },
              }),
              note.trim() ? h('div', { className: 'th-actions' },
                h('button', { type: 'button', className: 'th-btn small', disabled: locked, onClick: addNote }, t('addNoteButton'))) : null)),
          h('div', { className: 'th-dfoot' },
            open ? h('button', { type: 'button', className: 'th-btn primary', disabled: !!state.pending[`ai:${task.key}`], onClick: () => handToAi(task, project) }, icon('spark', 14), t('askAi')) : null,
            h('button', { type: 'button', className: 'th-btn', disabled: locked, onClick: () => toggleDone(current) }, icon('check', 14), t(open ? 'finish' : 'reopen'))));
      }

      // ------------------------------------------------------------ 简报和跟进
      /** AI 正在做事时隔几秒看一次结果。 */
      function useDailyWatch(running) {
        useEffect(() => {
          if (!running) return undefined;
          const timer = setInterval(async () => {
            await store.loadDaily();
            await store.load(false);
          }, 5000);
          return () => clearInterval(timer);
        }, [running]);
      }

      const clockOf = (at) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      /** 改到建议的日期，可撤销。 */
      async function moveDue(task, to) {
        const from = task.due;
        const result = await change(task, { due: to });
        if (result.error) return;
        store.toast(t('moved', { title: task.title, date: shortDate(to) }), {
          actionLabel: t('undo'), action: () => { store.dismiss(); void change(result.task, { due: from }); },
        });
      }

      const FOLD_KEY = 'dsh-todo-hub.brief-folded';
      const readFolded = () => { try { return window.localStorage.getItem(FOLD_KEY); } catch { return null; } };

      /** 「今天」：简报的重点排在最前，建议挂在对应的待办上。收起后就是普通清单。 */
      function Today({ state, ui, sections, goSettings }) {
        const { data } = state;
        const [folded, setFolded] = useState(() => readFolded() === data.today);
        const fold = (next) => {
          setFolded(next);
          try { window.localStorage.setItem(FOLD_KEY, next ? data.today : ''); } catch { /* 存不下就只在这次收起 */ }
        };
        const { focus, rest, advice } = folded ? { focus: [], rest: sections } : mergeBrief(sections, data);
        return h(Fragment, null,
          h(BriefSection, { state, ui, focus, advice, folded, fold, goSettings }),
          rest.length ? h(Sections, { sections: rest, state, ui, advice })
            : sections.length ? null : h(Empty, { mark: 'done', title: t('todayDone'), hint: t('todayDoneHint') }));
      }

      function BriefSection({ state, ui, focus, advice, folded, fold, goSettings }) {
        const menu = useContext(MenuContext);
        const { data, daily } = state;
        const brief = data.brief;
        const task_ = daily?.brief;
        const [showReview, setShowReview] = useState(null);
        useDailyWatch(task_?.running);
        if (!brief && !(task_ && task_.state !== 'off')) return null;

        const now = Date.now();
        const isToday = (at) => !!at && new Date(at).toDateString() === new Date(now).toDateString();
        const running = !!task_?.running;
        const failed = !brief && !running && task_?.state === 'on' && isToday(task_.lastRun);
        const status = running ? t(brief ? 'briefUpdating' : 'briefRunning')
          : brief ? t('briefAt', { time: clockOf(brief.at) })
            : failed ? '' : task_?.state !== 'on' ? t('briefStopped')
              : isToday(task_.next) ? t('briefNext', { time: clockOf(task_.next) }) : t('briefIdle');
        const canRun = task_?.state === 'on';
        const run = () => store.runDaily('brief');
        const review = brief?.review;
        const reviewOpen = !!review && (showReview ?? review.date === data.today);
        const more = [
          ...brief && canRun && !running && !state.stale ? [{ label: t('briefRefresh'), onSelect: run }] : [],
          ...review ? [{ label: t('briefReview', { date: shortDate(review.date) }), checked: reviewOpen && !folded, onSelect: () => { setShowReview(folded || !reviewOpen); fold(false); } }] : [],
          ...review && brief.url ? [{ label: t('oldReviews', { source: sourceName(state.data, projectOf(state.data, INBOX)) }), onSelect: () => window.open(brief.url, '_blank', 'noreferrer') }] : [],
          ...task_?.session ? [{ label: t('seeRun'), onSelect: () => ctx.uiWorkspace.openSession(task_.session) }] : [],
          { label: t('settings'), onSelect: goSettings },
        ];

        const news = data.tasks.flatMap((x) => {
          const kind = followNews(x, now);
          return kind ? [[x, kind]] : [];
        });
        const info = (name, key, ...children) => h('div', { key, className: 'th-info' }, icon(name, 15), h('div', { className: 'th-body' }, ...children));
        const empty = brief && !focus.length && !advice?.size && !brief.routine;

        return h('section', { className: 'th-sec', 'aria-label': t('briefName') },
          h('div', { className: 'th-sec-head' },
            h('h2', null, t(focus.length ? 'briefFocus' : 'briefName')),
            focus.length ? h('span', { className: 'n' }, focus.filter(({ task }) => isOpen(task)).length) : null,
            h('span', { className: 'th-spacer' }),
            h('span', { role: 'status' }, focus.length ? `${t('briefName')} · ${status}` : status),
            !brief && canRun ? h('button', { type: 'button', className: 'th-btn small', disabled: running || state.stale, onClick: run }, t(failed ? 'briefRetry' : 'briefNow')) : null,
            h('button', {
              type: 'button', className: 'th-ib', title: t('more'), 'aria-label': t('more'),
              onClick: (e) => menu(e.currentTarget, { title: t('more'), groups: [{ items: more }] }),
            }, icon('more')),
            brief || news.length ? h('button', {
              type: 'button', className: 'th-ib th-fold', 'aria-expanded': !folded, title: t(folded ? 'unfoldBrief' : 'foldBrief'), 'aria-label': t(folded ? 'unfoldBrief' : 'foldBrief'),
              onClick: () => fold(!folded),
            }, icon('left', 14)) : null),
          folded ? null : h(Fragment, null,
            failed ? info('warn', 'failed', t('briefFailed')) : null,
            focus.map(({ task, item }) => h(Row, { key: task.key, task, state, ui, focus: item, advice: advice.get(task.key) })),
            news.map(([x, kind]) => info('follow', x.key,
              h('button', { type: 'button', className: 'th-title-btn', onClick: () => ui.open(x.key) }, x.title),
              h('span', { className: `th-tag ${kind === 'changed' ? 'green' : 'orange'}` }, t(kind === 'expired' ? 'followEnd_expired' : `follow_${kind}`)), ' ',
              [kind === 'changed' ? x.follow.state : '', x.follow.last?.reason].filter(Boolean).join(' · '))),
            brief?.routine ? info('repeat', 'routine', h('b', null, t('briefRoutine')), brief.routine) : null,
            empty ? info('done', 'empty', t('briefEmpty')) : null,
            reviewOpen ? info('all', 'review', h('b', null, t('briefReview', { date: shortDate(review.date) })), h(Markdown, { source: review.text })) : null));
      }

      function FollowRow({ task, state, ui }) {
        const project = projectOf(state.data, task.projectId);
        const { follow } = task;
        const activate = () => ui.open(task.key);
        return h('div', {
          className: `th-row${state.pending[task.key] ? ' pending' : ''}${ui.sel === task.key ? ' sel' : ''}`,
          tabIndex: 0, 'data-key': task.key, onClick: activate,
          onKeyDown: (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); activate(); } },
        },
        h(CheckButton, { task, state }),
        h('div', { className: 'th-body' },
          h('div', { className: 'th-name' }, task.title),
          h('div', { className: 'th-meta' },
            project ? h('span', null, dot(project.color), project.name) : null,
            h('span', { className: 'th-tag' }, follow.state || t('followNoState')),
            h('span', null, follow.last ? t('followLast', { date: yearDate(follow.last.at, state.data.today), result: t(`follow_${follow.last.result}`) }) : t('followNever')),
            h('span', null, follow.ended ? t(`followEnd_${follow.ended}`) : t('followNext', { date: yearDate(follow.next, state.data.today) }))),
          follow.last?.reason ? h('div', { className: 'th-clamp', title: follow.last.reason }, follow.last.reason) : null));
      }

      function FollowList({ state, ui, filters, goSettings }) {
        const { data, daily } = state;
        const task_ = daily?.patrol;
        useDailyWatch(task_?.running);
        const sections = followSections(data.tasks.filter((x) => matches(x, filters)), Date.now());
        const due = data.follow?.due.length ?? 0;
        return h(Fragment, null,
          sections.length && task_ && task_.state !== 'on' ? h('div', { className: 'th-banner', role: 'status' }, icon('warn', 14),
            h('span', null, t(task_.state === 'off' ? 'followOff' : 'followPaused')),
            h('button', { type: 'button', className: 'th-btn small', onClick: goSettings }, t('followOffLink'))) : null,
          sections.length && task_?.state === 'on' ? h('div', { className: 'th-actions' },
            h('button', { type: 'button', className: 'th-btn small', disabled: task_.running || state.stale || !due, onClick: () => store.runDaily('patrol') }, icon('refresh', 13), t('checkNow')),
            h('span', { className: 'th-meta', role: 'status' }, task_.running ? t('checking_follow') : !due ? t('allChecked') : task_.next ? t('dailyNext', { time: new Date(task_.next).toLocaleString() }) : ''),
            task_.session ? h('button', { type: 'button', className: 'th-btn small', onClick: () => ctx.uiWorkspace.openSession(task_.session) }, t('seeRun')) : null) : null,
          sections.map((s) => h('section', { key: s.id, className: 'th-sec' },
            h('div', { className: `th-sec-head${s.id === 'failed' ? ' red' : ''}` }, h('h2', null, t(`followGroup_${s.id}`)), h('span', { className: 'n' }, s.tasks.length)),
            s.tasks.map((task) => h(FollowRow, { key: task.key, task, state, ui })))),
          sections.length ? null : h(Empty, { title: t('emptyFollow'), hint: t('emptyFollowHint') }));
      }

      // ------------------------------------------------------------ 快速添加
      function QuickAdd({ state, view, preset, inputRef }) {
        const menu = useContext(MenuContext);
        const targets = state.data.projects.filter((p) => p.ready && !p.error);
        // 正在看某个项目而它不可写时，不能悄悄改存到别处。
        const viewing = state.data.projects.find((p) => p.id === view);
        const fallback = viewing ? targets.find((p) => p.id === view) : targets.find((p) => p.id === INBOX) || targets[0];
        const defaults = { due: view === 'today' ? state.data.today : null, projectId: null, priority: '', planId: null };
        const [title, setTitle] = useState('');
        const [focused, setFocused] = useState(false);
        const [choosing, setChoosing] = useState(false);
        useEffect(() => { if (!menu.isOpen) setChoosing(false); }, [menu.isOpen]);
        const [values, setValues] = useState(defaults);
        const pressing = useRef(false);
        // 点别处时等这次点击结束再收起，否则清单在按下和松开之间上移，点击会落到别的行。
        useEffect(() => {
          const down = () => { pressing.current = true; };
          const up = () => { pressing.current = false; };
          document.addEventListener('pointerdown', down, true);
          document.addEventListener('pointerup', up, true);
          return () => {
            document.removeEventListener('pointerdown', down, true);
            document.removeEventListener('pointerup', up, true);
          };
        }, []);
        const blur = (e) => {
          const form = e.currentTarget;
          if (form.contains(e.relatedTarget)) return;
          if (!pressing.current) setFocused(false);
          else document.addEventListener('pointerup', () => setTimeout(() => {
            if (!form.contains(document.activeElement)) setFocused(false);
          }, 0), { once: true });
        };
        useEffect(() => { setValues({ ...defaults, planId: preset?.planId ?? null }); }, [view, preset]);
        const project = targets.find((p) => p.id === values.projectId) || fallback;
        const plans = project ? state.data.plans.filter((p) => p.projectId === project.id && p.state === 'open') : [];
        const plan = plans.find((p) => p.id === values.planId);
        const busy = !!state.pending.create;
        const disabled = !project || state.stale;
        const status = view === 'idea' ? 'idea' : preset?.status || 'ready';
        const due = values.due ? dueText(values.due, state.data.today).text : null;
        const patch = (next) => {
          setValues((v) => ({ ...v, ...next }));
          inputRef.current?.focus(); // 选完回到输入框，回车就是保存
        };
        const expanded = focused || title || choosing;

        async function submit(e) {
          e.preventDefault();
          if (!title.trim() || disabled || busy) return;
          const input = { title: title.trim(), status, due: values.due || undefined, priority: values.priority || undefined, planId: plan?.id };
          const result = await store.act('create', { action: 'create', projectId: project.id, input }, { quiet: true });
          if (result.error) return;
          setTitle('');
          setValues({ ...defaults, projectId: values.projectId, planId: preset?.planId ?? null });
          store.toast(project.id === view ? t('created') : t('createdIn', { name: project.name }));
        }

        const chip = (label, set, spec, lead) => h('button', {
          type: 'button', className: `th-chip${set ? ' set' : ''}`, disabled,
          // 点芯片时不让输入框失焦，芯片才不会消失。
          onMouseDown: (e) => e.preventDefault(),
          onClick: (e) => { setChoosing(true); menu(e.currentTarget, spec()); },
        }, lead, label);

        return h('form', {
          className: 'th-quick', onSubmit: submit,
          onFocus: () => setFocused(true),
          onBlur: blur,
        },
        h('div', { className: 'th-quick-line' }, icon('plus'),
          h('input', {
            ref: inputRef, value: title, maxLength: 250, disabled, onChange: (e) => setTitle(e.target.value),
            placeholder: t(!project ? (viewing ? (viewing.error ? 'quickError' : 'quickNotReady') : 'quickNone') : status === 'idea' ? 'quickIdea' : 'quick'), 'aria-label': t('quick'),
            onKeyDown: (e) => {
              if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault();
              if (e.key === 'Escape') {
                e.stopPropagation();
                setTitle('');
                e.target.blur();
              }
            },
          }),
          disabled ? null : h('span', { className: 'th-kbd', 'aria-hidden': true }, 'N')),
        expanded && project ? h('div', { className: 'th-chips' },
          chip(due || t('date'), !!values.due, () => dateMenu(values.due, state.data.today, (value) => patch({ due: value })), icon('cal', 12)),
          chip(project.name, false, () => choiceMenu(t('project'), targets.map((p) => [p.id, p.name]), project.id, (id) => patch({ projectId: id, planId: null })), dot(project.color)),
          chip(values.priority || t('priority'), !!values.priority, () => choiceMenu(t('priority'), PRIORITY_OPTIONS(), values.priority, (priority) => patch({ priority })), icon('flag', 12)),
          plans.length ? chip(plan?.title || t('plan'), !!plan, () => choiceMenu(t('plan'), [[null, t('noPlan')], ...plans.map((p) => [p.id, p.title])], plan?.id ?? null, (planId) => patch({ planId })), icon('plans', 12)) : null,
          status !== 'ready' && status !== 'idea' ? h('span', { className: 'th-tag' }, t(`st_${status}`)) : null,
          h('span', { className: 'th-spacer' }),
          h('button', { type: 'submit', className: 'th-btn primary small', disabled: !title.trim() || busy, onMouseDown: (e) => e.preventDefault() }, t('addTask'))) : null);
      }

      // ------------------------------------------------------------ 导航和页头
      function Nav({ state, view, navOpen, go, goSettings }) {
        const { data } = state;
        const counts = navCounts(data, Date.now());
        const news = counts.followNews ? t(counts.follow ? 'followNavNews' : 'followNavEnded', { n: counts.follow, m: counts.followNews }) : null;
        // mark 是橙色圆点的说明；有圆点时，即使数量为 0 也要显示。
        const item = (id, lead, label, n, red, mark) => h('button', {
          key: id, type: 'button', className: 'th-item', 'aria-current': view === id ? 'page' : undefined, onClick: () => go(id),
        }, lead, h('span', null, label), n || mark ? h('span', { className: `n${red ? ' red' : ''}`, title: mark || (red ? t('dueCountHint') : undefined) },
          mark ? h('i', { className: 'th-news', role: 'img', 'aria-label': mark }) : null, n || null) : null);
        const inbox = data.projects.find((p) => p.id === INBOX);
        return h('nav', { className: `th-nav${navOpen ? ' open' : ''}`, 'aria-label': t('title') },
          h('div', { className: 'th-nav-title' }, t('title')),
          inbox ? item(INBOX, icon('inbox'), t('inbox'), counts.projects[INBOX]) : null,
          item('today', icon('today'), t('today'), counts.today, true),
          item('upcoming', icon('upcoming'), t('upcoming'), counts.upcoming),
          item('all', icon('all'), t('all'), counts.all),
          item('idea', icon('idea'), t('idea'), counts.idea),
          item('done', icon('done'), t('done')),
          item('plans', icon('plans'), t('plans'), counts.plans),
          item('follow', icon('follow'), t('followView'), counts.follow, false, news),
          h('div', { className: 'th-nav-head' }, h('span', null, t('projects')),
            h('button', { type: 'button', 'aria-label': t('addProject'), title: t('addProject'), onClick: goSettings }, icon('plus', 14))),
          data.projects.filter((p) => p.id !== INBOX).map((p) => item(p.id, dot(p.color), p.name, counts.projects[p.id])),
          h('div', { className: 'th-nav-foot' },
            h('button', { type: 'button', className: 'th-item', onClick: goSettings }, icon('gear'), h('span', null, t('settings')))));
      }

      function FloatBar({ state, ui }) {
        const menu = useContext(MenuContext);
        const { toast } = state;
        if (ui.picking) {
          const tasks = state.data.tasks.filter((x) => ui.picked.has(x.key));
          const busy = !!state.pending.batch;
          const run = async (op) => {
            const items = tasks.map((x) => ({ ...ref(x), ifUpdated: x.updated }));
            await store.batch(items, op, new Map(tasks.map((x) => [x.key, x.title])));
            ui.stopPicking();
          };
          const button = (label, lead, onClick) => h('button', { type: 'button', disabled: busy || !tasks.length, onClick }, lead, label);
          return h('div', { className: 'th-float', role: 'toolbar' },
            h('span', null, t('selected', { n: tasks.length })),
            button(t('date'), icon('cal', 14), (e) => menu(e.currentTarget, dateMenu(null, state.data.today, (due) => run({ due })))),
            button(t('priority'), icon('flag', 14), (e) => menu(e.currentTarget, choiceMenu(t('priority'), PRIORITY_OPTIONS(), undefined, (p) => run({ priority: p || null })))),
            button(t('status'), null, (e) => menu(e.currentTarget, choiceMenu(t('status'), STATUS_OPTIONS(), undefined, (status) => run({ status })))),
            button(t('finish'), icon('check', 14), () => run({ done: true })),
            h('button', { type: 'button', 'aria-label': t('exitMulti'), title: t('exitMulti'), onClick: ui.stopPicking }, icon('close', 14)));
        }
        if (!toast) return null;
        return h('div', { className: `th-float${toast.tone === 'error' ? ' error' : ''}`, role: toast.tone === 'error' ? 'alert' : 'status' },
          h('span', null, toast.message),
          toast.action ? h('button', { type: 'button', onClick: toast.action }, toast.actionLabel) : null,
          toast.tone === 'error' ? h('button', { type: 'button', onClick: store.dismiss }, t('dismiss')) : null);
      }

      // ------------------------------------------------------------ 主视图
      function Workspace({ state, root, goSettings }) {
        const menu = useContext(MenuContext);
        const { data } = state;
        const [view, setView] = useState('today');
        const [modes, setModes] = useState({}); // 清单/看板按视图各记各的
        const [sel, setSel] = useState(null);
        const [picking, setPicking] = useState(false);
        const [picked, setPicked] = useState(new Set());
        const [navOpen, setNavOpen] = useState(false);
        const [query, setQuery] = useState('');
        const [filters, setFilters] = useState({});
        const [sort, setSort] = useState('due');
        const [openPlanKey, setPlan] = useState(null);
        const [preset, setPreset] = useState(null);
        const quickRef = useRef(null);
        const searchRef = useRef(null);

        useEffect(() => {
          const { focus } = state;
          if (!focus) return;
          go(focus.view ?? view);
          if (focus.key) {
            focusDetail.current = true;
            setSel(focus.key);
          }
          store.set({ focus: null });
        }, [state.focus]);

        const project = data.projects.find((p) => p.id === view);
        const known = project || ['today', 'upcoming', 'all', 'idea', 'done', 'plans', 'follow'].includes(view);
        useEffect(() => { if (!known) setView('today'); }, [known]);
        useEffect(() => { void store.loadDaily(); }, [view, state.fetchedAt]);
        const plan = view === 'plans' && openPlanKey ? data.plans.find((p) => planKey(p) === openPlanKey) : null;
        const searching = !!query.trim();
        const canBoard = !searching && (view === 'all' || (project && view !== INBOX) || !!plan);
        const modeKey = plan ? openPlanKey : view;
        const mode = modes[modeKey] ?? 'list';
        const setMode = (next) => setModes((m) => ({ ...m, [modeKey]: next }));
        const isBoard = canBoard && mode === 'board';
        const task = sel ? data.tasks.find((x) => x.key === sel) : null;

        const stopPicking = () => { setPicking(false); setPicked(new Set()); };
        const headRef = useRef(null);
        const scrollRef = useRef(null);
        const scrimRef = useRef(null);
        const focusDetail = useRef(false);
        const rowOf = (key) => root.current?.querySelector(`.th-row[data-key="${key}"],.th-card[data-key="${key}"]`);
        const closeDetail = () => {
          const key = sel;
          setSel(null);
          setTimeout(() => rowOf(key)?.focus(), 0);
        };
        // 详情盖在清单上时，清单和导航不可操作，Tab 只在详情里走。
        useEffect(() => {
          const nodes = () => [headRef.current, scrollRef.current, root.current?.querySelector('.th-nav')].filter(Boolean);
          const apply = () => {
            const overlay = !!scrimRef.current && getComputedStyle(scrimRef.current).display !== 'none';
            for (const node of nodes()) node.inert = overlay;
            const panel = root.current?.querySelector('.th-detail');
            if (!panel) return;
            if (overlay) {
              panel.setAttribute('role', 'dialog');
              panel.setAttribute('aria-modal', 'true');
            } else {
              panel.removeAttribute('role');
              panel.removeAttribute('aria-modal');
            }
          };
          apply();
          const observer = new ResizeObserver(apply);
          observer.observe(root.current);
          return () => {
            observer.disconnect();
            for (const node of nodes()) node.inert = false;
          };
        }, [sel, !!task]);
        const go = (id) => {
          setView(id);
          setSel(null);
          setPlan(null);
          setQuery('');
          setFilters({});
          setPreset(null);
          setNavOpen(false);
          stopPicking();
        };

        const ui = {
          sel, picking, picked, searching,
          showProject: searching || !(project || view === 'all' || view === 'idea'),
          showPlan: !project && !plan,
          open: (key) => { focusDetail.current = true; setSel(key); },
          openPlan: (key) => { setPlan(key); setSel(null); },
          toggle: (key) => setPicked((s) => {
            const next = new Set(s);
            if (!next.delete(key)) next.add(key);
            return next;
          }),
          stopPicking,
          quickInto: (status) => {
            setPreset({ status, planId: plan?.id });
            quickRef.current?.focus();
          },
        };

        useEffect(() => {
          const onKey = (e) => {
            const node = root.current;
            if (!node || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
            if (e.target !== document.body && !node.contains(e.target)) return;
            if (e.key === 'Escape') {
              if (menu.isOpen) menu.close(true);
              else if (sel) closeDetail();
              else if (picking) stopPicking();
              else if (navOpen) setNavOpen(false);
              else return;
              e.preventDefault();
              return;
            }
            if (e.target.closest?.('input,textarea,select,[contenteditable],[role=menu]')) return;
            if (e.key === 'n' || e.key === 'N') {
              e.preventDefault();
              quickRef.current?.focus();
            } else if (e.key === '/') {
              e.preventDefault();
              searchRef.current?.focus();
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              // 焦点在详情内部时，方向键留给详情滚动。
              if (e.target.closest?.('.th-detail') && !e.target.classList.contains('th-detail')) return;
              const rows = [...node.querySelectorAll('.th-row,.th-card')];
              if (!rows.length) return;
              e.preventDefault();
              const active = document.activeElement?.closest?.('.th-row,.th-card') ?? rows.find((r) => r.dataset.key === sel);
              const index = rows.indexOf(active);
              const next = rows[Math.max(0, Math.min(rows.length - 1, index + (e.key === 'ArrowDown' ? 1 : -1)))];
              next.focus();
              if (sel) {
                focusDetail.current = false;
                setSel(next.dataset.key);
              }
            }
          };
          document.addEventListener('keydown', onKey);
          return () => document.removeEventListener('keydown', onKey);
        });

        const HEAD = {
          today: [t('today'), longDate(data.today)], upcoming: [t('upcoming'), t('upcomingSub')], all: [t('all'), t('allSub')],
          idea: [t('idea'), t('ideaSub')], done: [t('done'), t('doneSub')], plans: [plan ? plan.title : t('plans'), t('plansSub')],
          [INBOX]: [t('inbox'), t('inboxSub', { repo: project?.repo })], follow: [t('followView'), t('followSub')],
        };
        const sections = sectionsFor(view, data, { filters, sort, query });
        const filtered = Object.values(filters).some(Boolean);
        let [title, sub] = HEAD[view] || [project?.name, t('projectSub', { repo: project?.repo, dir: project?.workspace || t('noDir') })];
        if (searching) [title, sub] = [t('searchResult'), t('searchSub', { n: sections.reduce((n, x) => n + x.tasks.length, 0) })];
        else if (view === 'today') {
          const size = (id) => sections.find((x) => x.id === id)?.tasks.length ?? 0;
          if (size('overdue') + size('today')) sub = `${sub} · ${t('todaySummary', { overdue: size('overdue'), today: size('today') })}`;
        } else if (view === 'all' && filters.undated) sub = t('onlyUndated');
        const setFilter = (name, value) => setFilters((f) => ({ ...f, [name]: value }));
        const filterMenu = () => {
          const group = (name, label, options) => ({
            title: label,
            items: [['', t('any')], ...options].map(([id, text]) => ({ label: text, checked: (filters[name] || '') === id, onSelect: () => setFilter(name, id) })),
          });
          const groups = [];
          if (!project) groups.push(group('project', t('project'), data.projects.map((p) => [p.id, p.name])));
          groups.push(group('undated', t('date'), [['yes', t('noDate')]]));
          groups.push(group('priority', t('priority'), ['P0', 'P1', 'P2', 'P3'].map((p) => [p, p])));
          groups.push(group('type', t('type'), ['feature', 'bug', 'task'].map((x) => [x, t(`type_${x}`)])));
          groups.push(group('by', t('actor'), ['me', 'ai', 'both'].map((x) => [x, t(`by_${x}`)])));
          return { title: t('filter'), groups };
        };

        let content;
        if (searching) {
          content = sections.length ? h(Sections, { sections, state, ui, limit: 100 }) : h(Empty, { title: t('noMatch', { query: query.trim() }) });
        } else if (view === 'follow') {
          content = h(FollowList, { state, ui, filters, goSettings });
        } else if (view === 'plans') {
          const open = data.plans.filter((p) => p.state === 'open');
          content = plan ? h(PlanDetail, { plan, state, ui: { ...ui, showProject: false }, mode, filters })
            : open.length ? open.map((p) => h('button', { key: planKey(p), type: 'button', className: 'th-plan', onClick: () => ui.openPlan(planKey(p)) }, h(PlanSummary, { plan: p, state })))
              : h(Empty, { title: t('emptyPlans'), hint: t('emptyPlansHint') });
        } else if (isBoard) {
          const scope = data.tasks.filter((x) => (view === 'all' || x.projectId === view) && matches(x, filters));
          content = h(Board, { tasks: scope, state, ui: { ...ui, showProject: view === 'all' } });
        } else {
          const undated = data.tasks.filter((x) => isActive(x) && !x.due).length;
          content = h(Fragment, null,
            view === 'today' && !filtered ? h(Today, { key: data.today, state, ui, sections, goSettings })
              : sections.length ? h(Sections, { key: view, sections, state, ui, limit: view === 'done' ? 60 : 0 })
              : filtered ? h(Empty, { title: t('emptyFiltered') })
                : h(Empty, { title: t('emptyHere'), hint: project?.ready && !project.error ? t('emptyProject') : view === 'idea' ? t('emptyIdea') : null }),
            view === 'today' && undated && !filtered ? h('div', { className: 'th-hint' }, icon('cal'), h('span', null, t('undated', { n: undated })), h('span', { className: 'th-spacer' }),
              h('button', { type: 'button', className: 'th-link', onClick: () => { go('all'); setFilters({ undated: 'yes' }); } }, t('arrange'))) : null);
        }

        const failing = data.projects.filter((p) => p.error);
        const unready = data.projects.filter((p) => !p.error && !p.ready);
        const banner = (key, text, label, onClick, error) => h('div', { key, className: `th-banner${error ? ' error' : ''}`, role: 'status' },
          icon('warn', 14), h('span', null, text), label ? h('button', { type: 'button', className: 'th-btn small', onClick }, label) : null);

        return h(Fragment, null,
          h(Nav, { state, view, navOpen, go, goSettings }),
          navOpen ? h('div', { className: 'th-scrim', onClick: () => setNavOpen(false) }) : null,
          h('div', { className: `th-main${isBoard ? ' wide' : ''}` },
            h('header', { className: 'th-head', ref: headRef }, h('div', { className: 'th-col' },
              h('div', { className: 'th-titlerow' },
                h('button', { type: 'button', className: 'th-ib only-narrow', 'aria-label': t('openNav'), onClick: () => setNavOpen(true) }, icon('menu')),
                h('div', { className: 'th-titles' }, h('h1', null, title), h('div', { className: 'th-sub' }, sub)),
                h('label', { className: 'th-search' }, icon('search', 14),
                  h('input', {
                    ref: searchRef, value: query, placeholder: t('search'), 'aria-label': t('search'), onChange: (e) => setQuery(e.target.value),
                    onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); setQuery(''); e.target.blur(); } },
                  }),
                  h('span', { className: 'th-kbd', 'aria-hidden': true }, '/')),
                h('button', { type: 'button', className: `th-ib${filtered ? ' on' : ''}`, title: t('filter'), 'aria-label': t('filter'), onClick: (e) => menu(e.currentTarget, filterMenu()) }, icon('filter')),
                h('button', {
                  type: 'button', className: 'th-ib', title: t('sort'), 'aria-label': t('sort'),
                  onClick: (e) => menu(e.currentTarget, choiceMenu(t('sort'), ['due', 'priority', 'updated'].map((s) => [s, t(`sort_${s}`)]), sort, setSort)),
                }, icon('sort')),
                isBoard || view === 'follow' || (view === 'plans' && !plan) ? null : h('button', {
                  type: 'button', className: `th-ib${picking ? ' on' : ''}`, title: t('multi'), 'aria-label': t('multi'), 'aria-pressed': picking,
                  onClick: () => { if (picking) stopPicking(); else { setPicking(true); setSel(null); } },
                }, icon('multi')),
                h('button', { type: 'button', className: 'th-ib', title: t('refresh'), 'aria-label': t('refresh'), disabled: state.loading, onClick: () => store.load(true) }, icon('refresh')),
                canBoard ? h('div', { className: 'th-seg' }, ['list', 'board'].map((m) => h('button', {
                  key: m, type: 'button', 'aria-pressed': mode === m, onClick: () => { setMode(m); stopPicking(); },
                }, t(m === 'list' ? 'list' : 'boardView')))) : null),
              view === 'done' || view === 'plans' || view === 'follow' ? null : h(QuickAdd, { state, view, preset, inputRef: quickRef }),
              filtered ? h('div', { className: 'th-actions' }, h('button', { type: 'button', className: 'th-btn small', onClick: () => setFilters({}) }, icon('close', 12), t('clearFilters'))) : null)),
            h('div', { className: 'th-scroll', ref: scrollRef }, h('div', { className: 'th-col' },
              state.stale ? banner('stale', t(state.errorKind === 'network' ? 'stale' : 'staleReason', {
                time: state.fetchedAt ? new Date(state.fetchedAt).toLocaleString() : '', reason: state.error,
              }), t(state.errorKind === 'network' ? 'retry' : 'openSettings'), state.errorKind === 'network' ? () => store.load(true) : goSettings,
              state.errorKind === 'auth') : null,
              failing.map((p) => banner(p.id, t('projectFailed', { name: p.name, reason: p.error }), t('openSettings'), goSettings, p.errorKind === 'auth')),
              unready.length && !state.stale ? banner('unready', `${unready.map((p) => p.name).join('、')}：${t('readOnly')}`, t('goPrepare'), goSettings) : null,
              content)),
            h(FloatBar, { state, ui })),
          task ? h('div', { className: 'th-scrim detail', ref: scrimRef, onClick: closeDetail }) : null,
          task ? h(Detail, { key: task.key, task, state, onClose: closeDetail, autoFocus: focusDetail.current, goSettings }) : null);
      }

      // ------------------------------------------------------------ 引导和设置共用
      /** 表单提交：忙碌状态和错误文字。 */
      function useTask() {
        const [busy, setBusy] = useState(false);
        const [error, setError] = useState(null);
        const alive = useRef(true);
        useEffect(() => () => { alive.current = false; }, []);
        const run = async (work) => {
          setBusy(true);
          setError(null);
          try {
            await work();
            return true;
          } catch (e) {
            if (alive.current) setError(e.message);
            return false;
          } finally {
            if (alive.current) setBusy(false);
          }
        };
        return { busy, error, run, setError };
      }

      const ErrorText = ({ text }) => (text ? h('p', { className: 'th-error', role: 'alert' }, text) : null);
      const Field = ({ label, help, children }) => h('label', { className: 'th-field' }, h('span', null, label), children, help);

      function ServerForm({ server, onSaved, onCancel, submitLabel }) {
        const { sources } = useStore().settings;
        const [type, setType] = useState(server?.type ?? sources[0].type);
        const source = sources.find((x) => x.type === type);
        // 没改过名称时，跟着来源变。
        const [typed, setName] = useState(server?.name ?? null);
        const name = typed ?? t('defaultServerName', { source: source.name });
        const [address, setUrl] = useState(server?.url ?? '');
        const url = source.url ?? address;
        const [token, setToken] = useState('');
        const [tested, setTested] = useState(null);
        const task = useTask();
        const body = { id: server?.id, type, url, token };
        const ready = name.trim() && url.trim() && (token.trim() || server);
        const input = (value, set, extra) => h('input', {
          className: 'th-input', value, ...extra, onChange: (e) => { set(e.target.value); setTested(null); task.setError(null); },
        });
        const tokenPage = /^https?:\/\/[^/\s]+/.test(url) ? `${url.replace(/\/+$/, '')}${source.tokenPath}` : null;
        return h('form', {
          onSubmit: (e) => {
            e.preventDefault();
            if (ready) void task.run(async () => onSaved(await store.save('/servers/save', { ...body, name })));
          },
        },
        server ? null : h('div', { className: 'th-field' }, h('span', null, t('sourceType')),
          h('div', { className: 'th-seg', role: 'group', 'aria-label': t('sourceType'), style: { width: 'fit-content' } }, sources.map((x) => h('button', {
            key: x.type, type: 'button', 'aria-pressed': x.type === type, disabled: task.busy,
            // 换了来源，填过的令牌不能发到另一边。
            onClick: () => { if (x.type === type) return; setType(x.type); setToken(''); setTested(null); task.setError(null); },
          }, x.name)))),
        h(Field, { label: t('serverName') }, input(name, setName, { maxLength: 60 })),
        source.url ? null : h(Field, { label: t('serverUrl') }, input(url, setUrl, { placeholder: 'https://git.example.com', autoFocus: !server, spellCheck: false })),
        h(Field, { label: t('token') }, input(token, setToken, { type: 'password', autoComplete: 'off', placeholder: server ? t('tokenKeep') : '' })),
        h('p', { className: 'th-help' }, t(`tokenHelp_${type}`), ' ', tokenPage ? h('a', { href: tokenPage, target: '_blank', rel: 'noreferrer' }, t('openTokenPage')) : null),
        h('p', { className: 'th-help' }, t('tokenStore')),
        url.trim().startsWith('http:') ? h('div', { className: 'th-banner' }, icon('warn', 14), h('span', null, t('insecure'))) : null,
        h('div', { className: 'th-actions' },
          h('button', {
            type: 'button', className: 'th-btn', disabled: task.busy || !url.trim() || (!token.trim() && !server),
            onClick: () => task.run(async () => setTested(await api('/servers/test', body))),
          }, t('testConn')),
          task.busy ? h('span', { className: 'th-meta' }, t('testing')) : null,
          tested ? h('span', { className: 'th-ok' }, icon('done'), t('connected', { user: tested.login })) : null,
          h('span', { className: 'th-spacer' }),
          onCancel ? h('button', { type: 'button', className: 'th-btn', onClick: onCancel }, t('cancel')) : null,
          h('button', { type: 'submit', className: 'th-btn primary', disabled: task.busy || !ready }, submitLabel)),
        h(ErrorText, { text: task.error }));
      }

      /** 仓库列表。picked 是已选仓库名的集合；taken 里的不显示。 */
      function RepoPicker({ serverId, server, picked, onToggle, multi, taken }) {
        const [query, setQuery] = useState('');
        const [repos, setRepos] = useState(null);
        const [attempt, setAttempt] = useState(0);
        const task = useTask();
        useEffect(() => {
          let live = true;
          const timer = setTimeout(() => {
            void task.run(async () => {
              const result = await api(`/repos?serverId=${encodeURIComponent(serverId)}&q=${encodeURIComponent(query)}`);
              if (live) setRepos(result.repos);
            });
          }, query ? 300 : 0);
          return () => { live = false; clearTimeout(timer); };
        }, [serverId, query, attempt]);
        const source = useStore().settings.sources.find((x) => x.type === server?.type);
        const shown = (repos || []).filter((r) => !taken?.has(r.repo.toLowerCase()) && !r.archived);
        return h('div', null,
          h('input', { className: 'th-input', value: query, placeholder: t('searchRepo'), 'aria-label': t('searchRepo'), onChange: (e) => setQuery(e.target.value) }),
          !repos && !task.error ? h('div', { className: 'th-skel' }) : h('div', { className: 'th-table th-repos' },
            shown.map((r) => {
              const on = picked.has(r.repo);
              return h('button', {
                key: r.repo, type: 'button', className: 'th-tr th-pick', role: multi ? 'checkbox' : 'radio', 'aria-checked': on, onClick: () => onToggle(r),
              }, multi ? h('span', { className: `th-box${on ? ' on' : ''}` }, icon('check', 11)) : h('span', { className: `th-radio${on ? ' on' : ''}` }),
              h('span', { className: 'th-body' }, r.repo),
              h('span', { className: `th-tag${r.private ? '' : ' orange'}` }, t(r.private ? 'private' : 'public')));
            }),
            shown.length ? null : h('div', { className: 'th-tr th-meta' }, t('noRepo'))),
          h('p', { className: 'th-help' },
            source ? h('a', { href: `${server.url}${source.newRepoPath}`, target: '_blank', rel: 'noreferrer' }, t('newRepo', { source: source.name })) : null, '　',
            h('button', { type: 'button', className: 'th-link', onClick: () => setAttempt((n) => n + 1) }, t('reload'))),
          h(ErrorText, { text: task.error }));
      }

      function WorkspaceSelect({ value, workspaces, onChange, label }) {
        const options = workspaces.some((w) => w.path === value) || !value ? workspaces : [{ path: value, title: value }, ...workspaces];
        return h('select', { className: 'th-input', value, 'aria-label': label, onChange: (e) => onChange(e.target.value) },
          h('option', { value: '' }, t('noLocalDir')),
          options.map((w) => h('option', { key: w.path, value: w.path }, w.title === w.path ? w.path : `${w.title} — ${w.path}`)));
      }

      function useWorkspaces() {
        const [list, setList] = useState([]);
        useEffect(() => {
          let live = true;
          api('/workspaces').then((r) => live && setList(r.workspaces)).catch(() => {});
          return () => { live = false; };
        }, []);
        return list;
      }

      /** 准备仓库的预览行；ready 回传是否需要改。 */
      function PrepareRow({ project, onState }) {
        const [changes, setChanges] = useState(null);
        const [open, setOpen] = useState(false);
        const task = useTask();
        useEffect(() => {
          void task.run(async () => {
            const result = await api('/projects/prepare', { projectId: project.id, apply: false });
            setChanges(result.changes);
            onState(project.id, result.changes.length);
          });
        }, []);
        return h('div', { className: 'th-tr' },
          h('div', { className: 'th-body' }, project.repo,
            h('small', null, task.error ? task.error : !changes ? t('checking') : changes.length ? t('willCreate', { n: changes.length }) : t('isReady')),
            open && changes ? h('small', null, changes.map((c) => c.name).join('、')) : null),
          changes?.length ? h('button', { type: 'button', className: 'th-link', 'aria-expanded': open, onClick: () => setOpen(!open) }, t(open ? 'hideDetail' : 'showDetail'))
            : changes ? h('span', { className: 'th-ok' }, icon('done')) : null);
      }

      // ------------------------------------------------------------ 首次引导
      function Onboarding({ state, onDone }) {
        const { settings } = state;
        const saved = state.onboarding || {};
        const step = saved.step ?? (settings.servers.length ? 2 : 1);
        const serverId = saved.serverId ?? settings.servers[0]?.id;
        const server = settings.servers.find((s) => s.id === serverId);
        const go = (next, extra) => store.set({ onboarding: { ...saved, step: next, serverId, ...extra } });
        const workspaces = useWorkspaces();
        const inbox = settings.projects.find((p) => p.id === INBOX);
        const [inboxRepo, setInbox] = useState(inbox ? { repo: inbox.repo, private: true } : null);
        const [picked, setPicked] = useState(new Map());
        const [needs, setNeeds] = useState({});
        const task = useTask();
        const names = [t('step1'), t('step2'), t('step3'), t('step4')];
        const actions = (...children) => h('div', { className: 'th-actions' }, children);
        const back = (to) => h('button', { key: 'back', type: 'button', className: 'th-btn', onClick: () => go(to) }, t('prevStep'));
        const spacer = () => h('span', { key: 'spacer', className: 'th-spacer' });
        const primary = (label, onClick, disabled) => h('button', { key: 'primary', type: 'button', className: 'th-btn primary', disabled: disabled || task.busy, onClick }, label);

        const saveInbox = () => task.run(async () => {
          await store.save('/projects/save', { inbox: true, serverId, repo: inboxRepo.repo, name: t('inbox') });
          go(3);
        });
        const saveProjects = () => task.run(async () => {
          for (const [repo, value] of picked) {
            await store.save('/projects/save', { serverId, repo, name: value.name, workspace: value.workspace });
            setPicked((map) => { const next = new Map(map); next.delete(repo); return next; });
          }
          go(4);
        });
        const toggleRepo = (r) => setPicked((map) => {
          const next = new Map(map);
          if (!next.delete(r.repo)) {
            const name = r.repo.split('/')[1];
            const match = workspaces.find((w) => w.path.split('/').pop().toLowerCase() === name.toLowerCase());
            next.set(r.repo, { name, workspace: match?.path ?? '', private: r.private });
          }
          return next;
        });
        const edit = (repo, patch) => setPicked((map) => new Map(map).set(repo, { ...map.get(repo), ...patch }));
        const finish = () => task.run(async () => {
          for (const project of state.settings.projects) {
            if (needs[project.id]) await api('/projects/prepare', { projectId: project.id, apply: true });
          }
          onDone();
        });

        let body;
        if (step === 1) {
          body = h(ServerForm, { server, submitLabel: t('nextStep'), onSaved: (result) => store.set({ onboarding: { step: 2, serverId: result.savedId } }) });
        } else if (step === 2) {
          body = h(Fragment, null,
            h('p', { style: { marginBottom: 12 } }, t('inboxHelp')),
            h(RepoPicker, {
              serverId, server, multi: false, picked: new Set(inboxRepo ? [inboxRepo.repo] : []), onToggle: setInbox,
              taken: new Set(settings.projects.filter((p) => p.id !== INBOX && p.serverId === serverId).map((p) => p.repo.toLowerCase())),
            }),
            inboxRepo && !inboxRepo.private ? h('div', { className: 'th-banner' }, icon('warn', 14), h('span', null, t('publicWarn'))) : null,
            actions(back(1), spacer(), h('button', { key: 'skip', type: 'button', className: 'th-btn', onClick: () => go(3) }, t('skip')), primary(t('nextStep'), saveInbox, !inboxRepo)),
            h(ErrorText, { text: task.error }));
        } else if (step === 3) {
          const taken = new Set(settings.projects.filter((p) => p.serverId === serverId).map((p) => p.repo.toLowerCase()));
          const added = settings.projects.filter((p) => p.id !== INBOX).length;
          body = h(Fragment, null,
            h(RepoPicker, { serverId, server, multi: true, picked: new Set(picked.keys()), onToggle: toggleRepo, taken }),
            picked.size ? h('div', { className: 'th-table', style: { marginTop: 10 } }, [...picked].map(([repo, value]) => h('div', { key: repo, className: 'th-tr' },
              h('div', { className: 'th-body' }, h('small', null, repo),
                h('input', { className: 'th-input', value: value.name, maxLength: 60, 'aria-label': `${t('displayName')}：${repo}`, onChange: (e) => edit(repo, { name: e.target.value }) })),
              h(WorkspaceSelect, { value: value.workspace, workspaces, label: `${t('localDir')}：${repo}`, onChange: (workspace) => edit(repo, { workspace }) })))) : null,
            [...picked.values()].some((x) => !x.private) ? h('div', { className: 'th-banner' }, icon('warn', 14), h('span', null, t('publicWarn'))) : null,
            h('p', { className: 'th-help' }, t('dirHelp')),
            actions(back(2), spacer(), h('span', { key: 'count', className: 'th-meta' }, t('pickedCount', { n: picked.size + added })),
              primary(t('nextStep'), saveProjects, !(picked.size + added + (inbox ? 1 : 0)))),
            h(ErrorText, { text: task.error }));
        } else {
          const projects = settings.projects;
          const checked = projects.every((p) => needs[p.id] !== undefined);
          const work = projects.some((p) => needs[p.id]);
          body = h(Fragment, null,
            h('p', { style: { marginBottom: 12 } }, t('prepareHelp')),
            h('div', { className: 'th-table' }, projects.map((p) => h(PrepareRow, { key: p.id, project: p, onState: (id, n) => setNeeds((x) => ({ ...x, [id]: n })) }))),
            actions(back(3), spacer(),
              work || !checked ? h('button', { key: 'later', type: 'button', className: 'th-btn', onClick: onDone }, t('later')) : null,
              primary(t(work ? 'start' : 'finishNow'), finish, !checked && !work)),
            h(ErrorText, { text: task.error }));
        }

        return h('div', { className: 'th-page' }, h('div', { className: 'th-sheet' },
          h('h1', null, t('welcome')), h('p', { className: 'th-lead' }, t('welcomeLead')),
          h('div', { className: 'th-steps' }, names.map((n, i) => h('div', {
            key: n, className: i + 1 < step ? 'past' : undefined, 'aria-current': i + 1 === step ? 'step' : undefined,
          }, `${i + 1}　${n}`))),
          h('div', { className: 'th-panel' }, body)));
      }

      // ------------------------------------------------------------ 设置
      function ConfirmButton({ label, onConfirm, disabled }) {
        const [armed, setArmed] = useState(false);
        useEffect(() => {
          if (!armed) return undefined;
          const timer = setTimeout(() => setArmed(false), 4000);
          return () => clearTimeout(timer);
        }, [armed]);
        return h('button', {
          type: 'button', className: 'th-btn small danger', disabled,
          onClick: () => { if (armed) onConfirm(); setArmed(!armed); },
        }, armed ? t('confirmRemove') : label);
      }

      function ServerRow({ server, state }) {
        const [editing, setEditing] = useState(false);
        const [tested, setTested] = useState(null);
        const task = useTask();
        const projects = (state.data?.projects || []).filter((p) => p.serverId === server.id);
        const authFailed = projects.some((p) => p.errorKind === 'auth');
        const offline = !authFailed && projects.some((p) => p.errorKind === 'network');
        return h(Fragment, null,
          h('div', { className: 'th-tr' },
            h('div', { className: 'th-body' }, server.name,
              h('small', null, [server.url, server.user && t('account', { user: server.user }), t(server.tokenSet ? 'tokenSet' : 'tokenMissing')].filter(Boolean).join(' · '))),
            authFailed ? h('span', { className: 'th-tag red' }, t('tokenBad')) : offline ? h('span', { className: 'th-tag orange' }, t('unreachable'))
              : tested ? h('span', { className: 'th-ok' }, icon('done', 14), t('ok')) : null,
            h('button', { type: 'button', className: 'th-btn small', disabled: task.busy, onClick: () => task.run(async () => { setTested(null); setTested(await api('/servers/test', { id: server.id })); }) }, t('test')),
            h('button', { type: 'button', className: 'th-btn small', 'aria-expanded': editing, onClick: () => setEditing(!editing) }, t('editServer')),
            h(ConfirmButton, { label: t('remove'), disabled: task.busy, onConfirm: () => task.run(() => store.save('/servers/remove', { id: server.id })) }),
            task.error ? h('div', { style: { width: '100%' } }, h(ErrorText, { text: task.error })) : null),
          editing ? h('div', { className: 'th-form' }, h(ServerForm, { server, submitLabel: t('save'), onSaved: () => { setEditing(false); setTested(null); }, onCancel: () => setEditing(false) })) : null);
      }

      function ProjectForm({ project, settings, workspaces, onClose, inbox }) {
        const [serverId, setServer] = useState(project?.serverId ?? settings.servers[0]?.id);
        const [repo, setRepo] = useState(project ? { repo: project.repo, private: true } : null);
        const [name, setName] = useState(project?.name ?? (inbox ? t('inbox') : ''));
        const [color, setColor] = useState(project?.color);
        const [workspace, setWorkspace] = useState(project?.workspace ?? '');
        const [changing, setChanging] = useState(!project);
        const task = useTask();
        const server = settings.servers.find((s) => s.id === serverId);
        const taken = new Set(settings.projects.filter((p) => p.id !== project?.id && p.serverId === serverId).map((p) => p.repo.toLowerCase()));
        const submit = () => task.run(async () => {
          await store.save('/projects/save', {
            id: project?.id, inbox, serverId, repo: repo.repo, name: name.trim() || repo.repo.split('/')[1], color, workspace,
          });
          onClose();
        });
        return h('div', { className: 'th-form' },
          settings.servers.length > 1 ? h(Field, { label: t('chooseServer') }, h('select', {
            className: 'th-input', value: serverId, onChange: (e) => { setServer(e.target.value); setRepo(null); setChanging(true); },
          }, settings.servers.map((s) => h('option', { key: s.id, value: s.id }, s.name)))) : null,
          h('div', { className: 'th-field' }, h('span', null, t('repoLabel')),
            changing ? h(RepoPicker, {
              serverId, server, multi: false, picked: new Set(repo ? [repo.repo] : []), taken,
              onToggle: (r) => { setRepo(r); if (!project && !inbox) setName(r.repo.split('/')[1]); },
            }) : h('div', { className: 'th-actions', style: { marginTop: 0 } }, h('span', null, repo.repo),
              h('button', { type: 'button', className: 'th-btn small', onClick: () => setChanging(true) }, t('change')))),
          repo && !repo.private ? h('div', { className: 'th-banner' }, icon('warn', 14), h('span', null, t('publicWarn'))) : null,
          h(Fragment, null,
            inbox ? null : h(Field, { label: t('displayName') }, h('input', { className: 'th-input', value: name, maxLength: 60, onChange: (e) => setName(e.target.value) })),
            h('div', { className: 'th-field' }, h('span', null, t('localDir')), h(WorkspaceSelect, { value: workspace, workspaces, onChange: setWorkspace, label: t('localDir') }),
              h('small', null, t('dirHelp'))),
            project && !inbox ? h('div', { className: 'th-field' }, h('span', null, t('color')), h('div', { className: 'th-swatches' }, settings.colors.map((c, i) => h('button', {
              key: c, type: 'button', className: 'th-swatch', style: { background: c }, 'aria-label': t('colorNames').split(',')[i], title: t('colorNames').split(',')[i], 'aria-pressed': color === c, onClick: () => setColor(c),
            })))) : null),
          h('div', { className: 'th-actions' },
            project ? h(ConfirmButton, { label: t('remove'), disabled: task.busy, onConfirm: () => task.run(async () => { await store.save('/projects/remove', { id: project.id }); onClose(); }) }) : null,
            h('span', { className: 'th-spacer' }),
            h('button', { type: 'button', className: 'th-btn', onClick: onClose }, t('cancel')),
            h('button', { type: 'button', className: 'th-btn primary', disabled: task.busy || !repo, onClick: submit }, t(project ? 'save' : 'add'))),
          h(ErrorText, { text: task.error }));
      }

      /** 仓库缺标签时，在项目下面给预览和确认。 */
      function PreparePanel({ project }) {
        const [needs, setNeeds] = useState(null);
        const task = useTask();
        return h('div', { className: 'th-form' },
          h('p', { className: 'th-help' }, t('prepareHelp')),
          h('div', { className: 'th-table', style: { marginTop: 8 } }, h(PrepareRow, { project, onState: (_, n) => setNeeds(n) })),
          needs ? h('div', { className: 'th-actions' }, h('button', {
            type: 'button', className: 'th-btn primary small', disabled: task.busy,
            onClick: () => task.run(async () => {
              await api('/projects/prepare', { projectId: project.id, apply: true });
              await store.load(true);
              store.toast(t('prepared'));
            }),
          }, t('prepare'))) : null,
          h(ErrorText, { text: task.error }));
      }

      function DailyRow({ name, state }) {
        const entry = state.daily[name];
        const task = useTask();
        const [time, setTime] = useState(null);
        const on = entry.state === 'on';
        const value = time ?? entry.time ?? '';
        const ready = /^\d\d:\d\d$/.test(value);
        const blocked = name === 'brief' && !state.daily.inbox && !on;
        const status = !entry.available ? t('dailyUnavailable') : blocked ? t('dailyNeedInbox') : entry.state === 'archived' ? t('dailyIsArchived')
          : entry.state === 'paused' ? t('dailyIsPaused') : !on ? t('dailyIsOff')
            : [entry.running ? t('dailyRunning') : entry.next ? t('dailyNext', { time: new Date(entry.next).toLocaleString() }) : '', entry.time ? '' : t('dailyCustom')].filter(Boolean).join(' · ');
        const save = (body) => task.run(async () => { await store.saveDaily({ name, ...body }); setTime(null); });
        const label = t(`daily_${name}`);
        return h('div', { className: 'th-tr' }, icon(name === 'brief' ? 'spark' : 'follow'),
          h('div', { className: 'th-body' }, label, h('small', null, t(`dailyHelp_${name}`)), h('small', null, status)),
          h('input', {
            type: 'time', className: 'th-input th-time', 'aria-label': t('dailyTime', { name: label }), value, disabled: task.busy || !entry.available || blocked,
            onChange: (e) => setTime(e.target.value),
          }),
          on && time !== null && time !== entry.time ? h('button', {
            type: 'button', className: 'th-btn small', disabled: task.busy || !ready, onClick: () => save({ enabled: true, time }),
          }, t('save')) : null,
          h('button', {
            type: 'button', className: 'th-switch', role: 'switch', 'aria-checked': on, 'aria-label': label,
            disabled: task.busy || !entry.available || blocked,
            onClick: () => save(on ? { enabled: false } : { enabled: true, ...(ready ? { time: value } : {}) }),
          }),
          task.error ? h('div', { style: { width: '100%' } }, h(ErrorText, { text: task.error })) : null);
      }

      function DailySettings({ state }) {
        const { daily, dailyError, settings } = state;
        useEffect(() => { void store.loadDaily(); }, [settings.revision]);
        return h(Fragment, null,
          h('div', { className: 'th-set-h' }, h('span', null, t('daily'))),
          h('p', { className: 'th-help' }, t('dailyHelp')),
          daily ? h('div', { className: 'th-table' }, h(DailyRow, { name: 'patrol', state }), h(DailyRow, { name: 'brief', state }))
            : dailyError ? null : h('div', { className: 'th-skel' }),
          h(ErrorText, { text: dailyError ? t('dailyFailed', { reason: dailyError }) : null }));
      }

      function Settings({ state, onBack }) {
        const { settings } = state;
        const [adding, setAdding] = useState(null); // 'server' | 'project' | 'inbox'
        const [editing, setEditing] = useState(null);
        const [drag, setDrag] = useState(null);
        const workspaces = useWorkspaces();
        const task = useTask();
        const zones = useRef(typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []);
        if (!settings) return null;
        const projects = settings.projects.filter((p) => p.id !== INBOX);
        const inbox = settings.projects.find((p) => p.id === INBOX);
        const live = (id) => state.data?.projects.find((p) => p.id === id);
        const serverName = (id) => settings.servers.find((s) => s.id === id)?.name;
        const move = (id, to) => {
          const ids = projects.map((p) => p.id).filter((x) => x !== id);
          ids.splice(Math.max(0, Math.min(to, ids.length)), 0, id);
          void task.run(() => store.save('/projects/order', { ids: inbox ? [INBOX, ...ids] : ids }));
        };
        const heading = (label, target) => h('div', { className: 'th-set-h' }, h('span', null, label),
          target ? h('button', { type: 'button', className: 'th-btn small', disabled: !settings.servers.length, onClick: () => setAdding(adding === target ? null : target) }, icon('plus', 14), t('add')) : null);
        const needsPrepare = (p) => live(p.id) && !live(p.id).error && !live(p.id).ready;

        return h('div', { className: 'th-page' }, h('div', { className: 'th-sheet' },
          onBack ? h('button', { type: 'button', className: 'th-btn small', style: { marginBottom: 16 }, onClick: onBack }, icon('left', 13), t('backToTodo')) : null,
          h('h1', null, t('settings')), h('p', { className: 'th-lead' }, t('settingsLead')),
          h(ErrorText, { text: task.error }),

          h('div', { className: 'th-set-h' }, h('span', null, t('servers')),
            h('button', { type: 'button', className: 'th-btn small', onClick: () => setAdding(adding === 'server' ? null : 'server') }, icon('plus', 14), t('add'))),
          settings.servers.length || adding === 'server' ? h('div', { className: 'th-table' },
            settings.servers.map((s) => h(ServerRow, { key: s.id, server: s, state })),
            adding === 'server' ? h('div', { className: 'th-form' }, h(ServerForm, { submitLabel: t('add'), onSaved: () => setAdding(null), onCancel: () => setAdding(null) })) : null)
            : h('p', { className: 'th-help' }, t('addServerFirst')),

          heading(t('projects'), 'project'),
          projects.length || adding === 'project' ? h('div', { className: 'th-table' },
            projects.map((p, index) => h(Fragment, { key: p.id },
              h('div', {
                className: 'th-tr',
                onDragOver: (e) => { if (drag) e.preventDefault(); },
                onDrop: (e) => { e.preventDefault(); if (drag && drag !== p.id) move(drag, index); setDrag(null); },
              },
              h('button', {
                type: 'button', className: 'th-grip', draggable: true, 'aria-label': t('reorder', { name: p.name }), title: t('reorder', { name: p.name }),
                onDragStart: (e) => { e.dataTransfer.setData('text/plain', p.id); setDrag(p.id); }, onDragEnd: () => setDrag(null),
                onKeyDown: (e) => {
                  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                  e.preventDefault();
                  move(p.id, index + (e.key === 'ArrowUp' ? -1 : 1));
                },
              }, icon('grip')),
              dot(p.color),
              h('div', { className: 'th-body' }, p.name, h('small', null,
                [p.repo, settings.servers.length > 1 && serverName(p.serverId), p.workspace || t('noDir')].filter(Boolean).join(' · '))),
              live(p.id)?.error ? h('span', { className: 'th-tag red' }, live(p.id).error) : null,
              h('button', {
                type: 'button', className: 'th-switch', role: 'switch', 'aria-checked': p.enabled !== false, 'aria-label': t('enabled', { name: p.name }),
                disabled: task.busy, onClick: () => task.run(() => store.save('/projects/save', { id: p.id, enabled: p.enabled === false })),
              }),
              h('button', { type: 'button', className: 'th-btn small', 'aria-expanded': editing === p.id, onClick: () => setEditing(editing === p.id ? null : p.id) }, t('edit'))),
              editing === p.id ? h(ProjectForm, { project: p, settings, workspaces, onClose: () => setEditing(null) }) : null,
              needsPrepare(p) ? h(PreparePanel, { project: p }) : null)),
            adding === 'project' ? h(ProjectForm, { settings, workspaces, onClose: () => setAdding(null) }) : null) : null,
          h('p', { className: 'th-help' }, t('removeNote')),

          heading(t('inbox')),
          h('div', { className: 'th-table' },
            h('div', { className: 'th-tr' }, icon('inbox'),
              h('div', { className: 'th-body' }, inbox ? inbox.repo : t('noInbox'), inbox ? h('small', null, serverName(inbox.serverId)) : null),
              h('button', { type: 'button', className: 'th-btn small', disabled: !settings.servers.length, onClick: () => setEditing(editing === INBOX ? null : INBOX) }, t(inbox ? 'change' : 'choose'))),
            editing === INBOX ? h(ProjectForm, { inbox: true, project: inbox, settings, workspaces, onClose: () => setEditing(null) }) : null,
            inbox && needsPrepare(inbox) ? h(PreparePanel, { project: inbox }) : null),

          heading(t('remindSection')),
          h('p', { className: 'th-help' }, t('remindHelp')),
          h('div', { className: 'th-actions' }, h('button', {
            type: 'button', className: 'th-btn small',
            onClick: () => store.toast(t(reminder.test())),
          }, icon('bell', 13), t('remindTest'))),

          h(DailySettings, { state }),

          heading(t('preferences')),
          h(Field, { label: t('timeZone'), help: h('small', null, t('zoneHelp')) }, h('select', {
            className: 'th-input', value: settings.preferences.timeZone ?? '', disabled: task.busy,
            onChange: (e) => task.run(() => store.save('/preferences', { timeZone: e.target.value || null })),
          }, h('option', { value: '' }, t('followSystem', { zone: settings.systemTimeZone })),
          h('optgroup', { label: t('commonZones') }, COMMON_ZONES.map((z) => h('option', { key: z, value: z }, z))),
          h('optgroup', { label: t('allZones') }, zones.current.filter((z) => !COMMON_ZONES.includes(z)).map((z) => h('option', { key: z, value: z }, z)))))));
      }

      // ------------------------------------------------------------ 根
      function Root({ embedded }) {
        const state = useStore();
        const [screen, setScreen] = useState('main');
        const [, setLocaleTick] = useState(0);
        const root = useRef(null);
        const menu = useMenu(root);
        useEffect(() => store.poll(PAGE_POLL), []);
        useEffect(() => ctx.locale.subscribe(() => setLocaleTick((n) => n + 1)), []);
        useEffect(() => { void store.loadSettings(); }, []);
        useEffect(() => { void store.loadLayout(); }, []);
        const { data, settings, onboarding } = state;
        // 从通知点进来时，先离开设置页。
        useEffect(() => { if (state.focus) setScreen('main'); }, [state.focus]);
        // 进了引导就走完（或主动结束），中途保存第一个项目不能把页面切走。
        const needsSetup = !embedded && data && !data.configured && settings;
        useEffect(() => { if (needsSetup && !onboarding) store.set({ onboarding: {} }); }, [needsSetup, onboarding]);
        const goSettings = () => { void store.loadSettings(); setScreen('settings'); };

        let body;
        if (embedded || screen === 'settings') {
          body = settings ? h(Settings, { state, onBack: embedded ? null : () => setScreen('main') })
            : state.settingsError ? h('div', { className: 'th-page' }, h('div', { className: 'th-banner error' }, h('span', null, state.settingsError),
              h('button', { type: 'button', className: 'th-btn small', onClick: () => store.loadSettings() }, t('retry'))),
              embedded ? null : h('button', { type: 'button', className: 'th-btn small', onClick: () => setScreen('main') }, t('back')))
              : h('div', { className: 'th-page' }, h('div', { className: 'th-skel' }));
        } else if (onboarding && settings) {
          // 先读到最新数据再离开引导，否则旧数据会让页面又回到引导。
          body = h(Onboarding, { state, onDone: async () => { await store.load(true); store.set({ onboarding: null }); } });
        } else if (data?.configured) {
          body = h(Workspace, { state, root, goSettings });
        } else {
          body = h('div', { className: 'th-page' }, h('div', { className: 'th-sheet' },
            state.stale ? h('div', { className: 'th-banner error', role: 'alert' }, icon('warn', 14), h('span', null, t('staleEmpty', { reason: state.error })),
              h('button', { type: 'button', className: 'th-btn small', onClick: () => store.load(true) }, t('retry')),
              h('button', { type: 'button', className: 'th-btn small', onClick: goSettings }, t('openSettings')))
              : [0, 1, 2].map((i) => h('div', { key: i, className: 'th-skel' }))));
        }

        const floating = embedded || screen !== 'main' || onboarding ? state.toast : null;
        return h(MenuContext.Provider, { value: Object.assign(menu.open.bind(null), { isOpen: menu.isOpen, close: menu.close }) },
          h('div', { className: `th${embedded ? ' embedded' : ''}`, ref: root }, h('style', null, css), body,
            floating ? h('div', { className: `th-float${floating.tone === 'error' ? ' error' : ''}`, role: 'status' }, h('span', null, floating.message)) : null,
            menu.element));
      }

      const Page = () => h(Root);
      const ConfigView = ({ view }) => (view === 'summary' ? t('configSummary') : h(Root, { embedded: true }));
      const PanelIcon = ({ size }) => icon('board', size);
      function Badge() {
        const state = useStore();
        useEffect(() => store.poll(BADGE_POLL), []);
        const count = state.data?.badge || 0;
        if (!count) return null;
        return h('span', {
          style: {
            minWidth: 16, height: 16, padding: '0 4px', borderRadius: 999, fontSize: 11, lineHeight: '16px',
            textAlign: 'center', display: 'inline-block',
            color: 'color-mix(in srgb, var(--dsw-alias-state-error-primary) 75%, var(--dsw-alias-label-primary))',
            background: 'color-mix(in srgb, var(--dsw-alias-state-error-primary) 14%, transparent)',
          },
        }, count);
      }

      return { Page, ConfigView, PanelIcon, Badge };
    }

    return {
      inject: ['slots', 'locale', 'uiWorkspace', 'layout'],
      _test: { createReminder, dueReminders, dueNotices, briefNotice, followSections, followNews, navCounts, repeatText, parseMarkdown, parseInline, mondayOf, addDays, daysBetween, format, sectionsFor, mergeBrief, laneOf, clampDetailWidth, messages: { zh, en } },
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, 'zh', zh));
        ctx.effect(() => ctx.locale.register(NS, 'en', en));
        const translate = ctx.locale.bind(NS);
        const t = (key, params) => format(translate(key), params);
        const store = createStore(t);
        ctx.effect(() => () => store.dispose());
        const reminder = createReminder(store, ctx, t);
        ctx.effect(() => reminder.start());
        const { Page, ConfigView, PanelIcon, Badge } = makeViews(store, ctx, t, reminder);
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL }, Page));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL, order: 5, label: () => t('title'),
        }, PanelIcon));
        ctx.slots.inject('sidebar.panellist.trailing', () => ctx.slots.register({
          name: 'sidebar.panellist.trailing', id: PANEL,
        }, Badge));
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config', key: NS,
        }, ConfigView));
      },
    };
  },
});
