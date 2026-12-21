/* 版本 2026122101
 * 书店 · 课程的后端适配：把页面里的 window.claude（Firestore 风格 API）接到 Supabase。
 * 路径映射：
 *   courses/{id}                  → public.course
 *   chapters/{id}                 → public.course_chapter
 *   courses/{cid}/members/{uid}   → public.course_member
 *   courses/{cid}/talk/{id}       → public.course_talk
 *   data/users/{uid}/prefs        → public.course_pref
 *   data/users/{uid}/p-{cid}      → public.course_progress
 *   diag/last                     → 只打日志，不落库
 * 实时：Supabase 未接 Realtime，这里用轮询模拟 onSnapshot。
 */
(function () {
  /* Turbo 换页时本文件会被再次执行：适配器只装一次，第二次只把当前生效的切回课程（轮询/监听不重复挂） */
  if (window.__claudeAdapters && window.__claudeAdapters.course) {
    window.__claudeActive = window.__claudeAdapters.course;
    return;
  }
  var SB = 'https://zvuvncxdyxsgiqurkork.supabase.co';
  var meCache = null, uidCache = null;
  var pollers = [];

  function stopPollers() { pollers.forEach(function (f) { try { f(); } catch (e) { } }); pollers = []; try { if (window.__kcOnStop) window.__kcOnStop(); } catch (e) { } }
  window.__kcStopPollers = stopPollers;
  document.addEventListener('turbo:before-cache', stopPollers);
  document.addEventListener('turbo:before-render', stopPollers);
  if (window.onPageLeave) window.onPageLeave(stopPollers);

  function api(path, opts) {
    if (window.Park && Park.api) return Park.api(path, opts || {});
    throw new Error('need-login');
  }
  async function json(res) {
    var t = '';
    try { t = await res.text(); } catch (e) {}
    if (!res.ok) {
      var msg = '';
      try { var j = JSON.parse(t); msg = j && (j.message || j.hint) || ''; } catch (e) {}
      var err = new Error(msg || ('http ' + res.status));
      err.status = res.status;
      throw err;
    }
    return t ? JSON.parse(t) : null;
  }
  function q(v) { return encodeURIComponent(v); }
  function normPrice(v) { var n = Number(v); if (!isFinite(n) || n <= 0) return 0; return Math.min(1000000, Math.floor(n)); }

  async function sessionUid() {
    if (uidCache) return uidCache;
    var s = await Park.session();
    if (!s) { location.replace('login.html'); throw new Error('need-login'); }
    try {
      var c = s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      uidCache = JSON.parse(atob(c)).sub;
    } catch (e) { throw new Error('bad-token'); }
    return uidCache;
  }

  /* ---------- 单文档 ---------- */
  function doc(path) {
    return {
      async get() {
        var row = null;
        if (/^courses\/[^/]+$/.test(path)) {
          var id = path.split('/')[1];
          var r = await json(await api('course?id=eq.' + q(id) + '&select=*'));
          row = r && r[0];
          return { exists: !!row, data: function () { return row ? Object.assign({}, row.data, { id: row.id, uid: row.uid, pub: row.pub, nm: row.nm, ts: row.ts, price: normPrice(row.price != null ? row.price : (row.data && row.data.price)) }) : {}; } };
        }
        if (/^chapters\/[^/]+$/.test(path)) {
          var cid2 = path.split('/')[1];
          var r2 = await json(await api('course_chapter?id=eq.' + q(cid2) + '&select=*'));
          row = r2 && r2[0];
          return { exists: !!row, data: function () { return row ? Object.assign({}, row.data) : {}; } };
        }
        if (/^data\/users\/[^/]+\/prefs$/.test(path)) {
          var u1 = path.split('/')[2];
          var r3 = await json(await api('course_pref?uid=eq.' + q(u1) + '&select=*'));
          row = r3 && r3[0];
          return { exists: !!row, data: function () { return row ? { joined: row.joined || [] } : {}; } };
        }
        if (/^data\/users\/[^/]+\/p-/.test(path)) {
          var parts = path.split('/');
          var u2 = parts[2], cid3 = parts[3].slice(2);
          var r4 = await json(await api('course_progress?uid=eq.' + q(u2) + '&cid=eq.' + q(cid3) + '&select=*'));
          row = r4 && r4[0];
          return { exists: !!row, data: function () { return row ? Object.assign({}, row.data) : {}; } };
        }
        if (/^courses\/[^/]+\/members\/[^/]+$/.test(path)) {
          var mm = path.split('/');
          var r5 = await json(await api('course_member?cid=eq.' + q(mm[1]) + '&uid=eq.' + q(mm[3]) + '&select=*'));
          row = r5 && r5[0];
          return { exists: !!row, data: function () { return row ? { ts: row.ts } : {}; } };
        }
        if (/^courses\/[^/]+\/talk\/[^/]+$/.test(path)) {
          var tt = path.split('/');
          var r6 = await json(await api('course_talk?id=eq.' + q(tt[3]) + '&select=*'));
          row = r6 && r6[0];
          return { exists: !!row, data: function () { return row ? Object.assign({}, row.data) : {}; } };
        }
        return { exists: false, data: function () { return {}; } };
      },

      async set(data) {
        if (/^courses\/[^/]+$/.test(path)) {
          var id = path.split('/')[1];
          var uid = data.uid || (await sessionUid());
          var row = { id: id, uid: uid, pub: !!data.pub, nm: data.nm || 0, ts: data.ts || Date.now(), price: normPrice(data.price), data: strip(data, ['uid', 'pub', 'nm', 'ts', 'id', 'price']) };
          await json(await api('course?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) }));
          return;
        }
        if (/^chapters\/[^/]+$/.test(path)) {
          var cid = path.split('/')[1];
          var row2 = { id: cid, cid: data.cid, data: strip(data, ['cid']) };
          if (!row2.cid) throw new Error('chapter-needs-cid');
          await json(await api('course_chapter?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row2) }));
          return;
        }
        if (/^data\/users\/[^/]+\/prefs$/.test(path)) {
          var uid2 = path.split('/')[2];
          await json(await api('course_pref?on_conflict=uid', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ uid: uid2, joined: data.joined || [] }) }));
          return;
        }
        if (/^data\/users\/[^/]+\/p-/.test(path)) {
          var pp = path.split('/');
          await json(await api('course_progress?on_conflict=uid,cid', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ uid: pp[2], cid: pp[3].slice(2), data: data }) }));
          return;
        }
        if (/^courses\/[^/]+\/members\/[^/]+$/.test(path)) {
          var mk = path.split('/');
          await json(await api('course_member?on_conflict=cid,uid', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ cid: mk[1], uid: mk[3], ts: data.ts || Date.now() }) }));
          return;
        }
        if (/^courses\/[^/]+\/talk\/[^/]+$/.test(path)) {
          var tk = path.split('/');
          var uid3 = await sessionUid();
          await json(await api('course_talk?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ id: tk[3], cid: tk[1], uid: data.uid || uid3, ts: data.ts || Date.now(), data: strip(data, ['ts']) }) }));
          return;
        }
        /* diag/last 之类：只记日志 */
        (window.__kcDiag = window.__kcDiag || []).push([path, data]);
      },

      async update(data) {
        var id = path.split('/')[1];
        if (/^courses\/[^/]+$/.test(path)) {
          var cur = await this.get();
          if (!cur.exists) throw new Error('not-found');
          var old = cur.data();
          var uid = data.uid || old.uid;
          var merged = Object.assign({}, old, data);
          var row = { uid: uid, pub: !!(data.pub != null ? data.pub : old.pub), nm: data.nm != null ? data.nm : old.nm, ts: data.ts || Date.now(), price: normPrice(merged.price), data: strip(merged, ['uid', 'pub', 'nm', 'ts', 'id', 'price']) };
          var r = await api('course?id=eq.' + q(id), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
          var arr = await json(r);
          if (!arr || !arr.length) throw new Error('not-found');
          return;
        }
        throw new Error('update-unsupported');
      },

      async delete() {
        var r0 = null;
        if (/^courses\/[^/]+$/.test(path)) r0 = await api('course?id=eq.' + q(path.split('/')[1]), { method: 'DELETE' });
        else if (/^chapters\/[^/]+$/.test(path)) r0 = await api('course_chapter?id=eq.' + q(path.split('/')[1]), { method: 'DELETE' });
        else if (/^courses\/[^/]+\/members\/[^/]+$/.test(path)) { var m = path.split('/'); r0 = await api('course_member?cid=eq.' + q(m[1]) + '&uid=eq.' + q(m[3]), { method: 'DELETE' }); }
        else if (/^courses\/[^/]+\/talk\/[^/]+$/.test(path)) r0 = await api('course_talk?id=eq.' + q(path.split('/')[3]), { method: 'DELETE' });
        if (r0 && !r0.ok) {
          var t0 = '';
          try { t0 = await r0.text(); } catch (e) {}
          var msg0 = '';
          try { var j0 = JSON.parse(t0); msg0 = j0 && (j0.message || j0.hint) || ''; } catch (e) {}
          var err0 = new Error(msg0 || ('http ' + r0.status));
          err0.status = r0.status;
          throw err0;
        }
      }
    };
  }

  function strip(obj, keys) { var o = {}; Object.keys(obj).forEach(function (k) { if (keys.indexOf(k) < 0) o[k] = obj[k]; }); return o; }

  /* ---------- 集合 ---------- */
  function query(path) {
    var state = { order: null, dir: 'desc', limit: 100 };
    function build() {
      if (path === 'courses') {
        var uid = uidCache || '00000000-0000-0000-0000-000000000000';
        var qs = 'course?select=*&or=(pub.eq.true,uid.eq.' + uid + ')&order=ts.' + state.dir + '&limit=' + state.limit;
        return qs;
      }
      var m = /^courses\/([^/]+)\/(members|talk)$/.exec(path);
      if (m) {
        if (m[2] === 'members') return 'course_member?cid=eq.' + q(m[1]) + '&select=uid,ts';
        return 'course_talk?cid=eq.' + q(m[1]) + '&select=*&order=ts.' + state.dir + '&limit=' + state.limit;
      }
      return null;
    }
    async function fetchAll() {
      var qs = build();
      if (!qs) return { size: 0, docs: [], sig: '' };
      var rows, pr = null;
      if (path === 'courses' && uidCache) {
        /* 课程列表和「买过的课」同时发请求，不再等列表回来才发（2026-12-21） */
        var pList = Promise.resolve().then(function () { return api(qs); }).then(json);
        var pBuy = Promise.resolve().then(function () { return api('content_purchase?select=content_id&kind=eq.course&buyer=eq.' + q(uidCache)); }).then(json)
          .then(function (x) { return x || []; }, function () { return []; });
        rows = (await pList) || [];
        pr = await pBuy;
        try {
          var have = {};
          rows.forEach(function (r) { have[r.id] = 1; });
          var extra = pr.map(function (x) { return x.content_id; }).filter(function (id) { return id && !have[id]; });
          if (extra.length) {
            var more = (await json(await api('course?id=in.(' + extra.map(q).join(',') + ')&select=*'))) || [];
            rows = rows.concat(more);
          }
        } catch (e) { }
      } else {
        rows = (await json(await api(qs))) || [];
      }
      var sig = JSON.stringify(rows);
      var docs = rows.map(function (r) {
        if (path === 'courses') return { id: r.id, data: function () { return Object.assign({}, r.data, { id: r.id, uid: r.uid, pub: r.pub, nm: r.nm, ts: r.ts, price: normPrice(r.price != null ? r.price : (r.data && r.data.price)) }); } };
        if (/members$/.test(path)) return { id: r.uid, data: function () { return { ts: r.ts }; } };
        return { id: r.id, data: function () { return Object.assign({}, r.data, { ts: r.ts, uid: r.uid || (r.data && r.data.uid) }); } };
      });
      var size = rows.length;
      if (/members$/.test(path)) {
        /* RLS 下普通成员只看得到自己那一行，人数用只读函数 */
        try { size = (await json(await api('rpc/course_member_count', { method: 'POST', body: JSON.stringify({ _cid: path.split('/')[1] }) }))) | 0; } catch (e) { }
      }
      return { size: size, docs: docs, sig: sig + '#' + size };
    }
    var apiObj = {
      limit: function (n) { state.limit = n; return apiObj; },
      orderBy: function (f, dir) { state.order = f; state.dir = dir || 'desc'; return apiObj; },
      get: fetchAll,
      onSnapshot: function (cb, err) {
        var stopped = false, lastSig = null;
        async function tick() {
          if (stopped) return;
          if (document.hidden && lastSig !== null) return;   /* 后台标签页不轮询 */
          try {
            var snap = await fetchAll();
            /* 数据没变就不回调：否则页面会被轮询反复重绘（闪缩） */
            if (snap.sig !== lastSig) { lastSig = snap.sig; cb(snap); }
          } catch (e) { if (err) err(e); }
        }
        tick();
        var t = setInterval(tick, path === 'courses' ? 8000 : 4000);
        pollers.push(function () { stopped = true; clearInterval(t); });
        return function () { stopped = true; clearInterval(t); };
      }
    };
    return apiObj;
  }

  /* ---------- user / assets ---------- */
  var userObj = {
    async id() { return await sessionUid(); },
    async me() {
      if (meCache) return meCache;
      try {
        var uid = await sessionUid();
        var r = await json(await api('profiles?select=id,nickname&id=eq.' + q(uid)));
        meCache = { name: (r && r[0] && r[0].nickname) || '' };
      } catch (e) { meCache = { name: '' }; }
      return meCache;
    },
    async can() { return !!(await Park.session().catch(function () { return null; })); },
    /* 管理员身份不用于「改别人的课」：数据库 RLS 也只允许作者本人改，UI 与后端保持一致 */
    async canEdit() { return false; },
    async isOwner() { return false; },
    async profiles(ids) {
      var out = {};
      if (!ids || !ids.length) return out;
      var rows = null;
      try {
        /* 只读函数：只返回 id + 昵称（profiles 表本身只允许读自己） */
        rows = await json(await api('rpc/course_profiles', { method: 'POST', body: JSON.stringify({ ids: ids }) }));
      } catch (e) { rows = null; }
      if (!rows) {
        try { rows = await json(await api('profiles?select=id,nickname&id=in.(' + ids.map(q).join(',') + ')')); }
        catch (e) { rows = []; }
      }
      (rows || []).forEach(function (p) { out[p.id] = { name: p.nickname || '匿名' }; });
      return out;
    }
  };

  var assetsObj = {
    async upload(blob) {
      var uid = await sessionUid();
      var ext = (blob.type || '').split('/')[1] || 'png';
      var name = 'u/' + uid + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + '.' + ext;
      var r = await Park.sbFetch('/storage/v1/object/course-img/' + name, { method: 'POST', headers: { 'Content-Type': blob.type || 'application/octet-stream', 'x-upsert': 'true' }, body: blob });
      if (!r.ok) throw new Error('upload ' + r.status);
      return { url: SB + '/storage/v1/object/public/course-img/' + name };
    }
  };

  /* 页面适配器共用同一个 window.claude 入口：每个页面的适配器注册进来，
     谁最后执行（=当前页面）谁生效。避免文章/课程互相覆盖。 */
  var mine = {
    db: { collection: query, doc: doc },
    user: userObj,
    assets: assetsObj
  };
  window.__claudeAdapters = window.__claudeAdapters || {};
  window.__claudeAdapters.course = mine;
  window.__claudeActive = mine;
  if (!window.claude || !window.claude.__proxy) {
    window.claude = {
      __proxy: true,
      use: async function (name) {
        var a = window.__claudeActive;
        return a && a[name] ? a[name] : null;
      }
    };
  }
})();
