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
  }, { F, o }).then(r => { const ok = test(r); if (!ok) bad++; console.log(ok ? 'ok ' : 'ŠPATNĚ', n, ok ? '' : JSON.stringify(r).slice(0, 900)); return r; });
  // 3. týden bloku: po threshold + horní část, st běh 6× 2, čt nohy + delší kolo, ne 6,5 km + plavání
  const mon = '2027-01-18', tue = '2027-01-19', wed = '2027-01-20', thu = '2027-01-21', sun = '2027-01-24', H = [['2026-12-30', 'run', 78, 10.1], ['2027-01-13', 'run', 32, 4], ['2027-01-17', 'run', 40, 5]], W = [wed, 'run', 42, 5.3];
  const t = (n, o, f) => run(n, { base: H, ...o }, f);
  await t('běžný týden beze změn', { today: mon }, r => !r.log.length && /threshold/.test(r.d[0]) && !r.d[1] && /6× 2/.test(r.d[2]) && /delší Z2/.test(r.d[3]) && !r.d[4] && /6,5/.test(r.d[6]));
  await t('zmeškaná středa se na den nohou nepřesouvá', { today: thu }, r => !/6× 2/.test(r.d.slice(3).join()) && r.log.some(x => /nedoháněj/.test(x)));
  await t('dlouhý běh v sobotu smaže nedělní', { today: sun, acts: [W, ['2027-01-23', 'run', 50, 6.4]] }, r => !/Dlouhý/.test(r.d[6]) && /Plav/.test(r.d[6]));
  await t('běžky v sobotu zkrátí neděli', { today: sun, acts: [W, ['2027-01-23', 'other', 160, 16, 'Běžky']] }, r => /Dlouhý běh 4 km/.test(r.d[6]));
  await t('běh v úterý dá středeční intervaly na kolo', { today: wed, acts: [[tue, 'run', 40, 5]] }, r => /^Kolo – intervaly místo/.test(r.d[2]) && !/6× 2/.test(r.d[3]));
  await t('holeně 4 mění běh na kolo', { today: wed, ci: [{ date: wed, shin: 4, energy: 4 }] }, r => /^Kolo místo/.test(r.d[2]));
  await t('holeně 3 mění kvalitu na klid', { today: wed, ci: [{ date: wed, shin: 3, energy: 4 }] }, r => /v kuse/.test(r.d[2]) && r.g === 'good');
  await t('oranžová půlí', { today: wed, ci: [{ date: wed, shin: 0, energy: 2 }] }, r => /polovina/.test(r.d[2]) && r.g === 'warn');
  await t('červená ruší', { today: wed, well: { hrv: 38, rhr: 52 } }, r => /chůze/.test(r.d[2]) && r.g === 'bad');
  await t('po červené oranžová', { today: wed, well1: { hrv: 38, rhr: 52 } }, r => r.g === 'warn');
  await t('měsíc bez běhu', { today: mon, base: [['2026-12-10', 'bike', 60, 0]] }, r => /4 km/.test(r.d[6]) && !/6× 2/.test(r.d[2]) && r.log.some(x => /bez tréninku/.test(x)));
  const long8 = [['2027-01-16', 'run', 64, 8], W], calm = [{ date: '2027-01-17', shin: 1, energy: 4 }, { date: '2027-01-18', shin: 1, energy: 4 }];
  await t('když zvládne víc, přidá', { today: '2027-01-22', base: long8, ci: calm }, r => /8 km/.test(r.d[6]));
  await t('po bolesti holení nepřidává', { today: '2027-01-22', base: long8, ci: [...calm, { date: '2027-01-12', shin: 5, energy: 4 }] }, r => /6,5 km/.test(r.d[6]));
  await t('test zrychlí tempa', { today: '2027-02-02', base: [['2027-01-31', 'run', 48, 6.5]], t5: { date: '2027-01-27', sec: 2010 } }, r => /6:08–6:28/.test(r.steps));
  const jump = [['2027-01-10', 'run', 41, 5], ['2027-01-17', 'run', 78, 10.1]];
  await t('po skoku dva dny bez běhu', { today: mon, base: jump }, r => r.log.some(x => /delší než/.test(x)));
  await t('po skoku bez check-inu drží strop', { today: sun, base: [...jump, W] }, r => /6,5 km/.test(r.d[6]));
  await t('holeně v klidu, skok přijat', { today: sun, base: [...jump, W], ci: [{ date: mon, shin: 1, energy: 4 }, { date: tue, shin: 1, energy: 4 }] }, r => /8 km/.test(r.d[6]) && !r.log.some(x => /delší než/.test(x)));
  // celá sezona: každý týden existuje, délka neskáče, když se plán plní
  const s = await p.evaluate(F => { S.checkins = {}; S.blok = F['coach/blok']; S.season = F['coach/sezona']; const out = []; let best = 6; for (let m = '2027-01-04'; m <= '2027-08-09'; m = addDays(m, 7)) { const w = weekFor(m); if (!w) { out.push(m + ' CHYBÍ'); continue; } const I = w.days.flatMap(d => d.items), L = Math.max(...I.map(i => i.sport === 'run' ? i.km || 0 : 0)), bad = L > best * 1.1 + .05; best = Math.max(L, best); const rd = w.days.map((d, i) => d.items.some(x => x.sport === 'run') ? i : -1).filter(i => i >= 0), near = rd.some((x, i) => i && x - rd[i - 1] < 2); out.push(`${m} ${w.name.padEnd(28)} nejdelší ${r1(L)} km, běh ${r1(I.reduce((a, i) => a + (i.sport === 'run' ? i.km || 0 : 0), 0))} km, ${r1(I.reduce((a, i) => a + i.mins, 0) / 60)} h, ${w.days[2].items.map(i => i.title).join(' + ')}${bad ? ' SKOK' : ''}${near ? ' BLÍZKO' : ''}`); } return out; }, F);
  console.log(s.join('\n')); if (s.some(x => /CHYBÍ|SKOK|BLÍZKO/.test(x))) bad++;
  await b.close(); console.log(bad ? bad + ' chyb' : 'vše v pořádku'); process.exit(bad ? 1 : 0); })();
