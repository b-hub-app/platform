'use strict';
const C = window.SHOP || {}, SB = C.SB_URL, KEY = C.SB_KEY;
const FN = C.FN || 'create-client';
const $ = id => document.getElementById(id);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
let sess = null, tt = null;
try { sess = JSON.parse(localStorage.getItem('qa_sess')); } catch (e) {}
const say = (t, ok) => { const x = $('toast'); x.textContent = t; x.className = 'toast' + (ok ? ' ok' : ''); x.hidden = !t; clearTimeout(tt); if (t) tt = setTimeout(() => { x.hidden = true; }, ok ? 3000 : 8000); };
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
  if (!r.ok) { const m = (j && (j.error || j.message)) || ''; throw new Error(r.status === 403 || /forbidden/.test(m) ? 'هذا الحساب ليس مديراً عاماً' : (m || 'خطأ ' + r.status)); }
  return j;
}
const base = () => location.origin + location.pathname.replace(/[^/]*$/, '');
const copy = async t => { try { await navigator.clipboard.writeText(t); say('تم النسخ', true); } catch (e) { say('تعذّر النسخ، انسخ يدوياً'); } };
const genPw = () => { const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return Array.from(crypto.getRandomValues(new Uint8Array(12)), x => a[x % a.length]).join(''); };
const fmt = d => d ? new Date(d).toLocaleDateString('ar-SA-u-ca-gregory') : 'بلا انتهاء';

const slugErr = e => { const m = String((e && e.message) || e); return /taken/.test(m) ? 'هذا الرابط محجوز لمتجر آخر' : /reserved/.test(m) ? 'اسم محجوز، اختر غيره' : /bad slug/.test(m) ? 'صيغة غير صحيحة (a-z و0-9 و - ، من 3 إلى 30)' : /forbidden|42501/.test(m) ? 'غير مصرح' : /not found/.test(m) ? 'المتجر غير موجود' : m; };

async function load() {
  const box = $('list');
  try {
    const rows = await call('/rest/v1/rpc/super_list_clients');
    box.textContent = ''; box.className = '';
    if (!rows || !rows.length) { box.className = 'mu'; box.textContent = 'لا يوجد عملاء بعد.'; return; }
    for (const c of rows) {
      const expired = c.expires_at && new Date(c.expires_at) < new Date(), live = c.active && !expired;
      const it = el('div', 'item'), t = el('b', '', (c.name ? c.name + ' · ' : '') + c.id);
      const st = el('div', 'st ' + (live ? 'ok' : 'bad'), (!c.active ? 'موقوف' : expired ? 'منتهٍ' : 'فعّال') + ' · ينتهي: ' + fmt(c.expires_at));
      const acts = el('div', 'acts');
      const b1 = el('button', 'btn', '+30 يوم'), b2 = el('button', 'btn ' + (c.active ? 'd' : ''), c.active ? 'إيقاف' : 'تفعيل'), b3 = el('button', 'btn g', 'نسخ الرابط');
      b1.addEventListener('click', async () => { try { await call('/rest/v1/rpc/super_extend', {p_id: c.id, p_days: 30}); say('تم التمديد', true); load(); } catch (e) { say(e.message); } });
      b2.addEventListener('click', async () => { try { await call('/rest/v1/rpc/super_set_active', {p_id: c.id, p_active: !c.active}); load(); } catch (e) { say(e.message); } });
      b3.addEventListener('click', () => copy(base() + 'index.html?s=' + encodeURIComponent(c.slug || c.id)));
      const b4 = el('button', 'btn g', 'رصيد الذكاء: ' + (c.ai_credits || 0) + ' · مجاني: ' + (c.ai_free_left ?? 4) + ' (+)');
      b4.addEventListener('click', async () => {
        const n = parseInt(prompt('كم رصيداً تضيف لهذا العميل؟ (سالب للخصم)', '10') || '', 10);
        if (!n || n < -1000 || n > 5000) return;
        try { const r = await call('/rest/v1/rpc/super_add_credits', {p_id: c.id, p_n: n}); say('الرصيد الآن: ' + r, true); load(); } catch (e) { say(e.message); }
      });
      const b5 = el('button', 'btn g', 'تغيير الرابط'), b6 = el('button', 'btn g', 'رابط عشوائي');
      b5.addEventListener('click', async () => {
        const v = (prompt('الرابط الجديد (حروف إنجليزية صغيرة وأرقام و - ، من 3 إلى 30):', '') || '').trim().toLowerCase();
        if (!v) return;
        try { await call('/rest/v1/rpc/super_set_slug', {p_id: c.id, p_slug: v}); say('تم تغيير الرابط', true); load(); } catch (e) { say(slugErr(e)); }
      });
      b6.addEventListener('click', async () => {
        if (!confirm('سيتغير الرابط الحالي ويتوقف القديم. متأكد؟')) return;
        try { await call('/rest/v1/rpc/super_reset_slug', {p_id: c.id}); say('تم توليد رابط عشوائي جديد', true); load(); } catch (e) { say(slugErr(e)); }
      });
      acts.append(b1, b2, b3, b4, b5, b6); it.append(t, el('div', 'mu', c.email), el('div', 'mu', 'الرابط: ' + (c.slug || '—')), st, acts); box.appendChild(it);
    }
  } catch (e) { box.className = 'mu'; box.textContent = e.message; }
}

$('mk').addEventListener('click', async () => {
  const id = $('id').value.trim().toLowerCase(), email = $('em').value.trim(), pw = genPw(), b = $('mk');
  if (!id || !email) { say('اكتب رابط المتجر والإيميل'); return; }
  b.disabled = true;
  try {
    await call('/functions/v1/' + FN, {id, email, password: pw, kind: $('kd').value, days: parseInt($('dy').value, 10) || 30});
    const rows2 = await call('/rest/v1/rpc/super_list_clients').catch(() => []); const nc = (rows2 || []).find(r => r.id === id);
    $('cred').textContent = 'لوحة الإدارة: ' + base() + 'admin.html\nالإيميل: ' + email + '\nكلمة المرور المؤقتة: ' + pw + '\nرابط متجرك: ' + base() + 'index.html?s=' + ((nc && nc.slug) || id) + '\nيرجى تغيير كلمة المرور بعد أول دخول.';
    $('res').hidden = false; $('id').value = ''; $('em').value = ''; say('تم إنشاء العميل', true); load();
  } catch (e) { say(e.message); }
  b.disabled = false;
});
$('cp').addEventListener('click', () => copy($('cred').textContent));
load();
