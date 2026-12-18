/* =====================================================================
 *  圣诞夜主题（正式时间窗：2026-12-24 22:00 ~ 2026-12-26 00:00 北京时间）
 *  预览已关闭：进入页面会清掉之前留下的预览标记，只按时间窗生效。
 *  ?xmas=0 可在当前这次打开临时关掉主题。
 *  不含任何文字，只生成夜色装饰、落雪与顶部挂灯。
 *  另含：12-25 当天每个账号第一次进站放一次圣诞曲（音源走音乐球）。
 * ===================================================================== */
(function () {
  'use strict';
  /* Turbo 换页后本脚本会再执行一次：只允许初始化一次，之后走 __xmasTurbo */
  if (window.__xmasBooted) {
    if (typeof window.__xmasTurbo === 'function') window.__xmasTurbo();
    return;
  }
  window.__xmasBooted = true;
  var html = document.documentElement;
  var q = '';
  try { q = new URLSearchParams(location.search).get('xmas') || ''; } catch (e) { }
  /* 自动时间窗：2026-12-24 22:00 开启，2026-12-26 00:00 关闭（北京时间 = UTC+8） */
  function inWindow() {
    var n = Date.now();
    return n >= Date.UTC(2026, 11, 24, 14, 0, 0) && n < Date.UTC(2026, 11, 25, 16, 0, 0);
  }
  var THEMED = ['index.html', 'login.html', 'register.html', 'reset.html', 'park.html', 'play.html', 'me.html', 'about.html', 'shop.html', 'article.html', 'course.html', 'yuniao.html'];
  function themedPage() {
    var p = '';
    try { p = (location.pathname.split('/').pop() || 'index.html').toLowerCase(); } catch (e) { }
    return THEMED.indexOf(p) >= 0;
  }
  /* 主题预览已关闭：清掉之前所有设备上留下的预览标记（localStorage/sessionStorage/cookie），
     只按正式时间窗生效；?xmas=0 可临时退出 */
  var forceOff = q === '0';
  try { localStorage.removeItem('xmas'); } catch (e) { }
  try { sessionStorage.removeItem('xmas'); } catch (e) { }
  try {
    if (/(?:^|;\s*)park_xmas=/.test(document.cookie)) {
      document.cookie = 'park_xmas=; path=/; max-age=0; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
    }
  } catch (e) { }
  var scheduled = inWindow();
  /* 手动关闭：去掉主题类并退出（不铺装饰、不建音乐按钮、不播音） */
  if (forceOff) {
    html.classList.remove('xmas');
    return;
  }
  /* 只有 12 个主题页才铺主题（它们才有 christmas.css）；非主题页不加类、不生成装饰 */
  if (themedPage() && scheduled) html.classList.add('xmas');
  else html.classList.remove('xmas');

  var built = false;
  function build() {
    if (built || !document.body) return;
    built = true;

    var deco = document.createElement('div');
    deco.className = 'xmas-deco';
    deco.setAttribute('aria-hidden', 'true');

    /* —— 顶部灯串 —— */
    var lights = document.createElement('div');
    lights.className = 'xmas-lights';
    lights.innerHTML = '<svg viewBox="0 0 1000 44" preserveAspectRatio="none">' +
      '<path d="M0 6 Q 250 38 500 12 T 1000 8" fill="none" stroke="rgba(10,18,34,.85)" stroke-width="1.4"/>' +
      '</svg>';
    var cols = ['#ffd58a', '#ff9fb2', '#93e0bb', '#a9c8ff'];
    var n = window.innerWidth < 620 ? 9 : 13;
    for (var i = 0; i < n; i++) {
      var t = (i + 0.5) / n;
      var b = document.createElement('span');
      b.className = 'bulb';
      b.style.left = (t * 100) + '%';
      b.style.top = (8 + 24 * Math.sin(Math.PI * t)).toFixed(2) + 'px';
      b.style.setProperty('--c', cols[i % cols.length]);
      b.style.setProperty('--d', (i * 0.27).toFixed(2) + 's');
      b.style.setProperty('--sp', (2.8 + (i % 5) * 0.36).toFixed(2) + 's');
      lights.appendChild(b);
    }
    deco.appendChild(lights);

    /* —— 落雪 —— */
    var cv = document.createElement('canvas');
    cv.className = 'xmas-snow';
    deco.appendChild(cv);
    document.body.appendChild(deco);
    startSnow(cv);
  }

  function startSnow(cv) {
    var ctx = cv.getContext && cv.getContext('2d');
    if (!ctx) return; /* jsdom 等没有 canvas 的环境直接跳过 */
    var snowStopped = false;
    window.__xmasStopSnow = function () { snowStopped = true; };
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var W = 0, H = 0, flakes = [];
    var reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }

    function make(rand) {
      var r = Math.random();
      return {
        x: Math.random() * W,
        y: rand ? Math.random() * H : -10,
        r: r < 0.6 ? 1.1 + r * 1.5 : (r < 0.9 ? 2.4 : 3.4),
        vy: 0.32 + Math.random() * 0.95,
        vx: -0.16 + Math.random() * 0.32,
        ph: Math.random() * 6.283,
        sw: 0.22 + Math.random() * 0.55,
        o: 0.32 + r * 0.45
      };
    }

    function resize() {
      W = window.innerWidth; H = window.innerHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var count = Math.round(W < 620 ? 44 : Math.min(120, W / 11));
      flakes = [];
      for (var i = 0; i < count; i++) flakes.push(make(true));
      if (reduce) drawStatic();
    }

    function dot(f) {
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, 6.2832);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }

    function drawStatic() {
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < flakes.length; i++) {
        ctx.globalAlpha = flakes[i].o * 0.8;
        dot(flakes[i]);
      }
      ctx.globalAlpha = 1;
    }

    var last = 0;
    function tick(t) {
      if (snowStopped) return;      /* 换页后旧循环要停，不然每页多一条 rAF */
      requestAnimationFrame(tick);
      if (document.hidden) return;
      if (t - last < 16) return;
      last = t;
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.y += f.vy;
        f.x += f.vx + Math.sin(t / 1100 + f.ph) * f.sw * 0.22;
        if (f.y > H + 8) { var nf = make(false); f.x = nf.x; f.y = -8; f.r = nf.r; f.vy = nf.vy; f.vx = nf.vx; f.ph = nf.ph; f.sw = nf.sw; f.o = nf.o; }
        if (f.x < -12) f.x = W + 10;
        if (f.x > W + 12) f.x = -10;
        ctx.globalAlpha = f.o;
        dot(f);
      }
      ctx.globalAlpha = 1;
    }

    resize();
    window.__xmasResize = resize;
    if (!window.__xmasResizeBound) {
      window.__xmasResizeBound = true;
      window.addEventListener('resize', function () { if (window.__xmasResize) window.__xmasResize(); }, { passive: true });
    }
    if (!reduce) {
      for (var i = 0; i < flakes.length; i++) flakes[i].y = Math.random() * H;
      requestAnimationFrame(tick);
    }
  }


  /* ===== 圣诞曲：一个状态 + 首页一个开关 =====
   * 唯一状态：localStorage['park.xmas.music'] = { on: 要不要放, pos: 放到哪, at: 时间 }
   * on=true：进页接着放；on=false：全站不响
   * 开关只在首页 park；图标按 <audio> 真实状态走，每秒校正
   * 日期：正式 2026-12-25；2026-12-13 是测试日，上线前删
   */
  var X_SONG_ID = '443070377';
  var X_API = 'https://1512583080-b5n0wu74e1.ap-guangzhou.tencentscf.com';
  var X_STATE = 'park.xmas.music';
  var X_FRESH = 30 * 60 * 1000;

  function xmasDay() {
    /* 只有时间窗内（或 ?xmas=1 预览）才放主题音乐 */
    return scheduled;
  }

  function xmasReadState() {
    try {
      var s = JSON.parse(localStorage.getItem(X_STATE) || 'null');
      if (s && typeof s.on === 'boolean') {
        var at = Number(s.at) || 0;
        var atInWindow = at >= Date.UTC(2026, 11, 24, 14, 0, 0) && at < Date.UTC(2026, 11, 25, 16, 0, 0);
        /* 进站时若上次的开关状态是时间窗之前的，重置为开启（进站自动播） */
        if (inWindow() && !atInWindow) return { on: true, pos: 0, at: 0 };
        return s;
      }
    } catch (e) { }
    return { on: true, pos: 0, at: 0 };
  }

  function xmasWriteState(on, pos) {
    try {
      localStorage.setItem(X_STATE, JSON.stringify({ on: !!on, pos: Math.max(0, Number(pos) || 0), at: Date.now() }));
    } catch (e) { }
  }

  function xmasTrackUrl() {
    function urlOf(id) {
      return fetch(X_API + '/api/url?id=' + id + '&level=standard', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (j) { return j && j.ok && j.url ? j.url : ''; });
    }
    return urlOf(X_SONG_ID).then(function (u) {
      if (u) return u;
      return fetch(X_API + '/api/search?kw=' + encodeURIComponent('Merry Christmas Mr. Lawrence Main Theme') + '&limit=6', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var a = (j && j.songs) || [];
          for (var i = 0; i < a.length; i++) if (/Main Theme/i.test(a[i].name || '')) return urlOf(String(a[i].id));
          return '';
        });
    }).catch(function () { return ''; });
  }

  var X_URL_TTL = 10 * 60 * 1000;

  function xmasMusic() {
    if (!xmasDay()) return;

    var page = '';
    try { page = (location.pathname.split('/').pop() || '').toLowerCase(); } catch (e) { }
    var isHome = page === 'park.html';
    var st = xmasReadState();

    var audio = window.__xmasAudio || null, btn = null, timer = 0, armed = false;
    var ended = !!st.ended;
    var onState = !!st.on;          /* 想要的开关状态：决定按钮亮不亮、进页要不要放 */

    /* 歌曲线路缓存：提前取好地址，点按钮时能同步 new Audio().play()，不丢用户手势 */
    function fetchTrackUrl() {
      var c = window.__xmasTrack;
      if (c && c.url && Date.now() - c.at < X_URL_TTL) return Promise.resolve(c.url);
      if (window.__xmasTrackPending) return window.__xmasTrackPending;
      window.__xmasTrackPending = xmasTrackUrl().then(function (u) {
        window.__xmasTrackPending = null;
        if (u) window.__xmasTrack = { url: u, at: Date.now() };
        return u || '';
      });
      return window.__xmasTrackPending;
    }

    function isPlaying() {
      return !!(audio && !audio.paused && !audio.ended && !ended);
    }

    function syncBtn() {
      if (!btn) return;
      /* 图标只认真实播放状态；亮不亮只看开关——两件事分开，且整串重写类名防被别处改歪 */
      var playing = isPlaying();
      /* 亮起的金色 + 暂停双竖线只在真正出声时出现；没出声一律显示播放三角 */
      btn.className = 'xmas-audio' + (playing ? ' on playing' : '');
      btn.style.display = 'grid';
    }

    /* 自校正：万一有其它代码动了按钮，半秒内拉回来 */
    if (!window.__xmasBtnTicker) {
      window.__xmasBtnTicker = setInterval(function () {
        if (btn && btn.isConnected) syncBtn();
      }, 500);
    }

    function save() { if (onState && audio && !audio.paused && !ended) xmasWriteState(true, audio.currentTime || 0); }

    function styleBtn() {
      if (document.getElementById('xmas-audio-style')) return;
      var st2 = document.createElement('style');
      st2.id = 'xmas-audio-style';
      st2.textContent = '.xmas-audio{position:fixed;left:14px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:70;' +
        'width:40px;height:40px;border-radius:50%;padding:0;display:grid;place-items:center;' +
        'border:1px solid rgba(255,214,150,.38);background:rgba(12,22,42,.68);color:#ffe6c2;' +
        'box-shadow:0 8px 20px -10px rgba(0,0,0,.85);-webkit-tap-highlight-color:transparent;' +
        '-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}' +
        '.xmas-audio svg{width:18px;height:18px;fill:currentColor}' +
        '.xmas-audio .i-play{display:none}' +
        '.xmas-audio:not(.playing) .i-play{display:block}' +
        '.xmas-audio:not(.playing) .i-pause{display:none}' +
        '.xmas-audio.playing .i-pause{display:block}' +
        '.xmas-audio.on{background:rgba(255,214,150,.34);border-color:#ffd58a;color:#2a1c0a;' +        'box-shadow:0 0 18px rgba(255,213,138,.45),0 8px 20px -10px rgba(0,0,0,.85);animation:xmasGlow 2.4s ease-in-out infinite}' +        '@keyframes xmasGlow{0%,100%{box-shadow:0 0 14px rgba(255,213,138,.35),0 8px 20px -10px rgba(0,0,0,.85)}50%{box-shadow:0 0 26px rgba(255,213,138,.75),0 8px 20px -10px rgba(0,0,0,.85)}}' +
        '.xmas-audio:active{transform:scale(.93)}';
      (document.head || document.documentElement).appendChild(st2);
    }

    /* —— 音频对象的创建与事件 —— */
    function bindAudio(a) {
      a.addEventListener('play', function () { if (audio === a) syncBtn(); });
      a.addEventListener('playing', function () {
        if (audio !== a) return;
        ended = false;
        if (onState) xmasWriteState(true, a.currentTime || 0);
        syncBtn();
      });
      a.addEventListener('timeupdate', function () { if (audio === a) syncBtn(); });
      a.addEventListener('pause', function () { if (audio === a) syncBtn(); });
      a.addEventListener('stalled', function () { if (audio === a) syncBtn(); });
      a.addEventListener('error', function () { if (audio === a) syncBtn(); });
      a.addEventListener('ended', function () {
        if (audio !== a) return;
        ended = true;
        onState = false;
        /* 这一页停止播放，但存储里仍记为“下次进站要播”：整页重新进入时会从头自动再放 */
        xmasWriteState(true, 0);
        if (timer) { clearInterval(timer); timer = 0; }
        syncBtn();
      });
    }

    function makeAudio(url, startPos) {
      var old = audio;
      if (old) {
        try { old.pause(); } catch (e) { }
        try { old.removeAttribute('src'); old.load(); } catch (e) { }
      }
      if (timer) { clearInterval(timer); timer = 0; }
      var a = new Audio();
      a.preload = 'auto';
      a.volume = 0.55;
      a.src = url;
      audio = a;
      window.__xmasAudio = a;
      ended = false;
      bindAudio(a);
      if (startPos > 0) {
        var seek = function () { try { if (a.readyState >= 1 && a.currentTime < startPos) a.currentTime = startPos; } catch (e) { } };
        a.addEventListener('loadedmetadata', seek, { once: true });
        a.addEventListener('canplay', seek, { once: true });
        seek();
      }
      timer = setInterval(function () { save(); syncBtn(); }, 1000);
      return a;
    }

    function playSafely(a, auto, tries) {
      if (!a) { syncBtn(); return; }
      var p;
      try { p = a.play(); } catch (err) { p = Promise.reject(err); }
      if (!p || !p.catch) { syncBtn(); return; }
      p.catch(function (err) {
        if (audio !== a) return;
        if (err && err.name === 'AbortError') { syncBtn(); return; }
        if (err && err.name === 'NotAllowedError') {
          armGesture();
          syncBtn();
          return;
        }
        /* 音源地址过期或媒体出错：清缓存换新地址重建一次 */
        if (onState && (tries || 0) < 1) {
          window.__xmasTrack = null;
          fetchTrackUrl().then(function (u) {
            if (!u || !onState) { syncBtn(); return; }
            var b = makeAudio(u, 0);
            playSafely(b, false, (tries || 0) + 1);
          });
          return;
        }
        syncBtn();
      });
    }

    function startFresh(startPos, auto) {
      fetchTrackUrl().then(function (u) {
        if (!u || !onState) { syncBtn(); return; }
        var a = makeAudio(u, startPos);
        playSafely(a, auto, 0);
      });
    }

    function resumePos() {
      var fresh = Date.now() - (st.at || 0) < X_FRESH;
      return fresh ? Math.max(0, st.pos || 0) : 0;
    }

    function armGesture() {
      if (armed) return;
      armed = true;
      var once = function (e) {
        document.removeEventListener('pointerdown', once, true);
        document.removeEventListener('touchstart', once, true);
        document.removeEventListener('keydown', once, true);
        armed = false;
        /* 点在音乐按钮上：交给按钮自己的 click 处理，避免抢着播又立刻被点成关 */
        try {
          var t = e && e.target;
          if (t && t.closest && t.closest('.xmas-audio')) return;
        } catch (er) { }
        if (onState && audio && audio.paused) playSafely(audio, false, 0);
      };
      document.addEventListener('pointerdown', once, true);
      document.addEventListener('touchstart', once, true);
      document.addEventListener('keydown', once, true);
    }

    function buildBtn() {
      if (!document.body) return;
      /* 先清掉所有残留按钮（Turbo 缓存恢复 + 重建叠加会出现多个） */
      var strays = document.querySelectorAll('.xmas-audio');
      for (var si = 0; si < strays.length; si++) {
        if (strays[si] !== btn && strays[si].parentNode) strays[si].parentNode.removeChild(strays[si]);
      }
      if (btn) return;
      var pg = '';
      try { pg = (location.pathname.split('/').pop() || '').toLowerCase(); } catch (e) { }
      if (pg.slice(-9) !== 'park.html') return;   /* 只在首页出现（副本 turbo-park.html 也匹配） */
      styleBtn();
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'xmas-audio';
      btn.setAttribute('aria-label', '圣诞曲开关');
      btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
        '<g class="i-play"><path d="M8.6 5.1v13.8a.85.85 0 0 0 1.3.72l10.7-6.9a.85.85 0 0 0 0-1.44L9.9 4.38a.85.85 0 0 0-1.3.72z"/></g>' +
        '<g class="i-pause"><rect x="7" y="5" width="3.4" height="14" rx="1.2"/><rect x="13.6" y="5" width="3.4" height="14" rx="1.2"/></g>' +
        '</svg>';
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (isPlaying()) {
          /* 正在响 → 关 */
          var at = audio ? (audio.currentTime || 0) : 0;
          onState = false;
          xmasWriteState(false, at);
          syncBtn();
          if (audio) { try { audio.pause(); } catch (er) { } }
          return;
        }
        /* 没在响（含刚关掉、被浏览器拦下、换页回来、音源失败）→ 一律当作“开”并尝试播放 */
        onState = true;
        try {
          if (window.MusicWidget && window.MusicWidget.state && window.MusicWidget.state().playing && window.MusicWidget.pause) window.MusicWidget.pause();
        } catch (er) { }
        var isEnded = !!(ended || (audio && audio.ended));
        var startPos = isEnded ? 0 : (audio ? (audio.currentTime || 0) : resumePos());
        xmasWriteState(true, startPos);
        syncBtn();
        if (audio && !audio.error) {
          if (isEnded) {
            ended = false;
            try { audio.currentTime = 0; } catch (er) { }
          }
          playSafely(audio, false, 0);
          return;
        }
        /* 没有可用的音频对象：优先用提前缓存好的地址，同步创建并 play（保住用户手势） */
        if (audio && audio.error) window.__xmasTrack = null;
        var c = window.__xmasTrack;
        if (c && c.url && Date.now() - c.at < X_URL_TTL) {
          var a = makeAudio(c.url, startPos);
          playSafely(a, false, 0);
        } else {
          startFresh(startPos, false);
        }
      });
      document.body.appendChild(btn);
      syncBtn();
    }

    window.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      syncBtn();
      if (onState && audio && audio.paused) playSafely(audio, false, 0);
    });

    function onHide() { save(); }
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') onHide(); });
    window.addEventListener('pagehide', onHide);

    window.__xmasRebuildBtn = function () {
      btn = null;
      var olds = document.querySelectorAll('.xmas-audio');
      for (var oi = 0; oi < olds.length; oi++) {
        if (olds[oi].parentNode) olds[oi].parentNode.removeChild(olds[oi]);
      }
      var el = document.getElementById('xmas-audio-style');
      if (el && el.parentNode) el.parentNode.removeChild(el);
      buildBtn();
      syncBtn();
    };

    if (isHome) {
      fetchTrackUrl();
      var show = function () { buildBtn(); syncBtn(); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show, { once: true });
      else show();
    }

    if (st.on) {
      setTimeout(function () {
        if (!onState) return;
        try {
          if (window.MusicWidget && window.MusicWidget.state && window.MusicWidget.state().playing) return;
        } catch (e) { }
        var startPos = resumePos();
        var c = window.__xmasTrack;
        if (c && c.url && Date.now() - c.at < X_URL_TTL) {
          var a = makeAudio(c.url, startPos);
          playSafely(a, true, 0);
        } else {
          startFresh(startPos, true);
        }
      }, 1200);
    }
  }

  xmasMusic();

  /* 一直开着页面（含后台标签/缓存恢复）跨过时间窗边界时，刷新一次让主题/音乐按新状态生效 */
  if (!forceOff) {
    var wasActive = scheduled;
    var checkWindowBoundary = function () {
      var now = inWindow();
      if (now !== wasActive) { wasActive = now; location.reload(); }
    };
    setInterval(checkWindowBoundary, 30000);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') checkWindowBoundary();
    });
    window.addEventListener('pageshow', checkWindowBoundary);
  }

  if (html.classList.contains('xmas')) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', build, { once: true });
    } else {
      build();
    }
  }

  /* Turbo 换页后：html 不换，装饰和按钮要按新页面重来 */
  window.__xmasTurbo = function () {
    built = false;
    if (typeof window.__xmasStopSnow === 'function') { window.__xmasStopSnow(); window.__xmasStopSnow = null; }
    var old = document.querySelector('.xmas-deco');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    if (html.classList.contains('xmas')) build();
    if (typeof window.__xmasRebuildBtn === 'function') window.__xmasRebuildBtn();
  };
})();