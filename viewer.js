'use strict';
const C = window.SHOP || {}, SB = C.SB_URL, KEY = C.SB_KEY;
const $ = id => document.getElementById(id);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
let sess = null, tt = null, ROWS = [];
try { sess = JSON.parse(localStorage.getItem('qa_sess')); } catch (e) {}
const say = t => { const x = $('toast'); x.textContent = t; x.hidden = !t; clearTimeout(tt); if (t) tt = setTimeout(() => { x.hidden = true; }, 8000); };
async function token() {
  if (!sess || !sess.a) throw new Error('سجّل الدخول من admin.html أولاً');
  if (Date.now() > sess.e) {
    const r = await fetch(SB + '/auth/v1/token?grant_type=refresh_token', {method: 'POST', headers: {apikey: KEY, 'Content-Type': 'application/json'}, body: JSON.stringify({refresh_token: sess.r})});
    if (!r.ok) throw new Error('انتهت الجلسة، سجّل الدخول من admin.html');
    const d = await r.json();
    sess = {a: d.access_token, r: d.refresh_token, e: Date.now() + (d.expires_in - 60) * 1000, u: (d.user && d.user.id) || sess.u};
    try { localStorage.setItem('qa_sess', JSON.stringify(sess)); } catch (e) {}
  }
  return sess.a;
}
async function call(path, body) {
  const r = await fetch(SB + path, {method: 'POST', headers: {apikey: KEY, Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json'}, body: JSON.stringify(body || {})});
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
  if (!r.ok) { const m = (j && (j.error || j.message)) || ''; throw new Error(r.status === 403 || /forbidden/.test(m) ? 'هذا الحساب غير مصرح له بالمتابعة' : (m || 'خطأ ' + r.status)); }
  return j;
}
const fmt = d => d ? new Date(d).toLocaleDateString('ar-SA-u-ca-gregory') : '—';
function draw() {
  const box = $('list'), q = $('q').value.trim().toLowerCase();
  const rows = ROWS.filter(c => !q || [c.name, c.email, c.slug, c.id].join(' ').toLowerCase().includes(q));
  $('cnt').textContent = '(' + rows.length + ')';
  box.textContent = ''; box.className = '';
  if (!rows.length) { box.className = 'mu'; box.textContent = 'لا يوجد نتائج.'; return; }
  for (const c of rows) {
    const expired = c.expires_at && new Date(c.expires_at) < new Date();
    const live = c.active && !expired, soon = live && c.days_left !== null && c.days_left <= 7;
    const it = el('div', 'item');
    it.appendChild(el('b', '', (c.name ? c.name + ' · ' : '') + c.id));
    it.appendChild(el('div', 'mu', c.email));
    it.appendChild(el('div', 'st ' + (live ? (soon ? 'warn' : 'ok') : 'bad'), (!c.active ? 'موقوف' : expired ? 'منتهٍ' : 'فعّال') + (c.days_left !== null ? ' · متبقي ' + c.days_left + ' يوم' : ' · بلا انتهاء') + ' · ينتهي: ' + fmt(c.expires_at)));
    it.appendChild(el('div', 'mu', 'الرابط: ' + (c.slug || '—') + ' · النوع: ' + (c.kind === 'booking' ? 'حجوزات' : 'متجر')));
    it.appendChild(el('div', 'mu', 'المنتجات: ' + c.products + ' · الطلبات: ' + c.orders + ' · آخر طلب: ' + fmt(c.last_order_at) + ' · أُنشئ: ' + fmt(c.created_at)));
    box.appendChild(it);
  }
}
async function load() {
  try { ROWS = (await call('/rest/v1/rpc/viewer_list_clients')) || []; draw(); }
  catch (e) { const b = $('list'); b.className = 'mu'; b.textContent = e.message; }
}
$('q').addEventListener('input', draw);
load();
