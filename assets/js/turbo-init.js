/* 版本 2026121902
 * Turbo 页面级初始化：主题类切换、轻量页关闭拦截
 * 注意：本文件挂 data-turbo-eval="false"，只在首屏执行一次；换页逻辑走 turbo:load
 */
(function () {
  if (window.__turboInit) return;
  window.__turboInit = true;

  var THEMED = ['index.html', 'login.html', 'register.html', 'reset.html', 'park.html', 'play.html', 'me.html', 'about.html', 'shop.html', 'article.html', 'course.html', 'yuniao.html'];
  /* 书店三模块（文章/课程/语鸟）：自带页内路由、页内历史层，页面又大。
     一律整页加载，不走 Turbo 无刷新换页——之前多次「一直加载、点不开」都是
     Turbo 的 visit/renderPromise 卡死或 aria-busy 挂着，整页加载最稳。 */
  var FULL_PAGES = ['article.html', 'course.html', 'yuniao.html'];
  /* 在书店区域里也停掉 Turbo Drive：链接点击直接走浏览器整页跳转 */
  var BOOKSHOP = ['shop.html'].concat(FULL_PAGES);
  var target = location.href;

  function pageName(u) {
    try {
      var p = new URL(u, location.href).pathname.split('/').pop().toLowerCase();
      return p || 'index.html';
    } catch (e) { return ''; }
  }
  function isThemed(u) {
    var p = pageName(u) || 'index.html';
    return THEMED.some(function (n) { return p.slice(-n.length) === n; });
  }
  /* 主题时间窗：2026-12-24 22:00 ~ 2026-12-26 00:00（北京时间）；预览已关闭 */
  function inWindow() {
    var n = Date.now();
    return n >= Date.UTC(2026, 11, 24, 14, 0, 0) && n < Date.UTC(2026, 11, 25, 16, 0, 0);
  }
  function xmasOff() {
    try { if (localStorage.getItem('xmas') === '0') return true; } catch (e) { }
    return /[?&]xmas=0\b/.test(location.search);
  }
  function themeForced() { return !xmasOff() && inWindow(); }

  function applyTheme(url) {
    document.documentElement.classList.toggle('xmas', isThemed(url) && themeForced());
  }

  function applyDrive() {
    var full = true;
    ['butler.js', 'music-widget.js'].forEach(function (n) {
      var root = document.body || document;
      var has = Array.prototype.some.call(root.querySelectorAll('script[src]'), function (s) { return s.src.indexOf(n) >= 0; });
      if (!has) full = false;
    });
    /* 书店/文章/课程/语鸟：Drive 一律关掉，站内链接全部整页跳转。
       （语鸟页下面另有额外处理：停掉 Turbo 历史接管 + 返回兜底） */
    if (document.body && BOOKSHOP.indexOf(document.body.dataset.page || '') >= 0) {
      full = false;
    }
    /* 语鸟是一整页一次性启动的大脚本（顶层 await、全局状态都在闭包里），Turbo 二次执行会叠出两套实例。
       所以语鸟页里把 Drive 关掉：站内链接全部整页跳转，离开时旧环境直接销毁。 */
    if (document.body && document.body.dataset.page === 'yuniao.html') {
      full = false;
      /* 关键：语鸟页还要停掉 Turbo 的历史（popstate）接管。
         Drive 关掉只管链接点击，按返回键时 Turbo 仍会发起 restore 访问；同页锚点那次访问
         （goToSamePageAnchor）永远不会 complete，aria-busy 一直挂着；
         而离开语鸟那次又会被 before-render 拦截却不 resume，view.renderPromise 永不结束，
         于是之后任何访问都卡在 `await this.view.renderPromise` —— 表现就是「一直加载不出来」。
         停掉历史后返回键完全由下面的 armYuniaoBackGuard 整页接手。 */
      try { window.Turbo.session.history.stop(); } catch (e) { }
      armYuniaoBackGuard();
    }
    try { window.Turbo.session.drive = full; } catch (e) { }
  }

  /* 整页跳转：如果地址栏已经是被后退/前进改好的目标地址，assign 同址在有些手机浏览器不会刷新，改用 reload */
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

  /* 语鸟页的返回/前进兜底（铃儿 2026-12-19）
     进语鸟是 Turbo 同文档渲染（音乐不断），所以「进入语鸟之前」那条历史记录和语鸟在同一个文档里：
     按返回键时浏览器只发 popstate、不会整页加载。语鸟自己用 pushState 叠层（NAVL），
     最外层它直接 return 交给浏览器——结果就是地址变成书店、页面还停在语鸟，或者卡在半路。
     这里在语鸟页补一刀：地址已经离开语鸟就整页加载，地址还在语鸟内（只是 hash 层）就不管。 */
  function armYuniaoBackGuard() {
    if (window.__yuniaoBackGuard) return;
    window.__yuniaoBackGuard = true;
    window.addEventListener('popstate', function () {
      if (!document.body || document.body.dataset.page !== 'yuniao.html') return;
      if (pageName(location.href) === 'yuniao.html') return;   /* 语鸟内部的层，交给页面自己关 */
      hardGo(location.href);
    });
  }

  /* 页内 hash 层按返回键时的收尾（铃儿 2026-12-19）
     书店子层（#xxx/in）、页内锚点这类「只改 hash」的历史层，按返回键回到带 turbo 状态的那条记录时，
     Turbo 会发起一次 restore 访问；它命中 locationWithActionIsSamePage → goToSamePageAnchor，
     这条路径只做 visitRendered、永远不 complete()，于是 navigator.currentVisit 与 html[aria-busy]
     一直挂着（页面顶部像在加载，后续访问也要先等这个访问）。Turbo 自己不收尾，这里补一次。 */
  function finishSamePageVisit() {
    try {
      var nav = window.Turbo && window.Turbo.session && window.Turbo.session.navigator;
      var v = nav && nav.currentVisit;
      if (!v || v.state !== 'started') return;
      /* 只在确实是「同页、只改 hash」的访问时收尾；真正在加载的跨页访问不碰 */
      if (!nav.locationWithActionIsSamePage(v.location, v.action)) return;
      v.complete();
    } catch (e) { }
  }
  window.addEventListener('popstate', function () {
    setTimeout(finishSamePageVisit, 80);
    setTimeout(finishSamePageVisit, 400);
  });

  /* Turbo 卡死看门狗：visit 发起 8 秒还没进入渲染（请求挂住 / renderPromise 卡死），
     就放弃 Turbo，改走整页加载——绝不能让人对着「一直加载」干等。 */
  var visitWatch = 0;
  function clearVisitWatch() {
    if (visitWatch) { clearTimeout(visitWatch); visitWatch = 0; }
  }
  document.addEventListener('turbo:visit', function (e) {
    target = (e.detail && e.detail.url) || location.href;
    clearVisitWatch();
    var url = target;
    visitWatch = setTimeout(function () {
      visitWatch = 0;
      try {
        var nav = window.Turbo && window.Turbo.session && window.Turbo.session.navigator;
        var v = nav && nav.currentVisit;
        if (!v || v.state !== 'started') return;
        hardGo(url);
      } catch (e) { }
    }, 8000);
  });
  ['turbo:render', 'turbo:load'].forEach(function (n) {
    document.addEventListener(n, clearVisitWatch);
  });

  document.addEventListener('turbo:before-render', function (e) {
    var cur = document.body && document.body.dataset.page;
    var nb = e.detail && e.detail.newBody;
    var tgt = (nb && nb.dataset && nb.dataset.page) || pageName(target || location.href);
    /* 进入文章/课程/语鸟一律整页加载；从语鸟离开也整页：别让语鸟的旧实例留在内存里。
       注意：这里不能用 preventDefault() —— 被拦截的渲染会一直等 resume，
       view.renderPromise 永不结束，之后任何访问都卡在 await renderPromise（页面一直转圈）。
       改为接管渲染这一步（detail.render）：管线正常收尾，同时整页跳转。 */
    if (FULL_PAGES.indexOf(tgt) >= 0 || (cur === 'yuniao.html' && tgt !== 'yuniao.html')) {
      var dst = target || location.href;
      if (e.detail) e.detail.render = function () { hardGo(dst); };
      else hardGo(dst);
      return;
    }
    applyTheme(target);
  });
  function syncShopTab() {
    if (pageName(location.href) === 'shop.html' && typeof window.__shopSyncTab === 'function') {
      try { window.__shopSyncTab(); } catch (e) { }
    }
  }
  /* 指向文章/课程/语鸟的链接打上 data-turbo="false"：点击直接走浏览器整页跳转，
     免得 Turbo 先把整页（800KB+）fetch 一遍再被 before-render 拦去整页下第二遍 */
  function tagFullLinks(root) {
    try {
      var list = (root || document).querySelectorAll('a[href]');
      for (var i = 0; i < list.length; i++) {
        var p = pageName(list[i].getAttribute('href'));
        if (FULL_PAGES.indexOf(p) >= 0 && list[i].getAttribute('data-turbo') !== 'false') {
          list[i].setAttribute('data-turbo', 'false');
        }
      }
    } catch (e) { }
  }
  document.addEventListener('turbo:load', function () {
    applyTheme(location.href);
    applyDrive();
    tagFullLinks(document);
    if (typeof window.__xmasTurbo === 'function') window.__xmasTurbo();
    syncShopTab();
  });

  /* 手机浏览器从后台/历史恢复页面（bfcache）时脚本不会重跑：重新套一次主题 */
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    applyTheme(location.href);
    if (typeof window.__xmasTurbo === 'function') window.__xmasTurbo();
    syncShopTab();
  });

  /* 首屏也要生效：不能只等 turbo:load */
  applyTheme(location.href);
  applyDrive();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { tagFullLinks(document); });
  else tagFullLinks(document);
})();
