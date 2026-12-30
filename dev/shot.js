// Lokální náhled s daty ze .sync a z exportů databáze: node dev/shot.js <profil.json složka> <šířka> <obrazovka...>
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), fx = process.argv[2], w = +process.argv[3], views = process.argv.slice(4), J = f => JSON.parse(fs.readFileSync(f));
const db = {}; for (const f of fs.readdirSync(path.join(root, '.sync'))) { const m = f.match(/^(activities|wellness|streams)-(.+)\.json$/); if (m) db[m[1] + '/' + m[2]] = J(path.join(root, '.sync', f)); }
db['perf/curves'] = J(path.join(root, '.sync/perf-curves.json')); Object.assign(db, J(path.join(fx, 'fixtures.json')));
(async () => { const b = await chromium.launch(), p = await b.newPage({ viewport: { width: w, height: w < 500 ? 844 : 900 }, isMobile: w < 500 }); const er = [];
  p.on('pageerror', e => er.push(e.message)); p.on('console', m => m.type() === 'error' && er.push(m.text()));
  await p.addInitScript(db => { const doc = k => ({ get: async () => ({ exists: k in db, data: () => db[k] }), onSnapshot: f => (setTimeout(() => f({ exists: k in db, data: () => db[k], metadata: {} }), 30), () => {}), set: async v => { db[k] = v; } });
    const api = { doc, collection: c => ({ doc: i => doc(c + '/' + i), onSnapshot: f => (setTimeout(() => f({ docs: Object.keys(db).filter(k => k.startsWith(c + '/')).map(k => ({ data: () => db[k] })), metadata: {} }), 30), () => {}) }) };
    window.claude = { use: async n => n === 'db' ? api : n === 'sample' ? async () => ({ text: 'Zkouška' }) : n === 'tts' ? { speak: async () => {}, stop() {}, onState() {} } : null }; }, db);
  for (const v of views) { er.length = 0; await p.goto('file://' + root + '/index.html#' + v); await p.reload(); await p.waitForTimeout(1300); if (v === 'vykon') { await p.evaluate(() => { const b = [...document.querySelectorAll('[data-open]')].find(x => /Prahov/.test(x.textContent)); b?.click(); }); await p.waitForTimeout(700); }
    const wide = await p.evaluate(v => { const W = innerWidth, o = [], g = document.querySelector(`[data-view=${v}]`) || document.body; for (const e of g.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > W + 1 || r.left < -1) && !e.closest('.tbl-scroll,.heat-scroll,.miles,.wks,.jump,svg')) o.push(e.tagName + '.' + e.className); } return [g.scrollWidth, g.scrollHeight, o.slice(0, 4)]; }, v);
    await p.screenshot({ path: path.join(fx, `n-${w}-${v}.png`) });
    if (v !== 'kouc') { await p.setViewportSize({ width: w, height: Math.min(6000, wide[1]) }); await p.waitForTimeout(350); await p.screenshot({ path: path.join(fx, `f-${w}-${v}.png`) }); await p.setViewportSize({ width: w, height: w < 500 ? 844 : 900 }); }
    console.log(w, v, JSON.stringify(wide), er.join(' | ') || 'bez chyb'); }
  await b.close(); })();
