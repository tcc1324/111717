/* 版本 2026121802
 * Turbo 页面级资源回收（放在 <head> 紧跟 turbo.js 加载，早于一切页面脚本）：
 *   1) 提前准备 window.onPageLeave / window.__pageCleanup
 *      —— 页面内联脚本从首屏起就能登记「换页时要清掉什么」。
 *         turbo-patch.js 是 defer 加载，以前首屏脚本里 `if (window.onPageLeave)` 全是空的。
 *   2) 记下页面自己的内联脚本挂在 window / document / visualViewport 上的事件监听，
 *      换页时由 turbo-patch.js 统一摘掉；外部 .js 共享脚本挂的监听不记（它们要跨页常驻）。
 *   3) 内联脚本在 await / 定时器里补挂的监听也记得到（看调用栈里最内层那一帧）。
 */
(function () {
  if (window.__turboRec) return;
  window.__turboRec = true;

  window.__pageCleanup = window.__pageCleanup || [];
  window.onPageLeave = function (fn) { if (typeof fn === 'function') window.__pageCleanup.push(fn); };
  window.__turboRunCleanup = function () {
    var list = window.__pageCleanup || [];
    window.__pageCleanup = [];
    for (var i = 0; i < list.length; i++) { try { list[i](); } catch (e) { } }
  };

  /* —— 页面脚本 history.replaceState 时保留 Turbo 写在同一条记录里的 turbo 状态 ——
     页面常用 history.replaceState({自己的状态}, '', '#hash') 记录本页 UI 状态；
     直接覆盖会把 Turbo 的 {turbo:{restorationIdentifier,restorationIndex}} 抹掉，
     之后前进/后退到这条记录时 Turbo 认不出、不渲染，页面会停在上一页直到自愈刷新。
     这里只在：当前记录本来带 turbo、页面传入的 state 不带 turbo 时，把 turbo 键并进去
     （页面自己的键原样保留）；pushState 新建的页内层保持原样，由页面自己的返回逻辑处理。 */
  try {
    var origReplaceState = history.replaceState;
    if (typeof origReplaceState === 'function' && !history.__turboSafeReplace) {
      var safeReplaceState = function (state) {
        var st = state;
        try {
          var cur = history.state;
          if (cur && cur.turbo && !(st && typeof st === 'object' && st.turbo)) {
            if (st && typeof st === 'object' && !Array.isArray(st)) {
              var merged = {};
              for (var k in st) { if (Object.prototype.hasOwnProperty.call(st, k)) merged[k] = st[k]; }
              merged.turbo = cur.turbo;
              st = merged;
            } else if (st === null || st === undefined) {
              st = { turbo: cur.turbo };
            }
          }
        } catch (e) { }
        var args = Array.prototype.slice.call(arguments);
        args[0] = st;
        return origReplaceState.apply(history, args);
      };
      try { safeReplaceState.__turboSafeReplace = true; } catch (e) { }
      history.replaceState = safeReplaceState;
    }
  } catch (e) { }

  var ET = window.EventTarget;
  if (!ET || !ET.prototype) return;
  var origAdd = ET.prototype.addEventListener;
  var origRemove = ET.prototype.removeEventListener;
  var pageLis = [];

  function watched(t) {
    return t === window || t === document || (window.visualViewport && t === window.visualViewport);
  }

  /* 这次 addEventListener 是谁调的：
     - 同步执行的内联脚本：document.currentScript 就是它（没有 src）
     - 外部 .js（共享脚本）：有 src，跨页常驻，不记
     - await / 定时器里补挂（currentScript 为 null）：看调用栈里最靠里的那帧是不是页面本身 */
  function fromPage() {
    var sc = document.currentScript;
    if (sc) {
      if (sc.getAttribute('src')) return false;
      /* head 里的内联脚本不随 body 换页，它们挂的监听要常驻（如音乐屋的夜色脚本） */
      if (sc.parentNode && sc.parentNode.tagName === 'HEAD') return false;
      return true;
    }
    try {
      var lines = String(new Error().stack || '').split('\n');
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (line.indexOf('turbo-rec.js') >= 0) continue;
        var m = /([^\s()@]+?\.(?:js|html?))(?:\?[^\s():]*)?:\d+:\d+/.exec(line);
        if (!m) continue;
        var f = m[1];
        if (/\.html?$/i.test(f)) return true;
        if (/\.js$/i.test(f)) return false;
      }
    } catch (e) { }
    return false;
  }

  ET.prototype.addEventListener = function (type, fn, opt) {
    try {
      if (watched(this) && fn && fromPage()) pageLis.push([this, type, fn, opt]);
    } catch (e) { }
    return origAdd.apply(this, arguments);
  };
  ET.prototype.removeEventListener = function (type, fn, opt) {
    try {
      for (var i = pageLis.length - 1; i >= 0; i--) {
        var p = pageLis[i];
        if (p[0] === this && p[1] === type && p[2] === fn) pageLis.splice(i, 1);
      }
    } catch (e) { }
    return origRemove.apply(this, arguments);
  };

  window.__turboDropPageLis = function () {
    var list = pageLis.slice();
    pageLis.length = 0;
    for (var i = 0; i < list.length; i++) {
      try { origRemove.call(list[i][0], list[i][1], list[i][2], list[i][3]); } catch (e) { }
    }
  };
})();
