// سوداروف — مزامنة العميل: queue محلية، رفع عند عودة النت، معطلة افتراضيًا
// لا تُفعّل قبل تأكيد الشركة البيانات وضبط SYNC_TOKEN على Cloudflare.
(function () {
  'use strict';
  const KEY = 'sudaroof_sync_v1';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = v => localStorage.setItem(KEY, JSON.stringify(v));
  function status(state) {
    const s = load();
    const pending = window.SudaroofSync.pendingMovements(state, s.syncedIds || []);
    return { enabled: !!s.enabled, pending: pending.length, conflicts: s.conflicts || [],
      lastSync: s.lastSync || null, online: navigator.onLine };
  }
  async function syncNow(state) {
    const s = load();
    if (!s.enabled) throw new Error('المزامنة غير مفعلة بعد. تُفعّل بعد تأكيد الشركة البيانات وضبط رمز المزامنة.');
    if (!navigator.onLine) throw new Error('لا يوجد اتصال بالإنترنت الآن. الحركات محفوظة محليًا وستُرفع عند عودة الاتصال.');
    const pending = window.SudaroofSync.pendingMovements(state, s.syncedIds || []);
    if (!pending.length) return { applied: [], conflicts: s.conflicts || [] };
    const res = await fetch((s.endpoint || 'https://sudaroof.pages.dev/api/sync'), { method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (s.token || '') },
      body: JSON.stringify({ deviceId: s.deviceId || (s.deviceId = 'dev_' + Math.random().toString(36).slice(2)), movements: pending }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'فشلت المزامنة. الحركات ما زالت محفوظة محليًا؛ حاول مرة أخرى عند استقرار الاتصال.');
    s.syncedIds = [...new Set([...(s.syncedIds || []), ...(data.applied || [])])];
    s.conflicts = data.conflicts || []; s.lastSync = new Date().toISOString(); save(s);
    return data;
  }
  function setEnabled(enabled, token, endpoint) {
    const s = load(); s.enabled = !!enabled;
    if (token != null) s.token = token;
    if (endpoint != null) s.endpoint = endpoint;
    save(s); return status({ movements: [] });
  }
  window.SudaroofClientSync = { status, syncNow, setEnabled };
  window.addEventListener('online', () => {
    const s = load();
    if (s.enabled && window.__sudaroofState) syncNow(window.__sudaroofState).catch(() => {});
  });
})();
