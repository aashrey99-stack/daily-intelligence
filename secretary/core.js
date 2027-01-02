/* Secretary core: data model, scoring, reminders and importers. No DOM in here, so it can be tested in Node. */
const CATS = ['Friends', 'Friends / Coworkers', 'Professional', 'Family'];
const SUBS = ['Childhood friends', 'Close friends', 'Former colleagues', 'Current colleagues', 'Investors', 'Founders', 'Entrepreneurs', 'Mentors', 'Senior executives', 'Recruiters', 'Family relatives', 'Business associates'];
const CLUSTERS = ['Venture capital', 'Private equity', 'Founders', 'Entrepreneurs', 'Technology', 'Finance', 'Consumer', 'Healthcare', 'Corporate leadership', 'Government', 'Media', 'Academia'];
const PLATFORMS = ['WhatsApp', 'Instagram', 'LinkedIn', 'Email', 'Other'];
const DIMS = [
  ['standing', 'Professional standing', 25], ['influence', 'Influence and reach', 20], ['access', 'Access and opportunity', 20],
  ['rel', 'Relationship strength', 15], ['growth', 'Growth trajectory', 10], ['strategic', 'Strategic relevance', 10]];
const CADENCE = { 'Family': 21, 'Friends': 45, 'Friends / Coworkers': 60, 'Professional': 90 };
const LOGT = { met: 'Met in person', call: 'Call', msg: 'Messages', note: 'Note' };
const DAY = 864e5;

const pad = n => String(n).padStart(2, '0');
const iso = d => { d = new Date(d); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const today = () => iso(Date.now());
const parseDay = s => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
const daysSince = s => { const d = parseDay(s); return d ? Math.round((parseDay(today()) - d) / DAY) : null; };
const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return iso(d); };
const uid = (p = '') => p + Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 8);
const norm = s => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const digits = s => String(s || '').replace(/\D/g, '');
const last10 = s => { const d = digits(s); return d.length >= 8 ? d.slice(-10) : ''; };
const liKey = s => { const m = /linkedin\.com\/in\/([^/?#\s]+)/i.exec(s || ''); if (!m) return ''; try { return decodeURIComponent(m[1]).toLowerCase(); } catch { return m[1].toLowerCase(); } };
const clip = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const clamp = (n, a = 0, b = 100) => Math.max(a, Math.min(b, Math.round(+n || 0)));

function newPerson(o = {}) {
  return { id: uid('p'), name: '', photo: '', phone: '', email: '', li: '', ig: '', loc: '', co: '', title: '', ind: '', edu: '', hist: '', how: '',
    cats: [], subs: [], close: 0, tone: '', interests: '', personal: '', prof: '', cluster: '', cad: 0, unmet: false,
    log: [], fu: [], ms: [], facts: [], dates: [], links: [], dim: {}, ib: null, stats: null, src: [], notDup: [], at: today(), ...o };
}

/* ---------- relationship ---------- */
const mutual = p => !!p.stats && p.stats.mine > 0 && p.stats.mine < p.stats.n;   // one-way messages are not a relationship
function lastContact(p) {
  let d = mutual(p) ? p.stats.last : '';
  for (const l of p.log) if (l.k !== 'note' && l.d > d) d = l.d;
  return d;
}
const lastOf = (p, ks) => p.log.filter(l => ks.includes(l.k)).map(l => l.d).sort().pop() || '';
function relationship(p) {
  if (p.unmet) return null;
  const last = lastContact(p), parts = [], ev = [];
  if (p.close) { parts.push([.4, p.close * 20]); ev.push({ t: `You rated closeness ${p.close} of 5`, src: 'You', d: '', st: 'manual' }); }
  if (last) {
    const d = Math.max(0, daysSince(last)); parts.push([.3, 100 * Math.exp(-d / 180)]);
    ev.push({ t: `Last contact ${ago(last)}`, src: mutual(p) && p.stats.last === last ? 'Imported chat' : 'Your log', d: last, st: 'verified' });
    const cut = addDays(today(), -90);
    const n = (mutual(p) && p.stats.last >= cut ? p.stats.n90 : 0) + p.log.filter(l => l.k !== 'note' && l.d >= cut).length * 3;
    parts.push([.2, Math.min(100, 18 * Math.log2(1 + n))]);
    if (mutual(p)) ev.push({ t: `${p.stats.n} messages imported, ${p.stats.last >= cut ? p.stats.n90 : 0} in the latest 90 days of the chat`, src: 'Imported chat', d: p.stats.last, st: 'verified' });
  }
  if (!parts.length) return null;
  const col = p.subs.some(s => /colleague|associate/i.test(s)) || p.cats.includes('Friends / Coworkers');
  parts.push([.1, col ? 100 : 30]);
  if (col) ev.push({ t: 'You have worked together', src: 'Your categories', d: '', st: 'manual' });
  const w = parts.reduce((a, x) => a + x[0], 0);
  return { v: clamp(parts.reduce((a, x) => a + x[0] * x[1], 0) / w), conf: parts.length >= 4 ? 'High' : parts.length === 3 ? 'Medium' : 'Low', st: 'verified', ev };
}
function ago(s) {
  const d = daysSince(s); if (d == null) return 'never';
  if (d < 0) return d === -1 ? 'tomorrow' : `in ${-d} days`;
  if (d === 0) return 'today'; if (d === 1) return 'yesterday'; if (d < 14) return `${d} days ago`;
  if (d < 60) return `${Math.round(d / 7)} weeks ago`; if (d < 730) return `${Math.round(d / 30.4)} months ago`;
  return `${Math.round(d / 365)} years ago`;
}

/* ---------- clusters and seniority ---------- */
const CL_RX = [
  ['Venture capital', /\b(venture|ventures|vc|seed fund|angel|accelerator|limited partner|lp relations|sequoia|accel|blume|peak xv|elevation|nexus|kalaari|matrix partners|titan capital)\b/],
  ['Private equity', /\b(private equity|buyout|growth equity|kkr|blackstone|carlyle|warburg|tpg|advent|general atlantic)\b/],
  ['Founders', /\b(founder|co ?founder|cofounder)\b/],
  ['Healthcare', /\b(health|healthcare|hospital|pharma|doctor|dr|medical|clinic|biotech|physician|surgeon)\b/],
  ['Academia', /\b(professor|university|college|researcher|phd|lecturer|academic|student|faculty|school|institute of)\b/],
  ['Government', /\b(government|ministry|ias|ips|policy|public sector|niti|embassy|commissioner|secretary to)\b/],
  ['Media', /\b(journalist|editor|reporter|media|news|podcast|producer|filmmaker|publisher|correspondent|content creator)\b/],
  ['Finance', /\b(bank|banking|finance|financial|investment|investments|analyst at|capital|wealth|asset management|hedge|cfo|chartered accountant|ca|audit|trader|equity|insurance|fund|securities|m a)\b/],
  ['Consumer', /\b(consumer|d2c|dtc|fmcg|retail|brand|beauty|food|beverage|fashion|restaurant|qsr|ecommerce|e commerce|apparel|wellness)\b/],
  ['Technology', /\b(software|engineer|developer|technology|tech|saas|ai|data|product manager|product|cloud|cto|designer|cyber|machine learning|it)\b/],
  ['Entrepreneurs', /\b(entrepreneur|owner|proprietor|self employed|business owner)\b/],
  ['Corporate leadership', /\b(ceo|coo|cxo|chief|president|chairman|chairperson|managing director|vice president|vp|director|general manager|board member|head of)\b/]];
function clusterOf(p) {
  if (CLUSTERS.includes(p.cluster)) return p.cluster;
  const t = norm([p.title, p.co, p.ind].join(' '));
  if (t) for (const [c, rx] of CL_RX) if (rx.test(t)) return c;
  if (p.subs.includes('Investors')) return 'Venture capital';
  if (p.subs.includes('Founders')) return 'Founders';
  if (p.subs.includes('Entrepreneurs')) return 'Entrepreneurs';
  if (p.subs.includes('Senior executives')) return 'Corporate leadership';
  return '';
}
const LEVELS = [
  ['Student or intern', 22, 10, /\b(intern|student|trainee|fresher)\b/],
  ['Founder or chief executive', 82, 76, /\b(founder|co ?founder|cofounder|ceo|chief executive|managing partner|general partner|chairman|chairperson|chairwoman|owner)\b/],
  ['Partner or C-suite', 77, 72, /\b(partner|managing director|president|cfo|cto|coo|cmo|cxo|cpo|chief|board member)\b(?!ship)/],
  ['Director or VP', 64, 58, /\b(vp|vice president|director|head|principal|general manager|professor|avp|svp|evp)\b/],
  ['Manager or senior', 50, 42, /\b(manager|senior|sr|lead|staff|consultant|counsel|lawyer|advocate|architect|doctor|editor)\b/],
  ['Early career', 36, 26, /\b(associate|analyst|engineer|executive|officer|developer|designer|assistant|coordinator|specialist)\b/]];
function seniority(p) {
  const t = norm(p.title); if (!t) return null;
  const vp = /\bvice president\b/.test(t);
  for (const l of LEVELS) { if (vp && l[0] === 'Partner or C-suite') continue; if (l[3].test(t)) return l; }
  return ['Other', 42, 32];
}

/* ---------- Connection Capital Score ---------- */
function score(p, S) {
  const w = S?.weights || {}, out = {}, lv = seniority(p), src = p.src.includes('LinkedIn') ? 'LinkedIn export' : 'Your entry';
  const role = [p.title, p.co].filter(Boolean).join(' at ');
  if (lv) {
    const ev = [{ t: `${role}. Read as: ${lv[0].toLowerCase()}`, src, d: p.at, st: 'inferred' }];
    out.standing = { v: lv[1], conf: 'Low', st: 'inferred', ev };
    out.access = { v: lv[2], conf: 'Low', st: 'inferred', ev: [{ t: `Decision-making authority estimated from the title alone`, src, d: p.at, st: 'inferred' }] };
  }
  const ms = p.ms.filter(m => m.ok && daysSince(m.d) != null && daysSince(m.d) < 730);
  if (ms.length) out.growth = { v: clamp(45 + 18 * ms.length), conf: ms.length > 1 ? 'Medium' : 'Low', st: ms.every(m => m.url) ? 'verified' : 'manual', ev: ms.map(m => ({ t: m.t, src: m.src, d: m.d, url: m.url, st: m.url ? 'verified' : 'manual' })) };
  const cl = clusterOf(p);
  if (S?.targets?.length && cl) { const hit = S.targets.includes(cl); out.strategic = { v: hit ? 74 : 34, conf: 'Low', st: 'inferred', ev: [{ t: hit ? `${cl} is one of your target areas` : `${cl} is outside your target areas`, src: 'Your ambitions', d: '', st: 'inferred' }] }; }
  for (const [k] of DIMS) if (k !== 'rel' && p.dim?.[k]) out[k] = p.dim[k];
  const r = relationship(p); if (r) out.rel = r;
  let a = 0, b = 0, b2 = 0, tot = 0, pa = 0, pb = 0;
  for (const [k, , d] of DIMS) { const x = +(w[k] ?? d); tot += x; if (out[k]) { a += x * out[k].v; b += x; if (k !== 'rel') { pa += x * out[k].v; pb += x; } } }
  if (b && !r) b2 = +(w.rel ?? 15);   // an unknown relationship counts as zero in the total, never as a pass
  const cover = tot ? b / tot : 0, profW = tot - +(w.rel ?? 15);
  return { dims: out, cover, total: b && cover >= .25 ? clamp(a / (b + b2)) : null, prof: pb && profW && pb / profW >= .2 ? clamp(pa / pb) : null, rel: r ? r.v : null };
}

/* ---------- whole network ---------- */
function capital(list) {           // list: [{p, s}]
  const known = list.filter(x => !x.p.unmet);
  const pr = known.filter(x => x.s.prof != null).map(x => x.s.prof).sort((a, b) => b - a).slice(0, 50);
  const by = {}; for (const x of known) { const c = clusterOf(x.p); if (c) by[c] = (by[c] || 0) + 1; }
  const breadth = CLUSTERS.filter(c => by[c] >= 3).length;
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  const network = pr.length ? clamp(.75 * avg(pr) + 25 * breadth / CLUSTERS.length) : null;
  const rl = known.filter(x => x.s.rel != null).map(x => x.s.rel).sort((a, b) => b - a).slice(0, 50);
  const cad = known.filter(x => x.p.cad), ok = cad.filter(x => !overdue(x.p)).length;
  const relation = rl.length ? clamp(cad.length ? .65 * avg(rl) + 35 * ok / cad.length : avg(rl)) : null;
  return { network, relation, profN: pr.length, profAvg: pr.length ? clamp(avg(pr)) : null, breadth, relN: rl.length, relAvg: rl.length ? clamp(avg(rl)) : null, cadN: cad.length, cadOk: ok, by };
}
function overdue(p) {
  if (!p.cad || p.unmet) return 0;
  const d = daysSince(lastContact(p) || p.at); return d > p.cad ? d - p.cad : 0;
}
const ACK = /^(ok+(ay|ie|k)?|k+|done|noted|sure|cool|great|nice|perfect|super|got it|will do|thanks?( you)?( so much| a lot)?|thank u|thx|ty|welcome|you'?re welcome|no worries|np|ha(ha)*h?|lol|hmm+|yes|yeah|yep|ya|yup|no|nope|haan?( ji)?|ji|theek( hai)?|thik( hai)?|acha|accha|sahi|chalo|bye|good ?night|gn|see you|same to you|you too|amen)$/;
const isAck = t => { const n = norm(t); return !/\?/.test(t || '') && (!n || ACK.test(n)); };      // "ok", "thanks" or a lone emoji closes a chat
const needsReply = p => !!(p.ib && !p.ib.me && !p.ib.done && daysSince(p.ib.d) <= 60 && !(isAck(p.ib.t) && !p.ib.ai?.replyExpected));
function nextAnnual(d) {           // 'MM-DD' or 'YYYY-MM-DD' -> next date
  const m = /(\d\d)-(\d\d)$/.exec(d || ''); if (!m) return null;
  const t = parseDay(today()); let x = new Date(t.getFullYear(), m[1] - 1, +m[2]); if (x < t) x = new Date(t.getFullYear() + 1, m[1] - 1, +m[2]);
  return iso(x);
}
function briefing(list, span) {    // span in days: 1, 7, 31
  const end = addDays(today(), span === 1 ? 1 : span), out = [];
  for (const { p, s } of list) {
    if (needsReply(p)) out.push({ k: 'reply', p, pr: 90 + (p.ib.ai?.importance || 3) - Math.min(20, daysSince(p.ib.d)), t: `${p.ib.pf} message from ${ago(p.ib.d)}`, sub: p.ib.ai?.summary || p.ib.t });
    for (const f of p.fu) if (!f.done && f.due && f.due <= end) out.push({ k: 'follow', p, f, pr: 95, t: f.t, sub: f.due < today() ? `Was due ${ago(f.due)}` : f.due === today() ? 'Due today' : `Due ${ago(f.due)}` });
    for (const d of p.dates) { const n = nextAnnual(d.d); if (n && n <= end) out.push({ k: 'date', p, pr: 100 - daysSince(addDays(n, 0)) * -1, t: `${d.l} ${ago(n)}`, sub: 'Prepare a personal message' }); }
    for (const m of p.ms) if (m.ok && !m.seen && daysSince(m.d) >= 0 && daysSince(m.d) < 45) out.push({ k: 'news', p, m, pr: 80, t: m.t, sub: `${m.url ? 'Public source' : 'From your notes'}. ${lastContact(p) ? 'Last contact ' + ago(lastContact(p)) : 'No contact logged'}` });
    const od = overdue(p);
    if (od) { const lc = lastContact(p); out.push({ k: 'reconnect', p, pr: 40 + Math.min(20, od / p.cad * 10) + (s.rel || 0) / 5 + (s.prof || 0) / 10, t: lc ? `Last contact ${ago(lc)}` : 'No contact logged yet', sub: `You wanted to be in touch every ${p.cad} days` }); }
  }
  out.sort((a, b) => b.pr - a.pr);
  if (span !== 1) return out;
  let n = 0; return out.filter(x => x.k !== 'reconnect' || ++n <= 3);
}

/* ---------- introduction paths ---------- */
function introPath(id, P, scores) {  // cheapest chain from me to a person I have not met
  const adj = new Map(), add = (a, b) => { if (!adj.has(a)) adj.set(a, new Set()); adj.get(a).add(b); };
  for (const p of P.values()) for (const l of p.links) if (P.has(l.to)) { add(p.id, l.to); add(l.to, p.id); }
  const dist = new Map(), prev = new Map(), open = new Set();
  for (const p of P.values()) if (!p.unmet && p.id !== id) { dist.set(p.id, 1.5 - (scores(p).rel ?? 10) / 100); open.add(p.id); }
  while (open.size) {
    let u, best = Infinity; for (const x of open) if (dist.get(x) < best) { best = dist.get(x); u = x; }
    open.delete(u); if (u === id) break;
    for (const v of adj.get(u) || []) { const d = best + 1; if (d < (dist.get(v) ?? Infinity)) { dist.set(v, d); prev.set(v, u); open.add(v); } }
  }
  if (!prev.has(id)) return null;
  const path = [id]; let c = id; while (prev.has(c)) path.unshift(c = prev.get(c)); return path;
}

/* ---------- identity: one person across platforms ---------- */
function findSame(o, P) {
  const e = norm(o.email), ph = last10(o.phone), li = liKey(o.li), ig = norm(o.ig);
  for (const p of P.values()) if ((e && norm(p.email) === e) || (ph && last10(p.phone) === ph) || (li && liKey(p.li) === li) || (ig && norm(p.ig) === ig)) return p;
  return null;
}
function fillFrom(p, o) {            // fill blanks only; what you typed always wins
  for (const k of ['phone', 'email', 'li', 'ig', 'loc', 'co', 'title', 'ind', 'edu', 'hist', 'how', 'interests', 'personal', 'prof', 'photo', 'tone']) if (!p[k] && o[k]) p[k] = o[k];
  for (const k of ['cats', 'subs', 'src']) p[k] = [...new Set([...p[k], ...(o[k] || [])])];
  for (const d of o.dates || []) if (!p.dates.some(x => x.l === d.l)) p.dates.push(d);
  return p;
}
function mergePeople(a, b) {
  fillFrom(a, b);
  for (const k of ['log', 'fu', 'ms', 'facts', 'links']) a[k] = [...a[k], ...b[k]];
  a.links = a.links.filter(l => l.to !== a.id && l.to !== b.id);
  a.dim = { ...b.dim, ...a.dim }; a.close = Math.max(a.close, b.close); a.cad = a.cad || b.cad; a.cluster = a.cluster || b.cluster;
  if (!a.ib || (b.ib && b.ib.d > a.ib.d)) a.ib = b.ib || a.ib;
  if (a.unmet && !b.unmet) a.unmet = false;
  return a;
}
function duplicates(P) {
  const by = new Map(), out = [];
  for (const p of P.values()) { const n = norm(p.name); if (n.length < 3) continue; for (const q of by.get(n) || []) if (!p.notDup?.includes(q.id) && !q.notDup?.includes(p.id) && !(liKey(p.li) && liKey(q.li) && liKey(p.li) !== liKey(q.li))) out.push([q, p]); by.set(n, [...(by.get(n) || []), p]); }
  return out;
}

/* ---------- file parsers ---------- */
function parseCSV(text) {
  const rows = []; let r = [], f = '', q = false; text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { r.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; r.push(f); f = ''; if (r.some(x => x.trim())) rows.push(r); r = []; }
    else f += c;
  }
  r.push(f); if (r.some(x => x.trim())) rows.push(r); return rows;
}
const COLS = { first: /^(first name|given name)$/, last: /^(last name|family name|surname)$/, name: /^(name|full name|contact|contact name|display name)$/, phone: /^(phone|mobile|phone number|mobile number|whatsapp|phone 1 value|contact number)$/, email: /^(email|e mail|email address|e mail address|e mail 1 value)$/, li: /^(url|linkedin|linkedin url|linkedin profile|profile url)$/, ig: /^(instagram|ig|instagram handle)$/, co: /^(company|organization|organisation|employer|current company|organization name|organization 1 name)$/, title: /^(position|title|job title|designation|role|organization title|organization 1 title)$/, ind: /^(industry|sector)$/, loc: /^(location|city|country)$/, cat: /^(category|group|relationship|type)$/, bday: /^(birthday|date of birth|dob)$/, how: /^(how i know|how we met|met|source)$/, notes: /^(notes|note|comments)$/, edu: /^(education|college|school)$/, on: /^connected on$/ };
function looseDate(s) {
  s = String(s || '').trim(); let m;
  if (m = /^(\d{4})-?(\d\d)-?(\d\d)/.exec(s)) return `${m[1]}-${m[2]}-${m[3]}`;
  if (m = /^--(\d\d)-?(\d\d)/.exec(s)) return `${m[1]}-${m[2]}`;
  if (m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/.exec(s)) { let [, a, b, y] = m; if (+b > 12) [a, b] = [b, a]; if (y.length === 2) y = '20' + y; return +b <= 12 && +a <= 31 ? `${y}-${pad(b)}-${pad(a)}` : ''; }
  const d = new Date(s); return s && !isNaN(d) ? iso(d) : '';
}
function peopleFromCSV(rows) {
  const hi = rows.slice(0, 12).findIndex(r => { const h = r.map(norm); return h.some(x => COLS.name.test(x)) || h.some(x => COLS.first.test(x)); });
  if (hi < 0) return null;
  const map = {}; rows[hi].map(norm).forEach((h, i) => { for (const k in COLS) if (map[k] == null && COLS[k].test(h)) map[k] = i; });
  const isLI = map.on != null; const out = [];
  for (const r of rows.slice(hi + 1)) {
    const g = k => map[k] == null ? '' : (r[map[k]] || '').trim();
    const name = g('name') || [g('first'), g('last')].filter(Boolean).join(' '); if (!name) continue;
    const cat = CATS.find(c => norm(c) === norm(g('cat'))) || (/work|professional|business/i.test(g('cat')) ? 'Professional' : ''), sub = SUBS.find(c => norm(c) === norm(g('cat')));
    const b = looseDate(g('bday'));
    const o = { name: clip(name, 120), phone: g('phone'), email: g('email'), li: /linkedin/i.test(g('li')) ? g('li') : '', ig: g('ig').replace(/^@|https?:\/\/(www\.)?instagram\.com\/|\/$/g, ''), co: clip(g('co'), 160), title: clip(g('title'), 200), ind: g('ind'), loc: g('loc'), how: g('how'), prof: clip(g('notes'), 1500), edu: g('edu'),
      cats: cat ? [cat] : isLI ? ['Professional'] : [], subs: sub ? [sub] : [], dates: b ? [{ l: 'Birthday', d: b }] : [], src: [isLI ? 'LinkedIn' : 'CSV'] };
    if (isLI && g('on')) { const d = looseDate(g('on')); if (d) o.how = `Connected on LinkedIn, ${d}`; }
    out.push(o);
  }
  return out;
}
function peopleFromVCF(text) {
  const out = []; text = text.replace(/\r?\n[ \t]/g, '');
  for (const card of text.split(/BEGIN:VCARD/i).slice(1)) {
    const o = { cats: [], subs: [], dates: [], src: ['Contacts'] }; let n = '';
    for (const line of card.split(/\r?\n/)) {
      const i = line.indexOf(':'); if (i < 0) continue;
      const key = line.slice(0, i).replace(/^item\d+\./i, '').split(';')[0].toUpperCase(); let v = line.slice(i + 1).trim();
      if (/QUOTED-PRINTABLE/i.test(line.slice(0, i))) try { v = decodeURIComponent(v.replace(/=/g, '%')); } catch { }
      const u = v.replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ' ');
      if (key === 'FN') o.name = u; else if (key === 'N') n = v.split(';').slice(0, 2).reverse().join(' ').trim();
      else if (key === 'TEL' && !o.phone) o.phone = u; else if (key === 'EMAIL' && !o.email) o.email = u;
      else if (key === 'ORG' && !o.co) o.co = v.split(/(?<!\\);/)[0].replace(/\\/g, ''); else if (key === 'TITLE') o.title = u;
      else if (key === 'BDAY') { let d = looseDate(v); if (/^1604/.test(d)) d = d.slice(5); if (d) o.dates = [{ l: 'Birthday', d }]; }
      else if (key === 'ADR' && !o.loc) { const a = v.split(';'); o.loc = [a[3], a[6]].filter(Boolean).join(', '); }
      else if (key === 'NOTE') o.personal = clip(u, 1500);
      else if (/linkedin\.com\/in\//i.test(v)) o.li = v.replace(/^x-apple:/i, '');
    }
    o.name = o.name || n; if (o.name) out.push(o);
  }
  return out;
}
function parseWhatsApp(text) {
  const rx = /^[\u200e\u200f\u202a]*\[?(\d{1,4})[\/.\-](\d{1,2})[\/.\-](\d{2,4}),?\s+(\d{1,2})[:.](\d\d)(?:[:.](\d\d))?\s*([ap]\.?\s?m\.?)?\]?\s*(?:-\s)?(.*)$/i;
  const raw = [];
  for (let line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    line = line.replace(/[\u202f\u00a0]/g, ' '); const m = rx.exec(line);
    if (m) { const i = m[8].indexOf(': '); raw.push({ m, who: i > 0 ? m[8].slice(0, i).replace(/[\u200e\u200f\u202a-\u202e~]/g, '').trim() : null, t: i > 0 ? m[8].slice(i + 2) : m[8] }); }
    else if (raw.length) raw[raw.length - 1].t += '\n' + line;
  }
  const ymd = raw.some(x => x.m[1].length === 4), mdy = !ymd && !raw.some(x => +x.m[1] > 12) && raw.some(x => +x.m[2] > 12);
  const msgs = [];
  for (const { m, who, t } of raw) {
    if (!who) continue; let y = m[3], mo = m[2], d = m[1]; if (ymd) { y = m[1]; d = m[3]; } else if (mdy) { mo = m[1]; d = m[2]; }
    let h = +m[4]; if (m[7]) { h %= 12; if (/p/i.test(m[7])) h += 12; }
    const ts = +new Date(+(y.length === 2 ? '20' + y : y), mo - 1, +d, h, +m[5], +(m[6] || 0));
    const body = t.replace(/[\u200e\u200f]/g, '').trim();
    if (/^(image|video|audio|sticker|gif|document|contact card) omitted$|^<media omitted>$|end-to-end encrypted|^this message was deleted|^you deleted this message|^<attached:/i.test(body) || !body) continue;
    msgs.push({ ts, who, t: body });
  }
  return { msgs, who: [...new Set(msgs.map(x => x.who))] };
}
const unmoji = s => { try { return /[\u0080-\u00ff]/.test(s) && !/[^\u0000-\u00ff]/.test(s) ? new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(s, c => c.charCodeAt(0))) : s; } catch { return s; } };
function parseInstagram(j) {
  if (!j || !Array.isArray(j.messages) || !Array.isArray(j.participants)) return null;
  return { who: j.participants.map(x => unmoji(x.name || '')), msgs: j.messages.filter(m => m.content && !/^(liked a message|reacted .* to your message)/i.test(m.content)).map(m => ({ ts: +m.timestamp_ms, who: unmoji(m.sender_name || ''), t: unmoji(m.content) })).sort((a, b) => a.ts - b.ts) };
}
function parseLinkedInMessages(rows) {
  const h = rows[0].map(norm), ix = n => h.indexOf(n), c = ix('conversation id'), f = ix('from'), to = ix('to'), d = ix('date'), t = ix('content'), dr = ix('is message draft'), su = ix('sender profile url'), ru = ix('recipient profile urls');
  if ([c, f, d, t].includes(-1)) return null;
  const conv = new Map(), count = {};
  for (const r of rows.slice(1)) { if (!r[f] || /^(yes|true)$/i.test(r[dr] || '')) continue; const ts = Date.parse((r[d] || '').replace(' UTC', 'Z').replace(' ', 'T')); if (!ts) continue; if (!conv.has(r[c])) conv.set(r[c], []); conv.get(r[c]).push({ ts, who: r[f], to: r[to] || '', u: r[su] || '', ru: r[ru] || '', t: (r[t] || '').replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' })[e]).replace(/[ \t]{2,}/g, ' ').trim() }); }
  for (const ms of conv.values()) for (const w of new Set(ms.flatMap(m => [m.who, ...m.to.split(',')]).map(x => x.trim()).filter(Boolean))) count[w] = (count[w] || 0) + 1;
  const me = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0], out = [];
  for (const ms of conv.values()) {
    const others = [...new Set(ms.flatMap(m => [m.who, ...m.to.split(',')]).map(x => x.trim()).filter(x => x && x !== me))]; if (others.length !== 1 || /^linkedin member$/i.test(others[0])) continue;
    const urls = ms.map(m => m.who === me ? m.ru : m.u).filter(Boolean);
    out.push({ me, name: others[0], li: urls[0] || '', msgs: ms.filter(m => m.t).sort((a, b) => a.ts - b.ts) });
  }
  return { me, convs: out.filter(x => x.msgs.length).map(x => ({ ...x, both: new Set(x.msgs.map(m => m.who === me)).size === 2 })) };
}
function chatStats(m) {              // m: [[ts, mine, text, platform]] sorted
  if (!m.length) return null; const last = m[m.length - 1][0], cut = last - 90 * DAY;
  return { n: m.length, mine: m.filter(x => x[1]).length, n90: m.filter(x => x[0] >= cut).length, first: iso(m[0][0]), last: iso(last) };
}
const bytes = s => new TextEncoder().encode(s).length;
function mergeMessages(a, b) {
  const seen = new Set(), all = [];
  for (const x of [...a, ...b].sort((x, y) => x[0] - y[0])) { const k = x[0] + '|' + x[1] + '|' + String(x[2]).slice(0, 60); if (!seen.has(k)) { seen.add(k); all.push([x[0], x[1] ? 1 : 0, clip(x[2], 700), x[3]]); } }
  return all;
}
function capMessages(m, max = 180000) { m = m.slice(-600); while (m.length > 20 && bytes(JSON.stringify(m)) > max) m = m.slice(Math.ceil(m.length * .15)); return m; }

/* ---------- zip (WhatsApp, LinkedIn and Instagram all export zips) ---------- */
async function zipEntries(blob) {
  const tail = new DataView(await blob.slice(Math.max(0, blob.size - 66000)).arrayBuffer()); let e = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw Error('This zip file could not be read');
  const n = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), off = tail.getUint32(e + 16, true);
  if (off === 0xffffffff) throw Error('This zip is too large. Unzip it and choose the files inside');
  const cd = new DataView(await blob.slice(off, off + size).arrayBuffer()), out = [], td = new TextDecoder(); let i = 0;
  for (let k = 0; k < n && i + 46 <= cd.byteLength; k++) {
    const nl = cd.getUint16(i + 28, true), method = cd.getUint16(i + 10, true), cs = cd.getUint32(i + 20, true), lo = cd.getUint32(i + 42, true);
    const name = td.decode(new Uint8Array(cd.buffer, i + 46, nl)); i += 46 + nl + cd.getUint16(i + 30, true) + cd.getUint16(i + 32, true);
    out.push({ name, async text() {
      const lh = new DataView(await blob.slice(lo, lo + 30).arrayBuffer()), s = lo + 30 + lh.getUint16(26, true) + lh.getUint16(28, true), part = blob.slice(s, s + cs);
      if (!method) return part.text();
      return new Response(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(); } });
  }
  return out;
}

/* ---------- calendar ---------- */
function makeICS(people) {
  const esc = s => String(s).replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\n/g, '\\n'), out = [];
  const ev = (id, day, sum, rule, desc, quiet) => { const d = day.replace(/-/g, ''), e = addDays(day, 1).replace(/-/g, ''); out.push('BEGIN:VEVENT', `UID:${id}@circle`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${e}`, `SUMMARY:${esc(sum)}`, ...(desc ? [`DESCRIPTION:${esc(desc)}`] : []), ...(rule ? ['RRULE:FREQ=YEARLY'] : []), ...(quiet ? ['TRANSP:TRANSPARENT'] : ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(sum)}`, 'TRIGGER:PT9H', 'END:VALARM']), 'END:VEVENT'); };
  for (const p of people) {
    p.dates.forEach((d, i) => { const n = nextAnnual(d.d); if (n) ev(p.id + 'd' + i, n, `${p.name}: ${d.l}`, true); });
    for (const f of p.fu) if (!f.done && f.due) ev(p.id + f.id, f.due < today() ? today() : f.due, `${p.name}: ${f.t}`);
    const lm = lastOf(p, ['met']); if (lm) ev(p.id + 'm', lm, `Last met ${p.name}`, false, (p.log.find(l => l.k === 'met' && l.d === lm) || {}).t, true);
    if (p.cad && !p.unmet) { const n = addDays(lastContact(p) || p.at, p.cad); ev(p.id + 'c', n < today() ? today() : n, `Catch up with ${p.name}`); }
  }
  return { n: out.filter(x => x === 'BEGIN:VEVENT').length, text: ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Secretary//EN', 'CALSCALE:GREGORIAN', ...out, 'END:VCALENDAR'].join('\r\n') };
}
function agenda(people) {            // everything dated, soonest first
  const out = [], t = today();
  for (const p of people) {
    for (const d of p.dates) { const n = nextAnnual(d.d); if (n) out.push({ d: n, p, k: 'date', t: d.l }); }
    for (const f of p.fu) if (!f.done && f.due) out.push({ d: f.due < t ? t : f.due, p, k: 'fu', t: f.t, late: f.due < t });
    if (p.cad && !p.unmet) { const n = addDays(lastContact(p) || p.at, p.cad); out.push({ d: n < t ? t : n, p, k: 'cad', t: 'Catch up', late: n < t }); }
  }
  return out.sort((a, b) => a.d.localeCompare(b.d) || a.p.name.localeCompare(b.p.name));
}
function testICS(mins = 5) {
  const z = d => d.toISOString().replace(/[-:]|\.\d+/g, ''), s = new Date(Math.ceil((Date.now() + mins * 6e4) / 6e4) * 6e4), e = new Date(+s + 9e5);
  return { at: s, text: ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Secretary//EN', 'BEGIN:VEVENT', `UID:test${+s}@secretary`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(s)}`, `DTEND:${z(e)}`, 'SUMMARY:Secretary test alert', 'DESCRIPTION:If you saw this pop up\\, your reminders work. You can delete this event.', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Secretary test alert', 'TRIGGER:PT0S', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') };
}
if (typeof module !== 'undefined') module.exports = { isAck, newPerson, mutual, lastContact, liKey, norm, uid, clip, LEVELS, relationship, score, capital, briefing, introPath, findSame, mergePeople, duplicates, parseCSV, peopleFromCSV, peopleFromVCF, parseWhatsApp, parseInstagram, parseLinkedInMessages, chatStats, mergeMessages, capMessages, zipEntries, makeICS, clusterOf, seniority, today, addDays, nextAnnual, iso, overdue, needsReply };
