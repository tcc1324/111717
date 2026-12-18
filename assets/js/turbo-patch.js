/* 版本 2026121805
 * Turbo 补丁：
 * 1) 换页后把唐甜甜、音乐球、页面里的 <audio> 重新挂回 body（节点不重建，状态不丢）
 * 2) 换页前记下播放状态，换页后尝试续播
 * 3) 只在本页确实声明了对应脚本时才挂载对应节点
 * 4) 目标页有「本次 document 从未执行过」的脚本时，取消 Turbo 渲染、改整页加载
 */
(function () {
  if (window.__turboPatch) return;
  window.__turboPatch = true;

  var KEEP = [];      /* { el, kind: 'butler'|'music'|'audio' } */
  var AUDIO = [];     /* { el, wasPlaying } */
  var SHARED = /(?:\/assets\/js\/|static\/js\/|assets\/js\/)[^/]+\.js/i;
  var targetUrl = location.href;

  function hasScript(name) {
    /* 只看 body：head 里的脚本 Turbo 不会移除，拿它判断会误挂节点（幽灵唐甜甜） */
    var root = document.body || document;
    return Array.prototype.some.call(root.querySelectorAll('script[src]'), function (s) {
      return s.src.indexOf(name) >= 0;
    });
  }

  function collect() {
    KEEP.length = 0;
    AUDIO.length = 0;
    if (hasScript('butler.js')) {
      ['.butler-fab', '.butler-win'].forEach(function (sel) {
        var el = document.querySelector(sel);
        if (el) KEEP.push({ el: el, kind: 'butler' });
      });
    }
    if (hasScript('music-widget.js')) {
      var host = document.getElementById('mw-host');
      if (host) KEEP.push({ el: host, kind: 'music' });
    }
    Array.prototype.forEach.call(document.querySelectorAll('audio'), function (au) {
      if (au.id === 'xmas-audio-el') return;
      AUDIO.push({ el: au, wasPlaying: !au.paused });
      KEEP.push({ el: au, kind: 'audio' });
    });
  }

  function shouldKeep(kind) {
    if (kind === 'butler') return hasScript('butler.js');
    if (kind === 'music' || kind === 'audio') return hasScript('music-widget.js') || hasScript('music.js');
    return false;
  }

  function butlerCssReady() {
    var links = document.querySelectorAll('link[rel=stylesheet]');
    for (var i = 0; i < links.length; i++) {
      if (/butler\.css/.test(links[i].href)) return !!links[i].sheet;
    }
    return true;   /* 本页不需要 butler.css */
  }

  function remount() {
    if (!document.body) return;
    KEEP.forEach(function (k) {
      if (!shouldKeep(k.kind)) {
        if (k.el && k.el.isConnected) k.el.remove();   /* 本页不该有不属于它的节点 */
        return;
      }
      if (k.el && !k.el.isConnected) {
        /* 样式还没到就先藏着，避免无样式浮窗闪一下 */
        var needCss = k.kind === 'butler' && !butlerCssReady();
        if (needCss) k.el.style.visibility = 'hidden';
        document.body.appendChild(k.el);
        if (needCss) {
          var tick = 0;
          var timer = setInterval(function () {
            tick++;
            if (butlerCssReady() || tick > 40) {
              clearInterval(timer);
              k.el.style.visibility = '';
            }
          }, 40);
        }
      }
    });
    AUDIO.forEach(function (a) {
      if (a.wasPlaying && a.el.paused) {
        var p = a.el.play();
        if (p && p.catch) p.catch(function () {});
      }
    });
  }

  function missingScriptsIn(root) {
    var loaded = new Set();
    try {
      if (!window.performance || typeof performance.getEntriesByType !== 'function') return [];
      performance.getEntriesByType('resource').forEach(function (e) {
        if (e.initiatorType === 'script') loaded.add(e.name.split('?')[0]);
      });
    } catch (e) { return []; }
    var miss = [];
    Array.prototype.forEach.call(root.querySelectorAll('script[src]'), function (sc) {
      if (!SHARED.test(sc.src)) return;
      /* 只有 Turbo 不会执行（data-turbo-eval=false）的脚本才算“缺”，可执行脚本由 Turbo 自己跑 */
      if (sc.getAttribute('data-turbo-eval') !== 'false') return;
      if (!loaded.has(sc.src.split('?')[0])) miss.push(sc.src);
    });
    return miss;
  }

  /* 整页跳转：地址栏若已经是目标地址（后退/前进后），同址 assign 在部分手机浏览器不会刷新，改用 reload */
  function hardGo(url) {
    try {
      var dst = new URL(url, location.href);
      var cur = new URL(location.href);
      if (dst.origin + dst.pathname + dst.search === cur.origin + cur.pathname + cur.search) {
        location.reload();
      } else {
        location.assign(url);
      }
    } catch (e) { location.href = url; }
  }

  /* 统一站内跳转：有 Turbo 走无刷新，没有就普通跳 */
  window.goPage = function (url) {
    try {
      if (window.Turbo && window.Turbo.visit) { window.Turbo.visit(url); return; }
    } catch (e) { }
    location.href = url;
  };

  /* ---- 页面级监听器清理：页面内联脚本常往 document/window 上挂监听，
      Turbo 换页时 document 不会重建，不清理就会一次次累积。
      真正的「记录 + 摘除」在 head 里的 turbo-rec.js（它比页面脚本加载得早，
      首屏与 await 之后补挂的都能记到）；这里只负责在换页时叫它动手。 ---- */

  /* 页面离开时的清理回调：页面脚本用 window.onPageLeave(fn) 登记定时器/轮询/连接清理。
     turbo-rec.js 缺失时（旧页面没引）在这里兜底。 */
  window.__pageCleanup = window.__pageCleanup || [];
  if (typeof window.onPageLeave !== 'function') {
    window.onPageLeave = function (fn) { if (typeof fn === 'function') window.__pageCleanup.push(fn); };
  }
  function runPageCleanup() {
    if (typeof window.__turboRunCleanup === 'function') { window.__turboRunCleanup(); return; }
    var list = window.__pageCleanup || [];
    window.__pageCleanup = [];
    for (var i = 0; i < list.length; i++) { try { list[i](); } catch (e) { } }
  }
  function dropPageLis() {
    if (typeof window.__turboDropPageLis === 'function') { try { window.__turboDropPageLis(); } catch (e) { } }
  }

  document.addEventListener('DOMContentLoaded', function () { collect(); });
  document.addEventListener('turbo:visit', function (e) {
    if (e.detail && e.detail.url) targetUrl = e.detail.url;
  });
  function beforeLeave() {
    /* 常驻节点先摘下来（换页后 remount 再挂回，保住音频与浮球状态） */
    AUDIO.forEach(function (a) { a.wasPlaying = !a.el.paused; });
    KEEP.forEach(function (k) { if (k.el && k.el.isConnected) k.el.remove(); });
    runPageCleanup();
    dropPageLis();
  }
  document.addEventListener('turbo:before-cache', beforeLeave);
  document.addEventListener('turbo:before-render', function (e) {
    var nb = e.detail && e.detail.newBody;
    /* 离开语鸟会被 turbo-init 改成整页跳转；别提前把唐甜甜/音乐球摘下来，否则跳转期间看到球消失 */
    if (document.body && document.body.dataset.page === 'yuniao.html' && nb && nb.dataset.page && nb.dataset.page !== 'yuniao.html') return;
    beforeLeave();
    if (nb && missingScriptsIn(nb).length && targetUrl) {
      /* 同样不能用 preventDefault()：被拦截的渲染不会 resume，view.renderPromise 永不结束，
         之后任何访问都卡在 await renderPromise。改为接管渲染这一步，管线正常收尾。 */
      var dst = targetUrl;
      if (e.detail) e.detail.render = function () { hardGo(dst); };
      else hardGo(dst);
      return;
    }
    if (!KEEP.length) collect();
  });
  var healing = false;
  function healIfMismatch() {
    try {
      if (healing || !window.Turbo) return;
      /* 语鸟页由 turbo-init 的返回兜底整页接手，这里不要再去 Turbo.visit（会叠出第二套语鸟实例） */
      if (document.body && document.body.dataset.page === 'yuniao.html') return;
      var expected = (location.pathname.split('/').pop() || 'index.html');
      var actual = document.body && document.body.dataset && document.body.dataset.page;
      if (actual && actual !== expected && !/^admin/.test(expected)) {
        healing = true;
        /* 前进/后退有时会留下上一页的 DOM：让 Turbo 重新取一次当前地址（不整页刷新） */
        window.Turbo.visit(location.href, { action: 'replace' });
        setTimeout(function () { healing = false; }, 3000);
      }
    } catch (e) { }
  }
  /* 后退/前进后若 Turbo 没把页面换过来再补一次；正常访问（含慢网）会在 1.5 秒内触发下面的事件，自动取消 */
  var healTimer = 0;
  window.addEventListener('popstate', function (e) {
    clearTimeout(healTimer);
    /* 带 turbo 状态的历史记录 Turbo 会自己取回并渲染（慢网也要等它，别在 1.5 秒后抢跑再访问一次） */
    if (e && e.state && e.state.turbo) return;
    /* 没有 turbo 状态的记录（页内 pushState / hash 层）Turbo 不会接手：页面对不上就早点自愈 */
    healTimer = setTimeout(healIfMismatch, 220);
  });
  window.addEventListener('pagehide', function () { clearTimeout(healTimer); });
  ['turbo:visit', 'turbo:before-render', 'turbo:render', 'turbo:load'].forEach(function (n) {
    document.addEventListener(n, function () { clearTimeout(healTimer); });
  });
  document.addEventListener('turbo:load', function () {
    healIfMismatch();
    if (!KEEP.length) collect();
    remount();
  });
})();
