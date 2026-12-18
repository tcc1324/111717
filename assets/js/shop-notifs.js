/* 版本 2026122001
 * 书店 · 统一提醒公共接口
 * 数据来自 shop_notifs 表（文章评论/回复/收藏/购买、课程留言/加入/购买、语鸟评论/购买）。
 * 只负责查询、标记已读、把提醒映射成跳转地址；不做任何写内容操作。
 */
(function () {
  if (window.ShopNotifs) return;

  function api(path, opts) {
    if (!window.Park || typeof window.Park.api !== 'function') throw new Error('need-login');
    return window.Park.api(path, opts || {});
  }
  function uid() {
    try {
      var s = JSON.parse(localStorage.getItem('park.session') || 'null');
      var t = s && s.access_token;
      if (!t) return '';
      var b = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b.length % 4) b += '=';
      return JSON.parse(atob(b)).sub || '';
    } catch (e) { return ''; }
  }
  function mapRow(r) {
    return {
      id: String(r.id || ''),
      kind: r.kind || 'article_comment',
      contentKind: r.content_kind || 'article',
      contentId: String(r.content_id || ''),
      fromUid: r.from_uid || '',
      fromName: r.from_name || '园友',
      body: String(r.body || ''),
      ts: Number(r.ts) || 0,
      read: !!r.is_read
    };
  }
  async function fetchList(who, limit) {
    var r = await api('shop_notifs?select=id,kind,content_kind,content_id,from_uid,from_name,body,ts,is_read&uid=eq.'
      + encodeURIComponent(who) + '&order=ts.desc&limit=' + (limit || 60));
    if (!r || !r.ok) throw new Error('notifs-' + (r ? r.status : 'net'));
    var rows = await r.json();
    return Array.isArray(rows) ? rows.map(mapRow) : [];
  }
  async function markRead(ids) {
    var list = Array.isArray(ids) ? ids : [ids];
    for (var i = 0; i < list.length; i++) {
      try {
        await api('shop_notifs?id=eq.' + encodeURIComponent(list[i]), {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ is_read: true })
        });
      } catch (e) { }
    }
  }
  async function remove(ids) {
    var list = Array.isArray(ids) ? ids : [ids];
    for (var i = 0; i < list.length; i++) {
      var r = await api('shop_notifs?id=eq.' + encodeURIComponent(list[i]), {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' }
      });
      if (!r || !r.ok) throw new Error('notif-del-' + (r ? r.status : 'net'));
    }
  }
  async function markAll(who) {
    try {
      await api('shop_notifs?uid=eq.' + encodeURIComponent(who) + '&is_read=eq.false', {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ is_read: true })
      });
    } catch (e) { }
  }
  function url(n) {
    if (n.contentKind === 'course') return 'course.html#c-' + String(n.contentId || '');
    if (n.contentKind === 'yuniao') return 'yuniao.html#y-' + String(n.contentId || '');
    return 'article.html#r-' + String(n.contentId || '');
  }
  function actionText(n) {
    if (n.kind === 'article_reply') return '回复了你的评论';
    if (n.kind === 'article_fav') return '收藏了你的文章';
    if (n.kind === 'article_buy') return '购买了你的文章';
    if (n.kind === 'course_talk') return '在你的课程下留言';
    if (n.kind === 'course_join') return '加入了你的课程';
    if (n.kind === 'course_buy') return '购买了你的课程';
    if (n.kind === 'yuniao_comment') return '评论了你的语鸟作品';
    if (n.kind === 'yuniao_buy') return '购买了你的语鸟作品';
    return '评论了你的文章';
  }
  function fullText(n) {
    return (n.fromName || '园友') + ' ' + actionText(n);
  }
  function timeText(ts) {
    var d = Date.now() - (Number(ts) || 0), m = Math.floor(d / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return m + ' 分钟前';
    var h = Math.floor(m / 60);
    if (h < 24) return h + ' 小时前';
    var dd = Math.floor(h / 24);
    if (dd < 2) return '昨天';
    if (dd < 7) return dd + ' 天前';
    var t = new Date(ts);
    return (t.getFullYear() === new Date().getFullYear() ? '' : t.getFullYear() + '-') + (t.getMonth() + 1) + '-' + t.getDate();
  }
  window.ShopNotifs = {
    uid: uid,
    fetchList: fetchList,
    markRead: markRead,
    markAll: markAll,
    remove: remove,
    url: url,
    actionText: actionText,
    fullText: fullText,
    timeText: timeText
  };
})();
