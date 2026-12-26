// سوداروف — قلب المزامنة (مشترك: متصفح/EXE وCloudflare Worker وNode للاختبار)
// قاعدة صارمة: لا تُطبق حركة صرف تجعل رصيد الخادم سالبًا؛ تُرجع تعارضًا للمدير.
(function (root) {
  'use strict';
  /** يبني قائمة انتظار من حركات لم تُزامن بعد. */
  function pendingMovements(state, syncedIds) {
    const done = new Set(syncedIds || []);
    // بذر الافتتاحي: دفعات Excel ليست حركات، تُرسل أول مرة كوارد افتتاحي حتمي المعرف
    const opening = (state.batches || []).filter(b => b.source === 'opening').map(b => {
      let qty = b.qty;
      for (const m of state.movements || [])
        for (const part of m.batches || [])
          if (part.batchId === b.id && (m.type.startsWith('out_') || m.type === 'transfer')) qty += part.qty;
      return { id: 'opening_' + b.itemId + '_' + b.warehouseId, type: 'in_opening',
        itemId: b.itemId, warehouseId: b.warehouseId, qty, date: b.receivedAt,
        batches: [{ itemId: b.itemId, qty }] };
    }).filter(m => m.qty > 0);
    return [...opening, ...(state.movements || [])]
      .filter(m => !done.has(m.id) && m.status !== 'pending' && m.status !== 'rejected');
  }
  /**
   * يقرر تطبيق حركات واردة على أرصدة خادم {itemId@warehouseId: qty}.
   * @returns {{applied:Array, conflicts:Array, balances:object}} بلا تعديل المدخلات
   */
  function planSync(serverBalances, movements, knownIds) {
    const balances = { ...(serverBalances || {}) };
    const known = new Set(knownIds || []);
    const applied = [], conflicts = [];
    const key = (itemId, wh) => itemId + '@' + wh;
    for (const m of movements || []) {
      if (known.has(m.id)) { applied.push({ id: m.id, duplicate: true }); continue; }
      if (!m.type || !/^(in_|out_|transfer|count_adjust|req_damaged|correction)/.test(m.type) ||
          !isFinite(+m.qty) || (m.type !== 'count_adjust' && !(+m.qty > 0))) {
        conflicts.push({ id: m.id, reason: 'حركة غير صالحة على الخادم (نوع أو كمية). تحتاج مراجعة المدير.' }); continue;
      }
      const parts = (m.batches && m.batches.length)
        ? m.batches.map(p => ({ itemId: p.itemId || m.itemId, qty: +p.qty }))
        : [{ itemId: m.itemId, qty: +m.qty }];
      if (parts.some(x => !isFinite(x.qty) || !(x.qty > 0))) {
        conflicts.push({ id: m.id, reason: 'كميات دفعات الحركة غير صالحة على الخادم.' }); continue;
      }
      if (m.type && m.type.startsWith('out_')) {
        const need = {};
        for (const p of parts) need[key(p.itemId, m.warehouseId)] = (need[key(p.itemId, m.warehouseId)] || 0) + p.qty;
        const short = Object.entries(need).filter(([k, q]) => (balances[k] || 0) < q);
        if (short.length) {
          conflicts.push({ id: m.id, reason: 'رصيد الخادم لا يكفي؛ تطبيق الصرف سيجعل الرصيد سالبًا. يحتاج قرار المدير ومطابقة المخزن.',
            short: short.map(([k, q]) => ({ key: k, need: q, available: balances[k] || 0 })) });
          continue;
        }
        for (const [k, q] of Object.entries(need)) balances[k] = (balances[k] || 0) - q;
      } else if (m.type && m.type.startsWith('in_')) {
        for (const p of parts) balances[key(p.itemId, m.warehouseId)] = (balances[key(p.itemId, m.warehouseId)] || 0) + p.qty;
      } else if (m.type === 'count_adjust') {
        const k = key(m.itemId, m.warehouseId), next = (balances[k] || 0) + (+m.qty || 0);
        if (next < 0) { conflicts.push({ id: m.id, reason: 'تسوية الجرد ستجعل رصيد الخادم سالبًا؛ تحتاج مطابقة المدير.' }); continue; }
        balances[k] = next;
      } else if (m.type === 'req_damaged' && (m.status === 'approved' || m.approvedBy)) {
        const k = key(m.itemId, m.warehouseId);
        if ((balances[k] || 0) < m.qty) { conflicts.push({ id: m.id, reason: 'رصيد الخادم لا يكفي لخصم التالف المعتمد.' }); continue; }
        balances[k] -= m.qty;
      } else if (m.type === 'correction') {
        conflicts.push({ id: m.id, reason: 'حركة تصحيح تحتاج مراجعة المدير على الخادم قبل تطبيق أثرها.' }); continue;
      } else if (m.type === 'transfer') {
        const needT = {};
        for (const p of parts) needT[p.itemId] = (needT[p.itemId] || 0) + p.qty;
        const short = Object.entries(needT).filter(([id, q]) => (balances[key(id, m.warehouseId)] || 0) < q);
        if (short.length) { conflicts.push({ id: m.id, reason: 'رصيد مخزن المصدر على الخادم لا يكفي للتحويل.' }); continue; }
        for (const p of parts) {
          balances[key(p.itemId, m.warehouseId)] -= p.qty;
          balances[key(p.itemId, m.toWarehouseId)] = (balances[key(p.itemId, m.toWarehouseId)] || 0) + p.qty;
        }
      }
      known.add(m.id); applied.push({ id: m.id });
    }
    return { applied, conflicts, balances };
  }
  const api = { pendingMovements, planSync };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SudaroofSync = api;
})(typeof window !== 'undefined' ? window : globalThis);
