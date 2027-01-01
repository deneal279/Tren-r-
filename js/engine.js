
"use strict";
/* Výpočty, plán, deníky a trenér. Obrazovky a nové panely jsou v boards.js, start aplikace je na jeho konci. */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r0 = v => Math.round(v), r1 = v => Math.round(v * 10) / 10;
const pad = n => String(n).padStart(2, "0");
const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parseISO = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
const diffDays = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);
const dowMon = s => (parseISO(s).getDay() + 6) % 7;
const fmtD = s => { const d = parseISO(s); return d.getDate() + ". " + (d.getMonth() + 1) + "."; };
const fmtDL = s => parseISO(s).toLocaleDateString("cs-CZ", { weekday: "long", day: "numeric", month: "long" });
const fmtDur = m => { m = Math.round(m); const h = Math.floor(m / 60); return h ? h + ":" + pad(m % 60) + " h" : m + " min"; };
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const sd = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
let TODAY = iso(new Date());

const SPORTS = { swim: "Plavání", bike: "Kolo", run: "Běh", strength: "Posilovna", other: "Ostatní" };
const RACE = {
  sprint:   { label: "Sprint",      ctl: 50,  taper: 7, dist: [0.75, 20, 5], trans: 4,  legs: [["Plavání","750 m"],["Kolo","20 km"],["Běh","5 km"]] },
  olympic:  { label: "Olympijský",  ctl: 65,  taper: 10, dist: [1.5, 40, 10], trans: 5, legs: [["Plavání","1,5 km"],["Kolo","40 km"],["Běh","10 km"]] },
  "70.3":   { label: "Ironman 70.3",ctl: 80,  taper: 14, dist: [1.9, 90, 21.1], trans: 8, legs: [["Plavání","1,9 km"],["Kolo","90 km"],["Běh","21,1 km"]] },
  ironman:  { label: "Ironman",     ctl: 100, taper: 21, dist: [3.8, 180, 42.2], trans: 10, legs: [["Plavání","3,8 km"],["Kolo","180 km"],["Běh","42,2 km"]] }
};
const DEFAULT_PROFILE = { name: "Sportovec", pSwim: "", pBike: "", pRun: "", prSwimKm: "", prRideKm: "", prRun10: "", cutRate: 0.3, maxHr: 188, restHr: 46, lthr: 0, weight: 0, ftp: 250, runPace: "4:45", css: "1:45", weeklyHours: 10, strengthGoal: 2, raceType: "70.3", raceName: "Ironman 70.3", raceDate: addDays(TODAY, 68) };

const S = { profile: { ...DEFAULT_PROFILE }, userActs: [], userWell: [], acts: [], well: [], source: "demo", range: 90, m: null, actsShown: 12, db: null };
S.aiPlan = null; S.blok = null; S.season = null; S.planMode = "auto"; S.ovr = {}; S.body = []; S.memory = []; S.checkins = {}; S.sleeplog = {};
try { const r = localStorage.getItem("tk_range"); if (r) S.range = +r || 90; S.planMode = localStorage.getItem("tk_planMode") || "auto"; } catch (e) {}

/* ---------------- Demo data ---------------- */
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const KIND = {
  easy:  { IF: .68, hr: 132, z: [.35,.55,.08,.02,0] },
  tempo: { IF: .83, hr: 148, z: [.15,.30,.35,.18,.02] },
  int:   { IF: .90, hr: 152, z: [.22,.30,.13,.20,.15] },
  long:  { IF: .72, hr: 136, z: [.30,.55,.12,.03,0] },
  str:   { IF: 0,   hr: 108, z: [.60,.30,.10,0,0] }
};
const TEMPLATE = [
  [["swim","easy",50,"Plavání – aerobní vytrvalost"],["strength","str",45,"Posilovna – celé tělo"]],
  [["bike","int",75,"Kolo – VO2max 5×4 min"]],
  [["run","easy",50,"Běh – klidný Z2"],["swim","tempo",45,"Plavání – CSS série 8×100 m"]],
  [["bike","tempo",70,"Kolo – sweet spot 3×12 min"],["strength","str",40,"Posilovna – core a stabilita"]],
  [["swim","easy",40,"Plavání – technika"]],
  [["bike","long",180,"Kolo – dlouhá vytrvalost"],["run","tempo",20,"Brick – běh po kole"]],
  [["run","long",85,"Běh – dlouhý"]]
];
function genDemo() {
  const rnd = mulberry32(11), acts = [], start = addDays(TODAY, -181);
  for (let i = 0; i < 181; i++) {
    const date = addDays(start, i), dow = dowMon(date), week = Math.floor(i / 7);
    let scale = (week % 4 === 3 ? 0.62 : 1) * (0.78 + Math.min(week, 24) * 0.012);
    if (i >= 170) scale *= 1.22;
    for (let [sport, kind, dur, name] of TEMPLATE[dow]) {
      if (rnd() < 0.07) continue;
      if (dow === 2 && sport === "run" && week % 2) { kind = "int"; name = "Běh – intervaly 5×1 km"; }
      const d = Math.round(dur * scale * (0.9 + rnd() * 0.2)), K = KIND[kind];
      let tss = kind === "str" ? d * 0.6 : d / 60 * K.IF * K.IF * 100;
      const v = sport === "swim" ? 3.1 : sport === "bike" ? { easy: 27, tempo: 31, int: 29, long: 29 }[kind] : sport === "run" ? { easy: 10.9, tempo: 12.4, int: 12, long: 10.7 }[kind] : 0;
      const dist = sport === "strength" ? 0 : r1(d / 60 * v * (0.96 + rnd() * 0.08));
      acts.push({ id: date + sport + i + kind, date, sport, name, dur: d, dist, tss: r0(tss * (0.93 + rnd() * 0.14)), hr: r0(K.hr + (rnd() - .5) * 8), elev: sport === "bike" ? r0(dist * (6 + rnd() * 6)) : sport === "run" ? r0(dist * 5) : 0, z: K.z.map(f => r0(f * d)) });
    }
  }
  const tmp = computeDaily(acts, [], start, TODAY), well = [];
  tmp.forEach((d, i) => {
    const f = d.atl - d.ctl, n = () => (rnd() + rnd() + rnd() - 1.5);
    const hrv = r0(64 - 0.32 * f + n() * 6 - (i > 174 ? 6 : 0));
    const sleep = r1(clamp(7.35 + n() * 0.9 - (i > 176 ? 0.5 : 0), 5, 9.4));
    well.push({ date: d.date, hrv, rhr: r0(46 + 0.11 * f + n() * 2 + (i > 175 ? 3 : 0)), sleep, sleepScore: r0(clamp(sleep / 8 * 84 + n() * 6, 40, 99)), bb: r0(clamp(62 + (hrv - 64) * 1.3 + (sleep - 7) * 9 - f * 0.25 + n() * 5, 10, 100)), stress: r0(clamp(27 + f * 0.3 + n() * 6, 10, 70)), weight: r1(72.6 - i * 0.006 + n() * 0.3) });
  });
  return { acts, well };
}

/* ---------------- Metrics ---------------- */
function computeDaily(acts, well, start, end) {
  const n = diffDays(start, end) + 1, days = [], idx = {};
  for (let i = 0; i < n; i++) { const date = addDays(start, i); idx[date] = i; days.push({ date, tss: 0, mins: 0, sport: { swim: 0, bike: 0, run: 0, strength: 0, other: 0 }, sportMin: { swim: 0, bike: 0, run: 0, strength: 0, other: 0 }, z: [0,0,0,0,0], n: 0 }); }
  for (const a of acts) { const i = idx[a.date]; if (i == null) continue; const d = days[i]; d.tss += a.tss || 0; d.mins += a.dur || 0; d.sport[a.sport] = (d.sport[a.sport] || 0) + (a.tss || 0); d.sportMin[a.sport] = (d.sportMin[a.sport] || 0) + (a.dur || 0); d.n++; (a.z || []).forEach((v, k) => d.z[k] += v || 0); }
  const seed = mean(days.slice(0, 28).map(d => d.tss));
  let ctl = seed, atl = seed; const sc = { swim: 0, bike: 0, run: 0, strength: 0, other: 0 };
  for (const s in sc) sc[s] = mean(days.slice(0, 28).map(d => d.sport[s]));
  const wmap = {}; for (const w of well) wmap[w.date] = w;
  for (const d of days) {
    d.tsb = ctl - atl;
    ctl += (d.tss - ctl) / 42; atl += (d.tss - atl) / 7;
    d.ctl = ctl; d.atl = atl;
    d.sctl = {}; for (const s in sc) { sc[s] += (d.sport[s] - sc[s]) / 42; d.sctl[s] = sc[s]; }
    d.w = wmap[d.date] || null;
  }
  return days;
}

function computeAll() {
  ZN = zones();
  const P = S.profile, acts = S.acts, well = S.well;
  let start = addDays(TODAY, -181);
  for (const a of acts) if (a.date < start && diffDays(a.date, TODAY) <= 400) start = a.date;
  const days = computeDaily(acts, well, start, TODAY);
  const L = days.length, last = days[L - 1], slice = (a, b) => days.slice(Math.max(0, L - a), L - (b || 0));
  // HRV baseline & readiness per day
  for (let i = 0; i < L; i++) {
    const d = days[i], win = days.slice(Math.max(0, i - 60), i).map(x => x.w?.hrv).filter(Number.isFinite);
    const w7 = days.slice(Math.max(0, i - 6), i + 1).map(x => x.w?.hrv).filter(Number.isFinite);
    const rw = days.slice(Math.max(0, i - 60), i).map(x => x.w?.rhr).filter(Number.isFinite);
    d.hrvBase = win.length >= 10 ? mean(win) : null; d.hrvSd = win.length >= 10 ? Math.max(sd(win), 2) : null;
    d.hrv7 = w7.length ? mean(w7) : null; d.rhrBase = rw.length >= 10 ? mean(rw) : null;
    d.ready = readiness(d);
  }
  // pick the most recent day with wellness as "today's" wellness
  const todayW = last.w || days[L - 2]?.w || null;
  const m = { days, last, todayW };
  m.ramp = last.ctl - days[Math.max(0, L - 8)].ctl;
  m.acwr = last.ctl > 0 ? last.atl / last.ctl : 0;
  const w7 = slice(7).map(d => d.tss); m.monotony = sd(w7) > 0 ? mean(w7) / sd(w7) : 0; m.strain = w7.reduce((a, b) => a + b, 0) * m.monotony;
  m.hours7 = slice(7).reduce((a, d) => a + d.mins, 0) / 60;
  m.hoursPrev7 = slice(14, 7).reduce((a, d) => a + d.mins, 0) / 60;
  // zones 28d
  const zt = [0,0,0,0,0], zs = {}; for (const a of acts) if (diffDays(a.date, TODAY) < 28 && diffDays(a.date, TODAY) >= 0) { (a.z || []).forEach((v, k) => { zt[k] += v || 0; }); if (a.z) { zs[a.sport] = zs[a.sport] || [0,0,0,0,0]; a.z.forEach((v, k) => zs[a.sport][k] += v || 0); } }
  m.zones = zt; m.zonesSport = zs; const zsum = zt.reduce((a, b) => a + b, 0) || 1;
  m.polar = { low: (zt[0] + zt[1]) / zsum, mid: zt[2] / zsum, high: (zt[3] + zt[4]) / zsum, has: zsum > 1 };
  // weekly 12
  const thisMon = addDays(TODAY, -dowMon(TODAY)); m.weeks = [];
  for (let k = 11; k >= 0; k--) { const ws = addDays(thisMon, -7 * k), wk = { start: ws, h: { swim: 0, bike: 0, run: 0, strength: 0, other: 0 }, tss: 0 }; for (const d of days) { const dd = diffDays(ws, d.date); if (dd >= 0 && dd < 7) { for (const s in wk.h) wk.h[s] += d.sportMin[s] / 60; wk.tss += d.tss; } } m.weeks.push(wk); }
  // wellness aggregates
  const W = k => slice(k).map(d => d.w).filter(Boolean);
  m.sleep7 = mean(W(7).map(w => w.sleep).filter(Number.isFinite));
  m.rhr7 = mean(W(7).map(w => w.rhr).filter(Number.isFinite));
  m.hasWell = W(14).length > 0;
  m.radar = radarScores(days, 0); m.radarPrev = radarScores(days, 28);
  m.race = raceProjection(days);
  m.insights = insights(m);
  S.m = m;
}

function readiness(d) {
  const w = d.w; if (!w) return null;
  const parts = [];
  if (Number.isFinite(w.hrv) && d.hrvBase) parts.push([0.35, clamp(60 + 22 * (w.hrv - d.hrvBase) / d.hrvSd, 0, 100)]);
  if (Number.isFinite(w.rhr) && d.rhrBase) parts.push([0.2, clamp(70 - 10 * (w.rhr - d.rhrBase), 0, 100)]);
  if (Number.isFinite(w.sleep)) parts.push([0.25, clamp((w.sleep - 5) / 3 * 100, 0, 100)]);
  parts.push([0.2, clamp(60 + d.tsb * 2, 0, 100)]);
  const tw = parts.reduce((a, p) => a + p[0], 0);
  return parts.reduce((a, p) => a + p[0] * p[1], 0) / tw;
}

function radarScores(days, offset) {
  const P = S.profile, L = days.length, end = L - offset, win = days.slice(Math.max(0, end - 28), end);
  if (!win.length) return null;
  const last = win[win.length - 1], target = RACE[P.raceType]?.ctl || 70, share = { swim: .2, bike: .45, run: .35 };
  const sum = f => win.reduce((a, d) => a + f(d), 0);
  const strWeek = win.reduce((a, d) => a + (d.sportMin.strength > 0 ? 1 : 0), 0) / 4;
  const lowMin = sum(d => d.z[0] + d.z[1]), highMin = sum(d => d.z[3] + d.z[4]), hours = sum(d => d.mins) / 60;
  const readyArr = win.map(d => d.ready).filter(Number.isFinite);
  const active = win.filter(d => d.n > 0).length;
  const weeksHit = [0,1,2,3].filter(k => win.slice(k * 7, k * 7 + 7).reduce((a, d) => a + d.mins, 0) / 60 >= P.weeklyHours * 0.75).length;
  return [
    ...(() => { const ab = abilityScores(offset ? addDays(TODAY, -offset) : TODAY); return [["Plavání", ab[0].score], ["Kolo", ab[1].score], ["Běh", ab[2].score]]; })(),
    ["Síla", clamp(100 * strWeek / Math.max(1, P.strengthGoal), 0, 100)],
    ["Aerobní báze", clamp(100 * (lowMin / 60) / (0.8 * P.weeklyHours * 4), 0, 100)],
    ["Intenzita", clamp(100 * (highMin / 4) / 75, 0, 100)],
    ["Regenerace", readyArr.length ? clamp(mean(readyArr), 0, 100) : 50],
    ["Pravidelnost", clamp(55 * active / 24 + 45 * weeksHit / 4, 0, 100)]
  ].map(([k, v]) => [k, r0(v)]);
}

function raceProjection(days) {
  const P = S.profile, R = RACE[P.raceType] || RACE["70.3"];
  if (!P.raceDate) return null;
  const left = diffDays(TODAY, P.raceDate), last = days[days.length - 1];
  const avg = mean(days.slice(-28).map(d => d.tss));
  let ctl = last.ctl, atl = last.atl;
  for (let i = 1; i <= Math.max(0, left); i++) { const t = left - i < R.taper ? avg * 0.55 : avg * 1.04; ctl += (t - ctl) / 42; atl += (t - atl) / 7; }
  return { left, R, ctl, tsb: ctl - atl, avg };
}

function insights(m) {
  const out = [], P = S.profile, L = m.last, tsb = L.tsb;
  const add = (sev, title, text, tag, ask) => out.push({ sev, title, text, tag, ask });
  if (tsb < -30) add("bad", "Vysoká únava", `Forma TSB ${r0(tsb)}. Jsi hluboko v únavě, riziko přetížení a nemoci roste. Zařaď 2–3 lehčí dny.`, "TSB", "Mám TSB pod -30. Jak upravit příští 3 dny?");
  else if (tsb < -10) add("good", "Produktivní tréninková zóna", `TSB ${r0(tsb)}: zátěž buduje kondici. Hlídej spánek a HRV.`, "TSB");
  else if (tsb <= 5) add("info", "Udržovací zóna", `TSB ${r0(tsb)}: nízká únava, ale i malý tréninkový podnět. Pro růst přidej objem.`, "TSB");
  else if (tsb <= 25) add("good", "Čerstvá forma", `TSB +${r0(tsb)}: ideální na závod nebo test (FTP, CSS, 5 km).`, "TSB", "Jsem čerstvý. Jaký test výkonnosti mám udělat?");
  else add("warn", "Ztráta kondice", `TSB +${r0(tsb)}: dlouho nízká zátěž, kondice klesá.`, "TSB");
  if (m.ramp > 8) add("bad", "Příliš rychlý nárůst zátěže", `Kondice CTL +${r1(m.ramp)} za týden. Bezpečně je do +5 až +7.`, "Ramp", "CTL mi roste o víc než 8 za týden. Je to problém?");
  else if (m.ramp > 6) add("warn", "Nárůst zátěže na hraně", `CTL +${r1(m.ramp)} za týden. Ještě jeden takový týden, pak odlehčení.`, "Ramp");
  else if (m.ramp < -3 && (m.race?.left ?? 99) > 21) add("info", "Kondice klesá", `CTL ${r1(m.ramp)} za týden. Pokud nejde o plánované odlehčení, vrať objem.`, "Ramp");
  if (m.acwr > 1.5) add("bad", "Akutní přetížení", `Poměr akutní/chronické zátěže ${m.acwr.toFixed(2)} (bezpečně 0,8–1,3). Vysoké riziko zranění.`, "ACWR");
  else if (m.acwr > 1.3) add("warn", "Zvýšená akutní zátěž", `ACWR ${m.acwr.toFixed(2)}. Nad 1,3 roste riziko zranění, hlavně u běhu.`, "ACWR", "Mám ACWR nad 1,3. Co mám ubrat?");
  const hb = L.hrvBase, h7 = L.hrv7;
  if (hb && h7) {
    if (h7 < hb - L.hrvSd) add("bad", "HRV pod normálem", `7denní HRV ${r0(h7)} ms vs. tvůj normál ${r0(hb)} ms. Tělo nestíhá regenerovat.`, "HRV", "Moje HRV je pod normálem. Co dělat tento týden?");
    else if (h7 < hb - 0.5 * L.hrvSd) add("warn", "HRV klesá", `7denní HRV ${r0(h7)} ms, normál ${r0(hb)} ms. Sleduj trend další 2–3 dny.`, "HRV");
    else add("good", "HRV v normálu", `7denní HRV ${r0(h7)} ms (normál ${r0(hb)} ± ${r0(L.hrvSd)}). Nervový systém zvládá zátěž.`, "HRV");
  }
  if (L.rhrBase && m.rhr7 && m.rhr7 > L.rhrBase + 4) add("warn", "Zvýšený klidový tep", `${r0(m.rhr7)} tepů/min vs. normál ${r0(L.rhrBase)}. Může jít o únavu, stres nebo začínající nemoc.`, "RHR");
  if (m.sleep7 && m.sleep7 < 7) add("warn", "Málo spánku", `Průměr ${r1(m.sleep7).toLocaleString("cs-CZ")} h za 7 dní. Při tomhle objemu tréninku potřebuješ 8+ h.`, "Spánek", "Jak zlepšit spánek při triatlonovém tréninku?");
  if (m.polar.has) {
    // cíl kolem 70/30: při objemu do 8 h týdně je 80/20 zbytečně měkké
    if (m.polar.low < 0.55) add("warn", "Moc tvrdý mix", `Jen ${r0(m.polar.low * 100)} % času v Z1–2. Lehké tréninky jezdi opravdu lehce, ať na intervaly zbyde síla (cíl kolem 70/30).`, "Zóny", "Trénuju moc tvrdě. Co ubrat, abych nepřišel o intervaly?");
    else if (m.polar.low > 0.82) add("info", "Chybí intenzita", `${r0(m.polar.low * 100)} % času v Z1–2 a ${r0(m.polar.high * 100)} % v Z4–5. Při tvém objemu potřebuješ víc svižného, 2–3 kvalitní tréninky týdně (cíl kolem 70/30).`, "Zóny", "Kam mi v týdnu přidat intenzitu?");
    else add("good", "Dobrý mix intenzity", `${r0(m.polar.low * 100)} % v Z1–2, ${r0(m.polar.mid * 100)} % v Z3, ${r0(m.polar.high * 100)} % v Z4–5. Sedí na tréninkový týden do 8 hodin.`, "Zóny");
  }
  const rd = m.radar; if (rd) { const ab = abilityScores(TODAY), k = [0, 1, 2].sort((a, b) => ab[a].score - ab[b].score)[0], w = ab[k], nm = ["plavání", "kolo", "běh po kole"][k];
    if (w.score < 90 && w.cur) add("info", `Největší rezerva: ${nm}`, `Výkonnost ${w.score}/100. Tvůj čas ${fmtT(w.cur)} proti ~${fmtT(w.bench)} typického amatéra na ${RACE[P.raceType].label}. Tady ušetříš nejvíc minut, víc v sekci Závodní potenciál.`, "Radar", `Moje největší rezerva je ${nm}. Jak ho do závodu nejvíc zrychlit?`);
    const sw = S.acts.filter(a => a.sport === "swim" && diffDays(a.date, TODAY) < 28).length;
    if (ab[0].score >= 85 && sw < 3 && S.source !== "demo") add("good", "Plavání ti jde", `Výkonnost ${ab[0].score}/100: závodní vzdálenost zvládáš s rezervou. Na udržení techniky a citu pro vodu stačí jedno plavání týdně.`, "Plavání"); }
  const str = rd?.[3]?.[1]; if (str != null && str < 75) add("warn", "Málo posilovny", `Posilovna ${r1(str / 100 * P.strengthGoal).toLocaleString("cs-CZ")}× týdně, cíl ${P.strengthGoal}×. Síla chrání před zraněním a zlepšuje ekonomiku běhu.`, "Síla", "Navrhni mi silový trénink pro triatlonistu 2× týdně.");
  else if (str != null) add("good", "Posilovna pravidelně", `Plníš cíl ${P.strengthGoal}× týdně. V posledních 3 týdnech před závodem sniž na 1× údržbu.`, "Síla");
  if (m.monotony > 2) add("warn", "Monotónní trénink", `Monotonie ${m.monotony.toFixed(1)} (nad 2,0 roste riziko přetrénování). Střídej těžké a lehké dny výrazněji.`, "Monotonie");
  if (m.race && m.race.left > 0) { const pr = m.race; const gap = pr.R.ctl - pr.ctl; if (gap > 8) { const wks = Math.max(1, (pr.left - pr.R.taper) / 7), need = (pr.R.ctl - m.last.ctl) / wks; add(need > 7 ? "bad" : "warn", "Kondice na závod zatím nestačí", `Při současné zátěži (${r0(pr.avg * 7)} TSS/týden) budeš mít v den závodu CTL ${r0(pr.ctl)}, cíl je ${pr.R.ctl}. Na cíl potřebuješ postupně dojít k ~${r0(pr.R.ctl * 7)} TSS/týden, tedy růst CTL o ${r1(need).toLocaleString("cs-CZ")} za týden${need > 7 ? " (víc, než je bezpečné)" : need <= 3 ? " (zvládnutelné tempo)" : ""}.`, "Závod", "Nestíhám kondici na závod. Jak postupně navýšit objem?"); } else add("good", "Na závod to vychází", `Projekce CTL v den závodu ${r0(pr.ctl)} (cíl ${pr.R.ctl}), forma TSB ${pr.tsb > 0 ? "+" : ""}${r0(pr.tsb)}.`, "Závod"); }
  const runMin = (a, b) => m.days.slice(-a, b ? -b : undefined).reduce((x, d) => x + d.sportMin.run, 0), run7 = runMin(7), runP = runMin(14, 7);
  if (runP >= 60 && run7 > runP * 1.3) add("warn", "Rychlý nárůst běhu", `Běh ${r0(run7)} min za 7 dní proti ${r0(runP)} min předtím (+${r0((run7 / runP - 1) * 100)} %). Šlachy a kosti se adaptují pomaleji než srdce, drž nárůst do 10–20 % týdně.`, "Běh", "Běhám víc než minulý týden. Jak se vyhnout zranění?");
  const rest14 = m.days.slice(-14).filter(d => d.n === 0).length;
  if (rest14 === 0) add("warn", "Žádný den volna", "Posledních 14 dní jsi trénoval každý den. Aspoň 1 den v týdnu dej úplné volno nebo jen mobilitu.", "Volno");
  const unr = S.acts.filter(a => diffDays(a.date, TODAY) < 28 && !a.rpeEff && !a.wOwn && (a.sport === "strength" || (a.sport === "bike" && a.trainer))).length;
  if (unr && S.source !== "demo") add("warn", "Zátěž je u části tréninků jen odhad", `${unr} tréninků za 28 dní (posilovna, kolo na trenažéru) nemá hodnocení náročnosti. Tep tam skutečnou zátěž podhodnocuje. Ohodnoť je v tabulce Poslední tréninky (RPE 1–10) nebo zapni na hodinkách „Vnímané úsilí“ po aktivitě.`, "Data");
  const wHi = S.acts.filter(a => a.wOwn && a.dur >= 30 && P.ftp && a.wOwn > P.ftp * 1.05).sort((a, b) => b.wOwn - a.wOwn)[0];
  if (wHi) add("info", "FTP v profilu je asi nízké", `Zadal jsi ${wHi.wOwn} W na ${fmtDur(wHi.dur)}, ale FTP v profilu je ${P.ftp} W. Pokud wattům z trenažéru věříš, nastav FTP asi na ${r0(wHi.wOwn * (wHi.dur >= 55 ? 1 : 0.95))} W, jinak se zátěž počítá přehnaně.`, "FTP");
  const lowHrBike = S.acts.filter(a => a.sport === "bike" && a.trainer && diffDays(a.date, TODAY) < 42 && a.hr && a.hr < ZN.hrB[1][0]).length;
  if (lowHrBike >= 3 && S.source !== "demo") add("info", "Nízký tep na trenažéru", `${lowHrBike} jízd na trenažéru má průměrný tep v Z1. Pokud měříš tep zápěstím, na kole bývá nepřesný (ruka je v klidu). Hrudní pás dá věrné hodnoty a zátěž se spočítá správně.`, "Tep");
  const ciT = S.checkins[TODAY];
  if (ciT && ciT.shin >= 4) add("bad", `Bolest holení ${ciT.shin}/10`, "Dnes neběhej. Běh nahraď kolem nebo plaváním a udělej prevenci: zdvihy špiček, lýtka vsedě, pomalé výpony. Když bolest trvá přes týden nebo bolí v klidu, jdi k fyzioterapeutovi.", "Check-in", "Bolí mě holeně. Uprav mi dnešek a tento týden.");
  else if (!ciT && S.source !== "demo") add("info", "Vyplň ranní check-in", "Na obrazovce Dnes zadej bolest holení, energii a pocit z nohou. Dnešní trénink se podle toho upraví.", "Check-in");
  const order = { bad: 0, warn: 1, info: 2, good: 3 };
  return out.sort((a, b) => order[a.sev] - order[b.sev]);
}

/* ---------------- Render helpers ---------------- */
function niceTicks(lo, hi, count) {
  const raw = (hi - lo) / count || 1, mag = 10 ** Math.floor(Math.log10(raw)), n = raw / mag;
  const step = (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag, t = [];
  for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.001; v += step) t.push(+v.toFixed(4));
  if (t[t.length - 1] < hi) t.push(+(t[t.length - 1] + step).toFixed(4));
  return t;
}
const pathOf = pts => pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1)).join("");
function attachHover(el, svg, n, xOf, html, m, H) {
  let tip = el.querySelector(".tip"); if (!tip) { tip = document.createElement("div"); tip.className = "tip"; tip.hidden = true; el.appendChild(tip); }
  const line = svg.querySelector(".hoverline");
  const move = ev => {
    const r = svg.getBoundingClientRect(), x = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
    let best = 0, bd = 1e9; for (let i = 0; i < n; i++) { const dd = Math.abs(xOf(i) - x); if (dd < bd) { bd = dd; best = i; } }
    const px = xOf(best); line.setAttribute("x1", px); line.setAttribute("x2", px); line.style.display = "";
    tip.innerHTML = html(best); tip.hidden = false;
    const tw = tip.offsetWidth; tip.style.left = clamp(px + 12, 0, r.width - tw) + "px"; tip.style.top = m.t + "px";
    if (px + 12 + tw > r.width) tip.style.left = Math.max(0, px - tw - 12) + "px";
  };
  const leave = () => { tip.hidden = true; line.style.display = "none"; };
  svg.addEventListener("mousemove", move); svg.addEventListener("touchmove", move, { passive: true }); svg.addEventListener("mouseleave", leave); svg.addEventListener("touchend", leave);
}
function spark(vals, cls) {
  const v = vals.filter(Number.isFinite); if (v.length < 2) return "";
  const lo = Math.min(...v), hi = Math.max(...v), W = 200, H = 30, n = vals.length;
  const pts = []; vals.forEach((x, i) => { if (Number.isFinite(x)) pts.push([i / (n - 1) * W, H - 3 - (x - lo) / ((hi - lo) || 1) * (H - 6)]); });
  const lp = pts[pts.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${pathOf(pts)}" fill="none" stroke="var(--${cls})" stroke-width="1.6" vector-effect="non-scaling-stroke"/><circle cx="${lp[0]}" cy="${lp[1]}" r="2.6" fill="var(--${cls})"/></svg>`;
}

/* ---------------- Render ---------------- */
function render() {
  computeAll();
  const m = S.m, P = S.profile, L = m.last;
  $("#who").textContent = P.name ? P.name + " · " + RACE[P.raceType].label : "";
  const demo = S.source === "demo";
  $("#demoBanner").hidden = !demo;
  $("#srcChip").className = "chip " + (demo ? "demo" : "live");
  $("#srcText").textContent = demo ? "Ukázková data" : "Tvoje data";
  renderToday(m); renderRace(m); renderKPIs(m); renderInsights(m);
  renderPotential(); renderRoad(); renderPlan(); renderTodayWorkout();
  drawPMC(); drawWeekly(); renderZones(m); drawRadar(); renderHeat(m); drawHRV(); drawRHR(); drawSleep(); renderActs();
  renderZoneTable(); renderRecords(); drawEfficiency(); renderMonthly(); renderRecoveryFactors(); renderBody(); renderWeight(); renderSleep(); renderBoards();
  decorateTips();
  fillProfileForm();
}

function renderRace(m) {
  const P = S.profile, pr = m.race;
  if (!pr) { $("#raceName").textContent = "Nastav cílový závod"; $("#raceDate").textContent = "V sekci Data a nastavení"; $("#tminus").textContent = ""; $("#phases").innerHTML = ""; $("#legs").innerHTML = ""; $("#proj").textContent = ""; $("#phaseDates").innerHTML = ""; return; }
  $("#raceName").textContent = P.raceName || pr.R.label;
  $("#raceDate").textContent = parseISO(P.raceDate).toLocaleDateString("cs-CZ", { day: "numeric", month: "long", year: "numeric" }) + " · " + pr.R.label;
  $("#tminus").innerHTML = pr.left >= 0 ? `T−${pr.left}<small>dní</small>` : `<small>proběhl</small>`;
  const total = 112, s0 = addDays(P.raceDate, -total), seg = [["p-base", "Základ", total - pr.R.taper - 21 - 42], ["p-build", "Rozvoj", 42], ["p-peak", "Vrchol", 21], ["p-taper", "Ladění", pr.R.taper]];
  const nowPct = clamp(diffDays(s0, TODAY) / total * 100, 0, 100);
  const cur = (() => { let acc = 0; const t = diffDays(s0, TODAY); for (const s of seg) { acc += s[2]; if (t < acc) return s[1]; } return "Závod"; })();
  $("#phases").innerHTML = seg.map(s => `<div class="${s[0]}" style="flex:${s[2]}">${s[1]}</div>`).join("") + (pr.left >= 0 && pr.left <= total ? `<span class="now" style="left:${nowPct}%" title="Dnes"></span>` : "");
  $("#phaseDates").innerHTML = `<span>${fmtD(s0)}</span><span>Teď: <b>${esc(pr.left > total ? "Základ" : pr.left < 0 ? "po závodě" : cur)}</b></span><span>${fmtD(P.raceDate)}</span>`;
  $("#legs").innerHTML = pr.R.legs.map((l, i) => `<div class="${["swim","bike","run"][i]}"><small>${l[0]}</small><b>${l[1]}</b></div>`).join("");
  const pct = clamp(pr.ctl / (pr.R.ctl * 1.25) * 100, 0, 100), tp = pr.R.ctl / (pr.R.ctl * 1.25) * 100;
  $("#proj").innerHTML = pr.left > 0 ? `<span data-tip="proj">Projekce kondice v den závodu</span>: <b class="num">CTL ${r0(pr.ctl)}</b> / cíl ${pr.R.ctl} · forma <b class="num">${pr.tsb > 0 ? "+" : ""}${r0(pr.tsb)}</b><div class="meter"><i style="width:${pct}%"></i><u style="left:${tp}%"></u></div><span class="note">Při současných ${r0(pr.avg * 7)} TSS/týden a ladění ${pr.R.taper} dní před závodem.</span>` : "";
}

function renderKPIs(m) {
  const d = m.days, L = m.last, prev = d[Math.max(0, d.length - 8)], last28 = d.slice(-28);
  const delta = (v, unit, inv) => { const c = Math.abs(v) < 0.5 ? "flat" : (v > 0) !== !!inv ? "up" : "down"; return `<span class="${c}">${v > 0 ? "▲" : v < 0 ? "▼" : "•"} ${Math.abs(r1(v)).toLocaleString("cs-CZ")}${unit}</span>`; };
  const tsbZone = L.tsb < -30 ? ["bad", "přetížení"] : L.tsb < -10 ? ["good", "trénink"] : L.tsb <= 5 ? ["info", "udržování"] : L.tsb <= 25 ? ["good", "čerstvý"] : ["warn", "ztráta"];
  const hrv7 = L.hrv7, hb = L.hrvBase;
  const tiles = [
    ["Kondice CTL", r0(L.ctl), "", `${delta(L.ctl - prev.ctl, "")} za 7 dní`, spark(last28.map(x => x.ctl), "ctl")],
    ["Únava ATL", r0(L.atl), "", `ACWR <b class="num">${m.acwr.toFixed(2).replace(".", ",")}</b>`, spark(last28.map(x => x.atl), "atl")],
    ["Forma TSB", (L.tsb > 0 ? "+" : "") + r0(L.tsb), "", `<span class="pill ${tsbZone[0]}">${tsbZone[1]}</span>`, spark(last28.map(x => x.tsb), "tsb")],
    ["Objem 7 dní", r1(m.hours7).toLocaleString("cs-CZ"), "h", `cíl ${S.profile.weeklyHours} h · ${delta(m.hours7 - m.hoursPrev7, " h")}`, spark(last28.map(x => x.mins), "accent")],
    ["HRV 7 dní", hrv7 ? r0(hrv7) : "–", "ms", hb ? `normál ${r0(hb)} ± ${r0(L.hrvSd)} ms` : "bez dat", spark(last28.map(x => x.hrv7), "good")],
    ["Klidový tep", m.rhr7 ? r0(m.rhr7) : "–", "/min", L.rhrBase && m.rhr7 ? `${delta(m.rhr7 - L.rhrBase, "", true)} proti normálu` : "bez dat", spark(last28.map(x => x.w?.rhr), "run")],
    ["Spánek 7 dní", m.sleep7 ? r1(m.sleep7).toLocaleString("cs-CZ") : "–", "h", m.todayW?.sleepScore ? `skóre dnes ${m.todayW.sleepScore}` : "průměr za noc", spark(last28.map(x => x.w?.sleep), "strength")],
    last28.some(x => x.w?.bb != null) || !last28.some(x => x.w?.steps)
      ? ["Body Battery", m.todayW?.bb ?? "–", "", m.todayW?.stress != null ? `stres ${m.todayW.stress}` : "ráno", spark(last28.map(x => x.w?.bb), "bike")]
      : ["Kroky 7 dní", r0(mean(last28.slice(-7).map(x => x.w?.steps).filter(Number.isFinite))).toLocaleString("cs-CZ"), "", "průměr za den", spark(last28.map(x => x.w?.steps), "bike")]
  ];
  $("#kpis").innerHTML = tiles.map(t => `<div class="kpi"><div class="lab"><span data-tip="${TK(t[0])}">${t[0]}</span></div><div class="v">${t[1]}${t[2] ? `<small>${t[2]}</small>` : ""}</div><div class="d">${t[3]}</div>${t[4]}</div>`).join("");
}

function renderInsights(m) {
  const lab = { bad: "riziko", warn: "pozor", info: "info", good: "v pořádku" };
  $("#insights").innerHTML = m.insights.map((x, i) => `<div class="ins ${x.sev}"><div><h3>${esc(x.title)} <span class="pill ${x.sev}" data-tip="sev">${lab[x.sev]}</span></h3><p>${esc(x.text)}</p>${x.ask ? `<button class="ask" data-ask="${i}" type="button">Zeptat se Jarvise</button>` : ""}</div></div>`).join("") || `<p class="note">Zatím málo dat na postřehy.</p>`;
}

function drawPMC() {
  const el = $("#pmc"), data = S.m.days.slice(-S.range), n = data.length;
  const W = Math.max(300, el.clientWidth || 700), H = W < 500 ? 220 : 280, m = { l: 34, r: 10, t: 10, b: 24 };
  const ys = data.flatMap(d => [d.ctl, d.atl, d.tsb]);
  const tk = niceTicks(Math.min(0, ...ys), Math.max(...ys), 5), lo = tk[0], hi = tk[tk.length - 1];
  const x = i => m.l + i * (W - m.l - m.r) / Math.max(1, n - 1), y = v => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b);
  const tmax = Math.max(1, ...data.map(d => d.tss)), bh = (H - m.t - m.b) * 0.32, bw = Math.max(1, (W - m.l - m.r) / n * 0.7);
  let s = tk.map(v => `<line class="gridl" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${m.l - 6}" y="${y(v) + 3.5}" text-anchor="end">${v}</text>`).join("");
  s += `<line class="zero" x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}"/>`;
  s += data.map((d, i) => d.tss ? `<rect class="tssbar" x="${(x(i) - bw / 2).toFixed(1)}" y="${(H - m.b - d.tss / tmax * bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${(d.tss / tmax * bh).toFixed(1)}"/>` : "").join("");
  const tsbPts = data.map((d, i) => [x(i), y(d.tsb)]);
  s += `<path class="a-tsb" d="${pathOf(tsbPts)}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z"/>`;
  s += `<path class="l-tsb" d="${pathOf(tsbPts)}"/><path class="l-atl" d="${pathOf(data.map((d, i) => [x(i), y(d.atl)]))}"/><path class="l-ctl" d="${pathOf(data.map((d, i) => [x(i), y(d.ctl)]))}"/>`;
  const e = data[n - 1]; s += `<circle cx="${x(n - 1)}" cy="${y(e.ctl)}" r="4" fill="var(--ctl)"/><circle cx="${x(n - 1)}" cy="${y(e.atl)}" r="3" fill="var(--atl)"/><circle cx="${x(n - 1)}" cy="${y(e.tsb)}" r="3" fill="var(--tsb)"/>`;
  const step = Math.max(7, Math.ceil(n / Math.max(2, Math.floor((W - m.l - m.r) / 62)) / 7) * 7);
  for (let i = n - 1; i >= 0; i -= step) s += `<text class="ax" x="${x(i)}" y="${H - 6}" text-anchor="${i === n - 1 ? "end" : "middle"}">${fmtD(data[i].date)}</text>`;
  s += `<line class="hoverline" y1="${m.t}" y2="${H - m.b}" style="display:none"/><rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Graf kondice, únavy a formy">${s}</svg>`;
  attachHover(el, el.querySelector("svg"), n, x, i => { const d = data[i]; return `<b>${fmtDL(d.date)}</b><div><span>Kondice</span><span>${r0(d.ctl)}</span></div><div><span>Únava</span><span>${r0(d.atl)}</span></div><div><span>Forma</span><span>${r0(d.tsb)}</span></div><div><span>TSS</span><span>${r0(d.tss)}</span></div>`; }, m, H);
}

function drawWeekly() {
  const el = $("#weekly"), wk = S.m.weeks, n = wk.length, goal = S.profile.weeklyHours;
  const W = Math.max(300, el.clientWidth || 600), H = 230, m = { l: 30, r: 8, t: 10, b: 24 }, order = ["swim", "bike", "run", "strength", "other"];
  const tot = wk.map(w => order.reduce((a, s) => a + w.h[s], 0)), tk = niceTicks(0, Math.max(goal * 1.15, ...tot), 4), hi = tk[tk.length - 1];
  const bw = (W - m.l - m.r) / n, y = v => m.t + (hi - v) / hi * (H - m.t - m.b);
  let s = tk.map(v => `<line class="gridl" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${m.l - 6}" y="${y(v) + 3.5}" text-anchor="end">${v}</text>`).join("");
  wk.forEach((w, i) => { let acc = 0; const x0 = m.l + i * bw + bw * 0.16, ww = bw * 0.68; for (const sp of order) { const v = w.h[sp]; if (v <= 0) continue; s += `<rect class="f-${sp}" x="${x0.toFixed(1)}" y="${y(acc + v).toFixed(1)}" width="${ww.toFixed(1)}" height="${(y(acc) - y(acc + v)).toFixed(1)}"${i === n - 1 ? ' opacity=".55"' : ""}/>`; acc += v; }
    const ev = Math.max(1, Math.ceil(52 / bw)); if ((n - 1 - i) % ev === 0) s += `<text class="ax" x="${x0 + ww / 2}" y="${H - 6}" text-anchor="middle">${fmtD(w.start)}</text>`; });
  s += `<line class="goal" x1="${m.l}" x2="${W - m.r}" y1="${y(goal)}" y2="${y(goal)}"/><line class="hoverline" y1="${m.t}" y2="${H - m.b}" style="display:none"/><rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Týdenní objem podle disciplín">${s}</svg>`;
  attachHover(el, el.querySelector("svg"), n, i => m.l + i * bw + bw / 2, i => { const w = wk[i]; return `<b>Týden od ${fmtD(w.start)}${i === n - 1 ? " (probíhá)" : ""}</b>` + order.filter(s => w.h[s] > 0).map(s => `<div><span>${SPORTS[s]}</span><span>${r1(w.h[s]).toLocaleString("cs-CZ")} h</span></div>`).join("") + `<div><span>Celkem</span><span>${r1(tot[i]).toLocaleString("cs-CZ")} h</span></div><div><span>TSS</span><span>${r0(w.tss)}</span></div>`; }, m, H);
}

function renderZones(m) {
  const z = m.zones, sum = z.reduce((a, b) => a + b, 0);
  const bar = (arr, lbl) => { const t = arr.reduce((a, b) => a + b, 0) || 1; return arr.map((v, k) => v > 0 ? `<div class="z${k + 1}" style="flex:${v}" data-tip="z${k + 1}" data-extra="Tvůj podíl: ${r0(v / t * 100)} % času">${lbl && v / t > 0.07 ? "Z" + (k + 1) : ""}</div>` : "").join(""); };
  if (!sum) { $("#zTotal").innerHTML = ""; $("#zSports").innerHTML = `<p class="note">Žádná data o zónách za 28 dní.</p>`; $("#polar").innerHTML = ""; $("#polarPill").innerHTML = ""; return; }
  $("#zTotal").innerHTML = bar(z, true);
  $("#zSports").innerHTML = ["swim", "bike", "run"].filter(s => m.zonesSport[s]).map(s => { const a = m.zonesSport[s], t = a.reduce((x, y) => x + y, 0); return `<div class="zrow"><span class="sport"><i class="b-${s}"></i>${SPORTS[s]}</span><div class="zbar">${bar(a)}</div><span class="num note" style="text-align:right">${r0(t / 60)} h</span></div>`; }).join("");
  const p = m.polar, ok = p.low >= 0.55 && p.low <= 0.82;
  $("#polarPill").innerHTML = `<span class="pill ${ok ? "good" : "warn"}">${ok ? "70/30 ✓" : p.low > 0.82 ? "chybí intenzita" : "moc tvrdě"}</span>`;
  $("#polar").innerHTML = `<div><small data-tip="polarLow">Lehce Z1–2</small><b>${r0(p.low * 100)} %</b><span> cíl ~70 %</span></div><div><small data-tip="polarMid">Tempo Z3</small><b>${r0(p.mid * 100)} %</b><span> cíl 10–20 %</span></div><div><small data-tip="polarHigh">Těžce Z4–5</small><b>${r0(p.high * 100)} %</b><span> cíl 10–20 %</span></div>`;
}

function drawRadar() {
  const el = $("#radar"), now = S.m.radar, prev = S.m.radarPrev; if (!now) return;
  const W = Math.min(Math.max(260, el.clientWidth || 360), 420), H = W * 0.92, cx = W / 2, cy = H / 2 + 4, R = Math.min(W, H) / 2 - 46, N = now.length;
  const pt = (i, v) => { const a = -Math.PI / 2 + i * 2 * Math.PI / N; return [cx + Math.cos(a) * R * v / 100, cy + Math.sin(a) * R * v / 100]; };
  let s = [25, 50, 75, 100].map(v => `<polygon class="r-ring" points="${now.map((_, i) => pt(i, v).map(c => c.toFixed(1)).join(",")).join(" ")}"/>`).join("");
  s += now.map((_, i) => { const p = pt(i, 100); return `<line class="r-axis" x1="${cx}" y1="${cy}" x2="${p[0].toFixed(1)}" y2="${p[1].toFixed(1)}"/>`; }).join("");
  if (prev) s += `<polygon class="r-prev" points="${prev.map((d, i) => pt(i, Math.max(2, d[1])).map(c => c.toFixed(1)).join(",")).join(" ")}"/>`;
  s += `<polygon class="r-now" points="${now.map((d, i) => pt(i, Math.max(2, d[1])).map(c => c.toFixed(1)).join(",")).join(" ")}"/>`;
  s += now.map((d, i) => { const p = pt(i, Math.max(2, d[1])); return `<circle class="r-dot" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.2"/>`; }).join("");
  s += now.map((d, i) => { const p = pt(i, 118), a = -Math.PI / 2 + i * 2 * Math.PI / N, c = Math.cos(a), anc = Math.abs(c) < 0.3 ? "middle" : c > 0 ? "start" : "end"; const dy = Math.sin(a) > 0.7 ? 10 : Math.sin(a) < -0.7 ? -6 : 0; return `<text class="r-lab" data-tip="${TK(d[0])}" x="${p[0].toFixed(1)}" y="${(p[1] + dy).toFixed(1)}" text-anchor="${anc}">${d[0]}</text><text class="r-val" x="${p[0].toFixed(1)}" y="${(p[1] + dy + 13).toFixed(1)}" text-anchor="${anc}">${d[1]}</text>`; }).join("");
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="max-width:100%;height:auto;margin:0 auto" role="img" aria-label="Radar schopností">${s}</svg>`;
  $("#rlist").innerHTML = now.map((d, i) => { const dv = prev ? d[1] - prev[i][1] : 0; return `<div><span data-tip="${TK(d[0])}">${d[0]}</span><b>${d[1]}</b><em class="${dv > 1 ? "up" : dv < -1 ? "down" : "flat"}">${dv > 0 ? "+" : ""}${dv}</em></div>`; }).join("") + `<div class="note" style="display:block;margin-top:4px">Plavání, kolo a běh = výkonnost na ${RACE[S.profile.raceType].label}: tvůj čas proti typickému amatérovi (65 %) a zvládnutí závodní vzdálenosti (35 %).</div>`;
}

function renderHeat(m) {
  const days = m.days, end = TODAY, start = addDays(addDays(end, -dowMon(end)), -25 * 7), map = {};
  for (const d of days) map[d.date] = d;
  const vals = days.filter(d => d.tss > 0).map(d => d.tss).sort((a, b) => a - b), q = p => vals[Math.floor(p * (vals.length - 1))] || 1;
  const th = [q(.25), q(.5), q(.75)];
  let h = "", active = 0, streak = 0, total = 0;
  for (let i = 0; i < 26 * 7; i++) { const ds = addDays(start, i); if (ds > end) { h += `<i style="visibility:hidden"></i>`; continue; } const d = map[ds], t = d?.tss || 0; const c = !t ? "" : t <= th[0] ? "h1" : t <= th[1] ? "h2" : t <= th[2] ? "h3" : "h4"; h += `<i class="${c}" title="${fmtD(ds)}: ${r0(t)} TSS"></i>`; }
  $("#heat").innerHTML = h;
  for (let i = days.length - 1; i >= 0; i--) { if (days[i].n > 0) streak++; else if (i < days.length - 1) break; }
  const l28 = days.slice(-28); active = l28.filter(d => d.n > 0).length; total = l28.reduce((a, d) => a + d.n, 0);
  const restDays = 28 - active;
  $("#streak").textContent = streak > 1 ? `Série ${streak} dní v řadě` : "";
  $("#consist").innerHTML = `<div><small>Aktivní dny</small><b>${active}/28</b></div><div><small>Tréninků</small><b>${total}</b><span> za 28 dní</span></div><div><small>Dny volna</small><b>${restDays}</b><span> ${restDays < 3 ? "málo!" : "za 28 dní"}</span></div>`;
}

function lineChart(el, opt) {
  const data = opt.data, n = data.length; if (!n) { el.innerHTML = ""; return; }
  const W = Math.max(280, el.clientWidth || 500), H = opt.H || 200, m = { l: 34, r: 10, t: 10, b: 22 };
  const vals = []; for (const d of data) for (const s of opt.series) { const v = d[s.key]; if (Number.isFinite(v)) vals.push(v); } if (opt.band) for (const d of data) { if (Number.isFinite(d.lo)) vals.push(d.lo, d.hi); }
  if (!vals.length) { el.innerHTML = `<p class="note">${opt.empty || "Bez dat"}</p>`; return; }
  const tk = niceTicks(Math.min(...vals) - (opt.padLo || 0), Math.max(...vals), 4), lo = tk[0], hi = tk[tk.length - 1];
  const x = i => m.l + i * (W - m.l - m.r) / Math.max(1, n - 1), y = v => m.t + (hi - v) / ((hi - lo) || 1) * (H - m.t - m.b);
  let s = tk.map(v => `<line class="gridl" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${m.l - 6}" y="${y(v) + 3.5}" text-anchor="end">${v}</text>`).join("");
  if (opt.band) { const up = [], dn = []; data.forEach((d, i) => { if (Number.isFinite(d.lo)) { up.push([x(i), y(d.hi)]); dn.unshift([x(i), y(d.lo)]); } }); if (up.length > 1) s += `<path d="${pathOf(up.concat(dn))}Z" fill="var(--good)" opacity=".12"/>`; }
  for (const se of opt.series) {
    const pts = []; data.forEach((d, i) => { if (Number.isFinite(d[se.key])) pts.push([x(i), y(d[se.key]), i]); });
    if (se.bars) { const bw = Math.max(2, (W - m.l - m.r) / n * 0.6); s += pts.map(p => `<rect x="${(p[0] - bw / 2).toFixed(1)}" y="${p[1].toFixed(1)}" width="${bw.toFixed(1)}" height="${(y(lo) - p[1]).toFixed(1)}" fill="var(--${se.color})" opacity="${se.op || .75}" rx="1"/>`).join(""); }
    else if (se.dots) s += pts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.4" fill="var(--${se.color})" opacity=".55"/>`).join("");
    else if (pts.length > 1) { s += `<path d="${pathOf(pts)}" fill="none" stroke="var(--${se.color})" stroke-width="${se.w || 2}"/>`; const lp = pts[pts.length - 1]; s += `<circle cx="${lp[0]}" cy="${lp[1]}" r="3.5" fill="var(--${se.color})"/>`; }
  }
  if (opt.ref != null) s += `<line class="goal" x1="${m.l}" x2="${W - m.r}" y1="${y(opt.ref)}" y2="${y(opt.ref)}"/>`;
  const step = Math.max(7, Math.ceil(n / Math.max(2, Math.floor((W - m.l - m.r) / 62)) / 7) * 7); for (let i = n - 1; i >= 0; i -= step) s += `<text class="ax" x="${x(i)}" y="${H - 5}" text-anchor="${i === n - 1 ? "end" : "middle"}">${fmtD(data[i].date)}</text>`;
  if (opt.title) s += `<text class="ax" x="${m.l}" y="${m.t + 2}" dy="-1" style="font-family:var(--font-body);font-size:13px">${opt.title}</text>`;
  s += `<line class="hoverline" y1="${m.t}" y2="${H - m.b}" style="display:none"/><rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(opt.label)}">${s}</svg>`;
  attachHover(el, el.querySelector("svg"), n, x, i => `<b>${fmtDL(data[i].date)}</b>` + opt.tip(data[i]), m, H);
}
function drawHRV() {
  const L = S.m.last, data = S.m.days.slice(-90).map(d => ({ date: d.date, v: d.w?.hrv, avg: d.hrv7, lo: d.hrvBase ? d.hrvBase - d.hrvSd : NaN, hi: d.hrvBase ? d.hrvBase + d.hrvSd : NaN }));
  lineChart($("#hrv"), { data, H: 230, label: "HRV trend", band: true, empty: "Žádná HRV data. Nahraj wellness CSV.", series: [{ key: "v", color: "good", dots: true }, { key: "avg", color: "good", w: 2.4 }], tip: d => `<div><span>HRV</span><span>${d.v ?? "–"} ms</span></div><div><span>7 dní</span><span>${d.avg ? r0(d.avg) : "–"} ms</span></div><div><span>Normál</span><span>${Number.isFinite(d.lo) ? r0(d.lo) + "–" + r0(d.hi) : "–"}</span></div>` });
  const h7 = L.hrv7, hb = L.hrvBase;
  $("#hrvPill").innerHTML = h7 && hb ? `<span class="pill ${h7 < hb - L.hrvSd ? "bad" : h7 < hb - 0.5 * L.hrvSd ? "warn" : "good"}">${h7 < hb - L.hrvSd ? "pod normálem" : h7 < hb - 0.5 * L.hrvSd ? "klesá" : "v normálu"}</span>` : "";
}
function drawRHR() {
  const data = S.m.days.slice(-42).map(d => ({ date: d.date, v: d.w?.rhr }));
  lineChart($("#rhr"), { data, H: 150, label: "Klidový tep", title: "Klidový tep (tepy/min)", ref: S.m.last.rhrBase ? r0(S.m.last.rhrBase) : null, empty: "Bez dat o klidovém tepu", series: [{ key: "v", color: "run", w: 2 }], tip: d => `<div><span>Klidový tep</span><span>${d.v ?? "–"}</span></div>` });
}
function drawSleep() {
  const data = S.m.days.slice(-42).map(d => ({ date: d.date, v: d.w?.sleep }));
  lineChart($("#sleep"), { data, H: 150, label: "Spánek", title: "Spánek (h), čárkovaně 8 h", ref: 8, padLo: 1, empty: "Bez dat o spánku", series: [{ key: "v", color: "strength", bars: true }], tip: d => `<div><span>Spánek</span><span>${d.v != null ? r1(d.v).toLocaleString("cs-CZ") + " h" : "–"}</span></div>` });
}

function renderActs() {
  const list = [...S.acts].sort((a, b) => b.date.localeCompare(a.date)).slice(0, S.actsShown), canEdit = S.source !== "demo";
  const need = a => !a.rpeOwn && !a.wOwn && (a.sport === "strength" || (a.sport === "bike" && a.trainer)) && !a.rpeEff;
  $("#acts").innerHTML = `<thead><tr><th>Datum</th><th>Sport</th><th>Trénink</th><th class="n">Čas</th><th class="n">Vzdálenost</th><th class="n">Prům. tep</th><th data-tip="rpe">Náročnost</th><th data-tip="wOwn">Výkon kolo</th><th class="n" data-tip="load">Zátěž</th></tr></thead><tbody>` +
    list.map(a => `<tr${need(a) ? ' class="need"' : ""}><td>${fmtD(a.date)}</td><td><span class="sport"><i class="b-${a.sport}"></i>${SPORTS[a.sport] || a.sport}${a.trainer ? ' <span class="note">trenažér</span>' : ""}</span></td><td class="name"><button type="button" class="linkbtn" data-open="${esc(a.id)}">${esc(a.name)}</button></td><td class="n">${fmtDur(a.dur)}</td><td class="n">${a.dist ? (a.sport === "swim" ? r0(a.dist * 1000).toLocaleString("cs-CZ") + " m" : r1(a.dist).toLocaleString("cs-CZ") + " km") : "–"}</td><td class="n">${a.hr || "–"}</td>
      <td>${canEdit ? `<select class="rpe" data-id="${esc(a.id)}" aria-label="Náročnost ${esc(a.name)}"><option value="">${a.rpe ? "Garmin: " + a.rpe : need(a) ? "Ohodnoť…" : "–"}</option>${RPE_TXT.slice(1).map((t, i) => `<option value="${i + 1}"${a.rpeOwn === i + 1 ? " selected" : ""}>${t}</option>`).join("")}</select>` : (a.rpeEff || "–")}</td>
      <td>${a.sport === "bike" && canEdit ? `<input class="watt" data-id="${esc(a.id)}" type="number" min="0" max="800" step="5" placeholder="W" value="${a.wOwn || ""}" aria-label="Průměrný výkon ve wattech">` : ""}</td>
      <td class="n">${r0(a.tss || 0)} <span class="src src-${a.src.replace(/\s.*/, "").toLowerCase()}" data-tip="load">${a.src}</span>${a.src !== "tep" && a.tssHr != null && Math.abs(a.tssHr - a.tss) >= 5 ? `<div class="note">z tepu ${r0(a.tssHr)}</div>` : ""}</td></tr>`).join("") + `</tbody>`;
  $("#moreActs").hidden = S.acts.length <= S.actsShown;
  const n = S.acts.filter(a => diffDays(a.date, TODAY) < 28 && need(a)).length;
  $("#actsHint").innerHTML = canEdit ? (n ? `<b>${n} tréninků za 28 dní nemá hodnocení náročnosti</b> (posilovna a kolo na trenažéru). Ohodnoť je ve sloupci Náročnost, zátěž se přepočítá. U kola můžeš zadat i průměrné watty.` : "Náročnost (RPE 1–10) a watty u kola můžeš upravit u každého tréninku, zátěž se hned přepočítá.") : "";
}

/* ---------------- Zones ---------------- */
const paceSec = s => { const m = String(s || "").trim().match(/^(\d{1,2}):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : null; };
const secPace = v => { v = Math.round(v); return Math.floor(v / 60) + ":" + pad(v % 60); };
let ZN = null;
// zóny z tepové rezervy: 60, 70, 80 a 90 % mezi klidovým a maximálním tepem; na kole je maximum odhadem o 7 tepů níž
const BIKE_HR = 7, hrrZones = (mx, rest) => { const e = [.6, .7, .8, .9].map(f => Math.round(rest + (mx - rest) * f)); return [[null, e[0] - 1], [e[0], e[1] - 1], [e[1], e[2] - 1], [e[2], e[3] - 1], [e[3], null]]; };
// čas v zónách ze záznamu tepu (hh = [nejnižší tep, [sekundy po jednom tepu]]), přepočtený na délku tréninku
function hrMinutes(a) {
  if (!a.hh) return a.z; const Z = a.sport === "bike" ? ZN.hrB : ZN.hr, s = [0, 0, 0, 0, 0]; let t = 0;
  a.hh[1].forEach((v, i) => { const b = a.hh[0] + i; t += v; s[Math.max(0, Z.findLastIndex(q => q[0] == null || b >= q[0]))] += v; });
  return t ? s.map(v => Math.round(v / t * a.dur)) : a.z;
}
function zones() {
  const P = S.profile, L = P.lthr || Math.round(P.maxHr * 0.9), F = P.ftp, T = paceSec(P.runPace), C = paceSec(P.css);
  const R = (a, b, base) => [a == null ? null : Math.round(base * a), b == null ? null : Math.round(base * b)];
  return {
    lthr: L, auto: !P.lthr,
    hr: hrrZones(P.maxHr, P.restHr), hrB: hrrZones(P.maxHr - BIKE_HR, P.restHr),
    pw: F ? [R(null, .55, F), R(.56, .75, F), R(.76, .90, F), R(.91, 1.05, F), R(1.06, 1.20, F)] : null,
    run: T ? [[T * 1.29, null], [T * 1.14, T * 1.29], [T * 1.06, T * 1.13], [T * 0.99, T * 1.05], [null, T * 0.97]] : null,
    swim: C ? [[C + 15, null], [C + 8, C + 14], [C + 3, C + 7], [C - 1, C + 2], [null, C - 2]] : null
  };
}
const ZS = {
  hr: (k, bike) => { const [a, b] = (bike ? ZN.hrB : ZN.hr)[k]; return a == null ? `pod ${b + 1} tepů` : b == null ? `nad ${a} tepů` : `${a}–${b} tepů`; },
  pw: k => { if (!ZN.pw) return ""; const [a, b] = ZN.pw[k]; return a == null ? `pod ${b} W` : `${a}–${b} W`; },
  run: k => { if (!ZN.run) return ""; const [a, b] = ZN.run[k]; return b == null ? `pomaleji než ${secPace(a)}/km` : a == null ? `rychleji než ${secPace(b)}/km` : `${secPace(a)}–${secPace(b)}/km`; },
  swim: k => { if (!ZN.swim) return ""; const [a, b] = ZN.swim[k]; return b == null ? `pomaleji než ${secPace(a)}/100 m` : a == null ? `rychleji než ${secPace(b)}/100 m` : `${secPace(a)}–${secPace(b)}/100 m`; }
};
const ZNAMES = ["Z1 Regenerace", "Z2 Aerobní", "Z3 Tempo", "Z4 Práh", "Z5 VO2max"];
function zonesText() { return ZNAMES.map((n, k) => `${n}: ${ZS.hr(k)}${ZS.run(k) ? "; běh " + ZS.run(k) : ""}${ZS.swim(k) ? "; plavání " + ZS.swim(k) : ""}${ZS.pw(k) ? "; kolo " + ZS.pw(k) : ""}`).join(" | ") + ` (tepové zóny z tepové rezervy: max ${S.profile.maxHr}, klid ${S.profile.restHr}; na kole tep ${ZNAMES.map((n, k) => `Z${k + 1} ${ZS.hr(k, true)}`).join(", ")}; prahový tep v běhu ${ZN.lthr}${ZN.auto ? ", odhad" : ""})`; }

/* ---------------- Workout library & weekly plan ---------------- */
const PHASE = { base: "Základ", build: "Rozvoj", peak: "Vrchol", taper: "Ladění" };
const KIF = { bike_vo2: .84, bike_ss: .82, bike_tempo: .78, bike_long: .68, bike_easy: .6, run_easy: .7, run_long: .72, run_int: .85, brick: .8, swim_css: .8, swim_tech: .65, swim_endur: .72 };
const STRENGTH = {
  base: ["Rozcvička 8 min: švihadlo nebo kolo + dynamický strečink", "Dřep s činkou 4× 6–8 (2 opakování v záloze)", "Rumunský mrtvý tah 3× 8", "Bulharský dřep 3× 8 na nohu", "Přítahy činky v předklonu 3× 10 + kliky 3× 12", "Copenhagen plank 3× 20 s, výpony na lýtka 3× 15"],
  build: ["Rozcvička 8 min + 2 lehké série dřepu", "Dřep 3× 5 + hned výskoky na bednu 3× 5", "Mrtvý tah 3× 5", "Výpady v chůzi 3× 10 na nohu", "Shyby nebo přítahy 3× 8", "Pallof press 3× 10 na stranu, výpony jednonož 3× 12"],
  peak: ["Údržba, nejdi do únavy", "Dřep 2× 5, mrtvý tah 2× 5", "Výskoky na bednu 2× 5", "Core 10 min"],
  taper: ["Jen aktivace 20 min: výskoky 2× 5, glute bridge 2× 10, plank 2× 30 s"],
  core: ["Plank 3× 45 s, boční plank 2× 30 s na stranu", "Dead bug 3× 10, ptakopes 3× 10", "Glute bridge jednonož 3× 12", "Monster walk s gumou 2× 15 kroků", "Rotace a přítahy s gumou pro plavání 3× 12"]
};
function wo(kind, mins, ph) {
  mins = Math.max(15, Math.round(mins / 5) * 5);
  const h = k => ZS.hr(k, /^bike/.test(kind)), pw = k => ZS.pw(k) ? `, ${ZS.pw(k)}` : "", rn = k => ZS.run(k) ? `, ${ZS.run(k)}` : "", sw = k => ZS.swim(k) ? ` (${ZS.swim(k)})` : "";
  const F = S.profile.ftp;
  const L = {
    bike_vo2: () => { const n = ph === "taper" ? 3 : ph === "peak" ? 5 : 4; return ["bike", `Kolo – VO2max ${n}× 4 min`, true, [`Rozjetí 15 min v Z1–2 (${h(1)})`, `3× 30 s svižně na prokrvení`, `${n}× 4 min v Z5 (${h(4)}${pw(4)}), mezi nimi 4 min lehce`, `Zbytek v Z2 (${h(1)}), vyjetí 10 min`]]; },
    bike_ss: () => { const n = mins >= 75 ? 3 : 2; return ["bike", `Kolo – sweet spot ${n}× 12 min`, true, [`Rozjetí 15 min v Z1–2`, `${n}× 12 min na hranici Z3/Z4 (${r0(ZN.lthr * .9) - BIKE_HR}–${r0(ZN.lthr * .97) - BIKE_HR} tepů${F ? `, ${Math.round(F * .88)}–${Math.round(F * .94)} W` : ""}), mezi nimi 5 min lehce`, `Zbytek v Z2, vyjetí 10 min`]]; },
    bike_tempo: () => ["bike", `Kolo – tempo 2× 15 min`, true, [`Rozjetí 15 min v Z1–2`, `2× 15 min v Z3 (${h(2)}${pw(2)}), kadence 85–95, mezi nimi 5 min lehce`, `Zbytek v Z2 (${h(1)}), vyjetí 10 min`]],
    bike_long: () => ["bike", `Kolo – dlouhá vytrvalost`, false, [`${fmtDur(mins)} rovnoměrně v Z2 (${h(1)}${pw(1)})`, `Kadence 85–95, do kopců nepřekračuj Z3`, `Trénuj výživu: ${mins >= 120 ? "60–80" : "40–60"} g sacharidů za hodinu`]],
    bike_easy: () => ["bike", `Kolo – lehké protočení`, false, [`${fmtDur(mins)} v Z1 (${h(0)}), kadence 90–100`, `Cílem je prokrvení, ne trénink`]],
    run_easy: () => ["run", `Běh – klidný Z2`, false, [`${fmtDur(mins)} v Z2 (${h(1)}${rn(1)})`, `Tempo, při kterém mluvíš v celých větách`, `Na konci 4× 20 s rovinka, mezi nimi 1 min volně`]],
    run_long: () => ["run", `Běh – dlouhý`, false, [`${fmtDur(mins)} v Z2 (${h(1)}${rn(1)})`, `V kuse, rozhoduje tep, ne tempo`, mins >= 75 ? `S sebou gel nebo 30–40 g sacharidů a pití` : `Pití podle potřeby`]],
    run_int: () => ["run", `Běh – intervaly 5× 3 min`, true, [`Rozběhání 15 min v Z1–2 + 4× rovinka`, `5× 3 min v Z4 (${h(3)}${rn(3)}), mezi nimi 2 min klus`, `Vyklusání 10 min`]],
    brick: () => ["run", `Brick – běh hned po kole`, false, [`Do 3 min po kole ${fmtDur(mins)} běhu`, `Prvních 5 min lehce, pak Z3 (${h(2)})`, `Hlídej rychlou kadenci 170+ kroků/min`]],
    swim_css: () => { const n = ph === "base" ? 8 : 10; return ["swim", `Plavání – CSS ${n}× 100 m`, true, [`Rozplavání 300 m volně + 4× 50 m technika`, `${n}× 100 m na CSS${sw(3)}, pauza 15–20 s`, `200 m volně, 4× 25 m rychle, vyplavání 200 m`]]; },
    swim_tech: () => ["swim", `Plavání – technika`, false, [`Rozplavání 200 m`, `8× 50 m drily: catch-up, prsty po hladině, rotace 6-1-6, s ploutvemi`, `6× 100 m v Z2${sw(1)}, dlouhé záběry, dýchání na 3`, `Vyplavání 200 m`]],
    swim_endur: () => ["swim", `Plavání – vytrvalost 3× 400 m`, false, [`Rozplavání 300 m`, `3× 400 m v Z2${sw(1)}, pauza 30 s`, `Vyplavání 200 m`]],
    strength_a: () => ["strength", ph === "base" ? "Posilovna – síla" : ph === "build" ? "Posilovna – síla a výbušnost" : "Posilovna – údržba", false, STRENGTH[ph] || STRENGTH.base],
    strength_b: () => ["strength", "Posilovna – core a stabilita", false, STRENGTH.core],
    mobility: () => ["other", "Mobilita a protažení", false, ["15–20 min: kyčle, hrudní páteř, lýtka, válec na stehna", "Jinak volno, hodně spát"]]
  };
  const [sport, title, key, steps] = L[kind]();
  const tss = sport === "strength" ? Math.round(mins * 0.35) : kind === "mobility" ? 0 : Math.round(mins / 60 * KIF[kind] ** 2 * 100);
  return { kind, sport, title, mins, key, steps, tss, fuel: (sport === "bike" || sport === "run") && mins >= 75 ? (mins >= 150 ? "Během: 60–90 g sacharidů/h, 500–750 ml pití/h se sodíkem" : "Během: 40–60 g sacharidů/h, asi 500 ml pití/h") : "" };
}
function phaseOf(date) {
  const P = S.profile; if (!P.raceDate) return "base";
  const left = diffDays(date, P.raceDate), R = RACE[P.raceType] || RACE.olympic;
  if (left < 0) return "base"; if (left <= R.taper) return "taper"; if (left <= R.taper + 21) return "peak"; if (left <= R.taper + 63) return "build"; return "base";
}
function autoPlan() {
  const P = S.profile, m = S.m, mon = addDays(TODAY, -dowMon(TODAY)), ph = phaseOf(addDays(mon, 3));
  const wk = Math.floor(diffDays("2026-01-05", mon) / 7), recovery = (ph === "base" || ph === "build") && ((wk % 4) + 4) % 4 === 3;
  const recent = mean(m.weeks.slice(-5, -1).map(w => Object.values(w.h).reduce((a, b) => a + b, 0)));
  let H = ph === "taper" ? recent * 0.55 : recovery ? recent * 0.65 : Math.min(P.weeklyHours, Math.max(3, recent * 1.1 + 0.25));
  H = Math.max(2, H);
  const sg = P.strengthGoal || 0, weak = m.radar ? [...m.radar.slice(0, 3)].sort((a, b) => a[1] - b[1])[0][0] : null;
  const key = ph === "base" ? "bike_tempo" : ph === "build" ? "bike_ss" : "bike_vo2";
  const runQ = ph === "build" || ph === "peak" ? "run_int" : "run_easy";
  let slots = [[0, "strength_a", -45], [0, "swim_tech", .11], [1, recovery ? "bike_easy" : key, .15], [2, recovery ? "run_easy" : runQ, .12], [2, "strength_b", -35],
    [3, recovery ? "swim_tech" : "swim_css", .12], [4, "mobility", -20], [5, "bike_long", .28], [5, "brick", -15], [6, "run_long", .2]];
  if (sg < 2 || recovery || ph === "taper") slots = slots.filter(s => s[1] !== "strength_b");
  if (sg < 1) slots = slots.filter(s => s[1] !== "strength_a");
  if (!(ph === "build" || ph === "peak") || recovery) slots = slots.filter(s => s[1] !== "brick");
  if (!recovery && ph !== "taper" && H >= 5) {
    if (weak === "Plavání") slots = slots.map(s => s[1] === "mobility" ? [4, "swim_endur", .1] : s);
    else if (weak === "Běh") slots = slots.map(s => s[1] === "mobility" ? [4, "run_easy", .09] : s);
    else if (weak === "Kolo") slots = slots.map(s => s[1] === "bike_long" ? [5, "bike_long", .34] : s);
  }
  const MIN = { swim: 25, run: 25, bike: 40 }, MAX = { bike_long: 300, run_long: 150 };
  const MINK = { bike_tempo: 65, bike_ss: 60, bike_vo2: 60, run_int: 50, swim_css: 40, swim_tech: 35, swim_endur: 40, bike_long: 60, run_long: 40 };
  const minOf = s => s[2] < 0 ? -s[2] : (MINK[s[1]] || MIN[s[1].split("_")[0]] || 15);
  const budget = H * 60, need = () => slots.filter(s => s[1] !== "mobility").reduce((a, s) => a + minOf(s), 0);
  for (const drop of ["brick", "swim_endur", "run_easy@4", "swim_tech@0", "strength_b"]) {
    if (need() <= budget) break;
    const [k, d] = drop.split("@"); slots = slots.filter(s => !(s[1] === k && (d == null || s[0] === +d)));
  }
  if (!slots.some(s => s[0] === 4)) slots.push([4, "mobility", -20]);
  const fixed = slots.filter(s => s[2] < 0 && s[1] !== "mobility").reduce((a, s) => a - s[2], 0);
  const flexSlots = slots.filter(s => s[2] > 0), minFlex = flexSlots.reduce((a, s) => a + minOf(s), 0);
  const flex = Math.max(minFlex, budget - fixed), wsum = flexSlots.reduce((a, s) => a + s[2], 0);
  const days = [...Array(7)].map((_, i) => ({ date: addDays(mon, i), items: [] }));
  for (const [d, kind, w] of slots) {
    let mins = w < 0 ? -w : flex * w / wsum; const sp = kind.split("_")[0];
    mins = clamp(mins, MINK[kind] || MIN[sp] || 15, MAX[kind] || 240);
    if (ph === "taper" && kind.startsWith("strength")) mins = 25;
    days[d].items.push(wo(kind, mins, ph));
  }
  return { mon, ph, recovery, H, days, source: "auto" };
}
// týden domluveného bloku; plán uložený přímo na daný týden má přednost
const blokWeek = mon => S.blok?.weeks.find(w => w.mon === mon) || null;
function currentPlan() {
  const auto = autoPlan(), ai = S.source === "demo" ? null : S.aiPlan && S.aiPlan.mon === auto.mon ? S.aiPlan : weekFor(auto.mon);
  if (!ai) return adaptPlan(auto);
  return adaptPlan({ ...auto, days: ai.days, name: ai.name, note: ai.note, source: "ai", recovery: /odlehč/i.test(ai.name || ""), H: ai.days.reduce((a, d) => a + d.items.reduce((x, i) => x + (i.sport === "other" ? 0 : i.mins), 0), 0) / 60 });
}
const actsOn = date => S.acts.filter(a => a.date === date);
const DOW = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];
function itemHTML(it, open) {
  return `<details class="item ${esc(it.sport)}"${open ? " open" : ""}><summary>${esc(it.title)}${it.key ? ` <span class="pill info" data-tip="key">klíčový</span>` : ""}<div class="meta">${it.mins ? fmtDur(it.mins) : ""}${it.tss ? ` · ~${it.tss} TSS` : ""}</div></summary>${it.steps?.length ? `<ol>${it.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}${it.fuel ? `<div class="fuel">${esc(it.fuel)}</div>` : ""}</details>`;
}
function renderPlan() {
  const p = currentPlan(); S.plan = p;
  const sun = addDays(p.mon, 6);
  $("#planRange").textContent = `${fmtD(p.mon)}–${fmtD(sun)}`;
  $("#planTitle").textContent = p.source === "ai" ? "Plán od trenéra" : "Automatický plán";
  $("#planSub").innerHTML = `Blok <b data-tip="sezona">${esc(phaseName())}</b>${p.recovery ? " · <span class=\"pill info\" data-tip=\"recovery\">odlehčovací týden</span>" : ""}${S.profile.raceDate ? ` · do závodu ${Math.max(0, diffDays(TODAY, S.profile.raceDate))} dní` : ""}`;
  const plannedH = p.days.reduce((a, d) => a + d.items.reduce((x, i) => x + (i.sport === "other" ? 0 : i.mins || 0), 0), 0) / 60;
  const plannedT = p.days.reduce((a, d) => a + d.items.reduce((x, i) => x + (i.tss || 0), 0), 0);
  const doneActs = S.acts.filter(a => a.date >= p.mon && a.date <= sun), doneH = doneActs.reduce((a, x) => a + x.dur, 0) / 60, doneT = doneActs.reduce((a, x) => a + (x.tss || 0), 0);
  $("#planSum").innerHTML = `<span>Plán: <b class="num">${r1(plannedH).toLocaleString("cs-CZ")} h</b> · ~${r0(plannedT)} TSS</span><span>Hotovo: <b class="num">${r1(doneH).toLocaleString("cs-CZ")} h</b> · ${r0(doneT)} TSS</span><div class="meter" title="Splněno ${r0(doneH / Math.max(0.1, plannedH) * 100)} %"><i style="width:${clamp(doneH / Math.max(0.1, plannedH) * 100, 0, 100)}%;background:var(--good)"></i></div>`;
  $("#planNote").hidden = !p.note; $("#planNote").textContent = p.note ? "Trenér: " + p.note : "";
  renderAdj(p);
  $("#week").innerHTML = p.days.map((d, i) => {
    const acts = actsOn(d.date), isToday = d.date === TODAY, past = d.date < TODAY;
    const trainItems = d.items.filter(it => it.sport !== "other");
    return `<div class="day${isToday ? " is-today" : ""}"><h4><span>${DOW[i]}${isToday ? " · dnes" : ""}</span><span class="note">${fmtD(d.date)}</span></h4>${d.items.length ? d.items.map(it => itemHTML(it, false)).join("") : `<div class="rest">Volno</div>`}${acts.map(a => `<div class="done">✓ ${esc(a.name)} · ${fmtDur(a.dur)} · ${r0(a.tss)} TSS</div>`).join("")}${past && !acts.length && trainItems.length ? `<div class="miss">Nesplněno</div>` : ""}</div>`;
  }).join("");
}
function normalizePlanDays(res, mon) {
  const days = [...Array(7)].map((_, i) => ({ date: addDays(mon, i), items: [] }));
  for (const d of Array.isArray(res?.days) ? res.days : []) {
    const day = days.find(x => x.date === String(d?.date)); if (!day || !Array.isArray(d.items)) continue;
    for (const it of d.items.slice(0, 4)) {
      const sport = ["swim", "bike", "run", "strength", "other"].includes(it?.sport) ? it.sport : "other", mins = clamp(Number(it?.mins) || 0, 0, 400), key = !!it?.key;
      day.items.push({ sport, title: String(it?.title || SPORTS[sport]).slice(0, 80), mins, key, steps: (Array.isArray(it?.steps) ? it.steps : []).slice(0, 8).map(s => String(s).slice(0, 240)), tss: sport === "strength" ? Math.round(mins * .35) : sport === "other" ? 0 : Math.round(mins / 60 * (key ? .82 : .7) ** 2 * 100) });
    }
  }
  return days;
}
async function makeAiPlan() {
  if (!sample) { $("#planStatus").textContent = "AI trenér funguje, když kokpit otevřeš v Claude."; return; }
  const btn = $("#aiPlanBtn"); btn.disabled = true; $("#planStatus").innerHTML = `<span class="thinking">Trenér sestavuje plán na týden, může to trvat i minutu…</span>`;
  const auto = autoPlan(), sun = addDays(auto.mon, 6);
  const prompt = rulesTurn() + `\n\nMOJE ZÓNY: ${zonesText()}\n\nAUTOMATICKÝ NÁVRH TÝDNE (fáze ${PHASE[auto.ph]}${auto.recovery ? ", odlehčovací týden" : ""}, cca ${r1(auto.H)} h):\n` + auto.days.map(d => `${d.date}: ${d.items.map(i => `${i.title} ${i.mins} min`).join(" + ") || "volno"}`).join("\n") +
    `\n\nÚKOL: Vytvoř optimální tréninkový plán na týden ${auto.mon} až ${sun}. Vycházej z dat, fáze přípravy, připravenosti, slabin a cíle ${S.profile.weeklyHours} h/týden (zvyšuj postupně, max +10 % proti posledním týdnům). Dny před dneškem (${TODAY}) vyplň podle skutečně odtrénovaných aktivit. Každý trénink popiš konkrétně s mými zónami (tepy, tempa). Posilovnu ${S.profile.strengthGoal}× týdně s konkrétními cviky.\nOdpověz POUZE JSON objektem: {"note":"2–3 věty proč je plán takhle","days":[{"date":"YYYY-MM-DD","items":[{"sport":"swim|bike|run|strength|other","title":"krátký název","mins":60,"key":false,"steps":["krok 1","krok 2"]}]}]} – přesně 7 dní, den volna má prázdné items.`;
  try {
    const res = await sample.json(prompt, { tools: coachTools() });
    const days = normalizePlanDays(res, auto.mon);
    if (!days.some(d => d.items.length)) throw { code: "invalid_json" };
    const doc = { mon: auto.mon, note: String(res.note || "").slice(0, 700), days, createdAt: new Date().toISOString() };
    S.aiPlan = doc; S.planMode = "ai"; try { localStorage.setItem("tk_planMode", "ai"); } catch (e) {}
    renderPlan(); renderTodayWorkout();
    $("#planStatus").textContent = "Plán od trenéra je hotový.";
    if (S.db) { try { await S.db.doc("coach/plan").set(doc); $("#planStatus").textContent = "Plán od trenéra je hotový a uložený."; } catch (e) {} }
  } catch (e) {
    $("#planStatus").innerHTML = `<span class="down">${esc(e?.code === "invalid_json" ? "Trenér vrátil plán v nečitelném tvaru. Zkus to znovu." : ERR[e?.code] || "Plán se nepodařilo vytvořit. Zkus to znovu.")}</span>`;
  } finally { btn.disabled = false; }
}

const dayDone = items => { const T = items.filter(i => i.mins && i.sport !== "other"), D = new Set(actsOn(TODAY).map(a => a.sport)); return T.length > 0 && T.every(i => D.has(i.sport)); };
function renderTodayWorkout() {
  const p = S.plan || currentPlan(), day = p.days.find(d => d.date === TODAY), items = day?.items || [], acts = actsOn(TODAY);
  const rd = Number.isFinite(S.m.last.ready) ? S.m.last.ready : S.m.days[S.m.days.length - 2]?.ready;
  let html = "";
  if (acts.length) html += `<p class="done" style="font-size:13px;margin:0 0 8px">Dnes už máš hotovo: ${acts.map(a => `${esc(a.name)} (${fmtDur(a.dur)}, ${r0(a.tss)} TSS)`).join(", ")}</p>`;
  if (!items.length) html += `<p class="rest" style="font-size:14px">Dnes je v plánu volno. Dej si 15 minut mobility, dobře se najez a jdi včas spát.</p>`;
  if (dayDone(items)) html += `<p class="sg">Dnešek máš splněný. Teď jídlo, pití a spánek.</p>`;
  for (const it of items) {
    if (acts.some(a => a.sport === it.sport)) { html += `<p class="note">Splněno z plánu: ${esc(it.title)}</p>`; continue; }
    const adapt = it.adj ? `<div class="adapt ${it.adjC === "bad" ? "bad" : ""}">${esc(it.adj)}</div>` : "";
    html += `<div class="wo"><i class="b-${esc(it.sport)}"></i><div><h3>${esc(it.title)}${it.key ? ` <span class="pill info" data-tip="key">klíčový</span>` : ""}</h3><div class="meta">${it.mins ? fmtDur(it.mins) : ""}${it.tss ? ` · ~${it.tss} TSS` : ""} · ${SPORTS[it.sport] || ""}</div>${it.steps?.length ? `<ol>${it.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}${it.fuel ? `<div class="fuel">${esc(it.fuel)}</div>` : ""}${adapt}</div></div>`;
  }
  $("#todayWo").innerHTML = html;
  $("#woSub").textContent = `${p.source === "ai" ? "Z plánu od trenéra" : "Z automatického plánu"} · ${phaseName()}`;
  renderNutrition(items, acts);
  decorateTips();
}
function renderNutrition(items, acts) {
  const P = S.profile, B = bodyLatest(), T = B ? bodyTarget(B) : null, ww = [...S.well].reverse().find(w => w.weight)?.weight;
  const kgNow = B?.weight || P.weight || ww || null, ref = T ? T.hi : (P.weight || ww || null);
  const mins = Math.max(items.reduce((a, i) => a + (i.sport === "other" ? 0 : i.mins || 0), 0), acts.reduce((a, x) => a + x.dur, 0));
  const endMin = Math.max(items.reduce((a, i) => a + (["swim", "bike", "run"].includes(i.sport) ? i.mins || 0 : 0), 0), acts.reduce((a, x) => a + (["swim", "bike", "run"].includes(x.sport) ? x.dur : 0), 0));
  const cls = endMin < 45 ? ["Lehký den", 3, 4] : endMin < 90 ? ["Střední zátěž", 4, 5] : endMin < 150 ? ["Náročný den", 5, 7] : ["Velmi náročný den", 6, 8];
  $("#noDef").setAttribute("aria-pressed", P.noDeficit === TODAY); $("#noDef").textContent = P.noDeficit === TODAY ? "Dnes bez deficitu ✓" : "Dnes bez deficitu";
  $("#cutRate").value = String(Number(P.cutRate) || 0);
  $("#nutriSub").textContent = cls[0] + (ref ? ` · sacharidy na ${r0(ref)} kg${T ? " (cílová hmotnost)" : ""}` : "");
  if (!ref) { $("#nutri").innerHTML = `<p class="note">Doplň hmotnost v profilu nebo měření složení těla a spočítám ti sacharidy, bílkoviny a energii.</p>`; return; }
  const key = items.some(i => i.key);
  renderFuel(items, ref, key, endMin);
  const rate = Number(P.cutRate) || 0, cutting = B && B.fatPct > 15 && rate > 0 && P.noDeficit !== TODAY, aggressive = cutting && rate >= 0.6;
  const protLo = B?.ffm ? B.ffm * (aggressive ? 2.2 : 1.8) : ref * 1.6, protHi = B?.ffm ? B.ffm * (aggressive ? 2.6 : 2.2) : ref * 2;
  const trainKcal = mins * (kgNow || ref) * 0.065; /* záměrně opatrně, hodinky výdej nadhodnocují */
  const rd = S.m.last.ready ?? S.m.days[S.m.days.length - 2]?.ready, lowReady = gate().c === "bad";
  const dayF = key || endMin >= 90 ? 0.25 : mins ? 0.8 : 1, dayLab = key || endMin >= 90 ? "klíčový/dlouhý trénink: jen čtvrtina deficitu" : mins ? "tréninkový den: 80 % deficitu" : "den volna: plný deficit";
  const base = B?.bmr ? B.bmr * 1.3 + trainKcal : null, wantDef = cutting ? rate * 7700 / 7 * dayF * (lowReady ? 0 : 1) : 0;
  const deficit = base ? r0(Math.min(wantDef, Math.max(0, base - B.bmr))) : 0, kcal = base ? base - deficit : null, capped = base && wantDef > deficit + 20;
  const protMid = (protLo + protHi) / 2, fatG = Math.max(60, ref * 0.8);
  const carbK = kcal ? Math.max(ref * 2, (kcal - protMid * 4 - fatG * 9) / 4) : null;
  const carbLo = carbK ? Math.min(ref * cls[1], carbK * 0.92) : ref * cls[1], carbHi = carbK ? Math.min(ref * cls[2], carbK * 1.08) : ref * cls[2];
  $("#nutri").innerHTML = `<div class="big">${kcal ? `<div><small data-tip="kcal">Energie</small><b>${(Math.round(kcal / 50) * 50).toLocaleString("cs-CZ")} kcal</b></div>` : ""}<div><small>Sacharidy</small><b>${r0(carbLo)}–${r0(carbHi)} g</b></div><div><small>Bílkoviny</small><b>${r0(protLo)}–${r0(protHi)} g</b></div>${kcal ? `<div><small>Tuky</small><b>${r0(fatG * 0.9)}–${r0(fatG * 1.1)} g</b></div>` : ""}<div><small>Pití</small><b>${cz(((kgNow || ref) * 0.035) + mins / 60 * 0.6)} l</b></div><div><small>Trénink</small><b>${mins ? fmtDur(mins) : "volno"}</b></div></div>
  <details><summary>Jak to počítám</summary><ul>${kcal ? `<li>Energie = bazální metabolismus ${B.bmr} kcal × 1,3 + trénink ~${r0(trainKcal)} kcal${deficit ? ` − <b>${deficit} kcal</b> deficit (${dayLab}${""})` : ""}${capped ? ". Deficit je omezený, aby příjem neklesl pod bazální metabolismus" : ". Nikdy pod bazální metabolismus"}.</li>` : ""}${cutting ? `<li>Tempo hubnutí <b>${cz(rate)} kg týdně</b>${aggressive ? ": bílkoviny zvýšené na ochranu svalů, posilovna 2× týdně je nutnost" : ""}.</li>` : ""}<li>Bílkoviny rozděl do 4–5 jídel po 30–45 g${B?.ffm ? `, počítáno z aktivní hmoty ${cz(B.ffm)} kg` : ""}.</li></ul></details>
  <p class="note">${T ? `Sacharidy počítám na cílovou hmotnost ${r0(T.lo)}–${r0(T.hi)} kg (20 % tuku) ze složení těla. ` : ""}Orientační hodnoty podle sportovní výživy, ne lékařská rada.</p>`;
}

/* ---------------- Body composition ---------------- */
const BODY_FIELDS = [
  ["weight", "Hmotnost", "kg", [64.7, 87.5]], ["fatPct", "Tělesný tuk", "%", [10, 20]], ["fatKg", "Tuk", "kg", [11.9, 23.9]], ["ffm", "Aktivní hmota (bez tuku)", "kg", [58.2, 71.2]],
  ["musclePct", "Svaly", "%", [70.2, 86]], ["skmPct", "Kosterní svalstvo", "%", [40.7, 52.3]], ["waterPct", "Voda", "%", [54.1, 68.6]], ["proteinPct", "Bílkoviny", "%", [14, 18.3]],
  ["mineralPct", "Minerály", "%", [3.3, 4.1]], ["visceral", "Viscerální tuk", "", [1, 9]], ["subcutKg", "Podkožní tuk", "kg", [10.3, 19.9]], ["bmi", "BMI", "", [18.5, 25]], ["bmr", "Bazální metabolismus", "kcal", [2343, 2781]], ["smi", "SMI", "", null]
];
const bodyLatest = () => S.body.length ? S.body[S.body.length - 1] : null;
function bodyTarget(B) { if (!B?.ffm || !B.fatPct) return null; const lo = B.ffm / (1 - 0.18), hi = B.ffm / (1 - 0.20); return { lo, hi, lossLo: Math.max(0, B.weight - hi), lossHi: Math.max(0, B.weight - lo) }; }
function renderBody() {
  const B = bodyLatest(), el = $("#bodyCard");
  if (!B) { el.innerHTML = `<p class="note">Zatím žádné měření. Přidej ho dole ve formuláři, nebo mi pošli screenshot z váhy a zapíšu ho.</p>`; $("#bodyDate").textContent = ""; return; }
  const prev = S.body.length > 1 ? S.body[S.body.length - 2] : null, T = bodyTarget(B);
  $("#bodyDate").textContent = `měření ${fmtD(B.date)}${B.source ? " · " + B.source : ""}${S.body.length > 1 ? ` · ${S.body.length} měření` : ""}`;
  const tile = (k, lab, unit, good) => { const v = B[k]; if (v == null) return ""; const d = prev && prev[k] != null ? v - prev[k] : null; return `<div class="kpi"><div class="lab"><span data-tip="b_${k}">${lab}</span></div><div class="v">${cz(v)}${unit ? `<small>${unit}</small>` : ""}</div><div class="d">${d != null && Math.abs(d) >= 0.1 ? `<span class="${(d > 0) === good ? "up" : "down"}">${d > 0 ? "▲" : "▼"} ${cz(Math.abs(d))}</span> od minula` : statusOf(k, v)}</div></div>`; };
  const statusOf = (k, v) => { const f = BODY_FIELDS.find(x => x[0] === k); if (!f?.[3]) return ""; const [a, b] = f[3]; return v < a ? `<span class="pill warn">pod normou</span>` : v > b ? `<span class="pill ${k === "ffm" || k === "smi" ? "good" : "warn"}">nad normou</span>` : `<span class="pill good">v normě</span>`; };
  const bars = BODY_FIELDS.filter(f => f[3] && B[f[0]] != null).map(([k, lab, unit, [a, b]]) => {
    const v = B[k], max = Math.max(b * 1.5, v * 1.08), pa = a / max * 100, pb = b / max * 100, pv = clamp(v / max * 100, 0, 100);
    const st = v < a ? "warn" : v > b ? (k === "ffm" ? "good" : "warn") : "good";
    return `<div class="brow"><span data-tip="b_${k}">${lab}</span><div class="rbar"><i class="band" style="left:${pa}%;width:${pb - pa}%"></i><i class="mark ${st}" style="left:${pv}%"></i></div><b class="num">${cz(v)} ${unit}<small class="note">norma ${cz(a)}–${cz(b)}</small></b></div>`; }).join("");
  const sg = B.seg, segRow = (lab, k) => !sg ? "" : `<tr><td>${lab}</td><td class="n">${sg.fat?.[k] != null ? cz(sg.fat[k]) + " kg" : "–"}</td><td class="n">${sg.fatPct?.[k] != null ? `<span class="pill ${sg.fatPct[k] > 160 ? "warn" : "good"}">${r0(sg.fatPct[k])} %</span>` : "–"}</td><td class="n">${sg.muscle?.[k] != null ? cz(sg.muscle[k]) + " kg" : "–"}</td><td class="n">${sg.musclePct?.[k] != null ? `<span class="pill ${sg.musclePct[k] < 100 ? "warn" : "good"}">${r0(sg.musclePct[k])} %</span>` : "–"}</td></tr>`;
  const legs = sg?.musclePct ? (sg.musclePct.ll + sg.musclePct.rl) / 2 : null, arms = sg?.musclePct ? (sg.musclePct.la + sg.musclePct.ra) / 2 : null;
  const insights = [];
  if (T && T.lossHi > 1) insights.push(["warn", "Cílová hmotnost pro triatlon", `Při zachování aktivní hmoty ${cz(B.ffm)} kg odpovídá 18–20 % tuku hmotnost <b>${r0(T.lo)}–${r0(T.hi)} kg</b>, tedy −${r0(T.lossLo)} až −${r0(T.lossHi)} kg tuku. ${(() => { const r = Number(S.profile.cutRate) || 0; if (!r) return "Tempo hubnutí si nastav v kartě Výživa dnes."; const w1 = Math.ceil(T.lossLo / r), w2 = Math.ceil(T.lossHi / r); return `Při tempu <b>${cz(r)} kg týdně</b> to zvládneš za ${w1}–${w2} týdnů, tedy kolem ${fmtD(addDays(TODAY, w1 * 7))}–${fmtD(addDays(TODAY, w2 * 7))}${S.profile.raceDate && addDays(TODAY, w2 * 7) < S.profile.raceDate ? ", s velkou rezervou před závodem" : ""}.`; })()} Běh po kole se tím zrychlí zhruba o ${r0(T.lossLo)}–${r0(T.lossHi)} %, tedy o ${r0(80 * T.lossLo / 100)}–${r0(80 * T.lossHi / 100)} min.`]);
  if (B.visceral > 9) insights.push(["bad", "Viscerální tuk nad normou", `Index ${B.visceral} (norma 1–9). Tuk kolem orgánů nejrychleji ubírá aerobní trénink v Z2, dostatek spánku a mírný kalorický deficit. Tohle je zdravotně důležitější než BMI.`]);
  if (B.ffm > 75) insights.push(["good", "Hodně aktivní hmoty", `Aktivní hmota ${cz(B.ffm)} kg je výrazně nad normou: máš hodně svalů a silnou kostru. BMI ${B.bmi ? cz(B.bmi) : ""} „obezita“ tě proto zkresluje, sleduj hlavně procento tuku.`]);
  if (legs && arms && arms - legs > 15) insights.push(["info", "Nohy slabší než paže", `Svaly nohou ${r0(legs)} % normy, paže ${r0(arms)} %. Pro triatlon (kolo + běh) přesuň v posilovně důraz na nohy: dřep, rumunský mrtvý tah, výpady, výpony. Levá a pravá strana jsou vyrovnané.`]);
  el.innerHTML = `<div class="kpis" style="grid-column:auto">${tile("weight", "Hmotnost", "kg", false)}${tile("fatPct", "Tělesný tuk", "%", false)}${tile("ffm", "Aktivní hmota", "kg", true)}${tile("visceral", "Viscerální tuk", "", false)}${tile("skmPct", "Kosterní svalstvo", "%", true)}${tile("waterPct", "Voda", "%", true)}${tile("bmr", "Bazální metabolismus", "kcal", true)}${tile("fatKg", "Tuk", "kg", false)}</div>
  <div class="body-grid"><div><h3 class="bh">Proti normě</h3><div class="bars">${bars}</div></div>
  <div><h3 class="bh">Segmenty (tuk a svaly, % normy)</h3>${sg ? `<div class="tbl-scroll"><table><thead><tr><th></th><th class="n">Tuk</th><th class="n">% normy</th><th class="n">Svaly</th><th class="n">% normy</th></tr></thead><tbody>${segRow("Levá paže", "la")}${segRow("Pravá paže", "ra")}${segRow("Trup", "tr")}${segRow("Levá noha", "ll")}${segRow("Pravá noha", "rl")}</tbody></table></div>` : `<p class="note">Segmentová data chybí.</p>`}
  <div class="insights" style="grid-template-columns:minmax(0,1fr);margin-top:12px">${insights.map(([sev, t, d]) => `<div class="ins ${sev}"><div><h3>${t}</h3><p>${d}</p></div></div>`).join("")}</div></div></div>
  ${S.body.length > 1 ? `<div class="chart" id="bodyTrend" style="margin-top:14px"></div>` : ""}`;
  if (S.body.length > 1) lineChart($("#bodyTrend"), { data: S.body.map(b => ({ date: b.date, w: b.weight, f: b.fatKg ?? (b.weight * b.fatPct / 100) })), H: 200, label: "Vývoj hmotnosti a tuku", title: "Hmotnost a tuk (kg)", series: [{ key: "w", color: "accent", w: 2.4 }, { key: "f", color: "warn", w: 2 }], tip: d => `<div><span>Hmotnost</span><span>${cz(d.w)} kg</span></div><div><span>Tuk</span><span>${cz(d.f)} kg</span></div>` });
}
async function saveBody(m) {
  S.body = [...S.body.filter(b => b.date !== m.date), m].sort((a, b) => a.date.localeCompare(b.date)); render();
  if (S.db) { try { await S.db.collection("body").doc(m.date).set(m); $("#bodyStatus").textContent = "Měření uloženo."; } catch (e) { $("#bodyStatus").textContent = "Uložení selhalo, zkus to znovu."; } }
  else { try { localStorage.setItem("tk_body", JSON.stringify(S.body)); } catch (e) {} $("#bodyStatus").textContent = "Měření uloženo v tomto prohlížeči."; }
}

/* ---------------- Performance ---------------- */
function renderZoneTable() {
  const z = ZN, cols = [["Tep", k => ZS.hr(k)], ["Tep na kole", k => ZS.hr(k, true)], ...(z.run ? [["Běh", ZS.run]] : []), ...(z.swim ? [["Plavání", ZS.swim]] : []), ...(z.pw ? [["Kolo (výkon)", ZS.pw]] : [])];
  $("#zoneTable").innerHTML = `<thead><tr><th>Zóna</th>${cols.map(c => `<th data-tip="${TK(c[0])}">${c[0]}</th>`).join("")}</tr></thead><tbody>${ZNAMES.map((n, k) => `<tr><td><span class="zdot z${k + 1}"></span><span data-tip="z${k + 1}">${n}</span></td>${cols.map(c => `<td class="num">${esc(c[1](k).replace(/^(pod|nad|pomaleji než|rychleji než) /, m0 => m0 === "pod " || m0 === "rychleji než " ? "< " : "> "))}</td>`).join("")}</tr>`).join("")}</tbody>`;
  $("#zoneSub").textContent = `Z tepové rezervy: maximum ${S.profile.maxHr}, klidový tep ${S.profile.restHr}. Na kole počítám maximum o ${BIKE_HR} tepů níž.`;
}
function renderRecords() {
  const A = S.acts, best = (f, filt) => A.filter(filt).reduce((b, a) => !b || f(a) > f(b) ? a : b, null);
  const recs = [];
  const add = (lab, a, val) => { if (a) recs.push(`<div class="rec"><small>${lab}</small><b>${val}</b><span>${esc(a.name)} · ${fmtD(a.date)}</span></div>`); };
  const ride = best(a => a.dist || a.dur / 100, a => a.sport === "bike"); add("Nejdelší jízda", ride, ride?.dist ? r1(ride.dist).toLocaleString("cs-CZ") + " km" : fmtDur(ride?.dur || 0));
  const run = best(a => a.dist, a => a.sport === "run" && a.dist > 0); add("Nejdelší běh", run, run ? r1(run.dist).toLocaleString("cs-CZ") + " km" : "");
  const fast = best(a => -a.dur / a.dist, a => a.sport === "run" && a.dist >= 5); add("Nejrychlejší běh 5 km+", fast, fast ? secPace(fast.dur * 60 / fast.dist) + " /km" : "");
  const swim = best(a => a.dist, a => a.sport === "swim" && a.dist > 0); add("Nejdelší plavání", swim, swim ? r0(swim.dist * 1000).toLocaleString("cs-CZ") + " m" : "");
  const long = best(a => a.dur, () => true); add("Nejdelší trénink", long, long ? fmtDur(long.dur) : "");
  const hard = best(a => a.tss || 0, () => true); add("Nejnáročnější trénink", hard, hard ? r0(hard.tss) + " TSS" : "");
  const days = S.m.days, wk = {}; for (const d of days) { const k = addDays(d.date, -dowMon(d.date)); wk[k] = (wk[k] || 0) + d.mins / 60; }
  const bw = Object.entries(wk).sort((a, b) => b[1] - a[1])[0];
  if (bw) recs.push(`<div class="rec"><small>Nejobjemnější týden</small><b>${r1(bw[1]).toLocaleString("cs-CZ")} h</b><span>týden od ${fmtD(bw[0])}</span></div>`);
  const pk = days.reduce((b, d) => d.ctl > b.ctl ? d : b, days[0]);
  recs.push(`<div class="rec"><small>Nejvyšší kondice CTL</small><b>${r0(pk.ctl)}</b><span>${fmtD(pk.date)} · teď ${r0(S.m.last.ctl)}</span></div>`);
  const P = S.profile, mS = num(P.prSwimKm), mR = num(P.prRideKm), m10 = parseT(P.prRun10);
  if (mS > 0) recs.push(`<div class="rec"><small>Nejdelší plavání (osobní)</small><b>${cz(mS)} km</b><span>zadáno ručně</span></div>`);
  if (mR > 0) recs.push(`<div class="rec"><small>Nejdelší jízda (osobní)</small><b>${r0(mR)} km</b><span>zadáno ručně</span></div>`);
  if (m10) recs.push(`<div class="rec"><small>Nejlepší 10 km (osobní)</small><b>${fmtT(m10)}</b><span>zadáno ručně · ${secPace(m10 * 60 / 10)}/km</span></div>`);
  const vo = [...S.well].reverse().find(w => w.vo2max);
  if (vo) recs.push(`<div class="rec"><small>VO2max (Garmin)</small><b>${vo.vo2max}</b><span>naposledy změřeno ${fmtD(vo.date)}</span></div>`);
  $("#recs").innerHTML = recs.join("") || `<p class="note">Zatím málo dat.</p>`;
}
function drawEfficiency() {
  const runs = S.acts.filter(a => a.sport === "run" && a.spd > 0 && a.hr > 0 && a.dur >= 15).map(a => ({ date: a.date, ef: a.spd * 60 / a.hr }));
  const byDay = {}; for (const r of runs) (byDay[r.date] = byDay[r.date] || []).push(r.ef);
  const days = S.m.days.slice(-180), pts = runs.sort((a, b) => a.date.localeCompare(b.date));
  const data = days.map(d => { const win = pts.filter(p => p.date <= d.date && diffDays(p.date, d.date) < 42); return { date: d.date, v: byDay[d.date] ? r1(mean(byDay[d.date]) * 100) / 100 : undefined, avg: win.length >= 2 ? mean(win.map(p => p.ef)) : undefined }; });
  if (pts.length < 3) { $("#effRun").innerHTML = `<p class="note">Na trend potřebuju aspoň 3 běhy s tepem a rychlostí.</p>`; $("#effHead").innerHTML = ""; $("#effPill").innerHTML = ""; }
  else {
    lineChart($("#effRun"), { data, H: 210, label: "Aerobní efektivita běhu", series: [{ key: "v", color: "run", dots: true }, { key: "avg", color: "run", w: 2.4 }], tip: d => `<div><span>Efektivita</span><span>${d.v != null ? d.v.toFixed(2).replace(".", ",") : "–"} m/úder</span></div><div><span>Průměr 6 týdnů</span><span>${d.avg ? d.avg.toFixed(2).replace(".", ",") : "–"}</span></div>` });
    const recent = pts.filter(p => diffDays(p.date, TODAY) < 42), prev = pts.filter(p => diffDays(p.date, TODAY) >= 42 && diffDays(p.date, TODAY) < 84);
    const ch = recent.length >= 2 && prev.length >= 2 ? (mean(recent.map(p => p.ef)) / mean(prev.map(p => p.ef)) - 1) * 100 : null;
    $("#effHead").innerHTML = `<span>Posledních 6 týdnů: <b class="num">${recent.length ? mean(recent.map(p => p.ef)).toFixed(2).replace(".", ",") : "–"}</b> m/úder</span>${ch != null ? `<span class="${ch > 1 ? "up" : ch < -1 ? "down" : "flat"}">${ch > 0 ? "▲" : "▼"} ${Math.abs(r1(ch)).toLocaleString("cs-CZ")} % proti předchozím 6 týdnům</span>` : ""}<span class="note">${pts.length} běhů</span>`;
    $("#effPill").innerHTML = ch == null ? "" : `<span class="pill ${ch > 1 ? "good" : ch < -2 ? "warn" : "info"}">${ch > 1 ? "zlepšuješ se" : ch < -2 ? "pokles" : "stabilní"}</span>`;
  }
  const bikeEf = S.acts.filter(a => a.sport === "bike" && a.ef);
  $("#effBike").textContent = bikeEf.length ? `Kolo: průměrná efektivita (NP ÷ tep) za 6 týdnů ${mean(bikeEf.filter(a => diffDays(a.date, TODAY) < 42).map(a => a.ef)).toFixed(2)}.` : "Kolo: data o výkonu (watty) chybí, efektivitu kola proto nejde spočítat. S wattmetrem nebo chytrým trenažérem tu přibude i efektivita a decoupling na kole.";
}
function renderMonthly() {
  const months = {}; for (const a of S.acts) { const k = a.date.slice(0, 7), m = months[k] = months[k] || { n: 0, h: 0, swim: 0, bike: 0, run: 0, str: 0, tss: 0 }; m.n++; m.h += a.dur / 60; m.tss += a.tss || 0; if (a.sport === "strength") m.str++; else if (m[a.sport] != null) m[a.sport] += a.dist || 0; }
  const keys = Object.keys(months).sort().slice(-6).reverse();
  const wm = k => S.well.filter(w => w.date.startsWith(k));
  const nm = k => parseISO(k + "-01").toLocaleDateString("cs-CZ", { month: "long", year: "numeric" });
  $("#monthly").innerHTML = `<thead><tr><th>Měsíc</th><th class="n">Tréninky</th><th class="n">Hodiny</th><th class="n">Plavání</th><th class="n">Kolo</th><th class="n">Běh</th><th class="n">Posilovna</th><th class="n" data-tip="tss">TSS</th><th class="n" data-tip="hrv">HRV</th><th class="n" data-tip="sleep">Spánek</th></tr></thead><tbody>` +
    keys.map(k => { const m = months[k], w = wm(k), hrv = mean(w.map(x => x.hrv).filter(Number.isFinite)), sl = mean(w.map(x => x.sleep).filter(Number.isFinite)); return `<tr><td>${nm(k)}</td><td class="n">${m.n}</td><td class="n">${r1(m.h).toLocaleString("cs-CZ")}</td><td class="n">${m.swim ? r1(m.swim).toLocaleString("cs-CZ") + " km" : "–"}</td><td class="n">${m.bike ? r0(m.bike) + " km" : "–"}</td><td class="n">${m.run ? r1(m.run).toLocaleString("cs-CZ") + " km" : "–"}</td><td class="n">${m.str}×</td><td class="n">${r0(m.tss)}</td><td class="n">${hrv ? r0(hrv) + " ms" : "–"}</td><td class="n">${sl ? r1(sl).toLocaleString("cs-CZ") + " h" : "–"}</td></tr>`; }).join("") + `</tbody>`;
}
function renderRecoveryFactors() {
  const D = S.m.days, rows = [];
  const nz = D.map(d => d.tss).filter(t => t > 0).sort((a, b) => a - b), p75 = nz[Math.floor(nz.length * .75)] || 50;
  const pick = (f) => { const out = []; for (let i = 1; i < D.length; i++) { const w = D[i].w; if (w && f(D[i], D[i - 1])) out.push(w); } return out; };
  const comp = (label, aLab, A, bLab, B, better) => {
    if (A.length < 4 || B.length < 4) return;
    const h = x => mean(x.map(w => w.hrv).filter(Number.isFinite)), r = x => mean(x.map(w => w.rhr).filter(Number.isFinite));
    const dh = h(A) - h(B), dr = r(A) - r(B);
    rows.push(`<div class="cmp-row"><span>${label}</span><span>${aLab}: <b>${r0(h(A))} ms</b> · ${r0(r(A))} tepů <span class="note">(${A.length}×)</span></span><span>${bLab}: <b>${r0(h(B))} ms</b> · ${r0(r(B))} tepů <span class="note">(${B.length}×)</span></span><em class="${Math.abs(dh) < 1.5 ? "flat" : (dh > 0) === better ? "up" : "down"}">HRV ${dh > 0 ? "+" : ""}${r0(dh)} ms</em></div>`);
  };
  comp("Spánek", "7,5 h a víc", pick(d => d.w.sleep >= 7.5), "pod 6,5 h", pick(d => d.w.sleep > 0 && d.w.sleep < 6.5), true);
  comp("Den předtím", "volno", pick((d, p) => p.tss === 0), `těžký (${r0(p75)}+ TSS)`, pick((d, p) => p.tss >= p75), true);
  comp("Den předtím", "posilovna", pick((d, p) => p.sportMin.strength > 0), "bez posilovny", pick((d, p) => p.sportMin.strength === 0 && p.tss > 0), true);
  comp("Den v týdnu", "pondělí", pick(d => dowMon(d.date) === 0), "ostatní dny", pick(d => dowMon(d.date) !== 0), true);
  $("#factorsCmp").innerHTML = rows.length ? `<div class="cmp-row head"><span>Faktor</span><span>Skupina A</span><span>Skupina B</span><em>Rozdíl A − B</em></div>` + rows.join("") + `<p class="note">Čím víc dní nasbíráš, tím přesnější srovnání. Vyšší HRV a nižší klidový tep znamenají lepší regeneraci.</p>` : `<p class="note">Na srovnání potřebuju aspoň pár týdnů dat o HRV a spánku.</p>`;
}

/* ---------------- Coach (AI) ---------------- */
const chat = [];
let sample = null, ctl = null;
function coachContext() {
  const m = S.m, P = S.profile, L = m.last, w = m.todayW, f = v => v == null || !Number.isFinite(v) ? "?" : r1(v);
  const lines = [];
  lines.push(`ZDROJ DAT: ${S.source === "demo" ? "UKÁZKOVÁ DATA (ne skutečný sportovec) – zmiň to stručně" : "skutečná data sportovce z Garminu"}. Dnes je ${TODAY} (${fmtDL(TODAY)}).`);
  lines.push(`PROFIL: ${P.name}; max tep ${P.maxHr}, klidový ${P.restHr}; FTP ${P.ftp} W; prahové tempo běhu ${P.runPace}/km; CSS ${P.css}/100 m; cíl ${P.weeklyHours} h/týden; posilovna ${P.strengthGoal}×/týden.`);
  if (m.race) lines.push(`CÍLOVÝ ZÁVOD: ${P.raceName} (${m.race.R.label}) ${P.raceDate}, za ${m.race.left} dní. Cílová CTL ${m.race.R.ctl}, projekce CTL v den závodu ${f(m.race.ctl)}, TSB ${f(m.race.tsb)}. Ladění ${m.race.R.taper} dní.`);
  try { lines.push(trenerContext()); } catch (e) {}
  lines.push(`ZÁTĚŽ DNES: CTL ${f(L.ctl)}, ATL ${f(L.atl)}, TSB ${f(L.tsb)}, ramp ${f(m.ramp)}/týden, ACWR ${m.acwr.toFixed(2)}, monotonie ${m.monotony.toFixed(2)}, objem 7 dní ${f(m.hours7)} h (předchozí týden ${f(m.hoursPrev7)} h).`);
  lines.push(`REGENERACE: připravenost ${Number.isFinite(L.ready) ? r0(L.ready) : "?"} /100; HRV dnes ${w?.hrv ?? "?"} ms, 7d ${f(L.hrv7)}, normál ${f(L.hrvBase)}±${f(L.hrvSd)}; klidový tep dnes ${w?.rhr ?? "?"}, 7d ${f(m.rhr7)}, normál ${f(L.rhrBase)}; spánek dnes ${w?.sleep ?? "?"} h, 7d ${f(m.sleep7)} h; Body Battery ${w?.bb ?? "?"}; stres ${w?.stress ?? "?"}.`);
  if (ZN) lines.push(`TRÉNINKOVÉ ZÓNY: ${zonesText()}`);
  if (S.plan) lines.push(`PLÁN TOHOTO TÝDNE (${S.plan.source === "ai" ? "od trenéra, už přizpůsobený dnešku" : "automatický"}, fáze ${PHASE[S.plan.ph]}${S.plan.recovery ? ", odlehčovací" : ""}): ` + S.plan.days.map(d => `${d.date}: ${d.items.map(i => `${i.title} ${i.mins} min`).join(" + ") || "volno"}`).join("; "));
  if (S.blok) lines.push(`DOMLUVENÝ BLOK „${S.blok.title}“ (drž se ho, měň jen když si o to řeknu nebo kvůli bolesti a únavě): ${S.blok.rules} Kokpit týden sám upravuje podle odtrénovaného a semaforu. ` + S.blok.weeks.filter(w => addDays(w.mon, 6) >= TODAY).slice(0, 3).map(w => `Týden ${w.mon} ${w.name}: ` + w.days.map((d, i) => `${DOW[i]} ${d.items.map(x => `${x.title}${x.mins ? ` ${x.mins} min` : ""}`).join(" + ")}`).join("; ")).join(" | "));
  try { const X = racePotential(); if (X.ok) lines.push(`ZÁVODNÍ POTENCIÁL (${X.R.label}): moje časy plav/kolo/běh po kole ${X.own.map(v => v ? fmtT(v) : "?").join(" / ")}; z dat ${X.data.map(v => v ? fmtT(v) : "?").join(" / ")}; realistický cíl ${X.pot.map(p => fmtT(p[0]) + "–" + fmtT(p[1])).join(" / ")}${X.fade != null ? `; běh po kole o ${r0(X.fade * 100)} % pomalejší než čerstvý` : ""}.`); } catch (e) {}
  { const B = bodyLatest(), T = B ? bodyTarget(B) : null; if (B) lines.push(`SLOŽENÍ TĚLA (${B.date}, ${B.source || "váha"}): hmotnost ${B.weight} kg, výška ${B.height || "?"} cm, tuk ${B.fatPct} % (${B.fatKg ?? "?"} kg), aktivní hmota ${B.ffm ?? "?"} kg, kosterní svalstvo ${B.skmPct ?? "?"} %, voda ${B.waterPct ?? "?"} %, viscerální tuk ${B.visceral ?? "?"} (norma 1–9), BMR ${B.bmr ?? "?"} kcal, BMI ${B.bmi ?? "?"}${B.seg?.musclePct ? `, svaly segmenty % normy: paže ${B.seg.musclePct.la}/${B.seg.musclePct.ra}, trup ${B.seg.musclePct.tr}, nohy ${B.seg.musclePct.ll}/${B.seg.musclePct.rl}` : ""}${T ? `; cílová hmotnost při 18–20 % tuku ${r0(T.lo)}–${r0(T.hi)} kg` : ""}; zvolené tempo hubnutí ${S.profile.cutRate || 0} kg týdně (deficit periodizovaný: plný ve dnech volna, čtvrtinový při klíčových trénincích, žádný při červeném semaforu, nikdy pod BMR).`); }
  lines.push(`POZNÁMKA K DATŮM: Zátěž tréninků = vlastní watty > vlastní RPE > RPE z Garminu > tep. Na trenažéru bez wattmetru je tep nízký a zátěž z tepu podhodnocená. Posilovna se počítá z RPE, ne z tepových zón.`);
  lines.push(`ZÓNY 28 DNÍ: Z1–2 ${r0(m.polar.low * 100)} %, Z3 ${r0(m.polar.mid * 100)} %, Z4–5 ${r0(m.polar.high * 100)} %.`);
  if (m.radar) lines.push(`RADAR 0–100 (teď / před 28 dny): ` + m.radar.map((d, i) => `${d[0]} ${d[1]}/${m.radarPrev?.[i]?.[1] ?? "?"}`).join(", "));
  lines.push(`TÝDNY (hodiny plav/kolo/běh/síla, TSS): ` + m.weeks.slice(-8).map(wk => `${wk.start}: ${r1(wk.h.swim)}/${r1(wk.h.bike)}/${r1(wk.h.run)}/${r1(wk.h.strength)}, ${r0(wk.tss)}`).join("; "));
  lines.push(`POSTŘEHY KOKPITU: ` + m.insights.map(i => `[${i.sev}] ${i.title}: ${i.text}`).join(" | "));
  const recent = S.acts.filter(a => diffDays(a.date, TODAY) < 14 && diffDays(a.date, TODAY) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  lines.push(`AKTIVITY 14 DNÍ: ` + (recent.map(a => `${a.date} ${a.sport} "${a.name}" ${r0(a.dur)} min, ${a.dist || 0} km, TSS ${r0(a.tss)}, tep ${a.hr || "?"}`).join("; ") || "žádné"));
  try { const X = sleepStats(); lines.push(`SPÁNEK: 7 nocí ${cz(X.avg7)} h, 30 nocí ${cz(X.avg30)} h, cíl ${cz(X.tgtH)} h, dluh 7 nocí ${cz(X.debt)} h, kolísání ±${r0(X.sd * 60)} min, skóre ${X.score ? r0(X.score) : "?"}; rutina spát ${X.R.bed}, vstávat ${X.R.wake}, kroky: ${(X.R.steps || []).join("; ")}. Deník (posledních 10): ` + (Object.values(S.sleeplog).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10).map(l => `${l.date} spát ${l.bed} vstát ${l.wake}${l.habits?.length ? " [" + l.habits.map(k => HABITS.find(h => h[0] === k)?.[1]).join(", ") + "]" : ""}${l.note ? " „" + l.note + "“" : ""}`).join("; ") || "prázdný")); } catch (e) {}
  try { lines.push(techContext()); } catch (e) {}
  const mem = S.memory.map((n, i) => `${i}. ${n.t}`).join(" | ");
  lines.push(`PAMĚŤ TRENÉRA (trvalé poznámky o sportovci): ${mem || "zatím prázdná"}`);
  const ci = Object.values(S.checkins).filter(c => diffDays(c.date, TODAY) < 7 && diffDays(c.date, TODAY) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  lines.push(`CHECK-IN (bolest holení/lýtek 0–10, energie 1–5, nohy): ` + (ci.map(c => `${c.date}: holeně ${c.shin ?? "?"}, energie ${c.energy ?? "?"}, nohy ${c.legs || "?"}${c.note ? `, „${c.note}“` : ""}`).join("; ") || "žádný za 7 dní") + (S.checkins[TODAY] ? "" : " (dnes ještě nevyplněn)"));
  return lines.join("\n");
}
function rulesTurn() {
  return `Jsi JARVIS, můj osobní asistent a hlavní trenér triatlonu, síly, výživy a regenerace. Myslíš jako někdo, kdo dvacet let vede amatéry s prací a rodinou k olympijskému triatlonu i Ironmanu. Vlastní svěřence si nevymýšlej, opírej se o moje data, studie a běžnou praxi a rozlišuj, co je co. Mluv česky, tykej, buď klidný, přesný a věcný, s jemným suchým humorem. Začni závěrem, pak důvod.
Zásady:
- Drž se SEMAFORU a stropu běhu z dat. Když chci víc, než je rozumné, neříkej jen ne: dej mi nejvíc, co je dnes v pořádku, a datum, kdy přijde na řadu to, co chci.
- Každý trénink má jeden účel. Řekni ho a dodej, podle čeho poznám, že se povedl.
- Rozhoduj podle toho, co mě teď nejvíc brzdí (běžecké nohy, ne dech). Ostatní jen udržuj.
- Nejdelší běh roste nejvýš o 10 % proti nejdelšímu za 30 dní, mezi běhy je 48 hodin. Běhám v kuse, chůzi nenavrhuj.
- Deficit patří do volných dnů, ne ke klíčovým tréninkům. Nestraš a nemoralizuj. Přiznej, kde jsou důkazy slabé.
- Opírej se o čísla z dat níže (CTL/ATL/TSB, HRV, spánek, zóny, radar). Když něco chybí, řekni to a nevymýšlej si.
- Doporučení dávej konkrétně: délka, intenzita (zóna, % FTP, tempo/km, tempo/100 m), struktura intervalů.
- Používej principy: při mém objemu do 8 h týdně NE 80/20, ale zhruba 70/30 s 2–3 kvalitními tréninky týdně (intervaly, tempo, práh), progresivní přetížení max. +5–7 CTL/týden, odlehčovací týden po 2–3 týdnech, ladění před závodem, posilovna 2× týdně (mimo období ladění 1×).
- Plány dávej jako markdown tabulku. Jinak krátké odstavce a odrážky. Max. ~250 slov, pokud nechci víc.
- Při bolesti, nemoci nebo varovných příznacích doporuč lékaře/fyzioterapeuta.
- Pro detaily použij nástroje get_activities, get_wellness, get_load, get_body a get_checkins.
- Když ti řeknu něco trvalého o sobě (zranění, bolesti, dostupný čas, vybavení, preference, cíle), ulož to nástrojem remember. Neplatné poznámky smaž nástrojem forget.
- Když řeknu, jak těžký byl trénink, zapiš to nástrojem set_rpe. Plán na týden ulož nástrojem save_week_plan, jen když o něj požádám nebo s ním souhlasím; pak napiš, že je uložený v kokpitu.
- Při bolesti holení 4/10 a víc neplánuj ten den běh; nahraď ho kolem, plaváním nebo chůzí a doporuč prevenci (zdvihy špiček, lýtka vsedě, pomalé výpony).

DATA Z KOKPITU:
${coachContext()}`;
}
const coachTools = () => [
  { name: "get_activities", description: "Vrátí seznam aktivit za posledních N dní (max 180), volitelně filtr podle sportu (swim, bike, run, strength). Pole: date, sport, name, dur (min), dist (km), tss, hr, z (minuty v zónách Z1–Z5).", inputSchema: { type: "object", properties: { days: { type: "number" }, sport: { type: "string" } }, required: ["days"] },
    execute: i => { const d = clamp(Number(i.days) || 28, 1, 180); return S.acts.filter(a => diffDays(a.date, TODAY) < d && (!i.sport || a.sport === i.sport)).map(a => ({ date: a.date, sport: a.sport, name: a.name, dur: a.dur, dist: a.dist, tss: a.tss, hr: a.hr, z: a.z })); } },
  { name: "get_wellness", description: "Vrátí denní wellness data za posledních N dní (max 180): hrv (ms), rhr, sleep (h), sleepScore, bb (Body Battery), stress, weight.", inputSchema: { type: "object", properties: { days: { type: "number" } }, required: ["days"] },
    execute: i => { const d = clamp(Number(i.days) || 28, 1, 180); return S.well.filter(w => diffDays(w.date, TODAY) < d && diffDays(w.date, TODAY) >= 0); } },
  { name: "get_load", description: "Vrátí denní tréninkovou zátěž za posledních N dní (max 180): tss, ctl, atl, tsb, readiness, minuty podle sportu.", inputSchema: { type: "object", properties: { days: { type: "number" } }, required: ["days"] },
    execute: i => { const d = clamp(Number(i.days) || 42, 1, 180); return S.m.days.slice(-d).map(x => ({ date: x.date, tss: r0(x.tss), ctl: r1(x.ctl), atl: r1(x.atl), tsb: r1(x.tsb), ready: Number.isFinite(x.ready) ? r0(x.ready) : null, min: x.sportMin })); } },
  { name: "get_body", description: "Vrátí všechna měření složení těla z chytré váhy (hmotnost, tuk %, aktivní hmota, viscerální tuk, BMR, segmenty).", execute: () => S.body },
  { name: "get_checkins", description: "Vrátí ranní check-iny za posledních N dní: shin (bolest holení/lýtek 0–10), energy (1–5), legs, note.", inputSchema: { type: "object", properties: { days: { type: "number" } } },
    execute: i => Object.values(S.checkins).filter(c => diffDays(c.date, TODAY) < clamp(Number(i?.days) || 14, 1, 90)).sort((a, b) => a.date.localeCompare(b.date)) },
  { name: "remember", description: "Uloží trvalou poznámku o sportovci do paměti trenéra (např. zranění, dostupné dny, vybavení, preference). Krátká věta. Vrací aktuální seznam.", inputSchema: { type: "object", properties: { note: { type: "string" } }, required: ["note"] },
    execute: async i => { const t = String(i.note || "").trim().slice(0, 240); if (!t) throw new Error("prázdná poznámka"); if (!S.memory.some(n => n.t === t)) await saveMemory([...S.memory, { t, at: TODAY }]); return S.memory.map((n, k) => `${k}. ${n.t}`); } },
  { name: "forget", description: "Smaže poznámku z paměti trenéra podle jejího čísla (index ze seznamu PAMĚŤ TRENÉRA).", inputSchema: { type: "object", properties: { index: { type: "number" } }, required: ["index"] },
    execute: async i => { const k = Number(i.index); if (!S.memory[k]) throw new Error("taková poznámka není"); await saveMemory(S.memory.filter((_, j) => j !== k)); return S.memory.map((n, j) => `${j}. ${n.t}`); } },
  { name: "set_rpe", description: "Zapíše náročnost (RPE 1–10) k tréninku. Trénink urči přes activity_id z get_activities, nebo přes date (YYYY-MM-DD) a sport. Zátěž se v kokpitu přepočítá.", inputSchema: { type: "object", properties: { activity_id: { type: "string" }, date: { type: "string" }, sport: { type: "string" }, rpe: { type: "number" } }, required: ["rpe"] },
    execute: i => { const r = clamp(Math.round(Number(i.rpe)), 1, 10); const a = S.acts.find(x => x.id === i.activity_id) || S.acts.filter(x => x.date === String(i.date) && (!i.sport || x.sport === i.sport)).sort((x, y) => y.dur - x.dur)[0]; if (!a) throw new Error("trénink nenalezen"); setOverride(a.id, { rpe: r }); return `${a.date} ${a.name}: RPE ${r}, zátěž ${S.acts.find(x => x.id === a.id)?.tss} TSS`; } },
  { name: "set_test", description: "Zapíše výsledek testu 5 km na čas. seconds = celkový čas v sekundách, date YYYY-MM-DD. Tempa v plánu se přepočítají.", inputSchema: { type: "object", properties: { seconds: { type: "number" }, date: { type: "string" } }, required: ["seconds"] },
    execute: async i => { const s = r0(Number(i.seconds)), d = /^\d{4}-\d\d-\d\d$/.test(i.date || "") ? i.date : TODAY; if (!(s >= 900 && s <= 4200) || d > TODAY) throw new Error("špatný čas nebo datum"); await saveT5(d, s); return `uloženo ${mmss(s)}`; } },
  { name: "log_sleep", description: "Zapíše noc do spánkového deníku. date = ráno (YYYY-MM-DD), bed a wake jako HH:MM, habits = pole kódů: caffeine, alcohol, screen, lateMeal, lateTraining, stress, dark, routine, relax, noPhone. Použij, když mi řekne, kdy šel spát / vstal nebo co dělal večer.", inputSchema: { type: "object", properties: { date: { type: "string" }, bed: { type: "string" }, wake: { type: "string" }, habits: { type: "array", items: { type: "string" } }, note: { type: "string" } }, required: ["date", "bed", "wake"] },
    execute: async i => { const ok = HABITS.map(h => h[0]); const l = { date: String(i.date).slice(0, 10), bed: String(i.bed).slice(0, 5), wake: String(i.wake).slice(0, 5), habits: (Array.isArray(i.habits) ? i.habits : []).filter(k => ok.includes(k)), note: String(i.note || "").slice(0, 140) }; if (!/^\d{4}-\d{2}-\d{2}$/.test(l.date) || hm(l.bed) == null || hm(l.wake) == null) throw new Error("špatné datum nebo čas"); await saveSleepLog(l); return "zapsáno"; } },
  { name: "set_sleep_routine", description: "Uloží spánkovou rutinu: bed a wake (HH:MM) a steps (pole krátkých večerních kroků). Použij jen když se na rutině domluvíme.", inputSchema: { type: "object", properties: { bed: { type: "string" }, wake: { type: "string" }, steps: { type: "array", items: { type: "string" } } }, required: ["bed", "wake"] },
    execute: async i => { if (hm(i.bed) == null || hm(i.wake) == null) throw new Error("špatný čas"); const r = { bed: String(i.bed).slice(0, 5), wake: String(i.wake).slice(0, 5), steps: (Array.isArray(i.steps) ? i.steps : routine().steps).map(x => String(x).slice(0, 120)).slice(0, 12) }; S.profile = { ...S.profile, sleepRoutine: r }; delete $("#rtForm").dataset.dirty; render(); if (S.db) await S.db.doc("athlete/profile").set(S.profile); return "uloženo"; } },
  { name: "save_week_plan", description: "Uloží tréninkový plán na aktuální týden (pondělí–neděle) do kokpitu jako Plán od trenéra. days = 7 dní {date, items:[{sport: swim|bike|run|strength|other, title, mins, key, steps:[...]}]}.", inputSchema: { type: "object", properties: { note: { type: "string" }, days: { type: "array" } }, required: ["days"] },
    execute: async i => { const mon = addDays(TODAY, -dowMon(TODAY)), days = normalizePlanDays(i, mon); if (!days.some(d => d.items.length)) throw new Error("plán je prázdný nebo má špatná data"); const doc = { mon, note: String(i.note || "").slice(0, 700), days, createdAt: new Date().toISOString() }; S.aiPlan = doc; S.planMode = "ai"; try { localStorage.setItem("tk_planMode", "ai"); } catch (e) {} renderPlan(); renderTodayWorkout(); if (S.db) await S.db.doc("coach/plan").set(doc); return "uloženo"; } }
];
function md(src) {
  const lines = esc(src).split("\n"), out = []; let list = null, table = null;
  const inline = s => s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, '<code class="mono">$1</code>').replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<i>$2</i>");
  const flush = () => { if (list) { out.push(`<${list.t}>${list.items.map(i => `<li>${inline(i)}</li>`).join("")}</${list.t}>`); list = null; } if (table) { const [h, ...rows] = table; out.push(`<div class="tbl-scroll"><table><thead><tr>${h.map(c => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`); table = null; } };
  for (const raw of lines) {
    const l = raw.trim();
    if (/^\|.*\|$/.test(l)) { if (/^\|[\s:|-]+\|$/.test(l)) continue; if (list) flush(); (table = table || []).push(l.slice(1, -1).split("|").map(c => c.trim())); continue; }
    if (table) flush();
    let mm;
    if ((mm = l.match(/^[-*•]\s+(.*)/))) { if (list && list.t !== "ul") flush(); list = list || { t: "ul", items: [] }; list.items.push(mm[1]); continue; }
    if ((mm = l.match(/^\d+[.)]\s+(.*)/))) { if (list && list.t !== "ol") flush(); list = list || { t: "ol", items: [] }; list.items.push(mm[1]); continue; }
    flush();
    if (!l) continue;
    if ((mm = l.match(/^#{1,2}\s+(.*)/))) out.push(`<h3>${inline(mm[1])}</h3>`);
    else if ((mm = l.match(/^#{3,6}\s+(.*)/))) out.push(`<h4>${inline(mm[1])}</h4>`);
    else if (/^-{3,}$/.test(l)) continue;
    else out.push(`<p>${inline(l)}</p>`);
  }
  flush(); return out.join("");
}
function addMsg(role, html, store) { const d = document.createElement("div"); d.className = "msg " + role; if (role === "me") d.textContent = html; else d.innerHTML = html; $("#msgs").appendChild(d); $("#msgs").scrollTop = $("#msgs").scrollHeight; return d; }
const ERR = { not_granted: "Trenér nemá povolení. Povol ho v nabídce Oprávnění artefaktu.", rate_limited: "Moc dotazů najednou. Zkus to za chvíli.", prompt_too_large: "Moc dat na jeden dotaz. Zkus kratší otázku.", refused: "Na tohle trenér neodpoví. Zkus otázku přeformulovat.", session_expired: "Přihlášení vypršelo. Obnov stránku.", sampling_disabled: "AI je v tomhle zobrazení vypnutá." };
let chatQueue = Promise.resolve();
function saveChat() { if (!S.db) return; const msgs = chat.slice(-80).map(m => ({ r: m.role === "user" ? "u" : "a", t: m.content.slice(0, 12000) })); chatQueue = chatQueue.then(() => S.db.doc("coach/chat").set({ msgs, at: new Date().toISOString() })).catch(() => {}); }
let memQueue = Promise.resolve();
function saveMemory(notes) { S.memory = notes.slice(-40); renderMemory(); if (!S.db) { try { localStorage.setItem("tk_mem", JSON.stringify(S.memory)); } catch (e) {} return Promise.resolve(); } const snap = { notes: S.memory }; memQueue = memQueue.then(() => S.db.doc("coach/memory").set(snap)).catch(() => {}); return memQueue; }
function renderMemory() {
  $("#memCount").textContent = S.memory.length;
  $("#memList").innerHTML = S.memory.length ? S.memory.map((n, i) => `<li><span>${esc(n.t)}</span><button type="button" class="linkbtn" data-forget="${i}" aria-label="Smazat poznámku">Smazat</button></li>`).join("") : `<li class="note">Zatím nic. Řekni trenérovi třeba „bolí mě holeně při běhu“ nebo „trénovat můžu Po, St, Pá a víkend“ a zapamatuje si to.</li>`;
}
async function ask(q, label) {
  q = q.trim(); if (!q || !sample || ctl) return;
  addMsg("me", label || q); chat.push({ role: "user", content: q });
  const bub = addMsg("ai", `<span class="thinking">Vyhodnocuji data…</span>`);
  ctl = new AbortController(); setOrb("think"); $("#sendBtn").hidden = true; $("#stopBtn").hidden = false;
  const turns = chat.slice(-14); while (turns.length && turns[0].role !== "user") turns.shift();
  const tools = coachTools().map(t => ({ ...t, execute: async (i, c) => { $("#coachStatus").textContent = { remember: "Ukládám do paměti…", forget: "Mažu z paměti…", set_rpe: "Zapisuju náročnost…", save_week_plan: "Ukládám plán do kokpitu…", log_sleep: "Zapisuju do spánkového deníku…", set_sleep_routine: "Ukládám rutinu…" }[t.name] || "Dívám se do dat…"; try { return await t.execute(i, c); } finally { $("#coachStatus").textContent = ""; } } }));
  try {
    const { text, truncated } = await sample([{ role: "user", content: rulesTurn() }, { role: "assistant", content: "Rozumím, mám tvoje data a paměť. Ptej se." }, ...turns], {
      cache: false, signal: ctl.signal, tools,
      onText: ({ text }) => { bub.innerHTML = md(text); $("#msgs").scrollTop = $("#msgs").scrollHeight; }
    });
    bub.dataset.say = text; bub.innerHTML = md(text) + (truncated ? `<p class="note">Odpověď byla zkrácena. Požádej o pokračování.</p>` : "");
    chat.push({ role: "assistant", content: text }); saveChat(); afterAnswer(bub, text);
  } catch (e) {
    const keep = e?.text ? md(e.text) : "";
    bub.innerHTML = keep + (e?.code === "cancelled" ? `<p class="note">Zastaveno.</p>` : `<p class="err">${esc(ERR[e?.code] || "Trenér teď neodpovídá. Zkus to znovu.")}</p>`);
    if (e?.text) { chat.push({ role: "assistant", content: e.text }); saveChat(); } else chat.pop();
  } finally { ctl = null; setOrb(""); $("#sendBtn").hidden = false; $("#stopBtn").hidden = true; $("#coachStatus").textContent = ""; }
}
/* Check-in */
const LEGS = ["čerstvé", "v pohodě", "těžké", "bolavé"];
function renderCheckin() {
  const c = S.checkins[TODAY], el = $("#checkin");
  if (c && !el.dataset.edit) { el.innerHTML = `<div class="ci-done"><span><b>Dnes:</b> holeně ${c.shin}/10 · energie ${c.energy}/5 · nohy ${esc(c.legs)}${c.note ? ` · ${esc(c.note)}` : ""}</span><button type="button" class="linkbtn" id="ciEdit">Upravit</button></div>`; return; }
  const v = c || { shin: 0, energy: 3, legs: "v pohodě", note: "" };
  el.innerHTML = `<form class="ci" id="ciForm"><b class="ci-t">Ranní check-in</b>
    <label for="ciShin"><span data-tip="shin">Holeně a lýtka</span><select id="ciShin">${[...Array(11)].map((_, i) => `<option value="${i}"${v.shin === i ? " selected" : ""}>${i}${i === 0 ? " bez bolesti" : i >= 7 ? " silná" : ""}</option>`).join("")}</select></label>
    <label for="ciEnergy">Energie<select id="ciEnergy">${[1, 2, 3, 4, 5].map(i => `<option value="${i}"${v.energy === i ? " selected" : ""}>${i}/5</option>`).join("")}</select></label>
    <label for="ciLegs">Nohy<select id="ciLegs">${LEGS.map(l => `<option${v.legs === l ? " selected" : ""}>${l}</option>`).join("")}</select></label>
    <label for="ciNote" class="ci-note">Poznámka<input id="ciNote" maxlength="140" value="${esc(v.note || "")}" placeholder="např. špatně jsem spal"></label>
    <button class="btn primary" type="submit">Uložit</button></form>`;
}
async function saveCheckin(c) {
  S.checkins = { ...S.checkins, [c.date]: c }; delete $("#checkin").dataset.edit; render(); renderCheckin();
  if (S.db) { try { await S.db.collection("checkin").doc(c.date).set(c); } catch (e) { $("#coachStatus").textContent = "Check-in se nepodařilo uložit."; } }
  else { try { localStorage.setItem("tk_ci", JSON.stringify(S.checkins)); } catch (e) {} }
}
let briefDone = false;
async function maybeBrief() {
  if (briefDone || !sample || !S.db || S.source === "demo" || location.hash !== "#kouc") return;
  briefDone = true;
  try { const b = await S.db.doc("coach/brief").get(); if (b.exists && b.data()?.date === TODAY) return; } catch (e) { return; }
  try { await S.db.doc("coach/brief").set({ date: TODAY }); } catch (e) {}
  ask(`Ranní briefing na dnešek (${fmtDL(TODAY)}): jak na tom jsem podle HRV, spánku, formy${S.checkins[TODAY] ? " a mého check-inu" : ""}, co přesně dnes odtrénovat (struktura se zónami), co jíst a na co si dát pozor. Stručně, max. 150 slov.${S.checkins[TODAY] ? "" : " Připomeň mi vyplnit ranní check-in."}`, "Ranní briefing");
}
const CHIPS = [
  ["Ranní briefing", "Udělej mi denní briefing: jak na tom dnes jsem a co přesně mám dnes odtrénovat (disciplína, délka, intenzita, struktura se zónami) a co jíst."],
  ["Uprav dnešní trénink", "Uprav mi dnešní trénink podle mé aktuální připravenosti a check-inu. Napiš přesnou strukturu s mými zónami a proč."],
  ["Naplánuj týden", "Naplánuj mi zbytek tohoto týdne (Po–Ne) podle dat, paměti a check-inů, včetně posilovny s prevencí holení. Ukaž ho jako tabulku a ulož ho do kokpitu."],
  ["Jak bylo včera", "Zeptej se mě, jak náročné byly moje poslední neohodnocené tréninky, a po mé odpovědi jim zapiš RPE."],
  ["Spánek", "Rozeber můj spánek a rutinu a řekni mi, co dnes večer udělat jinak. Pokud ti řeknu, kdy jsem šel spát a vstal, zapiš to do deníku."],
  ["Holeně", "Bolí mě holeně a lýtka při běhu. Jak mám upravit běh a jaký 15min prevenční program dělat?"],
  ["Analýza 4 týdnů", "Analyzuj posledních 28 dní: co se zlepšilo, co je slabina, rizika a 3 konkrétní změny."],
  ["Hubnutí", "Jak mi jde hubnutí a co upravit v jídle tento týden? Dej mi vzorový jídelníček na tréninkový den."],
  ["Závod", "Jsem na dobré cestě na svůj závod? Odhadni stav, rizika a milníky na další 3 měsíce."]
];
let dict = null, dictBase = "";
function initCoach() {
  addMsg("ai", md(`**Jarvis** je připojený. Vidím tréninky, HRV, spánek, tělo, techniku běhu i cestu k závodu a pamatuju si, co mi řekneš. Co potřebuješ?`));
  $("#chips").innerHTML = CHIPS.map((c, i) => `<button type="button" data-chip="${i}">${c[0]}</button>`).join("");
  $("#chips").addEventListener("click", e => { const b = e.target.closest("[data-chip]"); if (b) ask(CHIPS[+b.dataset.chip][1], CHIPS[+b.dataset.chip][0]); });
  $("#composer").addEventListener("submit", e => { e.preventDefault(); const v = $("#q").value; $("#q").value = ""; dictBase = ""; autoGrow(); ask(v); });
  $("#q").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#composer").requestSubmit(); } });
  const autoGrow = () => { const t = $("#q"); t.style.height = "auto"; t.style.height = Math.min(140, t.scrollHeight) + "px"; };
  $("#q").addEventListener("input", autoGrow);
  $("#stopBtn").addEventListener("click", () => ctl?.abort());
  $("#insights").addEventListener("click", e => { const b = e.target.closest("[data-ask]"); if (!b) return; const it = S.m.insights[+b.dataset.ask]; openJarvis(); ask(it.ask); });
  $("#newChat").addEventListener("click", () => { chat.length = 0; $("#msgs").innerHTML = ""; addMsg("ai", md("Nový rozhovor. Paměť o tobě zůstává.")); saveChat(); });
  $("#memList").addEventListener("click", e => { const b = e.target.closest("[data-forget]"); if (b) saveMemory(S.memory.filter((_, j) => j !== +b.dataset.forget)); });
  $("#checkin").addEventListener("click", e => { if (e.target.id === "ciEdit") { $("#checkin").dataset.edit = "1"; renderCheckin(); } });
  $("#checkin").addEventListener("submit", e => { e.preventDefault(); saveCheckin({ date: TODAY, shin: +$("#ciShin").value, energy: +$("#ciEnergy").value, legs: $("#ciLegs").value, note: $("#ciNote").value.trim().slice(0, 140) }); });
  renderMemory(); renderCheckin();
  const off = () => { $("#chips").hidden = true; $("#composer").hidden = true; addMsg("ai", `<p class="coach-off">AI trenér funguje, když kokpit otevřeš v Claude (claude.ai nebo aplikace). Check-in a dashboard běží i bez něj.</p>`); };
  if (!window.claude?.use) { off(); return; }
  window.claude.use("sample").then(s => { sample = s; if (!s) off(); else maybeBrief(); }).catch(() => {});
  window.claude.use("dictation").then(d => {
    if (!d) return; dict = d; const mic = $("#micBtn"); mic.hidden = false;
    d.onPartial(({ text }) => { $("#q").value = dictBase + text; });
    d.onFinal(({ text }) => { dictBase += text + " "; $("#q").value = dictBase; });
    d.onState(({ state, reason }) => { mic.classList.toggle("on", state === "listening"); mic.setAttribute("aria-pressed", state === "listening"); if (state === "idle" && reason === "not_granted") mic.hidden = true; });
    mic.addEventListener("click", () => { if (mic.classList.contains("on")) { d.stop().catch(() => {}); return; } dictBase = $("#q").value ? $("#q").value + " " : ""; d.start().catch(err => { if (err?.code === "not_granted") mic.hidden = true; }); });
  }).catch(() => {});
}

/* ---------------- Import ---------------- */
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[®™]/g, "").trim();
function parseCSV(text) {
  text = text.replace(/^﻿/, ""); const first = text.split(/\r?\n/)[0] || "", delim = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ";" : ",";
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === delim) { row.push(cur); cur = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; } else cur += c; }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}
function num(s) { if (s == null) return NaN; s = String(s).replace(/[\s ]/g, "").replace(/[^0-9.,-]/g, ""); if (!s || s === "--") return NaN; if (s.includes(",") && s.includes(".")) s = s.indexOf(",") < s.indexOf(".") ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", "."); else if (s.includes(",")) s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", "."); return parseFloat(s); }
function pdate(s) { s = String(s || "").trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  if ((m = s.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/))) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return `${m[3]}-${pad(+m[1])}-${pad(+m[2])}`;
  const d = new Date(s); return isNaN(d) ? null : iso(d); }
function pdurMin(s, h) { s = String(s || "").trim(); if (!s || s === "--") return NaN; if (s.includes(":")) { const p = s.split(":").map(Number); return p.length === 3 ? p[0] * 60 + p[1] + p[2] / 60 : p[0] + p[1] / 60; } const v = num(s); if (!Number.isFinite(v)) return NaN; return /sec|secs|moving_time|elapsed|_time|cas/.test(h) || v > 600 ? v / 60 : v; }
function sportOf(t) { t = norm(t); if (/swim|plav|pool|bazen/.test(t)) return "swim"; if (/cycl|bike|ride|kolo|cyklo|spin|indoor_cycling|virtual/.test(t)) return "bike"; if (/run|beh|trail|treadmill/.test(t)) return "run"; if (/strength|sil|weight|posil|gym|hiit|crossfit|workout/.test(t)) return "strength"; return "other"; }
function col(hs, ...keys) { for (const k of keys) { const i = hs.findIndex(h => h === k); if (i >= 0) return i; } for (const k of keys) { const i = hs.findIndex(h => h.includes(k)); if (i >= 0) return i; } return -1; }
function importCSV(text) {
  const rows = parseCSV(text); if (rows.length < 2) return { kind: "none" };
  const hs = rows[0].map(norm), P = S.profile;
  const cHrv = col(hs, "hrv", "hrvsdnn", "hrv (ms)", "overnight hrv"), cRhr = col(hs, "restinghr", "resting hr", "resting heart rate", "klidova"), cSleep = col(hs, "sleepsecs", "sleep time", "sleep", "spanek");
  const cType = col(hs, "activity type", "typ aktivity", "type", "sport"), cDate = col(hs, "start_date_local", "date", "datum", "start time", "day");
  if (cType < 0 && (cHrv >= 0 || cRhr >= 0 || cSleep >= 0)) {
    const cSS = col(hs, "sleepscore", "sleep score"), cBB = col(hs, "body battery", "readiness", "bodybattery"), cSt = col(hs, "stress", "avgstress"), cW = col(hs, "weight", "hmotnost");
    const out = [];
    for (const r of rows.slice(1)) { const date = pdate(r[cDate >= 0 ? cDate : 0]); if (!date) continue; const w = { date };
      if (cHrv >= 0) { const v = num(r[cHrv]); if (v > 0) w.hrv = r0(v); } if (cRhr >= 0) { const v = num(r[cRhr]); if (v > 0) w.rhr = r0(v); }
      if (cSleep >= 0) { let v = /:/.test(r[cSleep]) ? pdurMin(r[cSleep], "") / 60 : num(r[cSleep]); if (v > 24) v = v / 3600; if (v > 0) w.sleep = r1(v); }
      if (cSS >= 0) { const v = num(r[cSS]); if (v > 0) w.sleepScore = r0(v); } if (cBB >= 0) { const v = num(r[cBB]); if (v > 0) w.bb = r0(v); } if (cSt >= 0) { const v = num(r[cSt]); if (v > 0) w.stress = r0(v); } if (cW >= 0) { const v = num(r[cW]); if (v > 0) w.weight = r1(v); }
      if (Object.keys(w).length > 1) out.push(w); }
    return { kind: "wellness", items: out };
  }
  if (cType < 0 || cDate < 0) return { kind: "none" };
  const cName = col(hs, "title", "name", "nazev"), cTime = col(hs, "moving_time", "moving time", "time", "cas", "elapsed time", "elapsed_time", "duration"), cDist = col(hs, "distance", "vzdalenost");
  const cHr = col(hs, "avg hr", "average_heartrate", "avg_hr", "average heart rate", "prum. tf", "prumerna tf"), cTss = col(hs, "training stress score", "tss", "icu_training_load", "training load", "training_load"), cEl = col(hs, "total ascent", "total_elevation_gain", "elevation gain", "stoupani");
  const cZ = [1, 2, 3, 4, 5].map(k => col(hs, `hr_z${k}_secs`, `z${k}_secs`, `hr zone ${k}`, `zone ${k}`));
  const out = [];
  for (const r of rows.slice(1)) {
    const date = pdate(r[cDate]); if (!date) continue; const sport = sportOf(r[cType]); const dur = pdurMin(r[cTime], hs[cTime] || ""); if (!(dur > 0)) continue;
    let dist = cDist >= 0 ? num(r[cDist]) : NaN; if (Number.isFinite(dist)) { if (sport === "swim" ? dist > 20 : dist > 400) dist = dist / 1000; } else dist = 0;
    const hr = cHr >= 0 ? r0(num(r[cHr])) : NaN; let tss = cTss >= 0 ? num(r[cTss]) : NaN;
    let z = cZ.every(i => i >= 0) ? cZ.map(i => r0((num(r[i]) || 0) / 60)) : null;
    if (!(tss > 0)) { const lthr = P.maxHr * 0.9; const IF = hr > 0 ? clamp((hr - P.restHr) / (lthr - P.restHr), 0.4, 1.15) : sport === "strength" ? 0.6 : 0.7; tss = sport === "strength" ? dur * 0.6 : dur / 60 * IF * IF * 100; }
    if (!z && hr > 0) { const pct = hr / P.maxHr; const zi = pct < .68 ? 0 : pct < .78 ? 1 : pct < .85 ? 2 : pct < .92 ? 3 : 4; const zz = [.1,.1,.1,.1,.1]; zz[zi] = .6; if (zi > 0) zz[zi - 1] += .1; z = zz.map(f => r0(f * dur / 1.1)); }
    out.push({ id: date + "-" + sport + "-" + r0(dur) + "-" + r0(dist * 10), date, sport, name: (cName >= 0 && r[cName] ? String(r[cName]).slice(0, 80) : SPORTS[sport]), dur: r0(dur), dist: r1(dist), tss: r0(tss), hr: Number.isFinite(hr) && hr > 0 ? hr : null, elev: cEl >= 0 ? r0(num(r[cEl]) || 0) : 0, z });
  }
  return { kind: "activities", items: out };
}
async function handleFiles(files) {
  const st = $("#importStatus"); st.textContent = "Načítám…"; let na = 0, nw = 0, bad = [];
  const acts = new Map(S.userActs.map(a => [a.id, a])), well = new Map(S.userWell.map(w => [w.date, w]));
  for (const f of files) { try { const r = importCSV(await f.text()); if (r.kind === "activities") { r.items.forEach(a => acts.set(a.id, a)); na += r.items.length; } else if (r.kind === "wellness") { r.items.forEach(w => well.set(w.date, { ...(well.get(w.date) || {}), ...w })); nw += r.items.length; } else bad.push(f.name); } catch (e) { bad.push(f.name); } }
  if (!na && !nw) { st.innerHTML = `<span class="down">Soubor jsem nepoznal${bad.length ? " (" + esc(bad.join(", ")) + ")" : ""}. Potřebuju CSV s aktivitami (sloupce Typ aktivity, Datum, Čas) nebo wellness (HRV, klidový tep, spánek).</span>`; return; }
  S.userActs = [...acts.values()]; S.userWell = [...well.values()];
  st.textContent = `Načteno ${na} aktivit a ${nw} dní wellness. Ukládám…`;
  applyData(); const saved = await saveData();
  st.innerHTML = `<span class="up">Hotovo: ${na} aktivit, ${nw} dní wellness.</span> ${saved ? "Uloženo, uvidíš je i na jiném zařízení." : "Uloženo jen v tomto prohlížeči."}${bad.length ? ` Nepoznal jsem: ${esc(bad.join(", "))}.` : ""}`;
}
function byMonth(items) { const g = {}; for (const x of items) (g[x.date.slice(0, 7)] = g[x.date.slice(0, 7)] || []).push(x); return g; }
async function saveData() {
  if (!S.db) { try { localStorage.setItem("tk_acts", JSON.stringify(S.userActs)); localStorage.setItem("tk_well", JSON.stringify(S.userWell)); } catch (e) {} return false; }
  try { for (const [coll, items] of [["activities", S.userActs], ["wellness", S.userWell]]) { const g = byMonth(items); for (const k of Object.keys(g)) await S.db.collection(coll).doc(k).set({ month: k, items: g[k] }); } return true; }
  catch (e) { $("#importStatus").textContent = "Uložení selhalo: " + (e?.message || "neznámá chyba"); return false; }
}
const RPE_IF = [0, .5, .55, .6, .67, .74, .8, .87, .93, 1.0, 1.05];
const RPE_TXT = ["", "1 · velmi lehce", "2 · lehce", "3 · pohodově", "4 · mírně", "5 · středně", "6 · svižně", "7 · těžce", "8 · velmi těžce", "9 · skoro naplno", "10 · maximum"];
const ENDUR = new Set(["swim", "bike", "run"]), ENDTYPE = /Ski|Hike|Snowshoe|Rowing|Elliptical/;
/* Effective load: own watts > own RPE > Garmin RPE (strength, indoor bike, swim) > heart rate. Strength never uses HR zones. */
function effLoad(a) {
  const o = S.ovr[a.id] || {}, h = (a.dur || 0) / 60, F = S.profile.ftp, own = Number(o.rpe) || 0, grm = Number(a.rpe) || 0;
  let tss = a.tss || 0, src = ENDUR.has(a.sport) ? "tep" : "odhad", z = ENDUR.has(a.sport) || ENDTYPE.test(a.type || "") ? hrMinutes(a) : null, rpe = own || grm || 0;
  const fromRpe = r => { const IF = RPE_IF[clamp(Math.round(r), 1, 10)]; return h * IF * IF * 100; };
  if (a.sport === "bike" && Number(o.w) > 0 && F > 0) {
    const IF = Math.min(1.15, Number(o.w) * 1.03 / F); tss = h * IF * IF * 100; src = "W";
    const zi = IF < .76 ? 1 : IF < .91 ? 2 : IF < 1.06 ? 3 : 4; z = [0, Math.round(a.dur * .3), 0, 0, 0]; z[zi] += Math.round(a.dur * .7);
  } else if (own) { tss = fromRpe(own); src = "RPE"; }
  else if (grm && (a.sport === "strength" || a.trainer || a.sport === "swim" || a.sport === "other")) { tss = fromRpe(grm); src = "RPE Garmin"; }
  else if (a.sport === "strength") { tss = fromRpe(6); src = "odhad"; }
  if (z && rpe >= 7 && src !== "W") { const t = z.reduce((x, y) => x + y, 0) || a.dur, hi = (z[3] + z[4]) / (t || 1); if (hi < .1) { const f = rpe >= 9 ? [.15, .35, .05, .25, .2] : [.15, .45, .1, .2, .1]; z = f.map(v => Math.round(v * a.dur)); } }
  return { ...a, tss: Math.round(tss), tssHr: a.tss, src, z, rpeEff: rpe || null, wOwn: Number(o.w) || null, rpeOwn: own || null };
}
function applyData() {
  if (S.userActs.length) { S.acts = S.userActs; S.well = S.userWell; S.source = "user"; }
  else { const d = DEMO || (DEMO = genDemo()); S.acts = d.acts; S.well = S.userWell.length ? S.userWell : d.well; S.source = S.userWell.length ? "user" : "demo"; if (S.userWell.length) S.acts = d.acts; }
  ZN = zones(); S.acts = S.acts.map(effLoad);
  render();
  maybeBrief();
}
let ovrQueue = Promise.resolve();
function setOverride(id, patch) {
  const cur = { ...(S.ovr[id] || {}), ...patch }; for (const k in cur) if (!cur[k]) delete cur[k];
  const next = { ...S.ovr }; if (Object.keys(cur).length) next[id] = cur; else delete next[id];
  S.ovr = next; applyData();
  if (S.db) { const snap = { items: S.ovr }; ovrQueue = ovrQueue.then(() => S.db.doc("overrides/activities").set(snap)).catch(() => { $("#actsStatus").textContent = "Hodnocení se nepodařilo uložit, zkus to znovu."; }); }
  else { try { localStorage.setItem("tk_ovr", JSON.stringify(S.ovr)); } catch (e) {} }
}
let DEMO = null;

/* ---------------- Profile ---------------- */
function fillProfileForm() { const f = $("#profForm"); if (f.dataset.dirty) return; for (const k in DEFAULT_PROFILE) { const el = f.elements[k]; if (el) el.value = S.profile[k] ?? ""; } }
function initProfile() {
  const f = $("#profForm"); f.addEventListener("input", () => { f.dataset.dirty = "1"; });
  f.addEventListener("submit", async e => { e.preventDefault(); const p = { ...S.profile };
    for (const k in DEFAULT_PROFILE) { const el = f.elements[k]; if (!el) continue; p[k] = typeof DEFAULT_PROFILE[k] === "number" ? (Number(el.value) || DEFAULT_PROFILE[k]) : el.value; }
    S.profile = p; delete f.dataset.dirty; render();
    if (S.db) { try { await S.db.doc("athlete/profile").set(p); $("#profStatus").textContent = "Profil uložen."; } catch (e) { $("#profStatus").textContent = "Uložení selhalo, zkus to znovu."; } }
    else { try { localStorage.setItem("tk_profile", JSON.stringify(p)); } catch (e) {} $("#profStatus").textContent = "Profil uložen v tomto prohlížeči."; } });
  $("#clearWrap").addEventListener("click", async e => {
    const w = $("#clearWrap");
    if (e.target.id === "clearBtn") { w.innerHTML = `<span class="note">Opravdu smazat všechny nahrané aktivity a wellness?</span><button class="btn danger" id="clearYes" type="button">Ano, smazat</button><button class="btn" id="clearNo" type="button">Zrušit</button>`; return; }
    if (e.target.id === "clearNo") { w.innerHTML = `<button class="btn danger" id="clearBtn" type="button">Smazat nahraná data</button>`; return; }
    if (e.target.id === "clearYes") {
      const months = [["activities", byMonth(S.userActs)], ["wellness", byMonth(S.userWell)]];
      S.userActs = []; S.userWell = [];
      if (S.db) { try { for (const [c, g] of months) for (const k of Object.keys(g)) await S.db.collection(c).doc(k).delete(); } catch (err) {} }
      try { localStorage.removeItem("tk_acts"); localStorage.removeItem("tk_well"); } catch (err) {}
      w.innerHTML = `<button class="btn danger" id="clearBtn" type="button">Smazat nahraná data</button>`; $("#profStatus").textContent = "Data smazána."; applyData();
    }
  });
}


/* ---------------- Race potential ---------------- */
function parseT(s) { s = String(s || "").trim().replace(",", "."); if (!s) return null; const p = s.split(":").map(Number); if (p.some(x => !Number.isFinite(x))) return null;
  if (p.length === 3) return p[0] * 60 + p[1] + p[2] / 60; if (p.length === 2) return p[0] <= 5 ? p[0] * 60 + p[1] : p[0] + p[1] / 60; return p[0]; }
function fmtT(min) { const s = Math.round(min * 60), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}:${pad(m)}:${pad(x)}` : `${m}:${pad(x)}`; }
const BENCH = { sprint: [17, 40, 27], olympic: [32, 80, 55], "70.3": [42, 190, 130], ironman: [85, 390, 285] };
function abilityScores(until) {
  const P = S.profile, R = RACE[P.raceType] || RACE.olympic, X = racePotential(until), b = BENCH[P.raceType] || BENCH.olympic;
  const A = S.acts.filter(a => a.date <= until && diffDays(a.date, until) <= 120), sp = ["swim", "bike", "run"];
  return [0, 1, 2].map(i => {
    const man = i === 0 ? num(P.prSwimKm) : i === 1 ? num(P.prRideKm) : (parseT(P.prRun10) ? 10 : 0);
    const longest = Math.max(0, Number.isFinite(man) ? man : 0, ...A.filter(a => a.sport === sp[i]).map(a => i === 1 ? Math.max(a.dist || 0, a.trainer ? a.dur / 60 * 25 : 0) : a.dist || 0));
    const cur = X.cur[i], pace = cur ? Math.min(1, b[i] / cur) : 0.5, dist = Math.min(1, longest / R.dist[i]);
    return { score: r0(100 * (0.65 * pace + 0.35 * dist)), cur, bench: b[i], longest };
  });
}
function racePotential(until) {
  until = until || TODAY;
  const P = S.profile, R = RACE[P.raceType] || RACE.olympic, [dS, dB, dR] = R.dist, A = S.acts.filter(a => a.date <= until);
  const recent = a => diffDays(a.date, until) <= 180;
  const swims = A.filter(a => a.sport === "swim" && a.dist >= Math.min(0.75, dS * 0.6) && recent(a));
  const bestSwim = swims.reduce((b, a) => !b || a.dur / a.dist < b.dur / b.dist ? a : b, null);
  const dataSwim = bestSwim ? bestSwim.dur / bestSwim.dist * dS * 1.04 : null;
  const rides = A.filter(a => a.sport === "bike" && !a.trainer && a.dist >= Math.min(25, dB * 0.6) && recent(a));
  const bestRide = rides.reduce((b, a) => !b || a.dist / a.dur > b.dist / b.dur ? a : b, null);
  const dataBike = bestRide ? dB / (bestRide.dist / (bestRide.dur / 60) * 1.06) * 60 : null;
  const runs = A.filter(a => a.sport === "run" && !a.trainer && a.dist >= Math.min(4.5, dR * 0.4) && recent(a));
  const eq = a => a.dur * Math.pow(dR / a.dist, 1.06);
  const bestRun = runs.reduce((b, a) => !b || eq(a) < eq(b) ? a : b, null);
  const man10 = parseT(P.prRun10), manFresh = man10 ? man10 * Math.pow(dR / 10, 1.06) : null;
  const dataFresh = bestRun ? eq(bestRun) : null, freshRun = [dataFresh, manFresh].filter(Boolean).reduce((a, b) => Math.min(a, b), Infinity), dataRun = dataFresh ? dataFresh * 1.07 : null;
  if (!Number.isFinite(freshRun)) { /* no run data */ }
  const own = [parseT(P.pSwim), parseT(P.pBike), parseT(P.pRun) || (Number.isFinite(freshRun) && !dataRun ? freshRun * 1.07 : null)], data = [dataSwim, dataBike, dataRun];
  const cur = own.map((v, i) => v || data[i]);
  const wks = P.raceDate ? Math.max(0, diffDays(TODAY, P.raceDate) / 7) : 20, f = clamp(wks / 36, 0.15, 1);
  const IMP = [[.04, .08], [.07, .14], [.08, .15]];
  const fade = parseT(P.pRun) && Number.isFinite(freshRun) ? parseT(P.pRun) / freshRun - 1 : null;
  const pot = cur.map((v, i) => v == null ? null : [v * (1 - IMP[i][1] * f), v * (1 - IMP[i][0] * f)]);
  if (pot[2] && fade != null && fade > .08) { const tgt = freshRun * (1 - IMP[2][0] * f) * 1.05; pot[2] = [Math.min(pot[2][0], tgt * 0.97), Math.min(pot[2][1], tgt)]; }
  const trans = [R.trans, R.trans * 0.7];
  return { R, dist: R.dist, own, data, cur, pot, trans, fade, freshRun: Number.isFinite(freshRun) ? freshRun : null, manFresh, bestSwim, bestRide, bestRun, wks, ok: cur.every(v => v != null) };
}
function renderPotential() {
  const P = S.profile, X = racePotential(), R = X.R, names = ["Plavání", "Kolo", "Běh po kole"], sp = ["swim", "bike", "run"];
  $("#raceDate").dataset.dist = `${R.label}: ${X.dist[0].toLocaleString("cs-CZ")} km + ${X.dist[1]} km + ${X.dist[2].toLocaleString("cs-CZ")} km`;
  $("#lSwim").textContent = `Plavání ${X.dist[0].toLocaleString("cs-CZ")} km`; $("#lBike").textContent = `Kolo ${X.dist[1]} km`; $("#lRun").textContent = `Běh ${X.dist[2].toLocaleString("cs-CZ")} km po kole`;
  const f = $("#potForm"); if (!f.dataset.dirty) { f.elements.pSwim.value = P.pSwim || ""; f.elements.pBike.value = P.pBike || ""; f.elements.pRun.value = P.pRun || ""; f.elements.prSwimKm.value = P.prSwimKm || ""; f.elements.prRideKm.value = P.prRideKm || ""; f.elements.prRun10.value = P.prRun10 || ""; }
  const pace = (i, t) => i === 0 ? `${secPace(t * 60 / (X.dist[0] * 10))}/100 m` : i === 1 ? `${cz(X.dist[1] / (t / 60))} km/h` : `${secPace(t * 60 / X.dist[2])}/km`;
  const src = i => i === 0 && X.bestSwim ? `${esc(X.bestSwim.name)} ${fmtD(X.bestSwim.date)}: ${r0(X.bestSwim.dist * 1000)} m za ${fmtT(X.bestSwim.dur)}` : i === 1 && X.bestRide ? `${fmtD(X.bestRide.date)}: ${cz(X.bestRide.dist)} km za ${fmtT(X.bestRide.dur)} (${cz(X.bestRide.dist / (X.bestRide.dur / 60))} km/h), v závodě +6 %` : i === 2 && (X.bestRun || X.manFresh) ? `${X.manFresh && X.freshRun === X.manFresh ? `tvůj osobák 10 km ${esc(S.profile.prRun10)}` : `${fmtD(X.bestRun.date)}: ${cz(X.bestRun.dist)} km za ${fmtT(X.bestRun.dur)}`} → ${X.dist[2]} km čerstvý ${fmtT(X.freshRun)}${X.fade != null ? `, po kole jsi o ${r0(X.fade * 100)} % pomalejší` : ", po kole +7 %"}` : "venkovní data chybí";
  const hb = (a, b, o) => `${r0(ZN.lthr * a) - o}–${r0(ZN.lthr * b) - o} tepů`, hrT = [hb(.9, .94, 0), hb(.9, .94, BIKE_HR), hb(.9, .99, 0)];
  $("#potTable").innerHTML = `<thead><tr><th>Disciplína</th><th class="n">Tvůj čas</th><th class="n" data-tip="potData">Z dat Garmin</th><th class="n" data-tip="potential">Potenciál na závod</th><th>Závodní tempo (cíl)</th><th>Z čeho to počítám</th></tr></thead><tbody>` +
    [0, 1, 2].map(i => { const p = X.pot[i], mid = p ? (p[0] + p[1]) / 2 : null; return `<tr><td><span class="sport"><i class="b-${sp[i]}"></i>${names[i]}</span></td><td class="n">${X.own[i] ? fmtT(X.own[i]) : "–"}</td><td class="n">${X.data[i] ? fmtT(X.data[i]) : "–"}</td><td class="n"><b>${p ? `${fmtT(p[0])}–${fmtT(p[1])}` : "–"}</b></td><td>${mid ? `${pace(i, mid)} · ${hrT[i]}` : "–"}</td><td class="name note">${src(i)}</td></tr>`; }).join("") +
    `<tr><td>Depo T1 + T2</td><td class="n">~${fmtT(X.trans[0])}</td><td class="n">–</td><td class="n"><b>~${fmtT(X.trans[1])}</b></td><td>nacvičené přechody</td><td class="name note">běžný amatér, s nácvikem rychleji</td></tr></tbody>`;
  if (!X.ok) { $("#potTotal").innerHTML = `<div><small>Chybí data</small><span>Doplň svoje časy nahoře, nebo odjeď venkovní trénink s GPS.</span></div>`; $("#gains").innerHTML = ""; return; }
  const curT = X.cur.reduce((a, b) => a + b, 0) + X.trans[0], potLo = X.pot.reduce((a, p) => a + p[0], 0) + X.trans[1], potHi = X.pot.reduce((a, p) => a + p[1], 0) + X.trans[1];
  const dataT = X.data.every(v => v) ? X.data.reduce((a, b) => a + b, 0) + X.trans[0] : null;
  $("#potTotal").innerHTML = `<div><small>Kdyby byl závod dnes</small><b>${fmtT(curT)}</b><span>${X.own.some(Boolean) ? "z tvých časů, doplněno daty" : "z dat Garmin"}</span></div><div><small>Odhad čistě z dat</small><b>${dataT ? fmtT(dataT) : "–"}</b><span>nejlepší výkony za 6 měsíců</span></div><div class="goal"><small>Realistický cíl ${P.raceDate ? fmtD(P.raceDate) : ""}</small><b>${fmtT(potLo)}–${fmtT(potHi)}</b><span>při pravidelném plánu ${r0(X.wks)} týdnů, úspora ${r0(curT - potHi)}–${r0(curT - potLo)} min</span></div>`;
  const tips = [
    ["swim", "Plavání", "Stačí 1× týdně série po 100–400 m. Víc minut najdeš v neoprenu, v orientaci na bóje a v jízdě za někým."],
    ["bike", "Kolo", "Největší rezerva: víc venkovních jízd, 1× týdně tempo v Z3 a dlouhá jízda. Nastavená pozice a rovnoměrné tempo bez nárazů nad práh."],
    ["run", "Běh po kole", X.fade != null && X.fade > .08 ? `Po kole jsi o ${r0(X.fade * 100)} % pomalejší než čerstvý. Brick 1× týdně (15–30 min běhu hned po kole) to srazí na ~5 %. K tomu aerobní základ v Z2.` : `Brick 1× týdně, dlouhý běh v Z2 a 1× týdně intervaly. ${(() => { const B = bodyLatest(), T = B ? bodyTarget(B) : null; return T && T.lossLo > 1 ? `Úbytek ${r0(T.lossLo)}–${r0(T.lossHi)} kg tuku k cílové hmotnosti ${r0(T.lo)}–${r0(T.hi)} kg zrychlí běh o další ~${r0(T.lossLo)}–${r0(T.lossHi)} %.` : "Každé kilo tuku dolů zrychlí běh zhruba o 1 %."; })()}`],
    ["other", "Depo", "Nacvič T1 a T2 (neopren dolů, helma, gumičky v botách). Rozdíl 2–3 minuty bez jediného tréninku navíc."]
  ];
  const sav = [0, 1, 2].map(i => X.cur[i] - (X.pot[i][0] + X.pot[i][1]) / 2).concat([X.trans[0] - X.trans[1]]);
  $("#gains").innerHTML = tips.map((t, i) => [sav[i], t]).sort((a, b) => b[0] - a[0]).map(([v, t]) => `<div class="gain"><i class="b-${t[0]}"></i><div><b>${t[1]}</b><p>${esc(t[2])}</p></div><em>−${r0(v)} min</em></div>`).join("");
  $("#potNote").textContent = "Odhad vychází z tvých nejlepších výkonů a běžného zlepšení amatérů při pravidelném tréninku. Plavání v open water +4 % proti bazénu, kolo v závodě +6 % proti tréninku, běh po kole +7 % proti čerstvému. Čím víc venkovních tréninků s GPS, tím přesnější.";
}


/* ---------------- Road to race (CTL path) ---------------- */
function roadModel() {
  const P = S.profile, m = S.m; if (!P.raceDate || !m) return null;
  const R = RACE[P.raceType] || RACE.olympic, T = R.ctl, race = P.raceDate, taperStart = addDays(race, -R.taper);
  const days = m.days, byDate = {}; days.forEach(d => byDate[d.date] = d);
  let a = P.planStart && byDate[P.planStart] ? P.planStart : TODAY.slice(0, 8) + "01"; if (!byDate[a]) a = days[0].date;
  const ca = byDate[a].ctl, wk = Math.max(1, diffDays(a, taperStart) / 7), rate = (T - ca) / wk;
  const plan = date => { const d = diffDays(a, date); if (d < 0) return null; if (date <= taperStart) return ca + rate * d / 7; const t = diffDays(taperStart, date) / Math.max(1, R.taper); return T - T * 0.06 * t; };
  const last = m.last, wLeft = Math.max(1, diffDays(TODAY, taperStart) / 7), need = (T - last.ctl) / wLeft;
  const avg = mean(days.slice(-28).map(d => d.tss)); let c = last.ctl; const proj = [];
  for (let i = 1, n = diffDays(TODAY, race); i <= n; i++) { const t = n - i < R.taper ? avg * 0.55 : avg; c += (t - c) / 42; proj.push({ date: addDays(TODAY, i), v: c }); }
  return { R, T, race, taperStart, a, ca, rate, plan, need, avg, proj, nowPlan: plan(TODAY), now: last.ctl };
}
function renderRoad() {
  const X = roadModel(), el = $("#road");
  if (!X) { el.innerHTML = `<p class="note">Nastav datum a typ závodu v sekci Data a nastavení.</p>`; $("#roadHead").innerHTML = ""; $("#miles").innerHTML = ""; return; }
  const diff = X.now - (X.nowPlan ?? X.now), wkTSS = v => r0(v * 7);
  $("#roadPill").innerHTML = `<span class="pill ${diff >= -2 ? "good" : diff >= -6 ? "warn" : "bad"}">${diff >= -2 ? "podle plánu" : diff >= -6 ? "mírně pozadu" : "pozadu"}</span>`;
  $("#roadSub").textContent = `${X.R.label} ${fmtD(X.race)} · cílová kondice CTL ${X.T}, ladění od ${fmtD(X.taperStart)}`;
  $("#roadHead").innerHTML = `<div><small data-tip="ctl">Teď</small><b>${r0(X.now)}</b><span>plán dnes ${r0(X.nowPlan ?? X.now)} (${diff >= 0 ? "+" : ""}${r0(diff)})</span></div>
    <div><small>Cíl</small><b>${X.T}</b><span>zbývá +${r0(Math.max(0, X.T - X.now))} CTL</span></div>
    <div><small data-tip="ramp">Potřebné tempo</small><b>+${cz(Math.max(0, X.need))}</b><span>CTL za týden ${X.need > 7 ? "(příliš rychle!)" : X.need > 4 ? "(náročné)" : "(zvládnutelné)"}</span></div>
    <div><small data-tip="tss">Trénink teď</small><b>~${wkTSS(Math.max(X.now, 1) + 6 * Math.max(0, X.need))}</b><span>TSS týdně (teď děláš ~${r0(X.avg * 7)})</span></div>`;
  // chart
  const days = S.m.days.slice(-182), start = days[0].date, end = X.race, N = diffDays(start, end);
  const W = Math.max(300, el.clientWidth || 800), H = W < 500 ? 240 : 300, m = { l: 34, r: 12, t: 16, b: 26 };
  const ymax = niceTicks(0, Math.max(X.T * 1.12, ...days.map(d => d.ctl)), 5), hi = ymax[ymax.length - 1];
  const x = date => m.l + diffDays(start, date) / N * (W - m.l - m.r), y = v => m.t + (hi - v) / hi * (H - m.t - m.b);
  let svg = "";
  const P = S.profile, total = 112, s0 = addDays(X.race, -total), seg = [["swim", "Základ", total - X.R.taper - 63], ["bike", "Rozvoj", 42], ["run", "Vrchol", 21], ["tsb", "Ladění", X.R.taper]];
  let acc = s0 > TODAY ? TODAY : s0; seg[0][2] = diffDays(acc, addDays(s0, total - X.R.taper - 63));
  for (const [c, lab, len] of seg) { const a = acc < start ? start : acc, b = addDays(acc, len); if (b > start && len > 0) { const wpx = x(b) - x(a); svg += `<rect class="road-phase" x="${x(a)}" y="${m.t}" width="${Math.max(0, wpx)}" height="${H - m.t - m.b}" fill="var(--${c})"/>${wpx > 46 ? `<text class="road-label" x="${(x(a) + x(b)) / 2}" y="${m.t + 12}" text-anchor="middle">${lab}</text>` : ""}`; } acc = b; }
  svg += ymax.map(v => `<line class="gridl" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${m.l - 6}" y="${y(v) + 3.5}" text-anchor="end">${v}</text>`).join("");
  svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(X.T)}" y2="${y(X.T)}" stroke="var(--warn)" stroke-width="1.5" stroke-dasharray="6 4"/><text class="ax" x="${m.l + 6}" y="${y(X.T) - 6}" style="fill:var(--warn)">cíl ${X.R.label} · CTL ${X.T}</text>`;
  const planPts = []; for (let i = 0; i <= N; i += 3) { const d = addDays(start, i), v = X.plan(d); if (v != null) planPts.push([x(d), y(v)]); } const pe = X.plan(end); if (pe != null) planPts.push([x(end), y(pe)]);
  svg += `<path d="${pathOf(planPts)}" fill="none" stroke="var(--good)" stroke-width="2" stroke-dasharray="7 5"/>`;
  svg += `<path d="${pathOf([[x(TODAY), y(X.now)], ...X.proj.filter((_, i) => i % 3 === 0 || i === X.proj.length - 1).map(p => [x(p.date), y(p.v)])])}" fill="none" stroke="var(--muted)" stroke-width="1.6" stroke-dasharray="3 4"/>`;
  svg += `<path d="${pathOf(days.map(d => [x(d.date), y(d.ctl)]))}" fill="none" stroke="var(--ctl)" stroke-width="2.6"/>`;
  svg += `<line x1="${x(TODAY)}" x2="${x(TODAY)}" y1="${m.t}" y2="${H - m.b}" stroke="var(--ink)" stroke-width="1" opacity=".5"/><circle cx="${x(TODAY)}" cy="${y(X.now)}" r="5" fill="var(--ctl)"/><text class="ax" x="${x(TODAY) + 6}" y="${y(X.now) - 8}" style="fill:var(--ink);font-size:13px">teď ${r0(X.now)}</text>`;
  const pl = X.proj[X.proj.length - 1]; if (pl) svg += `<circle cx="${x(pl.date)}" cy="${y(pl.v)}" r="3.5" fill="var(--muted)"/><text class="ax" x="${x(pl.date) - 6}" y="${y(pl.v) + 14}" text-anchor="end">${r0(pl.v)}</text>`;
  svg += `<circle cx="${x(end)}" cy="${y(pe ?? X.T)}" r="5" fill="var(--good)"/><text class="ax" x="${x(end) - 6}" y="${y(pe ?? X.T) - 8}" text-anchor="end" style="fill:var(--good)" dy="26">závod</text>`;
  const every = Math.max(1, Math.ceil(34 / ((W - m.l - m.r) / (N / 30.4)))); let mi = 0;
  for (let d = addDays(start.slice(0, 8) + "01", 0); d <= end; d = (() => { const t = parseISO(d); t.setMonth(t.getMonth() + 1); return iso(t); })()) if (d >= start && mi++ % every === 0) svg += `<text class="ax" x="${x(d)}" y="${H - 7}" text-anchor="middle">${parseISO(d).toLocaleDateString("cs-CZ", { month: "short" })}</text>`;
  svg += `<line class="hoverline" y1="${m.t}" y2="${H - m.b}" style="display:none"/><rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Cesta kondice k závodu">${svg}</svg>`;
  const steps = Math.ceil(N / 2), dOf = i => addDays(start, Math.min(N, i * 2)), byD = {}; days.forEach(d => byD[d.date] = d.ctl); const pj = {}; X.proj.forEach(p => pj[p.date] = p.v);
  attachHover(el, el.querySelector("svg"), steps + 1, i => x(dOf(i)), i => { const d = dOf(i), pv = X.plan(d); return `<b>${fmtDL(d)}</b>${byD[d] != null ? `<div><span>Kondice</span><span>${r0(byD[d])}</span></div>` : ""}${pv != null ? `<div><span>Plán</span><span>${r0(pv)}</span></div>` : ""}${pj[d] != null ? `<div><span>Když jako teď</span><span>${r0(pj[d])}</span></div>` : ""}`; }, m, H);
  // monthly milestones
  const miles = []; let d = TODAY.slice(0, 8) + "01";
  for (let k = 0; k < 12; k++) { const t = parseISO(d); t.setMonth(t.getMonth() + 1); d = iso(t); const md = d > X.race ? X.race : d; const v = X.plan(md); if (v == null) break; miles.push([md, v]); if (md === X.race) break; }
  $("#miles").innerHTML = `<div class="mile now"><small>Teď</small><b>${r0(X.now)}</b><span>~${r0(X.avg * 7)} TSS/týd</span></div>` + miles.map(([dd, v], i) => `<div class="mile"><small>${dd === X.race ? "Závod" : parseISO(dd).toLocaleDateString("cs-CZ", { month: "long" })}</small><b>${r0(v)}</b><span>~${wkTSS(v + (dd <= X.taperStart ? 6 * X.rate : 0))} TSS/týd</span></div>`).join("");
}


/* ---------------- Weight trend & VO2max ---------------- */
function weightSeries() {
  const map = {}; for (const w of S.well) if (w.weight) map[w.date] = w.weight; for (const b of S.body) if (b.weight) map[b.date] = b.weight;
  return Object.entries(map).map(([date, w]) => ({ date, w })).sort((a, b) => a.date.localeCompare(b.date));
}
function weightModel() {
  const P = S.profile, pts = weightSeries(), B = bodyLatest(), T = B ? bodyTarget(B) : null; if (!pts.length) return null;
  const rate = Number(P.cutRate) || 0;
  const ancD = P.cutStart || S.body[0]?.date || pts[pts.length - 1].date, anc = [...pts].reverse().find(p => p.date <= ancD) || pts[0];
  const plan = date => { if (!rate) return null; const d = diffDays(anc.date, date); if (d < 0) return null; return Math.max(T ? T.lo : -Infinity, anc.w - rate * d / 7); };
  const since = pts.filter(p => p.date >= anc.date), last = pts[pts.length - 1];
  let slope = null; if (since.length >= 2 && diffDays(since[0].date, last.date) >= 7) { const xs = since.map(p => diffDays(anc.date, p.date)), ys = since.map(p => p.w), mx = mean(xs), my = mean(ys); slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / Math.max(1e-9, xs.reduce((a, x) => a + (x - mx) ** 2, 0)); }
  const planEnd = rate && T ? addDays(anc.date, Math.ceil((anc.w - T.hi) / rate * 7)) : null;
  const eta = slope && slope < 0 && T ? addDays(last.date, Math.ceil((last.w - T.hi) / -slope)) : null;
  return { pts, anc, last, rate, plan, slope, T, planEnd, eta, age: diffDays(last.date, TODAY) };
}
function renderWeight() {
  const X = weightModel(), el = $("#wChart");
  if (!X) { el.innerHTML = `<p class="note">Zatím žádné vážení. Přidej měření v kartě Složení těla nebo mi pošli screenshot z váhy.</p>`; $("#wHead").innerHTML = ""; $("#wIns").innerHTML = ""; return; }
  const wk = X.slope != null ? X.slope * 7 : null, planNow = X.plan(X.last.date);
  $("#wHead").innerHTML = `<div><small>Poslední vážení</small><b>${cz(X.last.w)} kg</b><span>${fmtD(X.last.date)}${X.age === 1 ? " (včera)" : X.age > 1 ? ` (před ${X.age} dny)` : ""}</span></div>
    <div><small>Tempo</small><b>${wk != null ? (wk > 0 ? "+" : "") + cz(wk) : "–"}</b><span>kg týdně${X.rate ? `, plán −${cz(X.rate)}` : ""}</span></div>
    <div><small>Cíl</small><b>${X.T ? `${r0(X.T.lo)}–${r0(X.T.hi)}` : "–"}</b><span>${X.eta ? `podle trendu ${fmtD(X.eta)}` : X.planEnd ? `podle plánu ${fmtD(X.planEnd)}` : "kg"}</span></div>`;
  $("#wPill").innerHTML = wk == null ? `<span class="pill info">málo dat</span>` : `<span class="pill ${wk <= -X.rate * 0.7 ? "good" : wk < 0 ? "warn" : "bad"}">${wk <= -X.rate * 0.7 ? "podle plánu" : wk < 0 ? "pomaleji" : "nehubneš"}</span>`;
  const start = addDays(X.anc.date, -45) < X.pts[0].date ? X.pts[0].date : addDays(X.anc.date, -45), firstPt = X.pts.filter(p => p.date >= start);
  const end = [X.planEnd ? addDays(X.planEnd, 21) : null, X.eta, addDays(TODAY, 42)].filter(Boolean).sort().pop(), N = Math.max(1, diffDays(start, end));
  const W = Math.max(300, el.clientWidth || 600), H = 230, m = { l: 38, r: 12, t: 12, b: 24 };
  const ys = [...firstPt.map(p => p.w), X.T?.lo - 2, X.anc.w + 1].filter(Number.isFinite), tk = niceTicks(Math.min(...ys), Math.max(...ys), 4), lo = tk[0], hi = tk[tk.length - 1];
  const x = d => m.l + diffDays(start, d) / N * (W - m.l - m.r), y = v => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b);
  let svg = tk.map(v => `<line class="gridl" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${m.l - 6}" y="${y(v) + 3.5}" text-anchor="end">${v}</text>`).join("");
  if (X.T) svg += `<rect x="${m.l}" y="${y(X.T.hi)}" width="${W - m.l - m.r}" height="${y(X.T.lo) - y(X.T.hi)}" fill="var(--good)" opacity=".14"/><text class="ax" x="${m.l + 6}" y="${y(X.T.hi) - 5}" style="fill:var(--good)">cíl ${r0(X.T.lo)}–${r0(X.T.hi)} kg</text>`;
  if (X.rate) { const pp = []; for (let d = X.anc.date; d <= end; d = addDays(d, 7)) pp.push([x(d), y(X.plan(d))]); pp.push([x(end), y(X.plan(end))]); svg += `<path d="${pathOf(pp)}" fill="none" stroke="var(--good)" stroke-width="2" stroke-dasharray="7 5"/>`; }
  if (X.slope != null) { const e2 = X.eta && X.eta < end ? X.eta : end; svg += `<path d="${pathOf([[x(X.anc.date), y(X.anc.w)], [x(e2), y(X.anc.w + X.slope * diffDays(X.anc.date, e2))]])}" fill="none" stroke="var(--muted)" stroke-width="1.6" stroke-dasharray="3 4"/>`; }
  if (firstPt.length > 1) svg += `<path d="${pathOf(firstPt.map(p => [x(p.date), y(p.w)]))}" fill="none" stroke="var(--accent)" stroke-width="2"/>`;
  svg += firstPt.map(p => `<circle cx="${x(p.date)}" cy="${y(p.w)}" r="4" fill="var(--accent)"/>`).join("");
  svg += `<line x1="${x(TODAY)}" x2="${x(TODAY)}" y1="${m.t}" y2="${H - m.b}" stroke="var(--ink)" opacity=".4"/><text class="ax" x="${x(TODAY) + 4}" y="${H - m.b - 4}">dnes</text>`;
  const every = Math.max(1, Math.ceil(40 / ((W - m.l - m.r) / (N / 30.4)))); let mi = 0;
  for (let d = start.slice(0, 8) + "01"; d <= end; d = (() => { const t = parseISO(d); t.setMonth(t.getMonth() + 1); return iso(t); })()) if (d >= start && mi++ % every === 0) svg += `<text class="ax" x="${x(d)}" y="${H - 6}" text-anchor="middle">${parseISO(d).toLocaleDateString("cs-CZ", { month: "short" })}</text>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Vývoj hmotnosti">${svg}</svg>`;
  // insights
  const ins = [], B = bodyLatest(), bs = S.body;
  if (X.age >= 7) ins.push(["warn", `Poslední vážení před ${X.age} dny`, "Zvaž se 1× týdně ve stejný den ráno nalačno a pošli screenshot nebo zadej měření v kartě Složení těla. Bez vážení nejde poznat, jestli deficit funguje."]);
  if (wk != null) {
    const pct = -wk / X.last.w * 100;
    if (pct > 1.1) ins.push(["bad", "Hubneš moc rychle", `${cz(-wk)} kg týdně je ${cz(pct)} % hmotnosti. Nad ~1 % týdně jde dolů i svalová hmota. Přidej 200–300 kcal hlavně ze sacharidů kolem tréninku.`]);
    else if (wk <= -X.rate * 0.7) ins.push(["good", "Hubnutí jde podle plánu", `${cz(-wk)} kg týdně. ${X.eta ? `Do cílového pásma dojdeš kolem ${fmtD(X.eta)}` : ""}`]);
    else if (wk < 0) ins.push(["warn", "Hubneš pomaleji než plán", `${cz(-wk)} kg týdně místo ${cz(X.rate)}. Zkontroluj porce a tekuté kalorie, případně uber 150 kcal denně ve dnech volna.`]);
    else ins.push(["bad", "Hmotnost neklesá", "Za poslední období váha neklesla. Uber ~200 kcal denně ve dnech volna a hlídej víkendy a tekuté kalorie. Kolísání o 1–2 kg kvůli vodě je normální, rozhoduje trend."]);
  }
  const bf = bs.filter(x => x.ffm && x.fatKg);
  if (bf.length >= 2) { const a = bf[0], b = bf[bf.length - 1]; { const df = b.fatKg - a.fatKg, dl = b.ffm - a.ffm; ins.push([dl < -1 && df > -1 ? "bad" : df < 0 && dl > -0.8 ? "good" : "warn", "Z čeho jde hmotnost dolů", `Od ${fmtD(a.date)}: tuk ${df > 0 ? "+" : ""}${cz(df)} kg, aktivní hmota ${dl > 0 ? "+" : ""}${cz(dl)} kg. ${dl < -1 ? "Ztrácíš i svaly, zvyš bílkoviny a nesnižuj posilovnu." : "Jde dolů hlavně tuk, přesně tak to má být."}`]); } }
  if (!ins.length) ins.push(["info", "Graf se bude plnit", "Po 2–3 týdnech pravidelného vážení tu uvidíš skutečné tempo hubnutí, trend a odhad, kdy dojdeš do cíle."]);
  $("#wIns").innerHTML = ins.map(([sev, t, d]) => `<div class="ins ${sev}"><div><h3>${t}</h3><p>${d}</p></div></div>`).join("");
  renderVo2(X);
}
const VO2CAT = [[0, "slabá"], [33, "podprůměrná"], [37, "průměrná"], [42, "dobrá"], [46, "výborná"], [52, "elitní"]];
const vo2cat = v => [...VO2CAT].reverse().find(c => v >= c[0])[1];
function renderVo2(X) {
  const hist = S.well.filter(w => w.vo2max).map(w => ({ date: w.date, v: w.vo2max }));
  const el = $("#vChart");
  if (!hist.length || !X) { el.innerHTML = `<p class="note">VO2max z Garminu zatím chybí. Měří se při venkovním běhu s tepem.</p>`; $("#vHead").innerHTML = ""; $("#vHist").innerHTML = ""; $("#vNote").textContent = ""; return; }
  const v0 = hist[hist.length - 1].v, w0 = X.last.w, T = X.T, wEnd = T ? T.lo : w0 - 10, R = RACE[S.profile.raceType] || RACE.olympic;
  const g = clamp(0.004 * Math.max(0, R.ctl - S.m.last.ctl), 0, 0.10);
  const onlyW = w => v0 * w0 / w, withT = w => onlyW(w) * (1 + g * clamp((w0 - w) / Math.max(1, w0 - wEnd), 0, 1));
  $("#vHead").innerHTML = `<div><small>Teď (Garmin)</small><b>${v0}</b><span>${vo2cat(v0)} · ${cz(w0)} kg</span></div><div><small>V cíli ${r0(wEnd)} kg</small><b>${r1(onlyW(wEnd)).toLocaleString("cs-CZ")}–${r1(withT(wEnd)).toLocaleString("cs-CZ")}</b><span>${vo2cat(onlyW(wEnd))} až ${vo2cat(withT(wEnd))}</span></div>`;
  const W = Math.max(260, el.clientWidth || 400), H = 200, m = { l: 34, r: 12, t: 12, b: 26 }, wMin = Math.min(wEnd, w0 - 1) - 2;
  const vmax = withT(wMin) + 1, vmin = Math.min(v0, ...hist.map(h => h.v)) - 2, tk = niceTicks(vmin, vmax, 4), lo = tk[0], hi = tk[tk.length - 1];
  const x = w => m.l + (w0 - w) / (w0 - wMin) * (W - m.l - m.r), y = v => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b);
  let svg = "";
  for (let i = 0; i < VO2CAT.length; i++) { const a = Math.max(lo, VO2CAT[i][0]), b = Math.min(hi, VO2CAT[i + 1]?.[0] ?? 99); if (b > a) svg += `<rect x="${m.l}" y="${y(b)}" width="${W - m.l - m.r}" height="${y(a) - y(b)}" fill="var(--${["bad", "warn", "muted", "info", "good", "good"][i]})" opacity="${i % 2 ? .06 : .1}"/><text class="ax" x="${W - m.r - 4}" y="${y(b) + 11}" text-anchor="end">${VO2CAT[i][1]}</text>`; }
  svg += tk.map(v => `<text class="ax" x="${m.l - 6}" y="${y(v) + 3.5}" text-anchor="end">${v}</text>`).join("");
  const steps = [...Array(21)].map((_, i) => w0 - (w0 - wMin) * i / 20);
  svg += `<path d="${pathOf(steps.map(w => [x(w), y(onlyW(w))]))}" fill="none" stroke="var(--accent)" stroke-width="2"/>`;
  svg += `<path d="${pathOf(steps.map(w => [x(w), y(withT(w))]))}" fill="none" stroke="var(--good)" stroke-width="2" stroke-dasharray="6 4"/>`;
  if (T) svg += `<rect x="${x(T.hi)}" y="${m.t}" width="${x(T.lo) - x(T.hi)}" height="${H - m.t - m.b}" fill="var(--good)" opacity=".1"/>`;
  svg += `<circle cx="${x(w0)}" cy="${y(v0)}" r="5" fill="var(--accent)"/><text class="ax" x="${x(w0) + 6}" y="${y(v0) - 7}" style="fill:var(--ink)">teď ${v0}</text>`;
  for (let w = Math.ceil(wMin); w <= Math.floor(w0); w += Math.max(2, Math.round((w0 - wMin) / 6))) svg += `<text class="ax" x="${x(w)}" y="${H - 8}" text-anchor="middle">${w} kg</text>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="VO2max podle hmotnosti">${svg}</svg>`;
  lineChart($("#vHist"), { data: S.m.days.slice(-120).map(d => ({ date: d.date, v: d.w?.vo2max })), H: 130, label: "Vývoj VO2max", title: "Vývoj VO2max (Garmin)", series: [{ key: "v", color: "accent", dots: true }], tip: d => `<div><span>VO2max</span><span>${d.v ?? "–"}</span></div>` });
  $("#vNote").innerHTML = `<span style="color:var(--accent)">Plná čára</span>: jen vliv hubnutí (stejná kondice, méně kil). <span style="color:var(--good)">Čárkovaná</span>: hubnutí + tréninkový pokrok k cílové kondici (+${r0(g * 100)} %). Každých −5 kg ≈ +${cz(onlyW(w0 - 5) - v0)} ml/kg/min. Odhad Garminu z běhu, orientační.`;
}


/* ---------------- Sleep ---------------- */
const HABITS = [["caffeine", "káva po 14:00", "neg"], ["alcohol", "alkohol", "neg"], ["screen", "mobil/TV v posteli", "neg"], ["lateMeal", "jídlo < 2 h před spaním", "neg"], ["lateTraining", "trénink < 3 h před spaním", "neg"], ["stress", "stres, hlava plná", "neg"],
  ["dark", "tma a chladno (18–19 °C)", "pos"], ["routine", "dodržel jsem rutinu", "pos"], ["relax", "čtení/dechy/strečink", "pos"], ["noPhone", "mobil mimo ložnici", "pos"]];
const DEF_ROUTINE = { bed: "22:30", wake: "06:30", steps: ["Poslední káva do 14:00", "Večeře nejpozději 2,5 h před spaním", "Hodinu před spaním ztlumit světla, mobil na nabíječku mimo ložnici", "Sprcha, 10 min strečinku nebo dechové cvičení", "V ložnici tma a 18–19 °C"] };
const hm = t => { const m = String(t || "").match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
const fmtHM = mins => { mins = ((Math.round(mins) % 1440) + 1440) % 1440; return pad(Math.floor(mins / 60)) + ":" + pad(mins % 60); };
const bedN = t => { const v = hm(t); return v == null ? null : v < 12 * 60 ? v + 1440 : v; };   // minutes after previous noon-ish, for averaging around midnight
const routine = () => ({ ...DEF_ROUTINE, ...(S.profile.sleepRoutine || {}) });
function sleepStats() {
  const R = routine(), tgtH = (() => { const b = hm(R.bed), w = hm(R.wake); return b != null && w != null ? ((w - b + 1440) % 1440) / 60 : 8; })();
  const n30 = S.m.days.slice(-30).filter(d => d.w?.sleep), n7 = n30.slice(-7), hrs = n30.map(d => d.w.sleep);
  const sc = n30.map(d => d.w.sleepScore).filter(Number.isFinite);
  const debt = n7.reduce((a, d) => a + Math.max(0, tgtH - d.w.sleep), 0);
  const logs = Object.values(S.sleeplog).filter(l => diffDays(l.date, TODAY) < 30).sort((a, b) => a.date.localeCompare(b.date));
  const beds = logs.map(l => bedN(l.bed)).filter(v => v != null), wakes = logs.map(l => hm(l.wake)).filter(v => v != null);
  return { R, tgtH, n30, n7, avg30: mean(hrs), avg7: mean(n7.map(d => d.w.sleep)), sd: sd(hrs), score: mean(sc), good: hrs.filter(h => h >= tgtH - 0.25).length / Math.max(1, hrs.length), debt, logs, bedAvg: beds.length ? mean(beds) : null, bedSd: beds.length >= 3 ? sd(beds) : null, wakeSd: wakes.length >= 3 ? sd(wakes) : null };
}
function renderSleep() {
  const X = sleepStats();
  if (!X.n30.length) { $("#slChart").innerHTML = `<p class="note">Zatím žádná data o spánku.</p>`; return; }
  $("#slRange").textContent = `cíl ${cz(X.tgtH)} h · spát ${X.R.bed}, vstávat ${X.R.wake}`;
  $("#slPill").innerHTML = `<span class="pill ${X.avg7 >= X.tgtH - 0.3 ? "good" : X.avg7 >= 7 ? "warn" : "bad"}">${X.avg7 >= X.tgtH - 0.3 ? "dost spánku" : X.avg7 >= 7 ? "trochu málo" : "málo spánku"}</span>`;
  $("#slHead").innerHTML = `<div><small data-tip="sleep">Průměr 7 nocí</small><b>${cz(X.avg7)} h</b><span>30 nocí ${cz(X.avg30)} h · cíl ${cz(X.tgtH)} h</span></div>
    <div><small data-tip="sleepDebt">Spánkový dluh</small><b>${cz(X.debt)} h</b><span>za 7 nocí proti cíli</span></div>
    <div><small data-tip="sleepCons">Pravidelnost</small><b>± ${r0(X.sd * 60)} min</b><span>${X.sd <= 0.6 ? "stabilní délka" : X.sd <= 1 ? "kolísá" : "hodně kolísá"}${X.bedSd != null ? ` · usínání ± ${r0(X.bedSd)} min` : ""}</span></div>
    <div><small>Skóre spánku</small><b>${X.score ? r0(X.score) : "–"}</b><span>${r0(X.good * 100)} % nocí splnilo cíl</span></div>`;
  // chart: 30 nights bars colored by score
  const el = $("#slChart"), d = X.n30, n = d.length, W = Math.max(300, el.clientWidth || 700), H = 200, m = { l: 30, r: 8, t: 10, b: 24 };
  const hi = Math.max(10, Math.ceil(Math.max(...d.map(x => x.w.sleep)) + 0.5)), lo = 4;
  const bw = (W - m.l - m.r) / n, y = v => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b);
  let svg = [4, 6, 8, 10].filter(v => v <= hi).map(v => `<line class="gridl" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${m.l - 6}" y="${y(v) + 3.5}" text-anchor="end">${v} h</text>`).join("");
  d.forEach((x, i) => { const s = x.w.sleepScore, c = s == null ? "muted" : s >= 80 ? "good" : s >= 60 ? "warn" : "bad", log = S.sleeplog[x.date];
    svg += `<rect x="${(m.l + i * bw + bw * .15).toFixed(1)}" y="${y(x.w.sleep).toFixed(1)}" width="${(bw * .7).toFixed(1)}" height="${(y(lo) - y(x.w.sleep)).toFixed(1)}" rx="2" fill="var(--${c})" opacity=".85"/>${log ? `<circle cx="${m.l + i * bw + bw / 2}" cy="${H - m.b + 6}" r="2.5" fill="var(--accent)"/>` : ""}`;
    if (i % Math.max(1, Math.ceil(40 / bw)) === (n - 1) % Math.max(1, Math.ceil(40 / bw))) svg += `<text class="ax" x="${m.l + i * bw + bw / 2}" y="${H - 4}" text-anchor="middle">${fmtD(x.date)}</text>`; });
  svg += `<line class="goal" x1="${m.l}" x2="${W - m.r}" y1="${y(X.tgtH)}" y2="${y(X.tgtH)}"/><line class="hoverline" y1="${m.t}" y2="${H - m.b}" style="display:none"/><rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Spánek posledních 30 nocí">${svg}</svg>`;
  attachHover(el, el.querySelector("svg"), n, i => m.l + i * bw + bw / 2, i => { const x = d[i], l = S.sleeplog[x.date]; return `<b>Noc na ${fmtDL(x.date)}</b><div><span>Spánek</span><span>${cz(x.w.sleep)} h</span></div><div><span>Skóre</span><span>${x.w.sleepScore ?? "–"}</span></div><div><span>HRV ráno</span><span>${x.w.hrv ?? "–"} ms</span></div>${l ? `<div><span>Usnul / vstal</span><span>${esc(l.bed)} / ${esc(l.wake)}</span></div>` : ""}`; }, m, H);
  // weekday pattern (night before this weekday morning)
  const dowArr = [...Array(7)].map(() => []); S.m.days.slice(-84).forEach(x => { if (x.w?.sleep) dowArr[dowMon(x.date)].push(x.w.sleep); });
  const avgs = dowArr.map(a => a.length ? mean(a) : null), mx = Math.max(...avgs.filter(Number.isFinite), X.tgtH);
  $("#slDow").innerHTML = `<div class="dow">${avgs.map((v, i) => `<div><b>${v ? cz(v) : "–"}</b><i style="height:${v ? v / mx * 90 : 0}%;${v && v < X.tgtH - 0.5 ? "background:var(--warn)" : ""}"></i><span>${DOW[i]}</span></div>`).join("")}</div>
    <p class="note">Ráno v daný den (noc předtím), posledních 12 týdnů.${(() => { const wd = mean(avgs.slice(0, 5).filter(Number.isFinite)), we = mean(avgs.slice(5).filter(Number.isFinite)); return we - wd > 0.5 ? ` O víkendu spíš o ${r0((we - wd) * 60)} min déle: přes týden si nejspíš nevyspíš dost.` : ""; })()}</p>`;
  // habits impact
  const rows = []; for (const [k, lab, kind] of HABITS) { const yes = [], no = []; for (const l of X.logs.concat(Object.values(S.sleeplog).filter(l => diffDays(l.date, TODAY) >= 30 && diffDays(l.date, TODAY) < 90))) { const w = S.well.find(w => w.date === l.date); if (!w?.sleep) continue; (l.habits?.includes(k) ? yes : no).push(w); }
    if (yes.length >= 3 && no.length >= 3) { const dh = mean(yes.map(w => w.sleep)) - mean(no.map(w => w.sleep)), dsc = mean(yes.map(w => w.sleepScore).filter(Number.isFinite)) - mean(no.map(w => w.sleepScore).filter(Number.isFinite)), dhrv = mean(yes.map(w => w.hrv).filter(Number.isFinite)) - mean(no.map(w => w.hrv).filter(Number.isFinite)); rows.push({ lab, kind, dh, dsc, dhrv, n: yes.length }); } }
  $("#slHabits").innerHTML = rows.length ? `<div class="cmp">${rows.sort((a, b) => Math.abs(b.dsc) - Math.abs(a.dsc)).map(r => `<div class="cmp-row" style="grid-template-columns:minmax(0,1.4fr) repeat(3,minmax(0,1fr))"><span>${esc(r.lab)} <span class="note">(${r.n}×)</span></span><em class="${(r.dsc > 0) ? "up" : "down"}">skóre ${r.dsc > 0 ? "+" : ""}${r0(r.dsc)}</em><em class="${r.dh > 0 ? "up" : "down"}">${r.dh > 0 ? "+" : ""}${r0(r.dh * 60)} min</em><em class="${r.dhrv > 0 ? "up" : "down"}">HRV ${r.dhrv > 0 ? "+" : ""}${r0(r.dhrv)}</em></div>`).join("")}</div>` : `<p class="note">Zapisuj si noci do deníku. Jakmile bude u některého zvyku aspoň 3× „ano“ a 3× „ne“, uvidíš tu, o kolik ti mění délku a skóre spánku i ranní HRV.</p>`;
  // log form & table
  const f = $("#slForm"); if (!f.dataset.init) { f.dataset.init = "1"; $("#sl_date").value = TODAY; $("#slChecks").innerHTML = HABITS.map(([k, lab, kind]) => `<label class="${kind}" for="h_${k}"><input type="checkbox" id="h_${k}" value="${k}">${lab}</label>`).join(""); fillSleepForm(TODAY); }
  const logs = Object.values(S.sleeplog).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
  $("#slLog").innerHTML = logs.length ? `<thead><tr><th>Ráno</th><th class="n">Spát</th><th class="n">Vstát</th><th class="n">Spánek</th><th class="n">Skóre</th><th>Večer</th></tr></thead><tbody>${logs.map(l => { const w = S.well.find(x => x.date === l.date); return `<tr><td>${fmtD(l.date)}</td><td class="n">${esc(l.bed)}</td><td class="n">${esc(l.wake)}</td><td class="n">${w?.sleep ? cz(w.sleep) + " h" : "–"}</td><td class="n">${w?.sleepScore ?? "–"}</td><td class="name note">${(l.habits || []).map(k => HABITS.find(h => h[0] === k)?.[1]).filter(Boolean).map(esc).join(", ") || "–"}</td></tr>`; }).join("")}</tbody>` : "";
  renderRoutine(X);
}
function fillSleepForm(date) { const l = S.sleeplog[date], R = routine(); $("#sl_bed").value = l?.bed || R.bed; $("#sl_wake").value = l?.wake || R.wake; $("#sl_note").value = l?.note || ""; HABITS.forEach(([k]) => { const c = document.getElementById("h_" + k); if (c) c.checked = !!l?.habits?.includes(k); }); }
async function saveSleepLog(l) {
  S.sleeplog = { ...S.sleeplog, [l.date]: l }; renderSleep();
  if (S.db) { try { await S.db.collection("sleeplog").doc(l.date).set(l); $("#slStatus").textContent = "Uloženo."; } catch (e) { $("#slStatus").textContent = "Uložení selhalo, zkus to znovu."; } }
  else { try { localStorage.setItem("tk_sleep", JSON.stringify(S.sleeplog)); } catch (e) {} $("#slStatus").textContent = "Uloženo v tomto prohlížeči."; }
}
function renderRoutine(X) {
  const R = X.R, f = $("#rtForm"); if (!f.dataset.dirty) { $("#rt_bed").value = R.bed; $("#rt_wake").value = R.wake; $("#rt_steps").value = (R.steps || []).join("\n"); }
  const b = hm(R.bed), today = S.plan?.days.find(d => d.date === TODAY), evening = today?.items.some(i => i.sport !== "other" && i.sport !== "strength" && i.key);
  const plan = [[b - 8 * 60, "Poslední kofein (káva, energy drink, cola)"], [b - 180, "Konec tréninku a velkého jídla. Lehčí večeře s bílkovinou a sacharidy."], [b - 60, "Ztlumit světla, mobil na nabíječku mimo ložnici, konec práce."], [b - 30, (R.steps || []).slice(-2).join(" · ") || "Sprcha, strečink nebo čtení"], [b, `Spát. Cíl ${cz(X.tgtH)} h, budík ${R.wake} i o víkendu (± 30 min).`]];
  $("#rtPlan").innerHTML = plan.map(([t, txt]) => `<li><b>${fmtHM(t)}</b><span>${esc(txt)}</span></li>`).join("") + (evening ? `<li><b>!</b><span>Dnes máš klíčový trénink. Pokud bude večer, dej po něm hlavně sacharidy a vlažnou sprchu, usneš líp.</span></li>` : "");
  const tips = [];
  if (X.avg7 < X.tgtH - 0.3) tips.push(["warn", "Posuň usínání o 15–20 minut dřív", `Za 7 nocí spíš průměrně ${cz(X.avg7)} h proti cíli ${cz(X.tgtH)} h. Nejjednodušší je jít spát o 15–20 min dřív každý týden, dokud nedosáhneš cíle. Vstávání neměň.`]);
  if (X.sd > 0.8) tips.push(["warn", "Délka spánku hodně kolísá", `Rozptyl ± ${r0(X.sd * 60)} min. Pevný čas vstávání (i o víkendu) je nejsilnější nástroj, jak spánek stabilizovat.`]);
  if (X.bedSd != null && X.bedSd > 45) tips.push(["warn", "Usínáš pokaždé jindy", `Čas usnutí kolísá o ± ${r0(X.bedSd)} min. Drž se ${R.bed} ± 30 min.`]);
  if (X.bedAvg != null && X.bedAvg - (bedN(R.bed) ?? X.bedAvg) > 30) tips.push(["info", "Chodíš spát později, než plánuješ", `Průměrně v ${fmtHM(X.bedAvg)} místo ${R.bed}. Nastav si na telefonu připomínku 60 min před spaním.`]);
  if (X.debt > 3) tips.push(["bad", "Spánkový dluh", `Za 7 nocí ti chybí ${cz(X.debt)} h. Při hubnutí a tréninku to zvyšuje hlad, zpomaluje regeneraci a snižuje HRV. Dnes jdi spát o 30–45 min dřív.`]);
  if (S.profile.cutRate >= 0.6 && X.avg7 < 7.5) tips.push(["info", "Spánek a hubnutí", "Při deficitu a krátkém spánku tělo bere víc ze svalů a máš větší chuť na sladké. 7,5 h a víc dělá hubnutí výrazně snazší."]);
  if (!Object.keys(S.sleeplog).length) tips.push(["info", "Začni deník", "Stačí 30 s ráno: kdy jsi šel spát, kdy vstal a co bylo večer. Po pár týdnech kokpit ukáže, co tvému spánku konkrétně škodí."]);
  if (!tips.length) tips.push(["good", "Spánek je v pořádku", `Průměr ${cz(X.avg7)} h a stabilní rytmus. Drž rutinu, hlavně čas vstávání.`]);
  $("#slTips").innerHTML = tips.map(([sev, t, d]) => `<div class="ins ${sev}"><div><h3>${t}</h3><p>${d}</p></div></div>`).join("");
}

/* ---------------- Tooltips (glossary) ---------------- */
const LABEL_TIP = { "Kondice CTL": "ctl", "Únava ATL": "atl", "Forma TSB": "tsb", "Objem 7 dní": "hours7", "HRV 7 dní": "hrv", "HRV": "hrv", "Klidový tep": "rhr", "Spánek 7 dní": "sleep", "Spánek": "sleep", "Body Battery": "bb", "Kroky 7 dní": "steps",
  "Plavání": "rSwim", "Kolo": "rBike", "Běh": "rRun", "Síla": "rStr", "Aerobní báze": "rBase", "Intenzita": "rInt", "Regenerace": "rReg", "Pravidelnost": "rCons", "Tep": "hrr", "Tep na kole": "hrr", "Kolo (výkon)": "ftp" };
const TK = l => LABEL_TIP[l] || "";
const cz = v => r1(v).toLocaleString("cs-CZ");
const GLOSS = {
  ready: { t: "Připravenost", d: "Souhrnné skóre 0–100 z ranní HRV, klidového tepu, spánku a formy (TSB). Říká, kolik zátěže tělo dnes snese.", dir: "up", r: "75+ = klíčový trénink · 55–75 = mírná zátěž · pod 55 = regenerace",
    now: m => { const v = m.last.ready ?? m.days[m.days.length - 2]?.ready; return v == null ? null : [`Dnes ${r0(v)}/100`, v >= 75 ? "good" : v >= 55 ? "warn" : "bad"]; } },
  ctl: { t: "Kondice (CTL)", d: "Chronic Training Load: průměrná denní tréninková zátěž (TSS) za posledních ~6 týdnů. Ukazuje, kolik tréninku tělo dlouhodobě unese.", dir: "up", dirText: "Vyšší = lepší kondice. Roste pomalu, prudký růst je riskantní.", r: "Sprint ~45–50 · olympijský ~60–70 · 70.3 ~80 · Ironman ~100. Bezpečný růst +3 až +7 za týden.",
    now: m => [`${r0(m.last.ctl)}, za týden ${m.ramp >= 0 ? "+" : ""}${cz(m.ramp)}`, m.ramp > 7 ? "bad" : m.ramp > 0.5 ? "good" : "warn"] },
  atl: { t: "Únava (ATL)", d: "Acute Training Load: průměrná zátěž za posledních 7 dní. Po těžkých dnech rychle roste, při odpočinku rychle klesá.", dir: "mid", dirText: "Sama o sobě není dobrá ani špatná. Sleduj ji vůči kondici (forma TSB a ACWR).", r: "Únava výrazně nad kondicí = přetěžuješ se.",
    now: m => [`${r0(m.last.atl)} (kondice ${r0(m.last.ctl)}, ACWR ${m.acwr.toFixed(2).replace(".", ",")})`, m.acwr > 1.5 ? "bad" : m.acwr > 1.3 ? "warn" : "good"] },
  tsb: { t: "Forma (TSB)", d: "Training Stress Balance = kondice − únava. Záporná znamená, že jsi unavený z tréninku, kladná, že jsi odpočatý.", dir: "mid", dirText: "Ideál záleží na fázi: v tréninku mírně záporná, před závodem kladná.", r: "pod −30 riziko přetížení · −30 až −10 produktivní trénink · −10 až +5 udržování · +5 až +25 čerstvý, ideální na závod · nad +25 ztráta kondice",
    now: m => { const v = m.last.tsb; return [`${v > 0 ? "+" : ""}${r0(v)}`, v < -30 ? "bad" : v > 25 ? "warn" : "good"]; } },
  acwr: { t: "ACWR", d: "Poměr akutní a chronické zátěže (únava ÷ kondice). Říká, jestli poslední týden nebyl na tvé tělo moc.", dir: "mid", r: "0,8–1,3 bezpečné · 1,3–1,5 zvýšené riziko · nad 1,5 vysoké riziko zranění" },
  tss: { t: "TSS – Training Stress Score", d: "Body zátěže tréninku podle délky a intenzity. 1 hodina na prahu = 100 TSS, hodina lehce v Z2 ≈ 40–50 TSS. U tebe se počítá z tepu (intervals.icu).", dir: "mid", dirText: "Víc TSS = větší tréninkový podnět, ale i větší únava.", r: "Lehký den do 50 · střední 50–100 · těžký 100–200 · závod 200+" },
  hours7: { t: "Objem za 7 dní", d: "Součet hodin tréninku za posledních 7 dní, šipka ukazuje změnu proti předchozímu týdnu. Cíl je z profilu.", dir: "mid", dirText: "Postupný růst je dobrý, skoky jsou riskantní.", r: "Zvyšuj nejvýš o 10 % týdně, každý 3.–4. týden uber o 30–40 %.",
    now: m => [`${cz(m.hours7)} h (předchozí týden ${cz(m.hoursPrev7)} h)`, m.hoursPrev7 > 1 && m.hours7 > m.hoursPrev7 * 1.3 ? "warn" : "good"] },
  hrv: { t: "HRV – variabilita srdečního tepu", d: "Kolísání intervalů mezi údery srdce, měřené v noci v milisekundách. Odráží stav nervového systému a regenerace. Srovnávej jen sám se sebou, ne s ostatními.", dir: "up", dirText: "Vyšší než tvůj normál = dobře zregenerováno. Pokles pod normál několik dní za sebou = únava, stres, alkohol nebo začínající nemoc.", r: "Normál = tvůj průměr za 60 dní ± směrodatná odchylka.",
    now: m => { const L = m.last; if (!L.hrv7 || !L.hrvBase) return null; return [`7 dní ${r0(L.hrv7)} ms, normál ${r0(L.hrvBase)} ± ${r0(L.hrvSd)} ms`, L.hrv7 < L.hrvBase - L.hrvSd ? "bad" : L.hrv7 < L.hrvBase - 0.5 * L.hrvSd ? "warn" : "good"]; } },
  hrvChart: { t: "Graf HRV", d: "Body jsou ranní hodnoty, čára je 7denní průměr, zelené pásmo je tvůj normál za 60 dní. Důležitý je trend čáry, jednotlivé dny hodně kolísají.", dir: "up", dirText: "Čára v pásmu nebo nad ním = dobře. Čára pod pásmem = uber zátěž." },
  rhr: { t: "Klidový tep", d: "Nejnižší tep v noci nebo ráno. S lepší kondicí dlouhodobě klesá.", dir: "down", dirText: "Nižší = lepší. Nárůst o 5 a víc tepů nad normál = únava, nemoc, alkohol nebo stres.", r: "Normál = tvůj průměr za 60 dní (čárkovaně v grafu).",
    now: m => m.rhr7 && m.last.rhrBase ? [`7 dní ${r0(m.rhr7)} tepů, normál ${r0(m.last.rhrBase)}`, m.rhr7 > m.last.rhrBase + 4 ? "warn" : "good"] : null },
  sleep: { t: "Spánek", d: "Délka spánku za noc. Ve spánku se tělo opravuje a ukládá tréninkové adaptace.", dir: "up", dirText: "Více = lepší (do ~9 h).", r: "Sportovci potřebují 7,5–9 h. Pod 7 h klesá výkon i regenerace.",
    now: m => m.sleep7 ? [`7 dní průměr ${cz(m.sleep7)} h`, m.sleep7 >= 7.5 ? "good" : m.sleep7 >= 7 ? "warn" : "bad"] : null },
  bb: { t: "Body Battery", d: "Garmin odhad energie 0–100 z HRV, stresu a spánku.", dir: "up", r: "Ráno 75+ = připraven · pod 50 = zvaž lehčí den" },
  steps: { t: "Kroky", d: "Průměrný počet kroků za den. Doplňková aktivita mimo trénink.", dir: "mid", dirText: "Hodně kroků je fajn, ale ve dnech těžkého tréninku nepotřebuješ extra chůzi.", r: "7–10 tisíc denně je zdravý základ." },
  pmc: { t: "Graf kondice, únavy a formy", d: "Performance Management Chart. Modrá = kondice (CTL), červená = únava (ATL), zelená = forma (TSB), šedé sloupce = denní zátěž (TSS). Najeď myší do grafu pro hodnoty konkrétního dne.", dir: "mid", dirText: "Cíl: modrá čára pomalu stoupá, zelená v tréninku mírně pod nulou a před závodem nad nulou." },
  weekly: { t: "Týdenní objem", d: "Hodiny tréninku v jednotlivých týdnech podle disciplín. Čárkovaná čára je tvůj cíl z profilu, poslední sloupec je rozběhnutý týden.", dir: "mid", dirText: "Ideál jsou postupně rostoucí schody a každý 3.–4. týden menší sloupec na odpočinek." },
  zones: { t: "Intenzita (tepové zóny)", d: "Kolik času trávíš v jednotlivých tepových zónách. Pravidlo 80/20 je pro velké objemy. Do 8 hodin týdně počítám s poměrem kolem 70/30: méně hodin, víc kvality.", dir: "mid", r: "Z1–2 ~70 % · Z3 10–20 % · Z4–5 10–20 %" },
  polarLow: { t: "Lehce (Z1–2)", d: "Aerobní základ: buduje vytrvalost, kapiláry a mitochondrie, přitom moc neunavuje.", dir: "up", dirText: "Kolem 70 % je při tvém objemu ideál.", now: m => [`${r0(m.polar.low * 100)} %`, m.polar.low >= .55 && m.polar.low <= .82 ? "good" : "warn"] },
  polarMid: { t: "Tempo (Z3)", d: "Svižné tempo pod prahem, blízko tomu, co poběžíš v závodě. Při malém objemu má v tréninku místo.", dir: "mid", dirText: "Dobré je 10–20 %. Nad 30 % už ubírá sílu na intervaly.", now: m => [`${r0(m.polar.mid * 100)} %`, m.polar.mid <= .25 ? "good" : m.polar.mid <= .35 ? "warn" : "bad"] },
  polarHigh: { t: "Těžce (Z4–5)", d: "Intervaly na prahu a nad ním. Zvyšují rychlost a VO2max, ale hodně unavují.", dir: "mid", dirText: "Ideál 10–20 %. Méně = chybí rychlost, víc = riziko přetížení.", now: m => [`${r0(m.polar.high * 100)} %`, m.polar.high >= .05 && m.polar.high <= .22 ? "good" : "warn"] },
  z1: { t: "Z1 Regenerace", d: "Velmi lehce: rozjetí, vyjetí, regenerační tréninky. Prokrvení bez únavy.", dir: "mid" },
  z2: { t: "Z2 Aerobní", d: "Základ vytrvalosti. Zvládneš mluvit v celých větách. Tady má být většina tréninku.", dir: "mid" },
  z3: { t: "Z3 Tempo", d: "Svižně, mluvíš jen krátké věty. Užitečné pro závodní tempo delších tratí, ale nemá to být výchozí tempo každého tréninku.", dir: "mid" },
  z4: { t: "Z4 Práh", d: "Kolem anaerobního prahu, udržíš to cca 20–60 min. Intervaly zvyšují prahovou rychlost.", dir: "mid" },
  z5: { t: "Z5 VO2max", d: "Velmi těžce, jen krátké intervaly 2–5 min. Zvyšuje maximální aerobní výkon.", dir: "mid" },
  radar: { t: "Radar schopností", d: "8 oblastí na škále 0–100. Plná plocha = posledních 28 dní, čárkovaně = předchozích 28 dní. Číslo vpravo je změna.", dir: "up", dirText: "Větší a vyrovnanější plocha = lepší připravenost. Najeď na jednotlivé osy." },
  rSwim: { t: "Plavání (radar)", d: "Výkonnost v plavání na tvůj závod: 65 % tvůj čas proti typickému amatérovi (olympijský ~32 min), 35 % jestli zvládáš závodní vzdálenost (nejdelší plavání za 4 měsíce). Neměří, kolik plaveš.", dir: "up", r: "100 = čas na úrovni typického amatéra a vzdálenost s rezervou", now: () => { const a = abilityScores(TODAY)[0]; return a.cur ? [`${a.score}/100 · čas ${fmtT(a.cur)} vs ~${fmtT(a.bench)} · nejdelší ${cz(a.longest)} km`, a.score >= 85 ? "good" : "warn"] : null; } },
  rBike: { t: "Kolo (radar)", d: "Výkonnost na kole na tvůj závod: 65 % tvůj čas proti typickému amatérovi (olympijský 40 km ~1:20), 35 % nejdelší jízda za 4 měsíce vůči závodní vzdálenosti.", dir: "up", r: "100 = čas na úrovni typického amatéra a vzdálenost s rezervou", now: () => { const a = abilityScores(TODAY)[1]; return a.cur ? [`${a.score}/100 · čas ${fmtT(a.cur)} vs ~${fmtT(a.bench)}`, a.score >= 85 ? "good" : "warn"] : null; } },
  rRun: { t: "Běh (radar)", d: "Výkonnost v běhu po kole: 65 % tvůj čas proti typickému amatérovi (olympijský 10 km po kole ~55 min), 35 % nejdelší běh za 4 měsíce vůči závodní vzdálenosti.", dir: "up", r: "100 = čas na úrovni typického amatéra a vzdálenost s rezervou", now: () => { const a = abilityScores(TODAY)[2]; return a.cur ? [`${a.score}/100 · čas ${fmtT(a.cur)} vs ~${fmtT(a.bench)}`, a.score >= 85 ? "good" : "warn"] : null; } },
  rStr: { t: "Síla (radar)", d: "Kolikrát týdně chodíš do posilovny vůči cíli z profilu.", dir: "up", r: "100 = plníš cíl" },
  rBase: { t: "Aerobní báze (radar)", d: "Hodiny v Z1–2 za 28 dní vůči 80 % tvého týdenního cíle.", dir: "up" },
  rInt: { t: "Intenzita (radar)", d: "Minuty v Z4–5 týdně vůči doporučeným ~75 minutám.", dir: "up", dirText: "Vyšší = víc rychlostního tréninku. Nízké skóre = chybí intervaly." },
  rReg: { t: "Regenerace (radar)", d: "Průměrná denní připravenost za 28 dní (HRV, klidový tep, spánek, forma).", dir: "up" },
  rCons: { t: "Pravidelnost (radar)", d: "Kolik dní trénuješ a kolik týdnů splníš aspoň 75 % cíle hodin.", dir: "up" },
  heat: { t: "Pravidelnost", d: "Každý čtvereček je jeden den, sytost barvy = zátěž (TSS). Sloupec = týden od pondělí do neděle.", dir: "mid", dirText: "Ideál je pravidelný vzor s 1–2 dny volna týdně, žádné dlouhé mezery." },
  ef: { t: "Aerobní efektivita běhu", d: "Kolik metrů uběhneš na jeden úder srdce (rychlost ÷ tep). Když se zlepšuje aerobní kondice, běžíš při stejném tepu rychleji.", dir: "up", dirText: "Vyšší = lepší. Ovlivňuje ji i teplo, kopce a únava, sleduj trend čáry." },
  vo2max: { t: "VO2max", d: "Maximální spotřeba kyslíku (ml/kg/min), odhad Garminu. Strop aerobního výkonu.", dir: "up" },
  hrr: { t: "Zóny z tepové rezervy", d: "Rezerva je maximální tep minus klidový. Z2 začíná na 60 %, Z3 na 70 %, Z4 na 80 % a Z5 na 90 % rezervy. Stejně si to nastav v Garminu (% HRR). Maximum je odhad, klidový tep uprav v profilu.", dir: "mid" },
  lthr: { t: "Prahový tep (LTHR)", d: "Tep, který udržíš asi hodinu na maximum. Slouží pro závodní a prahové úsilí, zóny se z něj nepočítají. Nejpřesnější je ho změřit testem: 30 min běhu naplno, průměr posledních 20 min.", dir: "mid" },
  runPace: { t: "Běžecké tempo", d: "Zóny z prahového tempa (tempo, které udržíš asi hodinu). Pokud je v profilu nepřesné, budou nepřesné i tempa v plánu.", dir: "mid" },
  css: { t: "Plavání – CSS", d: "Critical Swim Speed: tempo na 100 m, které udržíš dlouho. Test: 400 m a 200 m naplno, CSS = (čas 400 − čas 200) ÷ 2.", dir: "mid" },
  ftp: { t: "Výkon – FTP", d: "Functional Threshold Power: výkon ve wattech udržitelný asi hodinu. Watty se dají použít jen s wattmetrem nebo chytrým trenažérem.", dir: "mid" },
  proj: { t: "Projekce kondice na závod", d: "Odhad tvé kondice (CTL) v den závodu, pokud budeš trénovat jako posledních 28 dní a před závodem odladíš.", dir: "up", dirText: "Projekce kolem cíle nebo nad ním = na závod budeš připraven." },
  phase: { t: "Fáze přípravy", d: "Základ = objem v Z2 a technika · Rozvoj = víc tempa a prahových intervalů · Vrchol = závodní specifika · Ladění = méně objemu, krátké intenzity, odpočinek před závodem.", dir: "mid" },
  recovery: { t: "Odlehčovací týden", d: "Každý 4. týden se objem sníží o ~35 %. Tělo si zátěž vstřebá a kondice pak roste rychleji.", dir: "mid" },
  key: { t: "Klíčový trénink", d: "Nejdůležitější tréninky týdne s vyšší intenzitou. Dělej je odpočatý, ostatní tréninky se jim přizpůsobují.", dir: "mid" },
  plan: { t: "Plán na týden", d: "Automatický plán podle fáze přípravy, tvého objemu za poslední 4 týdny (+ max. 10 %), slabin z radaru a cíle posilovny. Klikni na trénink pro detail. Fajfka = co jsi opravdu odtrénoval.", dir: "mid" },
  todayWo: { t: "Dnešní trénink", d: "Konkrétní struktura z plánu s tvými zónami. Při nízké připravenosti kokpit navrhne lehčí náhradu.", dir: "mid" },
  nutri: { t: "Výživa dnes", d: "Orientační denní příjem podle délky tréninku: sacharidy 3–8 g/kg, bílkoviny 1,6–2 g/kg, pití ~35 ml/kg + 0,6 l na hodinu tréninku.", dir: "mid" },
  zonesTable: { t: "Tréninkové zóny", d: "Tvoje konkrétní hodnoty pro každou zónu podle profilu. Podle nich se řídí všechny tréninky v plánu.", dir: "mid" },
  factors: { t: "Co ovlivňuje regeneraci", d: "Porovnání ranní HRV a klidového tepu ve dnech po různých situacích, z tvých vlastních dat. Číslo v závorce = počet dní ve srovnání.", dir: "up", dirText: "Zelený rozdíl = skupina A ti pomáhá k lepší regeneraci." },
  records: { t: "Osobní maxima", d: "Nejlepší hodnoty za celé období v kokpitu.", dir: "up" },
  body: { t: "Složení těla", d: "Měření bioimpedancí (chytrá váha, InBody). Absolutní čísla mají odchylku několik procent, nejcennější je trend při měření za stejných podmínek: ráno, nalačno, po toaletě, ve stejný den v týdnu.", dir: "mid" },
  b_weight: { t: "Hmotnost", d: "Celková hmotnost. Pro triatlon je důležitější, z čeho se skládá, než samotné číslo.", dir: "mid", dirText: "Pokles z tuku = lepší. Pokles ze svalů = špatně." },
  b_fatPct: { t: "Tělesný tuk (%)", d: "Podíl tuku na hmotnosti. Hlavní ukazatel pro výkon v běhu a do kopce.", dir: "down", r: "Triatlonisté amatéři muži 12–20 %, zdravé rozmezí 10–20 %." },
  b_fatKg: { t: "Tuk (kg)", d: "Hmotnost tuku. Na tom, kolik kg tuku zhubneš, záleží víc než na celkové hmotnosti.", dir: "down" },
  b_ffm: { t: "Aktivní hmota (bez tuku)", d: "Fat-free mass: svaly, kosti, orgány a voda. Z ní se počítá cílová hmotnost a bílkoviny.", dir: "up", dirText: "Vyšší = víc svalů a síly. Při hubnutí ji chceš udržet." },
  b_visceral: { t: "Viscerální tuk", d: "Tuk uložený kolem vnitřních orgánů. Zdravotně nejrizikovější, ale při aerobním tréninku a mírném deficitu mizí nejrychleji.", dir: "down", r: "Norma 1–9." },
  b_skmPct: { t: "Kosterní svalstvo", d: "Podíl svalů, které ovládáš (pohyb). Při vysokém tuku vychází procento nízko, i když svalů máš v kilogramech hodně.", dir: "up" },
  b_musclePct: { t: "Svaly (%)", d: "Celková svalová hmota včetně hladkého svalstva jako podíl hmotnosti.", dir: "up" },
  b_waterPct: { t: "Voda v těle", d: "Podíl vody. Ovlivňuje ho pitný režim a čas měření, proto měř vždy za stejných podmínek.", dir: "up", r: "Norma 54–69 %." },
  b_proteinPct: { t: "Bílkoviny", d: "Podíl bílkovin v těle.", dir: "mid" },
  b_mineralPct: { t: "Minerály", d: "Podíl minerálů (hlavně kosti).", dir: "mid" },
  b_subcutKg: { t: "Podkožní tuk", d: "Tuk pod kůží, většina tělesného tuku.", dir: "down" },
  b_bmi: { t: "BMI", d: "Hmotnost ÷ výška². U svalnatých sportovců zkresluje, protože nerozlišuje svaly a tuk. Sleduj spíš procento tuku.", dir: "mid" },
  b_bmr: { t: "Bazální metabolismus", d: "Kolik energie tělo spálí v úplném klidu za den. Základ pro výpočet denního příjmu.", dir: "mid" },
  kcal: { t: "Denní energie", d: "Bazální metabolismus × 1,3 (běžný den) + opatrný odhad výdeje tréninku − deficit podle zvoleného tempa hubnutí. Deficit je plný ve dnech volna, 80 % v běžné tréninkové dny a jen čtvrtinový při klíčových a dlouhých trénincích. Když je semafor červený, deficit není žádný. Nikdy neklesne pod bazální metabolismus.", dir: "mid" },
  cut: { t: "Tempo hubnutí", d: "1 kg tuku ≈ 7 700 kcal. 0,8 kg týdně ≈ deficit 880 kcal denně. Bezpečné maximum pro sportovce je ~1 % hmotnosti týdně; rychleji už ztrácíš hlavně svaly a výkon.", dir: "mid", r: "Při rychlém tempu: bílkoviny 2,2–2,6 g/kg aktivní hmoty, 2× posilovna, sleduj HRV a spánek. Když připravenost klesne, kokpit deficit ten den sám sníží." },
  wtrend: { t: "Vývoj hmotnosti", d: "Body jsou vážení (váha i Garmin). Zelená čárkovaná je plán podle zvoleného tempa hubnutí, šedá tečkovaná skutečný trend z tvých vážení, zelené pásmo je cílová hmotnost pro 18–20 % tuku. Denní výkyvy o 1–2 kg jsou voda, rozhoduje trend.", dir: "down", dirText: "Trend pod plánem nebo na něm = dobře. Nad ~1 % hmotnosti týdně = moc rychle." },
  vo2w: { t: "VO2max a hubnutí", d: "VO2max je kyslík na kilogram hmotnosti (ml/kg/min). Když zhubneš a srdce a svaly zvládnou stejně kyslíku, VO2max vzroste úměrně úbytku kil. Trénink k tomu přidá zlepšení samotné kondice.", dir: "up", r: "Muži 20–29 let: 37–42 průměr, 42–46 dobrá, 46–52 výborná, nad 52 elitní." },
  sleepA: { t: "Analýza spánku", d: "Sloupce = délka spánku každou noc, barva = skóre spánku z Garminu. Čára = tvůj cíl z rutiny. Tečka pod sloupcem = noc zapsaná v deníku. Najetím uvidíš i ranní HRV.", dir: "up", r: "Sportovci 7,5–9 h. Při hubnutí a tréninku je spánek nejlevnější regenerace." },
  sleepDebt: { t: "Spánkový dluh", d: "Kolik hodin ti za posledních 7 nocí chybělo do cílové délky spánku. Noci s víc spánkem dluh nesmazávají.", dir: "down", r: "Do 2 h v pohodě · 2–4 h znát na regeneraci · nad 4 h zpomal trénink a jdi spát dřív." },
  sleepCons: { t: "Pravidelnost spánku", d: "Jak moc kolísá délka spánku (a čas usnutí, když vedeš deník). Pravidelný rytmus zlepšuje kvalitu spánku i HRV víc než občasné dospávání.", dir: "down", r: "Do ± 30–40 min je ideál." },
  sleepDow: { t: "Spánek podle dne", d: "Průměrná délka spánku podle dne, kdy ses probudil. Oranžově dny, kdy spíš o 30+ min méně než cíl.", dir: "up" },
  sleepLog: { t: "Spánkový deník", d: "Zapiš, kdy jsi šel spát a vstal a co bylo večer. Délku a skóre spánku doplní hodinky. Po pár týdnech kokpit spočítá, co ti spánek zhoršuje a co pomáhá. Můžeš to říct i Jarvisovi a zapíše to sám.", dir: "mid" },
  sleepRoutine: { t: "Spánková rutina", d: "Cílový čas spaní a vstávání a večerní kroky. Z nich se počítá cíl délky spánku a plán večera (kdy kofein, jídlo, světla). Nejdůležitější je stejný čas vstávání každý den.", dir: "mid" },
  road: { t: "Cesta k závodu", d: "Modrá čára je tvoje kondice (CTL) za posledních 6 měsíců. Zelená čárkovaná je plán: rovnoměrný růst od začátku přípravy až k cílové úrovni před laděním. Šedá tečkovaná ukazuje, kam dojdeš, když budeš trénovat stejně jako posledních 28 dní. Oranžová čára je cílová kondice pro tvůj závod.", dir: "up", dirText: "Modrá na zelené nebo nad ní = jsi v plánu. Pod ní = přidej objem, ale max. o 10 % týdně." },
  roadPlan: { t: "Plán k cíli", d: "Rovnoměrný růst kondice od začátku přípravy až k cílové úrovni v den, kdy začíná ladění. Pak kondice mírně klesne a forma vyroste.", dir: "mid" },
  roadProj: { t: "Když budeš trénovat jako teď", d: "Projekce kondice, pokud zůstane tvoje průměrná zátěž z posledních 28 dní stejná až do závodu.", dir: "up" },
  ramp: { t: "Tempo růstu kondice", d: "O kolik musí kondice (CTL) růst každý týden, abys cíl stihl. Bezpečně +3 až +5, nad +7 hrozí přetížení a zranění.", dir: "mid" },
  shin: { t: "Bolest holení a lýtek", d: "0 = žádná, 10 = nejhorší. Při 3 běhej jen v klidu, od 4 výš dnes neběhej. Když bolí i v noci nebo v klidu, neběhej a nech se vyšetřit. Zapisuje se do kokpitu i trenérovi.", dir: "down" },
  rpe: { t: "Náročnost (RPE 1–10)", d: "Jak těžký trénink subjektivně byl: 1 = velmi lehce, 5 = středně, 7 = těžce, 10 = maximum. Kde tep nefunguje (posilovna, trenažér, plavání), počítá se zátěž podle RPE. Hodnota z Garminu se použije sama, tvoje hodnocení má přednost.", dir: "mid", r: "Zátěž = délka × intenzita podle RPE. Hodina na RPE 7 ≈ 75 TSS, na RPE 4 ≈ 45 TSS." },
  wOwn: { t: "Výkon na kole (W)", d: "Průměrné watty z trenažéru nebo aplikace. Když je zadáš, zátěž se spočítá z výkonu vůči FTP v profilu, což je nejpřesnější.", dir: "mid", r: "Hlídej, aby FTP v profilu odpovídalo wattům, jinak vyjde zátěž přehnaná." },
  load: { t: "Zátěž (TSS) a její zdroj", d: "Štítek říká, z čeho je zátěž spočítaná: W = watty, RPE = tvoje hodnocení, RPE Garmin = hodnocení z hodinek, TEP = tepová frekvence, ODHAD = posilovna bez hodnocení (RPE 6).", dir: "mid", dirText: "Nejpřesnější je W, pak RPE. Tep na trenažéru a v posilovně zátěž podhodnocuje." },
  potential: { t: "Závodní potenciál", d: "Realistický čas v den závodu, když budeš do té doby pravidelně trénovat podle plánu. Vychází z tvých současných časů a běžného zlepšení amatérů (plavání 4–8 %, kolo 7–14 %, běh 8–15 % za ~9 měsíců).", dir: "down", dirText: "Nižší čas = lepší." },
  potData: { t: "Odhad z dat Garmin", d: "Čas spočítaný z tvých nejlepších venkovních výkonů za 6 měsíců: tempo v bazénu +4 % na open water, nejrychlejší jízda +6 % na závodní úsilí, nejlepší běh přepočtený na závodní vzdálenost (Riegelův vzorec) +7 % po kole.", dir: "down" },
  sev: { t: "Závažnost postřehu", d: "Riziko = řeš hned · Pozor = sleduj a uprav · Info = tip · V pořádku = drž to tak.", dir: "mid" }
};
const DIR = { up: ["up", "▲", "Vyšší = lepší"], down: ["down", "▼", "Nižší = lepší"], mid: ["mid", "◆", "Záleží na rozsahu"] };
function tipHTML(el) {
  const g = GLOSS[el.dataset.tip]; if (!g) return "";
  const d = DIR[g.dir || "mid"], now = g.now && S.m ? (() => { try { return g.now(S.m); } catch (e) { return null; } })() : null;
  return `<b class="t">${g.t}</b><p>${g.d}</p><div class="dir ${d[0]}"><span>${d[1]}</span><span>${g.dirText || d[2]}</span></div>${g.r ? `<div class="rng">${g.r}</div>` : ""}${el.dataset.extra ? `<div class="now">${esc(el.dataset.extra)}</div>` : ""}${now ? `<div class="now ${now[1]}">Teď: ${esc(now[0])}</div>` : ""}`;
}
function initTips() {
  const tip = document.createElement("div"); tip.id = "gtip"; tip.hidden = true; tip.setAttribute("role", "tooltip"); document.body.appendChild(tip);
  let cur = null, shownAt = 0;
  const place = () => {
    if (!cur) return; const el = cur;
    const r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight, vw = innerWidth, vh = innerHeight;
    let x = clamp(r.left + r.width / 2 - tw / 2, 12, vw - tw - 12), y = r.bottom + 8;
    if (y + th > vh - 8) y = Math.max(8, r.top - th - 8);
    tip.style.left = x + "px"; tip.style.top = y + "px";
    if (r.bottom < 0 || r.top > vh) hide();
  };
  const show = el => { const html = tipHTML(el); if (!html) return; cur = el; shownAt = Date.now(); tip.innerHTML = html; tip.hidden = false; place(); };
  const hide = () => { tip.hidden = true; cur = null; };
  const find = e => e.target.closest?.('[data-tip]:not([data-tip=""])');
  document.addEventListener("pointerover", e => { if (e.pointerType !== "mouse") return; const el = find(e); if (el && el !== cur) show(el); else if (!el && cur) hide(); });
  document.addEventListener("focusin", e => { const el = find(e); if (el) show(el); });
  document.addEventListener("focusout", hide);
  document.addEventListener("click", e => { const el = find(e); if (el) { if (el.closest("summary,button")) return; if (el === cur && Date.now() - shownAt > 500) hide(); else if (el !== cur) show(el); } else hide(); });
  addEventListener("scroll", () => { if (cur) requestAnimationFrame(place); }, { passive: true, capture: true });
  document.addEventListener("keydown", e => { if (e.key === "Escape") hide(); });
}
function decorateTips() { document.querySelectorAll('[data-tip]:not([data-tip=""]):not([tabindex])').forEach(el => { el.tabIndex = 0; }); }

/* ---------------- Boot ---------------- */
function initUI() {
  $("#rangeSeg").querySelectorAll("button").forEach(b => b.classList.toggle("on", +b.dataset.r === S.range));
  $("#rangeSeg").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; S.range = +b.dataset.r; try { localStorage.setItem("tk_range", S.range); } catch (err) {} $("#rangeSeg").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); drawPMC(); });
  $("#moreActs").addEventListener("click", () => { S.actsShown += 20; renderActs(); });
  $("#acts").addEventListener("change", e => { const t = e.target; if (!t.dataset.id) return; if (t.classList.contains("rpe")) setOverride(t.dataset.id, { rpe: Number(t.value) || 0 }); if (t.classList.contains("watt")) setOverride(t.dataset.id, { w: clamp(Number(t.value) || 0, 0, 800) }); });
  $("#aiPlanBtn").addEventListener("click", makeAiPlan);
  $("#sl_date").addEventListener("change", e => fillSleepForm(e.target.value));
  $("#slForm").addEventListener("submit", e => { e.preventDefault(); const l = { date: $("#sl_date").value, bed: $("#sl_bed").value, wake: $("#sl_wake").value, habits: HABITS.map(h => h[0]).filter(k => document.getElementById("h_" + k)?.checked), note: $("#sl_note").value.trim().slice(0, 140) }; if (!l.date || !l.bed || !l.wake) { $("#slStatus").textContent = "Vyplň datum a oba časy."; return; } saveSleepLog(l); });
  $("#rtForm").addEventListener("input", () => { $("#rtForm").dataset.dirty = "1"; });
  $("#rtForm").addEventListener("submit", async e => { e.preventDefault(); const r = { bed: $("#rt_bed").value || DEF_ROUTINE.bed, wake: $("#rt_wake").value || DEF_ROUTINE.wake, steps: $("#rt_steps").value.split("\n").map(x => x.trim()).filter(Boolean).slice(0, 12) }; S.profile = { ...S.profile, sleepRoutine: r }; delete $("#rtForm").dataset.dirty; render();
    if (S.db) { try { await S.db.doc("athlete/profile").set(S.profile); } catch (err) {} } else { try { localStorage.setItem("tk_profile", JSON.stringify(S.profile)); } catch (err) {} } });
  $("#slAsk").addEventListener("click", () => { openJarvis(); ask("Rozeber můj spánek: data z hodinek, spánkový deník a moji rutinu. Co mi nejvíc škodí, jak upravit rutinu a večer v tréninkové dny, a dej mi 3 konkrétní kroky na příští týden.", "Vylepšit spánek"); });
  $("#cutRate").addEventListener("change", async e => { S.profile = { ...S.profile, cutRate: Number(e.target.value) }; render(); if (S.db) { try { await S.db.doc("athlete/profile").set(S.profile); } catch (err) {} } else { try { localStorage.setItem("tk_profile", JSON.stringify(S.profile)); } catch (err) {} } });
  $("#bodyForm").addEventListener("submit", e => { e.preventDefault(); const f = e.target, m = { date: f.elements.date.value, source: "zadáno ručně" };
    for (const k of ["weight", "fatPct", "ffm", "skmPct", "musclePct", "waterPct", "visceral", "bmr"]) { const v = num(f.elements[k].value); if (Number.isFinite(v)) m[k] = v; }
    if (!m.date || !m.weight) { $("#bodyStatus").textContent = "Vyplň aspoň datum a hmotnost."; return; }
    if (m.fatPct && !m.ffm) m.ffm = r1(m.weight * (1 - m.fatPct / 100)); if (m.fatPct) m.fatKg = r1(m.weight * m.fatPct / 100);
    saveBody(m); f.reset(); });
  $("#bodyAsk").addEventListener("click", () => { openJarvis(); ask("Rozeber moje složení těla z chytré váhy ve vztahu k triatlonu: cílová hmotnost a % tuku, jak rychle hubnout bez ztráty výkonu, jídelníček na typický tréninkový den a co upravit v posilovně podle segmentové analýzy."); });
  $("#potForm").addEventListener("input", () => { $("#potForm").dataset.dirty = "1"; });
  $("#potForm").addEventListener("submit", async e => { e.preventDefault(); const f = e.target; S.profile = { ...S.profile, pSwim: f.elements.pSwim.value.trim(), pBike: f.elements.pBike.value.trim(), pRun: f.elements.pRun.value.trim(), prSwimKm: f.elements.prSwimKm.value.trim(), prRideKm: f.elements.prRideKm.value.trim(), prRun10: f.elements.prRun10.value.trim() }; delete f.dataset.dirty; render();
    if (S.db) { try { await S.db.doc("athlete/profile").set(S.profile); } catch (err) {} } else { try { localStorage.setItem("tk_profile", JSON.stringify(S.profile)); } catch (err) {} } });
  $("#potAsk").addEventListener("click", () => { openJarvis(); ask("Rozeber můj závodní potenciál na můj cílový závod: odhad času z dat a mých časů, kde mám největší rezervy a konkrétní plán, jak se do dne závodu zlepšit v každé disciplíně. Zohledni, že na trenažéru nemám funkční wattmetr a tep tam je nízký."); });
  $("#woAsk").addEventListener("click", () => { const day = S.plan?.days.find(d => d.date === TODAY), t = day?.items.map(i => i.title).join(" + ") || "volno"; openJarvis(); ask(`Dnes mám v plánu: ${t}. Uprav mi to podle mé aktuální připravenosti, napiš přesnou strukturu s mými zónami a co jíst před a po.`); });
  $("#fileIn").addEventListener("change", e => { if (e.target.files.length) handleFiles([...e.target.files]); e.target.value = ""; });
  const dz = $("#drop");
  dz.addEventListener("dragover", e => { e.preventDefault(); dz.classList.add("over"); });
  dz.addEventListener("dragleave", () => dz.classList.remove("over"));
  dz.addEventListener("drop", e => { e.preventDefault(); dz.classList.remove("over"); const f = [...(e.dataTransfer?.files || [])]; if (f.length) handleFiles(f); });
}
function loadLocal() { try { S.sleeplog = JSON.parse(localStorage.getItem("tk_sleep") || "{}") || {}; S.memory = JSON.parse(localStorage.getItem("tk_mem") || "[]") || []; S.checkins = JSON.parse(localStorage.getItem("tk_ci") || "{}") || {}; S.ovr = JSON.parse(localStorage.getItem("tk_ovr") || "{}") || {}; S.body = JSON.parse(localStorage.getItem("tk_body") || "[]") || []; const p = JSON.parse(localStorage.getItem("tk_profile") || "null"); if (p) S.profile = { ...DEFAULT_PROFILE, ...p }; S.userActs = JSON.parse(localStorage.getItem("tk_acts") || "[]"); S.userWell = JSON.parse(localStorage.getItem("tk_well") || "[]"); } catch (e) {} }
async function initDB() {
  if (!window.claude?.use) return;
  const db = await window.claude.use("db").catch(() => null); if (!db) return;
  S.db = db; let got = { a: false, w: false };
  const timer = setTimeout(() => { if (!got.a) $("#importStatus").textContent = "Uložená data se zatím nepodařilo načíst. Zobrazuji, co je k dispozici."; }, 10000);
  db.doc("coach/memory").onSnapshot(s => { const d = s.exists ? s.data() : null; S.memory = Array.isArray(d?.notes) ? d.notes.filter(n => n && typeof n.t === "string") : []; renderMemory(); }, () => {});
  db.collection("checkin").onSnapshot(snap => { const o = {}; snap.docs.forEach(d => { const c = d.data(); if (c?.date) o[c.date] = c; }); S.checkins = o; if (!$("#checkin").dataset.edit) renderCheckin(); applyData(); }, () => {});
  db.doc("coach/chat").get().then(s => { const d = s.exists ? s.data() : null; if (!Array.isArray(d?.msgs) || !d.msgs.length || chat.length) return; $("#msgs").innerHTML = ""; for (const m of d.msgs) { const role = m.r === "u" ? "user" : "assistant", t = String(m.t || ""); chat.push({ role, content: t }); addMsg(role === "user" ? "me" : "ai", role === "user" ? (t.length > 300 ? t.slice(0, 300) + "…" : t) : md(t)); } addMsg("ai", `<p class="note">Pokračujeme v rozhovoru.</p>`); }).catch(() => {});
  db.collection("sleeplog").onSnapshot(snap => { const o = {}; snap.docs.forEach(d => { const l = d.data(); if (l?.date) o[l.date] = l; }); S.sleeplog = o; if (S.m) renderSleep(); }, () => {});
  db.collection("body").onSnapshot(snap => { S.body = snap.docs.map(d => d.data()).filter(b => b && b.date && b.weight).sort((a, b) => a.date.localeCompare(b.date)); applyData(); }, () => {});
  db.doc("overrides/activities").onSnapshot(s => { const d = s.exists ? s.data() : null; S.ovr = d && d.items && typeof d.items === "object" ? d.items : {}; applyData(); }, () => {});
  db.doc("coach/plan").onSnapshot(s => { const d = s.exists ? s.data() : null; S.aiPlan = d && Array.isArray(d.days) && d.mon ? d : null; if (S.m) { renderPlan(); renderTodayWorkout(); } }, () => {});
  db.doc("coach/sezona").onSnapshot(s => { const d = s.exists ? s.data() : null; S.season = d && Array.isArray(d.phases) && d.phases.length ? d : null; if (S.m) { renderPlan(); renderTodayWorkout(); renderBoards(); decorateTips(); } }, () => {});
  db.doc("coach/blok").onSnapshot(s => {
    const d = s.exists ? s.data() : null; S.blok = d && Array.isArray(d.weeks) && d.weeks.every(w => w?.mon && Array.isArray(w.days)) ? d : null;
    if (S.m) { renderPlan(); renderTodayWorkout(); renderSay(); renderPlanBoard(); }
  }, () => {});
  db.doc("athlete/profile").onSnapshot(s => { if (s.exists) { S.profile = { ...DEFAULT_PROFILE, ...s.data() }; applyData(); } }, () => {});
  const sub = (c, key, setter) => db.collection(c).onSnapshot(snap => { const items = []; snap.docs.forEach(d => { const b = d.data(); if (Array.isArray(b?.items)) items.push(...b.items); }); setter(items); if (!snap.metadata.fromCache) { got[key] = true; if (got.a) { clearTimeout(timer); if (/nepodařilo/.test($("#importStatus").textContent)) $("#importStatus").textContent = ""; } } applyData(); }, () => { clearTimeout(timer); });
  sub("activities", "a", it => { S.userActs = it.filter(a => a && a.date && a.sport); });
  sub("wellness", "w", it => { S.userWell = it.filter(w => w && w.date); });
}

