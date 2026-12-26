// سوداروف — منطق المخزون (يعمل في المتصفح وNode للاختبار)
(function (root) {
  'use strict';
  const SCHEMA_VERSION = 2;
  const uid = p => p + '_' + ((typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); }));
  const today = () => new Date().toISOString().slice(0, 10);
  const isExpired = (b, d) => b.expiry && !b.unknownExpiry && b.expiry < (d || today());
  // تاريخ حقيقي بصيغة YYYY-MM-DD (يرفض 2026-02-30 ونحوها)
  function validDate(d) {
    if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    const [y, m, day] = d.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, day));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === day;
  }
  const normalizeReceipt = r => String(r ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
  function assertAdmin(user, what) {
    if (!user || user.role !== 'admin')
      throw new Error((what || 'هذا الإجراء') + ' للمدير فقط. سجّل الدخول كمدير أو اطلب منه تنفيذه.');
  }
  // معاملة ذرية محلية: أي خطأ أو فشل حفظ يعيد الحالة كما كانت (لا تكرار عند إعادة المحاولة)
  function transact(S, fn, persist) {
    const snap = JSON.stringify(S);
    try {
      const r = fn();
      if (persist && persist(S) === false) throw new Error('__persist_failed__');
      return r;
    } catch (e) {
      const back = JSON.parse(snap);
      for (const k of Object.keys(S)) delete S[k];
      Object.assign(S, back);
      throw e;
    }
  }

  // الرقم السري لا يُحفظ نصًا: ملح لكل مستخدم وبصمة مكررة. هذا فتح محلي فقط،
  // لا مصادقة خادم؛ رقم من 4 خانات يُخمّن مهما كانت البصمة، لذا تغيير الافتراضي إلزامي.
  function hashPin(pin, salt) {
    let h1 = 0xdeadbeef ^ salt.length, h2 = 0x41c6ce57 ^ salt.length;
    const str = salt + '|' + String(pin);
    for (let round = 0; round < 2000; round++)
      for (let i = 0; i < str.length; i++) {
        const ch = str.charCodeAt(i) + round;
        h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
      }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }
  function setPin(user, pin) {
    user.pinSalt = uid('s'); user.pinHash = hashPin(pin, user.pinSalt);
    delete user.pin; user.mustChangePin = false;
  }
  function verifyPin(user, pin) {
    if (!user || pin == null || String(pin) === '') return false;
    if (user.pinHash && user.pinSalt) return hashPin(pin, user.pinSalt) === user.pinHash;
    return user.pin != null && String(user.pin) === String(pin); // توافق قبل الترقية فقط
  }
  const DEFAULT_PINS = ['1234', '0000'];
  function createState() {
    const admin = { id: 'u1', name: 'المدير', role: 'admin', mustChangePin: true };
    const staff = { id: 'u2', name: 'المستخدم', role: 'user', mustChangePin: true };
    setPin(admin, DEFAULT_PINS[0]); admin.mustChangePin = true;
    setPin(staff, DEFAULT_PINS[1]); staff.mustChangePin = true;
    return {
      schemaVersion: SCHEMA_VERSION,
      warehouses: [{ id: 'w1', name: 'المخزن الرئيسي' }, { id: 'w2', name: 'مخزن الخرطوم' }],
      users: [admin, staff],
      items: [], batches: [], movements: [], counts: [], audit: [],
      receipts: {}, settings: { alertDays: 90, setupDone: false }
    };
  }
  function audit(S, user, action, detail) {
    S.audit.push({ id: uid('a'), at: new Date().toISOString(), user: user ? user.name : '?', action, detail });
  }
  function nextReceipt(S, wh) {
    let r;
    do {
      S.receipts[wh] = (S.receipts[wh] || 0) + 1;
      r = wh.toUpperCase() + '-' + String(S.receipts[wh]).padStart(4, '0');
    } while (S.movements.some(m => m.warehouseId === wh && normalizeReceipt(m.receipt) === r && !m.cancelledBy));
    return r;
  }
  const itemById = (S, id) => S.items.find(i => i && i.id === id);
  const DECIMAL_UNITS = ['متر', 'متر مربع', 'لتر', 'كيلوغرام', 'كجم'];
  // تجميع مكونات المركب المكررة والتحقق منها (موجود، غير مركب، كمية موجبة منتهية)
  function normalizeComponents(S, components) {
    if (!Array.isArray(components) || !components.length)
      throw new Error('الصنف المركب يحتاج مكوّنًا واحدًا على الأقل. أضف مكوّناته ثم حاول مرة أخرى.');
    const map = new Map();
    for (const c of components) {
      const it = c && itemById(S, c.itemId);
      if (!it || !it.active) throw new Error('مكوّن من مكوّنات المركب غير موجود أو معطّل. راجع المكوّنات واختر أصنافًا موجودة.');
      if (it.composite) throw new Error('المكوّن «' + it.name + '» مركب نفسه؛ مكوّنات المركب أصناف عادية فقط.');
      const q = +c.qty;
      if (!isFinite(q) || !(q > 0))
        throw new Error('كمية المكوّن «' + it.name + '» غير صحيحة. اكتب رقمًا أكبر من صفر.');
      const prev = map.get(c.itemId); map.set(c.itemId, { qty: (prev ? prev.qty : 0) + q, part: c.part || (prev && prev.part) || null });
    }
    return [...map].map(([itemId, v]) => ({ itemId, qty: v.qty, ...(v.part ? { part: v.part } : {}) }));
  }
  function addItem(S, user, d) {
    assertAdmin(user, 'إضافة الأصناف');
    if (!d.name || !String(d.name).trim()) throw new Error('اسم الصنف مطلوب. اكتبه كما هو على العبوة.');
    const norm = String(d.name).trim().toLowerCase().replace(/\s+/g, ' ');
    if (S.items.some(i => i.active && i.name.trim().toLowerCase().replace(/\s+/g, ' ') === norm))
      throw new Error('يوجد صنف بنفس الاسم من قبل. ابحث عنه في الرصيد بدل إضافته من جديد.');
    const min = d.min == null || d.min === '' ? 0 : +d.min;
    if (!isFinite(min) || min < 0) throw new Error('الحد الأدنى غير صحيح. اكتب رقمًا صفرًا أو أكبر.');
    const isAB = d.kind === 'ab';
    let components = (d.composite || isAB) ? normalizeComponents(S, d.components) : [];
    if (isAB) {
      if (components.length !== 2)
        throw new Error('طين A/B يحتاج مادتين مختلفتين بالضبط: الطرف A والطرف B. اختر مادتين مختلفتين ثم حاول مرة أخرى.');
      components = components.map((c, idx) => ({ ...c, part: idx === 0 ? 'A' : 'B' }));
      for (const c of components) {
        const comp = itemById(S, c.itemId);
        if (!DECIMAL_UNITS.includes(comp.unit) && !Number.isInteger(c.qty))
          throw new Error('نسبة الطرف «' + comp.name + '» يجب أن تكون عددًا صحيحًا لأن وحدته «' + comp.unit + '» معدودة. صحّح النسبة ثم حاول مرة أخرى.');
      }
    }
    const item = { id: uid('i'), name: String(d.name).trim(), unit: d.unit || (isAB ? 'مجموعة' : 'قطعة'),
      category: d.category || (isAB ? 'طين A/B' : ''), kind: isAB ? 'ab' : (d.composite ? 'composite' : 'item'),
      min, hasExpiry: d.hasExpiry !== false, composite: !!d.composite || isAB,
      components, active: true, createdAt: today() };
    S.items.push(item); audit(S, user, 'إضافة صنف', item.name); return item;
  }
  function deactivateItem(S, user, itemId) {
    assertAdmin(user, 'تعطيل الأصناف');
    const it = itemById(S, itemId);
    if (!it) throw new Error('الصنف غير موجود. حدّث الصفحة وحاول مرة أخرى.');
    it.active = false; audit(S, user, 'تعطيل صنف', it.name); return it;
  }
  function setItemMin(S, user, itemId, min) {
    assertAdmin(user, 'ضبط الحد الأدنى');
    const it = itemById(S, itemId);
    if (!it) throw new Error('الصنف غير موجود. حدّث الصفحة وحاول مرة أخرى.');
    const m = +min;
    if (!isFinite(m) || m < 0) throw new Error('الحد الأدنى غير صحيح. اكتب رقمًا صفرًا أو أكبر.');
    it.min = m; return it;
  }
  function updateSettings(S, user, d) {
    assertAdmin(user, 'تغيير الإعدادات');
    if (d.alertDays != null) {
      const n = +d.alertDays;
      if (!isFinite(n) || n < 0 || n > 3650) throw new Error('عدد أيام التنبيه غير صحيح. اكتب رقمًا بين صفر و3650.');
      S.settings.alertDays = n;
    }
    if (d.setupDone != null) S.settings.setupDone = !!d.setupDone;
    const changePin = (target, pin, label) => {
      if (pin == null || pin === '') return;
      const v = String(pin).trim();
      if (v.length < 4) throw new Error('الرقم السري ' + label + ' قصير. اكتب 4 خانات على الأقل.');
      if (DEFAULT_PINS.includes(v))
        throw new Error('هذا رقم تجريبي معروف. اختر رقمًا سريًا جديدًا غير الافتراضي.');
      setPin(target, v);
    };
    if (d.pin && d.userPin && String(d.pin).trim() === String(d.userPin).trim())
      throw new Error('رقم المدير ورقم المستخدم واحد. اختر رقمين مختلفين حتى لا تختلط الصلاحيات.');
    changePin(user, d.pin, 'للمدير');
    if (d.userPin) {
      const staff = S.users.find(u => u.role === 'user');
      if (!staff) throw new Error('لا يوجد مستخدم عادي لتغيير رقمه السري.');
      changePin(staff, d.userPin, 'للمستخدم');
    }
    audit(S, user, 'تغيير إعدادات', '');
    return S.settings;
  }
  function requireWarehouse(S, id) {
    if (!S.warehouses.some(w => w.id === id))
      throw new Error('المخزن المحدد غير موجود. اختر مخزنًا من القائمة ثم حاول مرة أخرى.');
  }
  function requireQty(item, qty) {
    if (qty === '' || qty == null) throw new Error('الكمية غير صحيحة. اكتب رقمًا أكبر من صفر.');
    const q = +qty;
    if (!isFinite(q) || !(q > 0))
      throw new Error('الكمية غير صحيحة. اكتب رقمًا أكبر من صفر.');
    if (item && !DECIMAL_UNITS.includes(item.unit) && !Number.isInteger(q))
      throw new Error('وحدة «' + item.unit + '» تُعدّ كاملة بلا كسور. اكتب عددًا صحيحًا مثل 5 لا 5.5.');
    return q;
  }
  function requireDate(d, label) {
    if (!d) return today();
    if (!validDate(d))
      throw new Error('تاريخ ' + label + ' غير صحيح. اختر التاريخ من التقويم.');
    const days = (Date.parse(today()) - Date.parse(d)) / 864e5;
    if (days > 366) throw new Error('تاريخ ' + label + ' قديم جدًا (أكثر من سنة). تأكد من التاريخ؛ إن كان صحيحًا فاطلب من المدير تسجيله.');
    if (days < -1) throw new Error('تاريخ ' + label + ' في المستقبل. اختر تاريخ اليوم أو تاريخًا سابقًا.');
    return d;
  }
  function requireExpiryDates(item, expiry, production) {
    if (expiry && !validDate(expiry))
      throw new Error('تاريخ انتهاء الصلاحية غير صحيح. اكتبه كما هو على العبوة واختره من التقويم.');
    if (production && !validDate(production))
      throw new Error('تاريخ الإنتاج غير صحيح. اكتبه كما هو على العبوة واختره من التقويم.');
    if (item && item.hasExpiry && !expiry)
      throw new Error('تاريخ انتهاء الصلاحية مطلوب لهذا الصنف لأن له صلاحية. اكتبه كما هو على العبوة؛ بلا تاريخ لا يمكن قبول العملية.');
    if (production && expiry && expiry <= production)
      throw new Error('تاريخ الانتهاء قبل تاريخ الإنتاج أو مساوٍ له. راجع التاريخين على العبوة وصحّحهما.');
  }
  // تحقق عميق من بنية البيانات (للتحميل والاستعادة)
  function validateState(S) {
    const bad = m => { throw new Error('البيانات غير صالحة: ' + m); };
    if (!S || typeof S !== 'object' || Array.isArray(S)) bad('ليست كائن بيانات.');
    const v = S.schemaVersion == null ? 1 : S.schemaVersion;
    if (typeof v !== 'number' || !isFinite(v) || v < 1) bad('رقم إصدار غير معروف.');
    if (v > SCHEMA_VERSION) bad('أُنشئت بإصدار أحدث (' + v + ') من هذا التطبيق (' + SCHEMA_VERSION + '). حدّث التطبيق أولًا.');
    for (const k of ['warehouses', 'users', 'items', 'batches', 'movements', 'counts', 'audit'])
      if (!Array.isArray(S[k])) bad('قسم «' + k + '» مفقود أو تالف.');
    if (!S.warehouses.length || !S.users.length) bad('لا مخازن أو لا مستخدمين.');
    if (!S.settings || typeof S.settings !== 'object' || Array.isArray(S.settings)) bad('الإعدادات مفقودة.');
    if (S.settings.alertDays != null && (!isFinite(+S.settings.alertDays) || +S.settings.alertDays < 0))
      bad('عدد أيام تنبيه الصلاحية غير صحيح.');
    if (S.receipts != null && (typeof S.receipts !== 'object' || Array.isArray(S.receipts))) bad('عدادات الإيصالات تالفة.');
    for (const [k, n] of Object.entries(S.receipts || {}))
      if (!isFinite(+n) || +n < 0) bad('عداد إيصالات «' + k + '» غير صحيح.');
    const obj = (x, what) => { if (!x || typeof x !== 'object' || Array.isArray(x)) bad(what + ' تالف أو فارغ.'); };
    const ids = (arr, what) => {
      const seen = new Set();
      for (const x of arr) {
        obj(x, what);
        if (typeof x.id !== 'string' || !x.id) bad(what + ' بلا معرف.');
        if (seen.has(x.id)) bad(what + ' مكرر المعرف «' + x.id + '».');
        seen.add(x.id);
      }
      return seen;
    };
    const whIds = ids(S.warehouses, 'مخزن');
    for (const w of S.warehouses) if (typeof w.name !== 'string' || !w.name.trim()) bad('مخزن بلا اسم.');
    ids(S.users, 'مستخدم');
    for (const u of S.users) {
      if (typeof u.name !== 'string' || !u.name.trim()) bad('مستخدم بلا اسم.');
      if (!['admin', 'user'].includes(u.role)) bad('دور مستخدم غير معروف.');
      if (u.pinHash != null && (typeof u.pinHash !== 'string' || !u.pinHash ||
          typeof u.pinSalt !== 'string' || !u.pinSalt)) bad('بصمة الرقم السري لمستخدم تالفة.');
      if (u.pinHash == null && u.pin == null) bad('مستخدم بلا رقم سري؛ لن يستطيع الدخول.');
    }
    if (!S.users.some(u => u.role === 'admin')) bad('لا يوجد مستخدم مدير؛ لن يستطيع أحد الاعتماد أو الإعدادات.');
    const itemIds = ids(S.items, 'صنف');
    for (const i of S.items) {
      if (typeof i.name !== 'string' || !i.name.trim()) bad('صنف بلا اسم.');
      if (typeof i.unit !== 'string' || !i.unit) bad('صنف «' + i.name + '» بلا وحدة.');
      if (i.min != null && (!isFinite(+i.min) || +i.min < 0)) bad('الحد الأدنى للصنف «' + i.name + '» غير صحيح.');
      if (i.createdAt && !validDate(i.createdAt)) bad('تاريخ إنشاء الصنف «' + i.name + '» فاسد.');
      if (i.kind === 'ab' && (!Array.isArray(i.components) || i.components.length !== 2))
        bad('طين A/B «' + i.name + '» يجب أن يكون له طرفان بالضبط.');
      if (i.kind === 'ab' && Array.isArray(i.components) &&
          (i.components[0].itemId === i.components[1].itemId || i.components.some(c => c.itemId === i.id)))
        bad('طين A/B «' + i.name + '» طرفاه مادة واحدة أو يحتوي نفسه.');
      if (i.composite) {
        if (!Array.isArray(i.components) || !i.components.length) bad('الصنف المركب «' + i.name + '» بلا مكوّنات.');
        for (const c of i.components) {
          if (!c || !itemIds.has(c.itemId)) bad('مكوّن من مكوّنات «' + i.name + '» غير موجود.');
          if (!isFinite(+c.qty) || !(+c.qty > 0)) bad('كمية مكوّن في «' + i.name + '» غير موجبة.');
        }
      }
    }
    ids(S.batches, 'دفعة');
    for (const b of S.batches) {
      if (!itemIds.has(b.itemId)) bad('دفعة لصنف غير موجود.');
      if (!whIds.has(b.warehouseId)) bad('دفعة في مخزن غير موجود.');
      if (typeof b.qty !== 'number' || !isFinite(b.qty)) bad('كمية دفعة غير رقمية.');
      if (b.qty < 0) bad('توجد دفعة بكمية سالبة (' + b.qty + ')؛ يلزم تصحيحها قبل الاستعادة.');
      if (b.openingQty != null && (!isFinite(+b.openingQty) || +b.openingQty < 0))
        bad('كمية افتتاحية لدفعة غير صحيحة.');
      for (const f of ['expiry', 'production', 'receivedAt'])
        if (b[f] && !validDate(b[f])) bad('تاريخ «' + f + '» في دفعة فاسد (' + b[f] + ').');
      if (b.production && b.expiry && !b.unknownExpiry && b.expiry <= b.production)
        bad('دفعة تاريخ انتهائها قبل إنتاجها.');
    }
    ids(S.movements, 'حركة');
    const TYPES = ['in_supplier', 'in_return', 'in_transfer', 'out_sale', 'out_issue', 'transfer',
      'req_return', 'req_damaged', 'count_adjust', 'correction'];
    for (const m of S.movements) {
      if (!TYPES.includes(m.type)) bad('نوع حركة غير معروف «' + m.type + '».');
      if (!validDate(m.date)) bad('تاريخ حركة فاسد (' + m.date + ').');
      if (!itemIds.has(m.itemId)) bad('حركة لصنف غير موجود.');
      if (!whIds.has(m.warehouseId)) bad('حركة في مخزن غير موجود.');
      if (typeof m.qty !== 'number' || !isFinite(m.qty)) bad('كمية حركة غير رقمية.');
      if (m.type !== 'count_adjust' && !(m.qty > 0)) bad('كمية حركة غير موجبة.');
      if (m.expiry && !validDate(m.expiry)) bad('تاريخ صلاحية في حركة فاسد.');
      if (m.batches != null && !Array.isArray(m.batches)) bad('دفعات حركة تالفة.');
      for (const p of m.batches || [])
        if (!p || !isFinite(+p.qty) || !(+p.qty > 0)) bad('كمية دفعة داخل حركة غير موجبة.');
    }
    ids(S.counts, 'جرد');
    for (const c of S.counts) {
      if (!validDate(c.date)) bad('تاريخ جرد فاسد.');
      if (!whIds.has(c.warehouseId)) bad('جرد في مخزن غير موجود.');
      if (!['draft', 'approved', 'cancelled'].includes(c.status)) bad('حالة جرد غير معروفة.');
      if (!Array.isArray(c.lines)) bad('سطور جرد تالفة.');
      const seen = new Set();
      for (const l of c.lines) {
        if (!l || !itemIds.has(l.itemId)) bad('سطر جرد لصنف غير موجود.');
        if (seen.has(l.itemId)) bad('سطر جرد مكرر لنفس الصنف.');
        seen.add(l.itemId);
        for (const f of ['actual', 'damaged', 'system', 'net', 'diff'])
          if (l[f] != null && (typeof l[f] !== 'number' || !isFinite(l[f]))) bad('رقم جرد غير صحيح في «' + f + '».');
        if (!(l.actual >= 0) || !(l.damaged >= 0)) bad('أعداد جرد سالبة أو مفقودة.');
      }
    }
    ids(S.audit, 'سجل تدقيق');
    return true;
  }
  function migrateState(S) {
    validateState(S);
    if (S.schemaVersion == null) S.schemaVersion = 1;
    if (S.schemaVersion < 2) {
      S.settings.setupDone = S.settings.setupDone || false;
      S.schemaVersion = 2;
    }
    if (!S.receipts || typeof S.receipts !== 'object') S.receipts = {};
    // ترقية: أي رقم سري نصي قديم يتحول لبصمة فور التحميل ولا يبقى في الحفظ التالي
    // بذر قديم بلا openingQty وبلا حركات: الكمية الحالية هي الافتتاحية
    if (!S.movements.length) for (const b of S.batches)
      if (b.source === 'opening' && b.openingQty == null) b.openingQty = b.qty;
    for (const u of S.users) if (u.pin != null) {
      const wasDefault = DEFAULT_PINS.includes(String(u.pin));
      setPin(u, u.pin); u.mustChangePin = wasDefault || !!u.mustChangePin;
    }
    return S;
  }
  // استعادة نسخة احتياطية: للمدير فقط (شاشة الاسترداد عند تلف البيانات مسار منفصل)
  function restoreState(S, user, data) {
    assertAdmin(user, 'استعادة النسخة الاحتياطية');
    return migrateState(data);
  }
  const batchesOf = (S, itemId, wh) =>
    S.batches.filter(b => b.itemId === itemId && b.warehouseId === wh && b.qty > 0);
  const allBatchesOf = (S, itemId, wh) =>
    S.batches.filter(b => b.itemId === itemId && b.warehouseId === wh && b.qty !== 0);
  function aggregatedComponents(item) {
    const map = new Map();
    for (const c of item.components || [])
      if (isFinite(+c.qty) && +c.qty > 0) map.set(c.itemId, (map.get(c.itemId) || 0) + (+c.qty));
    return [...map].map(([itemId, qty]) => ({ itemId, qty }));
  }
  function balance(S, itemId, wh) {
    const item = itemById(S, itemId);
    if (item && item.composite) {
      const comps = aggregatedComponents(item);
      if (!comps.length) return 0;
      return Math.min(...comps.map(c => Math.floor((available(S, c.itemId, wh) + 1e-9) / c.qty)));
    }
    // شامل الدفعات السالبة إن وجدت حتى تظهر ولا تُخفى
    return allBatchesOf(S, itemId, wh).reduce((s, b) => s + b.qty, 0);
  }
  function available(S, itemId, wh) {
    return allBatchesOf(S, itemId, wh).filter(b => !isExpired(b)).reduce((s, b) => s + b.qty, 0);
  }
  function nearestExpiry(S, itemId, wh) {
    const ds = batchesOf(S, itemId, wh).filter(b => !b.unknownExpiry).map(b => b.expiry).filter(Boolean).sort();
    return ds[0] || null;
  }
  /**
   * حالة طين A/B في مخزن: مجموعات كاملة، والطرف المحدِّد، وفائض كل طرف.
   * النسبة من components.qty لكل مجموعة، والوحدات قد تختلف (جردل/شوال/رول).
   */
  function abStatus(S, itemId, wh) {
    const item = itemById(S, itemId);
    if (!item || item.kind !== 'ab') throw new Error('هذا الصنف ليس طين A/B.');
    requireWarehouse(S, wh);
    const parts = aggregatedComponents(item).map((c, idx) => {
      const comp = itemById(S, c.itemId);
      const stock = available(S, c.itemId, wh);
      const sets = Math.floor((stock + 1e-9) / c.qty);
      return { part: (item.components.find(x => x.itemId === c.itemId) || {}).part || (idx === 0 ? 'A' : 'B'),
        itemId: c.itemId, name: comp ? comp.name : '?', unit: comp ? comp.unit : '',
        ratio: c.qty, stock, sets, surplus: stock - sets * c.qty };
    });
    const completeSets = Math.min(...parts.map(x => x.sets));
    for (const x of parts) x.surplus = x.stock - completeSets * x.ratio;
    const limiting = parts.filter(x => x.sets === completeSets);
    const imbalanced = parts.some(x => x.surplus > 0);
    const warning = imbalanced
      ? 'عدم توازن طين A/B: المجموعات الكاملة ' + completeSets + '، والطرف المحدِّد ' +
        limiting.map(x => x.part + ' («' + x.name + '»)').join(' و') +
        '. الفائض: ' + parts.filter(x => x.surplus > 0).map(x => x.part + ' ' + x.surplus + ' ' + x.unit).join('، ') +
        '. أكمل الطرف الناقص قبل صرف مجموعات إضافية.'
      : null;
    return { item, warehouseId: wh, parts, completeSets, limiting, imbalanced, warning };
  }
  /** تقرير كل أنظمة طين A/B في مخزن أو الكل، للشاشة والطباعة. */
  function abReport(S, warehouseId) {
    const whs = !warehouseId || warehouseId === 'all' ? S.warehouses : S.warehouses.filter(w => w.id === warehouseId);
    if (!whs.length) requireWarehouse(S, warehouseId);
    const rows = [];
    for (const item of S.items.filter(i => i.active && i.kind === 'ab'))
      for (const w of whs) rows.push({ ...abStatus(S, item.id, w.id), warehouse: w });
    return { rows, imbalanced: rows.filter(r => r.imbalanced).length,
      completeSets: rows.reduce((s, r) => s + r.completeSets, 0) };
  }
  function receiptTaken(S, wh, receipt, itemId, types) {
    const r = normalizeReceipt(receipt);
    return S.movements.some(m => types.some(t => m.type.startsWith(t)) && m.warehouseId === wh &&
      m.itemId === itemId && normalizeReceipt(m.receipt) === r && !m.cancelledBy &&
      m.status !== 'rejected' && m.status !== 'cancelled');
  }
  // وارد: supplier يدخل فورًا؛ return يخضع لاعتماد المدير (إلا داخليًا بعد الاعتماد)
  function receive(S, user, d) {
    const item = itemById(S, d.itemId);
    if (!item || !item.active) throw new Error('الصنف غير موجود أو معطّل. اختر صنفًا آخر من القائمة.');
    if (item.composite) throw new Error('الصنف المركب لا يُستلم مباشرة. استلم كل مكوّن على حدة.');
    requireWarehouse(S, d.warehouseId);
    const qty = requireQty(item, d.qty);
    requireExpiryDates(item, d.expiry || null, d.production || null);
    if (!d.receiptNo || !String(d.receiptNo).trim()) throw new Error('رقم إذن الاستلام مطلوب. اكتبه من الورقة التي جاءت مع المواد.');
    const receiptNo = normalizeReceipt(d.receiptNo);
    // إذن واحد لعدة أصناف مسموح؛ الممنوع تكرار نفس الصنف بنفس الإذن في نفس المخزن
    if (receiptTaken(S, d.warehouseId, receiptNo, d.itemId, d.approvedReturn ? ['in_'] : ['in_', 'req_return']))
      throw new Error('رقم إذن الاستلام «' + receiptNo + '» مسجل من قبل لهذا الصنف في هذا المخزن. تأكد أن المواد لم تُسجل مرتين، أو اكتب الرقم الصحيح. (نفس الإذن لأصناف أخرى مسموح.)');
    if (d.date) requireDate(d.date, 'الاستلام');
    if (d.type === 'return' && !d.approvedReturn) {
      const req = requestAdjust(S, user, { kind: 'return', itemId: d.itemId, warehouseId: d.warehouseId,
        qty, party: d.party || '', reason: d.reason || '', expiry: d.expiry || null,
        production: d.production || null, receiptNo });
      return { pending: true, request: req, movement: req,
        warning: 'هذا إرجاع من عميل: أُرسل طلبًا إلى المدير ولم يدخل الرصيد بعد. يدخل فقط بعد اعتماد المدير.' };
    }
    const warning = (item.hasExpiry && d.expiry && isExpired({ expiry: d.expiry }))
      ? 'تنبيه: هذا الاستلام منتهي الصلاحية (' + d.expiry + '). سيدخل مجمدًا لا يُصرف؛ راجع المورد أو المدير قبل قبوله.' : null;
    const batch = { id: uid('b'), itemId: d.itemId, warehouseId: d.warehouseId, qty,
      production: d.production || null, expiry: item.hasExpiry ? d.expiry : null,
      receivedAt: d.date || today(), source: d.type || 'supplier', party: d.party || '' };
    S.batches.push(batch);
    const mv = { id: uid('m'), date: batch.receivedAt, type: 'in_' + (d.type || 'supplier'), itemId: d.itemId,
      warehouseId: d.warehouseId, qty, party: d.party || '', project: d.project || '',
      receipt: receiptNo, user: user.name, warning,
      batches: [{ batchId: batch.id, qty, expiry: batch.expiry }] };
    S.movements.push(mv); audit(S, user, 'وارد ' + (d.type || 'supplier'), item.name + ' ×' + qty);
    return { batch, movement: mv, warning };
  }
  function fefoPlan(S, itemId, wh, qty) {
    if (!isFinite(+qty) || !(+qty > 0)) throw new Error('الكمية غير صحيحة. اكتب رقمًا أكبر من صفر.');
    const sorted = batchesOf(S, itemId, wh).filter(b => !isExpired(b))
      .sort((a, b) => (a.unknownExpiry ? '9998' : a.expiry || '9999').localeCompare(b.unknownExpiry ? '9998' : b.expiry || '9999') ||
        String(a.receivedAt).localeCompare(String(b.receivedAt)));
    let need = +qty; const plan = [];
    for (const b of sorted) {
      if (need <= 0) break;
      const take = Math.min(need, b.qty);
      plan.push({ batchId: b.id, qty: take, expiry: b.unknownExpiry ? null : b.expiry }); need -= take;
    }
    if (need > 0) throw new Error('الكمية أكبر من الرصيد المتاح (ينقص ' + need + '). لا يسمح النظام برصيد سالب؛ قلّل الكمية أو اختر مخزنًا آخر.');
    return plan;
  }
  function applyPlan(S, plan) {
    // تحقق كامل قبل أي خصم: لا دفعة سالبة أبدًا
    const totals = new Map();
    for (const p of plan) totals.set(p.batchId, (totals.get(p.batchId) || 0) + p.qty);
    for (const [id, q] of totals) {
      const b = S.batches.find(x => x.id === id);
      if (!b || b.qty < q) throw new Error('الكمية أكبر من رصيد إحدى الدفعات. حدّث الصفحة وراجع الرصيد ثم حاول مرة أخرى.');
    }
    for (const [id, q] of totals) S.batches.find(x => x.id === id).qty -= q;
  }
  function issue(S, user, d) {
    const item = itemById(S, d.itemId);
    if (!item || !item.active) throw new Error('الصنف غير موجود أو معطّل. اختر صنفًا آخر من القائمة.');
    requireWarehouse(S, d.warehouseId);
    const qty = requireQty(item, d.qty);
    if (d.date) requireDate(d.date, 'الصرف');
    let receipt = null;
    if (d.receiptNo && String(d.receiptNo).trim()) {
      receipt = normalizeReceipt(d.receiptNo);
      if (S.movements.some(m => m.type.startsWith('out_') && m.warehouseId === d.warehouseId &&
          normalizeReceipt(m.receipt) === receipt && !m.cancelledBy))
        throw new Error('رقم إيصال الصرف اليدوي «' + receipt + '» مستخدم من قبل في هذا المخزن. اكتب الرقم الصحيح من الإيصال.');
    }
    let plans = [];
    if (item.kind === 'ab' && qty > abStatus(S, item.id, d.warehouseId).completeSets) {
      const st = abStatus(S, item.id, d.warehouseId);
      throw new Error('لا توجد مجموعات طين A/B كاملة كافية: المتاح ' + st.completeSets +
        ' مجموعة، والطرف المحدِّد ' + st.limiting.map(x => x.part + ' («' + x.name + '» ' + x.stock + ' ' + x.unit + ')').join(' و') +
        '. أكمل الطرف الناقص أو قلّل الكمية؛ لا يسمح النظام برصيد سالب.');
    }
    if (item.composite) {
      const comps = normalizeComponents(S, item.components); // تجميع المكرر قبل FEFO
      for (const c of comps)
        plans.push({ itemId: c.itemId, plan: fefoPlan(S, c.itemId, d.warehouseId, c.qty * qty) });
    } else {
      plans.push({ itemId: d.itemId, plan: fefoPlan(S, d.itemId, d.warehouseId, qty) });
    }
    for (const p of plans) applyPlan(S, p.plan);
    const mv = { id: uid('m'), date: d.date || today(), type: 'out_' + (d.type || 'sale'),
      itemId: d.itemId, warehouseId: d.warehouseId, qty, party: d.party || '',
      project: d.project || '', receipt: receipt || nextReceipt(S, d.warehouseId),
      user: user.name, composite: !!item.composite, batches: plans.flatMap(p => p.plan.map(x => ({ ...x, itemId: p.itemId }))) };
    S.movements.push(mv); audit(S, user, 'منصرف ' + (d.type || 'sale'), item.name + ' ×' + qty);
    return mv;
  }
  function transfer(S, user, d) {
    if (d.from === d.to) throw new Error('مخزن المصدر ومخزن الوجهة واحد. اختر مخزن وجهة مختلفًا.');
    requireWarehouse(S, d.from); requireWarehouse(S, d.to);
    const item = itemById(S, d.itemId);
    if (!item || !item.active) throw new Error('الصنف غير موجود أو معطّل. اختر صنفًا آخر من القائمة.');
    if (item.composite) throw new Error('الصنف المركب لا يُحوَّل مباشرة. حوّل كل مكوّن على حدة.');
    const qty = requireQty(item, d.qty);
    const plan = fefoPlan(S, d.itemId, d.from, qty);
    applyPlan(S, plan);
    for (const p of plan) {
      const src = S.batches.find(b => b.id === p.batchId);
      S.batches.push({ id: uid('b'), itemId: d.itemId, warehouseId: d.to, qty: p.qty,
        production: src.production, expiry: src.expiry, unknownExpiry: !!src.unknownExpiry,
        receivedAt: today(), source: 'transfer', party: d.from });
    }
    const mv = { id: uid('m'), date: today(), type: 'transfer', itemId: d.itemId, warehouseId: d.from,
      toWarehouseId: d.to, qty, party: '', project: '', receipt: nextReceipt(S, d.from),
      user: user.name, batches: plan };
    S.movements.push(mv); audit(S, user, 'تحويل', item.name + ' ×' + qty); return mv;
  }
  function requestAdjust(S, user, d) { // kind: return|damaged
    if (!['return', 'damaged'].includes(d.kind)) throw new Error('نوع الطلب غير معروف.');
    const item = itemById(S, d.itemId);
    if (!item || !item.active) throw new Error('الصنف غير موجود أو معطّل. اختر صنفًا آخر من القائمة.');
    if (item.composite) throw new Error('الصنف المركب لا يُرجع ولا يُتلف مباشرة. عالج كل مكوّن على حدة.');
    requireWarehouse(S, d.warehouseId);
    const qty = requireQty(item, d.qty);
    if (d.kind === 'return') requireExpiryDates(item, d.expiry || null, d.production || null);
    else if (d.expiry && !validDate(d.expiry)) throw new Error('تاريخ الصلاحية غير صحيح. اختره من التقويم.');
    const receipt = d.receiptNo ? normalizeReceipt(d.receiptNo) : '';
    if (receipt && receiptTaken(S, d.warehouseId, receipt, d.itemId, ['in_', 'req_return']))
      throw new Error('رقم إذن الاستلام «' + receipt + '» مسجل من قبل لهذا الصنف في هذا المخزن.');
    const req = { id: uid('r'), date: today(), type: 'req_' + d.kind, status: 'pending',
      itemId: d.itemId, warehouseId: d.warehouseId, qty, party: d.party || '',
      reason: d.reason || '', expiry: d.expiry || null, production: d.production || null,
      receipt, user: user.name, batches: [],
      warning: (d.kind === 'return' && d.expiry && isExpired({ expiry: d.expiry }))
        ? 'تنبيه: صلاحية هذا المرتجع منتهية (' + d.expiry + '). عند الاعتماد سيدخل مجمدًا لا يُصرف، ويحتاج قرارًا من المدير (إتلاف أو إرجاع للمورد).' : null };
    S.movements.push(req); audit(S, user, 'طلب ' + d.kind, req.id); return req;
  }
  function approveAdjust(S, admin, reqId, approve, opts) {
    assertAdmin(admin, 'الاعتماد');
    const req = S.movements.find(m => m.id === reqId);
    if (!req || req.status !== 'pending') throw new Error('هذا الطلب غير موجود أو عولج من قبل. حدّث الصفحة لترى الحالة الحالية.');
    if (!approve) { req.status = 'rejected'; audit(S, admin, 'رفض طلب', reqId); return req; }
    if (req.type === 'req_return' && req.warning && !(opts && opts.force))
      throw new Error(req.warning + ' إن كنت متأكدًا فأكّد الاعتماد مرة أخرى.');
    if (req.type === 'req_return') {
      const r = receive(S, admin, { itemId: req.itemId, warehouseId: req.warehouseId, qty: req.qty,
        type: 'return', party: req.party, expiry: req.expiry, production: req.production,
        receiptNo: req.receipt || nextReceipt(S, req.warehouseId), approvedReturn: true });
      req.batches = r.movement.batches;
      req.linkedMovementId = r.movement.id;
      r.movement.requestId = req.id;
    } else {
      const sorted = batchesOf(S, req.itemId, req.warehouseId)
        .sort((a, b) => (a.unknownExpiry ? '9998' : a.expiry || '9999').localeCompare(b.unknownExpiry ? '9998' : b.expiry || '9999'));
      let need = req.qty; const plan = [];
      for (const b of sorted) { if (need <= 0) break; const t = Math.min(need, b.qty); plan.push({ batchId: b.id, qty: t, expiry: b.unknownExpiry ? null : b.expiry }); need -= t; }
      if (need > 0) throw new Error('كمية التالف أكبر من الرصيد الموجود. راجع الرقم أو أعد العدّ.');
      applyPlan(S, plan); req.batches = plan;
    }
    req.status = 'approved'; req.approvedBy = admin.name;
    audit(S, admin, 'اعتماد ' + req.type, reqId); return req;
  }
  function countNumber(item, value, label) {
    if (value === '' || value == null || (typeof value === 'string' && !value.trim()))
      throw new Error('عدد «' + label + '» للصنف «' + item.name + '» فارغ. اكتب العدد الذي عددته، ولو كان صفرًا اكتب 0.');
    const n = +value;
    if (!isFinite(n)) throw new Error('عدد «' + label + '» للصنف «' + item.name + '» غير صحيح. اكتب رقمًا منتهيًا.');
    if (n < 0) throw new Error('أعداد الجرد لا تكون سالبة. راجع أرقام «' + item.name + '».');
    if (!DECIMAL_UNITS.includes(item.unit) && !Number.isInteger(n))
      throw new Error('وحدة «' + item.unit + '» للصنف «' + item.name + '» تُعدّ كاملة بلا كسور. اكتب عددًا صحيحًا.');
    return n;
  }
  function createCount(S, user, wh, lines, keeperName) {
    requireWarehouse(S, wh);
    const keeper = String(keeperName || '').trim();
    if (!keeper) throw new Error('اسم أمين المخزن مطلوب للجرد. اكتبه قبل حفظ الجرد؛ سيُحفظ معه ويُحمَّل العجز عليه.');
    if (!Array.isArray(lines) || !lines.length)
      throw new Error('الجرد فارغ. عدّ صنفًا واحدًا على الأقل واكتب عدده.');
    if (S.counts.some(c => c.warehouseId === wh && c.status === 'draft'))
      throw new Error('يوجد جرد مسودة لم يُعتمد بعد لهذا المخزن. اعتمده أو ألغِه أولًا حتى لا تتداخل مسودتان.');
    const seen = new Set();
    const built = lines.map(l => {
      const it = l && itemById(S, l.itemId);
      if (!it) throw new Error('في الجرد صنف غير موجود. حدّث الصفحة وحاول مرة أخرى.');
      if (seen.has(l.itemId)) throw new Error('الصنف «' + it.name + '» مكرر في سطور الجرد. اترك سطرًا واحدًا له واجمع العدد فيه.');
      seen.add(l.itemId);
      if (it.composite) throw new Error('الصنف المركب «' + it.name + '» لا يُجرد مباشرة؛ اجرُد مكوّناته.');
      const actual = countNumber(it, l.actual, 'الفعلي');
      const damaged = countNumber(it, l.damaged == null ? 0 : l.damaged, 'التالف');
      if (damaged > actual)
        throw new Error('التالف في «' + it.name + '» أكبر من العدد الفعلي. التالف جزء من الفعلي، فراجع الرقمين.');
      const system = balance(S, l.itemId, wh);
      const net = actual - damaged;
      return { itemId: l.itemId, system, actual, damaged, net, diff: net - system,
        charged: Math.max(0, system - actual), surplus: Math.max(0, actual - system) };
    });
    const count = { id: uid('c'), date: today(), createdAt: new Date().toISOString(),
      warehouseId: wh, status: 'draft', by: user.name, keeper, lines: built };
    S.counts.push(count); audit(S, user, 'إنشاء جرد', wh + ' — أمين: ' + keeper); return count;
  }
  function cancelCount(S, admin, countId) {
    assertAdmin(admin, 'إلغاء الجرد');
    const count = S.counts.find(c => c.id === countId);
    if (!count || count.status !== 'draft') throw new Error('هذا الجرد غير موجود أو ليس مسودة.');
    count.status = 'cancelled'; audit(S, admin, 'إلغاء جرد مسودة', countId); return count;
  }
  function approveCount(S, admin, countId, keeperName, opts) {
    assertAdmin(admin, 'اعتماد الجرد');
    const count = S.counts.find(c => c.id === countId);
    if (!count || count.status !== 'draft') throw new Error('هذا الجرد غير موجود أو اعتُمد من قبل. حدّث الصفحة لترى الحالة الحالية.');
    const keeper = String(count.keeper || keeperName || '').trim();
    if (!keeper) throw new Error('اسم أمين المخزن مطلوب لاعتماد الجرد. اكتبه أولًا؛ سيُحمَّل العجز عليه.');
    // منع اعتماد مسودة قديمة بعد اعتماد جرد أحدث لنفس المخزن
    const stale = S.counts.some(c => c.id !== count.id && c.warehouseId === count.warehouseId &&
      c.status === 'approved' && c.approvedAt && count.createdAt && c.approvedAt >= count.createdAt);
    if (stale) throw new Error('اعتُمد جرد أحدث لهذا المخزن بعد إنشاء هذه المسودة، فهي قديمة. ألغِها واعمل جردًا جديدًا بالأعداد الحالية.');
    // إعادة حساب عند تغير الرصيد منذ المسودة: تحذير ثم تأكيد صريح
    const changed = count.lines.filter(l => balance(S, l.itemId, count.warehouseId) !== l.system);
    if (changed.length && !(opts && opts.force))
      throw new Error('تغيّر رصيد ' + changed.length + ' صنف منذ إنشاء الجرد (' +
        changed.map(l => (itemById(S, l.itemId) || {}).name + ': كان ' + l.system + ' وصار ' + balance(S, l.itemId, count.warehouseId)).join('، ') +
        '). إن اعتمدت الآن سنعيد حساب الفرق على الرصيد الحالي ليصبح الرصيد هو الصافي المعدود. أكّد الاعتماد مرة أخرى إن كان هذا مقصودًا.');
    for (const l of count.lines) {
      const item = itemById(S, l.itemId);
      const systemNow = balance(S, l.itemId, count.warehouseId);
      l.systemAtApproval = systemNow;
      l.diff = l.net - systemNow;
      l.charged = Math.max(0, systemNow - l.actual); // العجز المفقود فقط، لا التالف
      l.surplus = Math.max(0, l.actual - systemNow);
      if (l.diff < 0) {
        let need = -l.diff;
        const sorted = batchesOf(S, l.itemId, count.warehouseId)
          .sort((a, b) => (a.unknownExpiry ? '9998' : a.expiry || '9999').localeCompare(b.unknownExpiry ? '9998' : b.expiry || '9999'));
        const plan = [];
        for (const b of sorted) { if (need <= 0) break; const t = Math.min(need, b.qty); plan.push({ batchId: b.id, qty: t }); need -= t; }
        if (need > 0) throw new Error('رصيد «' + item.name + '» لا يكفي لتسوية الجرد. أعد العدّ أو اعمل جردًا جديدًا.');
        applyPlan(S, plan);
      } else if (l.diff > 0) {
        // زيادة بصلاحية غير معروفة معلّمة صراحة، لا تاريخ 2099 صامت
        S.batches.push({ id: uid('b'), itemId: l.itemId, warehouseId: count.warehouseId, qty: l.diff,
          production: null, expiry: null, unknownExpiry: !!item.hasExpiry,
          receivedAt: today(), source: 'count_surplus', party: 'تسوية جرد' });
      }
      if (l.diff !== 0 || l.damaged > 0)
        S.movements.push({ id: uid('m'), date: today(), type: 'count_adjust', itemId: l.itemId,
          warehouseId: count.warehouseId, qty: l.diff, party: keeper, project: '',
          receipt: nextReceipt(S, count.warehouseId), user: admin.name, batches: [],
          note: 'جرد: نظام ' + systemNow + ' فعلي ' + l.actual + ' تالف ' + l.damaged + ' صافي ' + l.net +
            (l.damaged > 0 ? ' — التالف منفصل ولا يُحمَّل على الأمين' : '') +
            (l.charged > 0 ? ' — العجز المفقود (' + l.charged + ') محمّل على أمين المخزن: ' + keeper : ' — لا عجز محمّل على أمين المخزن: ' + keeper) +
            (l.diff > 0 && item.hasExpiry ? ' — الزيادة دخلت بصلاحية غير معروفة معلّمة، حدّد تاريخها من الإعداد الأولي' : '') });
    }
    count.status = 'approved'; count.keeper = keeper; count.approvedBy = admin.name;
    count.approvedAt = new Date().toISOString();
    if (changed.length) count.recalculated = true;
    audit(S, admin, 'اعتماد جرد', countId + ' — أمين: ' + keeper); return count;
  }
  function cancelMovement(S, user, mvId, reason) {
    assertAdmin(user, 'الإلغاء والتصحيح');
    const mv = S.movements.find(m => m.id === mvId);
    if (!mv) throw new Error('الحركة غير موجودة. حدّث الصفحة وحاول مرة أخرى.');
    if (mv.type === 'correction') throw new Error('حركة التصحيح لا تُلغى. إن أخطأت فيها فاطلب من المدير تسوية جديدة.');
    if (mv.cancelledBy) throw new Error('هذه الحركة ملغاة من قبل بحركة تصحيح. لا حاجة لإلغائها مرة أخرى.');
    if (mv.type === 'count_adjust') throw new Error('تسوية الجرد لا تُلغى من هنا. اطلب من المدير جردًا تصحيحيًا.');
    // مرتجع معتمد = طلب + حركة دخول مرتبطة: معاملة واحدة تخصم مرة واحدة وتزامن الحالتين
    // توافق مع مرتجعات معتمدة قديمة بلا رابط صريح: طابِق بالدفعات/البيانات
    const sameBatches = (a, b) => (a.batches || []).length && (a.batches || []).every(p =>
      (b.batches || []).some(q => q.batchId === p.batchId && q.qty === p.qty));
    const linkedReq = mv.type === 'in_return'
      ? S.movements.find(m => m.type === 'req_return' && m.status === 'approved' &&
          (mv.requestId ? m.id === mv.requestId : sameBatches(m, mv))) : null;
    const linkedIn = mv.type === 'req_return' && mv.status === 'approved'
      ? S.movements.find(m => m.type === 'in_return' && !m.cancelledBy &&
          (mv.linkedMovementId ? m.id === mv.linkedMovementId : sameBatches(mv, m))) : null;
    const inMv = mv.type.startsWith('in_') ? mv : linkedIn;
    if (mv.status === 'pending') {
      mv.status = 'cancelled';
      const c0 = { id: uid('m'), date: today(), type: 'correction', itemId: mv.itemId,
        warehouseId: mv.warehouseId, qty: mv.qty, party: mv.party, project: mv.project,
        receipt: nextReceipt(S, mv.warehouseId), user: user.name, batches: [],
        originalId: mv.id, originalType: mv.type, originalStatus: mv.status, note: 'إلغاء طلب معلق' + (reason ? ': ' + reason : '') };
      S.movements.push(c0); mv.cancelledBy = c0.id;
      audit(S, user, 'إلغاء طلب', mv.id); return c0;
    }
    if (mv.status === 'rejected' || mv.status === 'cancelled')
      throw new Error('هذه الحركة غير منفذة أصلًا، فلا شيء يُلغى.');
    if (inMv) { // إلغاء وارد (أو مرتجع معتمد عبر أيٍّ من طرفيه): خصم من دفعاته مرة واحدة
      if (inMv.cancelledBy) throw new Error('هذه الحركة ملغاة من قبل بحركة تصحيح.');
      for (const p of inMv.batches || []) {
        const b = S.batches.find(x => x.id === p.batchId);
        if (!b || b.qty < p.qty)
          throw new Error('لا يمكن إلغاء هذا الاستلام لأن جزءًا من الكمية صُرف بالفعل. سجّل صرفًا أو تسوية بدل الإلغاء.');
      }
      for (const p of inMv.batches || []) S.batches.find(x => x.id === p.batchId).qty -= p.qty;
    } else if (mv.type.startsWith('out_') || mv.type === 'req_damaged') {
      for (const p of mv.batches || []) {
        const b = S.batches.find(x => x.id === p.batchId);
        if (b) b.qty += p.qty;
        else S.batches.push({ id: uid('b'), itemId: p.itemId || mv.itemId, warehouseId: mv.warehouseId,
          qty: p.qty, production: null, expiry: p.expiry || null, receivedAt: today(),
          source: 'correction', party: 'إلغاء حركة' });
      }
    } else if (mv.type === 'transfer') {
      let need = mv.qty;
      const dest = batchesOf(S, mv.itemId, mv.toWarehouseId)
        .sort((a, b) => (a.unknownExpiry ? '9998' : a.expiry || '9999').localeCompare(b.unknownExpiry ? '9998' : b.expiry || '9999'));
      if (dest.reduce((s2, b) => s2 + b.qty, 0) < need)
        throw new Error('لا يمكن إلغاء التحويل لأن جزءًا من الكمية صُرف من مخزن الوجهة.');
      const back = [];
      for (const b of dest) { if (need <= 0) break; const t = Math.min(need, b.qty);
        b.qty -= t; need -= t; back.push({ qty: t, expiry: b.expiry, production: b.production, unknownExpiry: b.unknownExpiry }); }
      for (const p of back) S.batches.push({ id: uid('b'), itemId: mv.itemId, warehouseId: mv.warehouseId,
        qty: p.qty, production: p.production, expiry: p.expiry, unknownExpiry: !!p.unknownExpiry,
        receivedAt: today(), source: 'correction', party: 'إلغاء تحويل' });
    } else throw new Error('نوع هذه الحركة لا يقبل الإلغاء من هنا. اطلب من المدير تسوية.');
    const c = { id: uid('m'), date: today(), type: 'correction', itemId: mv.itemId,
      warehouseId: mv.warehouseId, qty: mv.qty, party: mv.party, project: mv.project,
      receipt: nextReceipt(S, mv.warehouseId), user: user.name, batches: (inMv || mv).batches || [],
      // أصل التصحيح هو حركة الدخول المرتبطة إن وجدت، لأنها ما يصل الخادم فعلًا
      originalId: inMv ? inMv.id : mv.id, originalType: mv.type, originalStatus: mv.status || 'applied', note: 'تصحيح/إلغاء للحركة ' + (mv.receipt || mv.id) + (reason ? ': ' + reason : '') };
    S.movements.push(c);
    mv.cancelledBy = c.id;
    if (linkedReq && linkedReq.id !== mv.id) { linkedReq.cancelledBy = c.id; linkedReq.status = 'cancelled'; }
    if (linkedIn && linkedIn.id !== mv.id) linkedIn.cancelledBy = c.id;
    if (mv.type.startsWith('req_')) mv.status = 'cancelled';
    audit(S, user, 'تصحيح/إلغاء حركة', mv.id); return c;
  }
  function lastUndoable(S) {
    return [...S.movements].reverse().find(m => m.type !== 'correction' && !m.cancelledBy &&
      m.type !== 'count_adjust' && m.status !== 'rejected' && m.status !== 'cancelled') || null;
  }
  function undoLast(S, user) {
    assertAdmin(user, 'التراجع');
    const mv = lastUndoable(S);
    if (!mv) throw new Error('لا توجد عملية أخيرة يمكن التراجع عنها.');
    return cancelMovement(S, user, mv.id, 'تراجع عن آخر عملية');
  }
  function setOpeningExpiry(S, user, batchId, expiry, production) {
    assertAdmin(user, 'ضبط الرصيد الافتتاحي');
    const b = S.batches.find(x => x.id === batchId);
    if (!b) throw new Error('الدفعة غير موجودة. حدّث الصفحة وحاول مرة أخرى.');
    if (!expiry) throw new Error('اكتب تاريخ انتهاء الصلاحية كما هو على العبوة.');
    requireExpiryDates({ hasExpiry: true }, expiry, production || null);
    b.expiry = expiry; b.production = production || b.production || null;
    b.unknownExpiry = false;
    audit(S, user, 'ضبط صلاحية رصيد افتتاحي', batchId + ' حتى ' + expiry);
    return b;
  }

  /**
   * إحصاء الرئيسية (تعريف واحد ملزم للواجهة والاختبارات):
   * - «صنف مفرد» = صنف فعّال غير مركّب (المركّب/طين A/B لا يُعدّ هنا حتى لا يُحسب مرتين).
   * - «متوفر» = صنف مفرد كميته القابلة للصرف > 0 في مخزن واحد على الأقل
   *   (المنتهية مجمدة فلا تدخل؛ مجهولة الصلاحية قابلة للصرف فتدخل وتُعدّ أيضًا في مجهولها).
   * - «نافد» = صنف مفرد لا كمية قابلة للصرف له في أي مخزن.
   * - «مجهول الصلاحية» = دفعات كميتها > 0 وعليها unknownExpiry، في المخزنين،
   *   وهو نفس عدد تنبيه الإعداد الأولي (لا عددان مختلفان لشيء واحد).
   * الأعداد أصناف/دفعات لا كميات، حتى لا تُجمع وحدات مختلفة.
   */
  function homeStats(S) {
    const singular = S.items.filter(i => i.active && !i.composite);
    const perWarehouse = S.warehouses.map(w => {
      const avail = singular.filter(i => available(S, i.id, w.id) > 0).length;
      const unknownBatches = S.batches.filter(b => b.qty > 0 && b.unknownExpiry && b.warehouseId === w.id);
      return { warehouse: w, availableItems: avail, outItems: singular.length - avail,
        unknownBatches: unknownBatches.length,
        unknownItems: new Set(unknownBatches.map(b => b.itemId)).size };
    });
    const availableItems = singular.filter(i =>
      S.warehouses.some(w => available(S, i.id, w.id) > 0)).length;
    const unknownBatches = S.batches.filter(b => b.qty > 0 && b.unknownExpiry);
    return { singularItems: singular.length, availableItems,
      outItems: singular.length - availableItems,
      unknownBatches: unknownBatches.length,
      unknownItems: new Set(unknownBatches.map(b => b.itemId)).size,
      perWarehouse };
  }
  function alerts(S) {
    const out = { low: [], expiring: [], expired: [], negative: [], unknownExpiry: [], abImbalanced: [] };
    const limit = new Date(Date.now() + S.settings.alertDays * 864e5).toISOString().slice(0, 10);
    for (const item of S.items.filter(i => i.active && !i.composite))
      for (const w of S.warehouses) {
        const bal = balance(S, item.id, w.id);
        if (item.min > 0 && bal <= item.min) out.low.push({ item, warehouse: w, balance: bal });
      }
    for (const b of S.batches) {
      const row = { item: itemById(S, b.itemId), warehouse: S.warehouses.find(w => w.id === b.warehouseId), batch: b };
      if (b.qty < 0) out.negative.push(row);
      if (b.qty > 0 && b.unknownExpiry) out.unknownExpiry.push(row);
      if (b.qty > 0 && b.expiry && !b.unknownExpiry) {
        if (isExpired(b)) out.expired.push(row);
        else if (b.expiry <= limit) out.expiring.push(row);
      }
    }
    for (const r of abReport(S).rows) {
      if (r.imbalanced) out.abImbalanced.push(r);
      if (r.item.min > 0 && r.completeSets <= r.item.min)
        out.low.push({ item: r.item, warehouse: r.warehouse, balance: r.completeSets });
    }
    return out;
  }
  /**
   * تقرير الصلاحية والانتهاء بترتيب «اصرف أولًا» (الأقرب انتهاءً أولًا).
   * النسب من عدد الدفعات لا من الكميات، حتى لا تُجمع وحدات مختلفة.
   * @param {object} S الحالة
   * @param {{warehouseId?:string, period?:string, onDate?:string}} [opts]
   *   warehouseId: ‏'all' أو معرف مخزن؛ period: ‏'all'|'expired'|'d30'|'d60'|'d90'|'over90'|'unknown'
   * @returns {{rows:Array, buckets:object, total:number, known:number, unknown:number,
   *   expired:number, dueSoon:number, itemCount:number, warehouseId:string, period:string}}
   */
  function expiryReport(S, opts) {
    const o = opts || {};
    const warehouseId = o.warehouseId || 'all';
    const period = o.period || 'all';
    const onDate = o.onDate || today();
    const bucketKeys = ['expired', 'd30', 'd60', 'd90', 'over90', 'unknown'];
    if (warehouseId !== 'all') requireWarehouse(S, warehouseId);
    if (period !== 'all' && !bucketKeys.includes(period))
      throw new Error('فترة الصلاحية غير صحيحة. اختر فترة من القائمة ثم حاول مرة أخرى.');
    if (!validDate(onDate))
      throw new Error('تاريخ التقرير غير صحيح. حدّث الصفحة ثم حاول مرة أخرى.');
    const dayMs = 864e5;
    const base = Date.parse(onDate + 'T00:00:00Z');
    const allRows = S.batches
      .filter(b => b.qty > 0 && (warehouseId === 'all' || b.warehouseId === warehouseId))
      .map(batch => {
        const item = itemById(S, batch.itemId);
        const warehouse = S.warehouses.find(w => w.id === batch.warehouseId);
        if (!item || !item.active || item.composite || !item.hasExpiry || !warehouse) return null;
        const unknown = !!batch.unknownExpiry || !batch.expiry || batch.expiry === '2099-12-31';
        const days = unknown ? null : Math.round((Date.parse(batch.expiry + 'T00:00:00Z') - base) / dayMs);
        const bucket = unknown ? 'unknown'
          : days < 0 ? 'expired'
          : days <= 30 ? 'd30'
          : days <= 60 ? 'd60'
          : days <= 90 ? 'd90' : 'over90';
        return { batch, item, warehouse, days, bucket,
          expiry: unknown ? null : batch.expiry,
          canIssue: bucket !== 'expired' };
      })
      .filter(Boolean)
      .sort((a, b) => {
        const rank = r => r.bucket === 'expired' ? 0 : r.bucket === 'unknown' ? 2 : 1;
        return rank(a) - rank(b) ||
          String(a.expiry || '9999-12-31').localeCompare(String(b.expiry || '9999-12-31')) ||
          String(a.batch.receivedAt || '').localeCompare(String(b.batch.receivedAt || '')) ||
          a.item.name.localeCompare(b.item.name);
      });
    const total = allRows.length;
    const buckets = {};
    for (const key of bucketKeys) {
      const rows = allRows.filter(r => r.bucket === key);
      buckets[key] = { count: rows.length,
        items: new Set(rows.map(r => r.item.id)).size,
        percent: total ? Math.round(rows.length * 1000 / total) / 10 : 0 };
    }
    const rows = period === 'all' ? allRows : allRows.filter(r => r.bucket === period);
    let issueRank = 0;
    for (const r of rows) r.issueRank = r.canIssue && r.bucket !== 'unknown' ? ++issueRank : null;
    return { rows, buckets, total,
      known: total - buckets.unknown.count,
      unknown: buckets.unknown.count,
      expired: buckets.expired.count,
      dueSoon: buckets.d30.count + buckets.d60.count + buckets.d90.count,
      itemCount: new Set(allRows.map(r => r.item.id)).size,
      warehouseId, period, onDate };
  }
  /**
   * نطاق تاريخ لاختيارات الطباعة.
   * الماضي للحركات/الجرد/وارد ومنصرف الرصيد، والمستقبل لانتهاء الصلاحية.
   * @param {'all'|'today'|'week'|'month'|'quarter'|'custom'} period
   * @param {string} [from] بداية الفترة المخصصة
   * @param {string} [to] نهاية الفترة المخصصة
   * @param {string} [onDate] تاريخ اليوم المرجعي
   * @param {'past'|'future'} [direction]
   * @returns {{period:string, from:string|null, to:string|null}}
   */
  function dateRange(period, from, to, onDate, direction) {
    const p = period || 'all';
    const base = onDate || today();
    if (!validDate(base)) throw new Error('تاريخ اليوم غير صحيح. حدّث الصفحة ثم حاول مرة أخرى.');
    if (p === 'all') return { period: p, from: null, to: null };
    if (p === 'custom') {
      if (!validDate(from) || !validDate(to))
        throw new Error('اكتب تاريخ بداية الفترة وتاريخ نهايتها، ثم حاول مرة أخرى.');
      if (from > to)
        throw new Error('تاريخ بداية الفترة بعد تاريخ نهايتها. صحّح التاريخين ثم حاول مرة أخرى.');
      return { period: p, from, to };
    }
    const spans = { today: 0, week: 6, month: 29, quarter: 89 };
    if (!(p in spans))
      throw new Error('الفترة المختارة غير صحيحة. اختر فترة من القائمة ثم حاول مرة أخرى.');
    const shift = days => new Date(Date.parse(base + 'T00:00:00Z') + days * 864e5).toISOString().slice(0, 10);
    return direction === 'future'
      ? { period: p, from: base, to: shift(spans[p]) }
      : { period: p, from: shift(-spans[p]), to: base };
  }
  function searchSort(S, q, sortBy, dir, filter) {
    q = (q || '').trim().toLowerCase().replace(/\s+/g, ' ');
    let rows = S.items.filter(i => i.active).map(item => {
      const per = S.warehouses.map(w => ({ w, bal: balance(S, item.id, w.id),
        avail: item.composite ? balance(S, item.id, w.id) : available(S, item.id, w.id),
        expiry: nearestExpiry(S, item.id, w.id) }));
      const total = per.reduce((s, p) => s + p.bal, 0);
      const expiry = per.map(p => p.expiry).filter(Boolean).sort()[0] || null;
      const lastMv = S.movements.filter(m => m.itemId === item.id).map(m => m.date).sort().pop() || item.createdAt;
      return { item, per, total, expiry, lastMv };
    });
    if (q) rows = rows.filter(r => r.item.name.toLowerCase().includes(q) || (r.item.category || '').toLowerCase().includes(q));
    // فلترا المتوفر/النافد بنفس تعريف homeStats: صنف مفرد وكمية قابلة للصرف
    if (filter === 'available') rows = rows.filter(r => !r.item.composite && r.per.some(x => x.avail > 0));
    if (filter === 'out') rows = rows.filter(r => !r.item.composite && !r.per.some(x => x.avail > 0));
    if (filter === 'low') rows = rows.filter(r => r.item.min > 0 && r.total <= r.item.min);
    if (filter === 'expiring') { const lim = new Date(Date.now() + S.settings.alertDays * 864e5).toISOString().slice(0, 10);
      rows = rows.filter(r => r.expiry && r.expiry <= lim); }
    const key = { name: r => r.item.name.toLowerCase(), category: r => (r.item.category||'')+r.item.name.toLowerCase(), date: r => r.item.createdAt,
      expiry: r => r.expiry || '9999', qty: r => r.total, last: r => r.lastMv }[sortBy || 'name'];
    rows.sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * (dir === 'desc' ? -1 : 1); });
    return rows;
  }

  const api = { SCHEMA_VERSION, createState, validateState, migrateState, restoreState, addItem,
    deactivateItem, setItemMin, updateSettings, assertAdmin, transact, normalizeReceipt, validDate,
    receive, issue, transfer, requestAdjust, approveAdjust, createCount, approveCount, cancelCount,
    cancelMovement, undoLast, lastUndoable, setOpeningExpiry,
    balance, available, nearestExpiry, alerts, homeStats, abStatus, abReport, expiryReport, dateRange, searchSort, fefoPlan, isExpired, today, uid, verifyPin, hashPin };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Sudaroof = api;
})(typeof window !== 'undefined' ? window : globalThis);
