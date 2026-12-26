-- قفل مزامنة واحد لمنع سباق طلبين متزامنين على أرصدة الخادم
CREATE TABLE IF NOT EXISTS sync_lock (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  token TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
