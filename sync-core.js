// سوداروف — قلب المزامنة (مشترك: متصفح/EXE وCloudflare Worker وNode للاختبار)
// قاعدة صارمة: لا تُطبق حركة تجعل رصيد الخادم سالبًا؛ تُرجع تعارضًا للمدير.
// المزامنة معطلة افتراضيًا حتى تأكيد الشركة البيانات.
(function (root) {
  'use strict';
  // أنواع الحركات المسموحة على الخادم بالضبط — لا بادئات مفتوحة (in_evil مرفوض)
  const ALLOWED = new Set(['in_opening', 'in_supplier', 'in_return', 'out_sale', 'out_issue',
    'transfer', 'req_damaged', 'count_adjust', 'correction']);
  const validId = v => typeof v === 'string' && v === v.trim() && v !== '' && v.length <= 200 && !v.includes('@');
  const validQty = v => typeof v === 'number' && isFinite(v) && Math.abs(v) <= 1e9;

  /** يبني قائمة انتظار من حركات لم تُزامن بعد. */
  function pendingMovements(state, syncedIds) {
    const done = new Set(syncedIds || []);
    const movements = state.movements || [];
    const byId = new Map(movements.map(m => [m.id, m]));
    // بذر الافتتاحي: كل دفعة حركة مستقلة بمعرفها، فلا تضيع دفعتان لنفس الصنف والمخزن
    const opening = (state.batches || []).filter(b => b.source === 'opening').map(b => {
      let qty = isFinite(+b.openingQty) ? +b.openingQty : b.qty;
      if (!isFinite(+b.openingQty)) {
        // توافق قديم: أعد الكمية الأصلية قبل الحركات المرتبطة بالدفعة
        for (const m of movements) for (const part of m.batches || []) {
          if (part.batchId !== b.id) continue;
          if (m.type.startsWith('out_') || m.type === 'transfer' ||
              (m.type === 'req_damaged' && m.status === 'approved')) qty += part.qty;
          else if (m.type === 'correction') {
            const orig = byId.get(m.originalId);
            if (orig && (orig.type.startsWith('out_') || orig.type === 'req_damaged')) qty -= part.qty;
            else if (orig && orig.type.startsWith('in_')) qty += part.qty;
          }
        }
      }
      return { id: 'opening_' + b.id, type: 'in_opening', itemId: b.itemId,
        warehouseId: b.warehouseId, qty, date: b.receivedAt,
        batches: [{ batchId: b.id, itemId: b.itemId, qty, expiry: b.unknownExpiry ? null : b.expiry }] };
    }).filter(m => m.qty > 0);
    return [...opening, ...movements].filter(m => m && m.type &&
      !done.has(m.id) && m.status !== 'pending' && m.status !== 'rejected' &&
      // تالف اعتُمد ثم أُلغي قبل المزامنة يصل مع تصحيحه فيتعادل الأثر على الخادم
      (m.status !== 'cancelled' || (m.type === 'req_damaged' && m.approvedBy)) &&
      // أثر المرتجع المعتمد تحمله حركة in_return المرتبطة؛ إرسال الطلب نفسه يضاعف الرصيد
      m.type !== 'req_return');
  }

  /**
   * يقرر تطبيق حركات واردة على أرصدة خادم {itemId@warehouseId: qty}.
   * @param {object} serverBalances أرصدة الخادم الحالية
   * @param {Array} movements حركات واردة بالترتيب الزمني
   * @param {Array} knownIds معرفات مطبقة سابقًا على الخادم
   * @param {Array|object} [knownMovements] حركات معروفة (لأصل التصحيح وكشف التصحيح المكرر)
   * @returns {{applied:Array, conflicts:Array, balances:object, changedKeys:Array}} بلا تعديل المدخلات
   */
  function planSync(serverBalances, movements, knownIds, knownMovements) {
    const balances = { ...(serverBalances || {}) };
    const known = new Set(knownIds || []);
    const applied = [], conflicts = [], changed = new Set();
    const key = (itemId, wh) => itemId + '@' + wh;
    const knownById = new Map();
    if (Array.isArray(knownMovements)) for (const m of knownMovements) if (m && m.id) knownById.set(m.id, m);
    else if (knownMovements && typeof knownMovements === 'object')
      for (const [id, m] of Object.entries(knownMovements)) knownById.set(id, m);
    const correctedOriginals = new Set(
      [...knownById.values()].filter(m => (m.type === 'correction' || m.type === 'dismissed') && m.originalId)
        .map(m => m.originalId));
    const batchById = new Map((movements || []).filter(m => m && m.id).map(m => [m.id, m]));
    const conflict = (m, reason, extra) => conflicts.push({ id: m && m.id, reason,
      summary: m ? { type: m.type, itemId: m.itemId, warehouseId: m.warehouseId,
        toWarehouseId: m.toWarehouseId || null, qty: m.qty, date: m.date || null,
        receipt: m.receipt || null, originalId: m.originalId || null } : null, ...(extra || {}) });
    const add = (itemId, wh, delta) => {
      const k = key(itemId, wh);
      balances[k] = (balances[k] || 0) + delta;
      if (Math.abs(balances[k]) < 1e-9) balances[k] = 0; // لا بقايا عشرية سالبة تصطدم بفحص D1
      changed.add(k);
    };
    // خصم مجمّع ذري: يتحقق من الكل قبل خصم أي جزء
    const deduct = (parts, wh) => {
      const need = {};
      for (const p of parts) need[p.itemId] = (need[p.itemId] || 0) + p.qty;
      const short = Object.entries(need)
        .filter(([id, q]) => (balances[key(id, wh)] || 0) < q - 1e-9)
        .map(([id, q]) => ({ key: key(id, wh), need: q, available: balances[key(id, wh)] || 0 }));
      if (short.length) return short;
      for (const [id, q] of Object.entries(need)) add(id, wh, -q);
      return null;
    };
    const partsOf = m => (Array.isArray(m.batches) && m.batches.length)
      ? m.batches.map(p => ({ itemId: (p && p.itemId) || m.itemId, qty: p && p.qty }))
      : [{ itemId: m.itemId, qty: m.qty }];

    for (const m of movements || []) {
      if (!m || !validId(m.id)) { conflict(m, 'حركة بلا معرف صالح على الخادم. تحتاج مراجعة المدير.'); continue; }
      if (known.has(m.id)) { applied.push({ id: m.id, duplicate: true }); continue; }
      if (!ALLOWED.has(m.type) || !validId(m.itemId) || !validId(m.warehouseId) ||
          !validQty(m.qty) || (m.type !== 'count_adjust' && !(m.qty > 0)) ||
          (m.type !== 'req_damaged' && m.type !== 'correction' &&
            ['pending', 'rejected', 'cancelled'].includes(m.status))) {
        conflict(m, 'حركة غير صالحة على الخادم (نوع أو صنف أو مخزن أو كمية). تحتاج مراجعة المدير.'); continue;
      }
      if (m.batches != null && (!Array.isArray(m.batches) || m.batches.length > 100)) {
        conflict(m, 'دفعات الحركة غير صالحة على الخادم.'); continue;
      }
      const parts = partsOf(m);
      if (m.type !== 'count_adjust' &&
          parts.some(p => !validId(p.itemId) || !validQty(p.qty) || !(p.qty > 0))) {
        conflict(m, 'كميات دفعات الحركة غير صالحة على الخادم.'); continue;
      }
      // أجزاء حركة الصنف الواحد لصنفها نفسه؛ المركب وحده أجزاؤه مكونات مختلفة
      if (!m.composite && m.type !== 'count_adjust' && m.type !== 'correction' &&
          parts.some(p => p.itemId !== m.itemId)) {
        conflict(m, 'دفعات الحركة لصنف آخر غير صنفها على الخادم. تحتاج مراجعة المدير.'); continue;
      }
      // مجموع الأجزاء يجب أن يساوي كمية الحركة إلا في صرف المركب (مكونات متعددة)
      if ((['in_opening', 'in_supplier', 'in_return', 'transfer', 'req_damaged'].includes(m.type) ||
           (m.type.startsWith('out_') && !m.composite)) &&
          Math.abs(parts.reduce((s, p) => s + p.qty, 0) - m.qty) > 1e-9) {
        conflict(m, 'مجموع دفعات الحركة لا يساوي كميتها على الخادم. تحتاج مراجعة المدير.'); continue;
      }

      if (m.type.startsWith('out_')) {
        const short = deduct(parts, m.warehouseId);
        if (short) { conflict(m, 'رصيد الخادم لا يكفي؛ تطبيق الصرف سيجعل الرصيد سالبًا. يحتاج قرار المدير ومطابقة المخزن.', { short }); continue; }
      } else if (m.type.startsWith('in_')) {
        for (const p of parts) add(p.itemId, m.warehouseId, p.qty);
      } else if (m.type === 'count_adjust') {
        const k = key(m.itemId, m.warehouseId), next = (balances[k] || 0) + (+m.qty || 0);
        if (next < -1e-9) { conflict(m, 'تسوية الجرد ستجعل رصيد الخادم سالبًا؛ تحتاج مطابقة المدير.'); continue; }
        balances[k] = Math.max(0, next); changed.add(k);
      } else if (m.type === 'req_damaged') {
        // التالف لا يُخصم ولا يُعدّ مطبقًا إلا باعتماد صريح؛ غير المعتمد تعارض لا نجاح صامت
        if (!(m.status === 'approved' || (m.status === 'cancelled' && m.approvedBy && m.cancelledBy))) {
          conflict(m, 'طلب تالف غير معتمد وصل الخادم؛ لم يُخصم شيء. يعتمده المدير أولًا ثم يعاد الرفع.'); continue;
        }
        const short = deduct(parts, m.warehouseId);
        if (short) { conflict(m, 'رصيد الخادم لا يكفي لخصم التالف المعتمد.', { short }); continue; }
      } else if (m.type === 'transfer') {
        if (!validId(m.toWarehouseId) || m.toWarehouseId === m.warehouseId) {
          conflict(m, 'تحويل بلا مخزن وجهة صالح مختلف عن المصدر؛ لم يُطبق. صحّح الوجهة ثم أعد الرفع.'); continue;
        }
        const short = deduct(parts, m.warehouseId);
        if (short) { conflict(m, 'رصيد مخزن المصدر على الخادم لا يكفي للتحويل.', { short }); continue; }
        for (const p of parts) add(p.itemId, m.toWarehouseId, p.qty);
      } else if (m.type === 'correction') {
        const orig = knownById.get(m.originalId) || batchById.get(m.originalId);
        if (!m.originalId || correctedOriginals.has(m.originalId)) {
          conflict(m, 'تصحيح مكرر أو بلا حركة أصلية؛ لم يُطبق مرتين. يراجعه المدير ويتجاهله بعد المراجعة إن كان مكررًا.'); continue;
        }
        if (!orig && ['pending', 'rejected', 'cancelled'].includes(m.originalStatus) &&
            ['req_return', 'req_damaged'].includes(m.originalType)) {
          // إلغاء طلب لم ينفذ أصلًا ولا أصل معروف: لا أثر على الرصيد
        } else if (!orig || !(known.has(orig.id) || applied.some(a => a.id === orig.id))) {
          conflict(m, 'حركة التصحيح وصلت قبل حركتها الأصلية أو بلا أصل معروف على الخادم؛ لم تُطبق. ارفع الأصلية أولًا أو تجاهلها بقرار المدير بعد المراجعة.'); continue;
        } else {
          // أجزاء العكس تُشتق من الأصل المحفوظ، لا مما يدعيه العميل في التصحيح
          const cParts = partsOf(orig);
          if (cParts.some(p => !validId(p.itemId) || !validQty(p.qty) || !(p.qty > 0))) {
            conflict(m, 'دفعات حركة التصحيح غير صالحة على الخادم.'); continue;
          }
          if (orig.type.startsWith('in_') || orig.type === 'req_return') {
            const short = deduct(cParts, orig.warehouseId);
            if (short) { conflict(m, 'إلغاء الوارد سيجعل رصيد الخادم سالبًا لأن جزءًا صُرف؛ يحتاج قرار المدير.', { short }); continue; }
          } else if (orig.type.startsWith('out_') || orig.type === 'req_damaged') {
            for (const p of cParts) add(p.itemId, orig.warehouseId, p.qty);
          } else if (orig.type === 'transfer') {
            if (!validId(orig.toWarehouseId)) { conflict(m, 'أصل التصحيح تحويل بلا وجهة صالحة؛ يراجعه المدير.'); continue; }
            const short = deduct(cParts, orig.toWarehouseId);
            if (short) { conflict(m, 'إلغاء التحويل سيجعل رصيد مخزن الوجهة سالبًا؛ يحتاج قرار المدير.', { short }); continue; }
            for (const p of cParts) add(p.itemId, orig.warehouseId, p.qty);
          } else {
            conflict(m, 'نوع الحركة الأصلية لا يقبل تصحيحًا تلقائيًا على الخادم؛ يراجعه المدير ويتجاهله بعد تسوية يدوية.'); continue;
          }
        }
        correctedOriginals.add(m.originalId);
      }
      known.add(m.id); knownById.set(m.id, m); applied.push({ id: m.id });
    }
    return { applied, conflicts, balances, changedKeys: [...changed] };
  }
  const api = { pendingMovements, planSync, ALLOWED_TYPES: [...ALLOWED] };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SudaroofSync = api;
})(typeof window !== 'undefined' ? window : globalThis);
