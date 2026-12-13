'use strict';
if (window.top !== window.self) { document.documentElement.hidden = true; try { window.top.location = window.self.location; } catch (e) {} }
const C = window.SHOP || {}, SB = C.SB_URL, KEY = C.SB_KEY;
const MAX_PRODUCTS = 300;
let sess = null, pend = null, SITE = null, SROW = null, SITES = [], fails = 0, lockUntil = 0, idleT = null, lastNew = -1, prodCount = 0;
let S = {}, imgs = {logo: '', cover: ''}, colorIn = null;

const $ = id => document.getElementById(id);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
let tt = null;
const say = (t, ok) => {
  const x = $('toast'); x.textContent = t; x.className = 'toast ' + (ok ? 'ok' : 'err'); x.hidden = !t;
  clearTimeout(tt); if (t) tt = setTimeout(() => { x.hidden = true; }, ok ? 3500 : 9000);
};
const intl = d => /^05\d{8}$/.test(d) ? '966' + d.slice(1) : /^5\d{8}$/.test(d) ? '966' + d : d.replace(/^00/, '');
const toNum = v => parseFloat(String(v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫,]/g, '.'));
const jwtSub = t => { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub || ''; } catch (e) { return ''; } };
const totpOf = u => ((u && u.factors) || []).find(f => f.factor_type === 'totp' && f.status === 'verified');
const allowedImg = u => typeof u === 'string' && !!SB && !!SITE && u.startsWith(SB + '/storage/v1/object/public/products/' + SITE + '/') && !/[\s"'<>]/.test(u);

function saveSess(d) {
  sess = {a: d.access_token, r: d.refresh_token, e: Date.now() + (d.expires_in - 60) * 1000, u: (d.user && d.user.id) || jwtSub(d.access_token) || (sess && sess.u) || ''};
  try { localStorage.setItem('qa_sess', JSON.stringify(sess)); } catch (e) {}
}
function auth(path, body) {
  return fetch(SB + '/auth/v1/' + path, {method: 'POST', headers: {apikey: KEY, 'Content-Type': 'application/json'}, body: JSON.stringify(body)})
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
}
async function token() {
  if (!sess) throw new Error('سجّل الدخول من جديد');
  if (Date.now() > sess.e) {
    try { saveSess(await auth('token?grant_type=refresh_token', {refresh_token: sess.r})); }
    catch (e) { logout(); throw new Error('انتهت الجلسة، سجّل الدخول من جديد'); }
  }
  return sess.a;
}
async function api(path, opt = {}) {
  const t = await token();
  const r = await fetch(SB + '/rest/v1/' + path, {...opt, headers: {apikey: KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json', Prefer: opt.prefer || 'return=minimal'}});
  if (!r.ok) {
    let m = ''; try { const j = await r.json(); m = j.message || j.msg || ''; } catch (e) {}
    throw new Error('خطأ ' + r.status + (m ? ': ' + m : ''));
  }
  const x = await r.text(); return x ? JSON.parse(x) : null;
}
function bump() { clearTimeout(idleT); if (sess) idleT = setTimeout(() => { logout(); say('تم تسجيل الخروج لعدم النشاط'); }, 30 * 60 * 1000); }
['click', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, bump, {passive: true}));
function show(on) { $('login').hidden = on; $('panel').hidden = !on; if (on) bump(); }

async function login() {
  const m = $('lm'), b = $('go'); m.textContent = '';
  if (Date.now() < lockUntil) { m.textContent = 'محاولات كثيرة، انتظر ' + Math.ceil((lockUntil - Date.now()) / 1000) + ' ثانية.'; return; }
  if (!SB || !KEY) { m.textContent = 'لم يتم ربط الموقع بقاعدة البيانات بعد.'; return; }
  b.disabled = true;
  try {
    const d = await auth('token?grant_type=password', {email: $('em').value.trim(), password: $('pw').value});
    const f = totpOf(d.user);
    if (f) { pend = {tok: d.access_token, fid: f.id}; $('pw').value = ''; $('mfalogin').hidden = false; $('mfac').focus(); b.disabled = false; return; }
    saveSess(d); $('pw').value = ''; show(true); bootSite();
  } catch (e) { m.textContent = 'بيانات الدخول غير صحيحة.'; if (++fails >= 5) { lockUntil = Date.now() + 60000; fails = 0; m.textContent = 'محاولات كثيرة، انتظر دقيقة.'; } }
  setTimeout(() => { b.disabled = false; }, 1500);
}
function logout() {
  sess = null; pend = null; SITE = null; SROW = null; SITES = []; lastNew = -1; prodCount = 0;
  try { localStorage.removeItem('qa_sess'); } catch (e) {}
  show(false); $('list').replaceChildren();
}
async function load() {
  try {
    const rows = await api('products?select=*&site_id=eq.' + encodeURIComponent(SITE) + '&order=id');
    prodCount = Array.isArray(rows) ? rows.length : 0;
    $('add').disabled = prodCount >= MAX_PRODUCTS;
    render(rows || []);
  } catch (e) { say(e.message); }
}
async function uploadImg(file, max = 800) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch (e) { throw new Error('صيغة الصورة غير مدعومة، استخدم JPG أو PNG'); }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
  const enc = (t, q) => new Promise(r => cv.toBlob(r, t, q));
  const target = max > 800 ? 150000 : 70000;
  const squeeze = async t => {
    let bl = await enc(t, 0.82);
    for (const q of [0.72, 0.62, 0.52, 0.42]) { if (!bl || bl.size <= target) break; bl = await enc(t, q); }
    return bl;
  };
  const up = async (bl, ext) => {
    const name = Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + '.' + ext;
    const r = await fetch(SB + '/storage/v1/object/products/' + encodeURIComponent(SITE) + '/' + name, {
      method: 'POST',
      headers: {apikey: KEY, Authorization: 'Bearer ' + await token(), 'Content-Type': bl.type, 'cache-control': 'max-age=31536000'},
      body: bl
    });
    return r.ok ? SB + '/storage/v1/object/public/products/' + SITE + '/' + name : null;
  };
  let bl = await squeeze('image/webp'), url = null;
  if (bl && bl.type === 'image/webp' && bl.size <= 400000) url = await up(bl, 'webp');
  if (!url) {
    bl = await squeeze('image/jpeg');
    if (!bl || bl.size > 400000) throw new Error('الصورة كبيرة جداً');
    url = await up(bl, 'jpg');
  }
  if (!url) throw new Error('تعذّر رفع الصورة (تأكد من إعداد التخزين)');
  return url;
}
function row(p) {
  const d = el('div', 'item'), n = el('input'), pr = el('input'), c = el('input'), a = el('input'), ds = el('input'), op = el('input');
  const fld = (label, node) => { const w = el('div', 'f'); w.append(el('label', '', label), node); return w; };
  n.value = p.name || ''; n.maxLength = 80; n.placeholder = 'مثال: بيتزا دجاج أو تيشيرت';
  ds.maxLength = 200; ds.value = p.descr || ''; ds.placeholder = 'وصف قصير يظهر تحت الاسم (حد أقصى 200 حرف)';
  pr.type = 'text'; pr.inputMode = 'decimal'; pr.value = p.price || ''; pr.placeholder = 'مثال: 22';
  c.value = p.cat || ''; c.maxLength = 30; c.placeholder = 'مثال: بيتزا أو ملابس'; c.setAttribute('list', 'cl');
  op.value = p.opts || ''; op.maxLength = 140; op.placeholder = 'مثال: صغير، وسط، كبير (افصل بفاصلة)';
  a.type = 'checkbox'; a.checked = p.active !== false; a.style.width = 'auto';
  const chk = el('label', 'chk', ' ظاهر للزبائن'); chk.prepend(a);
  let img = allowedImg(p.image) ? p.image : '';
  const pv = el('img', 'thumb'); pv.alt = ''; pv.hidden = !img; if (img) pv.src = img;
  const f = el('input'); f.type = 'file'; f.accept = 'image/*';
  f.addEventListener('change', async () => {
    const file = f.files[0]; if (!file) return;
    say('جارٍ رفع الصورة...', true);
    try { img = await uploadImg(file); pv.src = img; pv.hidden = false; say('✅ تم رفع الصورة، اضغط حفظ لتثبيتها', true); }
    catch (e) { say(e.message); }
  });
  const rm = el('button', 'btn g', 'إزالة الصورة'); rm.type = 'button';
  rm.addEventListener('click', () => { img = ''; pv.hidden = true; f.value = ''; });
  const imgLine = el('div', 'line'); imgLine.append(pv, f, rm);
  const save = el('button', 'btn', p.id ? 'حفظ التعديل' : 'إضافة الصنف'), acts = el('div', 'acts');
  save.type = 'button';
  save.addEventListener('click', async () => {
    if (!p.id && prodCount >= MAX_PRODUCTS) { say('تم الوصول للحد الأقصى (' + MAX_PRODUCTS + ' صنف)'); return; }
    const cleanImg = allowedImg(img) ? img : null;
    const body = {
      name: n.value.trim().slice(0, 80),
      cat: c.value.trim().slice(0, 30),
      price: toNum(pr.value),
      active: a.checked,
      image: cleanImg,
      descr: ds.value.trim().slice(0, 200) || null,
      opts: op.value.trim().slice(0, 140) || null
    };
    if (!body.name) { say('اكتب اسم الصنف'); n.focus(); return; }
    if (!body.cat) { say('اكتب القسم'); c.focus(); return; }
    if (!(body.price > 0 && body.price < 10000)) { say('اكتب السعر بالأرقام (مثل 22 أو 7.5)'); pr.focus(); return; }
    save.disabled = true;
    try {
      if (p.id) {
        const updated = await api('products?id=eq.' + p.id + '&site_id=eq.' + encodeURIComponent(SITE), {method: 'PATCH', prefer: 'return=representation', body: JSON.stringify(body)});
        if (!Array.isArray(updated) || !updated.length) throw new Error('الصنف غير موجود أو تم حذفه');
      } else {
        await api('products', {method: 'POST', body: JSON.stringify({...body, site_id: SITE})});
      }
      await load(); say(p.id ? '✅ تم حفظ التعديل' : '✅ تمت إضافة الصنف', true);
    } catch (e) { say(e.message); save.disabled = false; }
  });
  acts.appendChild(save);
  if (p.id) {
    const del = el('button', 'btn d', 'حذف'); del.type = 'button';
    del.addEventListener('click', async () => {
      if (!confirm('حذف هذا الصنف؟')) return;
      try { await api('products?id=eq.' + p.id + '&site_id=eq.' + encodeURIComponent(SITE), {method: 'DELETE'}); await load(); say('تم حذف الصنف', true); } catch (e) { say(e.message); }
    });
    acts.appendChild(del);
  }
  d.append(fld('اسم الصنف / الخدمة', n), fld('السعر (' + (S.cur || 'ر.س') + ')', pr), fld('القسم', c), fld('خيارات إضافية (مقاس / لون / حجم - اختياري)', op), fld('وصف قصير (حتى 200 حرف)', ds), fld('صورة الصنف', imgLine), chk, acts);
  return d;
}
function render(list) {
  const dl = $('cl'); dl.replaceChildren();
  for (const k of new Set(list.map(p => p.cat))) { const o = el('option'); o.value = k; dl.appendChild(o); }
  const b = $('list'); b.replaceChildren(); for (const p of list) b.appendChild(row(p));
}

const FIELDS = [
  ['name', 'اسم المتجر / النشاط', 60], ['tagline', 'الوصف تحت الاسم (اتركه فارغاً للوصف التلقائي)', 120],
  ['announce', 'إعلان يظهر أعلى الصفحة (اختياري)', 120], ['chips', 'الشارات في الواجهة (افصل بينها بفاصلة)', 120],
  ['phone', 'رقم الواتساب والاتصال (مثل 05XXXXXXXX)', 15], ['address', 'العنوان', 120],
  ['hours', 'أوقات العمل (نص يظهر للزبائن)', 120], ['open', 'ساعة الفتح (لشارة مفتوح/مغلق)', 5, 'time'], ['close', 'ساعة الإغلاق (منتصف الليل: 00:00)', 5, 'time'], ['minorder', 'الحد الأدنى للطلب بالريال (للمتاجر)', 8], ['fee', 'رسوم التوصيل بالريال (للمتاجر)', 8], ['unit', 'وحدة السعر (مثل: لليلة، للجلسة، للكيلو) — اتركها فارغة للمتاجر', 20], ['service', 'نوع الخدمة', 160],
  ['cur', 'العملة (مثل: ر.س أو $ أو ل.س)', 10], ['tz', 'المنطقة الزمنية (مثل: Asia/Riyadh أو Asia/Damascus)', 40], ['ig', 'رابط إنستغرام', 100], ['map', 'رابط الموقع على خرائط قوقل', 200]];
const COLORS = ['#c2410c', '#dc2626', '#15803d', '#1d4ed8', '#7c3aed', '#be185d', '#b45309', '#0f172a'];

function imgField(k, label, max) {
  const w = el('div', 'f'), line = el('div', 'line');
  const pv = el('img', 'thumb'); pv.alt = ''; pv.hidden = !imgs[k]; if (imgs[k]) pv.src = imgs[k];
  const f = el('input'); f.type = 'file'; f.accept = 'image/*';
  f.addEventListener('change', async () => {
    const file = f.files[0]; if (!file) return;
    say('جارٍ رفع الصورة...');
    try { imgs[k] = await uploadImg(file, max); pv.src = imgs[k]; pv.hidden = false; say('✅ تم رفع الصورة، اضغط حفظ تصميم الموقع', true); }
    catch (e) { say(e.message); }
  });
  const rm = el('button', 'btn g', 'إزالة'); rm.type = 'button';
  rm.addEventListener('click', () => { imgs[k] = ''; pv.hidden = true; f.value = ''; });
  line.append(pv, f, rm); w.append(el('label', '', label), line); return w;
}
function buildSettings() {
  const f = $('sform'); f.replaceChildren();
  imgs = {logo: allowedImg(S.logo) ? S.logo : '', cover: allowedImg(S.cover) ? S.cover : ''};
  f.append(imgField('logo', 'شعار المتجر (يظهر في الشريط العلوي)', 400), imgField('cover', 'صورة الغلاف (خلفية أعلى الصفحة)', 1200));
  const cw = el('div', 'f'), line = el('div', 'line');
  colorIn = el('input'); colorIn.type = 'color'; colorIn.value = /^#[0-9a-fA-F]{6}$/.test(S.color || '') ? S.color : '#c2410c';
  for (const c of COLORS) { const b = el('button', 'sw'); b.type = 'button'; b.style.background = c; b.addEventListener('click', () => { colorIn.value = c; }); line.appendChild(b); }
  line.appendChild(colorIn); cw.append(el('label', '', 'لون الموقع الرئيسي'), line); f.appendChild(cw);
  for (const [k, label, max, type] of FIELDS) {
    const w = el('div', 'f'), i = el('input'); i.id = 's_' + k; i.maxLength = max; if (type) i.type = type;
    i.value = typeof S[k] === 'string' ? S[k] : '';
    w.append(el('label', '', label), i); f.appendChild(w);
  }
}
async function loadSettings() { S = (SROW && SROW.data) || {}; buildSettings(); }
async function saveSettings() {
  const d = {...S};
  for (const [k, , max] of FIELDS) d[k] = $('s_' + k).value.trim().slice(0, max);
  const rawPh = d.phone.replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace(/\D/g, '');
  if (rawPh) d.phone = intl(rawPh);
  for (const k of ['minorder', 'fee']) { const x = toNum(d[k]); d[k] = x > 0 ? String(x) : ''; }
  d.color = colorIn.value;
  d.logo = allowedImg(imgs.logo) ? imgs.logo : '';
  d.cover = allowedImg(imgs.cover) ? imgs.cover : '';
  if (JSON.stringify(d).length > 22000) { say('حجم بيانات الإعدادات كبير جداً، قلّص النصوص'); return; }
  try {
    await api('sites?id=eq.' + encodeURIComponent(SITE), {method: 'PATCH', body: JSON.stringify({data: d})});
    S = d; if (SROW) SROW.data = d;
    say('✅ تم حفظ تصميم الموقع، حدّث صفحة المتجر لرؤيته', true);
  } catch (e) { say(e.message); }
}
function tab(n) {
  for (const t of ['P', 'S', 'A', 'O', 'C']) { $('tab' + t).hidden = n !== t; $('t' + t.toLowerCase()).className = n === t ? 'btn' : 'btn g'; }
  if (n === 'S') loadSettings();
  if (n === 'A') initAI();
  if (n === 'O') loadOrders();
  if (n === 'C') loadCoupons();
}

const LAB = Object.fromEntries(FIELDS.map(f => [f[0], f[1]])); LAB.color = 'اللون';
const QUICK = ['قيّم متجري وأعطني أهم 5 نصائح', 'كيف أجذب زبائن أكثر؟', 'اقترح وصفاً قصيراً وإعلاناً جذاباً', 'اقترح ألواناً وشارات تناسب نشاطي'];
let chatHist = [];
const curSettings = async () => { const r = await api('sites?select=data&id=eq.' + encodeURIComponent(SITE)); return (r && r[0] && r[0].data) || {}; };
function bubble(t, who) { const b = el('div', 'bub ' + who, t); $('chat').appendChild(b); b.scrollIntoView({block: 'end'}); return b; }
function initAI() {
  if ($('qp').children.length) return;
  for (const q of QUICK) { const b = el('button', 'btn g', q); b.type = 'button'; b.addEventListener('click', () => askAI(q)); $('qp').appendChild(b); }
  bubble('أهلاً! أنا مساعدك. أقدر أقيّم متجرك وأقترح أفكاراً لجذب الزبائن، وأجهّز لك تعديلات (نصوص، ألوان، أصناف) تطبّقها بضغطة زر.', 'bot');
}
function normAction(a) {
  if (!a || typeof a !== 'object') return null;
  const str = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';
  const pr = v => { const x = toNum(v); return x > 0 && x < 10000 ? x : null; };
  if (a.type === 'update_settings' && a.fields && typeof a.fields === 'object') {
    const d = {};
    for (const [k, , max] of FIELDS) if (typeof a.fields[k] === 'string') d[k] = str(a.fields[k], max);
    if (/^#[0-9a-fA-F]{6}$/.test(a.fields.color || '')) d.color = a.fields.color;
    if (d.ig && !/^https:\/\/www\.instagram\.com\/[A-Za-z0-9._]+\/?$/.test(d.ig)) delete d.ig;
    if (d.map && !/^https:\/\/(maps\.app\.goo\.gl\/|www\.google\.com\/maps)/.test(d.map)) delete d.map;
    if (d.phone !== undefined) {
      const p = intl(d.phone.replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace(/\D/g, ''));
      p ? d.phone = p : delete d.phone;
    }
    const ks = Object.keys(d); if (!ks.length) return null;
    return {title: 'تعديل إعدادات الموقع', lines: ks.map(k => LAB[k] + ': ' + d[k]), run: async () => { const nd = {...await curSettings(), ...d}; await api('sites?id=eq.' + encodeURIComponent(SITE), {method: 'PATCH', body: JSON.stringify({data: nd})}); S = nd; if (SROW) SROW.data = nd; }};
  }
  if (a.type === 'add_product') {
    const name = str(a.name, 80), cat = str(a.cat, 30), price = pr(a.price);
    if (!name || !cat || price === null) return null;
    return {title: 'إضافة صنف جديد', lines: ['الاسم: ' + name, 'القسم: ' + cat, 'السعر: ' + price], run: async () => {
      if (prodCount >= MAX_PRODUCTS) throw new Error('تم الوصول للحد الأقصى (' + MAX_PRODUCTS + ' صنف)');
      await api('products', {method: 'POST', body: JSON.stringify({name, cat, price, active: true, site_id: SITE})});
      await load();
    }};
  }
  if (a.type === 'update_product' && Number.isInteger(a.id)) {
    const d = {}, lines = [];
    if (typeof a.name === 'string' && str(a.name, 80)) { d.name = str(a.name, 80); lines.push('الاسم: ' + d.name); }
    if (typeof a.cat === 'string' && str(a.cat, 30)) { d.cat = str(a.cat, 30); lines.push('القسم: ' + d.cat); }
    if (a.price !== undefined && pr(a.price) !== null) { d.price = pr(a.price); lines.push('السعر: ' + d.price); }
    if (typeof a.active === 'boolean') { d.active = a.active; lines.push(a.active ? 'إظهار الصنف' : 'إخفاء الصنف'); }
    if (!lines.length) return null;
    return {title: 'تعديل الصنف رقم ' + a.id, lines, run: async () => {
      const updated = await api('products?id=eq.' + a.id + '&site_id=eq.' + encodeURIComponent(SITE), {method: 'PATCH', prefer: 'return=representation', body: JSON.stringify(d)});
      if (!Array.isArray(updated) || !updated.length) throw new Error('الصنف رقم ' + a.id + ' غير موجود');
      await load();
    }};
  }
  return null;
}
function actionCard(n) {
  const c = el('div', 'act'), b = el('button', 'btn', 'تطبيق'); b.type = 'button';
  c.append(el('b', '', '✨ ' + n.title));
  for (const l of n.lines) c.appendChild(el('div', '', l));
  b.style.marginTop = '8px';
  b.addEventListener('click', async () => {
    b.disabled = true;
    try { await n.run(); b.textContent = '✅ تم التطبيق'; say('✅ تم تطبيق التعديل', true); }
    catch (e) { b.disabled = false; say(e.message); }
  });
  c.appendChild(b); $('chat').appendChild(c); c.scrollIntoView({block: 'end'});
}
async function fetchWithTimeout(url, opt, ms = 45000) {
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, {...opt, signal: ctl.signal}); }
  finally { clearTimeout(tm); }
}
async function askAI(text) {
  text = String(text).trim().slice(0, 600); if (!text) return;
  bubble(text, 'me'); chatHist.push({role: 'user', content: text}); $('ai_in').value = '';
  const wait = bubble('جارٍ التفكير...', 'bot'); $('ai_send').disabled = true;
  try {
    const [ps, st] = await Promise.all([api('products?select=id,name,cat,price,active&site_id=eq.' + encodeURIComponent(SITE) + '&order=id'), curSettings()]);
    const eff = {}; for (const [k] of FIELDS) eff[k] = typeof st[k] === 'string' ? st[k] : '';
    eff.color = st.color || '';
    const r = await fetchWithTimeout(SB + '/functions/v1/assistant', {
      method: 'POST',
      headers: {apikey: KEY, Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json'},
      body: JSON.stringify({messages: chatHist.slice(-10), context: {site: {kind: SROW && SROW.kind, type: S.type || ''}, settings: eff, products: (ps || []).slice(0, 60)}})
    });
    const raw = await r.text(); let d = {}; try { d = JSON.parse(raw); } catch (e) { d = { reply: raw }; }
    if (r.status === 404) throw new Error('المساعد غير مفعّل بعد (لم يُنشأ ملف assistant في Supabase).');
    if (!r.ok) throw new Error('تعذّر الاتصال بالمساعد' + (d.error ? ': ' + d.error : ' (خطأ ' + r.status + ')'));
    wait.textContent = d.reply || d.message || d.text || (raw ? raw : '[رد فارغ من السيرفر]'); chatHist.push({role: 'assistant', content: d.reply || ''});
    for (const a of (Array.isArray(d.actions) ? d.actions : []).slice(0, 5)) { const n = normAction(a); if (n) actionCard(n); }
  } catch (e) { wait.textContent = e.name === 'AbortError' ? 'انتهت مهلة انتظار المساعد، حاول مرة أخرى.' : e.message; wait.classList.add('err'); chatHist.pop(); }
  $('ai_send').disabled = false;
}

const TYPES = Object.fromEntries([
  ['restaurant', '🍽 مطعم', 'shop', 'اطلب وجبتك المفضلة بسهولة', '🍽 وجبات شهية', '#c2410c', ''],
  ['cafe', '☕ مقهى', 'shop', 'قهوتك المفضلة بضغطة زر', '☕ مشروبات وحلويات', '#92400e', ''],
  ['bakery', '🥐 مخبز وحلويات', 'shop', 'طازج كل يوم', '🥐 مخبوزات طازجة', '#b45309', ''],
  ['grocery', '🛒 بقالة وسوبرماركت', 'shop', 'اطلب احتياجاتك ونوصلها لك', '🛒 احتياجات يومية', '#15803d', ''],
  ['pharmacy', '💊 صيدلية', 'shop', 'صحتك أولاً، نوصلها لك', '💊 منتجات صحية', '#0d9488', ''],
  ['flowers', '💐 ورود وهدايا', 'shop', 'أجمل الهدايا لأحبابك', '💐 باقات وهدايا', '#be185d', ''],
  ['clothing', '👗 ملابس وأزياء', 'shop', 'أحدث الموضة بين يديك', '👗 أزياء عصرية', '#7c3aed', ''],
  ['electronics', '📱 إلكترونيات', 'shop', 'أحدث الأجهزة بأفضل الأسعار', '📱 أجهزة وإكسسوارات', '#1d4ed8', ''],
  ['perfumes', '🧴 عطور وعناية', 'shop', 'عطرك المميز', '🧴 عطور وعناية', '#6d28d9', ''],
  ['homebiz', '🏡 أسر منتجة', 'shop', 'صُنع بحب وجودة عالية', '🏡 منتجات منزلية', '#b45309', ''],
  ['laundry', '🧺 مغسلة ملابس', 'shop', 'غسيل وكي سريع ونظيف', '🧺 عناية بالملابس', '#0284c7', ''],
  ['stationery', '📚 مكتبة وقرطاسية', 'shop', 'كل ما تحتاجه للدراسة والعمل', '📚 كتب وأدوات', '#4338ca', ''],
  ['other', '🏪 نشاط آخر', 'shop', 'اطلب بسهولة عبر واتساب', '✨ جودة وخدمة', '#0f172a', ''],
  ['hotel', '🏨 فندق', 'booking', 'احجز إقامتك بكل سهولة', '🛏 غرف مريحة', '#1d4ed8', 'لليلة'],
  ['apartments', '🏠 شقق ومنتجعات', 'booking', 'استمتع بإقامة مريحة', '🏠 وحدات مجهزة', '#0e7490', 'لليلة'],
  ['chalet', '🌴 شاليه واستراحة', 'booking', 'أجواء خاصة ومريحة', '🌴 جلسات ومسابح', '#0f766e', 'لليلة'],
  ['salon', '💇 صالون وتجميل', 'booking', 'احجز موعدك الآن', '💇 خدمات تجميل', '#be185d', 'للجلسة'],
  ['clinic', '🩺 عيادة', 'booking', 'احجز موعدك مع الطبيب', '🩺 رعاية متخصصة', '#0d9488', 'للكشف'],
  ['gym', '🏋️ نادي رياضي', 'booking', 'ابدأ رحلتك الرياضية', '🏋️ تدريب واشتراكات', '#dc2626', 'للاشتراك'],
  ['cars', '🚗 خدمات سيارات', 'booking', 'احجز خدمتك بسهولة', '🚗 صيانة وغسيل', '#334155', 'للخدمة'],
  ['maint', '🔧 صيانة منزلية', 'booking', 'فنيون محترفون لخدمتك', '🔧 صيانة سريعة', '#ea580c', 'للخدمة'],
  ['events', '🎉 قاعات ومناسبات', 'booking', 'احجز مناسبتك معنا', '🎉 قاعات وتجهيزات', '#c026d3', 'للحجز']
].map(([k, label, kind, tagline, chip, color, unit]) => [k, {label, kind, tagline, chips: chip + '،' + (kind === 'booking' ? '📅 احجز بسهولة،💬 الرد عبر واتساب' : '📍 شارك موقعك،💬 الطلب عبر واتساب'), color, unit}]));

const makeQr = (() => {
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 285; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a && b) ? EXP[LOG[a] + LOG[b]] : 0;
  const rsGen = nsym => {
    let g = [1];
    for (let i = 0; i < nsym; i++) {
      const m = [1, EXP[i]], r = new Array(g.length + 1).fill(0);
      for (let a = 0; a < g.length; a++) for (let b = 0; b < 2; b++) r[a + b] ^= mul(g[a], m[b]);
      g = r;
    }
    return g;
  };
  const rsEc = (data, nsym) => {
    const g = rsGen(nsym), buf = new Uint8Array(data.length + nsym);
    buf.set(data);
    for (let i = 0; i < data.length; i++) {
      const c = buf[i];
      if (c) for (let j = 1; j < g.length; j++) buf[i + j] ^= mul(g[j], c);
    }
    return buf.slice(data.length);
  };
  const SPECS = [
    null,
    [1, 21,  26,  7, 1, 0,  17],
    [2, 25,  44, 10, 1, 0,  32],
    [3, 29,  70, 15, 1, 0,  53],
    [4, 33, 100, 20, 1, 0,  78],
    [5, 37, 134, 26, 1, 0, 106],
    [6, 41, 172, 18, 2, 0, 134]
  ];
  const ALIGN = {2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34]};
  const fmtBits = mask => {
    const data = (1 << 3) | mask;
    let rem = data << 10;
    const poly = 0b10100110111;
    for (let i = 14; i >= 10; i--) if ((rem >> i) & 1) rem ^= poly << (i - 10);
    return ((data << 10) | rem) ^ 0b101010000010010;
  };
  const maskFn = m => [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2 + (r * c) % 3) === 0,
    (r, c) => (((r * c) % 2 + (r * c) % 3) % 2) === 0,
    (r, c) => (((r + c) % 2 + (r * c) % 3) % 2) === 0
  ][m];
  const penalty = (mat, n) => {
    let p = 0;
    for (let r = 0; r < n; r++) {
      let run = 1;
      for (let c = 1; c < n; c++) {
        if (mat[r][c] === mat[r][c - 1]) { run++; if (run === 5) p += 3; else if (run > 5) p += 1; }
        else run = 1;
      }
    }
    for (let c = 0; c < n; c++) {
      let run = 1;
      for (let r = 1; r < n; r++) {
        if (mat[r][c] === mat[r - 1][c]) { run++; if (run === 5) p += 3; else if (run > 5) p += 1; }
        else run = 1;
      }
    }
    for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) {
      const v = mat[r][c];
      if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) p += 3;
    }
    return p;
  };
  return text => {
    const bytes = new TextEncoder().encode(String(text));
    const spec = SPECS.find(s => s && bytes.length <= s[6]);
    if (!spec) return null;
    const [, n, totalCw, ecPerBlk, b1, b2] = spec;
    const ccBits = spec[0] < 10 ? 8 : 16;
    const bits = [];
    const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    pushBits(0b0100, 4);
    pushBits(bytes.length, ccBits);
    for (const b of bytes) pushBits(b, 8);
    const dataCwCount = totalCw - ecPerBlk * (b1 + b2);
    const capBits = dataCwCount * 8;
    const term = Math.min(4, capBits - bits.length);
    if (term > 0) pushBits(0, term);
    while (bits.length % 8 !== 0) bits.push(0);
    const pads = [0xEC, 0x11]; let pi = 0;
    while (bits.length < capBits) { pushBits(pads[pi++ % 2], 8); }
    const dataCw = new Uint8Array(dataCwCount);
    for (let i = 0; i < dataCwCount; i++) {
      let v = 0; for (let k = 0; k < 8; k++) v = (v << 1) | bits[i * 8 + k];
      dataCw[i] = v;
    }
    const dBlocks = [], eBlocks = []; let pos = 0;
    const b1DataLen = Math.floor(dataCwCount / (b1 + b2));
    for (let i = 0; i < b1 + b2; i++) {
      const len = i < b1 ? b1DataLen : b1DataLen + 1;
      const blk = dataCw.slice(pos, pos + len); pos += len;
      dBlocks.push(blk); eBlocks.push(rsEc(blk, ecPerBlk));
    }
    const stream = [];
    const maxD = Math.max(...dBlocks.map(b => b.length));
    for (let i = 0; i < maxD; i++) for (const b of dBlocks) if (i < b.length) stream.push(b[i]);
    for (let i = 0; i < ecPerBlk; i++) for (const b of eBlocks) stream.push(b[i]);
    const finalBits = [];
    for (const cw of stream) for (let k = 7; k >= 0; k--) finalBits.push((cw >> k) & 1);
    const base = Array.from({length: n}, () => new Int8Array(n).fill(-1));
    const putFinder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
        const rr = r0 + r, cc = c0 + c;
        if (rr < 0 || rr >= n || cc < 0 || cc >= n) continue;
        const on = (r >= 0 && r <= 6 && (c === 0 || c === 6)) || (c >= 0 && c <= 6 && (r === 0 || r === 6)) || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
        base[rr][cc] = on ? 1 : 0;
      }
    };
    putFinder(0, 0); putFinder(0, n - 7); putFinder(n - 7, 0);
    const ac = ALIGN[spec[0]];
    if (ac) {
      const hasFinder = (r, c) => (r < 8 && c < 8) || (r < 8 && c >= n - 8) || (r >= n - 8 && c < 8);
      for (const r of ac) for (const c of ac) {
        if (hasFinder(r, c)) continue;
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
          base[r + dr][c + dc] = (Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0)) ? 1 : 0;
        }
      }
    }
    for (let i = 8; i < n - 8; i++) {
      if (base[6][i] === -1) base[6][i] = (i % 2 === 0) ? 1 : 0;
      if (base[i][6] === -1) base[i][6] = (i % 2 === 0) ? 1 : 0;
    }
    base[n - 8][8] = 1;
    for (let i = 0; i < 9; i++) {
      if (base[8][i] === -1) base[8][i] = 0;
      if (base[i][8] === -1) base[i][8] = 0;
    }
    for (let i = 0; i < 8; i++) {
      if (base[8][n - 1 - i] === -1) base[8][n - 1 - i] = 0;
      if (base[n - 1 - i][8] === -1) base[n - 1 - i][8] = 0;
    }
    let bi = 0, dir = -1;
    for (let col = n - 1; col > 0; col -= 2) {
      if (col === 6) col = 5;
      for (let row = (dir === -1 ? n - 1 : 0); (dir === -1 ? row >= 0 : row < n); row += dir) {
        for (let dc = 0; dc < 2; dc++) {
          const c = col - dc;
          if (base[row][c] === -1) base[row][c] = (bi < finalBits.length) ? finalBits[bi++] : 0;
        }
      }
      dir = -dir;
    }
    const placeFmt = (mat, m) => {
      const f = fmtBits(m);
      const h1 = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
      for (let i = 0; i < 15; i++) { const [r, c] = h1[i]; mat[r][c] = ((f >> (14 - i)) & 1) ? 1 : 0; }
      const h2 = [[n-1,8],[n-2,8],[n-3,8],[n-4,8],[n-5,8],[n-6,8],[n-7,8],[8,n-8],[8,n-7],[8,n-6],[8,n-5],[8,n-4],[8,n-3],[8,n-2],[8,n-1]];
      for (let i = 0; i < 15; i++) { const [r, c] = h2[i]; mat[r][c] = ((f >> (14 - i)) & 1) ? 1 : 0; }
    };
    let bestMat = null, bestPen = Infinity;
    for (let m = 0; m < 8; m++) {
      const fn = maskFn(m), cand = base.map(r => r.slice());
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        const isFinder = (r < 9 && c < 9) || (r < 9 && c >= n - 8) || (r >= n - 8 && c < 9);
        const isTiming = (r === 6 || c === 6);
        let isAlign = false;
        if (ac) for (const ar of ac) for (const ac0 of ac) if (!((ar < 8 && ac0 < 8) || (ar < 8 && ac0 >= n - 8) || (ar >= n - 8 && ac0 < 8))) if (Math.abs(r - ar) <= 2 && Math.abs(c - ac0) <= 2) isAlign = true;
        if (!isFinder && !isTiming && !isAlign && fn(r, c)) cand[r][c] ^= 1;
      }
      placeFmt(cand, m);
      const pen = penalty(cand, n);
      if (pen < bestPen) { bestPen = pen; bestMat = cand; }
    }
    return bestMat;
  };
})();

function drawQr(text) {
  const cv = $('qrcan'), ctx = cv.getContext('2d'), sz = cv.width;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, sz, sz);
  const mat = makeQr(text);
  if (!mat) {
    ctx.fillStyle = '#111'; ctx.font = '18px Tahoma,sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('الرابط طويل جداً لرمز QR', sz / 2, sz / 2);
    return;
  }
  const n = mat.length, quiet = 4, total = n + quiet * 2;
  const cell = Math.max(2, Math.floor(sz / total)), pad = Math.floor((sz - total * cell) / 2);
  ctx.fillStyle = '#111';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (mat[r][c]) ctx.fillRect(pad + (c + quiet) * cell, pad + (r + quiet) * cell, cell, cell);
  }
}

async function selectSiteRow(row) {
  SROW = row;
  SITE = row.id;
  S = row.data || {};
  lastNew = -1;
  showLink();
  $('tp').textContent = SROW.kind === 'booking' ? '🛎 الغرف والخدمات' : '🍽 الأصناف';
  if (!S.name) wizard(); else $('wiz').hidden = true;
  tab('P');
  await load();
  pollOrders();
}

async function bootSite() {
  try {
    if (!sess || !sess.u) { logout(); return; }
    const rows = await api('sites?select=id,slug,kind,data&owner=eq.' + encodeURIComponent(sess.u) + '&order=created_at');
    SITES = Array.isArray(rows) ? rows : [];
    const none = !SITES.length;
    $('nosite').hidden = !none;
    document.querySelector('.tabs').hidden = none;
    if (none) { $('tabP').hidden = true; return; }
    await selectSiteRow(SITES[0]);
  } catch (e) { say(e.message); }
}

function showLink() {
  const u = location.origin + location.pathname.replace(/[^/]*$/, '') + '?s=' + encodeURIComponent((SROW && SROW.slug) || SITE);
  $('slink').value = u; $('linkbox').hidden = false;
  $('copy').onclick = async () => { try { await navigator.clipboard.writeText(u); say('✅ تم نسخ الرابط', true); } catch (e) { $('slink').select(); say('حدّد الرابط وانسخه يدوياً'); } };
  $('share').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(u), '_blank', 'noopener,noreferrer');
  $('qrbtn').onclick = () => {
    $('qrt').textContent = (S && S.name) || SITE;
    drawQr(u);
    $('qrbox').hidden = false;
  };
  $('qrclose').onclick = () => { $('qrbox').hidden = true; };
  $('qrprint').onclick = () => window.print();
}

function wizard() {
  const w = $('wiz'); w.replaceChildren(); w.hidden = false;
  w.append(el('h2', '', '🚀 لنجهّز موقعك'), el('p', 'hint', 'اختر نوع نشاطك، وسنضبط كل شيء تلقائياً. تقدر تغيّر أي شيء بعد ذلك.'));
  let pick = null; const g = el('div', 'qp'), form = el('div'); form.hidden = true;
  const nm = el('input'), ph = el('input'), go = el('button', 'btn', 'ابدأ'), btns = {};
  nm.maxLength = 60; nm.placeholder = 'اسم نشاطك'; ph.type = 'tel'; ph.inputMode = 'numeric'; ph.maxLength = 15; ph.placeholder = 'رقم الواتساب: 05XXXXXXXX';
  for (const k in TYPES) {
    const b = el('button', 'btn g', TYPES[k].label); b.type = 'button'; btns[k] = b;
    b.addEventListener('click', () => {
      if (pick && pick !== k && !confirm('تغيير نوع النشاط سيحدّث الإعدادات الافتراضية، هل تريد المتابعة؟')) return;
      pick = k; for (const x in btns) btns[x].className = x === k ? 'btn' : 'btn g'; form.hidden = false;
    });
    g.appendChild(b);
  }
  const f1 = el('div', 'f'), f2 = el('div', 'f'), f3 = el('div', 'f');
  f1.append(el('label', '', 'اسم النشاط'), nm); f2.append(el('label', '', 'رقم الواتساب لاستقبال الطلبات'), ph); f3.appendChild(go);
  form.append(f1, f2, f3); w.append(g, form);
  go.type = 'button';
  go.addEventListener('click', async () => {
    const name = nm.value.trim().slice(0, 60), phone = ph.value.replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace(/\D/g, '');
    if (!pick) { say('اختر نوع نشاطك'); return; }
    if (!name) { say('اكتب اسم النشاط'); nm.focus(); return; }
    if (!/^\d{9,15}$/.test(phone)) { say('اكتب رقم واتساب صحيحاً'); ph.focus(); return; }
    const t = TYPES[pick], data = {...S, type: pick, name, tagline: t.tagline, chips: t.chips, color: t.color, unit: t.unit, phone: intl(phone)};
    go.disabled = true;
    try {
      await api('sites?id=eq.' + encodeURIComponent(SITE), {method: 'PATCH', body: JSON.stringify({kind: t.kind, data})});
      SROW.kind = t.kind; SROW.data = data; S = data; w.hidden = true;
      $('tp').textContent = t.kind === 'booking' ? '🛎 الغرف والخدمات' : '🍽 الأصناف';
      say('✅ تم تجهيز موقعك! أضف الآن أصنافك أو اطلب من المساعد أن يقترحها.', true);
    } catch (e) { say(e.message); go.disabled = false; }
  });
}

const STAT = {new: 'جديد', confirmed: 'مؤكد', done: 'تم', cancelled: 'ملغي'};
async function loadOrders() {
  try {
    const rows = await api('orders?select=*&site_id=eq.' + encodeURIComponent(SITE) + '&order=created_at.desc&limit=100');
    const live = rows.filter(o => o.status !== 'cancelled'), day = new Date().toDateString();
    const today = live.filter(o => new Date(o.created_at).toDateString() === day);
    const sum = a => a.reduce((s, o) => s + Number(o.total || 0), 0), top = {};
    for (const o of live) for (const i of (o.items || [])) top[i.name] = (top[i.name] || 0) + (i.qty || 0);
    const best = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0] + ' (' + x[1] + ')').join('، ');
    $('stats').textContent = 'اليوم: ' + today.length + ' طلب بقيمة ' + sum(today).toFixed(2) + ' ' + (S.cur || 'ر.س') + ' — آخر ' + live.length + ' طلب: ' + sum(live).toFixed(2) + ' ' + (S.cur || 'ر.س') + (best ? ' — الأكثر طلباً: ' + best : '');
    const box = $('olist'); box.replaceChildren();
    if (!rows.length) box.appendChild(el('p', 'hint', 'لا توجد طلبات مسجلة بعد.'));
    for (const o of rows) box.appendChild(orderCard(o));
  } catch (e) { say(e.message); }
}
function orderCard(o) {
  const c = el('div', 'item');
  c.appendChild(el('b', '', '#' + o.id + ' · ' + new Date(o.created_at).toLocaleString('ar-SA-u-ca-gregory') + ' · ' + Number(o.total).toFixed(2) + ' ' + (S.cur || 'ر.س')));
  c.appendChild(el('div', 'hint', (o.customer || '') + ' — ' + (o.phone || '')));
  if (o.address) c.appendChild(el('div', 'hint', '📍 ' + o.address));
  if (o.when_text) c.appendChild(el('div', 'hint', '📅 ' + o.when_text));
  c.appendChild(el('div', '', (o.items || []).map(i => i.name + (i.opt ? ' [' + i.opt + ']' : '') + ' × ' + i.qty).join('، ')));
  if (o.note) c.appendChild(el('div', 'hint', '📝 ' + o.note));
  const acts = el('div', 'acts'), link = (t, h) => { const a = el('a', 'btn g', t); a.href = h; a.target = '_blank'; a.rel = 'noopener noreferrer'; acts.appendChild(a); };
  if (o.lat != null && o.lng != null) link('🗺 الموقع', 'https://www.google.com/maps/search/?api=1&query=' + Number(o.lat) + ',' + Number(o.lng));
  const num = String(o.phone || '').replace(/\D/g, '');
  if (num) link('📞 اتصال', 'tel:+' + intl(num));
  const sel = el('select');
  for (const k in STAT) { const op = el('option', '', STAT[k]); op.value = k; sel.appendChild(op); }
  sel.value = o.status;
  sel.addEventListener('change', async () => { try { await api('orders?id=eq.' + o.id + '&site_id=eq.' + encodeURIComponent(SITE), {method: 'PATCH', body: JSON.stringify({status: sel.value})}); say('✅ تم تحديث الحالة', true); } catch (e) { say(e.message); } });
  acts.appendChild(sel); c.appendChild(acts); return c;
}

function showImport(list) {
  const out = $('impout'); out.replaceChildren();
  const avail = Math.max(0, MAX_PRODUCTS - prodCount);
  const ok = list.slice(0, Math.min(80, avail)).map(x => ({
    name: String(x.name || '').trim().slice(0, 80),
    cat: String(x.cat || '').trim().slice(0, 30),
    price: toNum(x.price),
    descr: String(x.descr || '').trim().slice(0, 200) || null
  })).filter(x => x.name && x.cat && x.price > 0 && x.price < 10000);
  if (!ok.length) { say(avail <= 0 ? 'تم بلوغ الحد الأقصى (300 صنف)' : 'لم أستطع قراءة أصناف من الصورة، جرّب صورة أوضح'); return; }
  const c = el('div', 'act'); c.appendChild(el('b', '', '✨ وجدت ' + ok.length + ' صنفاً، راجعها قبل الإضافة:'));
  for (const x of ok) c.appendChild(el('div', '', x.name + ' — ' + x.cat + ' — ' + x.price));
  const b = el('button', 'btn', 'إضافة الكل'); b.type = 'button'; b.style.marginTop = '8px';
  b.addEventListener('click', async () => {
    b.disabled = true;
    try { await api('products', {method: 'POST', body: JSON.stringify(ok.map(x => ({...x, active: true, site_id: SITE})))}); out.replaceChildren(); await load(); say('✅ تمت إضافة ' + ok.length + ' صنفاً', true); }
    catch (e) { say(e.message); b.disabled = false; }
  });
  c.appendChild(b); out.appendChild(c);
}
$('imp').addEventListener('click', () => $('impf').click());
$('impf').addEventListener('change', async () => {
  const f = $('impf').files[0]; $('impf').value = ''; if (!f) return;
  say('جارٍ قراءة القائمة... قد تستغرق نصف دقيقة', true);
  try {
    const bmp = await createImageBitmap(f), k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
    const r = await fetchWithTimeout(SB + '/functions/v1/assistant', {
      method: 'POST',
      headers: {apikey: KEY, Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json'},
      body: JSON.stringify({mode: 'menu', image: cv.toDataURL('image/jpeg', 0.8)})
    }, 25000);
    const d = await r.json().catch(() => ({}));
    if (r.status === 404) throw new Error('المساعد غير مفعّل بعد في Supabase.');
    if (!r.ok) throw new Error(d.error || ('خطأ ' + r.status));
    showImport(Array.isArray(d.items) ? d.items : []);
  } catch (e) { say(e.name === 'AbortError' ? 'انتهت مهلة قراءة الصورة' : e.message); }
});

async function authReq(method, path, body) {
  const r = await fetch(SB + '/auth/v1/' + path, {method, headers: {apikey: KEY, Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json'}, body: body ? JSON.stringify(body) : undefined});
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.msg || d.message || d.error_description || ('خطأ ' + r.status));
  return d;
}
async function mfaVerify(fid, code, tok) {
  const h = {apikey: KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json'};
  const c = await (await fetch(SB + '/auth/v1/factors/' + fid + '/challenge', {method: 'POST', headers: h})).json();
  if (!c.id) throw new Error('challenge');
  const r = await fetch(SB + '/auth/v1/factors/' + fid + '/verify', {method: 'POST', headers: h, body: JSON.stringify({challenge_id: c.id, code})});
  if (!r.ok) throw new Error('code');
  return r.json();
}
$('mfago').addEventListener('click', async () => {
  const m = $('lm'); m.textContent = '';
  try {
    const s2 = await mfaVerify(pend.fid, $('mfac').value.trim(), pend.tok);
    saveSess(s2); pend = null; $('mfac').value = ''; $('mfalogin').hidden = true; show(true); bootSite();
  } catch (e) { m.textContent = 'رمز التحقق غير صحيح.'; }
});
async function mfaPanel() {
  const box = $('mfabox'); box.replaceChildren();
  let f = null;
  try { f = totpOf(await authReq('GET', 'user')); } catch (e) { say(e.message); return; }
  $('mfast').textContent = f ? '✅ مفعّل على حسابك' : 'غير مفعّل';
  const b = el('button', f ? 'btn d' : 'btn', f ? 'إيقاف التحقق بخطوتين' : 'تفعيل التحقق بخطوتين'); b.type = 'button';
  b.addEventListener('click', async () => {
    try {
      if (f) {
        const code = prompt('أدخل رمز التطبيق الحالي لتأكيد الإيقاف'); if (!code) return;
        saveSess(await mfaVerify(f.id, code.trim(), await token())); await authReq('DELETE', 'factors/' + f.id); say('تم إيقاف التحقق بخطوتين', true); mfaPanel(); return;
      }
      const d = await authReq('POST', 'factors', {factor_type: 'totp', friendly_name: 'admin-' + Date.now().toString(36), issuer: 'Site Admin'});
      box.replaceChildren();
      const qr = String((d.totp && d.totp.qr_code) || '');
      if (qr.startsWith('data:image/svg+xml')) { const im = el('img'); im.src = qr; im.alt = 'QR'; im.style.cssText = 'width:200px;height:200px;background:#fff;border-radius:10px;padding:6px;margin-top:8px'; box.appendChild(im); }
      box.appendChild(el('div', 'hint', 'امسح الرمز بتطبيق مصادقة (Google Authenticator أو Microsoft Authenticator)، أو أدخل المفتاح يدوياً: ' + ((d.totp && d.totp.secret) || '')));
      const ci = el('input'); ci.inputMode = 'numeric'; ci.maxLength = 6; ci.placeholder = 'رمز من 6 أرقام';
      const ok = el('button', 'btn', 'تأكيد وتفعيل'); ok.type = 'button'; ok.style.marginTop = '8px';
      ok.addEventListener('click', async () => { try { saveSess(await mfaVerify(d.id, ci.value.trim(), await token())); say('✅ تم تفعيل التحقق بخطوتين', true); mfaPanel(); } catch (e) { say('رمز غير صحيح'); } });
      box.append(ci, ok);
    } catch (e) { say(e.message); }
  });
  box.appendChild(b);
}
$('mfab').addEventListener('click', mfaPanel);

function buildCouponForm() {
  const f = $('cform'); if (f.children.length) return;
  const mk = (label, node) => { const w = el('div', 'f'); w.append(el('label', '', label), node); return w; };
  const code = el('input'); code.id = 'c_code'; code.maxLength = 20; code.placeholder = 'مثال: WELCOME10';
  const kind = el('select'); kind.id = 'c_kind'; for (const [v, t] of [['percent', 'نسبة %'], ['amount', 'مبلغ ثابت (ريال)']]) { const o = el('option', '', t); o.value = v; kind.appendChild(o); }
  const val = el('input'); val.id = 'c_val'; val.inputMode = 'decimal'; val.placeholder = 'مثال: 10';
  const min = el('input'); min.id = 'c_min'; min.inputMode = 'decimal'; min.placeholder = '0';
  const exp = el('input'); exp.id = 'c_exp'; exp.type = 'date';
  const mx = el('input'); mx.id = 'c_max'; mx.inputMode = 'numeric'; mx.placeholder = 'بدون حد';
  const gen = el('button', 'btn g', '🎲 رمز عشوائي'); gen.type = 'button';
  gen.addEventListener('click', () => { code.value = Array.from(crypto.getRandomValues(new Uint8Array(6)), x => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x % 32]).join(''); });
  const add = el('button', 'btn', 'إنشاء الكوبون'); add.type = 'button';
  add.addEventListener('click', async () => {
    const c = code.value.trim().toUpperCase(), v = toNum(val.value), m = toNum(min.value) || 0, n = parseInt(mx.value, 10) || null;
    if (!/^[A-Z0-9]{3,20}$/.test(c)) { say('الرمز: حروف إنجليزية وأرقام فقط (3 إلى 20)'); code.focus(); return; }
    if (!(v > 0) || (kind.value === 'percent' && v > 100)) { say('اكتب قيمة خصم صحيحة'); val.focus(); return; }
    try { await api('coupons', {method: 'POST', body: JSON.stringify({site_id: SITE, code: c, kind: kind.value, value: v, min_order: m, expires_on: exp.value || null, max_uses: n})}); code.value = val.value = min.value = mx.value = exp.value = ''; say('✅ تم إنشاء الكوبون', true); loadCoupons(); }
    catch (e) { say(e.message); }
  });
  const l1 = el('div', 'line'); l1.append(code, gen); const w = el('div', 'f'); w.append(el('label', '', 'رمز الكوبون'), l1);
  f.append(el('b', '', 'كوبون جديد'), w, mk('نوع الخصم', kind), mk('القيمة', val), mk('الحد الأدنى للطلب (اختياري)', min), mk('ينتهي في (اختياري)', exp), mk('أقصى عدد استخدامات (اختياري)', mx), (() => { const x = el('div', 'acts'); x.appendChild(add); return x; })());
}
async function loadCoupons() {
  buildCouponForm();
  try {
    const rows = (await api('coupons?select=*&site_id=eq.' + encodeURIComponent(SITE) + '&order=id.desc')) || [];
    const box = $('clist'); box.replaceChildren();
    if (!rows.length) box.appendChild(el('div', 'hint', 'لا توجد كوبونات بعد.'));
    for (const c of rows) {
      const d = el('div', 'item');
      d.append(el('b', '', c.code + ' — ' + (c.kind === 'percent' ? Number(c.value) + '%' : Number(c.value) + ' ريال')));
      d.appendChild(el('div', 'hint', 'استُخدم ' + c.uses + (c.max_uses ? ' من ' + c.max_uses : '') + ' مرة' + (c.min_order > 0 ? ' · حد أدنى ' + Number(c.min_order) : '') + (c.expires_on ? ' · ينتهي ' + c.expires_on : '')));
      const acts = el('div', 'acts'), t = el('button', 'btn g', c.active ? 'إيقاف' : 'تفعيل'), x = el('button', 'btn d', 'حذف'); t.type = x.type = 'button';
      t.addEventListener('click', async () => { try { await api('coupons?id=eq.' + c.id + '&site_id=eq.' + encodeURIComponent(SITE), {method: 'PATCH', body: JSON.stringify({active: !c.active})}); loadCoupons(); } catch (e) { say(e.message); } });
      x.addEventListener('click', async () => { if (!confirm('حذف الكوبون؟')) return; try { await api('coupons?id=eq.' + c.id + '&site_id=eq.' + encodeURIComponent(SITE), {method: 'DELETE'}); loadCoupons(); } catch (e) { say(e.message); } });
      acts.append(t, x); d.appendChild(acts); box.appendChild(d);
    }
  } catch (e) { say(e.message); }
}

function beep() { try { const c = new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.value = 0.1; o.start(); setTimeout(() => { o.stop(); c.close(); }, 250); } catch (e) {} }
async function pollOrders() {
  if (!sess || !SITE || document.hidden) return;
  try {
    const n = ((await api('orders?select=id&site_id=eq.' + encodeURIComponent(SITE) + '&status=eq.new')) || []).length;
    if (lastNew >= 0 && n > lastNew) {
      beep(); say('🔔 وصل طلب جديد', true);
      if (!$('tabO').hidden) loadOrders();
    }
    lastNew = n; $('to').textContent = '📊 الطلبات' + (n ? ' (' + n + ')' : '');
  } catch (e) {}
}
setInterval(() => { if (!document.hidden) pollOrders(); }, 45000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) pollOrders(); });
$('tc').addEventListener('click', () => tab('C'));

async function changePw() {
  const a = $('np').value, b = $('np2').value;
  if (a.length < 12) { say('كلمة المرور يجب ألا تقل عن 12 خانة'); return; }
  if (a !== b) { say('كلمتا المرور غير متطابقتين'); return; }
  try {
    const r = await fetch(SB + '/auth/v1/user', {method: 'PUT', headers: {apikey: KEY, Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json'}, body: JSON.stringify({password: a})});
    if (!r.ok) throw 0;
    $('np').value = $('np2').value = ''; $('pwbox').hidden = true; say('✅ تم تغيير كلمة المرور', true);
  } catch (e) { say('تعذّر التغيير'); }
}

$('tp').addEventListener('click', () => tab('P'));
$('ts').addEventListener('click', () => tab('S'));
$('ta').addEventListener('click', () => tab('A'));
$('to').addEventListener('click', () => tab('O'));
$('ai_send').addEventListener('click', () => askAI($('ai_in').value));
$('ssave').addEventListener('click', saveSettings);
$('go').addEventListener('click', login);

// ===== استرجاع كلمة المرور =====
let recTok = null, recAt = 0;
$('forgot').addEventListener('click', async () => {
  const m = $('lm'), email = $('em').value.trim();
  if (Date.now() - recAt < 60000) { m.textContent = 'انتظر دقيقة قبل المحاولة مرة أخرى.'; return; }
  if (!/^\S+@\S+\.\S+$/.test(email)) { m.textContent = 'اكتب بريدك الإلكتروني أولاً في الحقل أعلاه.'; return; }
  if (!SB || !KEY) { m.textContent = 'لم يتم ربط الموقع بقاعدة البيانات بعد.'; return; }
  recAt = Date.now();
  try { await auth('recover', {email, redirect_to: location.origin + location.pathname}); } catch (e) {}
  m.textContent = 'إن كان هذا البريد مسجلاً لدينا فقد أرسلنا إليه رابط الاسترجاع. تحقق من الرسائل (وغير المرغوب فيها).';
});
(function () {
  const hs = new URLSearchParams(location.hash.slice(1));
  if (hs.get('type') === 'recovery' && hs.get('access_token')) {
    recTok = hs.get('access_token');
    history.replaceState(null, '', location.pathname + location.search);
    $('rcbox').hidden = false; $('go').hidden = true; $('forgot').hidden = true; $('em').closest('.f').hidden = true; $('pw').closest('.f').hidden = true;
    $('lm').textContent = 'اكتب كلمة مرور جديدة لحسابك.';
  }
})();
$('rsave').addEventListener('click', async () => {
  const m = $('lm'), a = $('rnp').value, b = $('rnp2').value;
  if (a.length < 12) { m.textContent = 'كلمة المرور قصيرة (12 خانة على الأقل).'; return; }
  if (a !== b) { m.textContent = 'كلمتا المرور غير متطابقتين.'; return; }
  $('rsave').disabled = true;
  try {
    const r = await fetch(SB + '/auth/v1/user', {method: 'PUT', headers: {apikey: KEY, Authorization: 'Bearer ' + recTok, 'Content-Type': 'application/json'}, body: JSON.stringify({password: a})});
    if (!r.ok) throw new Error(r.status);
    recTok = null; $('rnp').value = ''; $('rnp2').value = '';
    m.textContent = 'تم تغيير كلمة المرور. سجّل الدخول بها الآن.';
    $('rcbox').hidden = true; $('go').hidden = false; $('forgot').hidden = false; $('em').closest('.f').hidden = false; $('pw').closest('.f').hidden = false;
  } catch (e) { m.textContent = 'انتهت صلاحية الرابط أو كلمة المرور ضعيفة. اطلب رابطاً جديداً.'; $('rsave').disabled = false; }
});
$('pw').addEventListener('keydown', e => { if (e.key === 'Enter') login(); });
$('out').addEventListener('click', logout);
$('pwb').addEventListener('click', () => { $('pwbox').hidden = !$('pwbox').hidden; });
$('pws').addEventListener('click', changePw);
$('add').addEventListener('click', () => {
  if (prodCount >= MAX_PRODUCTS) { say('الحد الأقصى ' + MAX_PRODUCTS + ' صنف'); return; }
  $('list').prepend(row({}));
});

try { const o = JSON.parse(localStorage.getItem('qa_sess')); if (o && o.a && o.r && o.u && SB) { sess = o; show(true); bootSite(); } } catch (e) {}
