/* ————————————————————————————————————————————————
   私有桶图片（腾讯云 COS lingyu-vault）的前端小助手
   ————————————————————————————————————————————————
   后端：Supabase Edge Function `vault`
     · upload(blob, 'wz'|'yn')  → { key, url }      （url 是 1 小时临时签名，给编辑器立即可见）
     · url(key, id?)            → 签名后的访问地址   （带缓存；key 自己的图不用 id，别人的图要带文章/作品 id）
     · refreshImgs(root, id?)   → 把 root 里所有 <img data-vault="key"> 的 src 换成新签名地址
   存进数据库的图片引用一律是 key（例如 wz/<uid>/<file>.jpg），不存会过期的签名地址。
   ———————————————————————————————————————————————— */
(function () {
  if (window.Vault) return;
  var SB = 'https://zvuvncxdyxsgiqurkork.supabase.co';
  var ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp2dXZuY3hkeXhzZ2lxdXJrb3JrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA5MTg4MzEsImV4cCI6MjEwNjQ5NDgzMX0.t94gMYY277tAPHo65HIctRbIRiMog-JO3Yv8tAa66aA';
  var EP = SB + '/functions/v1/vault';
  var cache = new Map();     // key → { url, exp }
  var waiting = new Map();   // key|id → { key, id, list: [resolve...] }
  var timer = null;

  async function token() {
    try {
      if (window.Park && typeof window.Park.session === 'function') {
        var s = await window.Park.session();
        if (s && s.access_token) return s.access_token;
      }
    } catch (e) {}
    try {
      var raw = JSON.parse(localStorage.getItem('park.session') || 'null');
      return (raw && raw.access_token) || '';
    } catch (e) { return ''; }
  }

  function call(qs, body, extra) {
    return token().then(function (t) {
      if (!t) throw new Error('need-login');
      var h = { 'apikey': ANON, 'Authorization': 'Bearer ' + t };
      if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
      return fetch(EP + qs, { method: 'POST', headers: h, body: body }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok || !j || !j.ok) throw new Error((j && j.msg) || ('vault ' + r.status));
          return j;
        });
      });
    });
  }

  function upload(blob, kind) {
    var type = (blob && blob.type) || 'image/jpeg';
    var ext = /png/.test(type) ? 'png' : (/webp/.test(type) ? 'webp' : (/gif/.test(type) ? 'gif' : 'jpg'));
    /* 两步走：先向 vault 要一个短时上传地址，再由浏览器直传腾讯云 COS。
       Edge Function 出网到 COS 会挂住直到超时（546），所以上传不能在服务端做。 */
    return call('?op=upload-url&kind=' + encodeURIComponent(kind || 'wz') + '&ext=' + ext, '{}', { 'Content-Type': 'application/json' }).then(function (j) {
      if (!j || !j.key || !j.putUrl) throw new Error('没拿到上传地址');
      return fetch(j.putUrl, { method: 'PUT', headers: { 'Content-Type': type }, body: blob }).then(function (r) {
        if (!r.ok) throw new Error('图片上传失败（' + r.status + '）');
        if (j.key && j.url) cache.set(j.key, { url: j.url, exp: Date.now() + ((j.ttl || 3600) - 300) * 1000 });
        return j;
      });
    });
  }

  function signChunk(chunk) {
    return call('?op=sign', JSON.stringify({
      items: chunk.map(function (it) { return it.id ? { key: it.key, id: it.id } : { key: it.key }; })
    }), { 'Content-Type': 'application/json' }).then(function (j) {
      var exp = Date.now() + ((j.ttl || 3600) - 300) * 1000;
      Object.keys(j.urls || {}).forEach(function (k) { cache.set(k, { url: j.urls[k], exp: exp }); });
    });
  }
  function flush() {
    var items = Array.from(waiting.values()); waiting.clear(); timer = null;
    if (!items.length) return;
    var need = items.filter(function (it) {
      var c = cache.get(it.key);
      return !(c && c.exp > Date.now());
    });
    /* 后端一次最多签 60 张，多了要分批，不然超出的那部分永远签不出来 */
    var chunks = [];
    for (var i = 0; i < need.length; i += 60) chunks.push(need.slice(i, i + 60));
    var fire = chunks.reduce(function (p, ch) {
      return p.then(function () { return signChunk(ch).catch(function () {}); });
    }, Promise.resolve());
    fire.then(function () {
      items.forEach(function (it) {
        var c = cache.get(it.key);
        var u = c && c.exp > Date.now() ? c.url : '';
        (it.list || []).forEach(function (fn) { fn(u); });
      });
    });
  }

  function url(key, id) {
    key = String(key || '').replace(/^vault:/, '');
    var c = cache.get(key);
    if (c && c.exp > Date.now()) return Promise.resolve(c.url);
    return new Promise(function (resolve) {
      var wk = key + '|' + (id || '');
      var it = waiting.get(wk);
      if (!it) { it = { key: key, id: id || '', list: [] }; waiting.set(wk, it); }
      it.list.push(resolve);
      if (!timer) timer = setTimeout(flush, 0);
    });
  }

  function refreshImgs(root, id) {
    root = root || document;
    var imgs = [].slice.call(root.querySelectorAll('img[data-vault]'));
    if (!imgs.length) return Promise.resolve(0);
    return Promise.all(imgs.map(function (im) {
      return url(im.getAttribute('data-vault'), id).then(function (u) {
        if (u) im.src = u;
        return u;
      });
    })).then(function (all) { return all.filter(Boolean).length; });
  }

  function remove(keys) {
    var seen = {}, list = [];
    (keys || []).forEach(function (k) {
      k = String(k || '').replace(/^vault:/, '');
      if (k && !seen[k]) { seen[k] = 1; list.push(k); }
    });
    if (!list.length) return Promise.resolve({ deleted: [], skipped: [], failed: [] });
    var chunks = [];
    for (var i = 0; i < list.length; i += 100) chunks.push(list.slice(i, i + 100));
    var out = { deleted: [], skipped: [], failed: [] };
    return chunks.reduce(function (p, ch) {
      return p.then(function () {
        return call('?op=delete', JSON.stringify({ keys: ch }), { 'Content-Type': 'application/json' }).then(function (j) {
          (j.deleted || []).forEach(function (k) { out.deleted.push(k); cache.delete(k); });
          (j.skipped || []).forEach(function (k) { out.skipped.push(k); });
          (j.failed || []).forEach(function (k) { out.failed.push(k); });
          /* 服务端只给「自己的、没被内容引用的」key 发 5 分钟删除地址，浏览器直接删 COS */
          var urls = j.deleteUrls || {};
          return Object.keys(urls).reduce(function (q, k) {
            return q.then(function () {
              return fetch(urls[k], { method: 'DELETE' }).then(function (r) {
                if (r.ok || r.status === 404) { out.deleted.push(k); cache.delete(k); }
                else out.failed.push(k);
              }).catch(function () { out.failed.push(k); });
            });
          }, Promise.resolve());
        }).catch(function () {
          ch.forEach(function (k) { out.failed.push(k); });
        });
      });
    }, Promise.resolve()).then(function () { return out; });
  }

  window.Vault = {
    upload: upload,
    url: url,
    sign: url,
    remove: remove,
    refreshImgs: refreshImgs,
    isRef: function (v) { return /^vault:/.test(String(v || '')); },
    keyOf: function (v) { return String(v || '').replace(/^vault:/, ''); }
  };
})();
