const L = require('./logic.js');
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : fail++; console.log((cond ? 'PASS' : 'FAIL') + ' ' + name); };
const throws = (name, fn) => { try { fn(); ok(name, false); } catch (e) { ok(name + ' (' + e.message + ')', true); } };

const S = L.createState();
const admin = S.users[0], user = S.users[1];
const a = L.addItem(S, admin, { name: 'IZOFLEX 7000', unit: 'جردل', min: 10 });
const b = L.addItem(S, admin, { name: 'FIBER MESH', unit: 'رول', hasExpiry: false });
const comp = L.addItem(S, admin, { name: 'نظام عزل كامل', unit: 'نظام', composite: true,
  components: [{ itemId: a.id, qty: 2 }, { itemId: b.id, qty: 1 }] });

// FEFO: دفعتان، صرف يتجاوز الأولى
L.receive(S, user, { itemId: a.id, warehouseId: 'w1', qty: 5, type: 'supplier', party: 'مورد', production: '2025-01-01', expiry: '2028-06-01', receiptNo: 'R1' });
L.receive(S, user, { itemId: a.id, warehouseId: 'w1', qty: 10, type: 'supplier', party: 'مورد', production: '2025-06-01', expiry: '2027-06-01', receiptNo: 'R2' });
ok('balance=15', L.balance(S, a.id, 'w1') === 15);
const mv = L.issue(S, user, { itemId: a.id, warehouseId: 'w1', qty: 12, type: 'sale', party: 'عميل' });
ok('FEFO خصم الأقرب انتهاءً أولًا (10 من 2027 ثم 2)', mv.batches[0].qty === 10 && mv.batches[0].expiry === '2027-06-01' && mv.batches[1].qty === 2);
ok('balance بعد الصرف=3', L.balance(S, a.id, 'w1') === 3);
throws('منع الرصيد السالب', () => L.issue(S, user, { itemId: a.id, warehouseId: 'w1', qty: 99 }));
throws('وارد بلا إذن استلام', () => L.receive(S, user, { itemId: a.id, warehouseId: 'w1', qty: 1, expiry: '2028-01-01' }));
throws('وارد بلا صلاحية لصنف له صلاحية', () => L.receive(S, user, { itemId: a.id, warehouseId: 'w1', qty: 1, receiptNo: 'R3' }));

// منتهي لا يصرف
L.receive(S, user, { itemId: a.id, warehouseId: 'w2', qty: 7, type: 'supplier', production: '2020-01-01', expiry: '2021-01-01', receiptNo: 'R4' });
ok('المنتهي في الرصيد لا المتاح', L.balance(S, a.id, 'w2') === 7 && L.available(S, a.id, 'w2') === 0);
throws('صرف منتهي مرفوض', () => L.issue(S, user, { itemId: a.id, warehouseId: 'w2', qty: 1 }));
ok('تنبيه منتهي', L.alerts(S).expired.length === 1);
ok('تنبيه حد أدنى', L.alerts(S).low.some(x => x.item.id === a.id));

// مركب
L.receive(S, user, { itemId: b.id, warehouseId: 'w1', qty: 4, type: 'supplier', receiptNo: 'R5' });
L.receive(S, user, { itemId: a.id, warehouseId: 'w1', qty: 20, type: 'supplier', production: '2026-01-01', expiry: '2028-01-01', receiptNo: 'R6' });
ok('رصيد المركب = min(23/2,4)=4', L.balance(S, comp.id, 'w1') === 4);
L.issue(S, user, { itemId: comp.id, warehouseId: 'w1', qty: 2, type: 'sale' });
ok('صرف مركب خصم مكونات (a=19,b=2)', L.balance(S, a.id, 'w1') === 19 && L.balance(S, b.id, 'w1') === 2);

// تحويل
L.transfer(S, user, { itemId: b.id, from: 'w1', to: 'w2', qty: 1 });
ok('تحويل بين مخزنين', L.balance(S, b.id, 'w1') === 1 && L.balance(S, b.id, 'w2') === 1);

// مرتجع/تالف باعتماد المدير
const req = L.requestAdjust(S, user, { kind: 'return', itemId: a.id, warehouseId: 'w1', qty: 3, expiry: '2028-06-01', party: 'عميل' });
ok('مرتجع معلق لا يغير الرصيد', L.balance(S, a.id, 'w1') === 19);
throws('اعتماد غير المدير مرفوض', () => L.approveAdjust(S, user, req.id, true));
L.approveAdjust(S, admin, req.id, true);
ok('مرتجع معتمد أضاف', L.balance(S, a.id, 'w1') === 22);
const dmg = L.requestAdjust(S, user, { kind: 'damaged', itemId: a.id, warehouseId: 'w1', qty: 2, reason: 'تسرب' });
L.approveAdjust(S, admin, dmg.id, true);
ok('تالف معتمد خصم', L.balance(S, a.id, 'w1') === 20);

// جرد
const before = L.balance(S, a.id, 'w1');
const count = L.createCount(S, user, 'w1', [{ itemId: a.id, actual: 18, damaged: 1 }], 'أمين المخزن');
ok('جرد مسودة لا يغير الرصيد', L.balance(S, a.id, 'w1') === before);
ok('حساب الجرد: صافي 17 فرق -3', count.lines[0].net === 17 && count.lines[0].diff === -3);
L.approveCount(S, admin, count.id, 'أمين المخزن');
ok('بعد اعتماد الجرد الرصيد=الصافي 17', L.balance(S, a.id, 'w1') === 17);
ok('الفرق محمل أمين المخزن في الحركة', S.movements.some(m => m.type === 'count_adjust' && m.note.includes('أمين المخزن')));

// بحث وترتيب
ok('بحث جزئي', L.searchSort(S, 'izo', 'name', 'asc').length === 1);
ok('ترتيب كمية تنازلي', L.searchSort(S, '', 'qty', 'desc')[0].item.id === a.id);
ok('سجل تدقيق موجود', S.audit.length > 5);


// ===== إصلاحات المراجعة المستقلة =====
ok('UUID حقيقي للمعرفات', /^[ib]_?[0-9a-f-]{36}$/.test(a.id) || /_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(a.id));
ok('schemaVersion موجود', S.schemaVersion === L.SCHEMA_VERSION);
throws('validateState يرفض التالف', () => L.validateState({ items: [] }));
throws('validateState يرفض إصدارًا أحدث', () => L.validateState({ ...L.createState(), schemaVersion: 99 }));
ok('migrateState يرقّي إصدارًا قديمًا', (() => { const o = L.createState(); delete o.schemaVersion; return L.migrateState(o).schemaVersion === L.SCHEMA_VERSION; })());
throws('مخزن غير موجود مرفوض', () => L.issue(S, user, { itemId: a.id, warehouseId: 'wX', qty: 1 }));
throws('كمية كسرية لوحدة معدودة مرفوضة', () => L.issue(S, user, { itemId: a.id, warehouseId: 'w1', qty: 1.5 }));
throws('تكرار إذن استلام مرفوض', () => L.receive(S, user, { itemId: a.id, warehouseId: 'w1', qty: 1, expiry: '2028-01-01', receiptNo: 'R1' }));
throws('تاريخ صرف قديم جدًا مرفوض', () => L.issue(S, user, { itemId: a.id, warehouseId: 'w1', qty: 1, date: '2020-01-01' }));
throws('جرد تالف أكبر من الفعلي مرفوض', () => L.createCount(S, user, 'w1', [{ itemId: a.id, actual: 2, damaged: 3 }], 'أمين'));
const expReq = L.requestAdjust(S, user, { kind: 'return', itemId: a.id, warehouseId: 'w1', qty: 1, expiry: '2021-01-01', party: 'عميل' });
ok('مرتجع منتهي له تحذير', !!expReq.warning);
throws('اعتماد مرتجع منتهي بلا تأكيد مرفوض', () => L.approveAdjust(S, admin, expReq.id, true));
L.approveAdjust(S, admin, expReq.id, true, { force: true });
ok('مرتجع منتهي معتمد بتأكيد دخل مجمدًا', L.balance(S, a.id, 'w1') === 18 && L.available(S, a.id, 'w1') === 17);
// تصحيح/إلغاء وUndo
const outMv = L.issue(S, user, { itemId: a.id, warehouseId: 'w1', qty: 2, type: 'sale' });
ok('صرف قبل الإلغاء', L.available(S, a.id, 'w1') === 15);
const corr = L.cancelMovement(S, admin, outMv.id, 'خطأ إدخال');
ok('إلغاء صرف أعاد الرصيد وارتبط بالأصلية', L.available(S, a.id, 'w1') === 17 && corr.originalId === outMv.id && outMv.cancelledBy === corr.id);
throws('إلغاء مكرر مرفوض', () => L.cancelMovement(S, admin, outMv.id));
const out2 = L.issue(S, user, { itemId: a.id, warehouseId: 'w1', qty: 1, type: 'sale' });
L.undoLast(S, admin);
ok('Undo لآخر عملية', L.available(S, a.id, 'w1') === 17 && !!out2.cancelledBy);
throws('إلغاء وارد صُرف جزئيًا مرفوض', () => {
  const r = L.receive(S, user, { itemId: b.id, warehouseId: 'w1', qty: 2, type: 'supplier', receiptNo: 'RX1' });
  L.issue(S, user, { itemId: b.id, warehouseId: 'w1', qty: 2, type: 'sale' });
  L.cancelMovement(S, admin, r.movement.id);
});
// إعداد أولي
const ob = { id: 'ob1', itemId: a.id, warehouseId: 'w1', qty: 1, production: null, expiry: '2099-12-31', unknownExpiry: true, receivedAt: '2026-01-01', source: 'opening', party: '' };
S.batches.push(ob);
L.setOpeningExpiry(S, admin, 'ob1', '2027-03-01', '2025-03-01');
ok('ضبط صلاحية رصيد افتتاحي', ob.expiry === '2027-03-01' && ob.unknownExpiry === false);

// ===== إصلاحات لجنة سوداروف الحرجة (بلا خادم) =====
function mk() {
  const st = L.createState(), ad = st.users[0], us = st.users[1];
  const x = L.addItem(st, ad, { name: 'X', unit: 'جردل' });
  const y = L.addItem(st, ad, { name: 'Y', unit: 'رول', hasExpiry: false });
  return { st, ad, us, x, y };
}
const recv = (t, item, qty, receipt, expiry) => L.receive(t.st, t.us,
  { itemId: item.id, warehouseId: 'w1', qty, type: 'supplier', receiptNo: receipt, expiry: expiry || '2028-01-01' });

// 1) إلغاء مرتجع معتمد لا يضخم الرصيد، من أي طرف، وundo يزامن حالة الطلب
{
  const t = mk(); recv(t, t.x, 10, 'A1');
  const req = L.requestAdjust(t.st, t.us, { kind: 'return', itemId: t.x.id, warehouseId: 'w1', qty: 3, expiry: '2028-01-01' });
  L.approveAdjust(t.st, t.ad, req.id, true);
  ok('مرتجع معتمد 13', L.balance(t.st, t.x.id, 'w1') === 13);
  L.cancelMovement(t.st, t.ad, req.id);
  ok('إلغاء طلب مرتجع معتمد أعاد 10 لا 16', L.balance(t.st, t.x.id, 'w1') === 10);
  ok('حالة الطلب ملغاة والحركة المرتبطة ملغاة', req.status === 'cancelled' &&
    t.st.movements.find(m => m.id === req.linkedMovementId).cancelledBy);
  const req2 = L.requestAdjust(t.st, t.us, { kind: 'return', itemId: t.x.id, warehouseId: 'w1', qty: 2, expiry: '2028-01-01' });
  L.approveAdjust(t.st, t.ad, req2.id, true);
  const inMv = t.st.movements.find(m => m.id === req2.linkedMovementId);
  L.cancelMovement(t.st, t.ad, inMv.id);
  ok('إلغاء حركة دخول المرتجع أعاد 10 وزامن الطلب', L.balance(t.st, t.x.id, 'w1') === 10 && req2.status === 'cancelled');
  const req3 = L.requestAdjust(t.st, t.us, { kind: 'return', itemId: t.x.id, warehouseId: 'w1', qty: 4, expiry: '2028-01-01' });
  L.approveAdjust(t.st, t.ad, req3.id, true);
  L.undoLast(t.st, t.ad);
  ok('undo بعد اعتماد مرتجع: رصيد 10 وطلب ملغى', L.balance(t.st, t.x.id, 'w1') === 10 && req3.status === 'cancelled');
}
// 2) مركب: تجميع مكرر، تحقق مكون، منع سالب وإظهاره
{
  const t = mk(); recv(t, t.x, 10, 'B1'); recv(t, t.y, 10, 'B2');
  const comp = L.addItem(t.st, t.ad, { name: 'C', unit: 'نظام', composite: true,
    components: [{ itemId: t.x.id, qty: 2 }, { itemId: t.x.id, qty: 3 }, { itemId: t.y.id, qty: 1 }] });
  ok('مكون مكرر جُمع (2+3=5)', comp.components.length === 2 && comp.components[0].qty === 5);
  ok('رصيد مركب بالمجموع =2', L.balance(t.st, comp.id, 'w1') === 2);
  throws('صرف مركب فوق المجموع مرفوض بلا سالب', () => L.issue(t.st, t.us, { itemId: comp.id, warehouseId: 'w1', qty: 3 }));
  ok('لا دفعة سالبة بعد الرفض', t.st.batches.every(b => b.qty >= 0) && L.balance(t.st, t.x.id, 'w1') === 10);
  L.issue(t.st, t.us, { itemId: comp.id, warehouseId: 'w1', qty: 2 });
  ok('صرف مركب خصم المجموع مرة واحدة', L.balance(t.st, t.x.id, 'w1') === 0 && L.balance(t.st, t.y.id, 'w1') === 8);
  throws('مكون غير موجود مرفوض', () => L.addItem(t.st, t.ad, { name: 'C2', composite: true, components: [{ itemId: 'nope', qty: 1 }] }));
  throws('كمية مكون صفر/سالبة/Infinity مرفوضة', () => L.addItem(t.st, t.ad, { name: 'C3', composite: true, components: [{ itemId: t.x.id, qty: Infinity }] }));
  throws('كمية مكون سالبة مرفوضة', () => L.addItem(t.st, t.ad, { name: 'C4', composite: true, components: [{ itemId: t.x.id, qty: -1 }] }));
  t.st.batches.push({ id: 'neg1', itemId: t.y.id, warehouseId: 'w1', qty: -2, expiry: null, receivedAt: '2026-01-01', source: 'x', party: '' });
  ok('دفعة سالبة ظاهرة في الرصيد والتنبيهات', L.balance(t.st, t.y.id, 'w1') === 6 && L.alerts(t.st).negative.length === 1);
}
// 3) صلاحيات logic + مرتجع معالج الاستلام باعتماد مدير
{
  const t = mk(); recv(t, t.x, 5, 'P1');
  const mv = L.issue(t.st, t.us, { itemId: t.x.id, warehouseId: 'w1', qty: 1 });
  throws('إلغاء لغير المدير مرفوض', () => L.cancelMovement(t.st, t.us, mv.id));
  throws('تراجع لغير المدير مرفوض', () => L.undoLast(t.st, t.us));
  throws('إضافة صنف لغير المدير مرفوضة', () => L.addItem(t.st, t.us, { name: 'Z' }));
  throws('ضبط افتتاحي لغير المدير مرفوض', () => L.setOpeningExpiry(t.st, t.us, t.st.batches[0].id, '2028-01-01'));
  throws('إعدادات لغير المدير مرفوضة', () => L.updateSettings(t.st, t.us, { alertDays: 5 }));
  throws('استعادة لغير المدير مرفوضة', () => L.restoreState(t.st, t.us, L.createState()));
  ok('استعادة للمدير مسموحة', !!L.restoreState(t.st, t.ad, L.createState()));
  const r = L.receive(t.st, t.us, { itemId: t.x.id, warehouseId: 'w1', qty: 2, type: 'return', receiptNo: 'RET1', expiry: '2028-01-01' });
  ok('مرتجع المعالج طلب معلق لا دخول فوري', r.pending === true && L.balance(t.st, t.x.id, 'w1') === 4);
  L.approveAdjust(t.st, t.ad, r.request.id, true);
  ok('مرتجع المعالج دخل بعد الاعتماد فقط', L.balance(t.st, t.x.id, 'w1') === 6);
}
// 4) جرد
{
  const t = mk(); recv(t, t.x, 20, 'C1');
  throws('جرد بلا أمين مرفوض', () => L.createCount(t.st, t.us, 'w1', [{ itemId: t.x.id, actual: 20, damaged: 0 }], ''));
  throws('جرد سطر مكرر مرفوض', () => L.createCount(t.st, t.us, 'w1',
    [{ itemId: t.x.id, actual: 1 }, { itemId: t.x.id, actual: 2 }], 'أمين'));
  throws('جرد فارغ مرفوض', () => L.createCount(t.st, t.us, 'w1', [{ itemId: t.x.id, actual: '' }], 'أمين'));
  throws('جرد Infinity مرفوض', () => L.createCount(t.st, t.us, 'w1', [{ itemId: t.x.id, actual: Infinity }], 'أمين'));
  throws('جرد كسر معدود مرفوض', () => L.createCount(t.st, t.us, 'w1', [{ itemId: t.x.id, actual: 1.5 }], 'أمين'));
  const c = L.createCount(t.st, t.us, 'w1', [{ itemId: t.x.id, actual: 18, damaged: 1 },
    { itemId: t.y.id, actual: 3, damaged: 0 }], 'حسن الأمين');
  ok('أمين محفوظ مع الجرد وصنف صفري مشمول', c.keeper === 'حسن الأمين' && c.lines[1].system === 0);
  throws('مسودة ثانية لنفس المخزن مرفوضة', () => L.createCount(t.st, t.us, 'w1', [{ itemId: t.x.id, actual: 1 }], 'أمين'));
  L.issue(t.st, t.us, { itemId: t.x.id, warehouseId: 'w1', qty: 2 }); // الرصيد تغير 20->18
  throws('اعتماد بعد تغير الرصيد يحذر', () => L.approveCount(t.st, t.ad, c.id));
  L.approveCount(t.st, t.ad, c.id, null, { force: true });
  ok('إعادة حساب: الرصيد = الصافي 17 والزيادة 3', L.balance(t.st, t.x.id, 'w1') === 17 && L.balance(t.st, t.y.id, 'w1') === 3);
  const note = t.st.movements.filter(m => m.type === 'count_adjust' && m.itemId === t.x.id).pop().note;
  ok('التالف منفصل والعجز وحده محمل', note.includes('التالف منفصل') && c.lines[0].charged === 0 && c.lines[0].damaged === 1);
  const surplus = t.st.batches.find(b => b.source === 'count_surplus');
  ok('زيادة جرد لا 2099 صامتة', surplus.expiry === null);
  const t4 = mk();
  const c4 = L.createCount(t4.st, t4.us, 'w1', [{ itemId: t4.x.id, actual: 2 }], 'أمين');
  L.approveCount(t4.st, t4.ad, c4.id);
  const surplus4 = t4.st.batches.find(b => b.source === 'count_surplus');
  ok('زيادة صنف له صلاحية معلّمة غير معروفة', surplus4.unknownExpiry === true && surplus4.expiry === null &&
    L.alerts(t4.st).unknownExpiry.length === 1);
  // مسودتان قديمتان: اعتماد الثانية بعد الأولى ممنوع
  const t2 = mk(); recv(t2, t2.x, 10, 'C9');
  const d1 = L.createCount(t2.st, t2.us, 'w1', [{ itemId: t2.x.id, actual: 10 }], 'أمين');
  const d2 = JSON.parse(JSON.stringify(d1)); d2.id = 'c_old2'; t2.st.counts.push(d2);
  L.approveCount(t2.st, t2.ad, d1.id);
  throws('اعتماد مسودة ثانية قديمة مرفوض', () => L.approveCount(t2.st, t2.ad, 'c_old2', null, { force: true }));
  const t3 = mk(); recv(t3, t3.x, 10, 'C10');
  const c3 = L.createCount(t3.st, t3.us, 'w1', [{ itemId: t3.x.id, actual: 8, damaged: 1 }], 'سالم');
  L.approveCount(t3.st, t3.ad, c3.id);
  ok('عجز مفقود 2 محمل والتالف 1 منفصل', c3.lines[0].charged === 2 &&
    t3.st.movements.pop().note.includes('العجز المفقود (2) محمّل على أمين المخزن: سالم'));
}
// 5) validateState عميق
{
  const base = () => { const t = mk(); recv(t, t.x, 5, 'V1'); return t.st; };
  throws('validate: دفعة سالبة', () => { const s = base(); s.batches[0].qty = -1; L.validateState(s); });
  throws('validate: صنف null', () => { const s = base(); s.items.push(null); L.validateState(s); });
  throws('validate: تاريخ فاسد 2026-02-30', () => { const s = base(); s.batches[0].expiry = '2026-02-30'; L.validateState(s); });
  throws('validate: مستخدمون بلا مدير', () => { const s = base(); s.users.forEach(u => u.role = 'user'); L.validateState(s); });
  throws('validate: حركة بتاريخ فاسد', () => { const s = base(); s.movements[0].date = 'x'; L.validateState(s); });
  ok('validate: حالة سليمة تمر', L.validateState(base()) === true);
}
// 6) امتلاء تخزين: rollback ومنع التكرار عند إعادة المحاولة
{
  const t = mk();
  throws('transact يرمي عند فشل الحفظ', () => L.transact(t.st,
    () => recv(t, t.x, 5, 'S1'), () => false));
  ok('rollback: لا دفعة ولا حركة بعد فشل الحفظ', L.balance(t.st, t.x.id, 'w1') === 0 && t.st.movements.length === 0);
  L.transact(t.st, () => recv(t, t.x, 5, 'S1'), () => true);
  ok('إعادة المحاولة مرة واحدة فقط (5 لا 10)', L.balance(t.st, t.x.id, 'w1') === 5);
}
// 7) تواريخ صلاحية
{
  const t = mk();
  throws('استلام بتاريخ صلاحية فاسد مرفوض', () => recv(t, t.x, 1, 'D1', '2026-02-30'));
  const r = recv(t, t.x, 2, 'D2', '2021-01-01');
  ok('تحذير استلام منتهي', !!r.warning && !!r.movement.warning);
  throws('مرتجع بلا صلاحية لصنف له صلاحية يرفض عند الطلب', () =>
    L.requestAdjust(t.st, t.us, { kind: 'return', itemId: t.x.id, warehouseId: 'w1', qty: 1 }));
  throws('مرتجع بتاريخ فاسد يرفض عند الطلب', () =>
    L.requestAdjust(t.st, t.us, { kind: 'return', itemId: t.x.id, warehouseId: 'w1', qty: 1, expiry: '2028-13-01' }));
}
// 8) أذونات الاستلام وإيصال الصرف اليدوي
{
  const t = mk();
  recv(t, t.x, 5, ' inv-7 '); recv(t, t.y, 5, 'INV-7');
  ok('إذن واحد لعدة أصناف مسموح ومطبّع', L.balance(t.st, t.x.id, 'w1') === 5 && L.balance(t.st, t.y.id, 'w1') === 5 &&
    t.st.movements[0].receipt === 'INV-7');
  throws('تكرار نفس الصنف بنفس الإذن (حالة أحرف) مرفوض', () => recv(t, t.x, 1, 'inv-7'));
  L.issue(t.st, t.us, { itemId: t.x.id, warehouseId: 'w1', qty: 1, receiptNo: ' out-1 ' });
  throws('تكرار إيصال صرف يدوي مرفوض', () =>
    L.issue(t.st, t.us, { itemId: t.y.id, warehouseId: 'w1', qty: 1, receiptNo: 'OUT-1' }));
  ok('lastUndoable يسمي العملية', !!L.lastUndoable(t.st));
}

{ // مرتجع معتمد قديم بلا رابط
  const t = mk(); recv(t, t.x, 10, 'L1');
  const req = L.requestAdjust(t.st, t.us, { kind: 'return', itemId: t.x.id, warehouseId: 'w1', qty: 3, expiry: '2028-01-01' });
  L.approveAdjust(t.st, t.ad, req.id, true);
  delete req.linkedMovementId;
  delete t.st.movements.find(m => m.type === 'in_return').requestId;
  L.cancelMovement(t.st, t.ad, req.id);
  ok('إلغاء مرتجع قديم بلا رابط لا يضخم', L.balance(t.st, t.x.id, 'w1') === 10 && req.status === 'cancelled');
}
// تقرير الصلاحية والانتهاء: خانات ونسب بعدد الدفعات وفلاتر وترتيب اصرف أولًا
{
  const t = mk();
  const z = L.addItem(t.st, t.ad, { name: 'Z', unit: 'عبوة' });
  const addBatch = (item, wh, qty, expiry, unknown) => t.st.batches.push({
    id: L.uid('b'), itemId: item.id, warehouseId: wh, qty, production: null,
    expiry: unknown ? '2099-12-31' : expiry, unknownExpiry: !!unknown,
    receivedAt: '2026-01-01', source: 'test', party: '' });
  addBatch(t.x, 'w1', 40, '2026-12-20');       // منتهية قبل 2026-12-26
  addBatch(t.x, 'w1', 18, '2027-01-10');       // 15 يومًا
  addBatch(z, 'w2', 25, '2027-02-20');         // 56 يومًا
  addBatch(z, 'w1', 60, '2027-03-10');         // 74 يومًا
  addBatch(t.x, 'w2', 9, '2027-08-01');        // أكثر من 90
  addBatch(z, 'w1', 7, null, true);            // غير مسجلة
  addBatch(t.y, 'w1', 100, '2027-01-01');      // بلا صلاحية: خارج التقرير
  addBatch(t.x, 'w1', 0, '2027-01-01');        // صفرية: خارج التقرير
  const rep = L.expiryReport(t.st, { onDate: '2026-12-26' });
  ok('تقرير الصلاحية: 6 دفعات مؤهلة فقط', rep.total === 6 && rep.itemCount === 2);
  ok('تقرير الصلاحية: خانة في كل فترة', ['expired', 'd30', 'd60', 'd90', 'over90', 'unknown']
    .every(k => rep.buckets[k].count === 1));
  ok('تقرير الصلاحية: النسبة بعدد الدفعات لا الكميات', rep.buckets.d30.percent === 16.7 &&
    rep.known === 5 && rep.unknown === 1 && rep.dueSoon === 3);
  ok('تقرير الصلاحية: المنتهية أولًا ثم الأقرب فالأقرب وغير المسجلة أخيرًا',
    rep.rows.map(r => r.bucket).join(',') === 'expired,d30,d60,d90,over90,unknown');
  ok('تقرير الصلاحية: ترتيب الصرف يبدأ بأقرب صالحة والمنتهية لا تُصرف',
    rep.rows[0].canIssue === false && rep.rows[0].issueRank === null &&
    rep.rows[1].issueRank === 1 && rep.rows[1].days === 15);
  const w2 = L.expiryReport(t.st, { warehouseId: 'w2', period: 'd60', onDate: '2026-12-26' });
  ok('تقرير الصلاحية: فلترا المخزن والفترة', w2.total === 2 && w2.rows.length === 1 &&
    w2.rows[0].warehouse.id === 'w2' && w2.buckets.over90.count === 1);
  throws('تقرير الصلاحية: مخزن غير موجود مرفوض', () => L.expiryReport(t.st, { warehouseId: 'wX' }));
  throws('تقرير الصلاحية: فترة غير صحيحة مرفوضة', () => L.expiryReport(t.st, { period: 'soon' }));
}

// اختيارات طباعة PDF: فترات الماضي والمستقبل والمخصصة
{
  ok('فترة الطباعة: اليوم', JSON.stringify(L.dateRange('today', null, null, '2026-12-26')) ===
    JSON.stringify({ period: 'today', from: '2026-12-26', to: '2026-12-26' }));
  ok('فترة الطباعة: أسبوع ماضٍ للحركات', L.dateRange('week', null, null, '2026-12-26').from === '2026-12-20');
  ok('فترة الطباعة: ربع مستقبل للصلاحية', L.dateRange('quarter', null, null, '2026-12-26', 'future').to === '2027-03-25');
  ok('فترة الطباعة: مخصصة', L.dateRange('custom', '2026-01-01', '2026-03-31', '2026-12-26').to === '2026-03-31');
  ok('فترة الطباعة: الكل بلا حدود', L.dateRange('all').from === null);
  throws('فترة الطباعة: مخصصة مقلوبة مرفوضة', () => L.dateRange('custom', '2026-03-31', '2026-01-01'));
  throws('فترة الطباعة: مخصصة ناقصة مرفوضة', () => L.dateRange('custom', '2026-01-01', ''));
}


// ===== طين A/B + مزامنة =====
{
  const S2 = L.createState(), ad = S2.users[0], us = S2.users[1];
  const ja = L.addItem(S2, ad, { name: 'طين أ جردل', unit: 'جردل' });
  const sh = L.addItem(S2, ad, { name: 'طين ب شوال', unit: 'شوال', hasExpiry: false });
  const ro = L.addItem(S2, ad, { name: 'طين ب رول', unit: 'رول', hasExpiry: false });
  throws('طين A/B بطرف واحد مرفوض', () => L.addItem(S2, ad, { name: 'ناقص', kind: 'ab', components: [{ itemId: ja.id, qty: 1 }] }));
  throws('طين A/B بنفس المادة مرفوض', () => L.addItem(S2, ad, { name: 'مكرر', kind: 'ab', components: [{ itemId: ja.id, qty: 1 }, { itemId: ja.id, qty: 1 }] }));
  const ab = L.addItem(S2, ad, { name: 'طين عزل A/B', kind: 'ab', components: [{ itemId: ja.id, qty: 1 }, { itemId: sh.id, qty: 2 }] });
  ok('طين A/B وحدة مجموعة وطرفان A/B', ab.unit === 'مجموعة' && ab.components[0].part === 'A' && ab.components[1].part === 'B');
  L.receive(S2, us, { itemId: ja.id, warehouseId: 'w1', qty: 10, expiry: '2027-01-01', receiptNo: 'AB1' });
  L.receive(S2, us, { itemId: ja.id, warehouseId: 'w1', qty: 5, expiry: '2028-01-01', receiptNo: 'AB2' });
  L.receive(S2, us, { itemId: sh.id, warehouseId: 'w1', qty: 12, receiptNo: 'AB3' });
  const st = L.abStatus(S2, ab.id, 'w1');
  ok('مجموعات كاملة = min(15, 12/2)=6', st.completeSets === 6 && L.balance(S2, ab.id, 'w1') === 6);
  ok('عدم توازن وفائض A=9 والمحدد B', st.imbalanced && st.parts[0].surplus === 9 && st.limiting[0].part === 'B' && !!st.warning);
  ok('تنبيه عدم توازن في alerts', L.alerts(S2).abImbalanced.length === 1);
  throws('صرف مجموعات أكثر من الكاملة مرفوض بلا سالب', () => L.issue(S2, us, { itemId: ab.id, warehouseId: 'w1', qty: 7 }));
  const mvAB = L.issue(S2, us, { itemId: ab.id, warehouseId: 'w1', qty: 3 });
  ok('صرف A/B خصم الطرفين FEFO', L.balance(S2, ja.id, 'w1') === 12 && L.balance(S2, sh.id, 'w1') === 6 &&
    mvAB.batches.some(p => p.itemId === ja.id && p.expiry === '2027-01-01'));
  const ab2 = L.addItem(S2, ad, { name: 'طين رول A/B', kind: 'ab', components: [{ itemId: ja.id, qty: 2 }, { itemId: ro.id, qty: 1 }] });
  L.receive(S2, us, { itemId: ro.id, warehouseId: 'w1', qty: 4, receiptNo: 'AB4' });
  ok('جردل+رول بنسبة 2:1 مجموعات=4', L.abStatus(S2, ab2.id, 'w1').completeSets === 4);
  ok('abReport يجمع الأنظمة', L.abReport(S2).rows.length === 4);
  ok('validateState يقبل A/B', L.validateState(JSON.parse(JSON.stringify(S2))) === true);

  const Sync = require('./sync-core.js');
  const pend = Sync.pendingMovements(S2, []);
  ok('queue مزامنة فيها الحركات', pend.length >= S2.movements.length);
  const plan1 = Sync.planSync({}, pend, []);
  ok('مزامنة أولى تطبق الكل بلا تعارض', plan1.conflicts.length === 0 && plan1.applied.length === pend.length);
  const plan2 = Sync.planSync(plan1.balances, pend, pend.map(m => m.id));
  ok('إعادة مزامنة idempotent بلا تكرار', plan2.applied.every(a => a.duplicate));
  const evil = [{ id: 'm_evil', type: 'out_sale', itemId: ja.id, warehouseId: 'w1', qty: 999,
    batches: [{ itemId: ja.id, qty: 999 }] }];
  const plan3 = Sync.planSync(plan1.balances, evil, []);
  ok('صرف متزامن فوق رصيد الخادم تعارض لا سالب', plan3.conflicts.length === 1 &&
    Object.values(plan3.balances).every(v => v >= 0));
}

// ===== إصلاحات فحص نابليون c5bd39b =====
{
  const Sync = require('./sync-core.js');
  const fs = require('fs');
  // دفعات افتتاحية لنفس الصنف والمخزن بمعرفات مستقلة لا تضيع
  const stOpen = { batches: [
      { id: 'b1', itemId: 'i1', warehouseId: 'w1', qty: 3, openingQty: 10, source: 'opening', receivedAt: '2026-01-01', expiry: '2027-01-01' },
      { id: 'b2', itemId: 'i1', warehouseId: 'w1', qty: 7, openingQty: 7, source: 'opening', receivedAt: '2026-01-01', expiry: '2028-01-01' }],
    movements: [] };
  const pendOpen = Sync.pendingMovements(stOpen, []);
  ok('دفعتان افتتاحيتان بمعرفين مختلفين', pendOpen.length === 2 && pendOpen[0].id !== pendOpen[1].id);
  const planOpen = Sync.planSync({}, pendOpen, []);
  ok('رصيد افتتاحي مجموع الدفعتين 17', planOpen.balances['i1@w1'] === 17 && planOpen.conflicts.length === 0);
  // تالف غير معتمد: تعارض لا applied صامت، والمعتمد يخصم
  const dmg = status => [{ id: 'd1', type: 'req_damaged', status, itemId: 'i1', warehouseId: 'w1', qty: 2, batches: [{ itemId: 'i1', qty: 2 }] }];
  ok('تالف بلا حالة تعارض بلا خصم', Sync.planSync({ 'i1@w1': 5 }, dmg(undefined), []).conflicts.length === 1 &&
    Sync.planSync({ 'i1@w1': 5 }, dmg(undefined), []).balances['i1@w1'] === 5);
  ok('تالف معلق تعارض', Sync.planSync({ 'i1@w1': 5 }, dmg('pending'), []).applied.length === 0);
  const dmgSpoof = dmg(undefined); dmgSpoof[0].approvedBy = 'مزور';
  ok('approvedBy وحده لا يعتمد التالف', Sync.planSync({ 'i1@w1': 5 }, dmgSpoof, []).applied.length === 0);
  ok('تالف معتمد يخصم', Sync.planSync({ 'i1@w1': 5 }, dmg('approved'), []).balances['i1@w1'] === 3);
  // أنواع مفتوحة البادئة مرفوضة
  for (const t of ['in_evil', 'out_evil', 'transfer_evil', 'correction_evil', 'req_return'])
    ok('نوع مرفوض ' + t, Sync.planSync({}, [{ id: 'x1', type: t, itemId: 'i1', warehouseId: 'w1', qty: 1 }], []).conflicts.length === 1);
  // تحويل بلا وجهة أو لوجهة نفسها: لا item@undefined
  const tr = to => Sync.planSync({ 'i1@w1': 5 },
    [{ id: 't1', type: 'transfer', itemId: 'i1', warehouseId: 'w1', toWarehouseId: to, qty: 2, batches: [{ itemId: 'i1', qty: 2 }] }], []);
  ok('تحويل بلا وجهة تعارض ولا undefined', tr(undefined).conflicts.length === 1 &&
    !Object.keys(tr(undefined).balances).some(k => k.includes('undefined')));
  ok('تحويل لنفس المخزن تعارض', tr('w1').conflicts.length === 1);
  ok('تحويل صحيح ينقل', tr('w2').balances['i1@w1'] === 3 && tr('w2').balances['i1@w2'] === 2);
  // تصحيح يعكس الأصل فعليًا
  const outMv = { id: 'o1', type: 'out_sale', itemId: 'i1', warehouseId: 'w1', qty: 4, batches: [{ itemId: 'i1', qty: 4 }] };
  const corr = { id: 'c1', type: 'correction', itemId: 'i1', warehouseId: 'w1', qty: 4, originalId: 'o1', batches: [{ itemId: 'i1', qty: 4 }] };
  ok('تصحيح صرف يعيد الرصيد', Sync.planSync({ 'i1@w1': 6 }, [corr], ['o1'], [outMv]).balances['i1@w1'] === 10);
  const inMv = { id: 'n1', type: 'in_supplier', itemId: 'i1', warehouseId: 'w1', qty: 4, batches: [{ itemId: 'i1', qty: 4 }] };
  ok('تصحيح وارد يخصم', Sync.planSync({ 'i1@w1': 10 },
    [{ ...corr, id: 'c2', originalId: 'n1' }], ['n1'], [inMv]).balances['i1@w1'] === 6);
  ok('تصحيح وارد بعد صرف جزء تعارض لا سالب', Sync.planSync({ 'i1@w1': 2 },
    [{ ...corr, id: 'c3', originalId: 'n1' }], ['n1'], [inMv]).conflicts.length === 1);
  const trMv = { id: 't9', type: 'transfer', itemId: 'i1', warehouseId: 'w1', toWarehouseId: 'w2', qty: 3, batches: [{ itemId: 'i1', qty: 3 }] };
  const planCorrTr = Sync.planSync({ 'i1@w1': 2, 'i1@w2': 3 },
    [{ ...corr, id: 'c4', qty: 3, originalId: 't9', batches: [{ itemId: 'i1', qty: 3 }] }], ['t9'], [trMv]);
  ok('تصحيح تحويل يعيد للمصدر', planCorrTr.balances['i1@w1'] === 5 && planCorrTr.balances['i1@w2'] === 0);
  ok('تصحيح مكرر تعارض', Sync.planSync({ 'i1@w1': 10 }, [{ ...corr, id: 'c5' }], ['o1'],
    [outMv, { id: 'c0', type: 'correction', originalId: 'o1' }]).conflicts.length === 1);
  ok('تصحيح بلا أصل معروف تعارض بحل للمدير', /تجاهل/.test(
    Sync.planSync({}, [{ ...corr, id: 'c6', originalId: 'ghost' }], [], []).conflicts[0].reason));
  ok('إلغاء طلب معلق تصحيح بلا أثر يطبق', Sync.planSync({ 'i1@w1': 5 },
    [{ ...corr, id: 'c7', originalId: 'r1', originalType: 'req_damaged', originalStatus: 'pending', batches: [] }], [], []).applied.length === 1);
  // طلب مرتجع لا يدخل queue (أثره in_return)
  ok('req_return خارج queue المزامنة', Sync.pendingMovements(
    { batches: [], movements: [{ id: 'r2', type: 'req_return', status: 'approved' },
      { id: 'n2', type: 'in_return', status: undefined }] }, []).map(m => m.id).join() === 'n2');
  // PIN: بصمة لا نص، ترقية قديم، رفض افتراضي، تغيير رقم المستخدم
  const SP = L.createState();
  ok('PIN الافتراضي بصمة لا نص ويطلب تغييرًا', !JSON.stringify(SP.users).includes('"pin":') &&
    SP.users.every(u => u.pinHash && u.mustChangePin));
  ok('verifyPin يقبل الصحيح ويرفض الخاطئ', L.verifyPin(SP.users[0], '1234') && !L.verifyPin(SP.users[0], '9999'));
  const legacy = L.createState(); legacy.users[0] = { id: 'u1', name: 'المدير', role: 'admin', pin: '1234' };
  L.migrateState(legacy);
  ok('ترقية PIN نصي قديم لبصمة', !('pin' in legacy.users[0]) && L.verifyPin(legacy.users[0], '1234') &&
    legacy.users[0].mustChangePin === true);
  throws('رفض إعادة الرقم التجريبي', () => L.updateSettings(SP, SP.users[0], { pin: '1234' }));
  throws('رفض رقم قصير', () => L.updateSettings(SP, SP.users[0], { pin: '12' }));
  L.updateSettings(SP, SP.users[0], { pin: '9876', userPin: '6543' });
  ok('تغيير رقمي المدير والمستخدم يلغي طلب التغيير', SP.users.every(u => !u.mustChangePin) &&
    L.verifyPin(SP.users[0], '9876') && L.verifyPin(SP.users[1], '6543'));
  // نشر وEXE وSW: قوائم سماح ومسارات داخل الحزمة وكاش متجدد
  const pub = require('./build-public.js');
  ok('public قائمة سماح بلا اختبارات/مستندات', pub.FILES.every(f => fs.existsSync('public/' + f)) &&
    !fs.existsSync('public/test.js') && !fs.existsSync('public/README.md') && !fs.existsSync('public/desktop'));
  const deskPkg = JSON.parse(fs.readFileSync('desktop/package.json', 'utf8'));
  ok('EXE يضم app/** لا ../ المستبعدة', deskPkg.build.files.includes('app/**/*') &&
    !deskPkg.build.files.some(f => f.startsWith('../')) && fs.existsSync('desktop/app/index.html'));
  const sw = fs.readFileSync('sw.js', 'utf8');
  ok('SW كاش بإصدار وحذف قديم وشبكة أولًا', !sw.includes('sudaroof-v3') &&
    sw.includes('caches.delete') && sw.includes('skipWaiting'));
  const fn = fs.readFileSync('functions/api/sync.js', 'utf8');
  ok('خادم المزامنة قفل وbatch ذري', fn.includes('sync_lock') && fn.includes('DB.batch') &&
    fn.includes('dismissedIds'));
  ok('لا تلميح PIN في شاشة الدخول', !fs.readFileSync('index.html', 'utf8').includes('المدير 1234'));
}


// ===== إصلاحات لجنة ما بعد نابليون =====
{
  const Sync = require('./sync-core.js');
  const fs = require('fs');
  // تصحيح مزور الأجزاء يعكس الأصل فقط
  const outMv = { id: 'o9', type: 'out_sale', itemId: 'i1', warehouseId: 'w1', qty: 4, batches: [{ itemId: 'i1', qty: 4 }] };
  const forged = { id: 'cf', type: 'correction', itemId: 'i1', warehouseId: 'w1', qty: 4, originalId: 'o9',
    batches: [{ itemId: 'evil', qty: 1000000 }] };
  ok('تصحيح مزور الأجزاء يعكس 4 فقط', Sync.planSync({ 'i1@w1': 6 }, [forged], ['o9'], [outMv]).balances['i1@w1'] === 10);
  ok('ادعاء pending على أصل مطبق لا يلغي العكس', Sync.planSync({ 'i1@w1': 6 },
    [{ ...forged, id: 'cf2', originalType: 'req_damaged', originalStatus: 'pending', batches: [] }],
    ['o9'], [outMv]).balances['i1@w1'] === 10);
  ok('وارد بأجزاء صنف آخر مرفوض', Sync.planSync({}, [{ id: 'w9', type: 'in_supplier', itemId: 'i1',
    warehouseId: 'w1', qty: 5, batches: [{ itemId: 'i2', qty: 5 }] }], []).conflicts.length === 1);
  ok('صرف عادي مجموع أجزائه لا يساوي كميته مرفوض', Sync.planSync({ 'i1@w1': 100 },
    [{ id: 'w10', type: 'out_sale', itemId: 'i1', warehouseId: 'w1', qty: 100,
      batches: [{ itemId: 'i1', qty: 1 }] }], []).conflicts.length === 1);
  ok('كمية نصية أو منطقية مرفوضة', Sync.planSync({}, [{ id: 'w11', type: 'in_supplier', itemId: 'i1',
    warehouseId: 'w1', qty: '5' }], []).conflicts.length === 1 &&
    Sync.planSync({}, [{ id: 'w12', type: 'in_supplier', itemId: 'i1', warehouseId: 'w1', qty: true }], []).conflicts.length === 1);
  ok('صرف معلق مرسل مباشرة مرفوض', Sync.planSync({ 'i1@w1': 5 },
    [{ id: 'w13', type: 'out_sale', status: 'pending', itemId: 'i1', warehouseId: 'w1', qty: 1 }], []).conflicts.length === 1);
  // إلغاء مرتجع معتمد من الطلب: أصل التصحيح حركة الدخول، والخادم يطابق المحلي
  const SR = L.createState(), adR = SR.users[0], usR = SR.users[1];
  const itR = L.addItem(SR, adR, { name: 'صنف مرتجع', unit: 'جردل', hasExpiry: false });
  L.receive(SR, usR, { itemId: itR.id, warehouseId: 'w1', qty: 10, receiptNo: 'RR1' });
  const reqR = L.requestAdjust(SR, usR, { kind: 'return', itemId: itR.id, warehouseId: 'w1', qty: 3, receiptNo: 'RR2' });
  L.approveAdjust(SR, adR, reqR.id, true);
  L.cancelMovement(SR, adR, reqR.id, '');
  const pendR = Sync.pendingMovements(SR, []);
  const planR = Sync.planSync({}, pendR, []);
  ok('إلغاء مرتجع من الطلب: خادم=محلي=10 بلا تعارض', L.balance(SR, itR.id, 'w1') === 10 &&
    planR.balances[itR.id + '@w1'] === 10 && planR.conflicts.length === 0);
  // إلغاء تالف معتمد قبل المزامنة يتعادل
  const SD = L.createState(), adD = SD.users[0], usD = SD.users[1];
  const itD = L.addItem(SD, adD, { name: 'صنف تالف', unit: 'جردل', hasExpiry: false });
  L.receive(SD, usD, { itemId: itD.id, warehouseId: 'w1', qty: 10, receiptNo: 'DD1' });
  const reqD = L.requestAdjust(SD, usD, { kind: 'damaged', itemId: itD.id, warehouseId: 'w1', qty: 2 });
  L.approveAdjust(SD, adD, reqD.id, true);
  L.cancelMovement(SD, adD, reqD.id, '');
  const planD = Sync.planSync({}, Sync.pendingMovements(SD, []), []);
  ok('إلغاء تالف معتمد قبل المزامنة: خادم=محلي=10', planD.balances[itD.id + '@w1'] === 10 && planD.conflicts.length === 0);
  const fn = fs.readFileSync('functions/api/sync.js', 'utf8');
  ok('خادم: json_each بمعامل واحد وCORS وتجاهل لتعارض موجود فقط',
    fn.includes('json_each') && fn.includes('onRequestOptions') && fn.includes('sync_conflicts WHERE id IN'));
  const sw2 = fs.readFileSync('sw.js', 'utf8');
  ok('SW يخزّن الناجح فقط وfallback للتنقل فقط', sw2.includes('res.ok') && sw2.includes("mode === 'navigate'"));
  throws('رقما المدير والمستخدم متطابقان مرفوضان', () => {
    const SX = L.createState(); L.updateSettings(SX, SX.users[0], { pin: '9876', userPin: '9876' }); });
}


// ===== homeStats: تعريف نابليون للرئيسية =====
{
  const SH = L.createState(), adH = SH.users[0], usH = SH.users[1];
  const aH = L.addItem(SH, adH, { name: 'متوفر رئيسي', unit: 'جردل', hasExpiry: true });
  const bH = L.addItem(SH, adH, { name: 'نافد', unit: 'جردل', hasExpiry: true });
  const cH = L.addItem(SH, adH, { name: 'منتهي فقط', unit: 'جردل', hasExpiry: true });
  const dH = L.addItem(SH, adH, { name: 'متوفر خرطوم', unit: 'رول', hasExpiry: false });
  L.receive(SH, usH, { itemId: aH.id, warehouseId: 'w1', qty: 5, receiptNo: 'H1', expiry: '2030-01-01' });
  L.receive(SH, usH, { itemId: cH.id, warehouseId: 'w1', qty: 3, receiptNo: 'H2', expiry: '2020-01-01' });
  L.receive(SH, usH, { itemId: dH.id, warehouseId: 'w2', qty: 2, receiptNo: 'H3' });
  SH.batches.push({ id: 'hb-unknown', itemId: aH.id, warehouseId: 'w2', qty: 4, unknownExpiry: true,
    expiry: '2099-12-31', receivedAt: '2026-01-01', source: 'opening' });
  L.addItem(SH, adH, { name: 'مركب لا يُعد', unit: 'نظام', composite: true,
    components: [{ itemId: aH.id, qty: 1 }, { itemId: dH.id, qty: 1 }] });
  const hs = L.homeStats(SH);
  ok('homeStats أصناف مفردة فقط بلا مركب', hs.singularItems === 4);
  ok('homeStats متوفر قابل للصرف في أي مخزن والمنتهي نافد', hs.availableItems === 2 && hs.outItems === 2);
  ok('homeStats مجهول الصلاحية دفعات موحد مع تنبيه الإعداد', hs.unknownBatches === 1 && hs.unknownItems === 1);
  ok('homeStats تفصيل المخزنين', hs.perWarehouse[0].availableItems === 1 &&
    hs.perWarehouse[1].availableItems === 2 && hs.perWarehouse[1].unknownBatches === 1);
  const appSrc = require('fs').readFileSync('app.js', 'utf8');
  ok('الرئيسية: خطر قبل البلاطات وشريط حالة وزر إكمال الإعداد',
    appSrc.indexOf('دفعة منتهية الصلاحية ومجمدة') < appSrc.indexOf('class="tiles"') &&
    appSrc.includes('statstrip') && appSrc.includes('إكمال الإعداد') &&
    appSrc.includes('صنف مفرد متوفر'));
}


{
  const SF = L.createState(), adF = SF.users[0], usF = SF.users[1];
  const aF = L.addItem(SF, adF, { name: 'متوفر فلتر', unit: 'جردل', hasExpiry: true });
  const cF = L.addItem(SF, adF, { name: 'منتهي فلتر', unit: 'جردل', hasExpiry: true });
  const dF = L.addItem(SF, adF, { name: 'خرطوم فلتر', unit: 'رول', hasExpiry: false });
  L.receive(SF, usF, { itemId: aF.id, warehouseId: 'w1', qty: 5, receiptNo: 'F1', expiry: '2030-01-01' });
  L.receive(SF, usF, { itemId: cF.id, warehouseId: 'w1', qty: 3, receiptNo: 'F2', expiry: '2020-01-01' });
  L.receive(SF, usF, { itemId: dF.id, warehouseId: 'w2', qty: 2, receiptNo: 'F3' });
  L.addItem(SF, adF, { name: 'مركب فلتر', unit: 'نظام', composite: true,
    components: [{ itemId: aF.id, qty: 1 }, { itemId: dF.id, qty: 1 }] });
  const hsF = L.homeStats(SF);
  ok('عدد بلاطة المتوفر يطابق قائمتها', L.searchSort(SF, '', 'name', 'asc', 'available').length === hsF.availableItems);
  ok('عدد بلاطة النافد يطابق قائمتها والمنتهي فيها', L.searchSort(SF, '', 'name', 'asc', 'out').length === hsF.outItems &&
    L.searchSort(SF, '', 'name', 'asc', 'out')[0].item.id === cF.id);
}

console.log('\nالمجموع النهائي: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
