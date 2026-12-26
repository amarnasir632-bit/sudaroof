// سوداروف — منطق المخزون (يعمل في المتصفح وNode للاختبار)
(function (root) {
  'use strict';
  const SCHEMA_VERSION = 2;
  const uid = p => p + '_' + ((typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); }));
  const today = () => new Date().toISOString().slice(0, 10);
  const isExpired = (b, d) => b.expiry && b.expiry < (d || today());

  /**
   * ينشئ حالة نظام فارغة بمخزنين ومستخدمين (مدير/مستخدم).
   * @returns {Object} الحالة الابتدائية مع schemaVersion
   */
  function createState() {
    return {
      schemaVersion: SCHEMA_VERSION,
      warehouses: [{ id: 'w1', name: 'المخزن الرئيسي' }, { id: 'w2', name: 'مخزن الخرطوم' }],
      users: [
        { id: 'u1', name: 'المدير', role: 'admin', pin: '1234' },
        { id: 'u2', name: 'المستخدم', role: 'user', pin: '0000' }
      ],
      items: [], batches: [], movements: [], counts: [], audit: [],
      receipts: {}, settings: { alertDays: 90, setupDone: false }
    };
  }

  /**
   * يسجل إجراءً في سجل التدقيق الذي لا يحذف.
   * @param {Object} S الحالة @param {Object} user المنفذ @param {string} action الإجراء @param {string} detail التفاصيل
   */
  function audit(S, user, action, detail) {
    S.audit.push({ id: uid('a'), at: new Date().toISOString(), user: user ? user.name : '?', action, detail });
  }
  /**
   * يولد رقم إيصال متسلسلًا داخل المخزن.
   * @returns {string} رقم الإيصال
   */
  function nextReceipt(S, wh) {
    S.receipts[wh] = (S.receipts[wh] || 0) + 1;
    return wh.toUpperCase() + '-' + String(S.receipts[wh]).padStart(4, '0');
  }
  /**
   * يضيف صنفًا مع منع تكرار الاسم بعد تطبيع المسافات.
   * @throws عند غياب الاسم أو تكراره
   */
  function addItem(S, user, d) {
    if (!d.name || !d.name.trim()) throw new Error('اسم الصنف مطلوب. اكتبه كما هو على العبوة.');
    const norm = d.name.trim().toLowerCase().replace(/\s+/g, ' ');
    if (S.items.some(i => i.active && i.name.trim().toLowerCase().replace(/\s+/g, ' ') === norm))
      throw new Error('يوجد صنف بنفس الاسم من قبل. ابحث عنه في الرصيد بدل إضافته من جديد.');
    const item = { id: uid('i'), name: d.name.trim(), unit: d.unit || 'قطعة', category: d.category || '',
      min: +d.min || 0, hasExpiry: d.hasExpiry !== false, composite: !!d.composite,
      components: d.components || [], active: true, createdAt: today() };
    S.items.push(item); audit(S, user, 'إضافة صنف', item.name); return item;
  }
  const itemById = (S, id) => S.items.find(i => i.id === id);
  const DECIMAL_UNITS = ['متر', 'متر مربع', 'لتر', 'كيلوغرام', 'كجم'];
  function requireWarehouse(S, id) {
    if (!S.warehouses.some(w => w.id === id))
      throw new Error('المخزن المحدد غير موجود. اختر مخزنًا من القائمة ثم حاول مرة أخرى.');
  }
  function requireQty(item, qty) {
    const q = +qty;
    if (!isFinite(q) || !(q > 0))
      throw new Error('الكمية غير صحيحة. اكتب رقمًا أكبر من صفر.');
    if (item && !DECIMAL_UNITS.includes(item.unit) && !Number.isInteger(q))
      throw new Error('وحدة «' + item.unit + '» تُعدّ كاملة بلا كسور. اكتب عددًا صحيحًا مثل 5 لا 5.5.');
    return q;
  }
  function requireDate(d, label) {
    if (!d) return today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d)))
      throw new Error('تاريخ ' + label + ' غير صحيح. اختر التاريخ من التقويم.');
    const days = (Date.parse(today()) - Date.parse(d)) / 864e5;
    if (days > 366) throw new Error('تاريخ ' + label + ' قديم جدًا (أكثر من سنة). تأكد من التاريخ؛ إن كان صحيحًا فاطلب من المدير تسجيله.');
    if (days < -1) throw new Error('تاريخ ' + label + ' في المستقبل. اختر تاريخ اليوم أو تاريخًا سابقًا.');
    return d;
  }
  // التحقق من بنية البيانات وإصدارها (للتحميل والاستعادة)
  /**
   * يتحقق من بنية الحالة وإصدارها قبل الاستعادة أو التحميل.
   * @throws برسالة عربية عند التلف أو إصدار أحدث
   */
  function validateState(S) {
    const bad = m => { throw new Error('البيانات غير صالحة: ' + m); };
    if (!S || typeof S !== 'object' || Array.isArray(S)) bad('ليست كائن بيانات.');
    const v = S.schemaVersion == null ? 1 : S.schemaVersion;
    if (typeof v !== 'number' || v < 1) bad('رقم إصدار غير معروف.');
    if (v > SCHEMA_VERSION) bad('أُنشئت بإصدار أحدث (' + v + ') من هذا التطبيق (' + SCHEMA_VERSION + '). حدّث التطبيق أولًا.');
    for (const k of ['warehouses', 'users', 'items', 'batches', 'movements', 'counts', 'audit'])
      if (!Array.isArray(S[k])) bad('قسم «' + k + '» مفقود أو تالف.');
    if (!S.warehouses.length || !S.users.length) bad('لا مخازن أو لا مستخدمين.');
    if (!S.settings || typeof S.settings !== 'object') bad('الإعدادات مفقودة.');
    return true;
  }
  /**
   * يرقّي حالة قديمة إلى schemaVersion الحالي.
   * @returns {Object} الحالة بعد الترقية
   */
  function migrateState(S) {
    validateState(S);
    if (S.schemaVersion == null) S.schemaVersion = 1;
    if (S.schemaVersion < 2) {
      S.settings.setupDone = S.settings.setupDone || false;
      S.schemaVersion = 2;
    }
    if (!S.receipts || typeof S.receipts !== 'object') S.receipts = {};
    return S;
  }
  function batchesOf(S, itemId, wh) {
    return S.batches.filter(b => b.itemId === itemId && b.warehouseId === wh && b.qty > 0);
  }
  /**
   * الرصيد الكلي لصنف في مخزن (أو كل المخازن) شاملًا المنتهي؛ للمركب: أقل مكونات.
   * @returns {number}
   */
  function balance(S, itemId, wh) {
    const item = itemById(S, itemId);
    if (item && item.composite) {
      if (!item.components.length) return 0;
      return Math.min(...item.components.map(c => Math.floor(available(S, c.itemId, wh) / c.qty)));
    }
    return batchesOf(S, itemId, wh).reduce((s, b) => s + b.qty, 0);
  }
  /**
   * الرصيد المتاح للصرف: غير المنتهي فقط.
   * @returns {number}
   */
  function available(S, itemId, wh) { // غير المنتهي فقط
    return batchesOf(S, itemId, wh).filter(b => !isExpired(b)).reduce((s, b) => s + b.qty, 0);
  }
  /**
   * أقرب تاريخ انتهاء لدفعة موجبة غير مجهولة الصلاحية.
   * @returns {string|null}
   */
  function nearestExpiry(S, itemId, wh) {
    const ds = batchesOf(S, itemId, wh).map(b => b.expiry).filter(Boolean).sort();
    return ds[0] || null;
  }
  // وارد: ينشئ دفعة. type: supplier|return|transfer
  /**
   * استلام وارد (مورد/مرتجع/تحويل وارد) بإذن استلام إلزامي وصلاحية عند الحاجة؛ ينشئ دفعة.
   * @throws عند تكرار الإذن أو نقص البيانات
   */
  function receive(S, user, d) {
    const item = itemById(S, d.itemId);
    if (!item || !item.active) throw new Error('الصنف غير موجود أو معطّل. اختر صنفًا آخر من القائمة.');
    if (item.composite) throw new Error('الصنف المركب لا يُستلم مباشرة. استلم كل مكوّن على حدة.');
    requireWarehouse(S, d.warehouseId);
    d.qty = requireQty(item, d.qty);
    if (item.hasExpiry && !d.expiry) throw new Error('تاريخ انتهاء الصلاحية مطلوب لهذا الصنف. اكتبه كما هو على العبوة.');
    if (d.production && d.expiry && d.expiry <= d.production) throw new Error('تاريخ الانتهاء قبل تاريخ الإنتاج. راجع التاريخين على العبوة وصحّحهما.');
    if (!d.receiptNo || !String(d.receiptNo).trim()) throw new Error('رقم إذن الاستلام مطلوب. اكتبه من الورقة التي جاءت مع المواد.');
    d.receiptNo = String(d.receiptNo).trim();
    if (S.movements.some(m => m.type && m.type.startsWith('in_') && m.warehouseId === d.warehouseId &&
        String(m.receipt).trim() === d.receiptNo && !m.cancelledBy))
      throw new Error('رقم إذن الاستلام «' + d.receiptNo + '» مسجل من قبل في هذا المخزن. تأكد أن المواد لم تُسجل مرتين، أو اكتب الرقم الصحيح.');
    if (d.date) requireDate(d.date, 'الاستلام');
    const batch = { id: uid('b'), itemId: d.itemId, warehouseId: d.warehouseId, qty: +d.qty,
      production: d.production || null, expiry: item.hasExpiry ? d.expiry : null,
      receivedAt: d.date || today(), source: d.type, party: d.party || '' };
    S.batches.push(batch);
    const mv = { id: uid('m'), date: batch.receivedAt, type: 'in_' + d.type, itemId: d.itemId,
      warehouseId: d.warehouseId, qty: +d.qty, party: d.party || '', project: d.project || '',
      receipt: d.receiptNo, user: user.name, batches: [{ batchId: batch.id, qty: +d.qty, expiry: batch.expiry }] };
    S.movements.push(mv); audit(S, user, 'وارد ' + d.type, item.name + ' ×' + d.qty);
    return { batch, movement: mv };
  }
  // توزيع FEFO دون تنفيذ
  /**
   * خطة صرف FEFO: الأقرب انتهاءً أولًا عبر الدفعات، مستبعدًا المنتهي.
   * @returns {Array} توزيع الكمية على الدفعات @throws عند نقص المتاح
   */
  function fefoPlan(S, itemId, wh, qty) {
    const sorted = batchesOf(S, itemId, wh).filter(b => !isExpired(b))
      .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999') || a.receivedAt.localeCompare(b.receivedAt));
    let need = qty; const plan = [];
    for (const b of sorted) {
      if (need <= 0) break;
      const take = Math.min(need, b.qty);
      plan.push({ batchId: b.id, qty: take, expiry: b.expiry }); need -= take;
    }
    if (need > 0) throw new Error('الكمية أكبر من الرصيد المتاح (ينقص ' + need + '). لا يسمح النظام برصيد سالب؛ قلّل الكمية أو اختر مخزنًا آخر.');
    return plan;
  }
  function applyPlan(S, plan) {
    for (const p of plan) { const b = S.batches.find(x => x.id === p.batchId); b.qty -= p.qty; }
  }
  // منصرف: sale|issue ، بلا اعتماد قبلي، FEFO، مركب يخصم مكوناته
  /**
   * صرف بيع/مشروع بلا اعتماد قبلي ومنع الرصيد السالب؛ المركب يخصم مكوناته.
   * @returns {Object} حركة الصرف
   */
  function issue(S, user, d) {
    const item = itemById(S, d.itemId);
    if (!item || !item.active) throw new Error('الصنف غير موجود أو معطّل. اختر صنفًا آخر من القائمة.');
    requireWarehouse(S, d.warehouseId);
    d.qty = requireQty(item, d.qty);
    if (d.date) requireDate(d.date, 'الصرف');
    let plans = [];
    if (item.composite) {
      if (!item.components.length) throw new Error('هذا الصنف المركب بلا مكوّنات مسجلة. أضف مكوّناته من شاشة الأصناف أولًا.');
      for (const c of item.components)
        plans.push({ itemId: c.itemId, plan: fefoPlan(S, c.itemId, d.warehouseId, c.qty * d.qty) });
    } else {
      plans.push({ itemId: d.itemId, plan: fefoPlan(S, d.itemId, d.warehouseId, +d.qty) });
    }
    for (const p of plans) applyPlan(S, p.plan);
    const mv = { id: uid('m'), date: d.date || today(), type: 'out_' + (d.type || 'sale'),
      itemId: d.itemId, warehouseId: d.warehouseId, qty: +d.qty, party: d.party || '',
      project: d.project || '', receipt: d.receiptNo || nextReceipt(S, d.warehouseId),
      user: user.name, batches: plans.flatMap(p => p.plan.map(x => ({ ...x, itemId: p.itemId }))) };
    S.movements.push(mv); audit(S, user, 'منصرف ' + (d.type || 'sale'), item.name + ' ×' + d.qty);
    return mv;
  }
  // تحويل بين مخزنين بنفس الدفعات والصلاحية
  /**
   * تحويل بين المخزنين بنفس الدفعات والصلاحية.
   * @returns {Object} حركة التحويل
   */
  function transfer(S, user, d) {
    if (d.from === d.to) throw new Error('مخزن المصدر ومخزن الوجهة واحد. اختر مخزن وجهة مختلفًا.');
    requireWarehouse(S, d.from); requireWarehouse(S, d.to);
    const item = itemById(S, d.itemId);
    if (!item || !item.active) throw new Error('الصنف غير موجود أو معطّل. اختر صنفًا آخر من القائمة.');
    if (item.composite) throw new Error('الصنف المركب لا يُحوَّل مباشرة. حوّل كل مكوّن على حدة.');
    d.qty = requireQty(item, d.qty);
    const plan = fefoPlan(S, d.itemId, d.from, +d.qty);
    applyPlan(S, plan);
    for (const p of plan) {
      const src = S.batches.find(b => b.id === p.batchId);
      S.batches.push({ id: uid('b'), itemId: d.itemId, warehouseId: d.to, qty: p.qty,
        production: src.production, expiry: src.expiry, receivedAt: today(), source: 'transfer', party: d.from });
    }
    const mv = { id: uid('m'), date: today(), type: 'transfer', itemId: d.itemId, warehouseId: d.from,
      toWarehouseId: d.to, qty: +d.qty, party: '', project: '', receipt: nextReceipt(S, d.from),
      user: user.name, batches: plan };
    S.movements.push(mv); audit(S, user, 'تحويل', item.name + ' ×' + d.qty); return mv;
  }
  // طلب مرتجع/تالف — يحتاج اعتماد المدير
  /**
   * طلب مرتجع أو تالف معلق لا يغير الرصيد حتى اعتماد المدير.
   * @returns {Object} الطلب
   */
  function requestAdjust(S, user, d) { // kind: return|damaged
    const item = itemById(S, d.itemId);
    if (!item || !item.active) throw new Error('الصنف غير موجود أو معطّل. اختر صنفًا آخر من القائمة.');
    requireWarehouse(S, d.warehouseId);
    d.qty = requireQty(item, d.qty);
    const req = { id: uid('r'), date: today(), type: 'req_' + d.kind, status: 'pending',
      itemId: d.itemId, warehouseId: d.warehouseId, qty: +d.qty, party: d.party || '',
      reason: d.reason || '', expiry: d.expiry || null, production: d.production || null,
      receipt: '', user: user.name, batches: [],
      warning: (d.kind === 'return' && d.expiry && isExpired({ expiry: d.expiry }))
        ? 'تنبيه: صلاحية هذا المرتجع منتهية (' + d.expiry + '). عند الاعتماد سيدخل مجمدًا لا يُصرف، ويحتاج قرارًا من المدير (إتلاف أو إرجاع للمورد).' : null };
    S.movements.push(req); audit(S, user, 'طلب ' + d.kind, req.id); return req;
  }
  /**
   * اعتماد/رفض المدير لطلب مرتجع أو تالف؛ المرتجع المنتهي يحتاج تأكيدًا صريحًا ويدخل مجمدًا.
   * @throws لغير المدير
   */
  function approveAdjust(S, admin, reqId, approve, opts) {
    if (!admin || admin.role !== 'admin') throw new Error('الاعتماد للمدير فقط. الطلب محفوظ وبانتظار المدير.');
    const req = S.movements.find(m => m.id === reqId);
    if (!req || req.status !== 'pending') throw new Error('هذا الطلب غير موجود أو عولج من قبل. حدّث الصفحة لترى الحالة الحالية.');
    if (!approve) { req.status = 'rejected'; audit(S, admin, 'رفض طلب', reqId); return req; }
    if (req.type === 'req_return' && req.warning && !(opts && opts.force))
      throw new Error(req.warning + ' إن كنت متأكدًا فأكّد الاعتماد مرة أخرى.');
    if (req.type === 'req_return') {
      const r = receive(S, admin, { itemId: req.itemId, warehouseId: req.warehouseId, qty: req.qty,
        type: 'return', party: req.party, expiry: req.expiry, production: req.production,
        receiptNo: nextReceipt(S, req.warehouseId) });
      req.batches = r.movement.batches;
    } else { // damaged: يخصم FEFO شاملًا المنتهي أولًا
      const sorted = batchesOf(S, req.itemId, req.warehouseId)
        .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'));
      let need = req.qty; const plan = [];
      for (const b of sorted) { if (need <= 0) break; const t = Math.min(need, b.qty); plan.push({ batchId: b.id, qty: t, expiry: b.expiry }); need -= t; }
      if (need > 0) throw new Error('كمية التالف أكبر من الرصيد الموجود. راجع الرقم أو أعد العدّ.');
      applyPlan(S, plan); req.batches = plan;
    }
    req.status = 'approved'; req.approvedBy = admin.name;
    audit(S, admin, 'اعتماد ' + req.type, reqId); return req;
  }
  // جرد: إنشاء بلا تغيير رصيد، اعتماد ينشئ تسوية
  /**
   * إنشاء جرد مسودة لا يغير الرصيد؛ يرفض تالفًا أكبر من الفعلي.
   * @returns {Object} الجرد
   */
  function createCount(S, user, wh, lines) { // lines: [{itemId, actual, damaged}]
    requireWarehouse(S, wh);
    for (const l of lines) {
      const it = itemById(S, l.itemId);
      if (!it) throw new Error('في الجرد صنف غير موجود. حدّث الصفحة وحاول مرة أخرى.');
      if (!(+l.actual >= 0) || !(+l.damaged >= 0 || l.damaged == null))
        throw new Error('أعداد الجرد لا تكون سالبة. راجع أرقام «' + it.name + '».');
      if ((+l.damaged || 0) > +l.actual)
        throw new Error('التالف في «' + it.name + '» أكبر من العدد الفعلي. التالف جزء من الفعلي، فراجع الرقمين.');
    }
    const count = { id: uid('c'), date: today(), warehouseId: wh, status: 'draft', by: user.name,
      lines: lines.map(l => ({ itemId: l.itemId, system: balance(S, l.itemId, wh),
        actual: +l.actual, damaged: +l.damaged || 0,
        net: +l.actual - (+l.damaged || 0),
        diff: (+l.actual - (+l.damaged || 0)) - balance(S, l.itemId, wh) })) };
    S.counts.push(count); audit(S, user, 'إنشاء جرد', wh); return count;
  }
  /**
   * اعتماد الجرد: تسوية للصافي وتحميل الفرق على أمين المخزن في الحركة.
   * @returns {Object} الجرد المعتمد
   */
  function approveCount(S, admin, countId, keeperName) {
    if (!admin || admin.role !== 'admin') throw new Error('اعتماد الجرد للمدير فقط. الجرد محفوظ وبانتظار المدير.');
    const count = S.counts.find(c => c.id === countId);
    if (!count || count.status !== 'draft') throw new Error('هذا الجرد غير موجود أو اعتُمد من قبل. حدّث الصفحة لترى الحالة الحالية.');
    for (const l of count.lines) {
      const item = itemById(S, l.itemId);
      if (item.composite) continue;
      if (l.diff < 0) { // نقص + تالف: خصم من الدفعات الأقرب انتهاءً شاملًا المنتهي
        let need = -l.diff;
        const sorted = batchesOf(S, l.itemId, count.warehouseId)
          .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'));
        for (const b of sorted) { if (need <= 0) break; const t = Math.min(need, b.qty); b.qty -= t; need -= t; }
      } else if (l.diff > 0) { // زيادة: دفعة تسوية بلا صلاحية معروفة
        S.batches.push({ id: uid('b'), itemId: l.itemId, warehouseId: count.warehouseId, qty: l.diff,
          production: null, expiry: item.hasExpiry ? '2099-12-31' : null,
          receivedAt: today(), source: 'count_surplus', party: 'تسوية جرد' });
      }
      if (l.diff !== 0 || l.damaged > 0)
        S.movements.push({ id: uid('m'), date: today(), type: 'count_adjust', itemId: l.itemId,
          warehouseId: count.warehouseId, qty: l.diff, party: keeperName || '', project: '',
          receipt: nextReceipt(S, count.warehouseId), user: admin.name, batches: [],
          note: 'جرد: فعلي ' + l.actual + ' تالف ' + l.damaged + ' صافي ' + l.net +
            (l.diff < 0 ? ' — الفرق محمّل على أمين المخزن: ' + (keeperName || '') : '') });
    }
    count.status = 'approved'; count.keeper = keeperName || ''; count.approvedBy = admin.name;
    audit(S, admin, 'اعتماد جرد', countId); return count;
  }
  // حركة تصحيح/إلغاء مرتبطة بالأصلية — لا حذف أبدًا
  /**
   * إلغاء بحركة تصحيح مرتبطة بالأصلية دون حذف؛ يرفض المكرر والوارد المصروف جزئيًا.
   * @returns {Object} حركة التصحيح
   */
  function cancelMovement(S, user, mvId, reason) {
    const mv = S.movements.find(m => m.id === mvId);
    if (!mv) throw new Error('الحركة غير موجودة. حدّث الصفحة وحاول مرة أخرى.');
    if (mv.type === 'correction') throw new Error('حركة التصحيح لا تُلغى. إن أخطأت فيها فاطلب من المدير تسوية جديدة.');
    if (mv.cancelledBy) throw new Error('هذه الحركة ملغاة من قبل بحركة تصحيح. لا حاجة لإلغائها مرة أخرى.');
    if (mv.type === 'count_adjust') throw new Error('تسوية الجرد لا تُلغى من هنا. اطلب من المدير جردًا تصحيحيًا.');
    if (mv.status === 'pending') {
      mv.status = 'cancelled';
      const c0 = { id: uid('m'), date: today(), type: 'correction', itemId: mv.itemId,
        warehouseId: mv.warehouseId, qty: mv.qty, party: mv.party, project: mv.project,
        receipt: nextReceipt(S, mv.warehouseId), user: user.name, batches: [],
        originalId: mv.id, note: 'إلغاء طلب معلق' + (reason ? ': ' + reason : '') };
      S.movements.push(c0); mv.cancelledBy = c0.id;
      audit(S, user, 'إلغاء طلب', mv.id); return c0;
    }
    if (mv.status === 'rejected' || mv.status === 'cancelled')
      throw new Error('هذه الحركة غير منفذة أصلًا، فلا شيء يُلغى.');
    if (mv.type.startsWith('in_')) { // إلغاء وارد: خصم من دفعاته نفسها
      for (const p of mv.batches || []) {
        const b = S.batches.find(x => x.id === p.batchId);
        if (!b || b.qty < p.qty)
          throw new Error('لا يمكن إلغاء هذا الاستلام لأن جزءًا من الكمية صُرف بالفعل. سجّل صرفًا أو تسوية بدل الإلغاء.');
      }
      for (const p of mv.batches || []) S.batches.find(x => x.id === p.batchId).qty -= p.qty;
    } else if (mv.type.startsWith('out_') || mv.type.startsWith('req_')) {
      // إلغاء منصرف/تالف معتمد: إعادة الكميات إلى دفعاتها
      for (const p of mv.batches || []) {
        const b = S.batches.find(x => x.id === p.batchId);
        if (b) b.qty += p.qty;
        else S.batches.push({ id: uid('b'), itemId: p.itemId || mv.itemId, warehouseId: mv.warehouseId,
          qty: p.qty, production: null, expiry: p.expiry || null, receivedAt: today(),
          source: 'correction', party: 'إلغاء حركة' });
      }
    } else if (mv.type === 'transfer') {
      // خصم من الوجهة (الأقرب انتهاءً شاملًا المنتهي) وإعادة للمصدر
      let need = mv.qty;
      const dest = batchesOf(S, mv.itemId, mv.toWarehouseId)
        .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'));
      if (dest.reduce((s2, b) => s2 + b.qty, 0) < need)
        throw new Error('لا يمكن إلغاء التحويل لأن جزءًا من الكمية صُرف من مخزن الوجهة.');
      const back = [];
      for (const b of dest) { if (need <= 0) break; const t = Math.min(need, b.qty);
        b.qty -= t; need -= t; back.push({ qty: t, expiry: b.expiry, production: b.production }); }
      for (const p of back) S.batches.push({ id: uid('b'), itemId: mv.itemId, warehouseId: mv.warehouseId,
        qty: p.qty, production: p.production, expiry: p.expiry, receivedAt: today(),
        source: 'correction', party: 'إلغاء تحويل' });
    } else throw new Error('نوع هذه الحركة لا يقبل الإلغاء من هنا. اطلب من المدير تسوية.');
    const c = { id: uid('m'), date: today(), type: 'correction', itemId: mv.itemId,
      warehouseId: mv.warehouseId, qty: mv.qty, party: mv.party, project: mv.project,
      receipt: nextReceipt(S, mv.warehouseId), user: user.name, batches: mv.batches || [],
      originalId: mv.id, note: 'تصحيح/إلغاء للحركة ' + (mv.receipt || mv.id) + (reason ? ': ' + reason : '') };
    S.movements.push(c); mv.cancelledBy = c.id;
    audit(S, user, 'تصحيح/إلغاء حركة', mv.id); return c;
  }
  /**
   * التراجع عن آخر عملية قابلة للإلغاء.
   * @returns {Object} حركة التصحيح
   */
  function undoLast(S, user) {
    const mv = [...S.movements].reverse().find(m => m.type !== 'correction' && !m.cancelledBy &&
      m.type !== 'count_adjust' && m.status !== 'rejected' && m.status !== 'cancelled');
    if (!mv) throw new Error('لا توجد عملية أخيرة يمكن التراجع عنها.');
    return cancelMovement(S, user, mv.id, 'تراجع عن آخر عملية');
  }
  // إعداد أولي: صلاحية رصيد افتتاحي وحد أدنى
  /**
   * ضبط صلاحية رصيد افتتاحي في الإعداد الأولي.
   * @returns {Object} الدفعة
   */
  function setOpeningExpiry(S, user, batchId, expiry, production) {
    const b = S.batches.find(x => x.id === batchId);
    if (!b) throw new Error('الدفعة غير موجودة. حدّث الصفحة وحاول مرة أخرى.');
    if (!expiry) throw new Error('اكتب تاريخ انتهاء الصلاحية كما هو على العبوة.');
    if (production && expiry <= production)
      throw new Error('تاريخ الانتهاء قبل تاريخ الإنتاج. راجع التاريخين على العبوة.');
    b.expiry = expiry; b.production = production || b.production || null;
    b.unknownExpiry = false;
    audit(S, user, 'ضبط صلاحية رصيد افتتاحي', batchId + ' حتى ' + expiry);
    return b;
  }
  /**
   * تنبيهات حد أدنى وقرب انتهاء ومنتهي.
   * @returns {{low:Array, expiring:Array, expired:Array}}
   */
  function alerts(S) {
    const out = { low: [], expiring: [], expired: [] };
    const limit = new Date(Date.now() + S.settings.alertDays * 864e5).toISOString().slice(0, 10);
    for (const item of S.items.filter(i => i.active && !i.composite))
      for (const w of S.warehouses) {
        const bal = balance(S, item.id, w.id);
        if (item.min > 0 && bal <= item.min) out.low.push({ item, warehouse: w, balance: bal });
      }
    for (const b of S.batches.filter(b => b.qty > 0 && b.expiry && !b.unknownExpiry)) {
      const row = { item: itemById(S, b.itemId), warehouse: S.warehouses.find(w => w.id === b.warehouseId), batch: b };
      if (isExpired(b)) out.expired.push(row);
      else if (b.expiry <= limit) out.expiring.push(row);
    }
    return out;
  }
  /**
   * بحث جزئي وفلترة وترتيب يختاره المستخدم (اسم/تصنيف/تاريخ/انتهاء/كمية/آخر حركة).
   * @returns {Array} صفوف الأصناف بأرصدتها
   */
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
    if (filter === 'available') rows = rows.filter(r => r.total > 0);
    if (filter === 'out') rows = rows.filter(r => r.total <= 0);
    if (filter === 'low') rows = rows.filter(r => r.item.min > 0 && r.total <= r.item.min);
    if (filter === 'expiring') { const lim = new Date(Date.now() + S.settings.alertDays * 864e5).toISOString().slice(0, 10);
      rows = rows.filter(r => r.expiry && r.expiry <= lim); }
    const key = { name: r => r.item.name.toLowerCase(), category: r => (r.item.category||'')+r.item.name.toLowerCase(), date: r => r.item.createdAt,
      expiry: r => r.expiry || '9999', qty: r => r.total, last: r => r.lastMv }[sortBy || 'name'];
    rows.sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * (dir === 'desc' ? -1 : 1); });
    return rows;
  }

  const api = { SCHEMA_VERSION, createState, validateState, migrateState, addItem, receive, issue, transfer,
    requestAdjust, approveAdjust, createCount, approveCount, cancelMovement, undoLast, setOpeningExpiry,
    balance, available, nearestExpiry, alerts, searchSort, fefoPlan, isExpired, today, uid };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Sudaroof = api;
})(typeof window !== 'undefined' ? window : globalThis);
