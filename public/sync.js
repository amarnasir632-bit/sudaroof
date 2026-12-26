// سوداروف — مزامنة العميل: queue محلية، رفع عند عودة النت، معطلة افتراضيًا
// لا تُفعّل قبل تأكيد الشركة البيانات وضبط SYNC_TOKEN على Cloudflare.
(function () {
  'use strict';
  const KEY = 'sudaroof_sync_v1', CHUNK = 200;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = v => localStorage.setItem(KEY, JSON.stringify(v));
  let syncing = false;
  const doneIds = s => [...(s.syncedIds || []), ...(s.dismissedIds || [])];
  function status(state) {
    const s = load();
    const pending = window.SudaroofSync.pendingMovements(state, doneIds(s));
    return { enabled: !!s.enabled, pending: pending.length, conflicts: s.conflicts || [],
      lastSync: s.lastSync || null, online: navigator.onLine };
  }
  async function syncNow(state) {
    if (syncing) throw new Error('المزامنة جارية الآن. انتظر حتى تنتهي ثم راجع النتيجة.');
    const s = load();
    if (!s.enabled) throw new Error('المزامنة غير مفعلة بعد. تُفعّل بعد تأكيد الشركة البيانات وضبط رمز المزامنة.');
    if (!s.token) throw new Error('رمز المزامنة غير محفوظ. اكتبه من جديد في الإعدادات ثم فعّل المزامنة.');
    if (!navigator.onLine) throw new Error('لا يوجد اتصال بالإنترنت الآن. الحركات محفوظة محليًا وستُرفع عند عودة الاتصال.');
    const pending = window.SudaroofSync.pendingMovements(state, doneIds(s));
    if (!pending.length && !(s.pendingDismissed || []).length)
      return { applied: [], conflicts: s.conflicts || [] };
    syncing = true;
    const appliedAll = [], conflictById = new Map((s.conflicts || []).map(c => [c.id, c]));
    try {
      const chunks = [];
      for (let i = 0; i < pending.length; i += CHUNK) chunks.push(pending.slice(i, i + CHUNK));
      if (!chunks.length) chunks.push([]);
      for (let i = 0; i < chunks.length; i++) {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 30000);
        let res;
        try { res = await fetch(s.endpoint || 'https://sudaroof.pages.dev/api/sync', { method: 'POST', signal: ctl.signal,
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + s.token },
          body: JSON.stringify({ deviceId: s.deviceId || (s.deviceId =
              'dev_' + (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2))),
            movements: chunks[i],
            dismissedIds: i === 0 ? (s.pendingDismissed || []) : [] }) }); }
        catch (e) { const err = new Error(e.name === 'AbortError'
          ? 'تأخر رد خادم المزامنة. الحركات محفوظة محليًا؛ حاول مرة أخرى عند استقرار الاتصال.'
          : 'تعذر الوصول لخادم المزامنة. الحركات محفوظة محليًا؛ حاول مرة أخرى عند عودة الاتصال.');
          err.applied = appliedAll; throw err; }
        finally { clearTimeout(timer); }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) { const err = new Error(data.error ||
          'فشلت المزامنة. الحركات ما زالت محفوظة محليًا؛ حاول مرة أخرى عند استقرار الاتصال.');
          err.applied = appliedAll; throw err; }
        const sentIds = new Set(chunks[i].map(m => m.id));
        if (!Array.isArray(data.applied) || !Array.isArray(data.conflicts) ||
            data.applied.some(id => !sentIds.has(id)))
          throw new Error('رد خادم المزامنة غير مفهوم، فلم نعلّم أي حركة كمزامَنة. حاول مرة أخرى أو راجع المدير.');
        appliedAll.push(...(data.applied || []));
        s.syncedIds = [...new Set([...(s.syncedIds || []), ...(data.applied || [])])];
        for (const id of data.applied || []) conflictById.delete(id);
        for (const c of data.conflicts || []) conflictById.set(c.id, c);
        if (i === 0 && Array.isArray(data.dismissedAck))
          s.pendingDismissed = (s.pendingDismissed || []).filter(id => !data.dismissedAck.includes(id));
        s.conflicts = [...conflictById.values()]; s.lastSync = new Date().toISOString(); save(s);
      }
      return { applied: appliedAll, conflicts: s.conflicts };
    } finally { syncing = false; }
  }
  function setEnabled(enabled, token, endpoint) {
    const s = load();
    if (enabled && !(token || s.token))
      throw new Error('اكتب رمز المزامنة أولًا. الرمز يضبطه المدير في Cloudflare ولا يُشارك.');
    if (endpoint != null && endpoint !== '' &&
        !/^https:\/\//.test(endpoint) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(endpoint))
      throw new Error('عنوان المزامنة يجب أن يكون HTTPS. صحّح العنوان ثم حاول مرة أخرى.');
    s.enabled = !!enabled;
    if (token) s.token = token; // فارغ لا يمسح المحفوظ
    if (endpoint) s.endpoint = endpoint;
    save(s); return status({ movements: [] });
  }
  /** قرار مدير: تجاهل تعارض بعد مراجعته وتسويته؛ يُبلَّغ الخادم عند المزامنة التالية. */
  function dismissConflict(id) {
    const s = load();
    s.dismissedIds = [...new Set([...(s.dismissedIds || []), id])];
    s.pendingDismissed = [...new Set([...(s.pendingDismissed || []), id])];
    s.conflicts = (s.conflicts || []).filter(c => c.id !== id);
    save(s);
  }
  function disable() { const s = load(); s.enabled = false; delete s.token; save(s); }
  window.SudaroofClientSync = { status, syncNow, setEnabled, dismissConflict, disable };
  window.addEventListener('online', () => {
    const s = load();
    if (s.enabled && window.__sudaroofState) syncNow(window.__sudaroofState).catch(() => {});
  });
})();
