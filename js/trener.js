"use strict";
/* Trenér: ranní semafor, plán, který se sám přizpůsobuje datům, délka běhu, sezona, jídlo a důvody. Navazuje na engine.js. */

const RUNMIN = 12, KMMIN = 8, P0 = 414; // nejkratší počítaný běh, minuty na lehký kilometr, tempo 34:30 na 5 km v s/km
const mmss = s => `${Math.floor(s / 60)}:${pad(r0(s % 60))}`, km1 = v => r1(v).toLocaleString("cs-CZ");
const ranOn = d => S.acts.filter(a => a.date === d && a.sport === "run" && a.dur >= RUNMIN);
const kindOf = it => it.k || (it.sport !== "run" ? it.sport : /dlouh/i.test(it.title) ? "long" : /^test/i.test(it.title) ? "test" : it.key ? "q" : "ez");

/* ---------------- Semafor ---------------- */
function rawGate(i) {
  const d = S.m?.days[i]; if (!d) return null;
  const w = d.w || {}, ci = S.checkins[d.date], why = []; let n = 0;
  const add = (bad, t, warn) => { if (bad) n++; why.push([bad ? "bad" : warn ? "warn" : "good", t]); };
  if (w.hrv && d.hrvBase) { const z = (w.hrv - d.hrvBase) / Math.max(4, d.hrvSd); add(z <= -1, `HRV ${r0(w.hrv)} (normál ${r0(d.hrvBase)})`, z < -.5); }
  if (w.rhr && d.rhrBase) { const q = w.rhr - d.rhrBase; add(q >= 3.5 || (n && q >= 2.5), `klidový tep ${r0(w.rhr)} (normál ${r0(d.rhrBase)})`, q >= 2); }
  if (w.sleep) add(w.sleep < 6, `spánek ${cz(w.sleep)} h`, w.sleep < 7);
  const known = why.length > 0; if (ci) add(ci.energy <= 2, `energie ${ci.energy}/5`);
  return { date: d.date, n, c: !known && !ci ? "muted" : n >= 2 ? "bad" : n ? "warn" : "good", why, shin: ci ? Number(ci.shin) : null, ci: !!ci, known };
}
function gate(i = S.m.days.length - 1) {
  const g = rawGate(i), y = rawGate(i - 1); if (!g) return { c: "muted", why: [], shin: null, ci: false };
  if (g.c === "good" && y?.c === "bad") { g.c = "warn"; g.why.push(["warn", "včera ještě červená"]); }
  return g;
}
const GATE = {
  good: ["Zelená", "Jeď podle plánu."], warn: ["Oranžová", "Trénuj, ale jen polovinu hlavní části a o stupeň lehčeji."],
  bad: ["Červená", "Dnes nic těžkého. Chůze, mobilita a brzy spát."], muted: ["Čekám na ranní data", "Rozhodni se zatím podle pocitu a vyplň check-in."]
};

/* ---------------- Kolik smím běžet ---------------- */
function runCap(date = TODAY) {
  const L = S.acts.filter(a => a.sport === "run" && a.dist && a.date < date && diffDays(a.date, date) <= 30).sort((a, b) => b.dist - a.dist)[0];
  const back = !L, best = L ? L.dist : 3, J = runJump(addDays(date, -1)), wait = J && !J.ok && J.a.dist >= best * .99; return { best, date: L?.date || null, cap: back ? 4 : wait ? Math.max(J.prev * 1.1, best * .75) : best * 1.1, back, wait };
}

// skok: běh o víc než 30 % delší než nejdelší za 30 dní před ním; platí 14 dní, nebo dokud holeně druhý den po něm nehlásí nejvýš 2/10
function runJump(date = TODAY) {
  for (const a of S.acts.filter(a => a.sport === "run" && a.dist >= 5 && a.date <= date && diffDays(a.date, date) < 14).sort((a, b) => b.dist - a.dist)) {
    const prev = Math.max(0, ...S.acts.filter(b => b.sport === "run" && b.dist && b.date < a.date && diffDays(b.date, a.date) <= 30).map(b => b.dist)); if (!prev || a.dist <= prev * 1.3) continue;
    const sh = [1, 2].map(k => S.checkins[addDays(a.date, k)]).filter(Boolean), ok = !!S.checkins[addDays(a.date, 2)] && sh.every(c => c.shin <= 2);
    return { a, prev, pct: r0((a.dist / prev - 1) * 100), ok, days: diffDays(a.date, date) };
  }
  return null;
}

/* ---------------- Tempa z testu ---------------- */
function testNow() { const t = S.profile.t5; return t && t.date && t.sec > 600 ? t : null; }
const paceShift = date => { const t = testNow(); return t && date > t.date ? clamp(t.sec / 5 - P0, -60, 45) : 0; };
const rePace = (s, d) => !d ? s : String(s).replace(/(\d):(\d\d)–(\d):(\d\d)\/km/g, (_, a, b, c, e) => `${mmss(+a * 60 + +b + d)}–${mmss(+c * 60 + +e + d)}/km`);

/* ---------------- Týden podle fáze sezony (když už nemáš hotový blok) ---------------- */
const mk = (sport, title, mins, key, steps, x) => ({ sport, title, mins, key, steps, tss: sport === "strength" ? r0(mins * .35) : sport === "other" ? 0 : r0(mins / 60 * (key ? .82 : .7) ** 2 * 100), ...x });
const phaseAt = d => S.season?.phases.findIndex(p => d >= p.from && d <= p.to) ?? -1;
function seasonWeek(mon) {
  const i = phaseAt(mon), P = S.season?.phases[i]; if (!P) return null;
  const n = clamp(Math.floor(diffDays(P.from, mon) / 7), 0, 5), taper = !P.testAt, easy = !taper && n === 3, X = racePotential(), rp = X.ok ? secPace(mean(X.pot[2]) * 60 / X.dist[2]) + "/km" : "závodní tempo";
  const Q = (t, m, km, main) => mk("run", `Běh – ${t}`, m, true, ["12 min rozklus a 2× 20 s svižně", main, "6–8 min vyklus", "Povedlo se, když je poslední úsek stejně rychlý jako první."], { km, k: "q" });
  const thr = "6:50–7:10/km, tep 163–172", int = "6:20–6:40/km", nor = (x) => Q(`norské ${x}× 4 min`, 24 + x * 6, 5 + x * .3, `${x}× 4 min se sklonem 2–3 %, tep 175–185 v poslední třetině, mezi tím 3 min volně`);
  const TEST = mk("run", "Test 5 km", 50, true, ["12 min rozklus a 3× 20 s svižně", "5 km na čas, první kilometr s rezervou", `Cíl ${P.test}. Čas zapiš na obrazovce Plán, tempa se přepočítají.`], { km: 6.5, k: "test" });
  const runs = [null,
    [Q("práh 3× 10 min", 50, 6.6, `3× 10 min na ${thr}, mezi tím 2 min volně`), nor(5), Q("práh 2× 15 min", 52, 7, `2× 15 min na ${thr}, mezi tím 3 min volně`), TEST, nor(5), Q("práh 30 min", 52, 7.2, `30 min v kuse na ${thr}`)],
    [Q("kopce 8× 90 s", 48, 6, "8× 90 s do kopce RPE 8, dolů volně"), Q("práh 3× 12 min", 56, 7.5, `3× 12 min na ${thr}, mezi tím 2 min volně`), nor(5), TEST, Q("práh 2× 18 min", 58, 7.8, `2× 18 min na ${thr}, mezi tím 3 min volně`), Q("6× 3 min", 50, 6.8, `6× 3 min na ${int}, mezi tím 2 min volně`)],
    [Q("závodní tempo 4× 2 km", 72, 9.5, `4× 2 km kolem ${rp}, mezi tím 2 min volně`), "brick", nor(5), TEST, "brick", Q("závodní tempo 3× 3 km", 80, 10.5, `3× 3 km kolem ${rp}, mezi tím 3 min volně`)],
    ["brick", Q("závodní tempo 2× 4 km", 76, 10, `2× 4 km kolem ${rp}, mezi tím 4 min volně`), "brick", TEST, "brick", nor(5)],
    [Q("závodní tempo 4× 3 min", 40, 5.5, `4× 3 min kolem ${rp}, mezi tím 2 min volně`), Q("rozběhání 20 min", 20, 2.5, "15 min volně a 4× 20 s v závodním tempu")]][i];
  let r = runs?.[n] || nor(4); const wed = r === "brick" ? [mk("bike", "Kolo – závodní úsilí", i === 4 ? 75 : 60, true, ["10 min rozjetí", "Závodní úsilí RPE 6–7, 60 g sacharidů za hodinu", "Na závěr 5 min lehčeji a rovnou do bot"]), mk("run", "Běh hned po kole", i === 4 ? 42 : 32, true, [`Prvních 5 min lehce, pak kolem ${rp}`, "Trénuj i pití a jídlo na kole"], { km: i === 4 ? 6 : 4.5, k: "q" })] : [r];
  const bikes = [["Kolo – threshold 4× 8 min", 60, "4× 8 min RPE 7–8, mezi tím 3 min lehce"], ["Kolo – síla 5× 5 min", 60, "5× 5 min těžký převod, 60–65 ot/min, RPE 7"], ["Kolo – threshold 2× 20 min", 65, "2× 20 min RPE 7–8, mezi tím 5 min lehce"]][n % 3];
  const bike = taper ? mk("bike", "Kolo – krátce svižně", n ? 30 : 45, false, ["10 min lehce", n ? "3× 2 min závodně" : "3× 5 min závodně, mezi tím 3 min lehce", "Zbytek volně"]) : easy || r === "brick" ? mk("bike", "Kolo – volně", 45, false, ["RPE 3, 85–90 ot/min"]) : mk("bike", bikes[0], bikes[1], true, ["10 min rozjetí a 3× 20 s svižně", bikes[2], "RPE platí víc než tep z trenažéru", "5 min vyjetí"]);
  const a = i ? S.season.phases[i - 1].km : 6, f = [.15, .35, .6, 0, .8, 1][n], km = taper ? 6 : easy ? r1(a * .65) : r1(a + (P.km - a) * f), long = mk("run", `Dlouhý běh ${km1(km)} km`, r0(km * KMMIN), true, ["V kuse, tep do 152. Rozhoduje tep, ne tempo.", km >= 9 ? "S sebou pití a 30–40 g sacharidů za hodinu." : "Povedlo se, když bys na konci zvládl ještě kilometr."], { km, k: "long" });
  const up = mk("strength", "Posilovna – horní část těla", taper ? 30 : 50, false, ["Stahování kladky nebo shyby 4× 8", "Tlaky s jednoručkami 3× 8", "Přítahy v předklonu 3× 10", "Tlaky nad hlavu 3× 10", "Plank 3× 40 s", easy || taper ? "RPE 6, odlehčeno." : "RPE 7–8, 2 opakování v záloze."]);
  const legs = mk("strength", "Posilovna – nohy", easy || i > 2 ? 40 : 50, !easy, [`Dřep nebo leg press ${easy ? "2× 5 lehčeji" : i > 2 ? "3× 4 těžce" : "4× 4 těžce"}`, `Mrtvý tah ${easy ? "2× 5 lehčeji" : "3× 4"}`, "Bulharský dřep 2× 8 na nohu", "Výpony vsedě 4× 10, 3 s dolů", "Zdvihy špiček 3× 15"]);
  const z2m = taper ? 30 : easy ? 50 : 90, z2 = mk("bike", z2m > 60 ? "Kolo – delší Z2 po nohách" : "Kolo – Z2 po nohách", z2m, false, [`${z2m} min plynule, RPE 3, 85–90 ot/min, tep 133–147`, "Nejdřív posilovna, pak kolo. Mezi tím banán a pití.", ...(z2m > 60 ? ["30–40 g sacharidů za hodinu."] : []), "Když jsou nohy prázdné, zkrať to na 30 min."]);
  const swim = mk("swim", i > 2 ? "Plavání – otevřená voda" : "Plavání", 40, false, ["300 m rozplavání", easy || taper ? "600 m volně" : n % 2 ? "3× 400 m v závodním tempu, pauza 30 s" : "10× 100 m na CSS, pauza 15 s", "200 m volně"]);
  const free = mk("other", i === 2 || i === 3 ? "Volno nebo cokoliv, nejlíp kolo 60–80 km" : i > 3 ? "Volno nebo cokoliv" : "Volno, běžky nebo cokoliv", 0, false, ["Vyber si podle sebe. Volno je taky správně.", "Dáš dlouhý běh už dnes? V pondělí si pak dej volno.", "Běžky nebo túra nad 3 hodiny: pondělní běh ti zkrátím na 4 km."]);
  const fri = mk("other", i > 1 && i < 5 ? "Volno nebo cokoliv" : "Volno, běžky nebo cokoliv", 0, false, ["Vyber si podle sebe. Volno je taky správně.", "Jdeš ven oba dny? Aspoň jeden nech lehký."]);
  const thu = taper ? (n ? [] : [mk("strength", "Posilovna – lehce", 25, false, ["2 série od každého, RPE 5"]), z2]) : [legs, z2];
  const days = [taper && n ? [bike] : [long], taper && n ? [] : [bike, up], wed, thu, taper && n ? [] : [fri], taper && n ? [mk("other", "Kontrola kola a výbavy, krátká procházka", 0, false, [])] : [free], taper && n ? [mk("other", "Závod. Užij si ho.", 0, true, S.season.race.map(x => x.join(": ")))] : [swim]];
  return { mon, name: easy ? "Odlehčení a test" : `${P.name}, ${n + 1}. týden`, note: P.goal, gen: true, days: days.map((x, k) => ({ date: addDays(mon, k), items: x })) };
}
const phaseName = () => S.season ? S.season.phases[phaseAt(TODAY)]?.name || "Před startem bloku" : PHASE[S.plan?.ph || "base"];
const weekFor = mon => blokWeek(mon) || seasonWeek(mon);

/* ---------------- Přizpůsobení týdne skutečnosti ---------------- */
function adaptPlan(p) {
  const log = [], days = p.days.map(d => ({ ...d, items: d.items.map(i => ({ ...i, steps: [...(i.steps || [])] })) })), ix = days.findIndex(d => d.date === TODAY);
  if (ix < 0 || !S.m) return { ...p, days, log };
  const g = gate(), find = (j, ks) => days[j]?.items.findIndex(i => i.sport === "run" && ks.includes(kindOf(i))) ?? -1, drop = (j, k) => days[j].items.splice(k, 1)[0], restful = /odlehč|ladění/i.test(p.name || "") || /odlehč/i.test(p.note || "");
  const setKm = (it, km) => { it.mins = Math.max(15, r0(it.mins * km / it.km)); it.km = km; it.title = it.title.replace(/\d+(?:,\d+)? km/, km1(km) + " km"); it.tss = r0(it.tss * km / (it.km0 || km)); };
  days.forEach(d => d.items.forEach(i => { i.km0 = i.km; i.steps = i.steps.map(s => rePace(s, paceShift(d.date))); }));
  if (testNow() && days.some(d => d.date > S.profile.t5.date && d.items.some(i => i.sport === "run" && i.key)) && diffDays(S.profile.t5.date, TODAY) < 42) log.push(`Tempa počítám z testu 5 km (${mmss(testNow().sec)}).`);
  const J = runJump();
  if (J && !J.ok) {
    log.push(`Běh ${fmtD(J.a.date)} ${km1(J.a.dist)} km byl o ${J.pct} % delší než tvoje maximum za měsíc. ${J.days < 2 ? `Další běh nejdřív ${fmtD(addDays(J.a.date, 3))} a do té doby vyplň každé ráno check-in.` : `Dokud check-in nepotvrdí holeně do 2/10, je strop ${km1(Math.floor(runCap(addDays(TODAY, 1)).cap * 10) / 10)} km.`}`);
    days.forEach(d => { const n = diffDays(J.a.date, d.date); if (n < 1 || n > 2 || d.date < TODAY) return; d.items = d.items.filter(i => i.sport !== "run").map(i => i.sport === "strength" && /noh/i.test(i.title) ? { ...i, steps: ["Den po dlouhém běhu: váhy o třetinu níž, RPE do 5, výpony jen bez bolesti.", ...i.steps] } : i); });
  }
  const legDay = j => days[j]?.items.some(i => i.sport === "strength" && /noh/i.test(i.title));
  // zmeškaný dlouhý běh: do středy nahradí intervaly, test zůstává
  const ml = days.findIndex((d, j) => j < ix && find(j, ["long"]) >= 0);
  if (ml >= 0 && !S.acts.some(a => a.sport === "run" && a.dist >= 2 && a.date >= addDays(days[ml].date, -3) && a.date <= TODAY)) {
    const q = [ix, ix + 1].find(j => j <= 6 && find(j, ["q"]) >= 0);
    if (q != null) { days[q].items[find(q, ["q"])] = { ...days[ml].items[find(ml, ["long"])] }; log.push(`Dlouhý běh ti utekl, dej ho ${q === ix ? "dnes" : "zítra"} místo intervalů. Je důležitější.`); }
    else if (ix - ml <= 2) log.push("Dlouhý běh už tento týden nedoháněj.");
  }
  // zmeškaný hlavní běh: druhý den ho lze dohnat, později už ne
  for (let j = 0; j < ix; j++) {
    const k = find(j, ["q", "test"]); if (k < 0) continue; let ran = false; for (let t = j; t <= ix; t++) if (ranOn(days[t].date).length) ran = true; if (ran) continue;
    if (ix - j === 1 && !legDay(ix) && find(ix, ["q", "test", "long"]) < 0) { const it = { ...days[j].items[k] }, b = days[ix].items.findIndex(i => i.sport === "bike" && i.key); if (b >= 0) drop(ix, b); days[ix].items.unshift(it); if (ix < 6) { const e = find(ix + 1, ["ez"]); if (e >= 0) drop(ix + 1, e); } log.push(`Včerejší hlavní běh jsem přesunul na dnešek${b >= 0 ? " místo kola" : ""}.`); }
    else log.push("Vynechaný běh už nedoháněj, pokračuj dnešním plánem.");
  }
  // dlouhý běh už je hotový
  const li = [0, 1, 2, 3, 4, 5, 6].find(j => j >= ix && find(j, ["long"]) >= 0), lk = li != null ? find(li, ["long"]) : -1;
  if (lk >= 0) { const it = days[li].items[lk], early = [1, 2, 3].flatMap(k => ranOn(addDays(days[li].date, -k))).find(a => a.dist >= it.km * .75); if (early) { drop(li, lk); log.push(`Dlouhý běh máš hotový (${fmtD(early.date)}, ${km1(early.dist)} km). V pondělí už neběhej.`); } }
  // 48 hodin mezi běhy, když jsi běžel mimo plán
  for (let j = ix; j <= Math.min(ix + 1, 6); j++) {
    const k = find(j, ["ez", "q", "test", "long"]); if (k < 0) continue; const y = addDays(days[j].date, -1), a = ranOn(y)[0]; if (!a) continue;
    if (ranOn(days[j].date).length) continue; const it = days[j].items[k], kd = kindOf(it), when = j === ix ? "Včera" : "Dnes";
    if (kd === "ez") { drop(j, k); log.push(`${when} jsi běžel, krátký běh ${j === ix ? "dnes" : "zítra"} škrtám. Holeně chtějí 48 hodin.`); }
    else if (kd === "long") { setKm(it, r1(it.km * .7)); log.push(`${when} jsi běžel, dlouhý běh zkracuji na ${km1(it.km)} km.`); }
    else if (legDay(j + 1)) { const m = it.mins; days[j].items[k] = mk("bike", "Kolo – intervaly místo běhu", m, true, ["10 min rozjetí", "5× 3 min RPE 8, mezi tím 3 min lehce", "Vsedě, bez nárazů. Zbytek volně."]); log.push(`${when} jsi běžel a holeně chtějí 48 hodin. Intervaly dej ${j === ix ? "dnes" : "zítra"} na kole.`); }
    else if (j < 6 && find(j + 1, ["ez", "q", "test", "long"]) < 0) { drop(j, k); const b = days[j + 1].items.findIndex(i => i.sport === "bike"); if (b >= 0) days[j].items.push(drop(j + 1, b)); days[j + 1].items.unshift(it); if (j + 2 <= 6) { const e = find(j + 2, ["ez"]); if (e >= 0) drop(j + 2, e); } log.push(`${when} jsi běžel, hlavní běh posouvám o den. Kolo jde místo něj.`); }
  }
  // velká zátěž předchozí den a strop délky
  for (let j = ix; j < 7; j++) {
    const k = find(j, ["long", "ez", "q"]); if (k < 0 || ranOn(days[j].date).length) continue; const it = days[j].items[k]; if (!it.km) continue;
    const cap = runCap(days[j].date), big = S.acts.find(a => a.sport !== "run" && (a.date === addDays(days[j].date, -1) && a.dur >= 120 || a.date === addDays(days[j].date, -2) && a.sport !== "bike" && a.dur >= 180));
    if (kindOf(it) === "long" && big && it.km > 4) { setKm(it, 4); log.push(`Po dni „${big.name}“ (${fmtDur(big.dur)}) stačí dlouhý běh 4 km.`); continue; }
    const top = Math.floor(cap.cap * 10) / 10, lim = kindOf(it) === "long" ? top : cap.cap * 1.15;
    if (it.km > lim + .05) {
      if (kindOf(it) === "long") { setKm(it, top); log.push(cap.back ? `Měsíc jsi neběžel, začínáme na ${km1(top)} km.` : `Dlouhý běh zkracuji na ${km1(top)} km. Nejdelší za 30 dní máš ${km1(cap.best)} km.`); }
      else if (kindOf(it) === "q") { days[j].items[k] = mk("run", `Běh ${km1(top)} km v kuse`, r0(top * KMMIN), false, ["Lehce, tep do 152.", "Intervaly se vrátí, až budeš mít za sebou delší běh."], { km: top, k: "ez" }); log.push(`Intervaly ${fmtDL(days[j].date)} měním na lehký běh ${km1(top)} km, na kvalitu teď chybí naběháno.`); }
    } else if (kindOf(it) === "long" && !restful && top >= it.km + .5) {
      const last = S.acts.filter(a => a.sport === "run" && a.dist >= cap.best * .95 && diffDays(a.date, days[j].date) <= 12)[0], sore = Object.values(S.checkins).some(c => c.shin >= 3 && c.date <= TODAY && diffDays(c.date, TODAY) < 14), after = last ? [1, 2].map(q => S.checkins[addDays(last.date, q)]?.shin).filter(v => v != null) : [];
      if (after.length && !sore && Math.max(...after) <= 2) { const km = Math.min(top, r1(it.km + 1.5)); setKm(it, km); log.push(`Posledních ${km1(cap.best)} km holeně zvládly, dlouhý běh prodlužuji na ${km1(km)} km.`); }
    }
  }
  // návrat po pauze
  const lastA = S.acts.filter(a => a.date < TODAY).sort((a, b) => b.date.localeCompare(a.date))[0], gap = lastA ? diffDays(lastA.date, TODAY) : 0;
  if (gap >= 7) { for (let j = ix; j < Math.min(7, ix + 3); j++) days[j].items = days[j].items.map(i => i.key && i.sport !== "strength" ? half(i) : i); log.push(`Byl jsi ${gap} dní bez tréninku, první tři dny jen polovina.`); }
  // dnešní semafor a holeně
  const did = new Set(actsOn(TODAY).map(a => a.sport));
  days[ix].items = days[ix].items.map(i => did.has(i.sport) ? i : tune(i, g));
  return { ...p, days, log: [...new Set(log)], gate: g };
}
function half(it) {
  if (kindOf(it) === "long" && it.km) return { ...it, title: it.title.replace(/\d+(?:,\d+)? km/, km1(it.km * .7) + " km"), km: r1(it.km * .7), mins: r0(it.mins * .7), tss: r0(it.tss * .7) };
  return { ...it, title: it.title + ", polovina", mins: r0(it.mins * .7), tss: r0(it.tss * .6), steps: ["Rozcvička celá, z hlavní části jen polovina úseků, o stupeň lehčeji.", ...it.steps] };
}
function tune(it, g) {
  if (it.sport === "other" || it.adj) return it; const run = it.sport === "run", from = `Původně: ${it.title}, ${it.mins} min.`;
  if (run && g.shin >= 4) return { ...mk("bike", "Kolo místo běhu", clamp(it.mins, 30, 50), false, ["RPE 3, 85–90 ot/min, bez nárazů.", "Potom zdvihy špiček a výpony vsedě 2× 15, jen když nebolí."]), adj: `Holeně ${g.shin}/10, dnes neběháš. ${from}`, adjC: "bad" };
  if (g.c === "bad") return it.sport === "swim" ? { ...mk("swim", "Plavání – jen volně", 25, false, ["Pomalu, na techniku. Nebo úplné volno."]), adj: `Červená. ${from}`, adjC: "bad" } : { ...mk("other", "Volno nebo 30 min chůze", 0, false, ["Trénink nedoháněj, semafor určí, kdy naváže další."]), adj: `Červená. ${from}`, adjC: "bad" };
  if (run && g.shin === 3 && ["q", "test"].includes(kindOf(it)) && [1, 2].some(k => ranOn(addDays(TODAY, -k)).length)) return { ...mk("bike", "Kolo – intervaly místo běhu", clamp(it.mins, 40, 55), true, ["10 min rozjetí", "5× 3 min RPE 8, mezi tím 3 min lehce", "Vsedě, bez nárazů. Zbytek volně."]), adj: `Holeně 3/10 po dlouhém běhu, intervaly jdou na kolo. ${from}`, adjC: "warn" };
  if (run && g.shin === 3 && it.key) { const m = Math.min(40, it.mins); return { ...mk("run", `Běh ${m} min v kuse`, m, false, ["Lehce, tep do 152, měkký povrch nebo pás."], { km: r1(m / KMMIN), k: "ez" }), adj: `Holeně 3/10, dnes bez rychlosti. ${from}`, adjC: "warn" }; }
  if (run && g.shin === 3) return { ...mk("other", "Krátký běh dnes vynech", 0, false, ["Holeně potřebují den navíc."]), adj: `Holeně 3/10. ${from}`, adjC: "warn" };
  if (g.c === "warn") { if (it.sport === "strength") return { ...it, adj: "Oranžová: o jednu sérii míň, RPE nejvýš 7.", adjC: "warn" }; if (it.key) return { ...half(it), adj: `Oranžová. ${from}`, adjC: "warn" }; }
  return it;
}

/* ---------------- Vykreslení ---------------- */
function renderSem() {
  const g = gate(), [t, d] = GATE[g.c], sh = g.shin; $("#sem").className = "sem s-" + g.c;
  $("#sem").innerHTML = `<b data-tip="gate">${t}</b><span>${d}</span><ul>${[...g.why, ...(sh != null ? [[sh >= 4 ? "bad" : sh >= 3 ? "warn" : "good", `holeně ${sh}/10`]] : [])].map(([c, x]) => `<li class="t-${c}">${esc(x)}</li>`).join("")}${g.ci ? "" : `<li class="t-warn">chybí check-in</li>`}</ul>`;
}
function renderAdj(p) { const e = $("#planAdj"); e.hidden = !p.log?.length; e.innerHTML = (p.log || []).map(x => `<li>${esc(x)}</li>`).join(""); }
// nejdelší běh týdne: hotové týdny a plán dopředu
function ladderData() {
  const mon = addDays(TODAY, -dowMon(TODAY)), R = []; let at10 = null;
  for (let k = -8; k <= 30; k++) { const m = addDays(mon, 7 * k), e = addDays(m, 6), done = Math.max(0, ...S.acts.filter(a => a.sport === "run" && a.date >= m && a.date <= e).map(a => a.dist || 0)), w = k === 0 ? S.plan || currentPlan() : k > 0 ? weekFor(m) : null, plan = w ? Math.max(0, ...w.days.filter(d => d.date >= TODAY).flatMap(d => d.items).map(i => i.sport === "run" ? i.km || 0 : 0)) : 0;
    if (k <= 7) R.push({ m, k, done, plan }); if (!at10 && k >= 0 && Math.max(done, plan) >= 10) at10 = e; }
  return { R, at10 };
}
function renderLadder() {
  const el = $("#ladder"), C = runCap(), { R, at10 } = ladderData(), W = Math.max(280, el.clientWidth || 600), H = 230, l = 28, b = 26, t = 18, top = Math.max(10, ...R.map(r => Math.max(r.done, r.plan))) * 1.08, bw = (W - l - 6) / R.length, y = v => t + (1 - v / top) * (H - t - b);
  $("#ladS").textContent = `${C.back ? "Za 30 dní žádný běh, začni na 4 km." : runJump()?.days < 2 && !runJump().ok ? "Teď dva dny bez běhu, ať se ozvou holeně." : gate().c === "bad" ? "Červená, dnes žádný další běh." : ranOn(TODAY).length || ranOn(addDays(TODAY, -1)).length ? `Další běh nejdřív ${fmtD(addDays(TODAY, ranOn(TODAY).length ? 2 : 1))}, holeně chtějí 48 hodin.` : `Dnes nejvýš ${km1(Math.floor(C.cap * 10) / 10)} km v jednom běhu.`}${R.some(r => r.done >= 10) ? " 10 km v kuse už máš." : at10 ? ` 10 km v kuse vychází na týden do ${fmtD(at10)}` : ""}`;
  let s = [0, 5, 10].filter(v => v < top).map(v => `<line class="gridl" x1="${l}" x2="${W - 6}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("");
  R.forEach((r, i) => { const x = l + i * bw + bw * .16, w = bw * .68, v = Math.max(r.done, r.plan), fut = r.plan > r.done; if (v) s += `<rect x="${x}" y="${y(v)}" width="${w}" height="${y(0) - y(v)}" rx="4" fill="var(--run)" fill-opacity="${fut ? .2 : .9}"${fut ? ` stroke="var(--run)" stroke-dasharray="4 3"` : ""}><title>Týden od ${fmtD(r.m)}: ${km1(v)} km${fut ? " v plánu" : ""}</title></rect>${bw > 24 ? `<text class="ax" x="${x + w / 2}" y="${y(v) - 5}" text-anchor="middle" style="fill:var(--ink)">${km1(v)}</text>` : ""}`; if (i % (bw < 34 ? 3 : 2) === 0) s += `<text class="ax" x="${x + w / 2}" y="${H - 6}" text-anchor="middle">${fmtD(r.m).replace(/\s/g, "")}</text>`; });
  s += `<line x1="${l}" x2="${W - 6}" y1="${y(C.cap)}" y2="${y(C.cap)}" stroke="var(--warn)" stroke-width="1.5" stroke-dasharray="6 4"/>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Nejdelší běh v každém týdnu, hotové a plánované">${s}</svg><p class="note">Plné sloupce jsou hotové, čárkované v plánu, žlutá čára je dnešní strop v km.</p>`;
}
function renderT5() {
  const t = testNow(), X = S.season?.phases.filter(p => p.testAt) || [], nx = X.find(p => p.testAt >= TODAY && !(t && diffDays(p.testAt, t.date) >= -3)), p = t ? t.sec / 5 : P0;
  $("#t5S").textContent = nx ? `Další test ${fmtDL(nx.testAt)}, cíl ${nx.test}` : "Test je za tebou, teď závod.";
  $("#t5P").innerHTML = `<table class="pc"><tbody><tr><th>Lehce</th><td>tep do 152, zhruba 8:00/km</td></tr><tr><th>Práh</th><td>${mmss(p - 4)}–${mmss(p + 16)}/km</td></tr><tr><th>Intervaly</th><td>${mmss(p - 34)}–${mmss(p - 14)}/km</td></tr></tbody></table><p class="note">${t ? `Podle testu ${fmtD(t.date)} ${mmss(t.sec)}.` : "Zatím můj odhad 34:30 z prosincových běhů. Po testu se tempa v plánu sama přepočítají."}</p>`;
  if (!$("#t5D").value) $("#t5D").value = TODAY;
}
let sezI = -1;
function renderSeason() {
  const Z = S.season; $("#sezCard").hidden = !Z; if (!Z) return; const now = phaseAt(TODAY), i = sezI >= 0 ? sezI : Math.max(0, now), p = Z.phases[i];
  $("#sezT").textContent = Z.title; $("#sezS").textContent = Z.limit;
  $("#sezB").innerHTML = Z.phases.map((q, k) => `<button type="button" data-i="${k}" aria-pressed="${k === i}" class="${q.to < TODAY ? "past" : k === now ? "now" : ""}"><b>${esc(q.name)}</b><span>${fmtD(q.from)}–${fmtD(q.to)}</span></button>`).join("");
  $("#sezD").innerHTML = `<p class="sg">${esc(p.goal)}</p><dl class="sd">${[["Běh", p.run, "run"], ["Kolo", p.bike, "bike"], ["Plavání", p.swim, "swim"], ["Síla", p.gym, "strength"], ["Jídlo", p.food, "tsb"]].map(([a, b, c]) => `<div><dt><i style="background:var(--${c})"></i>${a}</dt><dd>${esc(b)}</dd></div>`).join("")}<div><dt>Dál, až</dt><dd>${esc(p.done)}</dd></div></dl><p class="note">${esc(p.h)} h týdně · nejdelší běh ${p.km} km · váha na konci asi ${cz(p.kg)} kg${p.testAt ? ` · test 5 km ${fmtD(p.testAt)} cíl ${p.test}` : ""}</p>${p.testAt ? "" : `<h3 class="bh">Den závodu</h3><dl class="sd">${Z.race.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>`}`;
}
function shinAfter() { const v = Object.values(S.checkins).filter(c => S.acts.some(a => a.sport === "run" && diffDays(a.date, c.date) >= 1 && diffDays(a.date, c.date) <= 2) && diffDays(c.date, TODAY) < 35).map(c => c.shin); return v.length ? mean(v) : null; }
function renderScore() {
  const Z = S.season, p = Z?.phases[Math.max(0, phaseAt(TODAY))], C = runCap(addDays(TODAY, 1)), t = testNow(), w = weightModel(), sh = shinAfter(), runs = S.acts.filter(a => a.sport === "run" && a.dur >= RUNMIN && diffDays(a.date, TODAY) < 28).length / 4, q = S.m.zones, tot = q.reduce((a, b) => a + b, 0), hard = tot ? (q[2] + q[3] + q[4]) / tot * 100 : null, sl = S.m.sleep7;
  const R = []; const row = (n, now, goal, f, c, d) => R.push(`<div class="sr"><span>${n}</span><b>${now}</b><em>cíl ${goal}</em><div class="sb"><i style="width:${r0(clamp(f, .03, 1) * 100)}%;background:var(--${c})"></i></div><p>${d}</p></div>`), col = f => f >= .95 ? "good" : f >= .6 ? "warn" : "bad";
  if (p) { const f = C.back ? 0 : C.best / p.km; row("Nejdelší běh za 30 dní", C.back ? "žádný" : km1(C.best) + " km", p.km + " km", f, col(f), "Nohy vyběháš délkou. Přidávej po 10 %."); }
  row("Běhy týdně", km1(runs), "2", runs / 2, col(runs / 2), "Dva běhy stačí, když je nevynecháš. Základ dobíháš na kole.");
  if (p?.test) { const g = parseT(p.test) * 60, f = t ? g / t.sec : .9; row("5 km na čas", t ? mmss(t.sec) : "netestováno", p.test, t ? f : 0, t ? (f >= 1 ? "good" : "warn") : "other", t ? "Další test ukáže, jestli práh roste." : `Poprvé ${fmtD(p.testAt)}`); }
  if (sh != null) row("Holeně 1–2 dny po běhu", cz(sh) + "/10", "do 2", 2 / Math.max(2, sh), sh <= 2 ? "good" : sh <= 3.5 ? "warn" : "bad", "Bolí po rychlých bězích. Lýtka vsedě dvakrát týdně.");
  if (hard != null) row("Čas nad lehkou zónou", r0(hard) + " %", "kolem 30 %", hard / 30, hard < 18 ? "warn" : hard > 45 ? "bad" : "good", "Málo hodin, proto víc kvality.");
  if (sl) row("Spánek za 7 nocí", cz(sl) + " h", "8 h", sl / 8, col(sl / 8), "Nejlevnější zlepšení, které máš.");
  if (w && p) { const st = w.anc.w, f = (st - w.last.w) / Math.max(.1, st - p.kg); row("Váha", cz(w.last.w) + " kg", cz(p.kg) + " kg", f, "ice", `Do ${fmtD(p.to)} Pomalu a se svaly.`); }
  $("#scoS").textContent = p ? `Kde jsi a kam máš dojít v bloku ${p.name}, do ${fmtD(p.to)}` : "Kde jsi a kam máš dojít"; $("#score").innerHTML = R.join("");
}
function renderFuel(items, ref, key, endMin) {
  const g = v => r0(v / 5) * 5, it = items.find(i => i.key && i.sport !== "strength") || items.find(i => ["run", "bike", "swim"].includes(i.sport)) || items.find(i => i.sport === "strength"), L = [], red = gate().c === "bad"; $("#fuelS").textContent = it ? `Kolem tréninku: ${it.title}` : "Den volna";
  if (it && it.sport !== "strength") {
    const c = key || endMin >= 60 ? 1 : .6; L.push(["2–3 h předem", `${g(ref * c)} g sacharidů, málo tuku a vlákniny. Třeba ${c === 1 ? "120 g vloček, banán a lžíce medu" : "2 krajíce chleba, šunka a banán"}.`], ["Nestíháš jídlo", "30–40 min předem banán nebo gel (25–30 g sacharidů)."]);
    L.push(["Během", endMin >= 75 ? "40–60 g sacharidů a 500 ml pití se solí za hodinu. Trénuješ tím i žaludek na závod." : "Stačí voda. Pod 75 minut jídlo nepotřebuješ."]);
    L.push(["Do hodiny po", `40 g bílkovin a ${g(ref * (key ? .8 : .5))} g sacharidů. Třeba 150 g kuřete a ${key ? "110" : "70"} g rýže v suchém stavu.`]);
  } else if (it) L.push(["1–2 h předem", "30 g bílkovin a 40–50 g sacharidů. Třeba skyr s banánem a hrstí vloček."], ["Do hodiny po", "40 g bílkovin. Kreatin 5 g denně, jestli ho bereš, je na síle nejlíp ověřený doplněk."]);
  else L.push(["Přes den", "4 jídla po 40 g bílkovin. K tomu zelenina, brambory, luštěniny a ovoce."], ["Deficit", red ? "Dnes žádný. Tělo si říká o energii na opravu." : "Dnes je na něj nejlepší den, protože nepokazí žádný trénink."]);
  L.push(["Večer", "30–40 g bílkovin, třeba 250 g tvarohu. Poslední velké jídlo 2,5 h před spaním. Alkohol HRV srazí i v malé dávce."]);
  $("#fuel").innerHTML = L.map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join("");
}
const WHY = [
  ["Nejdelší běh roste nejvýš o 10 %", "U 5 205 běžců stouplo riziko zranění, když jeden běh přesáhl nejdelší běh za 30 dní o víc než 10 %. Při skoku o 10–30 % bylo vyšší o 64 %, při zdvojnásobení o 128 %.", "silné", "https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110", "BJSM 2025"],
  ["48 hodin mezi běhy", "Tohle stojí hlavně na tobě: bolest holení hlásíš nejvíc jeden až dva dny po rychlém běhu. Obecné studie přesný odstup neurčují.", "tvoje data", "", ""],
  ["Míň lehkého, víc kvality", "Polarizovaný trénink má u VO2max náskok jen do 12 týdnů, potom vychází jednotlivé modely stejně. Při 5 hodinách týdně proto cílíme kolem 70/30.", "střední", "https://pmc.ncbi.nlm.nih.gov/articles/PMC11329428", "Sports Medicine 2024"],
  ["Na kole úseky 4× 8 minut", "Rekreační cyklisté získali z 4× 8 min víc než ze 4× 4 min. Běhu nechávám norské 4× 4, kratší úsek holeně lépe snesou.", "střední", "https://pubmed.ncbi.nlm.nih.gov/21812820/", "Seiler 2013"],
  ["Těžká posilovna nohou", "Váhy nad 80 % maxima zlepšují ekonomiku běhu. V pokusu z roku 2025 pomohla síla hlavně na konci 90minutového běhu, tedy tam, kde tobě tuhnou nohy.", "silné", "https://pmc.ncbi.nlm.nih.gov/articles/PMC11052887", "Sports Medicine 2024"],
  ["Ranní semafor", "Trénink podle HRV má malý, ale spíš kladný efekt a míň lidí po něm nezlepší výkon. Proto nikdy nerozhoduje samotné HRV, ale víc signálů najednou.", "střední", "https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8507742/", "Metaanalýza 2021"],
  ["Hubnout pomalu", "Sportovci, kteří hubli 0,7 % váhy týdně, přitom nabrali svaly. Při 1,4 % ne. U tebe je 0,7 % asi 0,8 kg, což je strop, ne cíl na každý týden.", "střední", "https://www.pubmed.gov/21558571/", "Garthe 2011"],
  ["Alkohol a regenerace", "U 4 098 lidí klesla noční regenerace už po malé dávce o 9 bodů, po velké o 39. Mladí ani trénovaní nebyli chránění.", "silné", "https://pmc.ncbi.nlm.nih.gov/articles/PMC5878366", "JMIR 2018"],
  ["Ladění před závodem", "Nejlíp funguje ubrat 41–60 % objemu nejvýš na tři týdny a rychlost nechat.", "silné", "https://pmc.ncbi.nlm.nih.gov/articles/PMC10171681/", "PLOS ONE 2023"]
];
function renderWhy() { $("#why").innerHTML = WHY.map(([t, d, s, u, n]) => `<details><summary>${t}<span class="pill ${s === "střední" ? "warn" : "good"}">${s === "tvoje data" ? s : "důkazy " + s}</span></summary><p>${d}${u ? ` <a href="${u}" target="_blank" rel="noopener">${n}</a>` : ""}</p></details>`).join(""); }
function renderTrener() { renderSem(); renderLadder(); renderT5(); renderSeason(); renderScore(); }
function trenerContext() {
  const g = gate(), C = runCap(), p = S.season?.phases[phaseAt(TODAY)] || S.season?.phases[0], t = testNow(), L = [];
  L.push(`SEMAFOR DNES: ${GATE[g.c][0]} (${g.why.map(x => x[1]).join(", ")}${g.shin != null ? `, holeně ${g.shin}/10` : ", check-in chybí"}). ${GATE[g.c][1]}`);
  L.push(`NEJDELŠÍ BĚH ZA 30 DNÍ: ${km1(C.best)} km, dnešní strop jednoho běhu ${km1(C.cap)} km.${ladderData().R.some(r => r.done >= 10) ? " 10 km v kuse už má." : ladderData().at10 ? ` 10 km v kuse podle plánu v týdnu do ${ladderData().at10}.` : ""}`);
  L.push(t ? `TEST 5 KM: ${mmss(t.sec)} (${t.date}).` : "TEST 5 KM: zatím nebyl, tempa jsou odhad.");
  if (S.plan?.log?.length) L.push(`PLÁN SE DNES SÁM UPRAVIL: ${S.plan.log.join(" ")}`);
  if (p) L.push(`SEZONA „${S.season.title}“: ${S.season.limit} Blok ${p.name} (${p.from} až ${p.to}): ${p.goal} Běh: ${p.run} Kolo: ${p.bike} Síla: ${p.gym} Jídlo: ${p.food} Dál, až: ${p.done}`);
  return L.join("\n");
}
async function saveT5(date, sec) { S.profile = { ...S.profile, t5: { date, sec } }; render(); return saveProfile(); }
function initTrener() {
  renderWhy();
  $("#sezB").onclick = e => { const b = e.target.closest("button"); if (b) { sezI = +b.dataset.i; renderSeason(); $(`#sezB [data-i="${sezI}"]`).focus(); } };
  $("#t5F").onsubmit = async e => { e.preventDefault(); const s = r0((parseT($("#t5T").value) || 0) * 60), d = $("#t5D").value; if (s < 900 || s > 4200 || !d || d > TODAY) { $("#t5St").textContent = "Zadej čas jako mm:ss, třeba 34:30, a datum nejpozději dnešní."; return; } $("#t5St").textContent = await saveT5(d, s) ? "Uloženo. Tempa v plánu jsou přepočítaná." : "Uložit se nepodařilo, zkus to znovu."; };
  // stránka otevřená přes půlnoc se ráno přepočítá na nový den
  const day = () => { const n = iso(new Date()); if (n !== TODAY) { TODAY = n; applyData(); } }; document.addEventListener("visibilitychange", () => { if (!document.hidden) day(); }); setInterval(day, 300000);
}
