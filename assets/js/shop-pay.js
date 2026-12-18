/* 书店 · 月光币购买公共接口
 * 价格、扣款与正文授权都由数据库 RPC / RLS 决定，前端只展示结果。
 */
(function () {
  if (window.ShopPay) return;   /* Turbo 换页会再执行一次：装过就不再装 */
  var nameCache = null;

  function api(path, opts) {
    if (!window.Park || typeof window.Park.api !== 'function') throw new Error('need-login');
    return window.Park.api(path, opts || {});
  }
  function normPrice(v) {
    var n = Number(v);
    if (!isFinite(n) || n <= 0) return 0;
    return Math.min(1000000, Math.floor(n));
  }
  function label(v) {
    var n = normPrice(v);
    return n > 0 ? n + ' 月光币' : '免费';
  }
  function token() {
    try {
      var s = JSON.parse(localStorage.getItem('park.session') || 'null');
      return s && s.access_token ? s.access_token : '';
    } catch (e) { return ''; }
  }
  function uid() {
    var t = token();
    if (!t) return '';
    try {
      var b = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b.length % 4) b += '=';
      return JSON.parse(atob(b)).sub || '';
    } catch (e) { return ''; }
  }
  async function me(force) {
    if (nameCache && !force) return nameCache;
    var id = uid();
    if (!id) return nameCache = { id: '', name: '' };
    try {
      var r = await api('profiles_public?select=id,nickname&id=eq.' + encodeURIComponent(id));
      var rows = r && r.ok ? await r.json() : [];
      nameCache = { id: id, name: (rows && rows[0] && rows[0].nickname) || '' };
    } catch (e) { nameCache = { id: id, name: '' }; }
    return nameCache;
  }
  /* 返回 true 有权限 / false 没权限 / null 没查到（网络或服务出错）。
     查不到时绝不能当成「没买」，否则已购买的人会被当成未购买、看到付费墙。 */
  async function access(kind, id) {
    if (!id) return false;
    for (var attempt = 0; attempt < 2; attempt++) {
      try {
        var r = await api('rpc/content_has_access', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_kind: kind, p_id: String(id) })
        });
        if (r && r.ok) {
          var data = await r.json().catch(function () { return null; });
          if (data === true || data === 'true') return true;
          if (data === false || data === 'false') return false;
        }
      } catch (e) { /* 网络失败等，下面重试或返回 null */ }
      if (attempt === 0) await new Promise(function (res) { setTimeout(res, 500); });
    }
    return null;
  }
  async function buy(kind, id) {
    var r = await api('rpc/content_buy', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_kind: kind, p_id: String(id) })
    });
    var data = await r.json().catch(function () { return null; });
    if (!r.ok) return { ok: false, msg: '购买失败（' + r.status + '）' };
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { } }
    return data || { ok: false, msg: '购买失败，请稍后再试' };
  }
  window.ShopPay = { normPrice: normPrice, label: label, uid: uid, me: me, access: access, buy: buy };
})();
