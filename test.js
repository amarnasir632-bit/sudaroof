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
const count = L.createCount(S, user, 'w1', [{ itemId: a.id, actual: 18, damaged: 1 }]);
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
throws('جرد تالف أكبر من الفعلي مرفوض', () => L.createCount(S, user, 'w1', [{ itemId: a.id, actual: 2, damaged: 3 }]));
const expReq = L.requestAdjust(S, user, { kind: 'return', itemId: a.id, warehouseId: 'w1', qty: 1, expiry: '2021-01-01', party: 'عميل' });
ok('مرتجع منتهي له تحذير', !!expReq.warning);
throws('اعتماد مرتجع منتهي بلا تأكيد مرفوض', () => L.approveAdjust(S, admin, expReq.id, true));
L.approveAdjust(S, admin, expReq.id, true, { force: true });
ok('مرتجع منتهي معتمد بتأكيد دخل مجمدًا', L.balance(S, a.id, 'w1') === 18 && L.available(S, a.id, 'w1') === 17);
// تصحيح/إلغاء وUndo
const outMv = L.issue(S, user, { itemId: a.id, warehouseId: 'w1', qty: 2, type: 'sale' });
ok('صرف قبل الإلغاء', L.available(S, a.id, 'w1') === 15);
const corr = L.cancelMovement(S, user, outMv.id, 'خطأ إدخال');
ok('إلغاء صرف أعاد الرصيد وارتبط بالأصلية', L.available(S, a.id, 'w1') === 17 && corr.originalId === outMv.id && outMv.cancelledBy === corr.id);
throws('إلغاء مكرر مرفوض', () => L.cancelMovement(S, user, outMv.id));
const out2 = L.issue(S, user, { itemId: a.id, warehouseId: 'w1', qty: 1, type: 'sale' });
L.undoLast(S, user);
ok('Undo لآخر عملية', L.available(S, a.id, 'w1') === 17 && !!out2.cancelledBy);
throws('إلغاء وارد صُرف جزئيًا مرفوض', () => {
  const r = L.receive(S, user, { itemId: b.id, warehouseId: 'w1', qty: 2, type: 'supplier', receiptNo: 'RX1' });
  L.issue(S, user, { itemId: b.id, warehouseId: 'w1', qty: 2, type: 'sale' });
  L.cancelMovement(S, user, r.movement.id);
});
// إعداد أولي
const ob = { id: 'ob1', itemId: a.id, warehouseId: 'w1', qty: 1, production: null, expiry: '2099-12-31', unknownExpiry: true, receivedAt: '2026-01-01', source: 'opening', party: '' };
S.batches.push(ob);
L.setOpeningExpiry(S, admin, 'ob1', '2027-03-01', '2025-03-01');
ok('ضبط صلاحية رصيد افتتاحي', ob.expiry === '2027-03-01' && ob.unknownExpiry === false);
console.log(`\nالمجموع بعد إصلاحات المراجعة: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
