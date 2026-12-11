'use strict';
let PRODUCTS = [];
const CFG = window.SHOP || {};
const SLUG = String(new URLSearchParams(location.search).get('s') || CFG.SITE || '').toLowerCase();
let SITE = '';
let SITE_OK = /^[a-z0-9][a-z0-9-]{1,38}$/.test(SLUG);
let SITE_P = null;
function ensureSite() {
  if (!SITE_P) SITE_P = (async () => {
    if (!(CFG.SB_URL && CFG.SB_KEY) || !SITE_OK) { SITE_OK = false; return; }
    try {
      const r = await fetch(CFG.SB_URL + '/rest/v1/rpc/resolve_site', {method: 'POST', headers: {apikey: CFG.SB_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify({p_slug: SLUG})});
      if (r.ok) { const id = await r.json(); if (typeof id === 'string' && id) { SITE = id; return; } }
    } catch (e) {}
    SITE_OK = false;
  })();
  return SITE_P;
}
const KINDS = {
  shop: {add: '+ أضف للسلة', open: 'مراجعة الطلب', title: '🛒 مراجعة الطلب', send: 'إرسال الطلب عبر واتساب 💬', head: 'طلب جديد', items: '🛒 *الأصناف:*', total: 'الإجمالي المتوقع'},
  booking: {add: '+ أضف للحجز', open: 'مراجعة الحجز', title: '📅 مراجعة الحجز', send: 'إرسال طلب الحجز عبر واتساب 💬', head: 'طلب حجز جديد', items: '🛎 *المطلوب:*', total: 'التكلفة التقديرية'}
};
let kind = 'shop', siteMsg = '';
const BIZ = ['NAME', 'TAGLINE', 'ANNOUNCE', 'CHIPS', 'PHONE', 'ADDRESS', 'HOURS', 'SERVICE', 'IG', 'MAP', 'COLOR', 'LOGO', 'COVER', 'UNIT', 'AREA', 'OPEN', 'CLOSE', 'MINORDER', 'FEE', 'CUR', 'TZ'];
const MULTI = !!(CFG.SB_URL && CFG.SB_KEY);
if (MULTI) { for (const k of BIZ) delete CFG[k]; document.documentElement.classList.add('ld'); }
let PHONE = String(CFG.PHONE || '').replace(/\D/g, ''), MAX_QTY = 20;
const cart = new Map(), pickedOpt = new Map();
let cat = 'all', lastSend = 0, geo = null, openedAt = 0, coupon = null;

const $ = id => document.getElementById(id);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const cents = p => Math.round(p * 100);
const sar = h => (h / 100).toFixed(2) + ' ' + (CFG.CUR || 'ر.س');
const clean = (s, n) => String(s).replace(/[\u0000-\u001f\u007f<>*_~`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const digits = s => s.replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776).replace(/\D/g, '');
const mapUrl = g => 'https://www.google.com/maps/search/?api=1&query=' + g.la + ',' + g.lo;
const imgOk = u => typeof u === 'string' && !!CFG.SB_URL && u.startsWith(CFG.SB_URL + '/storage/v1/object/public/products/') && !/[\s"'<>]/.test(u);

function openState() {
  const ok = v => /^\d{2}:\d{2}$/.test(v || '');
  if (!ok(CFG.OPEN) || !ok(CFG.CLOSE)) return null;
  const mins = v => +v.slice(0, 2) * 60 + +v.slice(3);
  let now;
  try {
    const [hh, mm] = new Intl.DateTimeFormat('en-GB', {timeZone: CFG.TZ || 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', hour12: false}).format(new Date()).split(':');
    now = (hh === '24' ? 0 : +hh) * 60 + +mm;
  } catch (e) { return null; }
  const a = mins(CFG.OPEN); let z = mins(CFG.CLOSE); if (z <= a) z += 1440;
  const n = now < a ? now + 1440 : now;
  return n >= a && n < z;
}
const isPickup = () => kind === 'shop' && $('mode').value === 'pickup';
const discC = () => coupon ? Math.round(coupon.discount * 100) : 0;
const feeC = () => kind === 'shop' && !isPickup() && total() > 0 ? cents(Math.max(0, parseFloat(CFG.FEE) || 0)) : 0;
const minC = () => kind === 'shop' && !isPickup() ? cents(Math.max(0, parseFloat(CFG.MINORDER) || 0)) : 0;
const intl = d => /^05\d{8}$/.test(d) ? '966' + d.slice(1) : /^5\d{8}$/.test(d) ? '966' + d : d.replace(/^00/, '');

async function loadProducts() {
  try {
    let d;
    if (CFG.SB_URL && CFG.SB_KEY) {
      await ensureSite();
      if (!SITE_OK) { siteMsg = 'رابط المتجر غير صحيح'; renderGrid(); return; }
      try {
        const r = await fetch(CFG.SB_URL + '/rest/v1/rpc/get_public_products', {method: 'POST', headers: {apikey: CFG.SB_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify({p_site: SITE})});
        if (r.ok) d = await r.json();
      } catch (e) {}
    }
    if (!d) for (const u of ['api/products', 'products.json']) {
      try { const r = await fetch(u, {cache: 'no-cache'}); if (r.ok) { d = await r.json(); break; } } catch (e) {}
    }
    if (!Array.isArray(d)) return;
    const ok = d.slice(0, 300)
      .filter(p => p && p.active !== false && Number.isInteger(p.id) && typeof p.name === 'string' && typeof p.cat === 'string' && p.cat.trim() && typeof p.price === 'number' && p.price > 0 && p.price < 10000)
      .map(p => ({
        id: p.id,
        name: clean(p.name, 80),
        cat: clean(p.cat, 30),
        price: p.price,
        image: imgOk(p.image) ? p.image : '',
        descr: clean(String(p.descr || ''), 200),
        opts: String(p.opts || '').split(/[،,]/).map(x => clean(x, 30)).filter(Boolean)
      }));
    if (ok.length) { PRODUCTS = ok; cart.clear(); if (cat !== 'all' && !cats().includes(cat)) cat = 'all'; renderPills(); renderGrid(); update(); }
  } catch (e) {}
}

const cats = () => [...new Set(PRODUCTS.map(p => p.cat))];
function syncDeliveryFields() {
  const bk = kind === 'booking', pk = isPickup();
  $('mw').hidden = bk;
  $('aw').hidden = bk || pk;
  $('lw').hidden = bk || pk;
  $('dw').hidden = !bk;
  if (!$('m1').hidden) renderItems();
}
function applyKind() {
  const K = KINDS[kind];
  $('otxt').textContent = K.open; $('mt').textContent = K.title; $('send').textContent = K.send;
  syncDeliveryFields();
  renderGrid();
}
function applyAll() {
  applyKind();
  PHONE = intl(digits(String(CFG.PHONE || '')));
  const name = CFG.NAME || 'متجرنا', rs = document.documentElement.style;
  document.title = name; $('hname').textContent = name;
  const br = $('brand'); br.replaceChildren();
  if (imgOk(CFG.LOGO)) { const im = el('img'); im.src = CFG.LOGO; im.alt = ''; br.appendChild(im); }
  br.appendChild(el('span', '', name));
  $('hero').textContent = CFG.TAGLINE || ((CFG.AREA ? clean(CFG.AREA, 40) + ' - ' : '') + 'اطلب الآن عبر واتساب');
  const an = clean(CFG.ANNOUNCE || '', 120); $('ann').hidden = !an; $('ann').textContent = an;
  const ch = $('chips'); ch.replaceChildren();
  for (const t of String(CFG.CHIPS || '💬 الطلب عبر واتساب،📍 شارك موقعك').split(/[،,]/).map(x => clean(x, 30)).filter(Boolean).slice(0, 4)) ch.appendChild(el('span', '', t));
  const os = openState(); if (os !== null) ch.appendChild(el('span', 'st', os ? '🟢 مفتوح الآن' : '🔴 مغلق الآن'));
  const c = CFG.COLOR;
  if (/^#[0-9a-fA-F]{6}$/.test(c || '')) {
    const n = parseInt(c.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    rs.setProperty('--pri', c);
    rs.setProperty('--pri2', 'rgb(' + [r, g, b].map(x => Math.round(x * 0.6)).join(',') + ')');
    rs.setProperty('--soft', 'rgba(' + r + ',' + g + ',' + b + ',.14)');
    document.querySelector('meta[name="theme-color"]').content = c;
  }
  const hs = $('heroSec').style;
  if (imgOk(CFG.COVER)) { hs.backgroundImage = 'linear-gradient(rgba(0,0,0,.5),rgba(0,0,0,.5)),url("' + CFG.COVER + '")'; hs.backgroundSize = 'cover'; hs.backgroundPosition = 'center'; }
  else hs.backgroundImage = '';
  initContact();
}

async function loadSite() {
  if (!(CFG.SB_URL && CFG.SB_KEY)) return;
  await ensureSite();
  if (!SITE_OK) return;
  try {
    let row = null;
    const rr = await fetch(CFG.SB_URL + '/rest/v1/rpc/get_public_site', {
      method: 'POST',
      headers: {apikey: CFG.SB_KEY, 'Content-Type': 'application/json'},
      body: JSON.stringify({p_site: SITE})
    });
    if (rr.ok) {
      row = await rr.json();
    } else {
      const r = await fetch(CFG.SB_URL + '/rest/v1/sites?select=kind,data&active=eq.true&id=eq.' + encodeURIComponent(SITE), {headers: {apikey: CFG.SB_KEY}});
      if (r.ok) row = (await r.json())[0] || null;
    }
    if (!row) { siteMsg = 'الخدمة متوقفة مؤقتاً أو المتجر غير موجود'; PRODUCTS = []; renderPills(); renderGrid(); return; }
    kind = Object.hasOwn(KINDS, row.kind) ? row.kind : 'shop';
    const S = row.data;
    if (!S || typeof S !== 'object') { applyAll(); return; }
    const t = (k, n) => typeof S[k] === 'string' ? clean(S[k], n) : null;
    const u = (k, n) => typeof S[k] === 'string' ? S[k].trim().slice(0, n) : null;
    const ph = u('phone', 15);
    const map = {
      NAME: t('name', 60), TAGLINE: t('tagline', 120), ANNOUNCE: t('announce', 120), CHIPS: t('chips', 120),
      PHONE: ph === null ? null : digits(ph), ADDRESS: t('address', 120), HOURS: t('hours', 120), SERVICE: t('service', 160),
      IG: u('ig', 100), MAP: u('map', 200), COLOR: u('color', 7), UNIT: t('unit', 20), OPEN: u('open', 5),
      CLOSE: u('close', 5), MINORDER: t('minorder', 8), FEE: t('fee', 8), CUR: t('cur', 10), TZ: u('tz', 40),
      LOGO: u('logo', 300), COVER: u('cover', 300)
    };
    for (const k in map) if (map[k] !== null) CFG[k] = map[k];
    applyAll();
  } catch (e) {}
}

function initContact() {
  const num = intl(digits(String(CFG.PHONE || ''))), box = $('cbtns'); box.replaceChildren(); $('info').replaceChildren(); $('contact').hidden = false;
  const add = (txt, href, cls) => { const a = el('a', cls || '', txt); a.href = href; if (href.startsWith('https')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } box.appendChild(a); };
  if (num) { add('📞 اتصال', 'tel:+' + num); add('💬 واتساب', 'https://wa.me/' + num, 'wa'); }
  if (/^https:\/\/(maps\.app\.goo\.gl\/|www\.google\.com\/maps)/.test(CFG.MAP || '')) add('📍 الموقع على الخريطة', CFG.MAP);
  if (/^https:\/\/www\.instagram\.com\/[A-Za-z0-9._]+\/?$/.test(CFG.IG || '')) add('📷 إنستغرام', CFG.IG);
  for (const t of [CFG.ADDRESS, CFG.HOURS, CFG.SERVICE]) if (t) $('info').appendChild(el('div', '', clean(t, 160)));
  if (!box.children.length && !$('info').children.length) $('contact').hidden = true;
}
function renderPills() {
  const b = $('pills'); b.replaceChildren();
  for (const k of ['all', ...cats()]) {
    const x = el('button', 'pill' + (k === cat ? ' on' : ''), k === 'all' ? 'الكل' : k); x.type = 'button';
    x.addEventListener('click', () => { cat = k; renderPills(); renderGrid(); });
    b.appendChild(x);
  }
}
function renderGrid() {
  const s = clean($('q').value, 40).toLowerCase();
  const list = PRODUCTS.filter(p => (cat === 'all' || p.cat === cat) && p.name.toLowerCase().includes(s));
  const g = $('grid'); g.replaceChildren();
  if (!list.length) { g.appendChild(el('div', 'empty', siteMsg || (PRODUCTS.length ? 'لا توجد منتجات مطابقة' : 'لم تُضف منتجات بعد'))); return; }
  for (const p of list) {
    const c = el('div', 'card'), body = el('div', 'cb'), top = el('div'), ic = el('div', 'ic');
    if (imgOk(p.image)) { const im = el('img'); im.src = p.image; im.alt = p.name; im.loading = 'lazy'; ic.appendChild(im); } else ic.textContent = '🛍️';
    top.append(el('small', '', p.cat), el('h3', '', p.name));
    if (p.descr) top.appendChild(el('p', 'desc', p.descr));
    if (p.opts && p.opts.length) {
      const sel = el('select', 'opt-sel');
      if (!pickedOpt.has(p.id)) pickedOpt.set(p.id, p.opts[0]);
      for (const o of p.opts) { const op = el('option', '', o); op.value = o; sel.appendChild(op); }
      sel.value = pickedOpt.get(p.id);
      sel.addEventListener('change', () => pickedOpt.set(p.id, sel.value));
      top.appendChild(sel);
    }
    const q = cart.get(p.id) || 0;
    let act;
    if (q) {
      act = el('div', 'step');
      const m = el('button', '', '−'), pl = el('button', '', '+'); m.type = pl.type = 'button'; m.setAttribute('aria-label', 'إنقاص الكمية'); pl.setAttribute('aria-label', 'زيادة الكمية');
      m.addEventListener('click', () => setQty(p.id, q - 1));
      pl.addEventListener('click', () => setQty(p.id, q + 1));
      act.append(pl, el('span', '', String(q)), m);
    } else {
      act = el('button', 'btn', KINDS[kind].add); act.type = 'button';
      act.addEventListener('click', () => setQty(p.id, 1));
    }
    body.append(top, el('div', 'price', sar(cents(p.price)) + (CFG.UNIT ? ' / ' + clean(CFG.UNIT, 20) : '')), act);
    c.append(ic, body); g.appendChild(c);
  }
}
function setQty(id, q) {
  q = Math.max(0, Math.min(MAX_QTY, q | 0));
  if (!PRODUCTS.some(p => p.id === id)) return;
  q ? cart.set(id, q) : cart.delete(id);
  update(); renderGrid();
}
function total() {
  let t = 0;
  for (const [id, q] of cart) {
    const p = PRODUCTS.find(x => x.id === id);
    if (p) t += cents(p.price) * q;
  }
  return t;
}
function update() {
  if (coupon) { coupon = null; $('cpm').style.color = 'var(--mu)'; $('cpm').textContent = 'تغيّرت الكمية — أعد تطبيق الكوبون'; }
  let n = 0; for (const q of cart.values()) n += q;
  $('count').textContent = n; $('total').textContent = sar(total());
  if (!$('m1').hidden) renderItems();
}
function renderItems() {
  const b = $('items'); b.replaceChildren();
  if (!cart.size) { closeAll(); return; }
  for (const [id, q] of cart) {
    const p = PRODUCTS.find(x => x.id === id);
    if (!p) continue;
    const r = el('div', 'row'), m = el('div', 'mini');
    const mi = el('button', '', '−'), pl = el('button', '', '+'); mi.type = pl.type = 'button'; mi.setAttribute('aria-label', 'إنقاص الكمية'); pl.setAttribute('aria-label', 'زيادة الكمية');
    mi.addEventListener('click', () => setQty(id, q - 1));
    pl.addEventListener('click', () => setQty(id, q + 1));
    m.append(pl, el('span', '', String(q)), mi);
    const optTxt = pickedOpt.get(id) ? ' (' + pickedOpt.get(id) + ')' : '';
    r.append(el('span', '', p.name + optTxt), m); b.appendChild(r);
  }
  const fee = feeC(), mn = minC(), dc = discC();
  if (fee) b.appendChild(el('div', 'row', 'رسوم التوصيل: ' + sar(fee)));
  if (dc) b.appendChild(el('div', 'row', 'الخصم: -' + sar(dc)));
  b.appendChild(el('div', 'row t', 'الإجمالي: ' + sar(Math.max(0, total() + fee - dc))));
  if (mn && total() < mn) b.appendChild(el('div', 'row', '⚠️ الحد الأدنى للطلب ' + sar(mn)));
  if (openState() === false) b.appendChild(el('div', 'row', '⏰ المحل مغلق الآن، سيُعالج طلبك عند الفتح.'));
}
function closeAll() { $('m1').hidden = true; }
function openOrder() {
  if (!cart.size) return;
  for (const i of ['en', 'ep', 'ea']) $(i).textContent = '';
  openedAt = Date.now(); $('m1').hidden = false; syncDeliveryFields(); renderItems();
  const bx = document.querySelector('#m1 .box'); bx.tabIndex = -1; bx.focus();
}
function getLoc() {
  const b = $('loc'), m = $('el'); m.textContent = '';
  if (!navigator.geolocation) { m.textContent = 'المتصفح لا يدعم تحديد الموقع'; return; }
  b.disabled = true; b.textContent = '⏳ جارٍ تحديد موقعك...';
  navigator.geolocation.getCurrentPosition(pos => {
    const la = pos.coords.latitude, lo = pos.coords.longitude;
    if (Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180) {
      const acc = Math.round(pos.coords.accuracy || 0);
      geo = {la: la.toFixed(6), lo: lo.toFixed(6), acc};
      b.textContent = '✅ تم تحديد موقعك'; b.classList.add('ok');
      const a = el('a', '', ' افتح للتأكد على الخريطة'); a.href = mapUrl(geo); a.target = '_blank'; a.rel = 'noopener noreferrer';
      m.style.color = acc > 150 ? '' : 'var(--pri)';
      m.replaceChildren(document.createTextNode(acc ? 'الدقة تقريباً ' + acc + ' متر.' + (acc > 150 ? ' الدقة منخفضة، فعّل GPS أو اكتب العنوان أيضاً.' : '') : ''), a);
    }
    b.disabled = false;
  }, () => {
    b.disabled = false; b.textContent = '📍 مشاركة موقعي الحالي';
    m.textContent = 'تعذّر تحديد الموقع. فعّل الموقع واسمح للمتصفح، أو اكتب العنوان.';
  }, {enableHighAccuracy: true, timeout: 12000, maximumAge: 0});
}
const BIZ_ERR = {'rate limit': 'محاولات كثيرة، انتظر قليلاً', 'below minimum': 'الحد الأدنى للطلب لم يتحقق', 'coupon invalid': 'الكوبون غير صالح', 'bad phone': 'رقم الجوال غير صحيح', 'bad name': 'أدخل اسمك', 'item not found': 'أحد الأصناف لم يعد متاحاً، حدّث الصفحة', 'default': 'تعذّر إرسال الطلب، حاول بعد قليل'};
async function rpc(fn, body, ms) {
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), ms || 7000);
  try {
    const r = await fetch(CFG.SB_URL + '/rest/v1/rpc/' + fn, {method: 'POST', signal: ctl.signal, headers: {apikey: CFG.SB_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    const d = await r.json().catch(() => ({}));
    return {ok: r.ok, d};
  } catch (e) { return {ok: false, d: {}}; } finally { clearTimeout(tm); }
}
async function placeOrder(p) {
  if (!(CFG.SB_URL && CFG.SB_KEY && SITE_OK)) return null;
  const r = await rpc('place_order', {p_site: SITE, p_items: p.items, p_customer: p.customer, p_coupon: p.coupon});
  if (r.ok) return r.d;
  if (r.d && r.d.code === 'P0001') { const e = new Error(BIZ_ERR[r.d.message] || BIZ_ERR.default); e.biz = true; throw e; }
  return null;
}
async function applyCoupon() {
  const code = clean($('cp').value, 20).replace(/\s/g, ''), m = $('cpm');
  coupon = null; m.textContent = ''; m.style.color = '';
  if (code && CFG.SB_URL && CFG.SB_KEY && SITE_OK) {
    const r = await rpc('check_coupon', {p_site: SITE, p_code: code, p_subtotal: total() / 100});
    const d = r.d || {};
    if (r.ok && d.ok) { coupon = {code: d.code, discount: Number(d.discount)}; m.style.color = 'var(--pri)'; m.textContent = 'تم تطبيق الخصم: ' + sar(Math.round(coupon.discount * 100)); }
    else m.textContent = d.msg === 'expired' ? 'انتهت صلاحية الكوبون' : d.msg === 'used up' ? 'استُنفد الكوبون' : d.msg === 'min' ? 'الحد الأدنى لهذا الكوبون ' + sar(Math.round(Number(d.min) * 100)) : 'الكوبون غير صالح';
  } else if (code) m.textContent = 'الكوبون غير صالح';
  renderItems();
}

let sending = false;
async function send() {
  if (sending) return;
  if (!PHONE) { $('ea').textContent = 'رقم واتساب النشاط لم يُضبط بعد'; return; }
  const bk = kind === 'booking', pk = isPickup(), K = KINDS[kind];
  if ($('hp').value) return;
  if (Date.now() - openedAt < 1500) { $('ea').textContent = 'لحظة من فضلك، راجع طلبك ثم أعد الضغط'; return; }
  const mn = minC(); if (mn && total() < mn) { $('ea').textContent = 'الحد الأدنى للطلب ' + sar(mn); return; }
  const name = clean($('n').value, 40), phone = digits($('p').value), addr = clean($('a').value, 120), note = clean($('t').value, 200), when = clean($('dt').value, 60);
  $('en').textContent = name ? '' : 'أدخل اسمك';
  const phOk = /^\d{9,15}$/.test(phone);
  $('ep').textContent = phOk ? '' : 'رقم الجوال غير صحيح';
  const placeOk = bk ? !!when : (pk ? true : !!(addr || geo));
  $('ea').textContent = placeOk ? '' : (bk ? 'اكتب التاريخ أو الموعد المطلوب' : 'اكتب العنوان أو شارك موقعك');
  if (!name || !phOk || !placeOk) return;
  if (Date.now() - lastSend < 5000) return;
  lastSend = Date.now(); sending = true;
  const btn = $('send'); btn.disabled = true;
  let ord = null;
  try {
    ord = await placeOrder({
      items: [...cart].map(([id, q]) => ({id, qty: q, opt: pickedOpt.get(id) || ''})),
      customer: {name, phone, address: pk ? 'استلام من الفرع' : addr, when, note, lat: pk ? null : (geo ? geo.la : null), lng: pk ? null : (geo ? geo.lo : null)},
      coupon: coupon ? coupon.code : null
    });
  } catch (e) { $('ea').textContent = e.message; sending = false; btn.disabled = false; return; }
  const fee = ord ? Math.round(ord.fee * 100) : feeC(), dc = ord ? Math.round(ord.discount * 100) : 0, tot = ord ? Math.round(ord.total * 100) : total() + fee;
  let t = '*' + K.head + (ord ? ' #' + ord.id : '') + ' - ' + (CFG.NAME || 'المتجر') + '*\n\n👤 *العميل:* ' + name + '\n📞 *الجوال:* ' + phone + '\n';
  if (bk) t += '📅 *الموعد:* ' + when + '\n';
  else if (pk) t += '🏪 *الاستلام:* من الفرع / داخل المحل\n';
  else {
    if (addr) t += '📍 *العنوان:* ' + addr + '\n';
    if (geo) t += '🗺 *موقع الزبون على الخريطة:*\n' + mapUrl(geo) + '\n(' + geo.la + ', ' + geo.lo + ')\n';
  }
  t += '\n' + K.items + '\n';
  for (const [id, q] of cart) {
    const p = PRODUCTS.find(x => x.id === id);
    if (!p) continue;
    const o = pickedOpt.get(id);
    t += '• ' + p.name + (o ? ' [' + o + ']' : '') + ' × ' + q + ' = ' + sar(cents(p.price) * q) + '\n';
  }
  if (fee) t += '\n🚚 *رسوم التوصيل:* ' + sar(fee);
  if (dc && coupon) t += '\n🎟 *خصم (' + coupon.code + '):* -' + sar(dc);
  t += '\n💵 *' + K.total + ':* ' + sar(tot) + '\n';
  if (openState() === false) t += '⏰ *طلب مسبق:* المحل مغلق وقت الإرسال\n';
  if (note) t += '📝 *ملاحظات:* ' + note + '\n';
  if (!ord && MULTI) t += '⚠️ *تنبيه:* لم يُحفظ الطلب في لوحة الإدارة، اعتمد على هذه الرسالة\n';
  const web = 'https://wa.me/' + PHONE + '?text=' + encodeURIComponent(t);
  if (/Android/i.test(navigator.userAgent)) {
    location.href = 'intent://send/?phone=' + PHONE + '&text=' + encodeURIComponent(t) + '#Intent;scheme=whatsapp;package=com.whatsapp;S.browser_fallback_url=' + encodeURIComponent(web) + ';end';
  } else if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) location.replace(web);
  else window.open(web, '_blank', 'noopener,noreferrer');
  if (ord) { cart.clear(); coupon = null; update(); renderGrid(); }
  closeAll(); sending = false;
  setTimeout(() => { btn.disabled = false; }, 5000);
}

const LANGS = {ar: 'العربية', en: 'English', ur: 'اردو', fr: 'Français', tr: 'Türkçe', id: 'Indonesia'};
const ROWS = [["الكل", "All", "سب", "Tout", "Tümü", "Semua"], ["الاسم", "Name", "نام", "Nom", "Ad", "Nama"], ["رقم الجوال", "Mobile number", "موبائل نمبر", "Numéro de mobile", "Cep telefonu", "Nomor ponsel"], ["طريقة الاستلام", "Pickup option", "طریقہ وصولی", "Mode de retrait", "Teslim alma şekli", "Metode pengambilan"], ["توصيل", "Delivery", "ڈیلیوری", "Livraison", "Teslimat", "Pengiriman"], ["استلام من الفرع / داخل المحل", "Pickup at store / dine-in", "دکان سے وصولی", "Retrait en boutique", "Mağazadan teslim", "Ambil di toko"], ["العنوان (الحي والشارع ورقم البيت)", "Address (district, street, house no.)", "پتہ (علاقہ، گلی، مکان نمبر)", "Adresse (quartier, rue, n°)", "Adres (mahalle, sokak, no)", "Alamat (distrik, jalan, no. rumah)"], ["التاريخ أو الموعد المطلوب", "Preferred date / time", "مطلوبہ تاریخ / وقت", "Date / heure souhaitée", "İstenen tarih / saat", "Tanggal / waktu yang diinginkan"], ["📍 مشاركة موقعي الحالي", "📍 Share my location", "📍 میری لوکیشن شیئر کریں", "📍 Partager ma position", "📍 Konumumu paylaş", "📍 Bagikan lokasi saya"], ["ملاحظات (اختياري)", "Notes (optional)", "نوٹس (اختیاری)", "Notes (facultatif)", "Notlar (isteğe bağlı)", "Catatan (opsional)"], ["كوبون الخصم (اختياري)", "Discount code (optional)", "ڈسکاؤنٹ کوڈ (اختیاری)", "Code promo (facultatif)", "İndirim kodu (isteğe bağlı)", "Kode diskon (opsional)"], ["تطبيق", "Apply", "لاگو کریں", "Appliquer", "Uygula", "Terapkan"], ["تراجع", "Back", "واپس", "Retour", "Geri", "Kembali"], ["إرسال الطلب عبر واتساب 💬", "Send order via WhatsApp 💬", "واٹس ایپ پر آرڈر بھیجیں 💬", "Envoyer la commande sur WhatsApp 💬", "Siparişi WhatsApp ile gönder 💬", "Kirim pesanan via WhatsApp 💬"], ["إرسال طلب الحجز عبر واتساب 💬", "Send booking request via WhatsApp 💬", "واٹس ایپ پر بکنگ کی درخواست بھیجیں 💬", "Envoyer la demande de réservation sur WhatsApp 💬", "Rezervasyon talebini WhatsApp ile gönder 💬", "Kirim permintaan reservasi via WhatsApp 💬"], ["اطلب الآن عبر واتساب", "Order now via WhatsApp", "ابھی واٹس ایپ پر آرڈر کریں", "Commandez maintenant via WhatsApp", "Şimdi WhatsApp ile sipariş verin", "Pesan sekarang via WhatsApp"], ["الإجمالي", "Total", "کل", "Total", "Toplam", "Total"], ["مراجعة الطلب", "Review order", "آرڈر کا جائزہ", "Vérifier la commande", "Siparişi gözden geçir", "Tinjau pesanan"], ["مراجعة الحجز", "Review booking", "بکنگ کا جائزہ", "Vérifier la réservation", "Rezervasyonu gözden geçir", "Tinjau reservasi"], ["🛒 مراجعة الطلب", "🛒 Review order", "🛒 آرڈر کا جائزہ", "🛒 Vérifier la commande", "🛒 Siparişi gözden geçir", "🛒 Tinjau pesanan"], ["📅 مراجعة الحجز", "📅 Review booking", "📅 بکنگ کا جائزہ", "📅 Vérifier la réservation", "📅 Rezervasyonu gözden geçir", "📅 Tinjau reservasi"], ["📞 تواصل معنا", "📞 Contact us", "📞 ہم سے رابطہ کریں", "📞 Contactez-nous", "📞 Bize ulaşın", "📞 Hubungi kami"], ["📞 اتصال", "📞 Call", "📞 کال", "📞 Appeler", "📞 Ara", "📞 Telepon"], ["💬 واتساب", "💬 WhatsApp", "💬 واٹس ایپ", "💬 WhatsApp", "💬 WhatsApp", "💬 WhatsApp"], ["📍 الموقع على الخريطة", "📍 Map", "📍 نقشہ", "📍 Carte", "📍 Harita", "📍 Peta"], ["📷 إنستغرام", "📷 Instagram", "📷 انسٹاگرام", "📷 Instagram", "📷 Instagram", "📷 Instagram"], ["🟢 مفتوح الآن", "🟢 Open now", "🟢 ابھی کھلا ہے", "🟢 Ouvert", "🟢 Şimdi açık", "🟢 Buka sekarang"], ["🔴 مغلق الآن", "🔴 Closed now", "🔴 ابھی بند ہے", "🔴 Fermé", "🔴 Şimdi kapalı", "🔴 Tutup sekarang"], ["+ أضف للسلة", "+ Add to cart", "+ کارٹ میں شامل کریں", "+ Ajouter au panier", "+ Sepete ekle", "+ Tambah ke keranjang"], ["+ أضف للحجز", "+ Add to booking", "+ بکنگ میں شامل کریں", "+ Ajouter à la réservation", "+ Rezervasyona ekle", "+ Tambah ke reservasi"], ["لا توجد منتجات مطابقة", "No matching products", "کوئی مماثل پروڈکٹ نہیں", "Aucun produit correspondant", "Eşleşen ürün yok", "Tidak ada produk yang cocok"], ["لم تُضف منتجات بعد", "No products yet", "ابھی کوئی پروڈکٹ نہیں", "Aucun produit pour le moment", "Henüz ürün yok", "Belum ada produk"], ["المتجر غير موجود أو غير مفعّل", "Store not found or inactive", "اسٹور نہیں ملا یا غیر فعال ہے", "Boutique introuvable ou inactive", "Mağaza bulunamadı veya aktif değil", "Toko tidak ditemukan atau nonaktif"], ["رابط المتجر غير صحيح", "Invalid store link", "اسٹور کا لنک درست نہیں", "Lien de boutique invalide", "Geçersiz mağaza bağlantısı", "Tautan toko tidak valid"], ["رسوم التوصيل:", "Delivery fee:", "ڈیلیوری فیس:", "Frais de livraison :", "Teslimat ücreti:", "Biaya pengiriman:"], ["الخصم:", "Discount:", "رعایت:", "Remise :", "İndirim:", "Diskon:"], ["⚠️ الحد الأدنى للطلب", "⚠️ Minimum order", "⚠️ کم از کم آرڈر", "⚠️ Commande minimum", "⚠️ Minimum sipariş", "⚠️ Pesanan minimum"], ["الحد الأدنى للطلب", "Minimum order", "کم از کم آرڈر", "Commande minimum", "Minimum sipariş", "Pesanan minimum"], ["⏰ المحل مغلق الآن، سيُعالج طلبك عند الفتح.", "⏰ Closed now — your order will be handled when we open.", "⏰ ابھی بند ہے، کھلنے پر آپ کا آرڈر دیکھا جائے گا۔", "⏰ Fermé — votre commande sera traitée à l'ouverture.", "⏰ Şu an kapalı — siparişiniz açılışta işlenecek.", "⏰ Tutup — pesanan Anda diproses saat buka."], ["أدخل اسمك", "Enter your name", "اپنا نام درج کریں", "Entrez votre nom", "Adınızı girin", "Masukkan nama Anda"], ["رقم الجوال غير صحيح", "Invalid mobile number", "موبائل نمبر درست نہیں", "Numéro invalide", "Geçersiz numara", "Nomor tidak valid"], ["اكتب العنوان أو شارك موقعك", "Enter your address or share your location", "پتہ لکھیں یا لوکیشن شیئر کریں", "Saisissez votre adresse ou partagez votre position", "Adresinizi yazın veya konumunuzu paylaşın", "Tulis alamat atau bagikan lokasi"], ["اكتب التاريخ أو الموعد المطلوب", "Enter the date or time", "تاریخ یا وقت لکھیں", "Indiquez la date ou l'heure", "Tarih veya saati yazın", "Tulis tanggal atau waktu"], ["لحظة من فضلك، راجع طلبك ثم أعد الضغط", "One moment — review your order and tap again", "ایک لمحہ — آرڈر دیکھ کر دوبارہ دبائیں", "Un instant — vérifiez votre commande puis réessayez", "Bir saniye — siparişinizi kontrol edip tekrar basın", "Sebentar — periksa pesanan lalu tekan lagi"], ["رقم واتساب النشاط لم يُضبط بعد", "WhatsApp number is not set yet", "واٹس ایپ نمبر ابھی سیٹ نہیں", "Numéro WhatsApp non défini", "WhatsApp numarası henüz ayarlanmadı", "Nomor WhatsApp belum diatur"], ["المتصفح لا يدعم تحديد الموقع", "Your browser does not support location", "براؤزر لوکیشن سپورٹ نہیں کرتا", "Votre navigateur ne gère pas la localisation", "Tarayıcınız konumu desteklemiyor", "Browser tidak mendukung lokasi"], ["تعذّر تحديد الموقع. فعّل الموقع واسمح للمتصفح، أو اكتب العنوان.", "Could not get location. Enable location and allow the browser, or type your address.", "لوکیشن نہیں مل سکی۔ لوکیشن آن کریں اور براؤزر کو اجازت دیں، یا پتہ لکھیں۔", "Position introuvable. Activez la localisation et autorisez le navigateur, ou saisissez l'adresse.", "Konum alınamadı. Konumu açıp tarayıcıya izin verin veya adresi yazın.", "Lokasi tidak ditemukan. Aktifkan lokasi dan izinkan browser, atau tulis alamat."], ["⏳ جارٍ تحديد موقعك...", "⏳ Getting your location...", "⏳ لوکیشن معلوم ہو رہی ہے...", "⏳ Localisation en cours...", "⏳ Konum alınıyor...", "⏳ Mencari lokasi..."], ["✅ تم تحديد موقعك", "✅ Location set", "✅ لوکیشن مل گئی", "✅ Position définie", "✅ Konum alındı", "✅ Lokasi ditetapkan"], ["الدقة تقريباً", "Accuracy about", "درستگی تقریباً", "Précision environ", "Doğruluk yaklaşık", "Akurasi sekitar"], ["الدقة منخفضة، فعّل GPS أو اكتب العنوان أيضاً.", "Low accuracy — enable GPS or type your address too.", "درستگی کم ہے — GPS آن کریں یا پتہ بھی لکھیں۔", "Précision faible — activez le GPS ou saisissez l'adresse.", "Doğruluk düşük — GPS'i açın veya adresi de yazın.", "Akurasi rendah — aktifkan GPS atau tulis alamat juga."], ["افتح للتأكد على الخريطة", "Open map to verify", "تصدیق کے لیے نقشہ کھولیں", "Ouvrir la carte pour vérifier", "Doğrulamak için haritayı aç", "Buka peta untuk memastikan"], ["تم تطبيق الخصم:", "Discount applied:", "رعایت لاگو ہو گئی:", "Remise appliquée :", "İndirim uygulandı:", "Diskon diterapkan:"], ["الكوبون غير صالح", "Invalid code", "کوڈ درست نہیں", "Code invalide", "Geçersiz kod", "Kode tidak valid"], ["انتهت صلاحية الكوبون", "Code expired", "کوڈ کی میعاد ختم", "Code expiré", "Kodun süresi doldu", "Kode kedaluwarsa"], ["استُنفد الكوبون", "Code fully used", "کوڈ ختم ہو چکا", "Code épuisé", "Kod tükendi", "Kode habis dipakai"], ["الحد الأدنى لهذا الكوبون", "Minimum for this code", "اس کوڈ کے لیے کم از کم", "Minimum pour ce code", "Bu kod için minimum", "Minimum untuk kode ini"], ["تعذّر إرسال الطلب، حاول بعد قليل", "Could not place the order, try again shortly", "آرڈر نہیں بھیجا جا سکا، ذرا بعد کوشش کریں", "Impossible d'envoyer la commande, réessayez bientôt", "Sipariş gönderilemedi, birazdan tekrar deneyin", "Gagal mengirim pesanan, coba lagi sebentar"], ["محاولات كثيرة، انتظر قليلاً", "Too many attempts, please wait", "بہت زیادہ کوششیں، کچھ انتظار کریں", "Trop de tentatives, patientez", "Çok fazla deneme, lütfen bekleyin", "Terlalu banyak percobaan, tunggu sebentar"], ["أحد الأصناف لم يعد متاحاً، حدّث الصفحة", "An item is no longer available, refresh the page", "ایک آئٹم اب دستیاب نہیں، صفحہ ریفریش کریں", "Un article n'est plus disponible, actualisez la page", "Bir ürün artık mevcut değil, sayfayı yenileyin", "Salah satu item tidak tersedia, muat ulang halaman"], ["🔒 لا حاجة لإنشاء حساب. تُحفظ بيانات طلبك لدى صاحب المحل لتنفيذه فقط، ويصله الطلب عبر واتساب.", "🔒 No account needed. Your order details are kept by the shop only to fulfil it, and the order reaches them on WhatsApp.", "🔒 اکاؤنٹ کی ضرورت نہیں۔ آپ کے آرڈر کی تفصیلات صرف آرڈر پورا کرنے کے لیے دکان کے پاس رہتی ہیں، اور آرڈر واٹس ایپ پر پہنچتا ہے۔", "🔒 Aucun compte requis. Les détails de votre commande ne sont conservés par la boutique que pour l'exécuter, et la commande lui parvient sur WhatsApp.", "🔒 Hesap gerekmez. Sipariş bilgileriniz yalnızca siparişi yerine getirmek için işletmede tutulur; sipariş WhatsApp ile iletilir.", "🔒 Tanpa akun. Data pesanan Anda hanya disimpan oleh toko untuk memprosesnya, dan pesanan sampai lewat WhatsApp."], ["ابحث عن منتج...", "Search...", "تلاش کریں...", "Rechercher...", "Ara...", "Cari..."], ["مثال: 12 ديسمبر - 3 ليالٍ", "e.g. 12 Dec - 3 nights", "مثلاً 12 دسمبر - 3 راتیں", "ex. 12 déc. - 3 nuits", "örn. 12 Aralık - 3 gece", "mis. 12 Des - 3 malam"], ["💬 الطلب عبر واتساب", "💬 Order via WhatsApp", "💬 واٹس ایپ پر آرڈر", "💬 Commande via WhatsApp", "💬 WhatsApp ile sipariş", "💬 Pesan via WhatsApp"], ["📍 شارك موقعك", "📍 Share your location", "📍 اپنی لوکیشن شیئر کریں", "📍 Partagez votre position", "📍 Konumunuzu paylaşın", "📍 Bagikan lokasi Anda"], ["💬 الرد عبر واتساب", "💬 Replies on WhatsApp", "💬 واٹس ایپ پر جواب", "💬 Réponse sur WhatsApp", "💬 WhatsApp'tan yanıt", "💬 Balasan via WhatsApp"], ["📅 احجز بسهولة", "📅 Easy booking", "📅 آسان بکنگ", "📅 Réservation facile", "📅 Kolay rezervasyon", "📅 Reservasi mudah"], ["متجرنا", "Our store", "ہمارا اسٹور", "Notre boutique", "Mağazamız", "Toko kami"], ["/ لليلة", "/ per night", "/ فی رات", "/ par nuit", "/ gecelik", "/ per malam"], ["/ للجلسة", "/ per session", "/ فی سیشن", "/ par séance", "/ seans başı", "/ per sesi"], ["تغيّرت الكمية — أعد تطبيق الكوبون", "Quantity changed — reapply the coupon", "مقدار بدل گیا — کوپن دوبارہ لگائیں", "Quantité modifiée — réappliquez le code", "Miktar değişti — kuponu yeniden uygulayın", "Jumlah berubah — terapkan ulang kupon"]];
const IDX = {en: 1, ur: 2, fr: 3, tr: 4, id: 5}, CUR = {en: 'SAR', ur: 'ریال', fr: 'SAR', tr: 'SAR', id: 'SAR'}, MET = {en: 'm', ur: 'میٹر', fr: 'm', tr: 'm', id: 'm'};
const DICT = {}; for (const r of ROWS) DICT[r[0]] = r;
const TRKEYS = ROWS.map(r => r[0]).sort((a, b) => b.length - a.length);
let lang = 'ar'; const orig = new WeakMap(), origAttr = new WeakMap();
function trStr(base) {
  if (lang === 'ar') return base;
  const i = IDX[lang], t = base.trim(); let out = base;
  if (DICT[t]) out = base.replace(t, DICT[t][i]);
  else for (const k of TRKEYS) if (k.length >= 6 && out.includes(k)) out = out.split(k).join(DICT[k][i]);
  return out.replace(/ ر\.س/g, ' ' + CUR[lang]).replace(/(\d+) متر\./, '$1 ' + MET[lang] + '.');
}
const NT = '.card h3,.card small,.desc,.opt-sel option,.pill:not(:first-child),#items .row>span:first-child';
function trText(n) {
  if (n.parentElement && n.parentElement.closest(NT)) return;
  const has = orig.has(n), base = has ? orig.get(n) : n.nodeValue;
  if (!has && !/[\u0600-\u06FF]/.test(base)) return;
  const out = trStr(base);
  if (out === base) { if (has) { orig.delete(n); if (n.nodeValue !== base) n.nodeValue = base; } return; }
  if (!has) orig.set(n, base);
  if (n.nodeValue !== out) n.nodeValue = out;
}
function trAttrs(root) {
  if (root.nodeType !== 1) return;
  for (const e of [root, ...root.querySelectorAll('[placeholder]')]) {
    if (!e.hasAttribute('placeholder')) continue;
    if (!origAttr.has(e)) origAttr.set(e, e.getAttribute('placeholder'));
    const b = origAttr.get(e), o = trStr(b);
    if (e.getAttribute('placeholder') !== o) e.setAttribute('placeholder', o);
  }
}
function trTree(root) {
  if (root.nodeType === 3) { trText(root); return; }
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) trText(n);
  trAttrs(root);
}
const mo = new MutationObserver(ms => { for (const m of ms) { if (m.type === 'characterData') trText(m.target); else m.addedNodes.forEach(trTree); } });
function setLang(l) {
  if (!LANGS[l]) l = 'ar';
  lang = l; document.documentElement.lang = l; document.documentElement.dir = (l === 'ar' || l === 'ur') ? 'rtl' : 'ltr';
  try { localStorage.setItem('shop_lang', l); } catch (e) {}
  $('lang').value = l; trTree(document.body);
}
function initLang() {
  const sel = $('lang');
  for (const k in LANGS) { const o = el('option', '', LANGS[k]); o.value = k; sel.appendChild(o); }
  sel.addEventListener('change', () => setLang(sel.value));
  mo.observe(document.body, {subtree: true, childList: true, characterData: true});
  let l = new URLSearchParams(location.search).get('lang');
  try { l = l || localStorage.getItem('shop_lang'); } catch (e) {}
  setLang(LANGS[l] ? l : 'ar');
}

$('q').addEventListener('input', renderGrid);
$('mode').addEventListener('change', syncDeliveryFields);
$('cpb').addEventListener('click', applyCoupon);
$('open').addEventListener('click', openOrder);
$('loc').addEventListener('click', getLoc);
$('send').addEventListener('click', send);
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeAll));
$('m1').addEventListener('click', e => { if (e.target === $('m1')) closeAll(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(); });
applyAll(); renderPills(); renderGrid(); update(); loadProducts(); loadSite().finally(() => document.documentElement.classList.remove('ld'));
initLang();
