/* =====================================================================
 *  圣诞主题 · 小王子玻璃球挂件（park.html 正下方）
 *  - 只在 html.xmas（圣诞主题）时显示；平时隐藏、不下载图片、不跑动画
 *  - 换页时先藏住，等样式真正到位、首张姿态图解码完，再算位置并显示：
 *    避免 Turbo 换页瞬间闪出无样式的大图 / 破图 alt 文字，也避免在
 *    样式未到位时量到错误宽高把挂件定到别的位置
 *  - 每次回到首页都按当前视口重新定位（底部居中）；拖动后松手在附近漂浮
 *  - 点击：换姿态 + 台词（全站主字体「唯与你一见倾心」）+ 铃音 + 星光
 * ===================================================================== */
(function () {
  'use strict';

  /* Turbo 换页会重新执行本脚本：只保留一套全局登记，之后走 __xmasBallSync */
  if (window.__xmasBallBoot) {
    if (typeof window.__xmasBallSync === 'function') window.__xmasBallSync();
    return;
  }
  window.__xmasBallBoot = true;

  var QUOTES = [
    "我希望你会永远开心，\n梦见最美好的星星",
    "啊，我又想起了你......",
    "兔子，还有小鸟，\n它们睡在一块儿......",
    "圣诞快乐！",
    "永远做朋友吧",
    "白色的，白色的......",
    "你喜欢雪吗？",
    "请多喝热水！",
    "晚安......"
  ];
  var lastQuoteIdx = -1;

  var active = null;

  function stopActive() {
    if (!active) return;
    var a = active;
    active = null;
    a.stopped = true;
    if (a.rafId) {
      try { cancelAnimationFrame(a.rafId); } catch (e) { }
      if (window.__xmasBallRAF === a.rafId) window.__xmasBallRAF = 0;
      a.rafId = 0;
    }
    if (a.cssTimer) { clearTimeout(a.cssTimer); a.cssTimer = 0; }
    if (a.imgFallback) { clearTimeout(a.imgFallback); a.imgFallback = 0; }
    if (a.poseTimer) { clearTimeout(a.poseTimer); a.poseTimer = 0; }
    if (a.bubbleTimer) { clearTimeout(a.bubbleTimer); a.bubbleTimer = 0; }
    if (a.onResize) {
      try { window.removeEventListener('resize', a.onResize); } catch (e) { }
      if (window.__xmasBallResize === a.onResize) window.__xmasBallResize = null;
    }
    if (a.elStage && a.onDown) {
      try {
        a.elStage.removeEventListener('pointerdown', a.onDown);
        a.elStage.removeEventListener('pointermove', a.onMove);
        a.elStage.removeEventListener('pointerup', a.onUp);
        a.elStage.removeEventListener('pointercancel', a.onCancel);
      } catch (e) { }
    }
  }

  function createInstance(elWidget) {
    var html = document.documentElement;
    var elStage = elWidget.querySelector('#xmasBallStage');
    var elFigure = elWidget.querySelector('#xmasBallFigure');
    var elBubble = elWidget.querySelector('#xmasBallBubble');
    var elSpeechText = elWidget.querySelector('#xmasBallText');
    var elBurst = elWidget.querySelector('#xmasBallBurst');
    var poseImgs = [0, 1, 2, 3, 4].map(function (i) { return elWidget.querySelector('#xmasBallPose' + i); }).filter(Boolean);
    if (!elStage || !elFigure || !elBubble || !elSpeechText || !elBurst) return null;

    var a = {
      el: elWidget,
      elStage: elStage,
      stopped: false,
      rafId: 0,
      cssTimer: 0,
      imgFallback: 0,
      poseTimer: 0,
      bubbleTimer: 0,
      dragging: false,
      moved: false,
      userMoved: false,
      pointerStart: { x: 0, y: 0 },
      dragOrigin: { x: 0, y: 0 },
      pos: { x: 0, y: 0 },
      vel: { x: 0, y: 0 },
      origin: { x: 0, y: 0 },
      lastDrift: { x: 0, y: 0 },
      lastTs: performance.now()
    };

    /* 先藏住（内联样式在 CSS 没到时也生效），等一切就绪再显示 */
    elWidget.classList.remove('is-ready');
    elWidget.style.visibility = 'hidden';

    /* 立刻开始加载姿态图（元素隐藏时加载，不闪破图；alt 已为空） */
    poseImgs.forEach(function (img) {
      var src = img.getAttribute('data-src');
      if (src && !img.getAttribute('src')) img.setAttribute('src', src);
    });

    function playGentleChime() {
      try {
        var audioCtx = window.__xmasBallAudio || null;
        if (!audioCtx) {
          var Ctx = window.AudioContext || window.webkitAudioContext;
          if (!Ctx) return;
          audioCtx = new Ctx();
          window.__xmasBallAudio = audioCtx;
        }
        if (audioCtx.state === "suspended") audioCtx.resume().catch(function () { });

        var now = audioCtx.currentTime;
        var makeTone = function (freq, dur, vol) {
          var osc = audioCtx.createOscillator();
          var gain = audioCtx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime(vol, now + 0.018);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(now);
          osc.stop(now + dur + 0.04);
        };
        makeTone(1318.51, 0.95, 0.048);
        makeTone(2637.02, 0.48, 0.014);
      } catch (e) { }
    }

    function spawnMotes(color, count) {
      var total = count || 5;
      for (var i = 0; i < total; i++) {
        var dot = document.createElement("span");
        dot.className = "particle";
        var angle = (-Math.PI * 0.9) + Math.random() * Math.PI * 0.8;
        var dist = 46 + Math.random() * 44;
        var sz = (2.6 + Math.random() * 2.6).toFixed(1);
        dot.style.setProperty("--sz", sz + "px");
        dot.style.setProperty("--clr", color || "rgba(255, 246, 220, 0.9)");
        dot.style.setProperty("--tx", (Math.cos(angle) * dist).toFixed(1) + "px");
        dot.style.setProperty("--ty", (Math.sin(angle) * dist - 10).toFixed(1) + "px");
        dot.style.setProperty("--dur", (0.95 + Math.random() * 0.45).toFixed(2) + "s");
        elBurst.appendChild(dot);
        setTimeout(function (n) { return function () { if (n.parentNode) n.parentNode.removeChild(n); }; }(dot), 1500);
      }
    }

    function setPose(idx) {
      poseImgs.forEach(function (img, i) { img.classList.toggle("active", i === idx); });
      elStage.classList.toggle("is-wishing", idx === 1);
    }

    function triggerAnimClass(cls) {
      elFigure.classList.remove("anim-wish", "anim-bird", "anim-wave", "anim-wink");
      void elFigure.offsetWidth;
      if (cls) elFigure.classList.add(cls);
    }

    function showBubble(text, dur) {
      elSpeechText.textContent = text;
      elBubble.classList.add("show");
      clearTimeout(a.bubbleTimer);
      a.bubbleTimer = setTimeout(function () { elBubble.classList.remove("show"); }, dur || 3300);
    }

    var nextAction = 1;

    function cycleAction() {
      var k = nextAction;
      nextAction = k >= 4 ? 1 : k + 1;

      clearTimeout(a.poseTimer);
      setPose(k);
      playGentleChime();

      if (k === 1) {
        triggerAnimClass("anim-wish");
        spawnMotes("rgba(255, 236, 184, 0.92)", 5);
      } else if (k === 2) {
        triggerAnimClass("anim-bird");
        spawnMotes("rgba(232, 244, 255, 0.92)", 5);
      } else if (k === 3) {
        triggerAnimClass("anim-wave");
        spawnMotes("rgba(242, 248, 255, 0.88)", 4);
      } else {
        triggerAnimClass("anim-wink");
        spawnMotes("rgba(255, 244, 212, 0.92)", 5);
      }

      var idx = Math.floor(Math.random() * QUOTES.length);
      if (QUOTES.length > 1 && idx === lastQuoteIdx) {
        idx = (idx + 1 + Math.floor(Math.random() * (QUOTES.length - 1))) % QUOTES.length;
      }
      lastQuoteIdx = idx;
      showBubble(QUOTES[idx], 3800);

      a.poseTimer = setTimeout(function () {
        setPose(0);
        triggerAnimClass(null);
      }, 2600);
    }

    function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
    function widgetSize() {
      return { w: elWidget.offsetWidth || 140, h: elWidget.offsetHeight || 182 };
    }

    function applyTransform() {
      var tilt = clamp(a.vel.x * 0.16, -3.5, 3.5);
      elWidget.style.transform =
        "translate3d(" + a.pos.x.toFixed(2) + "px, " + a.pos.y.toFixed(2) + "px, 0) rotate(" + tilt.toFixed(2) + "deg)";
    }

    function safeBottom() {
      try {
        var probe = document.createElement('div');
        probe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom,0px)';
        (elWidget.parentNode || document.body).appendChild(probe);
        var v = parseFloat(window.getComputedStyle(probe).paddingBottom) || 0;
        if (probe.parentNode) probe.parentNode.removeChild(probe);
        return v;
      } catch (e) { return 0; }
    }

    /* 正下方：底部水平居中 */
    function initPosition() {
      var s = widgetSize();
      var gap = 24 + safeBottom();
      var maxX = Math.max(6, window.innerWidth - s.w - 6);
      var maxY = Math.max(6, window.innerHeight - s.h - 6);
      a.origin.x = clamp((window.innerWidth - s.w) / 2, 6, maxX);
      a.origin.y = clamp(window.innerHeight - s.h - gap, 6, maxY);
      a.pos.x = clamp(a.origin.x + a.lastDrift.x, 6, maxX);
      a.pos.y = clamp(a.origin.y + a.lastDrift.y, 6, maxY);
      applyTransform();
    }

    function pokeBall(fromX) {
      /* 玻璃球是刚体：不做任何形变，只给整体一个弹开的位移冲量 */
      var ix = (Math.random() - 0.5) * 5;
      if (typeof fromX === "number") {
        var cx = a.pos.x + widgetSize().w / 2;
        ix += (fromX < cx ? 1 : -1) * (2 + Math.random() * 1.5);
      }
      a.vel.x += ix;
      a.vel.y -= 2.6 + Math.random() * 1.8;
    }

    function onDown(e) {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      a.dragging = true;
      a.moved = false;
      a.pointerStart.x = e.clientX; a.pointerStart.y = e.clientY;
      a.dragOrigin.x = a.pos.x; a.dragOrigin.y = a.pos.y;
      a.vel.x = 0; a.vel.y = 0;
      try { elStage.setPointerCapture(e.pointerId); } catch (err) { }
    }

    function onMove(e) {
      if (!a.dragging) return;
      var dx = e.clientX - a.pointerStart.x;
      var dy = e.clientY - a.pointerStart.y;
      if (!a.moved && Math.hypot(dx, dy) > 6) a.moved = true;
      if (a.moved) {
        var s = widgetSize();
        a.pos.x = clamp(a.dragOrigin.x + dx, 6, Math.max(6, window.innerWidth - s.w - 6));
        a.pos.y = clamp(a.dragOrigin.y + dy, 6, Math.max(6, window.innerHeight - s.h - 6));
        a.vel.x = 0; a.vel.y = 0;
        applyTransform();
      }
    }

    function endDrag(e, cancelled) {
      if (!a.dragging) return;
      a.dragging = false;
      if (cancelled) return;
      if (!a.moved) {
        pokeBall(e.clientX);
        cycleAction();
      } else {
        /* 拖动后让漂移中心以新位置为准，避免被瞬间拉回 */
        a.userMoved = true;
        a.origin.x = a.pos.x - a.lastDrift.x;
        a.origin.y = a.pos.y - a.lastDrift.y;
      }
    }

    function onUp(e) { endDrag(e, false); }
    function onCancel(e) { endDrag(e, true); }
    a.onDown = onDown; a.onMove = onMove; a.onUp = onUp; a.onCancel = onCancel;
    elStage.addEventListener("pointerdown", onDown);
    elStage.addEventListener("pointermove", onMove);
    elStage.addEventListener("pointerup", onUp);
    elStage.addEventListener("pointercancel", onCancel);

    function floatStep(now) {
      if (a.stopped || !elWidget.isConnected) {
        if (window.__xmasBallRAF === a.rafId) window.__xmasBallRAF = 0;
        a.rafId = 0;
        return;
      }
      var dt = Math.min(40, now - a.lastTs) / 16.6667;
      a.lastTs = now;
      if (!a.dragging) {
        var t = now / 1000;
        /* 正下方的小幅漂浮（幅度比独立挂件收小，保持居中靠底） */
        a.lastDrift.x = Math.sin(t * 0.31) * 6 + Math.sin(t * 0.13 + 1.7) * 3;
        a.lastDrift.y = Math.sin(t * 0.24 + 0.6) * 4 + Math.cos(t * 0.17) * 2;
        var tx = a.origin.x + a.lastDrift.x;
        var ty = a.origin.y + a.lastDrift.y;
        var k = 0.010 * dt;
        var damp = Math.pow(0.90, dt);
        a.vel.x = (a.vel.x + (tx - a.pos.x) * k) * damp;
        a.vel.y = (a.vel.y + (ty - a.pos.y) * k) * damp;
        a.pos.x += a.vel.x * dt;
        a.pos.y += a.vel.y * dt;
        var s = widgetSize();
        var cx = clamp(a.pos.x, 6, Math.max(6, window.innerWidth - s.w - 6));
        var cy = clamp(a.pos.y, 6, Math.max(6, window.innerHeight - s.h - 6));
        if (cx !== a.pos.x) { a.pos.x = cx; a.vel.x *= -0.4; }
        if (cy !== a.pos.y) { a.pos.y = cy; a.vel.y *= -0.4; }
        applyTransform();
      }
      a.rafId = requestAnimationFrame(floatStep);
      window.__xmasBallRAF = a.rafId;
    }

    function onResize() {
      if (a.stopped || !elWidget.isConnected) return;
      /* 没被拖动过：视口高度变化时重新贴回正下方（手机地址栏收起/展开） */
      if (!a.userMoved) { initPosition(); return; }
      var s = widgetSize();
      var maxX = Math.max(6, window.innerWidth - s.w - 6);
      var maxY = Math.max(6, window.innerHeight - s.h - 6);
      a.origin.x = clamp(a.origin.x, 6, maxX);
      a.origin.y = clamp(a.origin.y, 6, maxY);
      a.pos.x = clamp(a.pos.x, 6, maxX);
      a.pos.y = clamp(a.pos.y, 6, maxY);
      applyTransform();
    }
    a.onResize = onResize;
    window.__xmasBallResize = onResize;
    window.addEventListener("resize", onResize, { passive: true });

    /* —— 等样式到位（只有 .mascot-widget 变成 fixed 才说明 xmas-ball.css 已生效）—— */
    function cssReady() {
      try {
        return window.getComputedStyle(elWidget).position === 'fixed';
      } catch (e) { return false; }
    }

    function reveal() {
      if (a.stopped || !elWidget.isConnected) return;
      if (!html.classList.contains('xmas')) { stopActive(); return; }
      if (!cssReady()) { a.cssTimer = setTimeout(reveal, 30); return; }
      initPosition();
      elWidget.classList.add('is-ready');
      elWidget.style.visibility = '';
      a.lastTs = performance.now();
      a.rafId = requestAnimationFrame(floatStep);
      window.__xmasBallRAF = a.rafId;
    }

    function waitFirstImage() {
      var first = poseImgs[0];
      if (!first) return reveal();
      var done = false;
      function finish() {
        if (done) return;
        done = true;
        if (a.imgFallback) { clearTimeout(a.imgFallback); a.imgFallback = 0; }
        reveal();
      }
      function decoded() {
        if (first.decode) first.decode().then(finish, finish);
        else finish();
      }
      if (first.complete) {
        if (first.naturalWidth > 0) decoded();
        else finish();
      } else {
        first.addEventListener('load', decoded, { once: true });
        first.addEventListener('error', finish, { once: true });
        /* 慢网兜底：图实在回不来也别永远隐身 */
        a.imgFallback = setTimeout(finish, 2600);
      }
    }

    function pollCss() {
      if (a.stopped || !elWidget.isConnected) return;
      if (!html.classList.contains('xmas')) { stopActive(); return; }
      if (cssReady()) { waitFirstImage(); return; }
      a.cssTimer = setTimeout(pollCss, 30);
    }
    pollCss();

    return a;
  }

  function boot() {
    var html = document.documentElement;
    var el = document.getElementById('xmasBall');
    if (!el || !html.classList.contains('xmas')) {
      stopActive();
      return;
    }
    if (active && active.el === el && el.isConnected) return;
    stopActive();
    active = createInstance(el);
  }
  window.__xmasBallSync = boot;

  function hideForCache() {
    stopActive();
    var el = document.getElementById('xmasBall');
    if (el) {
      el.classList.remove('is-ready');
      el.style.visibility = 'hidden';
      el.style.transform = '';
    }
  }

  document.addEventListener('turbo:load', boot);
  document.addEventListener('turbo:before-render', hideForCache);
  document.addEventListener('turbo:before-cache', hideForCache);
  window.addEventListener('pageshow', function (e) { if (e.persisted) boot(); });

  boot();
})();
