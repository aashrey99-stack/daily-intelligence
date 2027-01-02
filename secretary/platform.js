/* Runs Secretary outside Claude. People and chats live in this phone's own database (IndexedDB).
   AI is optional and uses the owner's own key. Nothing personal is ever sent to GitHub. */
{
const KEY = 'circle:key', getKey = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
const docs = new Map(), subs = new Set(), clone = x => JSON.parse(JSON.stringify(x));
const opened = new Promise((ok, no) => { const r = indexedDB.open('circle', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => ok(r.result); r.onerror = () => no({ code: 'revoked' }); });
const tx = async (mode, f) => { const d = await opened; return new Promise((ok, no) => { const t = d.transaction('docs', mode), q = f(t.objectStore('docs')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no({ code: t.error?.name === 'QuotaExceededError' ? 'quota_exceeded' : 'failed' }); }); };
const loaded = (async () => { const d = await opened; await new Promise((ok, no) => { const q = d.transaction('docs').objectStore('docs').openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return ok(); docs.set(c.key, c.value); c.continue(); }; q.onerror = () => no({ code: 'revoked' }); }); })();
const snaps = new Map(), snap = p => { const v = docs.get(p), o = snaps.get(p); if (o && o.v === v) return o.s; const s = { id: p.split('/').pop(), exists: v !== undefined, data: () => v, metadata: { fromCache: false, hasPendingWrites: false } }; snaps.set(p, { v, s }); return s; };
const emit = p => subs.forEach(f => f(p)), listen = (hit, give, bad) => { const f = p => hit(p) && give(); loaded.then(() => { subs.add(f); give(); }, e => bad?.(e)); return () => subs.delete(f); };
const doc = p => ({
  get: async () => { await loaded; return snap(p); },
  set: async v => { await loaded; v = clone(v); await tx('readwrite', s => s.put(v, p)); docs.set(p, v); emit(p); },
  delete: async () => { await loaded; await tx('readwrite', s => s.delete(p)); docs.delete(p); emit(p); },
  onSnapshot: (f, bad) => listen(x => x === p, () => f(snap(p)), bad) });
const collection = c => { const q = () => { const d = [...docs.keys()].filter(k => k.startsWith(c + '/')).sort().map(snap); return { docs: d, size: d.length, empty: !d.length, metadata: { fromCache: false } }; }, o = { limit: () => o, get: async () => { await loaded; return q(); }, onSnapshot: (f, bad) => listen(x => x.startsWith(c + '/'), () => f(q()), bad) }; return o; };

const parse = t => { t = t.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''); try { return JSON.parse(t); } catch { } const i = t.search(/[[{]/), j = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']')); try { return JSON.parse(t.slice(i, j + 1)); } catch { throw { code: 'invalid_json' }; } };
const post = async (url, headers, body, signal) => { let r; try { r = await fetch(url, { method: 'POST', signal, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }); } catch (e) { throw { code: signal?.aborted ? 'cancelled' : 'offline' }; } if (r.ok) return r.json(); throw { code: r.status === 429 ? 'rate_limited' : r.status === 401 || r.status === 403 ? 'bad_key' : r.status === 413 ? 'prompt_too_large' : 'request_failed', status: r.status }; };
const isGroq = () => getKey().startsWith('gsk_');
const isClaude = () => getKey().startsWith('sk-ant-');
async function json(prompt, o = {}) {
  const key = getKey(); if (!key) throw { code: 'bad_key' };
  if (isClaude()) {
    const r = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, { model: o.modelTier === 'quick' ? 'claude-haiku-5-5' : 'claude-sonnet-5-6', max_tokens: 12000, messages: [{ role: 'user', content: prompt }], ...(o.webSearch ? { tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 8 }] } : {}) }, o.signal);
    if (r.stop_reason === 'refusal') throw { code: 'refused' }; const c = r.content || [], i = c.findLastIndex(x => x.type !== 'text' && x.type !== 'thinking'); return parse(c.slice(i + 1).filter(x => x.type === 'text').map(x => x.text).join(''));
  }
  if (isGroq()) {                   // the free plan counts the prompt and the reply together against a small allowance per minute
    if (new TextEncoder().encode(prompt).length > 19500) throw { code: 'prompt_too_large' };
    let e1; for (const model of ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']) try {
      const r = await post('https://api.groq.com/openai/v1/chat/completions', { authorization: 'Bearer ' + key }, { model, messages: [{ role: 'user', content: prompt }], reasoning_effort: 'low', max_completion_tokens: 2300, response_format: { type: 'json_object' } }, o.signal);
      return parse(r.choices?.[0]?.message?.content || '');
    } catch (e) { e1 = e.status === 400 ? { code: 'invalid_json' } : e; if (e.code !== 'rate_limited' && !(e.status === 404 || e.status >= 500)) throw e1; }
    throw e1;
  }
  let err; for (const m of o.modelTier === 'quick' ? ['gemini-3.5-flash-lite'] : ['gemini-3.8-flash', 'gemini-3.5-flash-lite']) try {
    const r = await post(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { 'x-goog-api-key': key }, { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } }, o.signal);
    return parse((r.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join(''));
  } catch (e) { err = e.status === 400 ? { code: 'bad_key' } : e; if (e.code !== 'rate_limited' && !(e.status === 404 || e.status >= 500)) throw err; }
  throw err;
}
const sample = async p => ({ text: String(await json(p)) }); sample.json = json; sample.limits = async () => isClaude() ? { webSearch: { maxSearches: 8 } } : isGroq() ? { maxPromptBytes: 19500 } : {};

const save = async ({ filename, data }) => {
  const type = filename.endsWith('.ics') ? 'text/calendar' : 'application/json', f = new File([data], filename, { type });
  if (/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return { status: 'saved' }; } catch (e) { if (e.name === 'AbortError') throw { code: 'declined' }; } }
  const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); return { status: 'saved' };
};
self.claude = { use: async n => n === 'db' ? { doc, collection } : n === 'sample' ? (getKey() ? sample : null) : n === 'downloads' ? { save } : null };
self.CIRCLE = {
  installed: navigator.standalone === true || matchMedia('(display-mode: standalone)').matches,
  phone: /iPhone|iPad/.test(navigator.userAgent), kind: () => !getKey() ? '' : isClaude() ? 'Claude' : isGroq() ? 'Groq' : 'Gemini',
  setKey: k => { try { k ? localStorage.setItem(KEY, k) : localStorage.removeItem(KEY); return true; } catch { return false; } } };
navigator.storage?.persist?.().catch(() => { });
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  const had = navigator.serviceWorker.controller; let once = false;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => { }); })).catch(() => { });
  // a new version has arrived: show it at once, unless something is open that a reload would close
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had || once) return; once = true; const go = () => document.querySelector('.sheet') || /INPUT|TEXTAREA/.test(document.activeElement?.tagName || '') ? setTimeout(go, 2000) : location.reload(); go(); });
}
}
