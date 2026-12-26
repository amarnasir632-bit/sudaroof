// Cloudflare Pages Function: POST /api/sync — جاهز لكن لا يُفعّل قبل تأكيد الشركة.
// يتطلب binding DB (D1 sudaroof) وسر SYNC_TOKEN في إعدادات Cloudflare فقط.
import core from '../../sync-core.js';
export async function onRequestPost({ request, env }) {
  if (!env.SYNC_TOKEN || request.headers.get('authorization') !== 'Bearer ' + env.SYNC_TOKEN)
    return Response.json({ error: 'غير مصرح. المزامنة غير مفعلة أو الرمز غير صحيح.' }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (!body || !Array.isArray(body.movements))
    return Response.json({ error: 'طلب مزامنة غير صحيح.' }, { status: 400 });
  const rows = await env.DB.prepare('SELECT item_id, warehouse_id, qty FROM sync_balances').all();
  const balances = {};
  for (const r of rows.results) balances[r.item_id + '@' + r.warehouse_id] = r.qty;
  const knownRows = await env.DB.prepare('SELECT id FROM sync_movements').all();
  const plan = core.planSync(balances, body.movements, knownRows.results.map(r => r.id));
  const stmts = [];
  for (const a of plan.applied) {
    if (a.duplicate) continue;
    const m = body.movements.find(x => x.id === a.id);
    stmts.push(env.DB.prepare('INSERT OR IGNORE INTO sync_movements (id,device_id,type,item_id,warehouse_id,qty,payload) VALUES (?,?,?,?,?,?,?)')
      .bind(m.id, body.deviceId || '', m.type, m.itemId, m.warehouseId, m.qty, JSON.stringify(m)));
  }
  for (const [k, qty] of Object.entries(plan.balances)) {
    const [itemId, warehouseId] = k.split('@');
    stmts.push(env.DB.prepare('INSERT INTO sync_balances (item_id,warehouse_id,qty) VALUES (?,?,?) ON CONFLICT(item_id,warehouse_id) DO UPDATE SET qty=excluded.qty')
      .bind(itemId, warehouseId, qty));
  }
  for (const c of plan.conflicts)
    stmts.push(env.DB.prepare('INSERT OR REPLACE INTO sync_conflicts (id,device_id,reason,payload) VALUES (?,?,?,?)')
      .bind(c.id, body.deviceId || '', c.reason, JSON.stringify(body.movements.find(x => x.id === c.id) || {})));
  if (stmts.length) await env.DB.batch(stmts);
  return Response.json({ applied: plan.applied.map(a => a.id), conflicts: plan.conflicts });
}
