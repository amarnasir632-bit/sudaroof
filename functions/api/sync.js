// Cloudflare Pages Function: POST /api/sync — جاهز لكن لا يُفعّل قبل تأكيد الشركة.
// يتطلب binding DB (D1 sudaroof) وسر SYNC_TOKEN في إعدادات Cloudflare فقط.
// ذرية: قفل مزامنة واحد يمنع سباق قراءة-تخطيط-كتابة، والكتابة مشروطة ببقاء
// القفل لنا (fencing) داخل DB.batch واحدة فلا تطبيق جزئي ولا كتابة فوق غيرنا.
import core from '../../sync-core.js';
const MAX_MOVEMENTS = 200;
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-max-age': '86400'
};
const json = (obj, status = 200) => Response.json(obj, { status, headers: CORS });
export async function onRequestOptions() { return new Response(null, { status: 204, headers: CORS }); }
export async function onRequestPost({ request, env }) {
  if (!env.SYNC_TOKEN || request.headers.get('authorization') !== 'Bearer ' + env.SYNC_TOKEN)
    return json({ error: 'غير مصرح. المزامنة غير مفعلة أو الرمز غير صحيح.' }, 401);
  const body = await request.json().catch(() => null);
  if (!body || !Array.isArray(body.movements) || body.movements.length > MAX_MOVEMENTS ||
      (body.dismissedIds != null && !Array.isArray(body.dismissedIds)) ||
      (body.deviceId != null && typeof body.deviceId !== 'string'))
    return json({ error: 'طلب مزامنة غير صحيح أو أكبر من الحد. قسّم الحركات وحاول مرة أخرى.' }, 400);
  const dismissedIds = [...new Set((body.dismissedIds || [])
    .filter(x => typeof x === 'string' && x && x.length <= 200))].slice(0, MAX_MOVEMENTS);
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS sync_lock (
    id INTEGER PRIMARY KEY CHECK (id = 1), token TEXT NOT NULL, expires_at INTEGER NOT NULL)`).run();
  const now = Date.now(), lockToken = crypto.randomUUID();
  await env.DB.prepare('DELETE FROM sync_lock WHERE id = 1 AND expires_at < ?').bind(now).run();
  try {
    await env.DB.prepare('INSERT INTO sync_lock (id, token, expires_at) VALUES (1, ?, ?)')
      .bind(lockToken, now + 120000).run();
  } catch {
    return json({ error: 'مزامنة أخرى جارية الآن من جهاز آخر. انتظر قليلًا ثم حاول مرة أخرى؛ حركاتك محفوظة محليًا.' }, 409);
  }
  const lockAlive = `EXISTS (SELECT 1 FROM sync_lock WHERE id = 1 AND token = ? AND expires_at > ?)`;
  try {
    const rows = await env.DB.prepare('SELECT item_id, warehouse_id, qty FROM sync_balances').all();
    const balances = {};
    for (const r of rows.results) balances[r.item_id + '@' + r.warehouse_id] = r.qty;
    // معامل مربوط واحد عبر json_each مهما كبرت الدفعة (حد D1 مئة معامل)
    const wanted = [...new Set(body.movements.flatMap(m => [m && m.id, m && m.originalId])
      .filter(x => typeof x === 'string' && x))];
    let knownMovements = [];
    if (wanted.length) {
      const wantedJson = JSON.stringify(wanted);
      const knownRows = await env.DB.prepare(
        `SELECT payload FROM sync_movements
         WHERE id IN (SELECT value FROM json_each(?))
            OR json_extract(payload, '$.originalId') IN (SELECT value FROM json_each(?))`)
        .bind(wantedJson, wantedJson).all();
      knownMovements = knownRows.results.map(r => { try { return JSON.parse(r.payload); } catch { return null; } })
        .filter(Boolean);
    }
    const plan = core.planSync(balances, body.movements, knownMovements.map(m => m.id), knownMovements);
    const stmts = [], guard = [lockToken, Date.now()];
    for (const a of plan.applied) {
      if (a.duplicate) continue;
      const m = body.movements.find(x => x && x.id === a.id);
      stmts.push(env.DB.prepare(`INSERT INTO sync_movements
        (id,device_id,type,item_id,warehouse_id,qty,payload)
        SELECT ?,?,?,?,?,?,? WHERE ${lockAlive}`)
        .bind(m.id, body.deviceId || '', m.type, m.itemId, m.warehouseId, m.qty, JSON.stringify(m), ...guard));
      stmts.push(env.DB.prepare(`DELETE FROM sync_conflicts WHERE id = ? AND ${lockAlive}`)
        .bind(m.id, ...guard));
    }
    for (const k of plan.changedKeys) {
      const at = k.lastIndexOf('@');
      stmts.push(env.DB.prepare(`INSERT INTO sync_balances (item_id,warehouse_id,qty)
        SELECT ?,?,? WHERE ${lockAlive}
        ON CONFLICT(item_id,warehouse_id) DO UPDATE SET qty=excluded.qty`)
        .bind(k.slice(0, at), k.slice(at + 1), plan.balances[k], ...guard));
    }
    for (const c of plan.conflicts)
      if (c.id) stmts.push(env.DB.prepare(`INSERT OR REPLACE INTO sync_conflicts
        (id,device_id,reason,payload) SELECT ?,?,?,? WHERE ${lockAlive}`)
        .bind(c.id, body.deviceId || '', c.reason,
          JSON.stringify(body.movements.find(x => x && x.id === c.id) || {}), ...guard));
    // تجاهل بقرار مدير: لتعارض موجود على الخادم فقط، ويُحفظ أصله فلا يزدوج التصحيح
    const dismissedAck = [];
    if (dismissedIds.length) {
      const rowsC = await env.DB.prepare(
        `SELECT id, payload FROM sync_conflicts WHERE id IN (SELECT value FROM json_each(?))`)
        .bind(JSON.stringify(dismissedIds)).all();
      for (const r of rowsC.results) {
        let payload = {}; try { payload = JSON.parse(r.payload); } catch {}
        dismissedAck.push(r.id);
        stmts.push(env.DB.prepare(`DELETE FROM sync_conflicts WHERE id = ? AND ${lockAlive}`)
          .bind(r.id, ...guard));
        stmts.push(env.DB.prepare(`INSERT OR IGNORE INTO sync_movements
          (id,device_id,type,item_id,warehouse_id,qty,payload)
          SELECT ?,?, 'dismissed', '', '', 0, ? WHERE ${lockAlive}`)
          .bind(r.id, body.deviceId || '',
            JSON.stringify({ ...payload, id: r.id, type: 'dismissed', by: 'manager' }), ...guard));
      }
    }
    if (stmts.length) await env.DB.batch(stmts);
    // إن فقدنا القفل أثناء العمل لم تُكتب الحركات؛ أخبر العميل ليعيد المحاولة
    const newIds = plan.applied.filter(a => !a.duplicate).map(a => a.id);
    if (newIds.length) {
      const check = await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM sync_movements WHERE id IN (SELECT value FROM json_each(?))`)
        .bind(JSON.stringify(newIds)).first();
      if (!check || check.n < newIds.length)
        return json({ error: 'انقطعت المزامنة أثناء الكتابة ولم تُطبق الدفعة. حركاتك محفوظة محليًا؛ حاول مرة أخرى.' }, 409);
    }
    return json({ applied: plan.applied.map(a => a.id), conflicts: plan.conflicts, dismissedAck });
  } finally {
    await env.DB.prepare('DELETE FROM sync_lock WHERE id = 1 AND token = ?').bind(lockToken).run()
      .catch(() => {});
  }
}
