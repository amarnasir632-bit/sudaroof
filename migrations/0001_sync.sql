-- سوداروف D1: مزامنة حركات (لا تُشغّل قبل تأكيد الشركة البيانات)
CREATE TABLE IF NOT EXISTS sync_movements (
  id TEXT PRIMARY KEY, device_id TEXT, type TEXT, item_id TEXT, warehouse_id TEXT,
  qty REAL, payload TEXT NOT NULL, applied_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sync_balances (
  item_id TEXT NOT NULL, warehouse_id TEXT NOT NULL, qty REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, warehouse_id), CHECK (qty >= 0)
);
CREATE TABLE IF NOT EXISTS sync_conflicts (
  id TEXT PRIMARY KEY, device_id TEXT, reason TEXT, payload TEXT,
  created_at TEXT DEFAULT (datetime('now')), resolved_at TEXT
);
