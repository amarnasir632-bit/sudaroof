/**
 * سوداروف — واجهة التطبيق (عربي RTL، واجهتا هاتف وكمبيوتر، بصمة WebAuthn محلية).
 * المنطق في logic.js؛ هذه الطبقة للعرض والتفاعل والحفظ المحلي فقط.
 */
'use strict';
/* سوداروف — واجهة بسيطة: أفعال كبيرة، خطوات موجهة، لغة بشرية. المنطق في logic.js */
const L = window.Sudaroof;
let S, user = null, tab = 'dash';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const IC = {
  out: '<svg viewBox="0 0 24 24"><path d="M12 3v12m0 0 5-5m-5 5-5-5"/><path d="M4 21h16"/></svg>',
  in: '<svg viewBox="0 0 24 24"><path d="M12 15V3m0 0 5 5m-5-5L7 8"/><path d="M4 21h16"/></svg>',
  stock: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h10"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="m4 11 8-7 8 7"/><path d="M6 10v10h12V10"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>',
  tick: '<svg viewBox="0 0 24 24"><path d="m4 12.5 5 5L20 6.5"/></svg>'
};
/** يصنف الصنف بفئة من اسمه (تخمين أولي يحتاج تأكيد الشركة). */
function categoryOf(name) {
  const n = name.toUpperCase();
  if (/MESH|FIBER|FABRIC|TAPE|GSM|ADFIBER|PACKERS/.test(n)) return 'شبك وألياف وأشرطة';
  if (/KERA|ADESILEX/.test(n)) return 'لاصق وبلاط وفواصل';
  if (/MAPEFLOOR|EPOXY|SI |PRIMER|MAPEFIX/.test(n)) return 'أرضيات وإيبوكسي';
  if (/IZO|MAPELASTIC|PLANISEAL|ELASTIC|FLEXSEAL|COAT|IDROSTOP|IZOSELF/.test(n)) return 'عزل مائي';
  if (/GROUT|MIX|FILL|RENDER|MAPESET|MAPEPRIME|PVA|SBR|RBE/.test(n)) return 'إصلاح وجراوت وخلطات';
  return 'أخرى';
}
/** يبذر الحالة من seed.js: 112 صنفًا بأرصدة بداية Excel في المخزن الرئيسي. */
function seed() {
  S = L.createState();
  const admin = S.users[0];
  for (const s of window.SEED_ITEMS) {
    const unit = /gsm|mesh|fabric|tape/i.test(s.name) ? 'رول' : 'جردل';
    const item = L.addItem(S, admin, { name: s.name, unit, category: categoryOf(s.name), min: 0, hasExpiry: !/mesh|tape|fabric|packers/i.test(s.name) });
    if (s.opening > 0)
      S.batches.push({ id: L.uid('b'), unknownExpiry: item.hasExpiry, itemId: item.id, warehouseId: 'w1', qty: s.opening, openingQty: s.opening,
        production: null, expiry: item.hasExpiry ? '2099-12-31' : null,
        receivedAt: '2026-01-01', source: 'opening', party: 'رصيد افتتاحي من Excel' });
  }
  const a = S.items.find(i => i.name === 'IZOFLEX 7000'), b = S.items.find(i => i.name === 'FIBER MESH');
  if (a && b) L.addItem(S, admin, { name: 'نظام عزل أسطح (مركب)', unit: 'نظام', composite: true,
    components: [{ itemId: a.id, qty: 1 }, { itemId: b.id, qty: 1 }] });
  save();
}
let corruptRaw = null;
/** يحفظ الحالة في localStorage؛ عند الامتلاء يعرض رسالة بما يجب فعله. */
function save(silent) {
  window.__sudaroofState = S;
  try { localStorage.setItem('sudaroof', JSON.stringify(S)); return true; }
  catch (e) {
    if (!silent) msg('لم تُحفظ البيانات: مساحة التخزين في هذا الجهاز ممتلئة أو غير متاحة. لم تُنفذ العملية، فلن تتكرر عند إعادة المحاولة. نزّل نسخة احتياطية الآن من الإعدادات، وحرّر مساحة في الجهاز، ثم أعد المحاولة.', false);
    return false;
  }
}
/** يحمل الحالة ويتحقق منها؛ التلف لا يعيد البذر صامتًا بل يعرض شاشة استعادة. */
function load() {
  const raw = localStorage.getItem('sudaroof');
  if (!raw) { seed(); return; }
  try { S = L.migrateState(JSON.parse(raw)); }
  catch (e) {
    // لا إعادة بذر صامتة: نحتفظ بالنسخة التالفة ونعرض الاستعادة
    corruptRaw = raw;
    try { localStorage.setItem('sudaroof_corrupt_backup', raw); } catch (e2) {}
    S = L.createState();
    setTimeout(() => showRecovery(e), 0);
  }
}
/** شاشة استعادة عند تلف البيانات المحلية. */
function showRecovery(err) {
  const el = $('login'); if (!el) return;
  el.innerHTML = `<h2>تعذّر فتح البيانات المحفوظة</h2>
    <p>وجدنا بيانات محفوظة على هذا الجهاز لكنها تالفة أو من إصدار غير متوافق، فلم نمسحها ولم نبدأ من جديد تلقائيًا.</p>
    <p class="muted">السبب: ${esc(err.message || err)}</p>
    <p>ماذا تفعل؟ إن كانت لديك نسخة احتياطية (ملف JSON) فاستعدها من هنا. وإن لم تكن لديك، يمكنك البدء من جديد ببيانات Excel الافتتاحية — وستبقى النسخة التالفة محفوظة على الجهاز لفحصها لاحقًا.</p>
    <label>استعادة من ملف نسخة احتياطية احتياطية</label>
    <input type="file" accept=".json" onchange="restore(this,true)">
    <div style="height:12px"></div>
    <button class="btn alt" onclick="download('نسخة-تالفة-للفحص.json',corruptRaw||'','application/json')">تنزيل النسخة التالفة لفحصها</button>
    <div style="height:10px"></div>
    <button class="btn danger" onclick="askConfirm('البدء من جديد؟','سيبدأ التطبيق ببيانات Excel الافتتاحية. النسخة التالفة ستبقى محفوظة على الجهاز، لكن الحركات المسجلة فيها لن تظهر.','نعم، ابدأ من جديد',()=>{seed();location.reload()})">البدء من جديد ببيانات Excel</button>
    <div id="loginMsg" class="msg"></div>`;
}
function msg(t, ok) { const m = $('msg'); m.textContent = t; m.className = 'msg ' + (ok ? 'ok' : 'err'); window.scrollTo(0, 0); }
function clearMsg() { $('msg').className = 'msg'; $('msg').textContent = ''; }
/* أخطاء بشرية مع حل */
/** يحول الخطأ لرسالة عربية فصيحة بسيطة تقول ما حدث وما يجب فعله. */
function friendly(e) {
  // رسائل المنطق مكتوبة بفصحى بسيطة: ماذا حدث + ماذا يفعل المستخدم
  return e.message || 'حدث خطأ غير متوقع. أعد المحاولة، وإن تكرر فأبلغ المدير.';
}
/** ينفذ إجراءً ويحفظ ويعيد الرسم، أو يعرض الخطأ بلغة بشرية. */
function act(fn, okText) {
  try {
    const r = L.transact(S, fn, () => save(true));
    if (user) user = S.users.find(u => u.id === user.id) || user;
    render(); msg(okText, true); return r === undefined ? true : r;
  } catch (e) {
    if (user) user = S.users.find(u => u.id === user.id) || user;
    msg(e.message === '__persist_failed__'
      ? 'لم تُحفظ البيانات: مساحة التخزين ممتلئة أو غير متاحة. أُلغيت العملية بالكامل ولم يتغير الرصيد، فلن تتكرر عند إعادة المحاولة. نزّل نسخة احتياطية من الإعدادات وحرّر مساحة ثم حاول مرة أخرى.'
      : friendly(e), false);
    const shown = $('msg').textContent; render(); msg(shown, false); return false;
  }
}
function undoLabel(m) {
  return (TYPE_AR[m.type] || m.type) + ' — ' + itemName(m.itemId) + ' ×' + m.qty + (m.receipt ? ' (رقم ' + m.receipt + ')' : '');
}
function askUndo() {
  const m = L.lastUndoable(S); if (!m) return;
  askConfirm('التراجع عن هذه العملية؟', 'العملية: ' + undoLabel(m) + '. ستُنشأ حركة تصحيح تعكسها، وتبقى الحركتان في السجل.',
    'نعم، تراجع عنها', () => act(() => L.undoLast(S, user), 'تم التراجع عن: ' + undoLabel(m) + '.'));
}
/* تأكيد داخل التطبيق بدل confirm() */
let confirmFn = null;
/** تأكيد داخل التطبيق بدل confirm() المتصفح. */
function askConfirm(title, body, okLabel, fn) {
  confirmFn = fn;
  $('confirmTitle').textContent = title;
  $('confirmBody').textContent = body;
  $('confirmOk').textContent = okLabel || 'تأكيد';
  $('confirmBox').style.display = 'flex';
}
function closeConfirm(run) {
  $('confirmBox').style.display = 'none';
  const fn = confirmFn; confirmFn = null;
  if (run && fn) fn();
}

/* ===== وضع الواجهة: هاتف / كمبيوتر ===== */
let uiMode = 'desktop';
/** يكشف واجهة هاتف/كمبيوتر من عرض الشاشة واللمس. */
function detectMode() {
  const saved = localStorage.getItem('sr_mode');
  if (saved === 'phone' || saved === 'desktop') return saved;
  const w = window.innerWidth || 1200;
  const touch = (navigator.maxTouchPoints || 0) > 0 || (window.matchMedia && matchMedia('(pointer:coarse)').matches);
  return (w <= 820 || (touch && w <= 1024)) ? 'phone' : 'desktop';
}
/** يطبق وضع الواجهة المختار أو المكتشف. */
function applyMode() {
  uiMode = detectMode();
  document.body.classList.toggle('mode-phone', uiMode === 'phone');
  document.body.classList.toggle('mode-desktop', uiMode === 'desktop');
  const b = $('modeBtn'); if (b) b.textContent = uiMode === 'phone' ? 'الواجهة الحالية: هاتف — التبديل إلى كمبيوتر' : 'الواجهة الحالية: كمبيوتر — التبديل إلى هاتف';
}
function toggleMode() { localStorage.setItem('sr_mode', uiMode === 'phone' ? 'desktop' : 'phone'); applyMode(); if (user) render(); }
if (window.addEventListener) window.addEventListener('resize', () => { if (!localStorage.getItem('sr_mode')) { const m = detectMode(); if (m !== uiMode) { applyMode(); if (user) render(); } } });

/* ===== البصمة / Face ID (WebAuthn) — فتح محلي، الرقم السري بديل دائم ===== */
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = str => Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
function bioCred(role) { return localStorage.getItem('sr_bio_' + role); }
/** هل يدعم الجهاز WebAuthn في سياق آمن (HTTPS/localhost)؟ */
function bioSupported() { return !!(window.isSecureContext && window.PublicKeyCredential && navigator.credentials && navigator.credentials.create); }
async function bioAvailable() {
  if (!bioSupported()) return false;
  try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch (e) { return false; }
}
function bioNote() {
  if (!window.isSecureContext) return 'تعمل البصمة على رابط آمن (HTTPS) فقط. الرقم السري يعمل دائمًا.';
  if (!bioSupported()) return 'هذا الجهاز لا يدعم الدخول بالبصمة. الرقم السري يعمل دائمًا.';
  return '';
}
async function refreshBioUI() {
  const btn = $('bioBtn'), note = $('bioNote');
  if (note) note.textContent = bioNote();
  if (!btn) return;
  const has = !!bioCred(loginRole);
  btn.style.display = has ? 'block' : 'none';
  if (has && !(await bioAvailable()) && note && !note.textContent)
    note.textContent = 'البصمة مفعّلة لكنها غير متاحة الآن. ادخل بالرقم السري.';
}
async function enableBio() {
  try {
    if (!(await bioAvailable())) { msg(bioNote() || 'لا توجد بصمة أو Face ID متاحة على هذا الجهاز.', false); return; }
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'مخزن سوداروف' },
      user: { id: new TextEncoder().encode(user.id), name: user.name, displayName: user.name },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
      timeout: 60000, attestation: 'none' } });
    localStorage.setItem('sr_bio_' + user.role, b64u(cred.rawId));
    msg('تم تفعيل البصمة. في المرة القادمة يمكنك الدخول بها.', true); render();
  } catch (e) { msg('لم يكتمل تفعيل البصمة. الرقم السري يعمل دائمًا.', false); }
}
function disableBio() { localStorage.removeItem('sr_bio_' + user.role); msg('تم إلغاء الدخول بالبصمة.', true); render(); }
async function bioLogin() {
  const id = bioCred(loginRole); if (!id) return;
  try {
    if (!(await bioAvailable())) throw new Error('unavailable');
    await navigator.credentials.get({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: unb64u(id) }],
      userVerification: 'required', timeout: 60000 } });
    const u = S.users.find(x => x.role === loginRole);
    if (u) enterApp(u, 'bio');
  } catch (e) {
    $('loginMsg').textContent = 'لم ينجح الدخول بالبصمة. ادخل بالرقم السري.';
    $('loginMsg').className = 'msg err';
  }
}
function offerBio() {
  if (bioCred(user.role)) return;
  bioAvailable().then(ok => {
    if (!ok) return;
    const m = $('msg');
    m.innerHTML = 'يمكنك تفعيل الدخول بالبصمة على هذا الجهاز. <button class="btn small" onclick="enableBio()">تفعيل البصمة</button>';
    m.className = 'msg ok';
  });
}
let loginRole = 'admin';
function pickRole(r) {
  loginRole = r;
  $('roleAdmin').classList.toggle('on', r === 'admin');
  $('roleUser').classList.toggle('on', r === 'user');
  refreshBioUI();
}
function enterApp(u, via) {
  user = u; $('login').style.display = 'none'; $('app').style.display = '';
  $('who').innerHTML = esc(user.name) +
    ' <button class="noprint" onclick="location.reload()">تسجيل الخروج</button>';
  applyMode();
  const mustPin = S.users.some(u => u.mustChangePin);
  tab = mustPin ? 'settings' : ((!S.settings.setupDone && user.role === 'admin') ? 'setup' : 'dash');
  render();
  if (mustPin)
    msg(user.role === 'admin'
      ? 'قبل أي عمل: غيّر رقمي المدير والمستخدم التجريبيين من بطاقة الأرقام السرية هنا. لن يفتح بقية التطبيق قبل تغييرهما.'
      : 'الأرقام السرية ما زالت تجريبية. اطلب من المدير تغييرها؛ لن يفتح بقية التطبيق قبل ذلك.', false);
  else if (via === 'pin') offerBio();
}
/** تسجيل دخول يدوي بالرقم السري مع عرض تفعيل البصمة بعده. */
function doLogin() {
  const lockUntil = +(localStorage.getItem('sr_pin_lock') || 0);
  if (Date.now() < lockUntil) {
    $('loginMsg').textContent = 'محاولات كثيرة خاطئة. انتظر دقيقة ثم حاول مرة أخرى.';
    $('loginMsg').className = 'msg err'; return;
  }
  const u = S.users.find(x => x.role === loginRole);
  if (!u || !L.verifyPin(u, $('loginPin').value)) {
    const fails = (+(localStorage.getItem('sr_pin_fails') || 0)) + 1;
    localStorage.setItem('sr_pin_fails', fails);
    if (fails >= 5) { localStorage.setItem('sr_pin_lock', Date.now() + 60000); localStorage.setItem('sr_pin_fails', 0); }
    $('loginMsg').textContent = 'الرقم السري غير صحيح. حاول مرة أخرى، وتأكد أنك اخترت المدير أو المستخدم بصورة صحيحة.';
    $('loginMsg').className = 'msg err'; return;
  }
  localStorage.removeItem('sr_pin_fails'); localStorage.removeItem('sr_pin_lock');
  enterApp(u, 'pin');
}

/* ===== تنقل ===== */
const TABS = [['dash', 'الرئيسية', IC.home], ['stock', 'الرصيد', IC.stock], ['out', 'صرف', IC.out],
  ['in', 'استلام', IC.in], ['transfer', 'تحويل', ''], ['adjust', 'إرجاع وتالف', ''], ['count', 'الجرد', ''],
  ['items', 'الأصناف', ''], ['reports', 'التقارير', ''], ['settings', 'الإعدادات', '']];
const PHONE_TABS = [['dash', 'الرئيسية', IC.home], ['stock', 'الرصيد', IC.stock], ['out', 'صرف', IC.out],
  ['in', 'استلام', IC.in], ['more', 'المزيد', IC.more]];
function go(t) {
  if (S.users.some(u => u.mustChangePin) && t !== 'settings') {
    tab = 'settings'; render();
    msg('غيّر الأرقام السرية التجريبية أولًا من بطاقة الأرقام السرية، ثم يفتح بقية التطبيق.', false);
    return;
  }
  tab = t; clearMsg(); render(); window.scrollTo(0, 0);
}
/** يرسم الشاشة الحالية حسب التبويب والوضع. */
function render() {
  const tabs = uiMode === 'phone' ? PHONE_TABS : TABS;
  const on = uiMode === 'phone' && !PHONE_TABS.some(([k]) => k === tab) ? 'more' : tab;
  $('tabs').innerHTML = tabs.map(([k, n, ic]) =>
    `<button class="${on === k ? 'on' : ''}" onclick="go('${k}')">${ic}<span>${n}</span></button>`).join('');
  ({ dash: vDash, stock: vStock, in: () => startWizard('in'), out: () => startWizard('out'),
     transfer: vTransfer, adjust: vAdjust, count: vCount, items: vItems,
     reports: vReports, settings: vSettings, more: vMore, setup: vSetup })[tab]();
}
function askCancel(id) {
  const m = S.movements.find(x => x.id === id); if (!m) return;
  askConfirm('تصحيح / إلغاء الحركة؟',
    'ستُنشأ حركة تصحيح مرتبطة بالحركة الأصلية تعكس أثرها على الرصيد، وتبقى الحركتان ظاهرتين في السجل. لن يُحذف شيء.',
    'نعم، أنشئ التصحيح',
    () => act(() => L.cancelMovement(S, user, id, ''), 'تم إنشاء حركة التصحيح وتعديل الرصيد.'));
}
const itemName = id => { const i = S.items.find(x => x.id === id); return i ? i.name : id; };
const whName = id => { const w = S.warehouses.find(x => x.id === id); return w ? w.name : id; };
const whOptions = sel => S.warehouses.map(w => `<option value="${w.id}" ${w.id === sel ? 'selected' : ''}>${esc(w.name)}</option>`).join('');
function expiryText(expiry, unknown) {
  if (unknown || expiry === '2099-12-31') return 'تاريخ الصلاحية غير مسجل بعد — حدّده من الإعداد الأولي';
  if (!expiry) return 'بلا صلاحية';
  const days = Math.round((new Date(expiry) - new Date(L.today())) / 864e5);
  if (days < 0) return 'انتهت منذ ' + (-days) + ' يوم';
  if (days === 0) return 'تنتهي اليوم';
  if (days <= 90) return 'تنتهي بعد ' + days + ' يوم (' + expiry + ')';
  return 'صالحة حتى ' + expiry;
}
const TYPE_AR = { in_supplier: 'استلام من مورد', in_return: 'إرجاع من عميل', in_transfer: 'استلام تحويل',
  out_sale: 'صرف بيع', out_issue: 'صرف مشروع', transfer: 'تحويل مخزن', req_return: 'طلب إرجاع',
  req_damaged: 'طلب تالف', count_adjust: 'تسوية جرد', correction: 'تصحيح / إلغاء' };
function mvList(mvs) {
  if (!mvs.length) return '<div class="empty">لا توجد حركات بعد.</div>';
  return mvs.map(m => `<div class="itemcard"><div class="top"><button class="name" onclick="itemDetail('${m.itemId}')">${esc(itemName(m.itemId))}</button>
    <span class="badge b-grey">${TYPE_AR[m.type] || m.type}</span></div>
    <div>${m.date} — الكمية <b>${m.qty}</b>${m.party ? ' — ' + esc(m.party) : ''}${m.project ? ' · مشروع ' + esc(m.project) : ''}</div>
    <div class="muted">${m.receipt ? 'رقم العملية ' + esc(m.receipt) + ' · ' : ''}${esc(m.user)}${m.status === 'pending' ? ' · <span class="badge b-amber">بانتظار المدير</span>' : ''}${m.cancelledBy ? ' · <span class="badge b-red">ملغاة بتصحيح</span>' : ''}${m.originalId ? ' · تصحيح لحركة سابقة' : ''}</div>
    ${m.warning ? `<div class="muted" style="color:var(--amber)">${esc(m.warning)}</div>` : ''}
    ${m.note ? `<div class="muted">${esc(m.note)}</div>` : ''}
    ${user && user.role === 'admin' && !m.cancelledBy && m.type !== 'correction' && m.type !== 'count_adjust' && m.status !== 'rejected' && m.status !== 'cancelled'
      ? `<button class="chip" style="margin-top:8px" onclick="askCancel('${m.id}')">تصحيح / إلغاء هذه الحركة</button>` : ''}
    </div>`).join('');
}

/* ===== إعداد أولي موجّه: صلاحية الأرصدة الافتتاحية والحد الأدنى ===== */
function unknownOpening() {
  return S.batches.filter(b => b.qty > 0 && b.unknownExpiry);
}
/** الإعداد الأولي: صلاحية الأرصدة الافتتاحية والحد الأدنى. */
function setupProgress() {
  const done = S.batches.filter(b => b.qty > 0 && !b.unknownExpiry && b.expiry &&
    (b.source === 'opening' || b.source === 'count_surplus')).length;
  const filled = unknownOpening().filter(b => { const el = $('su_exp_' + b.id); return el && el.value; }).length;
  return { done: done + filled, total: done + unknownOpening().length };
}
function updateSetupProgress() {
  const el = $('setupProgress'); if (!el) return;
  const p = setupProgress();
  el.textContent = 'التقدم: ' + p.done + ' من ' + p.total + ' دفعة لها تاريخ صلاحية';
}
/** يجمع ما كُتب في الإعداد الأولي حتى لا يضيع عند الخروج أو التخطي. */
function collectSetup() {
  const entries = unknownOpening().map(b => {
    const exp = $('su_exp_' + b.id), mn = $('su_min_' + b.itemId);
    return { batchId: b.id, itemId: b.itemId, expiry: exp ? exp.value : '',
      min: mn ? (mn.value === '' ? 0 : +mn.value) : null };
  });
  if (entries.some(e => e.min != null && (!isFinite(e.min) || e.min < 0))) {
    msg('الحد الأدنى غير صحيح في أحد الأصناف. اكتب رقمًا صفرًا أو أكبر، ثم اخرج؛ ما كتبته ما زال ظاهرًا هنا.', false);
    return null;
  }
  return () => {
    for (const e of entries) {
      if (e.expiry) L.setOpeningExpiry(S, user, e.batchId, e.expiry, null);
      if (e.min != null) L.setItemMin(S, user, e.itemId, e.min);
    }
  };
}
/** مخرج واضح من الإعداد: يحفظ المكتوب ثم يرجع للرئيسية، والإكمال لاحقًا من التنبيه أو الإعدادات. */
function skipSetup() {
  const collect = collectSetup(); if (!collect) return;
  if (act(() => { collect(); L.updateSettings(S, user, { setupDone: true }); },
    'خرجت من الإعداد وحُفظ ما كتبته. يمكنك إكماله لاحقًا من تنبيه الرئيسية أو من الإعدادات.')) go('dash');
}
function vSetup() {
  if (!user || user.role !== 'admin') {
    $('view').innerHTML = '<h2>إعداد أولي</h2><div class="card"><p>الإعداد الأولي للمدير فقط. اطلب من المدير إكماله.</p></div>'; return;
  }
  const unknown = unknownOpening();
  $('view').innerHTML = `<div class="setuphead"><h2>إعداد أولي</h2>
    <button class="btn alt setupexit" onclick="skipSetup()">✕ الخروج إلى الرئيسية</button></div>
    <div class="card"><p>هذه خطوة واحدة في البداية: الأرصدة الافتتاحية جاءت من ملف Excel دون تواريخ صلاحية.
    انظر إلى تاريخ الانتهاء على عبوة كل صنف واكتبه هنا، وحدّد الحد الأدنى الذي ننبّهك عنده قبل النفاد.
    كل بطاقة دفعة واحدة في مخزن واحد، فإذا كان للصنف دفعتان ستجده مرتين باسم مخزن كل منهما.
    يمكنك ترك ما لا تعرفه الآن والعودة إليه لاحقًا من الإعدادات.
    <b>للخروج الآن اضغط «الخروج إلى الرئيسية» في الأعلى أو «تخطي الآن والخروج» في الأسفل، وسيُحفظ ما كتبته.</b></p>
    ${unknown.length ? unknown.map(b => {
      const i = S.items.find(x => x.id === b.itemId) || { name: b.itemId, unit: '', min: 0 };
      return `<div class="itemcard"><div class="top"><b>${esc(i.name)}</b>
        <span class="muted">${esc(whName(b.warehouseId))} · الرصيد ${b.qty} ${esc(i.unit)}</span></div>
        <div class="grid"><div><label>تاريخ انتهاء الصلاحية</label>
        <input type="date" id="su_exp_${b.id}" oninput="updateSetupProgress()"></div>
        <div><label>نبّهني إذا نزل الرصيد عن</label>
        <input type="number" inputmode="numeric" min="0" id="su_min_${i.id}" value="${i.min || 0}"></div></div></div>`;
    }).join('') : '<p>لا توجد أرصدة افتتاحية بلا صلاحية. أحسنت.</p>'}
    </div>
    <div class="setupspacer"></div>
    <div class="setupbar"><b id="setupProgress"></b>
    <div class="btnrow"><button class="btn alt" onclick="skipSetup()">تخطي الآن والخروج</button>
    <button class="btn" onclick="saveSetup(true)">حفظ والخروج</button></div></div>`;
  updateSetupProgress();
}
function saveSetup(exitAfter) {
  const collect = collectSetup(); if (!collect) return;
  const ok = act(() => {
    collect();
    if (exitAfter || !unknownOpening().length) L.updateSettings(S, user, { setupDone: true });
  }, unknownOpening().length
    ? 'تم الحفظ والخروج. ما زالت هناك دفعات بلا تاريخ صلاحية؛ أكملها من تنبيه الرئيسية متى عرفت التواريخ.'
    : 'تم الإعداد الأولي. شكرًا لك.');
  if (ok && S.settings.setupDone) go('dash'); else if (ok) render();
}

/* ===== الرئيسية ===== */
/** الرئيسية: ماذا تريد أن تفعل؟ بلاطات كبيرة وتنبيهات. */
function vDash() {
  const al = L.alerts(S);
  const hs = L.homeStats(S);
  const pending = S.movements.filter(m => m.status === 'pending').length;
  const st = window.SudaroofClientSync ? SudaroofClientSync.status(S) : null;
  const perWh = hs.perWarehouse.map(x =>
    esc(x.warehouse.name) + ': ' + x.availableItems + ' صنفًا متوفرًا').join(' · ');
  $('view').innerHTML = `
    <h2>ماذا تريد أن تفعل؟</h2>
    ${al.negative.length ? `<div class="alert bad"><b>${al.negative.length}</b> دفعة بكمية سالبة ظاهرة في الرصيد — يلزم تصحيحها من المدير قبل أي صرف منها</div>` : ''}
    ${al.expired.length ? `<button class="alert bad" onclick="openExpiryReport('expired')"><b>${al.expired.length}</b> دفعة منتهية الصلاحية ومجمدة — اضغط لعرضها في تقرير الصلاحية</button>` : ''}
    ${st && st.conflicts.length && user.role === 'admin'
      ? `<button class="alert bad" onclick="go('settings')"><b>${st.conflicts.length}</b> تعارض مزامنة يحتاج قرارك — اضغط لمراجعته في الإعدادات</button>` : ''}
    ${hs.unknownBatches && user.role === 'admin' ? `<div class="setupalert">
      <b class="setupnum">${hs.unknownBatches}</b>
      <span>دفعة بلا تاريخ صلاحية (${hs.unknownItems} صنفًا) — حدّد تواريخها من عبواتها حتى لا تنتهي دون تنبيه</span>
      <button class="btn small" onclick="go('setup')">إكمال الإعداد</button></div>` : ''}
    <div class="statstrip" role="group" aria-label="حالة المخزون">
      <button class="stat ok" onclick="stockFilter='available';go('stock')"><b>${hs.availableItems}</b><span>صنف مفرد متوفر</span></button>
      <button class="stat warn" onclick="${user.role === 'admin' ? "go('setup')" : "openExpiryReport('unknown')"}"><b>${hs.unknownBatches}</b><span>دفعة بلا تاريخ صلاحية</span></button>
      <button class="stat bad" onclick="stockFilter='out';go('stock')"><b>${hs.outItems}</b><span>صنف مفرد نافد</span></button>
    </div>
    <p class="muted statnote">الأصناف المفردة فقط (${hs.singularItems} صنفًا) في المخزنين — ${perWh}. المتوفر يعني كمية قابلة للصرف؛ المنتهية مجمدة لا تُحسب متوفرة، والصنف المتوفر في المخزنين يُحسب في تفصيل كل منهما.</p>
    <div class="tiles">
      <button class="tile hero" onclick="go('out')"><span class="ic">${IC.out}</span><b>صرف مواد</b><span>إخراج مواد من المخزن</span></button>
      <button class="tile" onclick="go('in')"><span class="ic">${IC.in}</span><b>استلام مواد</b><span>إدخال مواد جديدة</span></button>
      <button class="tile" onclick="go('stock')"><span class="ic">${IC.stock}</span><b>عرض الرصيد</b><span>المتوفر وتاريخ صلاحيته</span></button>
      <button class="tile" onclick="go('stock');setTimeout(()=>{const i=$('stockSearch');if(i)i.focus()},60)"><span class="ic">${IC.search}</span><b>ابحث عن صنف</b><span>اكتب جزء من اسمه</span></button>
    </div>
    ${pending && user.role === 'admin' ? `<button class="alert" onclick="go('adjust')"><b>${pending}</b> طلب إرجاع/تالف بانتظار اعتمادك — اضغط للمراجعة</button>` : ''}
    ${S.counts.some(c => c.status === 'draft') && user.role === 'admin' ? `<button class="alert" onclick="go('count')">جرد مسودة بانتظار اعتمادك — اضغط للمراجعة</button>` : ''}
    ${al.expiring.length ? `<button class="alert" onclick="openExpiryReport('all')"><b>${al.expiring.length}</b> دفعة قاربت صلاحيتها على الانتهاء — اضغط لعرضها بترتيب اصرف أولًا</button>` : ''}
    ${al.low.length ? `<button class="alert" onclick="stockFilter='low';go('stock')"><b>${al.low.length}</b> صنف قارب على النفاد — اضغط لعرضه</button>` : ''}
    <div class="card"><h3>آخر الحركات</h3>
    ${user.role === 'admin' && L.lastUndoable(S) ? `<button class="btn alt" style="margin-bottom:12px" onclick="askUndo()">التراجع عن: ${esc(undoLabel(L.lastUndoable(S)))}</button>` : ''}
    ${mvList(S.movements.slice(-6).reverse())}</div>`;
}
function vMore() {
  const items = [['transfer', 'تحويل بين المخزنين'], ['adjust', 'إرجاع أو تالف'], ['count', 'الجرد'],
    ['items', 'الأصناف'], ['reports', 'التقارير والطباعة'], ['settings', 'الإعدادات والنسخ الاحتياطي']];
  $('view').innerHTML = `<h2>المزيد</h2>` + items.map(([k, n]) =>
    `<button class="pick" style="margin-bottom:10px" onclick="go('${k}')"><b>${n}</b><span>‹</span></button>`).join('');
}

/* ===== الرصيد: بحث فوري + تصنيف + ترتيب + صرف/استلام من البطاقة ===== */
let stockQ = '', stockCat = 'all', stockFilter = 'all', sortOpen = false,
  stockSort = localStorage.getItem('sr_sort') || 'name', stockDir = localStorage.getItem('sr_dir') || 'asc';
function setSort(k) {
  if (stockSort === k) stockDir = stockDir === 'asc' ? 'desc' : 'asc';
  else { stockSort = k; stockDir = k === 'qty' ? 'desc' : 'asc'; }
  localStorage.setItem('sr_sort', stockSort); localStorage.setItem('sr_dir', stockDir); render();
}
function stockRows() {
  let rows = L.searchSort(S, '', stockSort, stockDir, stockFilter);
  const q = stockQ.trim().toLowerCase().replace(/\s+/g, ' ');
  if (q) rows = rows.filter(r => r.item.name.toLowerCase().replace(/\s+/g, ' ').includes(q) ||
    (r.item.category || '').includes(stockQ.trim()));
  if (stockCat !== 'all') rows = rows.filter(r => r.item.category === stockCat);
  return rows;
}
function statusBadge(r) {
  if (r.total <= 0) return '<span class="badge b-red">نفد</span>';
  if (r.item.min && r.total <= r.item.min) return '<span class="badge b-amber">قرب ينفد</span>';
  return '<span class="badge b-green">موجود</span>';
}
/** شاشة الرصيد: بحث بحقل مختار وفئات وترتيب يختاره المستخدم. */
function vStock() {
  const rows = stockRows();
  const cats = ['all', ...new Set(S.items.filter(i => i.active).map(i => i.category).filter(Boolean))];
  const sortChips = [['name', 'الاسم'], ['qty', 'الكمية'], ['expiry', 'الأقرب انتهاءً'], ['last', 'آخر حركة']];
  $('view').innerHTML = `
    <h2>الرصيد</h2>
    <div class="searchbar">${IC.search}<input id="stockSearch" value="${esc(stockQ)}" placeholder="ابحث باسم الصنف…"
      oninput="stockQ=this.value;refreshStockList()"></div>
    <div class="chips">${cats.map(c => `<button class="chip ${stockCat === c ? 'on' : ''}" onclick="stockCat='${esc(c)}';render()">${c === 'all' ? 'الكل' : esc(c)}</button>`).join('')}</div>
    <div class="sortrow">
      ${uiMode === 'phone' ? `<button class="chip" onclick="sortOpen=!sortOpen;render()">رتّب حسب: ${sortChips.find(([k]) => k === stockSort)[1]} ${stockDir === 'asc' ? '↑' : '↓'}</button>
      ${sortOpen ? sortChips.map(([k, n]) => `<button class="chip ${stockSort === k ? 'on' : ''}" onclick="setSort('${k}')">${n}${stockSort === k ? (stockDir === 'asc' ? ' ↑' : ' ↓') : ''}</button>`).join('') : ''}`
      : `<span class="lbl">رتّب حسب:</span>` + sortChips.map(([k, n]) => `<button class="chip ${stockSort === k ? 'on' : ''}" onclick="setSort('${k}')">${n}${stockSort === k ? (stockDir === 'asc' ? ' ↑' : ' ↓') : ''}</button>`).join('')}
      <select style="width:auto;min-height:48px" onchange="stockFilter=this.value;render()">
      ${[['all', 'كل الحالات'], ['available', 'المتوفر فقط'], ['out', 'النافد'], ['low', 'القارب على النفاد'], ['expiring', 'القارب على الانتهاء']]
        .map(([k, n]) => `<option value="${k}" ${stockFilter === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <div id="stockList">${stockListHtml(rows)}</div>`;
}
function stockListHtml(rows) {
  if (!rows.length) return `<div class="empty">لم نجد صنفًا بهذا الاسم.<br>جرّب كلمة أقصر، أو امسح البحث.</div>`;
  if (uiMode === 'phone') return rows.map(r => `
    <div class="itemcard"><div class="top">
      <button class="name" onclick="itemDetail('${r.item.id}')">${esc(r.item.name)}</button>${statusBadge(r)}</div>
      <div class="bal">${r.total} <small>${esc(r.item.unit)} — ${S.warehouses.map((w, i) => esc(w.name) + ' ' + r.per[i].bal).join(' · ')}</small></div>
      <div class="muted">${esc(r.item.category || '')} · ${expiryText(r.expiry)}</div>
      <div class="acts"><button class="act-out" ${r.per.reduce((a,p)=>a+p.avail,0) <= 0 ? 'disabled style="opacity:.45" title="نافد — لا يمكن صرفه"' : `onclick="startWizard('out','${r.item.id}')"`}>صرف${r.per.reduce((a,p)=>a+p.avail,0) <= 0 ? ' (نافد)' : ''}</button>
      <button class="act-in" onclick="startWizard('in','${r.item.id}')">استلام</button></div></div>`).join('') +
    `<p class="muted">${rows.length} صنف</p>`;
  return `<div class="card tblwrap"><table><tr><th>الصنف</th><th>التصنيف</th>${S.warehouses.map(w => `<th>${esc(w.name)}</th>`).join('')}
    <th>الإجمالي</th><th>الصلاحية</th><th>الحالة</th><th></th></tr>
    ${rows.map(r => `<tr><td><button class="name" style="background:none;border:0;font-weight:800;color:var(--brand);font-size:17px" onclick="itemDetail('${r.item.id}')">${esc(r.item.name)}</button>${r.item.composite ? ' <span class="badge b-grey">مركب</span>' : ''}</td>
    <td>${esc(r.item.category || '—')}</td>${r.per.map(p => `<td>${p.bal}</td>`).join('')}
    <td><b>${r.total}</b> ${esc(r.item.unit)}</td><td>${expiryText(r.expiry)}</td><td>${statusBadge(r)}</td>
    <td style="white-space:nowrap"><button class="btn small" ${r.per.reduce((a,p)=>a+p.avail,0) <= 0 ? 'disabled style="opacity:.45" title="نافد — لا يمكن صرفه"' : `onclick="startWizard('out','${r.item.id}')"`}>صرف</button>
    <button class="btn small alt" onclick="startWizard('in','${r.item.id}')">استلام</button></td></tr>`).join('')}
    </table><p class="muted">${rows.length} صنف</p></div>`;
}
function refreshStockList() { $('stockList').innerHTML = stockListHtml(stockRows()); }

/* ===== تفاصيل صنف ===== */
function itemDetail(id) {
  const item = S.items.find(i => i.id === id); if (!item) return;
  tab = 'stock';
  const batches = S.batches.filter(b => b.itemId === id && b.qty !== 0)
    .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'));
  $('tabs').innerHTML = (uiMode === 'phone' ? PHONE_TABS : TABS).map(([k, n, ic]) =>
    `<button class="${k === 'stock' ? 'on' : ''}" onclick="go('${k}')">${ic}<span>${n}</span></button>`).join('');
  $('view').innerHTML = `
    <button class="btn alt small" onclick="go('stock')">→ العودة إلى الرصيد</button>
    <div style="height:12px"></div>
    <div class="card"><h2 style="margin:0">${esc(item.name)}</h2>
    <p class="muted">${esc(item.category || '')} · الوحدة: ${esc(item.unit)}${item.composite ? ' · مكوّن من: ' + item.components.map(c => esc(itemName(c.itemId)) + ' ×' + c.qty).join('، ') : ''}</p>
    <div class="bal" style="font-size:38px;font-weight:800">${S.warehouses.map(w => L.balance(S, id, w.id)).reduce((a, b) => a + b, 0)} <small style="font-size:16px;color:var(--muted)">${esc(item.unit)} — ${S.warehouses.map(w => esc(w.name) + ' ' + L.balance(S, id, w.id)).join(' · ')}</small></div>
    <div class="acts" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px">
      <button class="act-out" style="min-height:56px;border-radius:12px;font-size:18px;font-weight:800;border:0${((item.composite ? L.balance(S,id,'w1')+L.balance(S,id,'w2') : L.available(S,id,'w1')+L.available(S,id,'w2')) <= 0) ? ';opacity:.45' : ''}" ${((item.composite ? L.balance(S,id,'w1')+L.balance(S,id,'w2') : L.available(S,id,'w1')+L.available(S,id,'w2')) <= 0) ? 'disabled title="نافد — لا يمكن صرفه"' : `onclick="startWizard('out','${id}')"`}>صرف</button>
      ${item.kind === 'ab'
        ? item.components.map(c => `<button class="act-in" style="min-height:56px;border-radius:12px;font-size:18px;font-weight:700;border:0" onclick="startWizard('in','${c.itemId}')">استلام الطرف ${c.part}</button>`).join('')
        : `<button class="act-in" style="min-height:56px;border-radius:12px;font-size:18px;font-weight:700;border:0" onclick="startWizard('in','${id}')">استلام</button>`}</div></div>
    ${item.kind === 'ab' ? `<div class="card"><h3>حالة الطرفين والمجموعات الكاملة</h3>
      ${S.warehouses.map(w => { const st = L.abStatus(S, id, w.id); return `<div class="itemcard"><div class="top"><b>${esc(w.name)}</b>
        <span class="badge ${st.imbalanced ? 'b-amber' : 'b-green'}">${st.completeSets} مجموعة كاملة${st.imbalanced ? ' · عدم توازن' : ''}</span></div>
        <div class="muted">${st.parts.map(x => 'الطرف ' + x.part + ': ' + esc(x.name) + ' — ' + x.stock + ' ' + esc(x.unit) + ' (النسبة ' + x.ratio + ' لكل مجموعة، فائض ' + x.surplus + ')').join('<br>')}</div>
        ${st.warning ? '<p class="muted">' + esc(st.warning) + '</p>' : ''}</div>`; }).join('')}
      <p class="muted">استلم كل طرف على حدة، واصرف المجموعات الكاملة معًا. الصرف يخصم الطرفين الأقرب انتهاءً أولًا.</p></div>` : ''}
    <div class="card"><h3>الكميات المتوفرة وتواريخ صلاحيتها</h3>
    ${item.composite ? '<p class="muted">يُصرف المركّب من مكوّناته، الأقرب انتهاءً أولًا.</p>' :
      batches.length ? batches.map(b => `<div class="itemcard"><div class="top"><b>${b.qty} ${esc(item.unit)}</b>
        <span class="badge ${b.qty < 0 || L.isExpired(b) ? 'b-red' : 'b-green'}">${b.qty < 0 ? 'كمية سالبة — يلزم تصحيحها' : expiryText(b.expiry, b.unknownExpiry)}</span></div>
        <div class="muted">${esc(whName(b.warehouseId))} · دخلت بتاريخ ${b.receivedAt}${b.production ? ' · إنتاج ' + b.production : ''}</div></div>`).join('')
      : '<div class="empty">لا توجد كمية متوفرة.</div>'}</div>
    <div class="card"><h3>حركات الصنف</h3>${mvList(S.movements.filter(m => m.itemId === id).slice().reverse())}</div>`;
  window.scrollTo(0, 0);
}

/* ===== معالج صرف/استلام: خطوات موجهة ===== */
let W = null;
/**
 * يبدأ معالج صرف/استلام موجهًا من 3 خطوات.
 * @param {'in'|'out'} kind نوع العملية
 * @param {string} [itemId] صنف مهيأ مسبقًا (من بطاقة أو تقرير الصلاحية)
 * @param {{warehouseId?:string, qty?:number}} [opts] مخزن وكمية مقترحة
 */
function startWizard(kind, itemId, opts) {
  tab = kind;
  const o = opts || {};
  W = { kind, step: itemId ? 2 : 1, itemId: itemId || null,
    wh: S.warehouses.some(w => w.id === o.warehouseId) ? o.warehouseId : 'w1',
    qty: +o.qty > 0 ? +o.qty : 1, party: '', project: '',
    type: kind === 'in' ? 'supplier' : 'sale', receipt: '', receiptOut: '', prod: '', exp: '', q: '', cat: 'all', done: false };
  clearMsg(); renderWizard();
}
function wizardTabs() {
  const tabs = uiMode === 'phone' ? PHONE_TABS : TABS;
  $('tabs').innerHTML = tabs.map(([k, n, ic]) =>
    `<button class="${k === tab ? 'on' : ''}" onclick="go('${k}')">${ic}<span>${n}</span></button>`).join('');
}
function stepsBar(n) { return `<div class="steps">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>`; }
function recentParties() {
  return [...new Set(S.movements.map(m => m.party).filter(Boolean))].slice(-6).reverse();
}
function renderWizard() {
  wizardTabs();
  const out = W.kind === 'out';
  if (W.step === 1) {
    const cats = ['all', ...new Set(S.items.filter(i => i.active).map(i => i.category).filter(Boolean))];
    $('view').innerHTML = `${stepsBar(1)}
      <div class="steptitle">${out ? 'ما الصنف الذي ستصرفه؟' : 'ما الصنف الذي ستستلمه؟'}</div>
      <p class="muted">الخطوة 1 من 3 — اختر الصنف${out ? '. الأصناف النافدة في آخر القائمة ولا يمكن اختيارها' : ''}.</p>
      <div class="searchbar">${IC.search}<input id="wq" value="${esc(W.q)}" placeholder="ابحث باسم الصنف…"
        oninput="W.q=this.value;refreshPick()"></div>
      <div class="chips">${cats.map(c => `<button class="chip ${W.cat === c ? 'on' : ''}" onclick="W.cat='${esc(c)}';renderWizard()">${c === 'all' ? 'كل التصنيفات' : esc(c)}</button>`).join('')}</div>
      <div class="picklist" id="picklist">${pickHtml(pickItems(), out)}</div>`;
    const i = $('wq'); if (i && uiMode === 'desktop') i.focus();
  } else if (W.step === 2) {
    const item = S.items.find(i => i.id === W.itemId);
    const bal = L.balance(S, item.id, W.wh);
    $('view').innerHTML = `${stepsBar(2)}
      <div class="steptitle">${out ? 'ما الكمية التي ستصرفها؟' : 'ما الكمية التي ستستلمها؟'}</div>
      <p class="muted">الخطوة 2 من 3 — <b>${esc(item.name)}</b> · المتوفر في ${esc(whName(W.wh))}: <b>${bal} ${esc(item.unit)}</b>${out ? ' · نصرف الأقرب انتهاءً أولًا' : ''}</p>
      <div class="card">
      <label>المخزن</label>
      <div class="chips">${S.warehouses.map(w => `<button class="chip ${W.wh === w.id ? 'on' : ''}" onclick="W.wh='${w.id}';renderWizard()">${esc(w.name)} (${L.balance(S, item.id, w.id)})</button>`).join('')}</div>
      <label>الكمية (${esc(item.unit)})</label>
      <div class="qtyrow"><button onclick="W.qty=Math.max(1,(+W.qty||0)-1);renderWizard()" aria-label="إنقاص">−</button>
      <input id="wqty" type="number" inputmode="decimal" min="0" step="any" value="${W.qty}" onchange="W.qty=+this.value">
      <button onclick="W.qty=(+W.qty||0)+1;renderWizard()" aria-label="زيادة">+</button></div>
      <div class="quick">${[5, 10, 25, 50, 100].map(n => `<button class="chip" onclick="W.qty=${n};renderWizard()">${n}</button>`).join('')}</div>
      ${out ? `<label>لمن الصرف؟ (اختياري)</label>
      <input id="wparty" value="${esc(W.party)}" placeholder="اسم العميل أو الجهة" onchange="W.party=this.value">
      ${recentParties().length ? `<div class="chips" style="margin-top:8px">${recentParties().map(p => `<button class="chip" onclick="W.party='${esc(p)}';renderWizard()">${esc(p)}</button>`).join('')}</div>` : ''}
      <label>رقم المشروع (اختياري)</label><input id="wproject" value="${esc(W.project)}" onchange="W.project=this.value">
      <label>رقم إيصال الصرف اليدوي (اختياري)</label><input id="wreceiptout" value="${esc(W.receiptOut)}" placeholder="إن كان لديك إيصال ورقي" onchange="W.receiptOut=this.value">`
      : `<label>ممن الاستلام؟</label>
      <div class="chips">${[['supplier', 'مورد'], ['return', 'إرجاع من عميل']].map(([k, n]) => `<button class="chip ${W.type === k ? 'on' : ''}" onclick="W.type='${k}';renderWizard()">${n}</button>`).join('')}</div>
      <input id="wparty" value="${esc(W.party)}" placeholder="اسم المورد أو العميل" onchange="W.party=this.value">
      <label>رقم إذن الاستلام</label><input id="wreceipt" value="${esc(W.receipt)}" placeholder="من الورقة التي جاءت مع المواد" onchange="W.receipt=this.value">
      ${item.hasExpiry ? `<label>تاريخ انتهاء الصلاحية (على العبوة)</label><input id="wexp" type="date" value="${W.exp}" onchange="W.exp=this.value">
      <label>تاريخ الإنتاج (اختياري)</label><input id="wprod" type="date" value="${W.prod}" onchange="W.prod=this.value">` : ''}`}
      </div>
      <div class="btnrow"><button class="btn alt" onclick="W.step=1;renderWizard()">رجوع</button>
      <button class="btn" onclick="wizardToConfirm()">التالي</button></div>`;
  } else if (W.step === 3) {
    const item = S.items.find(i => i.id === W.itemId);
    let planHtml = '';
    if (out) {
      try {
        const parts = item.composite ? item.components.map(c => ({ name: itemName(c.itemId), plan: L.fefoPlan(S, c.itemId, W.wh, c.qty * W.qty) }))
          : [{ name: item.name, plan: L.fefoPlan(S, item.id, W.wh, +W.qty) }];
        planHtml = '<br>سيخرج من: ' + parts.flatMap(p => p.plan.map(x =>
          `${esc(p.name)} ${x.qty} (${expiryText(x.expiry)})`)).join('، ');
      } catch (e) { planHtml = '<br><span style="color:var(--red)">' + esc(friendly(e)) + '</span>'; }
    }
    $('view').innerHTML = `${stepsBar(3)}
      <div class="steptitle">تأكد قبل التنفيذ</div>
      <p class="muted">الخطوة 3 من 3</p>
      <div class="summary">${out ? 'ستصرف' : 'ستستلم'} <b>${W.qty} ${esc(item.unit)}</b> من <b>${esc(item.name)}</b><br>
      ${out ? 'من' : 'إلى'} <b>${esc(whName(W.wh))}</b>${W.party ? (out ? ' إلى <b>' : ' من <b>') + esc(W.party) + '</b>' : ''}${W.project ? ' · مشروع <b>' + esc(W.project) + '</b>' : ''}
      ${!out ? '<br>نوع الاستلام: <b>' + (W.type === 'return' ? 'إرجاع من عميل' : 'استلام من مورد') + '</b> · رقم إذن الاستلام: <b>' + esc(W.receipt) + '</b>' : ''}
      ${out && W.receiptOut ? '<br>رقم إيصال الصرف اليدوي: <b>' + esc(W.receiptOut) + '</b>' : ''}
      ${!out && W.exp ? '<br>الصلاحية حتى <b>' + W.exp + '</b>' : ''}${planHtml}
      ${!out && W.exp && W.exp < L.today() ? '<br><span style="color:var(--red)"><b>تنبيه: هذه الكمية منتهية الصلاحية، وستدخل مجمدة لا تُصرف.</b></span>' : ''}
      ${!out && W.type === 'return' ? '<br><b>هذا إرجاع: سيُرسل طلبًا إلى المدير، ولن يدخل الرصيد إلا بعد اعتماده.</b><br>الرصيد الحالي يبقى: <b>' + L.balance(S, item.id, W.wh) + ' ' + esc(item.unit) + '</b>' : '<br>الرصيد بعد العملية: <b>' + (L.balance(S, item.id, W.wh) + (out ? -W.qty : +W.qty)) + ' ' + esc(item.unit) + '</b>'}</div>
      <div style="height:14px"></div>
      <div class="btnrow"><button class="btn alt" onclick="W.step=2;renderWizard()">رجوع وتعديل</button>
      <button class="btn" onclick="wizardExecute()">${out ? 'نفّذ الصرف' : W.type === 'return' ? 'أرسل طلب الإرجاع إلى المدير' : 'نفّذ الاستلام'}</button></div>`;
  }
  window.scrollTo(0, 0);
}
function pickItems() {
  const out = W.kind === 'out', q = W.q.trim().toLowerCase();
  let items = S.items.filter(i => i.active && (out || !i.composite) &&
    (W.cat === 'all' || i.category === W.cat) &&
    (!q || i.name.toLowerCase().includes(q) || (i.category || '').includes(W.q.trim())));
  if (out) { // المتاح أولًا، والنافد أخيرًا
    const avail = i => S.warehouses.map(w => i.composite ? L.balance(S, i.id, w.id) : L.available(S, i.id, w.id)).reduce((a, b) => a + b, 0);
    items = items.map(i => ({ i, a: avail(i) })).sort((x, y) => (y.a > 0) - (x.a > 0) || x.i.name.localeCompare(y.i.name)).map(x => x.i);
  }
  return items;
}
function pickHtml(items, out) {
  if (!items.length) return '<div class="empty">لم نجد صنفًا بهذا الاسم.<br>جرّب كلمة أقصر أو تصنيفًا آخر.</div>';
  return items.slice(0, 80).map(i => {
    const total = S.warehouses.map(w => L.balance(S, i.id, w.id)).reduce((a, b) => a + b, 0);
    const avail = S.warehouses.map(w => i.composite ? L.balance(S, i.id, w.id) : L.available(S, i.id, w.id)).reduce((a, b) => a + b, 0);
    const dead = out && avail <= 0;
    return `<button class="pick" ${dead ? 'disabled style="opacity:.45"' : `onclick="W.itemId='${i.id}';W.step=2;renderWizard()"`}>
      <span><b>${esc(i.name)}</b>${dead ? ' <span class="badge b-red">نافد</span>' : ''}<br><span class="muted">${esc(i.category || '')} · ${expiryText(L.nearestExpiry(S, i.id, 'w1'))}</span></span>
      <span class="q">${total} <small>${esc(i.unit)}</small></span></button>`;
  }).join('') + (items.length > 80 ? '<p class="muted">اكتب في البحث لتضييق النتائج.</p>' : '');
}
function refreshPick() { $('picklist').innerHTML = pickHtml(pickItems(), W.kind === 'out'); }
function wizardToConfirm() {
  const qtyEl = $('wqty'); if (qtyEl) W.qty = +qtyEl.value;
  if ($('wparty')) W.party = $('wparty').value;
  if ($('wproject')) W.project = $('wproject').value;
  if ($('wreceipt')) W.receipt = $('wreceipt').value;
  if ($('wreceiptout')) W.receiptOut = $('wreceiptout').value;
  if ($('wexp')) W.exp = $('wexp').value;
  if ($('wprod')) W.prod = $('wprod').value;
  if (!(+W.qty > 0)) { msg('اكتب كمية أكبر من صفر، أو استخدم زر +.', false); return; }
  const item = S.items.find(i => i.id === W.itemId);
  if (W.kind === 'in' && !W.receipt.trim()) { msg('اكتب رقم إذن الاستلام من الورقة التي جاءت مع المواد.', false); return; }
  if (W.kind === 'in' && item.hasExpiry && !W.exp) { msg('اكتب تاريخ انتهاء الصلاحية المكتوب على العبوة.', false); return; }
  if (W.kind === 'out') {
    try {
      if (item.composite) item.components.forEach(c => L.fefoPlan(S, c.itemId, W.wh, c.qty * W.qty));
      else L.fefoPlan(S, item.id, W.wh, +W.qty);
    } catch (e) { msg(friendly(e), false); return; }
  }
  clearMsg(); W.step = 3; renderWizard();
}
/** ينفذ الصرف/الاستلام بعد تأكيد بملخص بشري. */
function wizardExecute() {
  if (W.done) return;
  const item = S.items.find(i => i.id === W.itemId);
  try {
    const res = L.transact(S, () => {
      if (W.kind === 'out')
        return { mv: L.issue(S, user, { itemId: W.itemId, warehouseId: W.wh, type: 'sale', qty: +W.qty,
          party: W.party, project: W.project, receiptNo: W.receiptOut || null }) };
      return L.receive(S, user, { itemId: W.itemId, warehouseId: W.wh, type: W.type, qty: +W.qty,
        party: W.party, receiptNo: W.receipt, production: W.prod || null, expiry: W.exp || null });
    }, () => save(true));
    if (user) user = S.users.find(u => u.id === user.id) || user;
    W.done = true; clearMsg();
    const mv = res.mv || res.movement;
    const bal = L.balance(S, item.id, W.wh);
    $('view').innerHTML = `<div class="card success"><div class="tick">${IC.tick}</div>
      <h2>${W.kind === 'out' ? 'تم الصرف' : res.pending ? 'أُرسل طلب الإرجاع إلى المدير' : 'تم الاستلام'}</h2>
      <p style="font-size:19px">${W.qty} ${esc(item.unit)} من <b>${esc(item.name)}</b><br>
      <span class="muted">${W.kind === 'in' ? 'نوع الاستلام: ' + (W.type === 'return' ? 'إرجاع من عميل' : 'استلام من مورد') + ' · رقم إذن الاستلام ' + esc(W.receipt) + ' · ' : ''}رقم العملية ${esc(mv.receipt || '')} · الرصيد في ${esc(whName(W.wh))}: <b>${bal} ${esc(item.unit)}</b>${res.pending ? ' (لم يتغير حتى يعتمد المدير)' : ''}</span></p>
      ${res.warning ? `<p style="color:var(--amber)"><b>${esc(res.warning)}</b></p>` : ''}
      <div class="btnrow"><button class="btn alt" onclick="startWizard('${W.kind}')">${W.kind === 'out' ? 'صرف آخر' : 'استلام آخر'}</button>
      <button class="btn" onclick="go('dash')">الرئيسية</button></div>
      ${user.role === 'admin' && L.lastUndoable(S) ? `<button class="chip" style="margin-top:12px" onclick="askUndo()">أخطأت؟ التراجع عن: ${esc(undoLabel(L.lastUndoable(S)))}</button>` : ''}</div>`;
    window.scrollTo(0, 0);
  } catch (e) {
    if (user) user = S.users.find(u => u.id === user.id) || user;
    msg(e.message === '__persist_failed__'
      ? 'لم تُحفظ البيانات: مساحة التخزين ممتلئة أو غير متاحة. أُلغيت العملية بالكامل ولم يتغير الرصيد، فلن تتكرر عند إعادة المحاولة. حرّر مساحة ثم اضغط التنفيذ مرة أخرى.'
      : friendly(e), false);
  }
}

/* ===== تحويل / رجوع وتالف / جرد / أصناف / تقارير / إعدادات ===== */
const itemOptions = compositeToo => S.items.filter(i => i.active && (compositeToo || !i.composite))
  .map(i => `<option value="${i.id}">${esc(i.name)} (${esc(i.unit)})</option>`).join('');
/** شاشة التحويل بين المخزنين. */
function vTransfer() {
  $('view').innerHTML = `<h2>تحويل بين المخزنين</h2><div class="card">
    <label>الصنف</label><select id="f_item">${itemOptions(false)}</select>
    <div class="grid"><div><label>من</label><select id="f_from">${whOptions('w1')}</select></div>
    <div><label>إلى</label><select id="f_to">${whOptions('w2')}</select></div>
    <div><label>الكمية</label><input id="f_qty" type="number" inputmode="decimal" min="0" step="any"></div></div>
    <p class="muted">ستنتقل الكمية بنفس تاريخ صلاحيتها، ويتحرك الأقرب انتهاءً أولًا.</p>
    <button class="btn" onclick="act(()=>L.transfer(S,user,{itemId:$('f_item').value,from:$('f_from').value,to:$('f_to').value,qty:+$('f_qty').value}),'تم التحويل بنجاح.')">نفّذ التحويل</button></div>`;
}
/** شاشة طلب مرتجع/تالف واعتماد المدير. */
function vAdjust() {
  const pending = S.movements.filter(m => m.status === 'pending');
  const pendingCard = `<div class="card"><h3>بانتظار المدير (${pending.length})</h3>
    ${pending.length ? pending.map(m => `<div class="itemcard"><div class="top"><b>${esc(itemName(m.itemId))}</b>
      <span class="badge b-amber">${TYPE_AR[m.type]}</span></div>
      <div>الكمية ${m.qty} · ${esc(whName(m.warehouseId))} · طلبها ${esc(m.user)}${m.party ? ' · ' + esc(m.party) : ''}${m.receipt ? ' · إذن ' + esc(m.receipt) : ''}</div>
      ${m.warning ? `<p style="color:var(--amber)"><b>${esc(m.warning)}</b></p>` : ''}
      ${user.role === 'admin' ? `<div class="btnrow"><button class="btn" onclick="approveAdj('${m.id}')">اعتماد</button>
      <button class="btn danger" onclick="rejectAdj('${m.id}')">رفض</button></div>` : '<p class="muted">بانتظار اعتماد المدير.</p>'}
      </div>`).join('') : '<div class="empty">لا توجد طلبات بانتظار المدير.</div>'}</div>`;
  const formCard = `<div class="card"><p class="muted">يصل الطلب إلى المدير، ولا يتغير الرصيد إلا بعد اعتماده.</p>
    <label>النوع</label><div class="chips" id="kindChips">
      <button class="chip ${adjustKind === 'return' ? 'on' : ''}" data-k="return" onclick="pickKind(this)">إرجاع من عميل (يضاف)</button>
      <button class="chip ${adjustKind === 'damaged' ? 'on' : ''}" data-k="damaged" onclick="pickKind(this)">تالف (يخصم)</button></div>
    <label>الصنف</label><select id="f_item">${itemOptions(false)}</select>
    <div class="grid"><div><label>المخزن</label><select id="f_wh">${whOptions()}</select></div>
    <div><label>الكمية</label><input id="f_qty" type="number" inputmode="decimal" min="0" step="any"></div></div>
    <label>الجهة أو السبب</label><input id="f_party" placeholder="مثال: إرجاع من مشروع كذا / عبوة مكسورة">
    <label>تاريخ صلاحية المرتجع (مطلوب إن كان للصنف صلاحية)</label><input id="f_exp" type="date">
    <div style="height:12px"></div>
    <button class="btn" onclick="act(()=>L.requestAdjust(S,user,{kind:adjustKind,itemId:$('f_item').value,warehouseId:$('f_wh').value,qty:$('f_qty').value,party:$('f_party').value,reason:$('f_party').value,expiry:$('f_exp').value||null}),'تم إرسال الطلب إلى المدير.')">إرسال إلى المدير</button></div>`;
  // المدير يرى الاعتماد أولًا قبل نموذج طلب جديد
  $('view').innerHTML = `<h2>إرجاع أو تالف</h2>` +
    (user.role === 'admin' && pending.length ? pendingCard + formCard : formCard + pendingCard);
}
function rejectAdj(id) {
  const m = S.movements.find(x => x.id === id); if (!m) return;
  askConfirm('رفض هذا الطلب؟', (TYPE_AR[m.type] || m.type) + ' — ' + itemName(m.itemId) + ' ×' + m.qty +
    '. لن يتغير الرصيد، وسيبقى الطلب ظاهرًا كمرفوض في السجل.', 'نعم، ارفض الطلب',
    () => act(() => L.approveAdjust(S, user, id, false), 'رُفض الطلب ولم يتغير الرصيد.'));
}
function approveAdj(id) {
  const m = S.movements.find(x => x.id === id);
  if (m && m.warning) {
    askConfirm('اعتماد مرتجع منتهي الصلاحية؟', m.warning, 'نعم، اعتمد رغم الانتهاء',
      () => act(() => L.approveAdjust(S, user, id, true, { force: true }), 'تم الاعتماد، ودخلت بتاريخ الكمية مجمدة لا تُصرف.'));
  } else act(() => L.approveAdjust(S, user, id, true), 'تم الاعتماد وتعديل الرصيد.');
}
let adjustKind = 'return';
function pickKind(el) {
  adjustKind = el.dataset.k;
  document.querySelectorAll('#kindChips .chip').forEach(c => c.classList.toggle('on', c === el));
}
/** شاشة الجرد ربع السنوي. */
let countKeeper = '';
function vCount() {
  const wh = $('c_wh') ? $('c_wh').value : 'w1';
  if ($('c_keeper')) countKeeper = $('c_keeper').value;
  const rows = S.items.filter(i => i.active && !i.composite); // شامل الأصناف الصفرية
  const drafts = S.counts.filter(c => c.status === 'draft');
  $('view').innerHTML = `<h2>الجرد</h2>
    ${user.role === 'admin' && drafts.length ? countListHtml(drafts, 'جرد بانتظار اعتمادك') : ''}
    <div class="card">
    <p class="muted">عدّ الموجود فعليًا واكتب العدد لكل صنف، بما فيه الصفري. يُحسب الفرق تلقائيًا، ولا يتغير الرصيد إلا بعد اعتماد المدير. التالف منفصل ولا يُحمَّل على الأمين؛ العجز المفقود وحده يُحمَّل عليه.</p>
    <label>المخزن</label><select id="c_wh" onchange="render()">${whOptions(wh)}</select>
    <label>اسم أمين المخزن (مطلوب ويُحفظ مع الجرد)</label><input id="c_keeper" value="${esc(countKeeper)}" placeholder="يُحمَّل العجز المفقود عليه" onchange="countKeeper=this.value">
    ${rows.map((i, n) => `<div class="itemcard"><div class="top"><b>${n + 1}. ${esc(i.name)}</b>
      <span class="muted">رصيد النظام ${L.balance(S, i.id, wh)} ${esc(i.unit)}</span></div>
      <div class="grid"><div><label>العدد الفعلي</label><input type="number" inputmode="decimal" step="any" id="ca_${i.id}" value="${L.balance(S, i.id, wh)}"></div>
      <div><label>منها تالف</label><input type="number" inputmode="decimal" step="any" id="cd_${i.id}" value="0"></div></div></div>`).join('')}
    <button class="btn" onclick="doCount()">حفظ الجرد</button></div>
    ${countListHtml(S.counts.slice().reverse(), 'عمليات جرد سابقة')}`;
}
function countListHtml(counts, title) {
  return `<div class="card"><h3>${title}</h3>${counts.length ? counts.map(c =>
    `<div class="itemcard"><b>${c.date} — ${esc(whName(c.warehouseId))}</b> · ${c.status === 'approved' ? 'معتمد (أمين: ' + esc(c.keeper) + ')' : c.status === 'cancelled' ? 'ملغى (أمين: ' + esc(c.keeper || '') + ')' : 'بانتظار المدير (أمين: ' + esc(c.keeper || 'غير مسجل') + ')'}
    <div class="muted">${c.lines.filter(l => l.diff !== 0 || l.damaged > 0).map(l =>
      `${esc(itemName(l.itemId))}: نظام ${l.system}، فعلي ${l.actual}، تالف ${l.damaged} (منفصل)، عجز محمّل ${l.charged || 0}، فرق ${l.diff}`).join('<br>') || 'بلا فروق'}</div>
    ${c.status === 'draft' && user.role === 'admin' ? `<div class="btnrow"><button class="btn" onclick="approveCountUi('${c.id}')">اعتماد وتسوية</button>
    <button class="btn alt" onclick="askConfirm('إلغاء مسودة الجرد؟','لن يتغير الرصيد، وستبقى المسودة ظاهرة كملغاة.','نعم، ألغِ المسودة',()=>act(()=>L.cancelCount(S,user,'${c.id}'),'أُلغيت مسودة الجرد.'))">إلغاء المسودة</button></div>` : ''}
    </div>`).join('') : '<div class="empty">لا توجد عمليات جرد بعد.</div>'}</div>`;
}
function approveCountUi(id) {
  const c = S.counts.find(x => x.id === id); if (!c) return;
  const changed = c.lines.filter(l => L.balance(S, l.itemId, c.warehouseId) !== l.system);
  if (changed.length) {
    askConfirm('تغيّر الرصيد منذ الجرد', 'تغيّر رصيد: ' + changed.map(l =>
      itemName(l.itemId) + ' كان ' + l.system + ' وصار ' + L.balance(S, l.itemId, c.warehouseId)).join('، ') +
      '. الاعتماد الآن يعيد حساب الفرق على الرصيد الحالي ليصبح الرصيد هو الصافي المعدود (أمين: ' + (c.keeper || '') + ').',
      'نعم، اعتمد بإعادة الحساب',
      () => act(() => L.approveCount(S, user, id, $('c_keeper') ? $('c_keeper').value : null, { force: true }), 'تم اعتماد الجرد وتسوية الرصيد بإعادة الحساب.'));
  } else act(() => L.approveCount(S, user, id, $('c_keeper') ? $('c_keeper').value : null), 'تم اعتماد الجرد وتسوية الرصيد.');
}
function doCount() {
  const wh = $('c_wh').value;
  countKeeper = $('c_keeper').value;
  if (!countKeeper.trim()) { msg('اكتب اسم أمين المخزن قبل حفظ الجرد؛ سيُحفظ معه ويُحمَّل العجز المفقود عليه.', false); $('c_keeper').focus(); return; }
  const lines = S.items.filter(i => i.active && !i.composite)
    .map(i => ({ itemId: i.id, actual: $('ca_' + i.id).value, damaged: $('cd_' + i.id).value }));
  act(() => L.createCount(S, user, wh, lines, countKeeper), 'تم حفظ الجرد، وهو بانتظار اعتماد المدير.');
}
function vItems() {
  $('view').innerHTML = `<h2>الأصناف</h2>` + (user.role !== 'admin'
    ? '<div class="card"><p>إضافة الأصناف والأنظمة المركبة للمدير فقط. يمكنك عرض الأصناف أدناه.</p></div>' : `
    <div class="card"><h3>صنف جديد</h3>
    <label>الاسم</label><input id="i_name" placeholder="كما هو مكتوب على العبوة">
    <div class="grid"><div><label>الوحدة</label><select id="i_unit"><option>جردل</option><option>كيس</option><option>رول</option><option>متر</option><option>قطعة</option><option>علبة</option></select></div>
    <div><label>التصنيف</label><input id="i_cat" placeholder="مثال: عزل مائي"></div>
    <div><label>نبّهني إذا نزل الرصيد عن</label><input id="i_min" type="number" value="0"></div>
    <div><label>له صلاحية؟</label><select id="i_exp"><option value="1">نعم</option><option value="0">لا</option></select></div></div>
    <div style="height:12px"></div>
    <button class="btn" onclick="act(()=>L.addItem(S,user,{name:$('i_name').value,unit:$('i_unit').value,category:$('i_cat').value,min:+$('i_min').value,hasExpiry:$('i_exp').value==='1'}),'تمت إضافة الصنف.')">إضافة الصنف</button></div>
    <div class="card"><h3>طين A/B (مادتان مختلفتان تُصرفان معًا)</h3>
    <p class="muted">مثال: الطرف A جردل والطرف B شوال أو رول. الرصيد بعدد المجموعات الكاملة، والصرف يخصم الطرفين بنسبة كل مجموعة والأقرب انتهاءً أولًا.</p>
    <label>اسم الطين</label><input id="ab_name" placeholder="مثال: طين عزل A/B">
    <div class="grid"><div><label>الطرف A</label><select id="ab_a">${S.items.filter(i=>i.active&&!i.composite).map(i=>`<option value="${i.id}">${esc(i.name)} (${esc(i.unit)})</option>`).join('')}</select></div>
    <div><label>كمية A في المجموعة</label><input id="ab_aq" type="number" value="1" min="0" step="any"></div>
    <div><label>الطرف B</label><select id="ab_b">${S.items.filter(i=>i.active&&!i.composite).map(i=>`<option value="${i.id}">${esc(i.name)} (${esc(i.unit)})</option>`).join('')}</select></div>
    <div><label>كمية B في المجموعة</label><input id="ab_bq" type="number" value="1" min="0" step="any"></div></div>
    <div style="height:12px"></div>
    <button class="btn" onclick="doAB()">إضافة طين A/B</button></div>
    <div class="card"><h3>نظام مركب (عدة مواد معًا)</h3>
    <label>اسم النظام</label><input id="c_name">
    <label>المكوّنات — سطر لكل مكوّن: الاسم:الكمية</label>
    <textarea id="c_comp" rows="3" placeholder="IZOFLEX 7000:1"></textarea>
    <div style="height:12px"></div>
    <button class="btn alt" onclick="doComposite()">إضافة النظام</button></div>`) + `
    <div class="card"><h3>كل الأصناف (${S.items.filter(i => i.active).length})</h3>
    ${S.items.filter(i => i.active).map(i => `<div class="itemcard"><div class="top">
      <button class="name" onclick="itemDetail('${i.id}')">${esc(i.name)}</button>
      ${user.role === 'admin' ? `<button class="chip" onclick="askConfirm('تعطيل الصنف؟','سيختفي «${esc(i.name)}» من الصرف والاستلام، ويبقى تاريخه وحركاته في السجل.','نعم، عطّل الصنف',()=>act(()=>L.deactivateItem(S,user,'${i.id}'),'تم تعطيل الصنف.'))">تعطيل</button>` : ''}</div>
      <div class="muted">${esc(i.category || '—')} · ${esc(i.unit)} · ${i.hasExpiry ? 'له صلاحية' : 'بلا صلاحية'}${i.kind === 'ab' ? ' · طين A/B: ' + i.components.map(c => c.part + ' ' + esc(itemName(c.itemId)) + '×' + c.qty).join(' + ') : i.composite ? ' · مركّب: ' + i.components.map(c => esc(itemName(c.itemId)) + '×' + c.qty).join('، ') : ''}</div></div>`).join('')}</div>`;
}
function doAB() {
  act(() => L.addItem(S, user, { name: $('ab_name').value, kind: 'ab',
    components: [{ itemId: $('ab_a').value, qty: +$('ab_aq').value },
                 { itemId: $('ab_b').value, qty: +$('ab_bq').value }] }),
    'تمت إضافة طين A/B. استلم كل طرف على حدة، واصرف المجموعات الكاملة معًا.');
}
function doComposite() {
  act(() => {
    const comps = $('c_comp').value.split('\n').map(s => s.trim()).filter(Boolean).map(line => {
      const [name, qty] = line.split(':');
      const it = S.items.find(i => i.active && !i.composite && i.name.toLowerCase() === name.trim().toLowerCase());
      if (!it) throw new Error('مكوّن غير موجود: ' + name);
      return { itemId: it.id, qty: qty === undefined ? NaN : +qty };
    });
    L.addItem(S, user, { name: $('c_name').value, unit: 'نظام', composite: true, components: comps });
  }, 'تمت إضافة النظام المركب.');
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: type || 'text/csv;charset=utf-8' }));
  a.download = name; a.click();
}
/* ===== تقرير الصلاحية والانتهاء: اصرف أولًا ===== */
let expiryWh = 'all', expiryPeriod = 'all';
const EXPIRY_BUCKETS = [
  ['expired', 'منتهية', '#c0392b'], ['d30', 'تنتهي خلال 30 يومًا', '#d35400'],
  ['d60', 'خلال 31–60 يومًا', '#b7791f'], ['d90', 'خلال 61–90 يومًا', '#1496C8'],
  ['over90', 'أكثر من 90 يومًا', '#2E9E2E'], ['unknown', 'غير مسجلة بعد', '#7a8494']];
const expiryBucketLabel = k => (EXPIRY_BUCKETS.find(([x]) => x === k) || [k, k])[1];
function expiryDaysText(r) {
  if (r.bucket === 'unknown') return 'غير مسجلة';
  if (r.days < 0) return 'انتهت منذ ' + (-r.days) + ' يوم';
  if (r.days === 0) return 'تنتهي اليوم';
  if (r.days === 1) return 'بعد يوم واحد';
  if (r.days === 2) return 'بعد يومين';
  return 'بعد ' + r.days + ' يومًا';
}
function openExpiryReport(period) {
  expiryWh = 'all'; expiryPeriod = period || 'all'; go('reports');
}
function expiryIssue(r) {
  return `startWizard('out','${r.item.id}',{warehouseId:'${r.warehouse.id}',qty:${r.batch.qty}})`;
}
/** قسم الصلاحية والانتهاء داخل التقارير، للهاتف والكمبيوتر. */
function expiryReportHtml() {
  const rep = L.expiryReport(S, { warehouseId: expiryWh, period: expiryPeriod });
  const first = rep.rows.find(r => r.canIssue && r.bucket !== 'unknown');
  const stats = EXPIRY_BUCKETS.map(([k, label]) => {
    const b = rep.buckets[k];
    return `<button class="expiry-stat ${k} ${expiryPeriod === k ? 'on' : ''}"
      onclick="expiryPeriod=expiryPeriod==='${k}'?'all':'${k}';render()" aria-pressed="${expiryPeriod === k}">
      <b>${b.count}</b><span>${label}</span>
      <small>${b.percent}% من الدفعات · ${b.items} صنف</small></button>`;
  }).join('');
  const bar = rep.total ? `<div class="expiry-bar" aria-label="توزيع الدفعات حسب الصلاحية">${EXPIRY_BUCKETS
    .filter(([k]) => rep.buckets[k].count)
    .map(([k, , color]) => `<i style="width:${rep.buckets[k].percent}%;background:${color}"></i>`).join('')}</div>
    <p class="muted">النسب من عدد الدفعات (${rep.total} دفعة في ${rep.itemCount} صنف)، لا من الكميات، حتى لا تُجمع وحدات مختلفة.</p>`
    : '<div class="empty">لا توجد دفعات لها صلاحية في هذا المخزن.</div>';
  let list = '';
  if (!rep.rows.length) {
    list = `<div class="empty">لا توجد دفعات في هذه الفترة.<br>اختر «كل الفترات» أو مخزنًا آخر.</div>`;
  } else if (uiMode === 'phone') {
    list = rep.rows.map(r => `<div class="itemcard">
      <div class="expiry-row"><button class="name" ${r.canIssue ? `onclick="${expiryIssue(r)}"` : `onclick="itemDetail('${r.item.id}')"`}>${esc(r.item.name)}</button>
      <span class="expiry-days ${r.bucket}">${expiryDaysText(r)}</span></div>
      <div class="muted">${esc(r.warehouse.name)} · الكمية <b>${r.batch.qty} ${esc(r.item.unit)}</b>${r.expiry ? ' · تنتهي في ' + r.expiry : ' · حدّد تاريخها من الإعداد الأولي'}${r.issueRank ? ' · ترتيب الصرف ' + r.issueRank : ''}</div>
      ${r.canIssue ? `<button class="expiry-action" onclick="${expiryIssue(r)}">اصرف أولًا</button>`
        : '<button class="expiry-action" disabled>منتهية — لا تُصرف</button>'}
      </div>`).join('');
  } else {
    list = `<div class="tblwrap"><table><tr><th>ترتيب الصرف</th><th>الصنف</th><th>المخزن</th>
      <th>الكمية</th><th>تاريخ الانتهاء</th><th>المتبقي</th><th>الحالة</th><th></th></tr>
      ${rep.rows.map(r => `<tr><td>${r.issueRank || '—'}</td>
        <td><button class="name" style="background:none;border:0;font-weight:800;color:var(--brand);font-size:17px"
          ${r.canIssue ? `onclick="${expiryIssue(r)}"` : `onclick="itemDetail('${r.item.id}')"`}>${esc(r.item.name)}</button></td>
        <td>${esc(r.warehouse.name)}</td><td><b>${r.batch.qty}</b> ${esc(r.item.unit)}</td>
        <td>${r.expiry || 'غير مسجلة'}</td><td><span class="expiry-days ${r.bucket}">${expiryDaysText(r)}</span></td>
        <td>${expiryBucketLabel(r.bucket)}</td>
        <td>${r.canIssue ? `<button class="expiry-action" onclick="${expiryIssue(r)}">اصرف أولًا</button>`
          : '<button class="expiry-action" disabled>لا تُصرف</button>'}</td></tr>`).join('')}
      </table></div>`;
  }
  return `<div class="card"><div class="expiry-head"><div>
    <h3>الصلاحية والانتهاء — اصرف أولًا</h3>
    <p class="muted">أي دفعة تُصرف أولًا؟ الأقرب انتهاءً في المقدمة، والمنتهية مجمدة لا تُصرف.</p></div>
    <button class="btn alt small" onclick="openPrintOptions('expiry')">طباعة / حفظ PDF</button></div>
    <div class="expiry-filters">
      <div><label>المخزن</label><select onchange="expiryWh=this.value;render()">
        <option value="all" ${expiryWh === 'all' ? 'selected' : ''}>كل المخازن</option>${whOptions(expiryWh)}</select></div>
      <div><label>فترة الانتهاء</label><select onchange="expiryPeriod=this.value;render()">
        <option value="all" ${expiryPeriod === 'all' ? 'selected' : ''}>كل الفترات</option>
        ${EXPIRY_BUCKETS.map(([k, label]) => `<option value="${k}" ${expiryPeriod === k ? 'selected' : ''}>${label}</option>`).join('')}
      </select></div>
    </div>
    <div class="expiry-grid">${stats}</div>${bar}
    ${rep.unknown && user.role === 'admin' ? `<button class="alert" onclick="go('setup')"><b>${rep.unknown}</b> دفعة بلا تاريخ صلاحية مسجل — اضغط لإكمال الإعداد الأولي</button>` : ''}
    ${first ? `<button class="btn" style="background:var(--green);margin-bottom:14px" onclick="${expiryIssue(first)}">بدء صرف الأقرب انتهاءً: ${esc(first.item.name)}</button>` : ''}
    <h3>اصرف أولًا — الأقرب انتهاءً (${rep.rows.length} دفعة)</h3>${list}</div>`;
}

/* ===== اختيارات الطباعة قبل توليد PDF ===== */
const PRINT_KINDS = { balance: 'تقرير الرصيد', movements: 'تقرير الحركات',
  expiry: 'تقرير الصلاحيات والانتهاء', count: 'تقرير الجرد', ab: 'تقرير طين A/B' };
const PRINT_PERIODS = [['today', 'اليوم'], ['week', 'أسبوع'], ['month', 'شهر'],
  ['quarter', 'ربع سنة'], ['custom', 'فترة مخصصة من–إلى'], ['all', 'كل الفترة']];
let printSetup = { open: false, kind: 'expiry', warehouseId: 'all', period: 'quarter', from: '', to: '' };
function openPrintOptions(kind) {
  printSetup = { open: true, kind,
    warehouseId: kind === 'expiry' ? expiryWh : 'all',
    period: kind === 'expiry' ? 'quarter' : 'month', from: '', to: '' };
  render(); window.scrollTo(0, 0);
}
function printPeriodHint() {
  return printSetup.kind === 'expiry'
    ? 'لصلاحية: الدفعات المنتهية، والتي تنتهي خلال الفترة المختارة من اليوم. غير المسجلة تظهر دائمًا لمتابعتها.'
    : printSetup.kind === 'balance'
      ? 'للرصيد: الرصيد الحالي، مع وارد ومنصرف الفترة المختارة لكل صنف.'
      : printSetup.kind === 'count'
        ? 'للجرد: جلسات الجرد التي تاريخها داخل الفترة المختارة.'
        : 'للحركات: الحركات التي تاريخها داخل الفترة المختارة.';
}
function printSetupHtml() {
  if (!printSetup.open) return '';
  return `<div class="card" style="border:2px solid var(--brand2)"><h3>اختيارات الطباعة / حفظ PDF</h3>
    <p class="muted">اختر التقرير والفترة والمخزن قبل التوليد. ستظهر اختياراتك في ترويسة التقرير المطبوع.</p>
    <div class="expiry-filters print-filters">
      <div><label>التقرير عن ماذا؟</label><select onchange="printSetup.kind=this.value;render()">
        ${Object.entries(PRINT_KINDS).map(([k, label]) =>
          `<option value="${k}" ${printSetup.kind === k ? 'selected' : ''}>${label}</option>`).join('')}</select></div>
      <div><label>المخزن</label><select onchange="printSetup.warehouseId=this.value">
        <option value="all" ${printSetup.warehouseId === 'all' ? 'selected' : ''}>كل المخازن</option>
        ${whOptions(printSetup.warehouseId)}</select></div>
      <div><label>الفترة</label><select onchange="printSetup.period=this.value;render()">
        ${PRINT_PERIODS.map(([k, label]) =>
          `<option value="${k}" ${printSetup.period === k ? 'selected' : ''}>${label}</option>`).join('')}</select></div>
      ${printSetup.period === 'custom' ? `<div><label>من تاريخ</label>
        <input type="date" value="${printSetup.from}" onchange="printSetup.from=this.value">
        <label>إلى تاريخ</label><input type="date" value="${printSetup.to}" onchange="printSetup.to=this.value"></div>` : ''}
    </div>
    <p class="muted">${printPeriodHint()}</p>
    <div class="btnrow"><button class="btn alt" onclick="printSetup.open=false;render()">إلغاء</button>
    <button class="btn" onclick="generatePrint()">توليد PDF / طباعة</button></div></div>`;
}
function generatePrint() {
  try {
    L.dateRange(printSetup.period, printSetup.from, printSetup.to, L.today(),
      printSetup.kind === 'expiry' ? 'future' : 'past');
  } catch (e) { msg(friendly(e), false); return; }
  printReport(printSetup.kind, { ...printSetup });
}
function printRangeLabel(range) {
  const label = (PRINT_PERIODS.find(([k]) => k === range.period) || [])[1] || range.period;
  return range.from ? label + ' (' + range.from + ' إلى ' + range.to + ')' : label;
}

/** قسم طين A/B داخل التقارير: مجموعات كاملة وعدم توازن الطرفين. */
function abReportHtml() {
  const rep = L.abReport(S);
  if (!rep.rows.length) return `<div class="card"><h3>طين A/B</h3>
    <p class="muted">لا يوجد طين A/B معرف بعد. أضفه من شاشة الأصناف: الطرف A والطرف B ونسبة كل مجموعة.</p></div>`;
  return `<div class="card"><h3>طين A/B — المجموعات الكاملة وعدم التوازن</h3>
    <p class="muted">مجموع المجموعات الكاملة لكل نظام على حدة: ${rep.completeSets} (قد تتشارك الأنظمة مادة واحدة فلا يُجمع كمخزون واحد) · ${rep.imbalanced} حالة عدم توازن تحتاج إكمال الطرف الناقص.</p>
    ${rep.rows.map(r => `<div class="itemcard"><div class="top"><b>${esc(r.item.name)}</b>
      <span class="badge ${r.imbalanced ? 'b-amber' : 'b-green'}">${r.completeSets} مجموعة كاملة</span></div>
      <div class="muted">${esc(r.warehouse.name)} · ${r.parts.map(x => x.part + ': ' + esc(x.name) + ' ' + x.stock + ' ' + esc(x.unit) + ' (فائض ' + x.surplus + ')').join(' · ')}</div>
      ${r.warning ? '<p class="muted">' + esc(r.warning) + '</p>' : ''}</div>`).join('')}
    <button class="btn alt" onclick="openPrintOptions('ab')">طباعة طين A/B / حفظ PDF</button></div>`;
}
/** تقارير صلاحية ورصيد وحركات وجرد وتصدير وطباعة باختيارات. */
function vReports() {
  const rows = L.searchSort(S, '', 'name', 'asc', 'all');
  $('view').innerHTML = `<h2>التقارير</h2>
    ${printSetupHtml()}
    ${expiryReportHtml()}
    ${abReportHtml()}
    <div class="card"><h3>الرصيد الحالي</h3>
    <div class="btnrow"><button class="btn alt" onclick="exportBalance()">تنزيل ملف Excel</button>
    <button class="btn alt" onclick="openPrintOptions('balance')">طباعة / حفظ PDF</button></div>
    <div style="height:12px"></div>
    ${uiMode === 'phone' ? rows.filter(r => r.total > 0).map(r => `<div class="itemcard"><div class="top"><b>${esc(r.item.name)}</b>
      <span class="q" style="font-weight:800">${r.total} ${esc(r.item.unit)}</span></div>
      <div class="muted">${S.warehouses.map((w, i) => esc(w.name) + ' ' + r.per[i].bal).join(' · ')} · ${expiryText(r.expiry)}</div></div>`).join('')
    : `<div class="tblwrap"><table><tr><th>الصنف</th><th>الوحدة</th>${S.warehouses.map(w => `<th>${esc(w.name)}</th>`).join('')}<th>الإجمالي</th><th>الصلاحية</th></tr>
      ${rows.map(r => `<tr><td><b>${esc(r.item.name)}</b></td><td>${esc(r.item.unit)}</td>${r.per.map(p => `<td>${p.bal}</td>`).join('')}
      <td><b>${r.total}</b></td><td>${expiryText(r.expiry)}</td></tr>`).join('')}</table></div>`}</div>
    <div class="card"><h3>البحث في الحركات</h3>
    <div class="searchbar">${IC.search}<input id="m_q" placeholder="اسم صنف أو جهة أو رقم عملية أو مشروع…" oninput="searchMv()"></div>
    <div id="m_out">${mvList(S.movements.slice().reverse())}</div>
    <div class="btnrow"><button class="btn alt" onclick="exportMv()">تنزيل الحركات في ملف Excel</button>
    <button class="btn alt" onclick="openPrintOptions('movements')">طباعة الحركات / حفظ PDF</button></div></div>
    <div class="card"><h3>تقارير الجرد</h3>
    <p class="muted">${S.counts.length ? S.counts.length + ' جلسة جرد مسجلة.' : 'لا توجد جلسات جرد مسجلة بعد.'}</p>
    ${S.counts.slice().reverse().map(c => `<div class="itemcard"><div class="top">
      <b>${c.date} — ${esc(whName(c.warehouseId))}</b>
      <span class="badge ${c.status === 'approved' ? 'b-green' : c.status === 'cancelled' ? 'b-red' : 'b-amber'}">${c.status === 'approved' ? 'معتمد' : c.status === 'cancelled' ? 'ملغى' : 'مسودة'}</span></div>
      <div class="muted">أمين المخزن: ${esc(c.keeper || 'غير مسجل')} · ${c.lines.length} صنف</div></div>`).join('')}
    <button class="btn alt" onclick="openPrintOptions('count')">طباعة الجرد / حفظ PDF</button></div>`;
}
function searchMv() {
  const q = $('m_q').value.trim().toLowerCase();
  const mvs = S.movements.filter(m => !q ||
    [itemName(m.itemId), m.party, m.receipt, m.project].some(v => String(v || '').toLowerCase().includes(q))).reverse();
  $('m_out').innerHTML = '<p class="muted">' + mvs.length + ' حركة</p>' + mvList(mvs);
}
function exportBalance() {
  const rows = L.searchSort(S, '', 'name', 'asc', 'all');
  download('رصيد-سوداروف.csv', 'الصنف,الوحدة,' + S.warehouses.map(w => w.name).join(',') + ',الإجمالي,أقرب انتهاء\n' +
    rows.map(r => [r.item.name, r.item.unit, ...r.per.map(p => p.bal), r.total, r.expiry || ''].join(',')).join('\n'));
}
function exportMv() {
  download('حركات-سوداروف.csv', 'التاريخ,النوع,الصنف,الكمية,الجهة,المشروع,رقم,المستخدم,الحالة\n' +
    S.movements.map(m => [m.date, TYPE_AR[m.type] || m.type, itemName(m.itemId), m.qty, m.party, m.project, m.receipt, m.user, m.status || ''].join(',')).join('\n'));
}
/** تاريخ ووقت الطباعة بتوقيت الخرطوم بأرقام لاتينية واضحة. */
function printStamp() {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Khartoum', day: '2-digit', month: '2-digit',
    year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()).replace(',', ' ·');
}
/** صلاحية مختصرة للطباعة: تاريخ وأيام متبقية، أو غير مسجلة. */
function expiryShort(expiry) {
  if (!expiry || expiry === '2099-12-31') return 'غير مسجلة';
  const days = Math.round((new Date(expiry) - new Date(L.today())) / 864e5);
  if (days < 0) return expiry + ' (منتهية منذ ' + (-days) + ' يوم)';
  if (days === 0) return expiry + ' (تنتهي اليوم)';
  return expiry + ' (بعد ' + days + ' يوم)';
}
/**
 * يبني مستند طباعة رسميًا مختلفًا عن واجهة الشاشة، باختيارات المستخدم:
 * نوع التقرير والفترة والمخزن، وتظهر الاختيارات في الترويسة.
 * @param {'balance'|'movements'|'expiry'|'count'} kind نوع التقرير
 * @param {{warehouseId?:string, period?:string, from?:string, to?:string}} [opts]
 */
function printReport(kind, opts) {
  const o = opts || {};
  const warehouseId = o.warehouseId || 'all';
  const range = L.dateRange(o.period || 'all', o.from, o.to, L.today(),
    kind === 'expiry' ? 'future' : 'past');
  const warehouses = warehouseId === 'all' ? S.warehouses
    : S.warehouses.filter(w => w.id === warehouseId);
  const warehouseLabel = warehouseId === 'all' ? 'كل المخازن' : whName(warehouseId);
  const inRange = date => !range.from || (date >= range.from && date <= range.to);
  const logo = document.querySelector('header .logo');
  const title = PRINT_KINDS[kind] || 'تقرير المخزن';
  const head = `<div class="p-head"><div class="p-brand">${logo ? logo.outerHTML : ''}
    <div><h1>سودارووف الهندسية</h1><small>A WORLD OF DIFFERENCE · sudaroof.com</small></div></div>
    <div class="p-meta">نوع التقرير: ${esc(title)}<br>المخزن: ${esc(warehouseLabel)}<br>
    الفترة: ${esc(printRangeLabel(range))}<br>تاريخ الطباعة: ${printStamp()} بتوقيت الخرطوم<br>
    طبعها: ${esc(user ? user.name : '')}</div></div>
    <div class="p-bar"></div>`;
  const sign = `<div class="p-sign"><div>أمين المخزن</div><div>المدير</div></div>`;
  let body = '';

  if (kind === 'expiry') {
    const rep = L.expiryReport(S, { warehouseId });
    let rows = rep.rows.filter(r => {
      if (range.period === 'all' || r.bucket === 'unknown') return true;
      if (range.period === 'custom') return r.expiry && r.expiry >= range.from && r.expiry <= range.to;
      return r.bucket === 'expired' || (r.expiry && r.expiry <= range.to);
    });
    let rank = 0;
    rows = rows.map(r => ({ ...r, printRank: r.canIssue && r.bucket !== 'unknown' ? ++rank : null }));
    body = `<h2 class="p-title">${title} — اصرف أولًا</h2>
      <p class="p-sub">${esc(warehouseLabel)} · ${esc(printRangeLabel(range))} · ${rows.length} دفعة في التقرير من ${rep.total} دفعة لها صلاحية · الأقرب انتهاءً أولًا</p>
      <div class="p-sum six">${EXPIRY_BUCKETS.map(([k, label]) => {
        const b = rep.buckets[k];
        const cls = k === 'expired' ? 'bad' : k === 'over90' ? 'good' : k === 'd30' || k === 'd60' ? 'warn' : '';
        return `<div class="${cls}"><b>${b.count}</b><span>${label}<br>${b.percent}% من الدفعات · ${b.items} صنف</span></div>`;
      }).join('')}</div>
      <table><thead><tr><th class="num">ترتيب الصرف</th><th>الصنف</th><th>المخزن</th>
      <th class="num">الكمية</th><th>تاريخ الانتهاء</th><th>المتبقي</th><th>الحالة</th></tr></thead><tbody>
      ${rows.map(r => `<tr class="${r.bucket === 'expired' ? 'expired' : r.bucket === 'unknown' ? 'unknown' : ''}">
        <td class="num">${r.printRank || '—'}</td><td><bdi><b>${esc(r.item.name)}</b></bdi></td>
        <td>${esc(r.warehouse.name)}</td><td class="num"><b>${r.batch.qty}</b> ${esc(r.item.unit)}</td>
        <td>${r.expiry || 'غير مسجلة'}</td><td>${expiryDaysText(r)}</td>
        <td>${r.bucket === 'expired' ? 'منتهية ومجمدة — لا تُصرف' : expiryBucketLabel(r.bucket)}</td></tr>`).join('')
        || '<tr><td colspan="7">لا توجد دفعات في الاختيارات المحددة.</td></tr>'}
      </tbody></table>
      <p class="p-note">النسب من عدد الدفعات لا من الكميات، حتى لا تُجمع وحدات مختلفة. الدفعات غير المسجلة تظهر دائمًا لمتابعة إدخال تواريخها من الإعداد الأولي.</p>`;
  } else if (kind === 'movements') {
    const qEl = $('m_q'), q = qEl ? qEl.value.trim().toLowerCase() : '';
    const mvs = S.movements.filter(m => inRange(m.date) &&
      (warehouseId === 'all' || m.warehouseId === warehouseId || m.toWarehouseId === warehouseId) &&
      (!q || [itemName(m.itemId), m.party, m.receipt, m.project]
        .some(v => String(v || '').toLowerCase().includes(q)))).reverse();
    body = `<h2 class="p-title">${title}</h2>
      <p class="p-sub">${esc(warehouseLabel)} · ${esc(printRangeLabel(range))} · ${mvs.length} حركة${q ? ' مطابقة لبحث «' + esc(q) + '»' : ''} · الأحدث أولًا</p>
      <table><thead><tr><th class="num">التاريخ</th><th>النوع</th><th>الصنف</th><th class="num">الكمية</th>
      <th>المخزن</th><th>الجهة / المشروع</th><th class="num">رقم</th><th>المستخدم</th></tr></thead><tbody>
      ${mvs.map(m => `<tr><td class="num">${esc(m.date || '')}</td><td>${esc(TYPE_AR[m.type] || m.type)}</td>
        <td><bdi>${esc(itemName(m.itemId))}</bdi></td><td class="num"><b>${m.qty}</b></td>
        <td>${esc(whName(m.warehouseId))}${m.toWarehouseId ? ' ← ' + esc(whName(m.toWarehouseId)) : ''}</td>
        <td>${esc([m.party, m.project].filter(Boolean).join(' · '))}</td>
        <td class="num">${esc(m.receipt || '')}</td><td>${esc(m.user || '')}</td></tr>`).join('')
        || '<tr><td colspan="8">لا توجد حركات في الاختيارات المحددة.</td></tr>'}</tbody></table>`;
  } else if (kind === 'ab') {
    const rep = L.abReport(S, warehouseId);
    body = `<h2 class="p-title">${title} — المجموعات الكاملة وعدم التوازن</h2>
      <p class="p-sub">${esc(warehouseLabel)} · ${esc(printRangeLabel(range))} · الرصيد الحالي وقت الطباعة</p>
      <div class="p-sum"><div><b>${rep.completeSets}</b><span>مجموعة كاملة</span></div>
      <div class="warn"><b>${rep.imbalanced}</b><span>حالة عدم توازن</span></div></div>
      <table><thead><tr><th>الطين</th><th>المخزن</th><th>الطرف A</th><th>الطرف B</th>
      <th class="num">مجموعات كاملة</th><th>الملاحظة</th></tr></thead><tbody>
      ${rep.rows.map(r => `<tr><td><bdi><b>${esc(r.item.name)}</b></bdi></td><td>${esc(r.warehouse.name)}</td>
        ${r.parts.map(x => `<td><bdi>${esc(x.name)}</bdi><br>${x.stock} ${esc(x.unit)} · نسبة ${x.ratio} · فائض ${x.surplus}</td>`).join('')}
        <td class="num"><b>${r.completeSets}</b></td><td>${r.warning ? esc(r.warning) : 'متوازن'}</td></tr>`).join('')
        || '<tr><td colspan="6">لا يوجد طين A/B معرف.</td></tr>'}</tbody></table>
      <p class="p-note">المجموعة الكاملة تحتاج الطرفين معًا بالنسبة المسجلة؛ الفائض من طرف واحد لا يُصرف وحده كمجموعة.</p>`;
  } else if (kind === 'count') {
    const counts = S.counts.filter(c => inRange(c.date) &&
      (warehouseId === 'all' || c.warehouseId === warehouseId)).slice().reverse();
    const lines = counts.flatMap(c => c.lines.map(l => ({ c, l })));
    const approved = counts.filter(c => c.status === 'approved').length;
    const withDiff = lines.filter(({ l }) => l.diff !== 0).length;
    const damagedLines = lines.filter(({ l }) => l.damaged > 0).length;
    const statusAr = s => s === 'approved' ? 'معتمد' : s === 'cancelled' ? 'ملغى' : 'مسودة';
    body = `<h2 class="p-title">${title}</h2>
      <p class="p-sub">${esc(warehouseLabel)} · ${esc(printRangeLabel(range))} · الأحدث أولًا</p>
      <div class="p-sum">
        <div><b>${counts.length}</b><span>جلسة جرد في الفترة</span></div>
        <div><b>${approved}</b><span>جلسة معتمدة</span></div>
        <div><b>${lines.length}</b><span>سطر صنف معدود</span></div>
        <div><b>${withDiff}</b><span>سطر فيه فرق · ${damagedLines} فيه تالف</span></div>
      </div>
      <table><thead><tr><th class="num">تاريخ الجرد</th><th>المخزن / الأمين / الحالة</th><th>الصنف</th>
      <th class="num">النظام</th><th class="num">الفعلي</th><th class="num">التالف</th>
      <th class="num">الصافي</th><th class="num">الفرق</th><th class="num">العجز المحمّل</th></tr></thead><tbody>
      ${lines.map(({ c, l }) => `<tr><td class="num">${esc(c.date)}</td>
        <td>${esc(whName(c.warehouseId))}<br>${esc(c.keeper || 'غير مسجل')} · ${statusAr(c.status)}</td>
        <td><bdi><b>${esc(itemName(l.itemId))}</b></bdi></td>
        <td class="num">${l.system}</td><td class="num">${l.actual}</td><td class="num">${l.damaged}</td>
        <td class="num"><b>${l.net}</b></td><td class="num"><b>${l.diff > 0 ? '+' : ''}${l.diff}</b></td>
        <td class="num">${l.charged || 0}</td></tr>`).join('')
        || '<tr><td colspan="9">لا توجد جلسات جرد في الاختيارات المحددة.</td></tr>'}
      </tbody></table>
      <p class="p-note">التالف منفصل عن العجز المفقود المحمّل على أمين المخزن، كما هو مسجل في كل جلسة.</p>`;
  } else {
    // الرصيد الحالي + وارد/منصرف الفترة لكل صنف بوحدته، بلا جمع وحدات مختلفة
    const flowEntries = m => {
      if (m.type === 'correction') {
        const orig = S.movements.find(x => x.id === m.originalId);
        if (!orig) return [];
        const linkedIn = orig.type === 'req_return'
          ? S.movements.find(x => x.id === orig.linkedMovementId) : null;
        return flowEntries(linkedIn || orig).map(e => ({ ...e, dir: -e.dir }));
      }
      if (m.type === 'req_return' || m.status === 'pending' || m.status === 'rejected') return [];
      if (m.type === 'req_damaged')
        return (m.status === 'approved' || m.approvedBy)
          ? [{ itemId: m.itemId, warehouseId: m.warehouseId, dir: -1, qty: m.qty }] : [];
      if (m.type === 'count_adjust')
        return m.qty ? [{ itemId: m.itemId, warehouseId: m.warehouseId,
          dir: Math.sign(m.qty), qty: Math.abs(m.qty) }] : [];
      const parts = (m.batches && m.batches.length)
        ? m.batches.map(p => ({ itemId: p.itemId || m.itemId, qty: p.qty }))
        : [{ itemId: m.itemId, qty: m.qty }];
      if (m.type === 'transfer')
        return parts.flatMap(p => [
          { ...p, warehouseId: m.warehouseId, dir: -1 },
          { ...p, warehouseId: m.toWarehouseId, dir: 1 }]);
      if (m.type.startsWith('in_'))
        return parts.map(p => ({ ...p, warehouseId: m.warehouseId, dir: 1 }));
      if (m.type.startsWith('out_'))
        return parts.map(p => ({ ...p, warehouseId: m.warehouseId, dir: -1 }));
      return [];
    };
    const flow = {};
    for (const m of S.movements.filter(m => inRange(m.date)))
      for (const e of flowEntries(m)) {
        if (warehouseId !== 'all' && e.warehouseId !== warehouseId) continue;
        flow[e.itemId] = flow[e.itemId] || { inn: 0, out: 0 };
        if (e.dir > 0) flow[e.itemId].inn += e.qty; else flow[e.itemId].out += e.qty;
      }
    const rows = L.searchSort(S, '', 'name', 'asc', 'all').map(r => {
      const per = r.per.filter(p => warehouseId === 'all' || p.w.id === warehouseId);
      return { ...r, per, total: per.reduce((s, p) => s + p.bal, 0),
        expiry: per.map(p => p.expiry).filter(Boolean).sort()[0] || null,
        flow: flow[r.item.id] || { inn: 0, out: 0 } };
    });
    const withBal = rows.filter(r => r.total > 0).length;
    const rep = L.expiryReport(S, { warehouseId });
    body = `<h2 class="p-title">${title} الحالي</h2>
      <p class="p-sub">${esc(warehouseLabel)} · الفترة لوارد ومنصرف كل صنف: ${esc(printRangeLabel(range))} · كل الأصناف مرتبة بالاسم</p>
      <div class="p-sum">
        <div><b>${withBal}</b><span>صنف له رصيد من ${rows.length}</span></div>
        <div><b>${rows.length - withBal}</b><span>صنف نافد</span></div>
        <div class="warn"><b>${rep.dueSoon}</b><span>دفعة تنتهي خلال 90 يومًا</span></div>
        <div class="bad"><b>${rep.expired}</b><span>دفعة منتهية ولها رصيد</span></div>
      </div>
      <table><thead><tr><th class="num">#</th><th>الصنف</th><th>الوحدة</th>
      ${warehouses.map(w => `<th class="num">${esc(w.name)}</th>`).join('')}
      <th class="num">الإجمالي</th><th class="num">وارد الفترة</th><th class="num">منصرف الفترة</th>
      <th>أقرب صلاحية</th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr${r.total > 0 ? '' : ' class="zero"'}><td class="num">${i + 1}</td>
        <td><bdi><b>${esc(r.item.name)}</b></bdi></td><td>${esc(r.item.unit)}</td>
        ${r.per.map(p => `<td class="num">${p.bal}</td>`).join('')}
        <td class="num"><b>${r.total}</b></td><td class="num">${r.flow.inn}</td>
        <td class="num">${r.flow.out}</td><td>${expiryShort(r.expiry)}</td></tr>`).join('')}
      </tbody></table>
      <p class="p-note">الرصيد هو الحالي وقت الطباعة؛ الفترة المختارة تخص عمودي وارد الفترة ومنصرفها. الأصناف النافدة ظاهرة بلون باهت.</p>`;
  }
  $('printDoc').innerHTML = head + body + sign;
  const oldTitle = document.title;
  document.title = title + ' — سودارووف الهندسية';
  const restore = () => { document.title = oldTitle; window.removeEventListener('afterprint', restore); };
  window.addEventListener('afterprint', restore);
  // انتظر خط Cairo حتى لا يخرج PDF بخط بديل
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => window.print());
  else window.print();
}
function vSettings() {
  $('view').innerHTML = `<h2>الإعدادات</h2>
    <div class="card"><h3>تنبيه الصلاحية</h3>
    <label>نبّهني قبل انتهاء الصلاحية بعدد أيام</label>
    <input id="s_days" type="number" value="${S.settings.alertDays}">
    <div style="height:12px"></div>
    ${user.role === 'admin' ? `<button class="btn" onclick="act(()=>L.updateSettings(S,user,{alertDays:$('s_days').value}),'تم حفظ تنبيه الصلاحية.')">حفظ</button>` : '<p class="muted">تغيير الإعدادات للمدير فقط.</p>'}</div>
    <div class="card"><h3>الأرقام السرية</h3>
    ${S.users.some(u => u.mustChangePin) ? '<p class="msg err">ما زال رقم سري تجريبي مستخدمًا. غيّر الرقمين معًا؛ لن يفتح بقية التطبيق قبل ذلك.</p>' : ''}
    ${user.role === 'admin' ? `
    <label>رقم المدير السري الجديد (4 خانات على الأقل، اتركه فارغًا إن لم ترد تغييره)</label>
    <input id="s_pin" type="password" inputmode="numeric" autocomplete="new-password">
    <label>أعد كتابة رقم المدير الجديد للتأكيد</label>
    <input id="s_pin2" type="password" inputmode="numeric" autocomplete="new-password">
    <label>رقم المستخدم السري الجديد (4 خانات على الأقل، اتركه فارغًا إن لم ترد تغييره)</label>
    <input id="s_userpin" type="password" inputmode="numeric" autocomplete="new-password">
    <label>أعد كتابة رقم المستخدم الجديد للتأكيد</label>
    <input id="s_userpin2" type="password" inputmode="numeric" autocomplete="new-password">
    <div style="height:12px"></div>
    <button class="btn" onclick="savePins()">حفظ الأرقام السرية</button>`
    : '<p class="muted">تغيير الأرقام السرية للمدير فقط. اطلب منه تغييرها.</p>'}</div>
    <div class="card"><h3>الدخول بالبصمة / Face ID</h3>
    <p class="muted">${bioNote() || (bioCred(user.role) ? 'مفعّلة لك على هذا الجهاز.' : 'غير مفعّلة بعد على هذا الجهاز.')}</p>
    ${bioCred(user.role) ? '<button class="btn danger" onclick="disableBio()">إلغاء البصمة</button>'
      : '<button class="btn" onclick="enableBio()">تفعيل البصمة</button>'}</div>
    <div class="card"><h3>شكل الواجهة</h3>
    <p class="muted">يختار التطبيق واجهة الهاتف أو الكمبيوتر تلقائيًا حسب جهازك، ويمكنك التبديل يدويًا هنا.</p>
    <button class="btn alt" id="modeBtn" onclick="toggleMode();render()"></button>
    ${unknownOpening().length && user.role === 'admin' ? `<div style="height:10px"></div><button class="btn alt" onclick="go('setup')">إكمال الإعداد الأولي (صلاحية الأرصدة الافتتاحية)</button>` : ''}</div>
    <div class="card"><h3>المزامنة عند عودة الإنترنت</h3>
    ${(() => { const st = window.SudaroofClientSync ? SudaroofClientSync.status(S) : null;
      return st ? `<p class="muted">الحالة: ${st.enabled ? 'مفعلة' : 'غير مفعلة بعد — تُفعّل بعد تأكيد الشركة البيانات'} ·
      الاتصال: ${st.online ? 'متصل' : 'غير متصل، العمل المحلي مستمر'} · حركات بانتظار الرفع: ${st.pending}
      ${st.lastSync ? ' · آخر مزامنة: ' + esc(st.lastSync.slice(0,16).replace('T',' ')) : ''}
      ${st.conflicts.length ? '<br>تعارضات تحتاج قرار المدير: ' + st.conflicts.length : ''}</p>
      ${st.conflicts.map(c => { const sm = c.summary || {};
        const it = S.items.find(i => i.id === sm.itemId), wh = S.warehouses.find(w => w.id === sm.warehouseId);
        return `<div class="itemcard"><b>تعارض مزامنة: ${esc(it ? it.name : (sm.itemId || 'حركة'))}</b>
        <div class="muted">الكمية ${esc(sm.qty ?? '')} · ${esc(wh ? wh.name : (sm.warehouseId || ''))} · ${esc(sm.date || '')}${sm.receipt ? ' · رقم ' + esc(sm.receipt) : ''}<br>${esc(c.reason || '')}</div>
        ${user.role === 'admin' ? `<button class="btn alt" onclick="dismissConflict('${esc(c.id)}')">تجاهل بعد المراجعة والتسوية</button>` : ''}</div>`; }).join('')}
}` : ''; })()}
    ${user.role === 'admin' ? `<label>رمز المزامنة (من إعدادات Cloudflare، لا يُشارك)</label>
    <input id="sync_token" type="password" autocomplete="off">
    <div class="btnrow"><button class="btn alt" onclick="enableSync()">تفعيل المزامنة</button>
    <button class="btn" onclick="doSync()">مزامنة الآن</button>
    <button class="btn danger" onclick="disableSync()">تعطيل المزامنة ومسح الرمز</button></div>` : '<p class="muted">تفعيل المزامنة للمدير فقط.</p>'}</div>
    <div class="card"><h3>نسخة احتياطية</h3>
    <p class="muted">نزّل نسخة من البيانات واحفظها في مكان آمن.</p>
    ${user.role === 'admin' ? `<button class="btn alt" onclick="download('نسخة-سوداروف.json',JSON.stringify(S),'application/json')">تنزيل نسخة</button>` : '<p class="muted">تنزيل النسخة الاحتياطية للمدير فقط.</p>'}
    ${user.role === 'admin' ? '<label>استعادة من ملف نسخة احتياطية (للمدير فقط)</label><input type="file" accept=".json" onchange="restore(this)">' : '<p class="muted">استعادة النسخة الاحتياطية للمدير فقط.</p>'}
    ${user.role === 'admin' ? `<div style="height:16px"></div><h3>تصفير البيانات</h3>
    <p class="muted">يحذف كل الحركات المسجلة ويعود لبيانات Excel الافتتاحية. سننزّل نسخة احتياطية أولًا، ثم اكتب كلمة «تصفير» للتأكيد.</p>
    <input id="resetWord" placeholder="اكتب: تصفير">
    <div style="height:10px"></div>
    <button class="btn danger" onclick="doReset()">تصفير البيانات</button>` : ''}</div>
    <div class="card"><h3>سجل الإجراءات</h3>
    ${S.audit.slice().reverse().slice(0, 60).map(a => `<div class="itemcard"><b>${esc(a.action)}</b>
      <div class="muted">${a.at.slice(0, 16).replace('T', ' ')} · ${esc(a.user)} · ${esc(a.detail)}</div></div>`).join('') || '<div class="empty">لا يوجد سجل بعد.</div>'}</div>`;
}
function doReset() {
  if (($('resetWord').value || '').trim() !== 'تصفير') {
    msg('لم يُنفذ التصفير. اكتب كلمة «تصفير» في الخانة أولًا للتأكيد.', false); return;
  }
  askConfirm('تصفير كل البيانات؟', 'سننزّل نسخة احتياطية الآن، ثم نحذف الحركات المسجلة ونعود لبيانات Excel الافتتاحية. لا يمكن التراجع بعد ذلك إلا باستعادة النسخة.',
    'نعم، صفّر البيانات', () => {
      download('نسخة-قبل-التصفير.json', JSON.stringify(S), 'application/json');
      for (const k of ['sudaroof', 'sr_bio_admin', 'sr_bio_user', 'sudaroof_sync_v1',
        'sr_pin_fails', 'sr_pin_lock']) localStorage.removeItem(k);
      location.reload();
    });
}
function restore(input, fromRecovery) {
  const f = input.files[0]; if (!f) return;
  f.text().then(t => {
    let data;
    try { data = fromRecovery ? L.migrateState(JSON.parse(t)) : L.restoreState(S, user, JSON.parse(t)); }
    catch (e) {
      const m = 'لم تُستعد النسخة: ' + (e.message || 'الملف غير صحيح') + ' اختر ملف نسخة احتياطية صحيحًا من هذا التطبيق.';
      if (fromRecovery) { const el = $('loginMsg'); if (el) { el.textContent = m; el.className = 'msg err'; } }
      else msg(m, false);
      return;
    }
    const apply = () => {
      const oldS = S, oldUser = user;
      S = data;
      if (!save()) { S = oldS; user = oldUser; render(); return; }
      localStorage.removeItem('sr_bio_admin'); localStorage.removeItem('sr_bio_user');
      if (fromRecovery) location.reload();
      else { msg('تمت استعادة النسخة الاحتياطية.', true); render(); }
    };
    if (fromRecovery) apply();
    else askConfirm('استعادة النسخة الاحتياطية؟', 'ستحل النسخة المختارة محل البيانات الحالية على هذا الجهاز. نزّل نسخة من الحالية أولًا إن كنت تحتاجها.',
      'نعم، استعد النسخة', apply);
  });
}

load(); applyMode(); pickRole('admin'); refreshBioUI();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!sessionStorage.getItem('sr_sw_reloaded')) {
      sessionStorage.setItem('sr_sw_reloaded', '1'); location.reload();
    }
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then(r => r.update()).catch(() => {});
}

function savePins() {
  const pin = $('s_pin').value, pin2 = $('s_pin2').value;
  const upin = $('s_userpin').value, upin2 = $('s_userpin2').value;
  if (pin !== pin2) { msg('رقم المدير وتأكيده مختلفان. أعد كتابتهما متطابقين.', false); return; }
  if (upin !== upin2) { msg('رقم المستخدم وتأكيده مختلفان. أعد كتابتهما متطابقين.', false); return; }
  if (!pin && !upin) { msg('اكتب رقمًا جديدًا واحدًا على الأقل ثم احفظ.', false); return; }
  const changed = [pin && 'رقم المدير', upin && 'رقم المستخدم'].filter(Boolean).join(' و');
  const ok = act(() => L.updateSettings(S, user, { pin: pin || null, userPin: upin || null }),
    'تم تغيير ' + changed + '. أُلغيت البصمة السابقة؛ فعّلها من جديد إن أردت.');
  if (ok) {
    if (pin) localStorage.removeItem('sr_bio_admin');
    if (upin) localStorage.removeItem('sr_bio_user');
    render();
    if (!S.users.some(u => u.mustChangePin)) msg('تم تغيير ' + changed + '. يمكنك الآن استخدام بقية التطبيق.', true);
  }
}
function disableSync() {
  askConfirm('تعطيل المزامنة؟', 'سيُمسح رمز المزامنة من هذا الجهاز وتتوقف الرفع التلقائي. الحركات المحلية تبقى كما هي.',
    'نعم، عطّلها وامسح الرمز', () => { SudaroofClientSync.disable(); msg('عُطّلت المزامنة ومُسح رمزها من هذا الجهاز.', true); render(); });
}
function enableSync() {
  const t = $('sync_token').value.trim();
  if (!t) { msg('اكتب رمز المزامنة أولًا. الرمز يضبطه المدير في Cloudflare ولا يُشارك.', false); return; }
  SudaroofClientSync.setEnabled(true, t);
  msg('فُعّلت المزامنة. ستُرفع الحركات المعلقة عند عودة الإنترنت.', true); render();
}
function dismissConflict(id) {
  askConfirm('تجاهل تعارض المزامنة؟', 'استخدم هذا فقط بعد مراجعة الحركة وتسوية الرصيد يدويًا إن لزم. لن تُرفع هذه الحركة مرة أخرى، وسيُبلَّغ الخادم بقرارك عند المزامنة التالية.',
    'نعم، راجعتها وتجاهلها', () => { SudaroofClientSync.dismissConflict(id);
      const st = SudaroofClientSync.status(S);
      if (st.enabled && st.online) doSync();
      else { msg('تُجاهل التعارض بقرار المدير. سيُبلَّغ الخادم عند المزامنة التالية.', true); render(); } });
}
async function doSync() {
  try { const r = await SudaroofClientSync.syncNow(S);
    const nConf = (r.conflicts || []).length;
    msg('تمت المزامنة: رُفعت ' + (r.applied || []).length + ' حركة' +
      (nConf ? '، و' + nConf + ' تعارض يحتاج قرار المدير في هذه الشاشة.' : '.'), !nConf);
  } catch (e) { msg(friendly(e) + ((e.applied || []).length
      ? ' رُفعت قبل الفشل ' + e.applied.length + ' حركة وحُفظ تقدمها.' : ''), false); }
  render();
}
window.__sudaroofState = S;
