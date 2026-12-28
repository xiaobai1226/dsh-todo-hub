window.__ModuleLoader__.load({
  id: 'dsh-task-board',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useSyncExternalStore } = React;

    const NS = 'dsh-task-board';
    const PANEL = 'task-board';
    const API = 'dsh-task-board/api';
    const PAGE_POLL = 60_000;
    const BADGE_POLL = 300_000;

    // ---------------------------------------------------------------- 文案
    const zh = {
      title: '推进台', today: '今天', plans: '方案', board: '看板', allProjects: '全部项目',
      refresh: '刷新', add: '记一条', cancel: '取消', save: '保存', close: '关闭', back: '返回方案',
      summary: '今天 {today} 件，逾期 {overdue} 件', allClear: '今天没有到期的事',
      overdue: '逾期', dueToday: '今天到期', doing: '进行中', upcoming: '接下来 7 天', review: '待验收',
      show: '展开', hide: '收起', askAi: '交给 AI', openGitea: '在 Gitea 打开', done: '完成', reopen: '重新打开',
      markDone: '标记完成', markUndone: '撤销完成', by_me: '你做', by_ai: 'AI 做', by_both: 'AI 起草',
      st_idea: '待评估', st_ready: '待办', st_: '待办', st_doing: '进行中', st_review: '待验收',
      st_blocked: '受阻', st_done: '已完成', st_wontdo: '不做',
      late: '晚 {n} 天', todayShort: '今天', tomorrow: '明天', noDue: '无日期', weekday: '周{w}',
      nextLine: '下一步：{title}', showMore: '展开其余 {n} 条', aiFailed: '没能交给 AI：{reason}', dismiss: '知道了',
      noProject: '没有可用的项目',
      daysLeft: '还剩 {n} 天', lastDay: '今天截止', expired: '已过期 {n} 天', progress: '{done} / {total}',
      next: '下一步', blockedCount: '受阻 {n}', overdueCount: '逾期 {n}', others: '未归入方案',
      showDone: '显示已完成', planGoal: '目标与口径', status: '状态', due: '截止日期', clearDue: '清除日期',
      comments: '备注', addNote: '补充一条备注或进展…', noBody: '（没有正文）', copy: '复制', copied: '已复制',
      newTitle: '要记什么？', project: '项目', loading: '读取中', retry: '重试',
      stale: '连不上 Gitea，显示的是 {time} 的数据，暂时不能修改。', staleEmpty: '读不到数据：{reason}',
      projectFailed: '{name} 读取失败：{reason}', conflict: '内容在别处改过了，已刷新', saved: '已保存',
      created: '已记下', failed: '没有保存：{reason}', emptyToday: '今天清空了', emptyTodayHint: '接下来的安排在「方案」里。',
      emptyPlans: '还没有方案', emptyPlansHint: '在任意会话里对 AI 说「把这个放进推进台」。',
      emptyColumn: '空', showAll: '显示全部 {n} 条', copyFailed: '复制失败',
      aiPrompt: '处理推进台待办 {repo}#{number}「{title}」（项目 {project}）。\n先用 project-tasks 读这条待办（--repo {repo} show {number}），按里面的步骤帮我推进：能由你做的直接准备好，需要我亲自做的告诉我怎么做。对外发布、发消息由我来。',
      weekdays: '日,一,二,三,四,五,六', dateLong: '{m}月{d}日 周{w}',
    };
    const en = {
      title: 'Task board', today: 'Today', plans: 'Plans', board: 'Board', allProjects: 'All projects',
      refresh: 'Refresh', add: 'Add', cancel: 'Cancel', save: 'Save', close: 'Close', back: 'Back to plans',
      summary: '{today} due today, {overdue} overdue', allClear: 'Nothing due today',
      overdue: 'Overdue', dueToday: 'Due today', doing: 'In progress', upcoming: 'Next 7 days', review: 'To review',
      show: 'Show', hide: 'Hide', askAi: 'Hand to AI', openGitea: 'Open in Gitea', done: 'Done', reopen: 'Reopen',
      markDone: 'Mark done', markUndone: 'Mark not done', by_me: 'You', by_ai: 'AI', by_both: 'AI drafts',
      st_idea: 'Idea', st_ready: 'To do', st_: 'To do', st_doing: 'In progress', st_review: 'To review',
      st_blocked: 'Blocked', st_done: 'Done', st_wontdo: 'Won’t do',
      late: '{n}d late', todayShort: 'Today', tomorrow: 'Tomorrow', noDue: 'No date', weekday: '{w}',
      nextLine: 'Next: {title}', showMore: 'Show {n} more', aiFailed: 'Could not hand to AI: {reason}', dismiss: 'Dismiss',
      noProject: 'No project available',
      daysLeft: '{n} days left', lastDay: 'Due today', expired: '{n} days past', progress: '{done} / {total}',
      next: 'Next', blockedCount: '{n} blocked', overdueCount: '{n} overdue', others: 'Not in a plan',
      showDone: 'Show completed', planGoal: 'Goals and messaging', status: 'Status', due: 'Due date', clearDue: 'Clear date',
      comments: 'Notes', addNote: 'Add a note or progress…', noBody: '(No description)', copy: 'Copy', copied: 'Copied',
      newTitle: 'What needs doing?', project: 'Project', loading: 'Loading', retry: 'Retry',
      stale: 'Gitea is unreachable. Showing data from {time}; editing is off.', staleEmpty: 'Cannot read data: {reason}',
      projectFailed: '{name} failed: {reason}', conflict: 'Changed elsewhere. Refreshed.', saved: 'Saved',
      created: 'Added', failed: 'Not saved: {reason}', emptyToday: 'All clear for today', emptyTodayHint: 'See Plans for what is next.',
      emptyPlans: 'No plans yet', emptyPlansHint: 'Tell the AI in any session to add it to the task board.',
      emptyColumn: 'Empty', showAll: 'Show all {n}', copyFailed: 'Copy failed',
      aiPrompt: 'Work on task board item {repo}#{number} "{title}" (project {project}).\nRead it with project-tasks (--repo {repo} show {number}) and move it forward: prepare what you can, and tell me how to do the parts only I can do. I will publish and send messages myself.',
      weekdays: 'Sun,Mon,Tue,Wed,Thu,Fri,Sat', dateLong: '{w} {m}/{d}',
    };

    function format(template, params) {
      return String(template).replace(/\{(\w+)\}/g, (all, key) => (params && key in params ? params[key] : all));
    }

    // ---------------------------------------------------------------- 纯函数
    const dayNumber = (iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
    const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);
    const weekdayOf = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();
    const shortDate = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

    function mondayOf(iso) {
      const day = dayNumber(iso) - ((weekdayOf(iso) + 6) % 7);
      return new Date(day * 86_400_000).toISOString().slice(0, 10);
    }

    function addDays(iso, n) {
      return new Date((dayNumber(iso) + n) * 86_400_000).toISOString().slice(0, 10);
    }

    /** 与 tasks.py 的 checklist() 同一套规则，勾选序号才能对上。 */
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

    function inline(text) {
      return parseInline(text).map((part, key) => {
        if (part.type === 'code') return h('code', { key }, part.text);
        if (part.type === 'strong') return h('strong', { key }, part.text);
        if (part.type === 'link') return h('a', { key, href: part.href, target: '_blank', rel: 'noreferrer' }, part.text);
        return part.text;
      });
    }

    // ---------------------------------------------------------------- 数据
    class ApiError extends Error {
      constructor(message, status) {
        super(message);
        this.status = status;
      }
    }

    async function api(path, body) {
      let response;
      try {
        response = await fetch(new URL(`${API}${path}`, document.baseURI), body === undefined ? undefined : {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        });
      } catch (error) {
        throw new ApiError(error.message, 0);
      }
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new ApiError(payload.error || `HTTP ${response.status}`, response.status);
      return payload;
    }

    function createStore() {
      let state = { data: null, fetchedAt: null, stale: false, error: null, loading: false, pending: {}, toast: null };
      const listeners = new Set();
      let timer = null;
      let toastTimer = null;
      let pollers = [];
      let running = null;
      let sequence = 0;
      const set = (patch) => {
        state = { ...state, ...patch };
        listeners.forEach((listener) => listener());
      };

      async function load(fresh) {
        if (running && !fresh) return running;
        set({ loading: true });
        // 只有最新一次读取能写状态，避免写操作之前发出的旧响应把页面弹回去。
        const id = ++sequence;
        const request = api(`/overview${fresh ? '?fresh=1' : ''}`)
          .then((result) => {
            if (id !== sequence) return;
            set({
              data: result.data ?? state.data, fetchedAt: result.fetchedAt ?? state.fetchedAt,
              stale: result.stale, error: result.error, loading: false,
            });
          })
          .catch((error) => {
            if (id === sequence) set({ stale: true, error: error.message, loading: false });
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

      function toast(message, tone) {
        clearTimeout(toastTimer);
        set({ toast: { message, tone } });
        // 错误要用户看到并关掉，其余几秒后消失。
        if (tone !== 'error') toastTimer = setTimeout(() => set({ toast: null }), tone === 'warn' ? 6000 : 4000);
      }

      const setPending = (key, value) => {
        const { [key]: _, ...rest } = state.pending;
        set({ pending: value ? { ...rest, [key]: value } : rest });
      };

      return {
        load,
        toast,
        dismiss: () => set({ toast: null }),
        /** 非写操作的防重复点击。 */
        async once(key, work) {
          if (state.pending[key]) return;
          setPending(key, { action: 'busy' });
          try {
            await work();
          } finally {
            setPending(key, null);
          }
        },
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
        /** 执行写操作；成功后重新读取，失败则撤掉进行中标记并说明原因。 */
        async run(key, body, t, message) {
          if (state.pending[key]) return false;
          setPending(key, body);
          let ok = false;
          try {
            await api('/action', body);
            ok = true;
            await load(true);
            toast(message ?? t('saved'), 'ok');
          } catch (error) {
            if (error.status === 409) {
              await load(true);
              toast(t('conflict'), 'warn');
            } else {
              toast(t('failed', { reason: error.message }), 'error');
              void load(true);
            }
          }
          setPending(key, null);
          return ok;
        },
        dispose() {
          clearInterval(timer);
          clearTimeout(toastTimer);
          pollers = [];
          listeners.clear();
        },
      };
    }

    // ---------------------------------------------------------------- 图标
    function icon(paths, size = 16) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      }, paths.map((d, key) => h('path', { key, d })));
    }
    const ICONS = {
      board: ['M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.500v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.500z', 'M8 9.5l1.5 1.5L12.5 8', 'M15 9.500h1', 'M8 15.500h8'],
      refresh: ['M20 12a8 8 0 1 1-2.6-5.9', 'M20 4v5h-5'],
      plus: ['M12 5v14', 'M5 12h14'],
      close: ['M6 6l12 12', 'M18 6L6 18'],
      check: ['M5 12.500l4.5 4.5L19 7.500'],
      spark: ['M12 4l1.8 5.2L19 11l-5.200 1.8L12 18l-1.800-5.200L5 11l5.200-1.800z'],
      left: ['M15 6l-6 6 6 6'],
      right: ['M9 6l6 6-6 6'],
      down: ['M6 9l6 6 6-6'],
      external: ['M14 5h5v5', 'M19 5l-8 8', 'M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4'],
    };

    // ---------------------------------------------------------------- 样式
    const css = `
.tb{--tb-bg:var(--dsw-alias-bg-base);--tb-card:var(--dsw-alias-bg-layer-1);--tb-line:var(--dsw-alias-border-l1);--tb-line2:var(--dsw-alias-border-l2);--tb-fg:var(--dsw-alias-label-primary);--tb-dim:color-mix(in srgb,var(--dsw-alias-label-secondary) 65%,var(--dsw-alias-label-primary));--tb-accent:var(--dsw-alias-brand-primary);--tb-red:var(--dsw-alias-state-error-primary);--tb-orange:var(--dsw-alias-state-warn-primary);--tb-green:var(--dsw-alias-state-success-primary);--tb-hover:color-mix(in srgb,var(--dsw-alias-label-primary) 5%,transparent);--tb-red-text:color-mix(in srgb,var(--dsw-alias-state-error-primary) 68%,var(--dsw-alias-label-primary));--tb-orange-text:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 55%,var(--dsw-alias-label-primary));--tb-check:color-mix(in srgb,var(--dsw-alias-state-success-primary) 70%,var(--dsw-alias-label-primary));--tb-panel:var(--dsw-alias-bg-layer-2);position:relative;display:flex;flex-direction:column;height:100%;min-height:0;min-width:0;background:var(--tb-bg);color:var(--tb-fg);font-size:14px;line-height:1.5;container-type:inline-size}
.tb *{box-sizing:border-box}
.tb button,.tb input,.tb select,.tb textarea{font:inherit;color:inherit}
.tb button{cursor:pointer;background:none;border:0;padding:0}
.tb button:disabled,.tb select:disabled,.tb input:disabled{cursor:default;opacity:.45}
.tb :focus-visible{outline:2px solid var(--tb-accent);outline-offset:1px}
.tb a{color:var(--tb-accent);text-decoration:none}
.tb a:hover{text-decoration:underline}
.tb-bg{flex:1;min-height:0;display:flex;flex-direction:column}
.tb-scroll{flex:1;min-height:0;overflow:auto;padding:0 24px 48px}
.tb-wrap{max-width:960px;margin:0 auto;width:100%}
.tb-wide .tb-wrap{max-width:none}
.tb-head{padding:28px 24px 0}
.tb-titlerow{display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap}
.tb-title{margin:0;font-size:22px;font-weight:600;line-height:1.3}
.tb-sub{color:var(--tb-dim);font-size:12px;margin-top:4px}
.tb-spacer{flex:1}
.tb-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.tb-input{height:32px;border:1px solid var(--tb-line2);border-radius:8px;background:var(--tb-card);padding:0 8px;min-width:0}
textarea.tb-input{height:auto;padding:8px;resize:vertical;width:100%}
.tb .tb-btn{height:32px;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--tb-line2);border-radius:8px;padding:0 12px;background:var(--tb-card);white-space:nowrap}
.tb .tb-btn:hover:not(:disabled){background:var(--tb-hover)}
.tb .tb-btn.primary{border-color:transparent;background:var(--dsw-alias-button-primary-fill,var(--tb-accent));color:var(--dsw-alias-label-primary-foreground,var(--tb-bg))}
.tb .tb-btn.primary:hover:not(:disabled){filter:brightness(1.08)}
.tb .tb-btn.icon{width:32px;padding:0}
.tb .tb-btn.small{height:26px;font-size:12px;padding:0 8px}
.tb-tabs{display:flex;gap:20px;margin-top:16px;border-bottom:1px solid var(--tb-line)}
.tb .tb-tab{padding:8px 0;color:var(--tb-dim);border-bottom:2px solid transparent;margin-bottom:-1px}
.tb .tb-tab[aria-selected=true]{color:var(--tb-fg);border-bottom-color:var(--tb-accent);font-weight:600}
.tb-section{margin-top:24px}
.tb-sectionhead{display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:12px;font-weight:600;color:var(--tb-dim)}
.tb-sectionhead h2{margin:0;font:inherit}
.tb-sectionhead.red{color:var(--tb-red-text)}
.tb-count{font-weight:400}
.tb-list{border:1px solid var(--tb-line2);border-radius:10px;background:var(--tb-card);overflow:hidden}
.tb-row{display:flex;align-items:center;gap:12px;padding:10px 12px;border-top:1px solid var(--tb-line);transition:background-color .15s}
.tb-row:first-child{border-top:0}
.tb-row:hover{background:var(--tb-hover)}
.tb-row.pending{opacity:.55}
.tb .tb-check{position:relative;flex:none;width:18px;height:18px;border-radius:50%;border:1.5px solid var(--tb-dim);display:inline-flex;align-items:center;justify-content:center;color:transparent;transition:background-color .15s,border-color .15s}
.tb .tb-check::before{content:'';position:absolute;inset:-6px}
.tb .tb-check:hover:not(:disabled){border-color:var(--tb-green);color:var(--tb-green)}
.tb .tb-check.on{background:var(--tb-check);border-color:var(--tb-check);color:var(--tb-bg)}
.tb .tb-main{flex:1;min-width:0;text-align:left;display:block}
.tb-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tb-row.closed .tb-name,.tb-closed{text-decoration:line-through;color:var(--tb-dim)}
.tb-meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;color:var(--tb-dim);font-size:12px;margin-top:2px}
.tb-chip{display:inline-flex;align-items:center;gap:4px;border-radius:999px;padding:0 8px;font-size:12px;border:1px solid var(--tb-line2);white-space:nowrap}
.tb-chip.red{color:var(--tb-red-text);border-color:color-mix(in srgb,var(--tb-red) 40%,transparent)}
.tb-chip.orange{color:var(--tb-orange-text);border-color:color-mix(in srgb,var(--tb-orange) 40%,transparent)}
.tb-mini{display:inline-flex;align-items:center;gap:6px}
.tb-bar{display:block;height:4px;border-radius:999px;background:var(--tb-line2);overflow:hidden}
.tb-bar>i{display:block;height:100%;background:var(--tb-accent);border-radius:999px;transition:width .15s}
.tb-mini .tb-bar{width:48px}
.tb-date{flex:none;font-size:12px;color:var(--tb-dim);white-space:nowrap;min-width:56px;text-align:right}
.tb-date.red{color:var(--tb-red-text)}
.tb .tb-ai{flex:none;opacity:0;transition:opacity .15s}
.tb-row:hover .tb-ai,.tb-row:focus-within .tb-ai{opacity:1}
.tb-plan{display:block;width:100%;text-align:left;border:1px solid var(--tb-line2)!important;border-radius:10px;background:var(--tb-card)!important;padding:16px!important;margin-top:12px;transition:border-color .15s}
.tb-plan:hover{border-color:var(--tb-line2)!important}
.tb-planhead{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
.tb-planname{font-size:16px;font-weight:600}
.tb-plan .tb-bar{margin:12px 0 8px;height:6px}
.tb-cols{display:grid;grid-template-columns:repeat(6,minmax(190px,1fr));gap:12px;margin-top:16px;overflow-x:auto;padding-bottom:8px;align-items:start}
.tb-col{border:1px solid var(--tb-line);border-radius:10px;background:var(--tb-hover);padding:8px;min-height:120px;transition:border-color .15s}
.tb-col.over{border-color:var(--tb-accent)}
.tb-card{position:relative;border:1px solid var(--tb-line2);border-radius:10px;background:var(--tb-bg);padding:8px 10px;margin-top:8px}
.tb-card[draggable=true]{cursor:grab}
.tb-card.pending{opacity:.55}
.tb-card .tb-name{white-space:normal}
.tb .tb-move{position:absolute;right:6px;bottom:6px;max-width:calc(100% - 12px);height:26px;font-size:12px;opacity:0;pointer-events:none;transition:opacity .15s}
.tb-card:hover .tb-move,.tb-card:focus-within .tb-move{opacity:1;pointer-events:auto}
.tb-scrim{position:absolute;inset:0;z-index:10;background:color-mix(in srgb,var(--dsw-alias-label-primary) 12%,transparent)}
.tb-drawer{position:absolute;top:0;right:0;bottom:0;width:min(520px,100%);background:var(--tb-panel,var(--tb-bg));border-left:1px solid var(--tb-line2);box-shadow:var(--dsw-elevation-panel,none);display:flex;flex-direction:column;z-index:20;animation:tb-in .15s ease-out}
@keyframes tb-in{from{transform:translateX(16px);opacity:0}to{transform:none;opacity:1}}
.tb-drawerhead{display:flex;align-items:center;gap:8px;padding:16px 20px 8px;color:var(--tb-dim);font-size:12px}
.tb-drawerbody{flex:1;min-height:0;overflow:auto;padding:0 20px 32px}
.tb-drawer h2{font-size:18px;margin:0 0 12px;line-height:1.4}
.tb-fields{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
.tb-md{overflow-wrap:anywhere;margin-top:16px}
.tb-md h3{font-size:14px;margin:20px 0 8px}
.tb-md p{margin:8px 0;white-space:pre-line}
.tb-md ul,.tb-md ol{margin:8px 0;padding-left:20px}
.tb-md ul.checks{list-style:none;padding-left:0}
.tb-md li{margin:6px 0}
.tb-md label{display:flex;gap:8px;align-items:flex-start;cursor:pointer}
.tb-md input[type=checkbox]{margin:4px 0 0;accent-color:var(--tb-green)}
.tb-md code{font-family:var(--dsw-font-family-mono,monospace);font-size:12px;background:var(--tb-hover);border-radius:4px;padding:1px 4px}
.tb-md blockquote{margin:8px 0;padding-left:12px;border-left:2px solid var(--tb-line2);color:var(--tb-dim);white-space:pre-line}
.tb-md hr{border:0;border-top:1px solid var(--tb-line);margin:16px 0}
.tb-md table{border-collapse:collapse;width:100%;margin:8px 0;font-size:12px}
.tb-md td,.tb-md th{border:1px solid var(--tb-line);padding:6px 8px;text-align:left;vertical-align:top}
.tb-code{position:relative;border:1px solid var(--tb-line2);border-radius:10px;background:var(--tb-hover);margin:8px 0}
.tb-code pre{margin:0;padding:36px 12px 12px;white-space:pre-wrap;font:inherit}
.tb .tb-copy{position:absolute;top:6px;right:6px}
.tb-comment{border-top:1px solid var(--tb-line);padding:8px 0;white-space:pre-wrap}
.tb-banner{margin-top:16px;border:1px solid color-mix(in srgb,var(--tb-orange) 45%,transparent);border-radius:10px;padding:8px 12px;display:flex;gap:12px;align-items:center;color:var(--tb-orange-text);font-size:12px}
.tb-empty{margin-top:48px;text-align:center;color:var(--tb-dim)}
.tb-empty strong{display:block;color:var(--tb-fg);font-size:16px;margin-bottom:4px}
.tb-skeleton{height:52px;border-radius:10px;background:var(--tb-hover);margin-top:12px;animation:tb-pulse 1.2s ease-in-out infinite}
@keyframes tb-pulse{50%{opacity:.4}}
.tb-toast{position:absolute;left:50%;bottom:20px;transform:translateX(-50%);z-index:30;border:1px solid var(--tb-line2);border-radius:10px;background:var(--tb-panel,var(--tb-card));box-shadow:var(--dsw-elevation-panel,none);padding:8px 16px;max-width:90%;width:max-content;font-size:13px;display:flex;gap:12px;align-items:center}
.tb-toast.error{color:var(--tb-red-text)}
.tb-toast.warn{color:var(--tb-orange-text)}
.tb-add{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;border:1px solid var(--tb-line2);border-radius:10px;background:var(--tb-card);padding:8px}
.tb-add .grow{flex:1;min-width:200px}
.tb-spin svg{animation:tb-rotate .8s linear infinite}
@keyframes tb-rotate{to{transform:rotate(360deg)}}
@container (max-width:640px){
.tb-head{padding:20px 16px 0}
.tb-scroll{padding:0 16px 40px}
.tb .tb-ai{opacity:1}
.tb .tb-ai span{display:none}
.tb-row{gap:8px}
.tb-date{min-width:0}
}
@media (hover:none){.tb .tb-ai{opacity:1}.tb .tb-move{position:static;width:100%;margin-top:8px;opacity:1;pointer-events:auto}}
@media (prefers-reduced-motion:reduce){.tb *{animation:none!important;transition:none!important}}
`;

    // ---------------------------------------------------------------- 组件
    function makeViews(store, ctx, t) {
      const useStore = () => useSyncExternalStore(store.subscribe, store.getSnapshot);

      const weekdayName = (iso) => t('weekdays').split(',')[weekdayOf(iso)];

      function dueLabel(task, today) {
        if (!task.due) return { text: '', red: false };
        if (task.state !== 'open') return { text: shortDate(task.due), red: false };
        const diff = daysBetween(today, task.due);
        if (diff < 0) return { text: t('late', { n: -diff }), red: true };
        if (diff === 0) return { text: t('todayShort'), red: false };
        if (diff === 1) return { text: t('tomorrow'), red: false };
        return { text: `${shortDate(task.due)} ${t('weekday', { w: weekdayName(task.due) })}`, red: false };
      }

      /** 刚建的工作区要等前端收到后才能开会话。 */
      async function waitForWorkspace(id) {
        const list = ctx.get('workspaces')?.list;
        for (let i = 0; list && i < 30; i += 1) {
          if (list.getSnapshot().items.some((item) => item.workspaceId === id)) return;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }

      /**
       * startSession 自己会切到会话页。之后不能再调用 selectPanel，否则会取消这次导航。
       */
      function handToAi(task) {
        return store.once(`ai:${task.key}`, async () => {
          try {
            const { workspaceId } = await api('/workspace', { repo: task.repo });
            await waitForWorkspace(workspaceId);
            ctx.uiWorkspace.startSession(workspaceId, {
              prompt: t('aiPrompt', task), whenDraftExists: 'append',
            });
          } catch (error) {
            store.toast(t('aiFailed', { reason: error.message }), 'error');
          }
        });
      }

      function toggleDone(task) {
        const done = task.state === 'open';
        return store.run(task.key, {
          action: done ? 'done' : 'reopen', repo: task.repo, number: task.number, ifUpdated: task.updated,
        }, t);
      }

      function CheckButton({ task, state }) {
        const pending = state.pending[task.key];
        const on = pending?.action === 'done' || (task.state !== 'open' && pending?.action !== 'reopen');
        return h('button', {
          type: 'button', className: `tb-check${on ? ' on' : ''}`, disabled: state.stale || !!pending,
          'aria-pressed': on, 'aria-label': `${t(on ? 'markUndone' : 'markDone')}：${task.title}`,
          title: t(on ? 'markUndone' : 'markDone'), onClick: () => toggleDone(task),
        }, icon(ICONS.check, 12));
      }

      function Meta({ task, showPlan }) {
        const { done, total } = task.checklist;
        return h('span', { className: 'tb-meta' },
          h('span', null, task.project),
          showPlan && task.plan ? h('span', null, task.plan.title) : null,
          task.by ? h('span', null, t(`by_${task.by}`)) : null,
          task.status === 'blocked' ? h('span', { className: 'tb-chip orange' }, t('st_blocked')) : null,
          ['review', 'doing', 'idea'].includes(task.status)
            ? h('span', { className: 'tb-chip' }, t(`st_${task.status}`)) : null,
          total ? h('span', { className: 'tb-mini' },
            h('span', { className: 'tb-bar', 'aria-hidden': true }, h('i', { style: { width: `${(done / total) * 100}%` } })),
            `${done}/${total}`) : null);
      }

      function Row({ task, state, onOpen, showPlan }) {
        const asking = !!state.pending[`ai:${task.key}`];
        const due = dueLabel(task, state.data.today);
        return h('div', { className: `tb-row${state.pending[task.key] ? ' pending' : ''}${task.state === 'open' ? '' : ' closed'}` },
          h(CheckButton, { task, state }),
          h('button', { type: 'button', className: 'tb-main', onClick: () => onOpen(task.key) },
            h('span', { className: 'tb-name' }, task.title),
            h(Meta, { task, showPlan })),
          task.state === 'open' ? h('button', {
            type: 'button', className: 'tb-btn small tb-ai', disabled: asking, onClick: () => handToAi(task),
            'aria-label': `${t('askAi')}：${task.title}`,
          }, icon(ICONS.spark, 13), h('span', null, t('askAi'))) : null,
          h('span', { className: `tb-date${due.red ? ' red' : ''}` }, due.text));
      }

      function Section({ title, tone, tasks, state, onOpen, collapsible, preview, showPlan }) {
        const [open, setOpen] = useState(!collapsible && !preview);
        if (!tasks.length) return null;
        const shown = open ? tasks : tasks.slice(0, preview || 0);
        const foldable = collapsible || (preview && tasks.length > preview);
        return h('section', { className: 'tb-section' },
          h('div', { className: `tb-sectionhead${tone ? ` ${tone}` : ''}` },
            h('h2', null, title), h('span', { className: 'tb-count' }, tasks.length),
            foldable ? h('button', { type: 'button', className: 'tb-btn small', 'aria-expanded': open, onClick: () => setOpen(!open) },
              open ? t('hide') : preview ? t('showMore', { n: tasks.length - preview }) : t('show')) : null),
          shown.length ? h('div', { className: 'tb-list' },
            shown.map((task) => h(Row, { key: task.key, task, state, onOpen, showPlan }))) : null);
      }

      function Empty({ title, hint }) {
        return h('div', { className: 'tb-empty' }, h('strong', null, title), hint);
      }

      function TodayView({ state, filter, onOpen }) {
        const byKey = new Map(state.data.tasks.map((task) => [task.key, task]));
        const pick = (name) => (state.data.buckets[name] || []).map((key) => byKey.get(key)).filter(filter);
        const groups = [['overdue', 'overdue', 'red'], ['today', 'dueToday'], ['doing', 'doing'],
          ['upcoming', 'upcoming'], ['review', 'review']];
        const sections = groups.map(([name, label, tone]) => ({ name, label, tone, tasks: pick(name) }));
        const urgent = sections.slice(0, 2).some((s) => s.tasks.length);
        return h(React.Fragment, null,
          urgent ? null : h(Empty, { title: t('emptyToday'), hint: t('emptyTodayHint') }),
          sections.map((s) => h(Section, {
            key: s.name, title: t(s.label), tone: s.tone, tasks: s.tasks, state, onOpen, showPlan: false,
            preview: s.name === 'review' ? 3 : 0,
          })));
      }

      function planTime(plan) {
        if (plan.days_left === null) return '';
        if (plan.days_left > 0) return t('daysLeft', { n: plan.days_left });
        return plan.days_left === 0 ? t('lastDay') : t('expired', { n: -plan.days_left });
      }

      function PlanSummary({ plan }) {
        return h(React.Fragment, null,
          h('span', { className: 'tb-planhead' },
            h('span', { className: 'tb-planname' }, plan.title),
            h('span', { className: 'tb-meta' }, plan.project),
            h('span', { className: 'tb-spacer' }),
            h('span', { className: 'tb-meta' }, planTime(plan))),
          h('span', {
            className: 'tb-bar', role: 'progressbar', 'aria-label': plan.title,
            'aria-valuemin': 0, 'aria-valuemax': plan.total, 'aria-valuenow': plan.done,
          }, h('i', { style: { width: `${plan.total ? (plan.done / plan.total) * 100 : 0}%` } })),
          h('span', { className: 'tb-meta' },
            h('span', null, t('progress', plan)),
            plan.next ? h('span', null, `${t('nextLine', { title: plan.next.title })}${plan.next.due ? ` · ${shortDate(plan.next.due)}` : ''}`) : null,
            h('span', { className: 'tb-spacer' }),
            plan.overdue ? h('span', { className: 'tb-chip red' }, t('overdueCount', { n: plan.overdue })) : null,
            plan.blocked ? h('span', { className: 'tb-chip orange' }, t('blockedCount', { n: plan.blocked })) : null));
      }

      function PlansView({ state, filter, projectFilter, onOpen, onPlan }) {
        const plans = state.data.plans.filter((p) => p.state === 'open' && (!projectFilter || p.repo === projectFilter));
        const loose = state.data.tasks.filter((task) => filter(task) && task.state === 'open' && !task.plan);
        return h(React.Fragment, null,
          plans.length ? null : h(Empty, { title: t('emptyPlans'), hint: t('emptyPlansHint') }),
          plans.map((plan) => h('button', {
            key: `${plan.repo}/${plan.id}`, type: 'button', className: 'tb-plan',
            onClick: () => onPlan(`${plan.repo}/${plan.id}`),
          }, h(PlanSummary, { plan }))),
          h(Section, { title: t('others'), tasks: loose, state, onOpen, collapsible: true }));
      }

      function PlanDetail({ state, plan, onOpen, onBack }) {
        const [showDone, setShowDone] = useState(false);
        const tasks = state.data.tasks.filter((task) => task.repo === plan.repo && task.plan?.id === plan.id
          && task.status !== 'wontdo' && (showDone || task.state === 'open'));
        const groups = new Map();
        for (const task of tasks) {
          const week = task.due ? mondayOf(task.due) : '';
          if (!groups.has(week)) groups.set(week, []);
          groups.get(week).push(task);
        }
        const label = (week) => (week ? `${shortDate(week)} – ${shortDate(addDays(week, 6))}` : t('noDue'));
        return h(React.Fragment, null,
          h('div', { className: 'tb-section tb-tools' },
            h('button', { type: 'button', className: 'tb-btn small', onClick: onBack }, icon(ICONS.left, 13), t('back')),
            h('span', { className: 'tb-spacer' }),
            h('label', { className: 'tb-meta' },
              h('input', { type: 'checkbox', checked: showDone, onChange: (e) => setShowDone(e.target.checked) }), t('showDone'))),
          h('div', { className: 'tb-plan' }, h(PlanSummary, { plan })),
          plan.description ? h(PlanDescription, { text: plan.description }) : null,
          [...groups.keys()].sort((a, b) => (a || '9').localeCompare(b || '9')).map((week) => h(Section, {
            key: week || 'none', title: label(week), tasks: groups.get(week), state, onOpen,
          })));
      }

      function PlanDescription({ text }) {
        const [open, setOpen] = useState(false);
        return h('section', { className: 'tb-section' },
          h('button', { type: 'button', className: 'tb-btn small', 'aria-expanded': open, onClick: () => setOpen(!open) },
            icon(open ? ICONS.down : ICONS.right, 13), t('planGoal')),
          open ? h(Markdown, { source: text }) : null);
      }

      const COLUMNS = [
        { id: 'idea', label: 'st_idea', has: (x) => x.status === 'idea' },
        { id: 'ready', label: 'st_ready', has: (x) => x.state === 'open' && ['', 'ready'].includes(x.status) },
        { id: 'doing', label: 'st_doing', has: (x) => x.status === 'doing' },
        { id: 'review', label: 'st_review', has: (x) => x.status === 'review' },
        { id: 'blocked', label: 'st_blocked', has: (x) => x.status === 'blocked' },
        { id: 'done', label: 'st_done', has: (x) => x.status === 'done' },
      ];

      /** 看板拖动或下拉只改状态，不会让 AI 开工。 */
      function moveTo(task, column) {
        const base = { repo: task.repo, number: task.number, ifUpdated: task.updated };
        if (column === 'done') return store.run(task.key, { ...base, action: 'done' }, t);
        if (task.state !== 'open') return store.run(task.key, { ...base, action: 'reopen', status: column }, t);
        return store.run(task.key, { ...base, action: 'status', status: column }, t);
      }

      function Card({ task, state, column, onOpen }) {
        const due = dueLabel(task, state.data.today);
        const locked = state.stale || !!state.pending[task.key];
        return h('div', {
          className: `tb-card${state.pending[task.key] ? ' pending' : ''}`, draggable: !locked,
          onDragStart: (e) => e.dataTransfer.setData('text/plain', task.key),
        },
          h('button', { type: 'button', className: 'tb-main', onClick: () => onOpen(task.key) },
            h('span', { className: 'tb-name' }, task.title),
            h(Meta, { task }),
            due.text ? h('span', { className: `tb-meta${due.red ? ' tb-date red' : ''}` }, due.text) : null),
          h('select', {
            className: 'tb-input tb-move', disabled: locked,
            value: (state.pending[task.key]?.action === 'done' ? 'done' : state.pending[task.key]?.status) || column,
            'aria-label': `${t('status')}：${task.title}`, onChange: (e) => moveTo(task, e.target.value),
          }, COLUMNS.map((c) => h('option', { key: c.id, value: c.id }, t(c.label)))));
      }

      function Column({ column, tasks, state, onOpen }) {
        const [over, setOver] = useState(false);
        const [all, setAll] = useState(false);
        const shown = all ? tasks : tasks.slice(0, 30);
        return h('section', {
          className: `tb-col${over ? ' over' : ''}`, 'aria-label': t(column.label),
          onDragOver: (e) => { e.preventDefault(); setOver(true); },
          onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); },
          onDrop: (e) => {
            e.preventDefault();
            setOver(false);
            const task = state.data.tasks.find((x) => x.key === e.dataTransfer.getData('text/plain'));
            if (task && !state.stale && !column.has(task)) moveTo(task, column.id);
          },
        },
          h('div', { className: 'tb-sectionhead' }, h('span', null, t(column.label)), h('span', { className: 'tb-count' }, tasks.length)),
          shown.map((task) => h(Card, { key: task.key, task, state, column: column.id, onOpen })),
          tasks.length ? null : h('div', { className: 'tb-meta' }, t('emptyColumn')),
          shown.length < tasks.length
            ? h('button', { type: 'button', className: 'tb-btn small tb-section', onClick: () => setAll(true) }, t('showAll', { n: tasks.length }))
            : null);
      }

      function BoardView({ state, filter, onOpen }) {
        const tasks = state.data.tasks.filter(filter);
        return h('div', { className: 'tb-cols' }, COLUMNS.map((column) => {
          let list = tasks.filter(column.has);
          if (column.id === 'done') list = [...list].sort((a, b) => (b.closed || '').localeCompare(a.closed || ''));
          return h(Column, { key: column.id, column, tasks: list, state, onOpen });
        }));
      }

      function CopyButton({ value }) {
        const [copied, setCopied] = useState(false);
        return h('button', {
          type: 'button', className: 'tb-btn small tb-copy',
          onClick: async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch {
              store.toast(t('copyFailed'), 'error');
            }
          },
        }, t(copied ? 'copied' : 'copy'));
      }

      function Markdown({ source, onCheck, disabled, checks: pending }) {
        return h('div', { className: 'tb-md' }, parseMarkdown(source).map((block, key) => {
          if (block.type === 'heading') return h('h3', { key }, inline(block.text));
          if (block.type === 'paragraph') return h('p', { key }, inline(block.text));
          if (block.type === 'quote') return h('blockquote', { key }, inline(block.text));
          if (block.type === 'rule') return h('hr', { key });
          if (block.type === 'code') {
            return h('div', { key, className: 'tb-code' }, h(CopyButton, { value: block.text }), h('pre', null, block.text));
          }
          if (block.type === 'table') {
            return h('table', { key }, h('tbody', null, block.rows.map((row, r) => h('tr', { key: r },
              row.map((cell, c) => h(r === 0 ? 'th' : 'td', { key: c }, inline(cell)))))));
          }
          const checks = block.items.every((item) => item.index !== undefined);
          return h(block.ordered ? 'ol' : 'ul', { key, className: checks ? 'checks' : undefined },
            block.items.map((item, n) => {
              if (item.index === undefined) return h('li', { key: n }, inline(item.text));
              const checked = pending?.[item.index] ?? item.checked;
              return h('li', { key: n }, h('label', null,
                h('input', {
                  type: 'checkbox', checked, disabled: disabled || !onCheck,
                  onChange: (e) => onCheck?.(item, e.target.checked),
                }),
                h('span', { className: checked ? 'tb-closed' : undefined }, inline(item.text))));
            }));
        }));
      }

      function Drawer({ task, state, onClose }) {
        const [detail, setDetail] = useState(null);
        const [error, setError] = useState(null);
        const [note, setNote] = useState('');
        const [checks, setChecks] = useState({});
        const [attempt, setAttempt] = useState(0);
        const ref = useRef(null);
        useEffect(() => {
          let live = true;
          setError(null);
          api(`/task?repo=${encodeURIComponent(task.repo)}&number=${task.number}`)
            .then((result) => {
              if (!live) return;
              setDetail(result);
              setChecks({});
            })
            .catch((e) => live && setError(e.message));
          return () => { live = false; };
        }, [task.key, task.updated, attempt]);
        useEffect(() => {
          const onKey = (e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            onClose();
          };
          document.addEventListener('keydown', onKey);
          return () => document.removeEventListener('keydown', onKey);
        }, []);
        useEffect(() => {
          const previous = document.activeElement;
          ref.current?.focus();
          return () => previous?.focus?.();
        }, []);
        const pending = !!state.pending[task.key];
        const locked = state.stale || pending;
        const base = { repo: task.repo, number: task.number };
        const open = task.state === 'open';
        const writing = state.pending[task.key];
        const status = writing?.action === 'status' ? writing.status : task.status || 'ready';
        const due = writing?.action === 'due' ? writing.due : task.due;
        const toggle = async (item, checked) => {
          setChecks((current) => ({ ...current, [item.index]: checked }));
          const ok = await store.run(task.key, { ...base, action: 'check', index: item.index, checked, expect: item.text }, t);
          if (!ok) setChecks(({ [item.index]: _, ...rest }) => rest);
        };
        return h('aside', { className: 'tb-drawer', role: 'dialog', 'aria-modal': true, 'aria-label': task.title },
          h('div', { className: 'tb-drawerhead' },
            h('span', null, `${task.project} · #${task.number}${task.plan ? ` · ${task.plan.title}` : ''}`),
            h('span', { className: 'tb-spacer' }),
            h('button', { type: 'button', ref, className: 'tb-btn icon', 'aria-label': t('close'), onClick: onClose }, icon(ICONS.close))),
          h('div', { className: 'tb-drawerbody' },
            h('h2', null, task.title),
            h('div', { className: 'tb-fields' },
              open ? h('select', {
                className: 'tb-input', value: status, disabled: locked, 'aria-label': t('status'),
                onChange: (e) => store.run(task.key, { ...base, action: 'status', status: e.target.value, ifUpdated: task.updated }, t),
              }, ['idea', 'ready', 'doing', 'review', 'blocked'].map((s) => h('option', { key: s, value: s }, t(`st_${s}`))))
                : h('span', { className: 'tb-chip' }, t(`st_${task.status}`)),
              h('input', {
                type: 'date', className: 'tb-input', value: due || '', disabled: locked || !open, 'aria-label': t('due'),
                onChange: (e) => store.run(task.key, { ...base, action: 'due', due: e.target.value || null, ifUpdated: task.updated }, t),
              }),
              task.by ? h('span', { className: 'tb-chip' }, t(`by_${task.by}`)) : null),
            h('div', { className: 'tb-fields' },
              open ? h('button', { type: 'button', className: 'tb-btn primary', disabled: !!state.pending[`ai:${task.key}`], onClick: () => handToAi(task) }, icon(ICONS.spark, 14), t('askAi')) : null,
              h('button', { type: 'button', className: 'tb-btn', disabled: locked, onClick: () => toggleDone(task) }, t(open ? 'done' : 'reopen')),
              task.url ? h('a', { className: 'tb-btn', href: task.url, target: '_blank', rel: 'noreferrer' }, icon(ICONS.external, 13), t('openGitea')) : null),
            error ? h('div', { className: 'tb-banner', role: 'alert' }, h('span', null, error), h('span', { className: 'tb-spacer' }),
              h('button', { type: 'button', className: 'tb-btn small', onClick: () => setAttempt(attempt + 1) }, t('retry')))
              : !detail ? h('div', { className: 'tb-skeleton', 'aria-label': t('loading') })
                : h(React.Fragment, null,
                  detail.body ? h(Markdown, {
                    source: detail.body, disabled: locked, checks, onCheck: toggle,
                  }) : h('p', { className: 'tb-meta' }, t('noBody')),
                  h('div', { className: 'tb-section' },
                    h('div', { className: 'tb-sectionhead' }, t('comments')),
                    detail.comments.map((comment, key) => h('div', { key, className: 'tb-comment' },
                      h('div', { className: 'tb-meta' }, (comment.created || '').slice(0, 16).replace('T', ' ')),
                      comment.body)),
                    h('textarea', {
                      className: 'tb-input', rows: 3, placeholder: t('addNote'), 'aria-label': t('addNote'),
                      value: note, disabled: locked, onChange: (e) => setNote(e.target.value),
                    }),
                    h('div', { className: 'tb-fields' }, h('button', {
                      type: 'button', className: 'tb-btn', disabled: locked || !note.trim(),
                      onClick: async () => {
                        if (await store.run(task.key, { ...base, action: 'note', text: note }, t)) setNote('');
                      },
                    }, t('save')))))));
      }

      function AddForm({ state, projectFilter, onDone }) {
        const projects = state.data.projects.filter((p) => !p.error);
        const [title, setTitle] = useState('');
        const [chosen, setRepo] = useState(projectFilter);
        // 选中的项目读取失败时退回第一个可用项目，保证看到的和提交的一致。
        const repo = projects.some((p) => p.repo === chosen) ? chosen : projects[0]?.repo || '';
        const [due, setDue] = useState('');
        const busy = !!state.pending.create;
        return h('form', {
          className: 'tb-add',
          onKeyDown: (e) => { if (e.key === 'Escape') onDone(); },
          onSubmit: async (e) => {
            e.preventDefault();
            if (!title.trim() || !repo) return;
            const body = { action: 'create', repo, title };
            if (due) body.due = due;
            if (await store.run('create', body, t, t('created'))) onDone();
          },
        },
          h('input', { className: 'tb-input grow', autoFocus: true, maxLength: 200, placeholder: t('newTitle'), 'aria-label': t('newTitle'), value: title, onChange: (e) => setTitle(e.target.value) }),
          h('select', { className: 'tb-input', 'aria-label': t('project'), value: repo, onChange: (e) => setRepo(e.target.value) },
            projects.map((p) => h('option', { key: p.repo, value: p.repo }, p.name))),
          h('input', { type: 'date', className: 'tb-input', 'aria-label': t('due'), value: due, onChange: (e) => setDue(e.target.value) }),
          h('button', { type: 'submit', className: 'tb-btn primary', disabled: busy || state.stale || !title.trim() || !repo, title: repo ? undefined : t('noProject') }, t('save')),
          h('button', { type: 'button', className: 'tb-btn', onClick: onDone }, t('cancel')));
      }

      function Page() {
        const state = useStore();
        const [, setLocaleTick] = useState(0);
        const [tab, setTab] = useState('today');
        const [project, setProject] = useState('');
        const [openKey, setOpenKey] = useState(null);
        const [planKey, setPlanKey] = useState(null);
        const [adding, setAdding] = useState(false);
        const background = useRef(null);
        useEffect(() => store.poll(PAGE_POLL), []);
        useEffect(() => ctx.locale.subscribe(() => setLocaleTick((n) => n + 1)), []);
        const { data } = state;
        const filter = (task) => !!task && (!project || task.repo === project);
        const task = openKey && data ? data.tasks.find((x) => x.key === openKey) : null;
        const plan = planKey && data ? data.plans.find((p) => `${p.repo}/${p.id}` === planKey) : null;

        let subtitle = t('loading');
        if (data) {
          const byKey = new Map(data.tasks.map((x) => [x.key, x]));
          const count = (name) => data.buckets[name].filter((key) => filter(byKey.get(key))).length;
          const overdue = count('overdue');
          const today = count('today');
          const date = t('dateLong', {
            m: Number(data.today.slice(5, 7)), d: Number(data.today.slice(8, 10)), w: weekdayName(data.today),
          });
          subtitle = `${date} · ${overdue + today ? t('summary', { overdue, today }) : t('allClear')}`;
        }
        const time = state.fetchedAt ? new Date(state.fetchedAt).toLocaleString() : '';
        useEffect(() => {
          if (background.current) background.current.inert = !!task;
        }, [!!task]);
        const tabs = ['today', 'plans', 'board'];
        const selectTab = (id) => { setTab(id); setPlanKey(null); };
        const onTabKey = (e) => {
          const index = tabs.indexOf(tab);
          const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 }[e.key];
          if (next === undefined) return;
          e.preventDefault();
          const id = tabs[(next + tabs.length) % tabs.length];
          selectTab(id);
          e.currentTarget.querySelector(`#tb-tab-${id}`)?.focus();
        };

        return h('div', { className: `tb${tab === 'board' ? ' tb-wide' : ''}` },
          h('style', null, css),
          h('div', { className: 'tb-bg', ref: background },
          h('header', { className: 'tb-head' }, h('div', { className: 'tb-wrap' },
            h('div', { className: 'tb-titlerow' },
              h('div', null, h('h1', { className: 'tb-title' }, t('title')), h('div', { className: 'tb-sub' }, subtitle)),
              h('span', { className: 'tb-spacer' }),
              h('div', { className: 'tb-tools' },
                h('select', { className: 'tb-input', 'aria-label': t('project'), value: project, onChange: (e) => { setProject(e.target.value); setPlanKey(null); } },
                  h('option', { value: '' }, t('allProjects')),
                  (data?.projects || []).map((p) => h('option', { key: p.repo, value: p.repo }, p.name))),
                h('button', { type: 'button', className: `tb-btn icon${state.loading ? ' tb-spin' : ''}`, 'aria-label': t('refresh'), title: t('refresh'), disabled: state.loading, onClick: () => store.load(true) }, icon(ICONS.refresh)),
                h('button', { type: 'button', className: 'tb-btn primary', disabled: !data || state.stale, onClick: () => setAdding(!adding) }, icon(ICONS.plus, 14), t('add')))),
            h('div', { className: 'tb-tabs', role: 'tablist', onKeyDown: onTabKey }, tabs.map((id) => h('button', {
              key: id, id: `tb-tab-${id}`, type: 'button', role: 'tab', className: 'tb-tab', 'aria-selected': tab === id,
              'aria-controls': 'tb-panel', tabIndex: tab === id ? 0 : -1, onClick: () => selectTab(id),
            }, t(id)))))),
          h('div', { className: 'tb-scroll', id: 'tb-panel', role: 'tabpanel', 'aria-labelledby': `tb-tab-${tab}` }, h('div', { className: 'tb-wrap' },
            state.stale ? h('div', { className: 'tb-banner', role: 'status' },
              h('span', null, data ? t('stale', { time }) : t('staleEmpty', { reason: state.error })),
              h('span', { className: 'tb-spacer' }),
              h('button', { type: 'button', className: 'tb-btn small', onClick: () => store.load(true) }, t('retry'))) : null,
            (data?.projects || []).filter((p) => p.error).map((p) => h('div', { key: p.repo, className: 'tb-banner', role: 'status' },
              t('projectFailed', { name: p.name, reason: p.error }))),
            adding && data ? h(AddForm, { state, projectFilter: project, onDone: () => setAdding(false) }) : null,
            !data ? (state.stale ? null : [0, 1, 2].map((i) => h('div', { key: i, className: 'tb-skeleton' })))
              : tab === 'today' ? h(TodayView, { state, filter, onOpen: setOpenKey })
                : tab === 'board' ? h(BoardView, { state, filter, onOpen: setOpenKey })
                  : plan ? h(PlanDetail, { state, plan, onOpen: setOpenKey, onBack: () => setPlanKey(null) })
                    : h(PlansView, { state, filter, projectFilter: project, onOpen: setOpenKey, onPlan: setPlanKey })))),
          task ? h('div', { className: 'tb-scrim', onClick: () => setOpenKey(null) }) : null,
          task ? h(Drawer, { key: task.key, task, state, onClose: () => setOpenKey(null) }) : null,
          state.toast ? h('div', { className: `tb-toast ${state.toast.tone}`, role: state.toast.tone === 'error' ? 'alert' : 'status' },
            h('span', null, state.toast.message),
            state.toast.tone === 'error' ? h('button', { type: 'button', className: 'tb-btn small', onClick: () => store.dismiss() }, t('dismiss')) : null) : null);
      }

      function PanelIcon({ size }) {
        return icon(ICONS.board, size);
      }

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

      return { Page, PanelIcon, Badge };
    }

    return {
      inject: ['slots', 'locale', 'uiWorkspace'],
      _test: { parseMarkdown, parseInline, mondayOf, addDays, daysBetween, format },
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, 'zh', zh));
        ctx.effect(() => ctx.locale.register(NS, 'en', en));
        const translate = ctx.locale.bind(NS);
        const t = (key, params) => format(translate(key), params);
        const store = createStore();
        ctx.effect(() => () => store.dispose());
        const { Page, PanelIcon, Badge } = makeViews(store, ctx, t);
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL }, Page));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL, order: 5, label: () => t('title'),
        }, PanelIcon));
        ctx.slots.inject('sidebar.panellist.trailing', () => ctx.slots.register({
          name: 'sidebar.panellist.trailing', id: PANEL,
        }, Badge));
      },
    };
  },
});
