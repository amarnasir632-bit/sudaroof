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
      S.batches.push({ id: L.uid('b'), unknownExpiry: item.hasExpiry, itemId: item.id, warehouseId: 'w1', qty: s.opening,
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
function save() {
  try { localStorage.setItem('sudaroof', JSON.stringify(S)); return true; }
  catch (e) {
    msg('لم تُحفظ البيانات: مساحة التخزين في هذا الجهاز ممتلئة أو غير متاحة. نزّل نسخة احتياطية الآن من الإعدادات، وحرّر مساحة في الجهاز، ثم أعد المحاولة.', false);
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
function act(fn, okText) { try { fn(); if (!save()) { render(); return false; } msg(okText, true); render(); return true; } catch (e) { msg(friendly(e), false); return false; } }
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
  tab = (!S.settings.setupDone && user.role === 'admin') ? 'setup' : 'dash';
  render();
  if (via === 'pin') offerBio();
}
/** تسجيل دخول يدوي بالرقم السري مع عرض تفعيل البصمة بعده. */
function doLogin() {
  const u = S.users.find(x => x.role === loginRole);
  if (!u || u.pin !== $('loginPin').value) {
    $('loginMsg').textContent = 'الرقم السري غير صحيح. حاول مرة أخرى، وتأكد أنك اخترت المدير أو المستخدم بصورة صحيحة.';
    $('loginMsg').className = 'msg err'; return;
  }
  enterApp(u, 'pin');
}

/* ===== تنقل ===== */
const TABS = [['dash', 'الرئيسية', IC.home], ['stock', 'الرصيد', IC.stock], ['out', 'صرف', IC.out],
  ['in', 'استلام', IC.in], ['transfer', 'تحويل', ''], ['adjust', 'إرجاع وتالف', ''], ['count', 'الجرد', ''],
  ['items', 'الأصناف', ''], ['reports', 'التقارير', ''], ['settings', 'الإعدادات', '']];
const PHONE_TABS = [['dash', 'الرئيسية', IC.home], ['stock', 'الرصيد', IC.stock], ['out', 'صرف', IC.out],
  ['in', 'استلام', IC.in], ['more', 'المزيد', IC.more]];
function go(t) { tab = t; clearMsg(); render(); window.scrollTo(0, 0); }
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
function expiryText(expiry) {
  if (!expiry) return 'بلا صلاحية';
  if (expiry === '2099-12-31') return 'تاريخ الصلاحية غير مسجل بعد';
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
    ${!m.cancelledBy && m.type !== 'correction' && m.type !== 'count_adjust' && m.status !== 'rejected' && m.status !== 'cancelled'
      ? `<button class="chip" style="margin-top:8px" onclick="askCancel('${m.id}')">تصحيح / إلغاء هذه الحركة</button>` : ''}
    </div>`).join('');
}

/* ===== إعداد أولي موجّه: صلاحية الأرصدة الافتتاحية والحد الأدنى ===== */
function unknownOpening() {
  return S.batches.filter(b => b.qty > 0 && b.unknownExpiry);
}
/** الإعداد الأولي: صلاحية الأرصدة الافتتاحية والحد الأدنى. */
function vSetup() {
  const unknown = unknownOpening();
  const items = [...new Map(unknown.map(b => [b.itemId, S.items.find(i => i.id === b.itemId)])).values()].filter(Boolean);
  $('view').innerHTML = `<h2>إعداد أولي</h2>
    <div class="card"><p>هذه خطوة واحدة في البداية: الأرصدة الافتتاحية جاءت من ملف Excel دون تواريخ صلاحية.
    انظر إلى تاريخ الانتهاء على عبوة كل صنف واكتبه هنا، وحدّد الحد الأدنى الذي ننبّهك عنده قبل النفاد.
    يمكنك ترك ما لا تعرفه الآن والعودة إليه لاحقًا من الإعدادات.</p>
    ${items.length ? items.map(i => {
      const b = unknown.find(x => x.itemId === i.id);
      return `<div class="itemcard"><div class="top"><b>${esc(i.name)}</b>
        <span class="muted">الرصيد الافتتاحي ${b.qty} ${esc(i.unit)}</span></div>
        <div class="grid"><div><label>تاريخ انتهاء الصلاحية</label>
        <input type="date" id="su_exp_${b.id}"></div>
        <div><label>نبّهني إذا نزل الرصيد عن</label>
        <input type="number" inputmode="numeric" min="0" id="su_min_${i.id}" value="${i.min || 0}"></div></div></div>`;
    }).join('') : '<p>لا توجد أرصدة افتتاحية بلا صلاحية. أحسنت.</p>'}
    <button class="btn" onclick="saveSetup()">حفظ الإعداد</button>
    <div style="height:10px"></div>
    <button class="btn alt" onclick="S.settings.setupDone=true;save();go('dash')">تخطي الآن — سأكمله لاحقًا</button></div>`;
}
function saveSetup() {
  act(() => {
    for (const b of unknownOpening()) {
      const el = $('su_exp_' + b.id);
      if (el && el.value) L.setOpeningExpiry(S, user, b.id, el.value, null);
      const it = S.items.find(i => i.id === b.itemId);
      const mn = $('su_min_' + b.itemId);
      if (it && mn) it.min = Math.max(0, +mn.value || 0);
    }
    if (!unknownOpening().length) S.settings.setupDone = true;
  }, unknownOpening().length
    ? 'تم الحفظ. ما زالت هناك أصناف بلا تاريخ صلاحية؛ أكملها متى عرفت التواريخ.'
    : 'تم الإعداد الأولي. شكرًا لك.');
  if (S.settings.setupDone) go('dash'); else render();
}

/* ===== الرئيسية ===== */
/** الرئيسية: ماذا تريد أن تفعل؟ بلاطات كبيرة وتنبيهات. */
function vDash() {
  const al = L.alerts(S);
  const pending = S.movements.filter(m => m.status === 'pending').length;
  const unknown = unknownOpening().length;
  $('view').innerHTML = `
    <h2>ماذا تريد أن تفعل؟</h2>
    ${unknown ? `<button class="alert" onclick="go('setup')"><b>${unknown}</b> رصيد افتتاحي بلا تاريخ صلاحية — اضغط لإكمال الإعداد الأولي</button>` : ''}
    <div class="tiles">
      <button class="tile hero" onclick="go('out')"><span class="ic">${IC.out}</span><b>صرف مواد</b><span>إخراج مواد من المخزن</span></button>
      <button class="tile" onclick="go('in')"><span class="ic">${IC.in}</span><b>استلام مواد</b><span>إدخال مواد جديدة</span></button>
      <button class="tile" onclick="go('stock')"><span class="ic">${IC.stock}</span><b>عرض الرصيد</b><span>المتوفر وتاريخ صلاحيته</span></button>
      <button class="tile" onclick="go('stock');setTimeout(()=>{const i=$('stockSearch');if(i)i.focus()},60)"><span class="ic">${IC.search}</span><b>ابحث عن صنف</b><span>اكتب جزء من اسمه</span></button>
    </div>
    ${pending && user.role === 'admin' ? `<button class="alert" onclick="go('adjust')"><b>${pending}</b> طلب إرجاع/تالف بانتظار اعتمادك — اضغط للمراجعة</button>` : ''}
    ${al.expired.length ? `<button class="alert bad" onclick="stockFilter='expiring';go('stock')"><b>${al.expired.length}</b> كمية منتهية الصلاحية ومجمدة — اضغط لعرضها</button>` : ''}
    ${al.expiring.length ? `<button class="alert" onclick="stockFilter='expiring';go('stock')"><b>${al.expiring.length}</b> كمية قاربت صلاحيتها على الانتهاء — اضغط لعرضها</button>` : ''}
    ${al.low.length ? `<button class="alert" onclick="stockFilter='low';go('stock')"><b>${al.low.length}</b> صنف قارب على النفاد — اضغط لعرضه</button>` : ''}
    <div class="card"><h3>آخر الحركات</h3>
    <button class="btn alt" style="margin-bottom:12px" onclick="askConfirm('التراجع عن آخر عملية؟','ستُنشأ حركة تصحيح تعكس آخر عملية مسجلة، وتبقى الحركتان في السجل.','نعم، تراجع',()=>act(()=>L.undoLast(S,user),'تم التراجع عن آخر عملية.'))">التراجع عن آخر عملية</button>
    ${mvList(S.movements.slice(-6).reverse())}</div>`;
}
function vMore() {
  const items = [['transfer', 'تحويل بين المخزنين'], ['adjust', 'إرجاع أو تالف'], ['count', 'الجرد'],
    ['items', 'الأصناف'], ['reports', 'التقارير والطباعة'], ['settings', 'الإعدادات والنسخ الاحتياطي']];
  $('view').innerHTML = `<h2>المزيادة</h2>` + items.map(([k, n]) =>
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
      <div class="acts"><button class="act-out" onclick="startWizard('out','${r.item.id}')">صرف</button>
      <button class="act-in" onclick="startWizard('in','${r.item.id}')">استلام</button></div></div>`).join('') +
    `<p class="muted">${rows.length} صنف</p>`;
  return `<div class="card tblwrap"><table><tr><th>الصنف</th><th>التصنيف</th>${S.warehouses.map(w => `<th>${esc(w.name)}</th>`).join('')}
    <th>الإجمالي</th><th>الصلاحية</th><th>الحالة</th><th></th></tr>
    ${rows.map(r => `<tr><td><button class="name" style="background:none;border:0;font-weight:800;color:var(--brand);font-size:17px" onclick="itemDetail('${r.item.id}')">${esc(r.item.name)}</button>${r.item.composite ? ' <span class="badge b-grey">مركب</span>' : ''}</td>
    <td>${esc(r.item.category || '—')}</td>${r.per.map(p => `<td>${p.bal}</td>`).join('')}
    <td><b>${r.total}</b> ${esc(r.item.unit)}</td><td>${expiryText(r.expiry)}</td><td>${statusBadge(r)}</td>
    <td style="white-space:nowrap"><button class="btn small" onclick="startWizard('out','${r.item.id}')">صرف</button>
    <button class="btn small alt" onclick="startWizard('in','${r.item.id}')">استلام</button></td></tr>`).join('')}
    </table><p class="muted">${rows.length} صنف</p></div>`;
}
function refreshStockList() { $('stockList').innerHTML = stockListHtml(stockRows()); }

/* ===== تفاصيل صنف ===== */
function itemDetail(id) {
  const item = S.items.find(i => i.id === id); if (!item) return;
  tab = 'stock';
  const batches = S.batches.filter(b => b.itemId === id && b.qty > 0)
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
      <button class="act-out" style="min-height:56px;border-radius:12px;font-size:18px;font-weight:800;border:0" onclick="startWizard('out','${id}')">صرف</button>
      <button class="act-in" style="min-height:56px;border-radius:12px;font-size:18px;font-weight:800;border:0" onclick="startWizard('in','${id}')">استلام</button></div></div>
    <div class="card"><h3>الكميات المتوفرة وتواريخ صلاحيتها</h3>
    ${item.composite ? '<p class="muted">يُصرف المركّب من مكوّناته، الأقرب انتهاءً أولًا.</p>' :
      batches.length ? batches.map(b => `<div class="itemcard"><div class="top"><b>${b.qty} ${esc(item.unit)}</b>
        <span class="badge ${L.isExpired(b) ? 'b-red' : 'b-green'}">${expiryText(b.expiry)}</span></div>
        <div class="muted">${esc(whName(b.warehouseId))} · دخلت بتاريخ ${b.receivedAt}${b.production ? ' · إنتاج ' + b.production : ''}</div></div>`).join('')
      : '<div class="empty">لا توجد كمية متوفرة.</div>'}</div>
    <div class="card"><h3>حركات الصنف</h3>${mvList(S.movements.filter(m => m.itemId === id).slice().reverse())}</div>`;
  window.scrollTo(0, 0);
}

/* ===== معالج صرف/استلام: خطوات موجهة ===== */
let W = null;
/** يبدأ معالج صرف/استلام موجهًا من 3 خطوات. */
function startWizard(kind, itemId) {
  tab = kind;
  W = { kind, step: itemId ? 2 : 1, itemId: itemId || null, wh: 'w1', qty: 1, party: '', project: '',
    type: kind === 'in' ? 'supplier' : 'sale', receipt: '', prod: '', exp: '', q: '', cat: 'all' };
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
      <label>رقم المشروع (اختياري)</label><input id="wproject" value="${esc(W.project)}" onchange="W.project=this.value">`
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
      ${!out && W.exp ? '<br>الصلاحية حتى <b>' + W.exp + '</b>' : ''}${planHtml}
      <br>الرصيد بعد العملية: <b>${L.balance(S, item.id, W.wh) + (out ? -W.qty : +W.qty)} ${esc(item.unit)}</b></div>
      <div style="height:14px"></div>
      <div class="btnrow"><button class="btn alt" onclick="W.step=2;renderWizard()">رجوع وتعديل</button>
      <button class="btn" onclick="wizardExecute()">${out ? 'نفّذ الصرف' : 'نفّذ الاستلام'}</button></div>`;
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
  const item = S.items.find(i => i.id === W.itemId);
  try {
    let receipt;
    if (W.kind === 'out') {
      const mv = L.issue(S, user, { itemId: W.itemId, warehouseId: W.wh, type: 'sale', qty: +W.qty, party: W.party, project: W.project });
      receipt = mv.receipt;
    } else {
      const r = L.receive(S, user, { itemId: W.itemId, warehouseId: W.wh, type: W.type, qty: +W.qty,
        party: W.party, receiptNo: W.receipt, production: W.prod || null, expiry: W.exp || null });
      receipt = r.movement.receipt;
    }
    if (!save()) return; clearMsg();
    const bal = L.balance(S, item.id, W.wh);
    $('view').innerHTML = `<div class="card success"><div class="tick">${IC.tick}</div>
      <h2>${W.kind === 'out' ? 'تم الصرف' : 'تم الاستلام'}</h2>
      <p style="font-size:19px">${W.qty} ${esc(item.unit)} من <b>${esc(item.name)}</b><br>
      <span class="muted">رقم العملية ${esc(receipt)} · الرصيد المتبقي في ${esc(whName(W.wh))}: <b>${bal} ${esc(item.unit)}</b></span></p>
      <div class="btnrow"><button class="btn alt" onclick="startWizard('${W.kind}')">${W.kind === 'out' ? 'صرف آخر' : 'استلام آخر'}</button>
      <button class="btn" onclick="go('dash')">الرئيسية</button></div>
      <button class="chip" style="margin-top:12px" onclick="askConfirm('التراجع عن هذه العملية؟','ستُنشأ حركة تصحيح تعكسها، وتبقى الحركتان في السجل.','نعم، تراجع',()=>act(()=>L.undoLast(S,user),'تم التراجع عن العملية.'))">أخطأت؟ يمكنك التراجع عن هذه العملية</button></div>`;
    window.scrollTo(0, 0);
  } catch (e) { msg(friendly(e), false); }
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
  $('view').innerHTML = `<h2>إرجاع أو تالف</h2>
    <div class="card"><p class="muted">يصل الطلب إلى المدير، ولا يتغير الرصيد إلا بعد اعتماده.</p>
    <label>النوع</label><div class="chips" id="kindChips">
      <button class="chip on" data-k="return" onclick="pickKind(this)">إرجاع من عميل (يضاف)</button>
      <button class="chip" data-k="damaged" onclick="pickKind(this)">تالف (يخصم)</button></div>
    <label>الصنف</label><select id="f_item">${itemOptions(false)}</select>
    <div class="grid"><div><label>المخزن</label><select id="f_wh">${whOptions()}</select></div>
    <div><label>الكمية</label><input id="f_qty" type="number" inputmode="decimal" min="0" step="any"></div></div>
    <label>الجهة أو السبب</label><input id="f_party" placeholder="مثال: إرجاع من مشروع كذا / عبوة مكسورة">
    <label>تاريخ صلاحية المرتجع (إن وجد)</label><input id="f_exp" type="date">
    <div style="height:12px"></div>
    <button class="btn" onclick="act(()=>L.requestAdjust(S,user,{kind:adjustKind,itemId:$('f_item').value,warehouseId:$('f_wh').value,qty:+$('f_qty').value,party:$('f_party').value,reason:$('f_party').value,expiry:$('f_exp').value||null}),'تم إرسال الطلب إلى المدير.')">إرسال إلى المدير</button></div>
    <div class="card"><h3>بانتظار المدير (${pending.length})</h3>
    ${pending.length ? pending.map(m => `<div class="itemcard"><div class="top"><b>${esc(itemName(m.itemId))}</b>
      <span class="badge b-amber">${TYPE_AR[m.type]}</span></div>
      <div>الكمية ${m.qty} · ${esc(whName(m.warehouseId))} · طلبها ${esc(m.user)}${m.party ? ' · ' + esc(m.party) : ''}</div>
      ${m.warning ? `<p style="color:var(--amber)"><b>${esc(m.warning)}</b></p>` : ''}
      ${user.role === 'admin' ? `<div class="btnrow"><button class="btn" onclick="approveAdj('${m.id}')">اعتماد</button>
      <button class="btn danger" onclick="act(()=>L.approveAdjust(S,user,'${m.id}',false),'رُفض الطلب ولم يتغير الرصيد.')">رفض</button></div>` : '<p class="muted">بانتظار اعتماد المدير.</p>'}
      </div>`).join('') : '<div class="empty">لا توجد طلبات بانتظار المدير.</div>'}</div>`;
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
function vCount() {
  const wh = $('c_wh') ? $('c_wh').value : 'w1';
  const rows = S.items.filter(i => i.active && !i.composite && L.balance(S, i.id, wh) > 0);
  $('view').innerHTML = `<h2>الجرد</h2><div class="card">
    <p class="muted">عدّ الموجود فعليًا واكتب العدد. يُحسب الفرق تلقائيًا، ولا يتغير الرصيد إلا بعد اعتماد المدير.</p>
    <label>المخزن</label><select id="c_wh" onchange="render()">${whOptions(wh)}</select>
    <label>اسم أمين المخزن</label><input id="c_keeper" placeholder="يُحمَّل الفرق الناقص عليه">
    ${rows.map((i, n) => `<div class="itemcard"><div class="top"><b>${n + 1}. ${esc(i.name)}</b>
      <span class="muted">رصيد النظام ${L.balance(S, i.id, wh)} ${esc(i.unit)}</span></div>
      <div class="grid"><div><label>العدد الفعلي</label><input type="number" inputmode="decimal" step="any" id="ca_${i.id}" value="${L.balance(S, i.id, wh)}"></div>
      <div><label>منها تالف</label><input type="number" inputmode="decimal" step="any" id="cd_${i.id}" value="0"></div></div></div>`).join('')}
    <button class="btn" onclick="doCount()">حفظ الجرد</button></div>
    <div class="card"><h3>عمليات جرد سابقة</h3>${S.counts.length ? S.counts.slice().reverse().map(c =>
      `<div class="itemcard"><b>${c.date} — ${esc(whName(c.warehouseId))}</b> · ${c.status === 'approved' ? 'معتمد (أمين: ' + esc(c.keeper) + ')' : 'بانتظار المدير'}
      <div class="muted">${c.lines.filter(l => l.diff !== 0 || l.damaged > 0).map(l =>
        `${esc(itemName(l.itemId))}: نظام ${l.system}، فعلي ${l.actual}، تالف ${l.damaged}، فرق ${l.diff}`).join('<br>') || 'بلا فروق'}</div>
      ${c.status === 'draft' && user.role === 'admin' ? `<button class="btn" style="margin-top:10px" onclick="act(()=>L.approveCount(S,user,'${c.id}',document.getElementById('c_keeper').value),'تم اعتماد الجرد وتسوية الرصيد.')">اعتماد وتسوية</button>` : ''}
      </div>`).join('') : '<div class="empty">لا توجد عمليات جرد بعد.</div>'}</div>`;
}
function doCount() {
  const wh = $('c_wh').value;
  const lines = S.items.filter(i => i.active && !i.composite && L.balance(S, i.id, wh) > 0)
    .map(i => ({ itemId: i.id, actual: +$('ca_' + i.id).value, damaged: +$('cd_' + i.id).value }));
  act(() => L.createCount(S, user, wh, lines), 'تم حفظ الجرد، وهو بانتظار اعتماد المدير.');
}
function vItems() {
  $('view').innerHTML = `<h2>الأصناف</h2>
    <div class="card"><h3>صنف جديد</h3>
    <label>الاسم</label><input id="i_name" placeholder="كما هو مكتوب على العبوة">
    <div class="grid"><div><label>الوحدة</label><select id="i_unit"><option>جردل</option><option>كيس</option><option>رول</option><option>متر</option><option>قطعة</option><option>علبة</option></select></div>
    <div><label>التصنيف</label><input id="i_cat" placeholder="مثال: عزل مائي"></div>
    <div><label>نبّهني إذا نزل الرصيد عن</label><input id="i_min" type="number" value="0"></div>
    <div><label>له صلاحية؟</label><select id="i_exp"><option value="1">نعم</option><option value="0">لا</option></select></div></div>
    <div style="height:12px"></div>
    <button class="btn" onclick="act(()=>L.addItem(S,user,{name:$('i_name').value,unit:$('i_unit').value,category:$('i_cat').value,min:+$('i_min').value,hasExpiry:$('i_exp').value==='1'}),'تمت إضافة الصنف.')">إضافة الصنف</button></div>
    <div class="card"><h3>نظام مركب (عدة مواد معًا)</h3>
    <label>اسم النظام</label><input id="c_name">
    <label>المكوّنات — سطر لكل مكوّن: الاسم:الكمية</label>
    <textarea id="c_comp" rows="3" placeholder="IZOFLEX 7000:1"></textarea>
    <div style="height:12px"></div>
    <button class="btn alt" onclick="doComposite()">إضافة النظام</button></div>
    <div class="card"><h3>كل الأصناف (${S.items.filter(i => i.active).length})</h3>
    ${S.items.filter(i => i.active).map(i => `<div class="itemcard"><div class="top">
      <button class="name" onclick="itemDetail('${i.id}')">${esc(i.name)}</button>
      ${user.role === 'admin' ? `<button class="chip" onclick="askConfirm('تعطيل الصنف؟','سيختفي «${esc(i.name)}» من الصرف والاستلام، ويبقى تاريخه وحركاته في السجل.','نعم، عطّل الصنف',()=>act(()=>{S.items.find(x=>x.id==='${i.id}').active=false},'تم تعطيل الصنف.'))">تعطيل</button>` : ''}</div>
      <div class="muted">${esc(i.category || '—')} · ${esc(i.unit)} · ${i.hasExpiry ? 'له صلاحية' : 'بلا صلاحية'}${i.composite ? ' · مركّب: ' + i.components.map(c => esc(itemName(c.itemId)) + '×' + c.qty).join('، ') : ''}</div></div>`).join('')}</div>`;
}
function doComposite() {
  act(() => {
    const comps = $('c_comp').value.split('\n').map(s => s.trim()).filter(Boolean).map(line => {
      const [name, qty] = line.split(':');
      const it = S.items.find(i => i.active && !i.composite && i.name.toLowerCase() === name.trim().toLowerCase());
      if (!it) throw new Error('مكوّن غير موجود: ' + name);
      return { itemId: it.id, qty: +qty || 1 };
    });
    L.addItem(S, user, { name: $('c_name').value, unit: 'نظام', composite: true, components: comps });
  }, 'تمت إضافة النظام المركب.');
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: type || 'text/csv;charset=utf-8' }));
  a.download = name; a.click();
}
/** تقارير رصيد وحركة صنف وحركات وتصدير وطباعة. */
function vReports() {
  const rows = L.searchSort(S, '', 'name', 'asc', 'all');
  $('view').innerHTML = `<h2>التقارير</h2>
    <div class="card"><h3>الرصيد الحالي</h3>
    <div class="btnrow"><button class="btn alt" onclick="exportBalance()">تنزيل ملف Excel</button>
    <button class="btn alt" onclick="window.print()">طباعة</button></div>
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
    <button class="btn alt" onclick="exportMv()">تنزيل الحركات في ملف Excel</button></div>`;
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
function vSettings() {
  $('view').innerHTML = `<h2>الإعدادات</h2>
    <div class="card"><h3>تنبيه الصلاحية</h3>
    <label>نبّهني قبل انتهاء الصلاحية بعدد أيام</label>
    <input id="s_days" type="number" value="${S.settings.alertDays}">
    <label>رقمي السري الجديد (اتركه فارغًا إن لم ترد تغييره)</label>
    <input id="s_pin" inputmode="numeric">
    <div style="height:12px"></div>
    <button class="btn" onclick="act(()=>{S.settings.alertDays=+$('s_days').value;if($('s_pin').value)user.pin=$('s_pin').value},'تم حفظ الإعدادات.')">حفظ</button></div>
    <div class="card"><h3>الدخول بالبصمة / Face ID</h3>
    <p class="muted">${bioNote() || (bioCred(user.role) ? 'مفعّلة لك على هذا الجهاز.' : 'غير مفعّلة بعد على هذا الجهاز.')}</p>
    ${bioCred(user.role) ? '<button class="btn danger" onclick="disableBio()">إلغاء البصمة</button>'
      : '<button class="btn" onclick="enableBio()">تفعيل البصمة</button>'}</div>
    <div class="card"><h3>شكل الواجهة</h3>
    <p class="muted">يختار التطبيق واجهة الهاتف أو الكمبيوتر تلقائيًا حسب جهازك، ويمكنك التبديل يدويًا هنا.</p>
    <button class="btn alt" id="modeBtn" onclick="toggleMode();render()"></button>
    ${unknownOpening().length ? `<div style="height:10px"></div><button class="btn alt" onclick="go('setup')">إكمال الإعداد الأولي (صلاحية الأرصدة الافتتاحية)</button>` : ''}</div>
    <div class="card"><h3>نسخة احتياطية</h3>
    <p class="muted">نزّل نسخة من البيانات واحفظها في مكان آمن.</p>
    <button class="btn alt" onclick="download('نسخة-سوداروف.json',JSON.stringify(S),'application/json')">تنزيل نسخة</button>
    <label>استعادة من ملف نسخة احتياطية</label><input type="file" accept=".json" onchange="restore(this)">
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
      localStorage.removeItem('sudaroof'); location.reload();
    });
}
function restore(input, fromRecovery) {
  const f = input.files[0]; if (!f) return;
  f.text().then(t => {
    let data;
    try { data = L.migrateState(JSON.parse(t)); }
    catch (e) {
      const m = 'لم تُستعد النسخة: ' + (e.message || 'الملف غير صحيح') + ' اختر ملف نسخة احتياطية صحيحًا من هذا التطبيق.';
      if (fromRecovery) { const el = $('loginMsg'); if (el) { el.textContent = m; el.className = 'msg err'; } }
      else msg(m, false);
      return;
    }
    const apply = () => {
      S = data;
      if (!save()) return;
      if (fromRecovery) location.reload();
      else { msg('تمت استعادة النسخة الاحتياطية.', true); render(); }
    };
    if (fromRecovery) apply();
    else askConfirm('استعادة النسخة الاحتياطية؟', 'ستحل النسخة المختارة محل البيانات الحالية على هذا الجهاز. نزّل نسخة من الحالية أولًا إن كنت تحتاجها.',
      'نعم، استعد النسخة', apply);
  });
}

load(); applyMode(); pickRole('admin'); refreshBioUI();
if ('serviceWorker' in navigator && location.protocol.startsWith('http'))
  navigator.serviceWorker.register('sw.js').catch(() => {});
