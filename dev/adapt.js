// Zkouška přizpůsobení plánu: node dev/adapt.js <složka s fixtures.json>
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), F = JSON.parse(fs.readFileSync(path.join(process.argv[2], 'fixtures.json')));
(async () => { const b = await chromium.launch(), p = await b.newPage(); let bad = 0; p.on('pageerror', e => { bad++; console.log('CHYBA', e.message); });
  await p.goto('file://' + root + '/index.html'); await p.waitForTimeout(500);
  const run = (n, o, test) => p.evaluate(({ F, o }) => {
    TODAY = o.today; S.blok = F['coach/blok']; S.season = F['coach/sezona']; S.aiPlan = null; S.source = 'user'; S.body = [F['body/a'], F['body/b']];
    S.profile = { ...DEFAULT_PROFILE, ...F['athlete/profile'], t5: o.t5 }; S.checkins = {}; for (const c of o.ci || []) S.checkins[c.date] = c;
    const A = (date, sport, dur, dist, name) => ({ id: date + sport, date, sport, dur, dist: dist || 0, tss: dur * .8, name: name || sport, z: [dur, 0, 0, 0, 0], hr: 140 });
    S.userActs = [...(o.base || [['2026-12-30', 'run', 48, 6]]).map(x => A(...x)), ...(o.acts || []).map(x => A(...x))];
    S.userWell = []; for (let i = 70; i >= 0; i--) S.userWell.push({ date: addDays(TODAY, -i), hrv: i ? 52 + (i % 5) * 2 : 56, rhr: 44 + i % 2, sleep: 7.6 }); Object.assign(S.userWell[70], o.well || {}); if (o.well1) Object.assign(S.userWell[69], o.well1);
    applyData(); const q = currentPlan(); return { d: q.days.map(d => d.items.map(i => i.title + (i.km ? '|' + i.km : '')).join(' + ')), log: q.log, g: q.gate.c, steps: q.days.flatMap(d => d.items).flatMap(i => i.steps).join(' '), name: q.name };
  }, { F, o }).then(r => { const ok = test(r); if (!ok) bad++; console.log(ok ? 'ok ' : 'ŠPATNĚ', n, ok ? '' : JSON.stringify(r, null, 1)); return r; });
  const mon = '2027-01-04', tue = '2027-01-05', wed = '2027-01-06', sun = '2027-01-10';
  await run('běžný týden beze změn', { today: mon }, r => !r.log.length && /6× 2/.test(r.d[1]) && /6,5/.test(r.d[6]));
  await run('zmeškané úterý se dožene ve středu', { today: wed }, r => /6× 2/.test(r.d[2]) && !/Kolo – 3/.test(r.d[2]));
  await run('ve čtvrtek už se nedohání', { today: '2027-01-07' }, r => !/6× 2/.test(r.d.slice(3).join()) && r.log.some(x => /nedoháněj/.test(x)));
  await run('dlouhý běh v sobotu smaže nedělní', { today: sun, acts: [[tue, 'run', 42, 5.3], ['2027-01-09', 'run', 50, 6.4]] }, r => !/Dlouhý/.test(r.d[6]) && /Plav/.test(r.d[6]));
  await run('běžky v sobotu zkrátí neděli', { today: sun, acts: [[tue, 'run', 42, 5.3], ['2027-01-09', 'other', 160, 16, 'Běžky']] }, r => /4 km/.test(r.d[6]));
  await run('běh v pondělí posune úterní kvalitu', { today: tue, acts: [[mon, 'run', 40, 5]] }, r => /Kolo – 3/.test(r.d[1]) && /6× 2/.test(r.d[2]));
  await run('holeně 4 mění běh na kolo', { today: tue, ci: [{ date: tue, shin: 4, energy: 4 }] }, r => /^Kolo místo/.test(r.d[1]));
  await run('holeně 3 mění kvalitu na klid', { today: tue, ci: [{ date: tue, shin: 3, energy: 4 }] }, r => /v kuse/.test(r.d[1]) && r.g === 'good');
  await run('oranžová půlí', { today: tue, ci: [{ date: tue, shin: 0, energy: 2 }] }, r => /polovina/.test(r.d[1]) && r.g === 'warn');
  await run('červená ruší', { today: tue, well: { hrv: 38, rhr: 52 } }, r => /chůze/.test(r.d[1]) && r.g === 'bad');
  await run('po červené oranžová', { today: tue, well1: { hrv: 38, rhr: 52 } }, r => r.g === 'warn');
  await run('měsíc bez běhu', { today: mon, base: [['2026-12-01', 'bike', 60, 0]] }, r => /4 km/.test(r.d[6]) && !/6× 2/.test(r.d[1]) && r.log.some(x => /bez tréninku/.test(x)));
  await run('když zvládne víc, přidá', { today: '2027-01-08', base: [['2027-01-02', 'run', 62, 8], [tue, 'run', 42, 5.3]], ci: [{ date: '2027-01-03', shin: 1, energy: 4 }] }, r => /8 km/.test(r.d[6]));
  await run('test zrychlí tempa', { today: '2027-02-02', base: [['2027-01-31', 'run', 60, 7.5]], t5: { date: '2027-01-26', sec: 2010 } }, r => /6:38–6:58/.test(r.steps));
  const jump = [['2026-12-25', 'run', 41, 5.5], ['2026-12-30', 'run', 78, 10.1]];
  await run('po skoku dva dny bez běhu', { today: '2026-12-31', base: jump }, r => r.log.some(x => /delší než/.test(x)));
  await run('po skoku bez check-inu drží strop', { today: sun, base: [...jump, [tue, 'run', 42, 5.3]] }, r => /6,5 km/.test(r.d[6]));
  await run('holeně v klidu, skok přijat', { today: sun, base: [...jump, [tue, 'run', 42, 5.3]], ci: [{ date: '2026-12-31', shin: 1, energy: 4 }, { date: '2027-01-01', shin: 1, energy: 4 }] }, r => /8 km/.test(r.d[6]) && !r.log.some(x => /delší než/.test(x)));
  // celá sezona: každý týden existuje, délka neskáče, když se plán plní
  const s = await p.evaluate(F => { S.checkins = {}; S.blok = F['coach/blok']; S.season = F['coach/sezona']; const out = []; let best = 6; for (let m = '2027-01-04'; m <= '2027-08-09'; m = addDays(m, 7)) { const w = weekFor(m); if (!w) { out.push(m + ' CHYBÍ'); continue; } const I = w.days.flatMap(d => d.items), L = Math.max(...I.map(i => i.sport === 'run' ? i.km || 0 : 0)), bad = L > best * 1.1 + .05; best = Math.max(L, best); const rd = w.days.map((d, i) => d.items.some(x => x.sport === 'run') ? i : -1).filter(i => i >= 0), near = rd.some((x, i) => i && x - rd[i - 1] < 2); out.push(`${m} ${w.name.padEnd(28)} nejdelší ${r1(L)} km, běh ${r1(I.reduce((a, i) => a + (i.sport === 'run' ? i.km || 0 : 0), 0))} km, ${r1(I.reduce((a, i) => a + i.mins, 0) / 60)} h, ${w.days[1].items.map(i => i.title).join(' + ')}${bad ? ' SKOK' : ''}${near ? ' BLÍZKO' : ''}`); } return out; }, F);
  console.log(s.join('\n')); if (s.some(x => /CHYBÍ|SKOK|BLÍZKO/.test(x))) bad++;
  await b.close(); console.log(bad ? bad + ' chyb' : 'vše v pořádku'); process.exit(bad ? 1 : 0); })();
