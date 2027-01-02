/* Fictional people for the labelled demonstration. Held in memory only: never written to the database. */
function demoData() {
  const t = today(), d = n => addDays(t, n), P = [], C = {};
  const add = (name, title, co, loc, cats, subs, close, last, o = {}) => { const p = newPerson({ name, title, co, loc, cats, subs, close, cad: close ? CADENCE[cats[0]] : 0, log: last == null ? [] : [{ id: uid(), k: o.k || 'msg', d: d(-last), t: o.lt || '' }], src: ['Demo'], ...o }); delete p.k; delete p.lt; P.push(p); return p; };
  const a = add('Rohan Vaidyan', 'Partner', 'Larkfield Ventures', 'Bengaluru', ['Professional'], ['Investors'], 3, 62, { prof: 'Leads consumer and health deals. Ex-operator at a D2C brand.', how: 'Met at a fund offsite', k: 'call' });
  a.ms.push({ id: 'm1', t: 'Promoted to Partner at Larkfield Ventures', d: d(-6), src: 'Your note', ok: true });
  const b = add('Meher Contractor', 'Founder & CEO', 'Saltpan Foods', 'Mumbai', ['Friends / Coworkers'], ['Founders', 'Close friends'], 5, 4, { prof: 'Consumer food brand, 40 people, raising a Series A.', interests: 'Trail running, regional cooking' });
  b.fu.push({ id: 'f1', t: 'Send the two investor names I promised', due: t });
  const e = add('Dev Khurana', 'Investment Associate', 'Northgate Private Equity', 'Delhi', ['Friends'], ['Close friends'], 5, 9, { tone: 'Hinglish, jokes, no punctuation' });
  add('Ira Menon', 'Startup lawyer, Senior Associate', 'Menon & Bhasin', 'Delhi', ['Professional'], [], 3, 120, { prof: 'Startup fundraising, SHA negotiation, ESOPs' });
  const g = add('Kabir Sethna', 'Vice President, Strategy', 'Orvane Manufacturing', 'Pune', ['Professional'], ['Former colleagues'], 4, 205, { prof: 'Runs contract manufacturing partnerships across Gujarat and Tamil Nadu', k: 'met' });
  g.dates.push({ l: 'Birthday', d: d(1).slice(5) });
  add('Tara Iyengar', 'Principal', 'Cinder Lane Capital', 'Singapore', ['Professional'], ['Investors'], 2, 340);
  add('Neil Baruah', 'Product Manager', 'Quillstack', 'Bengaluru', ['Friends'], ['Childhood friends'], 4, 75);
  add('Sana Mirza', 'Senior Editor', 'The Ledger Review', 'Delhi', ['Professional'], [], 2, 150);
  add('Prof. Vikram Rao', 'Professor of Finance', 'Hillmont University', 'Ahmedabad', ['Professional'], ['Mentors'], 4, 98);
  add('Aditi Sharma', '', '', 'Jaipur', ['Family'], ['Family relatives'], 5, 12);
  add('Jonah Pereira', 'Co-founder', 'Fernbank Health', 'Mumbai', ['Professional'], ['Founders'], 2, 45, { prof: 'Preventive health clinics' });
  add('Lena Hoffmann', 'Head of Institutional Partnerships', 'Alder Endowment Fund', 'Zurich', ['Professional'], ['Senior executives'], 2, 260);
  add('Arnav Gill', 'Software Engineer', 'Quillstack', 'Hyderabad', ['Friends / Coworkers'], ['Former colleagues'], 3, 33);
  add('Ritu Bansod', 'Marketing Director', 'Plum & Pine Beauty', 'Mumbai', ['Professional'], [], 0, null);
  add('Omar Siddiq', 'Managing Director', 'Harrow Peak Bank', 'Dubai', ['Professional'], ['Senior executives'], 0, null);
  add('Pooja Nair', 'Physician', 'Lotus Bay Hospital', 'Kochi', ['Friends'], [], 3, 58);
  const x = add('Celine Marchetti', 'General Partner', 'Osprey Hill Partners', 'London', ['Professional'], ['Investors'], 0, null, { unmet: true, prof: 'Backs consumer health across Asia' });
  a.links.push({ to: x.id, how: 'Co-invested together' });
  const chat = (p, pf, arr) => { C[p.id] = arr.map(([n, me, s]) => [Date.now() - n * 36e5, me, s, pf]); const l = arr[arr.length - 1]; p.stats = chatStats(C[p.id]); p.ib = { t: l[2], d: iso(Date.now() - l[0] * 36e5), pf, me: l[1] }; };
  chat(e, 'WhatsApp', [[220, 1, 'bhai scene kya hai weekend ka', ], [219, 0, 'kuch nahi yaar office hi office'], [218, 1, 'haha pe life chuni thi tune khud'], [30, 1, 'interview kaisa gaya??'], [5, 0, 'Bhai ho gaya! Second round Thursday ko hai. Thoda prep help kar dega? Case study wala part weak hai mera']]);
  chat(b, 'WhatsApp', [[120, 1, 'How did the investor call go?'], [100, 0, 'Pretty good, they want cohort data. Also who were the two people you said I should meet?'], [99, 1, 'Will send names by this week, promise']]);
  chat(a, 'LinkedIn', [[1500, 1, 'Great speaking today Rohan. Will share the note on health brands.'], [20, 0, 'Thanks for the wishes! Would love to see that health brands note whenever it is ready. Are you in Bengaluru this month?']]);
  a.log = [{ id: 'l1', k: 'call', d: d(-62), t: 'Spoke about consumer health brands' }];
  return { P: new Map(P.map(p => [p.id, p])), C, S: { me: 'You', targets: ['Venture capital', 'Consumer', 'Founders'], ambitions: 'Become a leading consumer investor. Build relationships with institutional investors outside India.', history: [] } };
}
