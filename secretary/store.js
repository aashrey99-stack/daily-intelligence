/* Storage: people are packed into 64 shard documents, each chat is one document, settings are one document. */
const NS = 64, shardOf = id => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return 's' + h % NS; };
let db = null, P = new Map(), S = defaults(), demo = false, ready = false, live = null, storeNote = '';
const chats = new Map(), dirty = new Map(); let flushing = null, cacheS = new Map(), voice = null;
function defaults() { return { me: '', aliases: [], ambitions: '', targets: [], weights: Object.fromEntries(DIMS.map(d => [d[0], d[2]])), history: [], style: '', gaps: null }; }
const sc = p => { let x = cacheS.get(p.id); if (!x) cacheS.set(p.id, x = score(p, S)); return x; };
const all = () => [...P.values()].map(p => ({ p, s: sc(p) }));
const wait = ms => new Promise(r => setTimeout(r, ms));

function queue(path, build) { if (demo) return; dirty.set(path, build); if (!flushing) flushing = flush().finally(() => flushing = null); return flushing; }
async function flush() {
  while (dirty.size) {
    const [path, build] = dirty.entries().next().value; dirty.delete(path);
    if (!db) { storeNote = 'Not saved: Secretary cannot reach its storage. Close it and open it again.'; toast(storeNote); return; }
    let done = false;
    for (let i = 0; i < 4 && !done; i++) try { await db.doc(path).set(build()); done = true; }
      catch (e) { if (i === 3 || !['unavailable', 'resource_exhausted'].includes(e.code)) { if (!dirty.has(path)) dirty.set(path, build); storeNote = e.code === 'quota_exceeded' ? 'Storage is full. Delete some people or chats.' : 'Your last change has not been saved yet. It will retry with your next change.'; toast(storeNote); render(); return; } await wait(700 * 2 ** i); }
    storeNote = '';
  }
}
const shardBody = s => { const p = {}; for (const x of P.values()) if (shardOf(x.id) === s) p[x.id] = x; return { p }; };
function savePeople(list) { for (const p of list) { P.set(p.id, p); cacheS.delete(p.id); } for (const s of new Set(list.map(p => shardOf(p.id)))) queue('people/' + s, () => shardBody(s)); return flushing; }
const save = p => savePeople([p]);
async function unpack(k, id) { packs.delete(k); const d = (await db.doc('packs/' + k).get()).data(); if (!d?.c?.[id]) return; const c = { ...d.c }; delete c[id]; await db.doc('packs/' + k).set({ c }); }
let unpacking = Promise.resolve();
function removePerson(id) {
  const k = P.get(id)?.pack; if (k && !demo && db) unpacking = unpacking.then(() => unpack(k, id)).catch(() => toast('The chat could not be deleted. Try again'));
  P.delete(id); cacheS.delete(id); chats.delete(id); const touched = [];
  for (const p of P.values()) if (p.links.some(l => l.to === id)) { p.links = p.links.filter(l => l.to !== id); touched.push(p); }
  const s = shardOf(id); queue('people/' + s, () => shardBody(s)); if (touched.length) savePeople(touched);
  if (voice?.by?.[id]) { delete voice.by[id]; queue('meta/voice', () => voice); }
  if (!demo && db) db.doc('chats/' + id).delete().catch(() => toast('The chat could not be deleted. Try again'));
}
function saveS() { cacheS.clear(); queue('meta/settings', () => ({ ...S })); }
const packs = new Map();             // each pack holds many chats, so read it once
const readPack = k => { if (!packs.has(k)) packs.set(k, db.doc('packs/' + k).get().then(d => d.data()?.c, e => { packs.delete(k); throw e; })); return packs.get(k); };
async function loadChat(id, own) {
  if (chats.has(id)) return chats.get(id); if (demo || !db) return [];
  let m = own && !own.has(id) ? null : (await db.doc('chats/' + id).get()).data()?.m; const k = P.get(id)?.pack; if (!m && k) m = (await readPack(k))?.[id];   // bulk imports share pack documents until a chat changes
  m = JSON.parse(JSON.stringify(m || [])); chats.set(id, m); return m;
}
async function saveChat(id, msgs) {
  const old = await loadChat(id), full = mergeMessages(old, msgs), m = capMessages(full); chats.set(id, m); queue('chats/' + id, () => ({ m })); return full;
}
async function loadVoice() {
  if (voice) return voice; if (demo) return voice = { by: Object.fromEntries([...chats].map(([k, m]) => [k, m.filter(x => x[1]).map(x => x[2])])) };
  let v = null; if (db) v = (await db.doc('meta/voice').get()).data(); return voice = v ? JSON.parse(JSON.stringify(v)) : { by: {} };
}
async function learnVoice(id, m) {
  const mine = m.filter(x => x[1] && x[2].length > 3 && x[2].length < 400).slice(-25).map(x => x[2]); if (!mine.length) return;
  const v = await loadVoice(); v.by[id] = mine; const ks = Object.keys(v.by).filter(k => k !== id); let size = bytes(JSON.stringify(v)); while (ks.length && (ks.length > 139 || size > 200000)) { const k = ks.shift(); size -= bytes(JSON.stringify(v.by[k])) + k.length + 4; delete v.by[k]; } queue('meta/voice', () => v);
}
async function boot() {
  const timer = setTimeout(() => { if (!ready) { storeNote = 'Your saved data is taking longer than usual to load. Secretary will show it when it arrives.'; render(); } }, 10000);
  try { db = window.claude?.use ? await window.claude.use('db') : null; } catch { db = null; }
  if (!db) { clearTimeout(timer); ready = true; storeNote = 'Secretary cannot reach its database here, so nothing will be saved. Close it and open it again.'; render(); return; }
  let gotP = false, gotS = false; const done = () => { if (gotP && gotS && !ready) { ready = true; clearTimeout(timer); storeNote = ''; snapshotHistory(); } scheduleRender(); };
  const fail = e => { clearTimeout(timer); storeNote = 'Secretary lost its connection to your saved data. Close and reopen it.'; render(); };
  db.collection('people').onSnapshot(q => {
    if (q.metadata.fromCache && !q.size) return;
    const next = new Map(), src = q.docs; const seen = new Set();
    for (const d of src) { seen.add(d.id); if (dirty.has('people/' + d.id) || d.metadata.hasPendingWrites) continue; const was = live?.get(d.id); if (was === d) { continue; } next.set(d.id, d); }
    live = new Map(src.map(d => [d.id, d]));
    const base = demo ? held.P : P;
    for (const [s, d] of next) {
      const body = d.data().p || {}; for (const id of [...base.keys()]) if (shardOf(id) === s && !body[id]) base.delete(id);
      for (const id in body) { const n = newPerson(JSON.parse(JSON.stringify({ ...body[id], id }))), o = base.get(id); if (!o || JSON.stringify(newPerson(o)) !== JSON.stringify(n)) base.set(id, n); }
    }
    if (!demo) cacheS.clear(); if (!q.metadata.fromCache) gotP = true; done();
  }, fail);
  db.doc('meta/settings').onSnapshot(d => {
    if (d.metadata.fromCache && !d.exists) return;
    if (d.exists && !d.metadata.hasPendingWrites && !dirty.has('meta/settings')) { const v = { ...defaults(), ...JSON.parse(JSON.stringify(d.data())) }; if (demo) held.S = v; else { S = v; cacheS.clear(); } }
    if (!d.metadata.fromCache) gotS = true; done();
  }, fail);
}
function snapshotHistory() {         // one point a day, so growth over time is real
  if (demo || !P.size) return; const h = S.history || [], t = today(); if (h.length && h[h.length - 1].d === t) return;
  const c = capital(all()); S.history = [...h, { d: t, n: [...P.values()].filter(p => !p.unmet).length, a: c.network, r: c.relation }].slice(-400); saveS();
}
let held = null;
function demoOn() { held = { P, S, chats: new Map(chats), voice }; const d = demoData(); demo = true; P = d.P; S = { ...defaults(), ...d.S }; chats.clear(); for (const k in d.C) chats.set(k, d.C[k]); voice = null; cacheS.clear(); }
function demoOff() { P = held.P; S = held.S; chats.clear(); for (const [k, v] of held.chats) chats.set(k, v); voice = held.voice; demo = false; held = null; cacheS.clear(); }
async function wipe() {
  if (demo) return; const ids = [...P.keys()];
  const chatDocs = (await db.collection('chats').limit(1000).get()).docs.map(d => d.id);
  for (let i = 0; i < NS; i++) if (live?.has('s' + i) || ids.some(x => shardOf(x) === 's' + i)) await db.doc('people/s' + i).delete();
  for (const id of new Set([...chatDocs, ...ids.filter(x => P.get(x).ib)])) await db.doc('chats/' + id).delete();
  for (const d of (await db.collection('packs').limit(1000).get()).docs) await db.doc('packs/' + d.id).delete();
  await db.doc('meta/voice').delete(); await db.doc('meta/settings').delete();
  P = new Map(); S = defaults(); chats.clear(); voice = null; cacheS.clear();
}
