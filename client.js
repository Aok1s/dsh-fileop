/**
 * dsh-file-context-menu — client half（对话内文件右键菜单）。
 *
 * 对话里的文件之前只能左键进 DSH 预览，想用系统程序打开就得自己复制路径。
 * 这半边在 document 上挂一个 contextmenu 监听：命中聊天区里带路径的
 * 文件元素（交付卡片、内联文件提及、纯文本路径）时，接管右键并弹出
 * 一个小菜单，提供「打开」与「打开文件位置」两项。
 *
 * 真正执行动作的是宿主内置的 desktopFiles Remote（ctx.remote.desktopFiles.open）。
 * 注意：DSH 0.2.3-alpha.3 起原生文件操作移出 session 命名空间，旧的
 * ctx.remote.session.openWorkspacePath 已经不存在，调它只会抛 TypeError。
 *   - 只传 path = 用系统默认关联程序打开；
 *   - action: 'reveal' = 在资源管理器里定位并选中该文件。
 * 返回 RemoteResult：{ ok: true, value: { opened: true } } 或 { ok: false, error }。
 * 客户端只负责把相对路径按当前会话 cwd 补成绝对路径。
 *
 * 约定：这里不能用 JSX，也不能 import Harness 的客户端包；factory 只拿得到
 * 运行时的 require（本插件用不到 react）。
 */
window.__ModuleLoader__.load({
  id: 'dsh-file-context-menu',
  factory(require) {
    const NS = 'dsh-file-context-menu';
    const ROUTE = '/dsh-file-context-menu';
    const MENU_ATTR = 'data-dfcm-menu';
    const TOAST_ATTR = 'data-dfcm-toast';
    const STYLE_ID = 'dsh-file-context-menu-style';
    const TIP_KEY = 'dsh-file-context-menu.tip.v1';

    /** 界面文案；locale 注册失败时退回中文。 */
    const zh = {
      open: '打开',
      reveal: '打开文件位置',
      opening: '正在打开…',
      revealing: '正在定位…',
      openFailed: '打开失败：文件可能已被移动，或系统没有关联的应用',
      revealFailed: '定位失败：文件可能已被移动',
      openUnavailable: '打开失败：文件不存在，或不在主机可访问的路径里',
      revealUnavailable: '定位失败：文件不存在，或不在主机可访问的路径里',
      openSystemFailed: '打开失败：系统没能启动关联的应用',
      revealSystemFailed: '定位失败：系统没能打开文件管理器',
      cancelled: '操作已取消',
      tip: '对话里的文件可以右键：打开 / 打开文件位置',
    };
    const en = {
      open: 'Open',
      reveal: 'Show in folder',
      opening: 'Opening…',
      revealing: 'Locating…',
      openFailed: 'Could not open: the file may have moved or has no associated app',
      revealFailed: 'Could not reveal: the file may have moved',
      openUnavailable: 'Could not open: the file does not exist or is outside the paths the host can access',
      revealUnavailable: 'Could not reveal: the file does not exist or is outside the paths the host can access',
      openSystemFailed: 'Could not open: the system failed to start the associated app',
      revealSystemFailed: 'Could not reveal: the system failed to open the file manager',
      cancelled: 'Cancelled',
      tip: 'Right-click a file in the conversation to open it or show it in its folder',
    };

    /** 两个菜单项图标（静态 SVG，不含用户输入）。 */
    const ICON_OPEN = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 3.5h7v7"/><path d="M12.2 3.8 8.4 7.6"/><path d="M11.5 9.5v3h-9v-9h3"/></svg>';
    const ICON_REVEAL = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.8 4.3h4.1l1.2 1.5h7.1v7H1.8z"/><path d="M1.8 7.4h12.4"/></svg>';

    const CSS = [
      '.dfcm-menu{position:fixed;left:-9999px;top:-9999px;z-index:2147483000;box-sizing:border-box;min-width:224px;max-width:360px;padding:5px;border:1px solid var(--dsw-alias-border-l1,rgba(255,255,255,.14));border-radius:10px;background:var(--dsw-alias-bg-overlay,#1f212a);color:var(--dsw-alias-label-primary,#f2f3f5);box-shadow:0 14px 40px rgba(0,0,0,.32),0 2px 8px rgba(0,0,0,.16);font-family:var(--dsw-font-family,system-ui,-apple-system,"Segoe UI",sans-serif);font-size:12px;line-height:1.45;user-select:none;animation:dfcm-pop .09s ease-out}',
      '@keyframes dfcm-pop{from{opacity:0;transform:translateY(-2px) scale(.985)}}',
      '.dfcm-head{padding:6px 8px 7px;margin-bottom:4px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(255,255,255,.1))}',
      '.dfcm-name{font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.dfcm-path{margin-top:2px;font-family:var(--ds-font-family-code,ui-monospace,Consolas,monospace);font-size:10.5px;color:var(--dsw-alias-label-tertiary,#9aa0ac);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.dfcm-item{display:flex;align-items:center;gap:9px;width:100%;box-sizing:border-box;padding:7px 9px;border:0;border-radius:7px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}',
      '.dfcm-item:hover,.dfcm-item:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.08));outline:none}',
      '.dfcm-item:disabled{opacity:.55;cursor:progress}',
      '.dfcm-item svg{flex:none;width:15px;height:15px;color:var(--dsw-alias-label-secondary,#a8adb8)}',
      '.dfcm-label{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.dfcm-key{flex:none;font-size:10px;color:var(--dsw-alias-label-tertiary,#8b909b)}',
      '.dfcm-toast{position:fixed;left:50%;bottom:64px;z-index:2147483001;max-width:min(92vw,620px);box-sizing:border-box;padding:9px 14px;border:1px solid var(--dsw-alias-border-l1,rgba(255,255,255,.14));border-radius:9px;background:var(--dsw-alias-bg-overlay,#1f212a);color:var(--dsw-alias-label-primary,#f2f3f5);box-shadow:0 8px 28px rgba(0,0,0,.28);font-family:var(--dsw-font-family,system-ui,-apple-system,"Segoe UI",sans-serif);font-size:12.5px;line-height:1.5;text-align:center;opacity:0;pointer-events:none;transform:translate(-50%,10px);transition:opacity .16s ease,transform .16s ease}',
      '.dfcm-toast.is-visible{opacity:1;transform:translate(-50%,0)}',
      '.dfcm-toast[data-tone="error"]{border-color:var(--dsw-alias-state-error-primary,#e5484d)}',
      '@media (prefers-reduced-motion:reduce){.dfcm-menu,.dfcm-toast{animation:none;transition:none}}',
    ].join('\n');

    /** 绝对路径：盘符、UNC、POSIX 根。 */
    function isAbsolutePath(value) {
      return /^[A-Za-z]:[\\/]/.test(value) || /^\\\\/.test(value) || /^\//.test(value);
    }

    /** 去掉首尾空白与成对引号（资源管理器复制出来的路径常带引号）。 */
    function normalizePath(value) {
      let text = String(value === null || value === undefined ? '' : value).trim();
      if (text.length >= 2) {
        const first = text.charAt(0);
        const last = text.charAt(text.length - 1);
        if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
          text = text.slice(1, -1).trim();
        }
      }
      return text;
    }

    /**
     * 这段文字像不像一个文件路径。
     * 绝对路径放宽（允许空格/中文）；相对路径只认「带目录分隔符 + 扩展名 +
     * 无空白」的形状，避免把普通标题或一行代码当成文件。
     */
    function looksLikePath(value, allowRelative) {
      const text = normalizePath(value);
      if (text === '' || text.length > 600 || /[\r\n\t]/.test(text)) return false;
      if (isAbsolutePath(text)) {
        const rest = text
          .replace(/^[A-Za-z]:[\\/]/, '')
          .replace(/^\\\\/, '')
          .replace(/^\//, '');
        return rest.length > 0;
      }
      if (allowRelative !== true) return false;
      if (!/[\\/]/.test(text)) return false;
      if (text.indexOf('//') === 0 || text.indexOf('\\\\') === 0) return false;
      if (/\s/.test(text)) return false;
      if (/[<>|*?"]/.test(text)) return false;
      const parts = text.split(/[\\/]/);
      const base = parts[parts.length - 1] || '';
      return /\.[A-Za-z0-9][A-Za-z0-9._-]{0,11}$/.test(base);
    }

    function baseName(path) {
      const parts = path.split(/[\\/]/);
      return parts[parts.length - 1] || path;
    }

    function sendHello() {
      try {
        void fetch(ROUTE + '/hello', {
          method: 'POST',
          headers: { 'x-dsh-file-context-menu': '1' },
        }).catch(function () {});
      } catch (error) {
        /* 自检失败不影响右键菜单本身 */
      }
    }

    function apply(ctx) {
      if (document.getElementById(STYLE_ID) === null) {
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = CSS;
        document.head.append(style);
        ctx.effect(function () {
          return function () {
            style.remove();
          };
        }, 'file-menu: styles');
      }

      let translate;
      try {
        ctx.effect(function () {
          return ctx.locale.register(NS, { zh: zh, en: en });
        }, 'file-menu: dictionary');
        translate = ctx.locale.bind(NS);
      } catch (error) {
        console.warn('[file-menu] locale unavailable:', error);
      }

      const text = function (key) {
        try {
          const value = translate ? translate(key) : undefined;
          if (typeof value === 'string' && value !== '') return value;
        } catch (error) {
          /* fall through */
        }
        return zh[key] || key;
      };

      let menu = null;
      let menuPath = '';
      let busy = false;
      let toastTimer = 0;

      function currentCwd() {
        try {
          const snapshot = ctx.sessions.list.getSnapshot();
          const rows = Object.values(snapshot.byId || {});
          const active = rows.find(function (row) {
            return row && row.retainedBy && (row.retainedBy.mainView || 0) > 0;
          });
          if (active && typeof active.cwd === 'string' && active.cwd !== '') return active.cwd;
          const any = rows.find(function (row) {
            return row && typeof row.cwd === 'string' && row.cwd !== '';
          });
          return any ? any.cwd : undefined;
        } catch (error) {
          return undefined;
        }
      }

      function resolvePath(path) {
        if (isAbsolutePath(path)) return path;
        const cwd = currentCwd();
        if (cwd === undefined) return path;
        const separator = cwd.indexOf('\\') >= 0 ? '\\' : '/';
        return cwd.replace(/[\\/]+$/, '') + separator + path.replace(/^[\\/]+/, '');
      }

      /** 从右键目标向上找文件路径；不在聊天区就返回 null。 */
      function candidateFrom(target) {
        if (target === null || target === undefined || target.nodeType !== 1) return null;
        if (typeof target.closest !== 'function') return null;
        if (target.closest('[' + MENU_ATTR + ']')) return null;
        if (!target.closest('[data-conversation-scroll]')) return null;

        const card = target.closest('[data-presented-file]');
        if (card !== null) {
          const titled = card.querySelector('[title]');
          const value = titled ? titled.getAttribute('title') : card.getAttribute('title');
          if (looksLikePath(value, false)) return normalizePath(value);
        }

        const titled = target.closest('[title]');
        if (titled !== null) {
          const value = titled.getAttribute('title');
          if (looksLikePath(value, true)) return normalizePath(value);
        }

        const code = target.closest('code');
        if (code !== null) {
          const value = code.textContent;
          if (looksLikePath(value, false)) return normalizePath(value);
        }

        return null;
      }

      function makeItem(action, icon, label, key) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'dfcm-item';
        button.setAttribute('role', 'menuitem');
        button.setAttribute('data-act', action);
        button.innerHTML = icon + '<span class="dfcm-label"></span><span class="dfcm-key"></span>';
        button.querySelector('.dfcm-label').textContent = label;
        button.querySelector('.dfcm-key').textContent = key;
        button.addEventListener('click', function () {
          void run(action);
        });
        return button;
      }

      function buildMenu(path) {
        const element = document.createElement('div');
        element.className = 'dfcm-menu';
        element.setAttribute(MENU_ATTR, '');
        element.setAttribute('role', 'menu');

        const head = document.createElement('div');
        head.className = 'dfcm-head';
        const name = document.createElement('div');
        name.className = 'dfcm-name';
        name.textContent = baseName(path);
        const full = document.createElement('div');
        full.className = 'dfcm-path';
        full.textContent = path;
        full.title = path;
        head.append(name, full);
        element.append(head);

        element.append(makeItem('open', ICON_OPEN, text('open'), 'Enter'));
        element.append(makeItem('reveal', ICON_REVEAL, text('reveal'), 'Shift+Enter'));
        element.addEventListener('contextmenu', function (event) {
          event.preventDefault();
        });
        return element;
      }

      function positionMenu(x, y) {
        if (menu === null) return;
        const margin = 8;
        const rect = menu.getBoundingClientRect();
        let left = x;
        let top = y;
        if (left + rect.width + margin > window.innerWidth) left = Math.max(margin, x - rect.width);
        if (top + rect.height + margin > window.innerHeight) top = Math.max(margin, y - rect.height);
        menu.style.left = left + 'px';
        menu.style.top = top + 'px';
      }

      function closeMenu() {
        if (menu !== null) {
          menu.remove();
          menu = null;
        }
        menuPath = '';
        busy = false;
        document.removeEventListener('pointerdown', onPointerDown, true);
        document.removeEventListener('scroll', onScroll, true);
      }

      function onPointerDown(event) {
        if (menu !== null && !menu.contains(event.target)) closeMenu();
      }

      function onScroll() {
        closeMenu();
      }

      function openMenu(event, path) {
        closeMenu();
        menuPath = path;
        menu = buildMenu(path);
        document.body.append(menu);
        positionMenu(event.clientX, event.clientY);
        const first = menu.querySelector('.dfcm-item');
        if (first !== null) {
          requestAnimationFrame(function () {
            if (menu !== null && menu.contains(first)) first.focus({ preventScroll: true });
          });
        }
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('scroll', onScroll, true);
      }

      function ensureToast() {
        let element = document.querySelector('[' + TOAST_ATTR + ']');
        if (element !== null) return element;
        element = document.createElement('div');
        element.className = 'dfcm-toast';
        element.setAttribute(TOAST_ATTR, '');
        element.setAttribute('role', 'status');
        document.body.append(element);
        return element;
      }

      function showToast(message, tone, duration) {
        const element = ensureToast();
        element.textContent = message;
        element.setAttribute('data-tone', tone || 'info');
        element.classList.add('is-visible');
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(function () {
          element.classList.remove('is-visible');
        }, duration || 3200);
      }

      async function run(action) {
        if (menu === null || busy) return;
        const path = menuPath;
        if (path === '') return;

        const item = menu.querySelector('[data-act="' + action + '"]');
        const label = item ? item.querySelector('.dfcm-label') : null;
        const original = label ? label.textContent : '';
        if (label !== null) label.textContent = text(action === 'reveal' ? 'revealing' : 'opening');
        menu.classList.add('is-busy');
        const buttons = menu.querySelectorAll('button');
        for (let i = 0; i < buttons.length; i += 1) buttons[i].disabled = true;
        busy = true;

        const absolute = resolvePath(path);
        let ok = false;
        let failure;
        try {
          const namespace = ctx.remote ? ctx.remote.desktopFiles : undefined;
          if (!namespace || typeof namespace.open !== 'function') {
            throw new Error('desktopFiles remote is unavailable');
          }
          const request = action === 'reveal' ? { path: absolute, action: 'reveal' } : { path: absolute };
          const result = await namespace.open(request);
          ok = result !== null && result !== undefined && result.ok === true;
          if (!ok) failure = result && result.error;
        } catch (error) {
          ok = false;
          failure = error;
        }

        if (ok) {
          closeMenu();
          return;
        }
        console.warn('[file-menu] desktopFiles.open failed:', action, absolute, failure);

        busy = false;
        if (menu === null) return;
        menu.classList.remove('is-busy');
        const restored = menu.querySelectorAll('button');
        for (let i = 0; i < restored.length; i += 1) restored[i].disabled = false;
        if (label !== null) label.textContent = original;
        showToast(failureMessage(action, failure), 'error');
      }

      /** 把宿主 RemoteResult 的失败分支翻成人话；未知错误保留原来的兜底文案。 */
      function failureMessage(action, failure) {
        const code = failure && typeof failure.code === 'string' ? failure.code : '';
        if (code === 'gateway/cancelled') return text('cancelled');
        if (code === 'gateway/bad-request') return text(action === 'reveal' ? 'revealUnavailable' : 'openUnavailable');
        if (code === 'gateway/internal') return text(action === 'reveal' ? 'revealSystemFailed' : 'openSystemFailed');
        return text(action === 'reveal' ? 'revealFailed' : 'openFailed');
      }

      function onContextMenu(event) {
        const target = event.target;
        if (target && typeof target.closest === 'function' && target.closest('[' + MENU_ATTR + ']')) {
          event.preventDefault();
          return;
        }
        const path = candidateFrom(target);
        if (path === null) {
          closeMenu();
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        openMenu(event, path);
      }

      function onKeyDown(event) {
        if (menu === null) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          closeMenu();
          return;
        }
        if (event.key === 'Enter' && event.shiftKey) {
          event.preventDefault();
          void run('reveal');
          return;
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          const items = menu.querySelectorAll('.dfcm-item:not(:disabled)');
          if (items.length === 0) return;
          let index = -1;
          for (let i = 0; i < items.length; i += 1) {
            if (items[i] === document.activeElement) index = i;
          }
          const next = event.key === 'ArrowDown'
            ? items[(index + 1 + items.length) % items.length]
            : items[(index - 1 + items.length) % items.length];
          next.focus();
          event.preventDefault();
        }
      }

      function onResize() {
        closeMenu();
      }

      function maybeShowTip() {
        try {
          if (window.localStorage.getItem(TIP_KEY) !== null) return;
          window.localStorage.setItem(TIP_KEY, '1');
        } catch (error) {
          return;
        }
        window.setTimeout(function () {
          showToast(text('tip'), 'info', 7000);
        }, 2500);
      }

      ctx.effect(function () {
        document.addEventListener('contextmenu', onContextMenu, true);
        document.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('resize', onResize);
        window.addEventListener('blur', closeMenu);
        maybeShowTip();
        sendHello();

        return function () {
          document.removeEventListener('contextmenu', onContextMenu, true);
          document.removeEventListener('keydown', onKeyDown, true);
          window.removeEventListener('resize', onResize);
          window.removeEventListener('blur', closeMenu);
          closeMenu();
        };
      }, 'file-menu: listeners');
    }

    return {
      inject: ['sessions', 'remote', 'remote.desktopFiles', 'locale'],
      apply: apply,
    };
  },
});
