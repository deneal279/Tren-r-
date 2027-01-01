"use strict";
/* Obrazovky a panely: reaktor, Jarvis, hologram těla, motor, technika běhu, křivky, záznamník. Navazuje na engine.js. */

const COL = { swim: "var(--swim)", bike: "var(--bike)", run: "var(--run)", strength: "var(--strength)", other: "var(--other)" };
const VIEWS = ["dnes", "plan", "vykon", "telo", "data"];
const ALIAS = { zatez: "vykon", profil: "vykon", regenerace: "telo", treninky: "vykon", zavod: "vykon", zaznam: "vykon", spanek: "telo" }, SUB = { zavod: "vykon-zavod", zaznam: "vykon-treninky", treninky: "vykon-treninky", spanek: "telo-spanek", regenerace: "telo-regenerace" };
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const dec = (v, n) => Number(v).toFixed(n).replace(".", ",");
const pol = (r, deg) => { const a = (deg - 90) * Math.PI / 180; return [r * Math.cos(a), r * Math.sin(a)]; };
const arcP = (r, a, b) => { const p = pol(r, a), q = pol(r, b); return `M${p[0].toFixed(1)},${p[1].toFixed(1)}A${r},${r} 0 ${b - a > 180 ? 1 : 0} 1 ${q[0].toFixed(1)},${q[1].toFixed(1)}`; };
async function saveProfile() { if (S.db) { try { await S.db.doc("athlete/profile").set(S.profile); return true; } catch (e) { return false; } } try { localStorage.setItem("tk_profile", JSON.stringify(S.profile)); } catch (e) {} return true; }

/* ---------------- Reaktor: připravenost dne ---------------- */
function vitals(m) {
  const d = m.last, w = m.todayW || {}, hz = w.hrv && d.hrvBase ? (w.hrv - d.hrvBase) / d.hrvSd : null, dr = w.rhr && d.rhrBase ? w.rhr - d.rhrBase : null, sg = v => (v > 0 ? "+" : "") + r0(v);
  return [
    { k: "hrv", n: "HRV", v: w.hrv ?? "–", u: "ms", p: hz == null ? 0 : 60 + 22 * hz, c: hz == null ? "muted" : hz > -.5 ? "good" : hz > -1 ? "warn" : "bad", s: hz == null ? "bez dat" : `${sg(w.hrv - d.hrvBase)} proti normálu` },
    { k: "rhr", n: "Klidový tep", v: w.rhr ?? "–", u: "/min", p: dr == null ? 0 : 70 - 10 * dr, c: dr == null ? "muted" : dr <= 3 ? "good" : dr <= 6 ? "warn" : "bad", s: dr == null ? "bez dat" : `${sg(dr)} proti normálu` },
    { k: "sleep", n: "Spánek", v: w.sleep ? cz(w.sleep) : "–", u: "h", p: w.sleep ? (w.sleep - 4) / 4.5 * 100 : 0, c: !w.sleep ? "muted" : w.sleep >= 7.5 ? "good" : w.sleep >= 6.5 ? "warn" : "bad", s: w.sleepScore ? `skóre ${w.sleepScore}` : "bez skóre" },
    { k: "tsb", n: "Forma", v: sg(d.tsb), u: "", p: 60 + d.tsb * 1.6, c: d.tsb < -30 ? "bad" : d.tsb < -20 ? "warn" : "good", s: d.tsb < -30 ? "přetížení" : d.tsb < -10 ? "tréninková únava" : d.tsb <= 5 ? "vyrovnaná" : "odpočatý" }
  ];
}
function verdictOf(m) {
  const d = m.last, rd = d.ready ?? m.days[m.days.length - 2]?.ready, v = rd == null ? null : r0(rd), left = m.race?.left ?? 999, taper = m.race && left >= 0 && left <= m.race.R.taper;
  if (v == null) return { v, c: "muted", t: "Chybí ranní data", r: "Spáruj hodinky s telefonem, připravenost se dopočítá." };
  if (taper) return { v, c: "good", t: left ? "Ladění na závod" : "Den závodu", r: left ? `Zbývá ${left} dní. Krátké tréninky s úseky v závodním tempu, o polovinu menší objem, hodně spánku.` : "Snídaně 3 h před startem, rozcvička 15 min a drž plán tempa." };
  if (dayDone(currentPlan().days.find(q => q.date === TODAY)?.items || [])) return { v, c: "good", t: "Dnešek máš splněný", r: "Teď rozhoduje jídlo, pití a spánek." };
  const g = gate(); return { v, c: g.c, t: { good: "Zelená, jedeš podle plánu", warn: "Oranžová, uber polovinu", bad: "Červená, dnes odpočívej", muted: "Rozhodni podle pocitu" }[g.c], r: GATE[g.c][1] };
}
function renderToday(m) {
  const X = verdictOf(m), V = vitals(m), days = m.days.slice(-42), top = Math.max(60, ...days.map(d => d.tss)), R = m.race;
  let s = `<defs><radialGradient id="cg"><stop offset="0" stop-color="var(--ice)" stop-opacity=".55"/><stop offset=".45" stop-color="var(--ice)" stop-opacity=".13"/><stop offset="1" stop-color="var(--ice)" stop-opacity="0"/></radialGradient></defs><circle r="196" fill="url(#cg)"/>`;
  // zátěž posledních 42 dní jako paprsky, dnešek nahoře vpravo
  days.forEach((d, i) => { const a = 24 + i * 312 / 41, l = 5 + d.tss / top * 34, sp = Object.entries(d.sport).sort((x, y) => y[1] - x[1])[0], p = pol(252, a), q = pol(252 + l, a); s += `<line x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${q[0].toFixed(1)}" y2="${q[1].toFixed(1)}" stroke="${d.tss ? COL[sp[0]] : "var(--line)"}" stroke-width="${i === 41 ? 9 : 6}"><title>${fmtD(d.date)}: ${r0(d.tss)} TSS</title></line>`; });
  s += `<text y="-262" text-anchor="middle" class="ct">zátěž 6 týdnů</text>`;
  // cesta k závodu
  if (R && R.left >= 0) { const st = S.profile.planStart || addDays(TODAY, -28), f = clamp(diffDays(st, TODAY) / Math.max(1, diffDays(st, S.profile.raceDate)), .01, 1); s += `<path d="${arcP(236, 0, 359.9)}" class="tr"/><path d="${arcP(236, 0, 359.9 * f)}" fill="none" stroke="var(--gold)" stroke-width="5"><title>${r0(f * 100)} % cesty k závodu</title></path>`; }
  // čtyři životní funkce
  V.forEach((x, i) => { const a = [272, 2, 182, 92][i], b = a + 86, p = clamp(x.p, 4, 100); s += `<path d="${arcP(208, a, b)}" fill="none" stroke="var(--line)" stroke-width="20"/><path d="${arcP(208, a, a + 86 * p / 100)}" fill="none" stroke="var(--${x.c})" stroke-width="20"/>`; });
  s += `<circle r="186" class="spin" fill="none" stroke="var(--ice)" stroke-opacity=".45" stroke-width="2" stroke-dasharray="2 13"/><circle r="172" class="spin back" fill="none" stroke="var(--ice)" stroke-opacity=".8" stroke-width="3" stroke-dasharray="70 200"/><circle r="154" fill="var(--bg)" fill-opacity=".72" stroke="var(--ice)" stroke-opacity=".6"/>`;
  s += `<text y="28" text-anchor="middle" class="cn">${X.v ?? "–"}</text><text y="70" text-anchor="middle" class="cl">připravenost ze 100</text>${R && R.left >= 0 ? `<text y="-84" text-anchor="middle" class="cg">${R.left} dní do závodu</text>` : ""}`;
  $("#core").innerHTML = `<svg viewBox="-300 -300 600 600" role="img" aria-label="Připravenost ${X.v ?? "neznámá"} ze 100, ${X.t}">${s}</svg>`;
  V.forEach((x, i) => { $("#vit" + i).innerHTML = `<span data-tip="${x.k}">${x.n}</span><b>${x.v}<small>${x.u}</small></b><em class="t-${x.c}">${x.s}</em>`; $("#vit" + i).className = "vit c-" + x.c; });
  $("#verdict").innerHTML = `${esc(X.t)}. <span>${X.v == null ? "Čekám na hodinky." : `Připravenost ${X.v} ze 100.`}</span>`;
  const pl = S.plan || currentPlan(), it = (pl.days.find(d => d.date === TODAY)?.items || []).filter(i => i.sport !== "other"), done = actsOn(TODAY), ci = S.checkins[TODAY], bad = V.filter(x => x.c === "bad" || x.c === "warn");
  const h = new Date().getHours(), say = [h < 10 ? "Dobré ráno." : h < 18 ? "Dobrý den." : "Dobrý večer."];
  say.push(X.r);
  if (bad.length) say.push("Brzdí tě " + bad.map(x => ({ hrv: `HRV ${x.v}, ${x.s}`, rhr: `klidový tep ${x.v}, ${x.s}`, sleep: `spánek ${x.v} h`, tsb: `forma ${x.v}` })[x.k]).join(" a ") + ".");
  if (done.length) say.push(`Hotovo máš ${done.map(a => a.name).join(", ")}.`); else if (it.length) say.push(`V plánu je ${it.map(i => `${i.title.replace(/ – /, ", ")} (${fmtDur(i.mins)})`).join(" a ")}.`); else say.push("V plánu je dnes volno.");
  if (ci?.shin >= 4) say.push(`Holeně hlásíš ${ci.shin} z 10, běh dnes vynech.`); else if (!ci && S.source !== "demo") say.push("Ještě mi chybí tvůj check-in.");
  $("#jsay").textContent = say.join(" ");
}

/* ---------------- Jarvis: panel, koule, hlas ---------------- */
let tts = null, loud = false;
try { loud = localStorage.getItem("tk_loud") === "1"; } catch (e) {}
function setOrb(st) { document.body.dataset.orb = st; }
function openJarvis() { document.body.classList.add("jarvis"); $("#jarvisBtn").setAttribute("aria-expanded", "true"); $("#msgs").scrollTop = $("#msgs").scrollHeight; }
function closeJarvis() { document.body.classList.remove("jarvis"); $("#jarvisBtn").setAttribute("aria-expanded", "false"); if (location.hash === "#kouc") location.hash = "#dnes"; }
const plain = t => String(t).split("\n").filter(l => !/^\s*\|/.test(l)).join(" ").replace(/[*#`_>]/g, "").replace(/\s+/g, " ").trim().slice(0, 1900);
async function speak(t, btn) {
  if (!tts) return; if (document.body.dataset.orb === "speak") { tts.stop(); return; }
  try { await tts.speak(plain(t), { voice: "glassy" }); } catch (e) { if (e?.code === "not_granted") { tts = null; document.body.classList.remove("voice"); } else if (btn && !["cancelled", "stopped"].includes(e?.code)) $("#coachStatus").textContent = "Hlas teď nejde spustit."; }
}
function afterAnswer(bub, text) { if (!tts) return; const b = document.createElement("button"); b.type = "button"; b.className = "linkbtn"; b.textContent = "Přečíst nahlas"; b.onclick = () => speak(text, b); bub.append(b); if (loud) speak(text); }
let cur = "", moving = 0, target = -1;
const slide = v => $(`[data-view=${v}]`);
function mark(v) {
  if (cur === v) return; cur = v;
  document.querySelectorAll("[data-view]").forEach(e => e.classList.toggle("on", e.dataset.view === v));
  document.querySelectorAll(".dock a").forEach(a => { const on = a.hash === "#" + v; a.classList.toggle("on", on); on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); });
  const i = VIEWS.indexOf(v); $("#prevV").disabled = i === 0; $("#nextV").disabled = i === VIEWS.length - 1; document.body.dataset.v = v;
  setBg(); if (bgMode() === "cil") return openIf(v);
  // fotka obrazovky, sousední se načtou dopředu
  const ph = k => { const e = document.querySelector(`.bg [data-b=${VIEWS[k]}]`); if (e && !e.style.backgroundImage) e.style.backgroundImage = `url(img/${VIEWS[k]}.webp)`; return e; };
  document.querySelectorAll(".bg i").forEach(e => e.classList.toggle("on", e === ph(i))); setTimeout(() => { ph(i + 1); ph(i - 1); }, 400);
  openIf(v);
}
const openIf = v => { if (v === "vykon") openRec(S.recId); }, bgMode = () => S.profile.bg === "krajina" ? "krajina" : "cil";
function setBg() { document.body.classList.toggle("cil", bgMode() === "cil"); $("#p_bg").value = bgMode(); }
function go(v, smooth) {
  const m = $("#dash"), W = m.clientWidth, t = VIEWS.indexOf(v), now = Math.round(m.scrollLeft / W); if (!W) return;
  clearTimeout(moving); target = t; moving = setTimeout(() => { target = -1; m.dispatchEvent(new Event("scroll")); }, 4000);
  if (Math.abs(t - now) > 1) m.scrollTo({ left: (t - Math.sign(t - now)) * W, behavior: "instant" });
  mark(v); m.scrollTo({ left: t * W, behavior: smooth && !calm.matches ? "smooth" : "instant" });
}
function initCarousel() {
  const m = $("#dash"); let t;
  m.addEventListener("scroll", () => { const W = m.clientWidth; if (!W) return; if (target >= 0 && Math.abs(m.scrollLeft - target * W) < 3) { clearTimeout(moving); target = -1; } if (target < 0) mark(VIEWS[clamp(Math.round(m.scrollLeft / W), 0, VIEWS.length - 1)]);
    clearTimeout(t); t = setTimeout(() => { if (target < 0 && !document.body.classList.contains("solo") && location.hash !== "#" + cur) history.replaceState(null, "", "#" + cur); }, 160); }, { passive: true });
  for (const e of ["touchstart", "wheel"]) m.addEventListener(e, () => { target = -1; clearTimeout(moving); }, { passive: true }); // prst má přednost
  const by = d => { const v = VIEWS[VIEWS.indexOf(cur) + d]; if (v) location.hash = "#" + v; };
  $("#prevV").onclick = () => by(-1); $("#nextV").onclick = () => by(1);
  addEventListener("keydown", e => { if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.altKey || e.ctrlKey || e.metaKey || document.body.classList.contains("solo")) return; if (e.key === "ArrowRight") { e.preventDefault(); by(1); } if (e.key === "ArrowLeft") { e.preventDefault(); by(-1); } });
}
function route() {
  let h = location.hash.slice(1); const sub = SUB[h]; h = ALIAS[h] || h; const j = h === "kouc" || h === "trener", was = document.body.classList.contains("solo");
  document.body.classList.toggle("solo", j); if (j) { openJarvis(); $("#ciJ").append($("#checkin")); } else $("#ciD").append($("#checkin"));
  const v = VIEWS.includes(h) ? h : "dnes", first = !cur;
  if (j) { mark(v); maybeBrief(); return; }
  if (was) { closeJarvis(); redraw(); }
  if (innerWidth <= 760) closeJarvis();
  go(v, !first && !was); if (sub) { history.replaceState(null, "", "#" + v); setTimeout(() => jump(sub, true), 60); }
}
function redraw() { if (!S.m) return; drawPMC(); drawWeekly(); drawRadar(); drawHRV(); drawRHR(); drawSleep(); drawEfficiency(); renderPlanBoard(); renderRoad(); renderWeight(); renderSleep(); renderBoards(); decorateTips(); }

/* ---------------- Navigace uvnitř obrazovky ---------------- */
function jump(id, now) { const h = document.getElementById(id), g = h?.closest(".grid"); if (!g) return; g.scrollTo({ top: h.offsetTop - g.querySelector(".jump").offsetHeight - 58, behavior: now || calm.matches ? "instant" : "smooth" }); }
function initJump() {
  document.querySelectorAll(".jump").forEach(n => {
    const g = n.closest(".grid"), B = [...n.children], H = B.map(b => document.getElementById(b.dataset.to)); let raf = 0;
    const spy = () => { raf = 0; const y = g.scrollTop + 150, end = g.scrollTop + g.clientHeight >= g.scrollHeight - 4; let k = 0; H.forEach((h, i) => { if (h.offsetTop <= y) k = i; }); if (end && g.scrollTop > 0) k = H.length - 1; B.forEach((b, i) => { const on = i === k; if (on !== (b.getAttribute("aria-current") === "true")) { b.setAttribute("aria-current", on); if (on) n.scrollTo({ left: b.offsetLeft - n.clientWidth / 2 + b.offsetWidth / 2, behavior: "smooth" }); } }); };
    n.onclick = e => { const b = e.target.closest("button"); if (b) jump(b.dataset.to); }; g.addEventListener("scroll", () => { raf ||= requestAnimationFrame(spy); }, { passive: true }); spy();
  });
  document.querySelectorAll("details.more").forEach(d => d.addEventListener("toggle", () => { if (d.open) redraw(); }));
}

/* ---------------- Hologram těla ---------------- */
let holoMode = "muscle";
const BODY = {
  head: "M110 14c14 0 22 11 22 26 0 17-9 30-22 30S88 57 88 40c0-15 8-26 22-26Z", neck: "M100 70h20l3 14H97Z",
  tr: "M97 86h26c16 3 30 8 34 20-3 22-9 40-14 58-3 14-2 26 2 40 2 10 2 18 0 26l-35 14-35-14c-2-8-2-16 0-26 4-14 5-26 2-40-5-18-11-36-14-58 4-12 18-17 34-20Z",
  la: "M60 104c-12 6-17 18-18 34l-6 44c-1 6-4 14-6 24l-8 46c0 10 10 12 14 4l16-48c4-12 6-24 9-38l8-44Z", ra: "M160 104c12 6 17 18 18 34l6 44c1 6 4 14 6 24l8 46c0 10-10 12-14 4l-16-48c-4-12-6-24-9-38l-8-44Z",
  ll: "M74 236l33 14c1 26-1 54-6 82l-4 14H72c-6-36-6-76 2-110Z", rl: "M146 236l-33 14c-1 26 1 54 6 82l4 14h25c6-36 6-76-2-110Z",
  sl: "M72 352h25c4 24 2 46-3 70l-3 26H76c-6-32-10-62-4-96Z", sr: "M148 352h-25c-4 24-2 46 3 70l3 26h15c6-32 10-62 4-96Z", fl: "M76 452h16l3 14c0 6-28 8-31 2Z", fr: "M144 452h-16l-3 14c0 6 28 8 31 2Z"
};
function renderHolo() {
  const el = $("#holo"), B = bodyLatest(), sg = B?.seg, pv = S.body.filter(b => b.seg).slice(-2)[0];
  const cs = Object.values(S.checkins).sort((a, b) => a.date.localeCompare(b.date)), sh = cs[cs.length - 1];
  const mus = holoMode === "muscle", pc = k => sg ? (mus ? sg.musclePct[k] : sg.fatPct[k]) : null, kg = k => sg ? (mus ? sg.muscle[k] : sg.fat[k]) : null;
  const fill = k => { const v = pc(k); if (v == null) return "var(--surface-2)"; return mus ? v < 100 ? "var(--warn)" : v < 115 ? "var(--ice)" : "var(--good)" : v < 160 ? "var(--good)" : v < 250 ? "var(--warn)" : "var(--bad)"; };
  const p = (k, f, o = .38) => `<path d="${BODY[k]}" fill="${f}" fill-opacity="${o}" stroke="${f}" stroke-width="1.4"/>`;
  const shin = !sh ? "var(--line)" : sh.shin >= 4 ? "var(--bad)" : sh.shin >= 2 ? "var(--warn)" : "var(--good)";
  let s = `<g class="scan"><path d="M20 0H200" stroke="var(--ice)" stroke-width="1.5"/></g>` + p("head", "var(--muted)", .16) + p("neck", "var(--muted)", .16) + ["tr", "la", "ra", "ll", "rl"].map(k => p(k, fill(k))).join("") + ["sl", "sr", "fl", "fr"].map(k => p(k, shin, .45)).join("");
  s += `<path d="M110 92v148M83 128c14 10 40 10 54 0M86 168c14 8 34 8 48 0M84 204c16 8 36 8 52 0" fill="none" stroke="var(--ink)" stroke-opacity=".22"/>`;
  el.innerHTML = `<svg viewBox="0 0 220 476" role="img" aria-label="Schéma těla podle poslední analýzy">${s}</svg>`;
  const row = (k, n) => { const d = pv && pv !== B ? kg(k) - (mus ? pv.seg.muscle[k] : pv.seg.fat[k]) : 0; return `<li><i style="background:${fill(k)}"></i><span>${n}</span><b>${cz(kg(k))} kg</b><em>${r0(pc(k))} % normy${Math.abs(d) >= .05 ? `, <u class="${(d > 0) === mus ? "up" : "down"}">${d > 0 ? "+" : "−"}${cz(Math.abs(d))}</u>` : ""}</em></li>`; };
  $("#holoList").innerHTML = (sg ? row("la", "Levá paže") + row("ra", "Pravá paže") + row("tr", "Trup") + row("ll", "Levá noha") + row("rl", "Pravá noha") : `<li style="display:block">Pošli screenshot z chytré váhy a segmenty se rozsvítí.</li>`) + `<li><i style="background:${shin}"></i><span>Holeně a lýtka</span><b>${sh ? sh.shin + "/10" : "–"}</b><em>${sh ? "check-in " + fmtD(sh.date) : "vyplň check-in"}</em></li>`;
  $("#holoSeg").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.h === holoMode));
}
function renderShin() {
  const el = $("#shin"), W = Math.max(280, el.clientWidth || 500), H = 190, n = 30, x = i => 30 + (i + .5) * (W - 38) / n, bw = (W - 38) / n * .62, y = v => 14 + (10 - v) / 10 * 128;
  const D = [...Array(n)].map((_, i) => { const d = addDays(TODAY, i - n + 1); return { d, c: S.checkins[d], run: S.acts.filter(a => a.date === d && a.sport === "run").reduce((s, a) => s + a.dur, 0) }; });
  let s = [0, 5, 10].map(v => `<line class="gridl" x1="30" x2="${W - 8}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="22" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("");
  D.forEach((o, i) => { if (o.c) s += `<rect x="${x(i) - bw / 2}" y="${y(Math.max(.25, o.c.shin))}" width="${bw}" height="${y(0) - y(Math.max(.25, o.c.shin))}" fill="var(--${o.c.shin >= 4 ? "bad" : o.c.shin >= 2 ? "warn" : "good"})"><title>${fmtD(o.d)}: ${o.c.shin}/10</title></rect>`; if (o.run) s += `<circle cx="${x(i)}" cy="156" r="${clamp(3 + o.run / 12, 4, 8)}" fill="var(--run)"><title>${fmtD(o.d)}: běh ${o.run} min</title></circle>`; if (i % 7 === 1) s += `<text class="ax" x="${x(i)}" y="${H - 6}" text-anchor="middle">${fmtD(o.d)}</text>`; });
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Bolest holení a běhy za 30 dní">${s}</svg>`;
  const near = [], far = []; for (const c of Object.values(S.checkins)) (S.acts.some(a => a.sport === "run" && diffDays(a.date, c.date) >= 1 && diffDays(a.date, c.date) <= 2) ? near : far).push(c.shin);
  $("#shinTxt").textContent = near.length >= 3 && far.length >= 3 ? `1–2 dny po běhu hlásíš průměrně ${cz(mean(near))}/10, v ostatní dny ${cz(mean(far))}/10. ${mean(near) - mean(far) > 1 ? "Holeně reagují na běh se zpožděním: po každém běhu si nech aspoň dva dny bez dopadů." : "Rozdíl je malý, běh sám zřejmě hlavní příčina není."} (Zatím jen ${near.length} a ${far.length} check-inů, každý další to zpřesní.)` : "Vyplňuj check-in i ve dnech po běhu. Po pár týdnech uvidíš, jak dlouho se holeně zotavují.";
}

/* ---------------- Motor a technika běhu ---------------- */
function engineSeries() { const w = weightSeries(); if (!w.length) return []; return S.well.filter(x => x.vo2max).map(x => { const k = w.reduce((b, p) => Math.abs(diffDays(p.date, x.date)) < Math.abs(diffDays(b.date, x.date)) ? p : b); return { date: x.date, v: x.vo2max, w: k.w, l: x.vo2max * k.w / 1000 }; }).sort((a, b) => a.date.localeCompare(b.date)); }
function renderMotor() {
  const E = engineSeries(), el = $("#motor"); if (E.length < 2) { el.innerHTML = `<p class="note">VO2max z hodinek zatím chybí.</p>`; return; }
  const a = E[0], b = E[E.length - 1], lowE = E.reduce((q, e) => e.l < q.l ? e : q), top = 6, bar = (n, v, c) => `<div class="hb"><span>${n}</span><div><i style="width:${v / top * 100}%;background:${c}"></i></div><b>${dec(v, 1)}</b></div>`;
  el.innerHTML = `<div class="mot"><b>${dec(b.l, 1)}<small>l kyslíku za minutu</small></b><p>VO2max ${b.v} × ${cz(b.w)} kg. To je celkový výkon srdce a svalů bez ohledu na hmotnost.</p></div>${bar("Ty " + fmtD(a.date), a.l, "var(--muted)")}${lowE !== a && lowE !== b ? bar("Ty " + fmtD(lowE.date), lowE.l, "var(--muted)") : ""}${bar("Ty teď", b.l, "var(--ice)")}${bar("Průměrný muž", 3.4, "var(--line)")}<p class="note">Od ${fmtD(a.date)} ${b.l >= a.l ? "+" : "−"}${r0(Math.abs(b.l / a.l - 1) * 100)} %, od nejnižšího bodu ${fmtD(lowE.date)} +${r0((b.l / lowE.l - 1) * 100)} %. Průměr je přibližný (asi 43 ml/kg při 80 kg). Starší hmotnost beru z nejbližšího vážení.</p>`;
}
const DYN = [
  { k: "cad", n: "Kadence", u: "kroků/min", f: a => a.cad * 2, up: 1, d: 0, t: "Víc kratších kroků znamená menší náraz na holeně." },
  { k: "gct", n: "Kontakt se zemí", u: "ms", f: a => a.gct, up: 0, d: 0, t: "Kratší dotek je úspornější a pružnější krok." },
  { k: "vr", n: "Vertikální poměr", u: "%", f: a => a.vr, up: 0, d: 1, t: "Kolik energie jde nahoru místo dopředu." },
  { k: "step", n: "Délka kroku", u: "cm", f: a => a.step / 10, up: 1, d: 0, t: "Roste s rychlostí a silou. Neprodlužuj ji násilím." }
];
function dynStats() { const R = S.acts.filter(a => a.sport === "run" && a.gct && a.dur >= 10).sort((a, b) => a.date.localeCompare(b.date)); if (R.length < 6) return null; const now = R.filter(a => diffDays(a.date, TODAY) <= 42), old = R.filter(a => diffDays(R[0].date, a.date) <= 45); return { R, rows: DYN.map(x => { const g = L => { const q = L.filter(a => a[x.k]); return q.length ? q.reduce((s, a) => s + x.f(a) * a.dur, 0) / q.reduce((s, a) => s + a.dur, 0) : null; }; return { ...x, now: g(now), old: g(old) }; }), from: R[0].date }; }
function renderDyn() {
  const X = dynStats(), el = $("#dyn"); if (!X) { el.innerHTML = `<p class="note">Techniku běhu ukážu po několika venkovních bězích s hodinkami.</p>`; return; }
  el.innerHTML = X.rows.map(x => { if (x.now == null || x.old == null) return ""; const L = X.R.filter(a => a[x.k]), v = L.map(x.f), lo = Math.min(...v), hi = Math.max(...v), N = Math.max(1, diffDays(X.from, TODAY)), d = x.now - x.old, ok = Math.abs(d) < Math.abs(x.old) * .01 ? "flat" : (d > 0) === !!x.up ? "up" : "down";
    return `<div class="dy"><h3 data-tip="dyn_${x.k}">${x.n}</h3><b>${dec(x.now, x.d)}<small>${x.u}</small></b><em class="${ok}">${d > 0 ? "+" : "−"}${dec(Math.abs(d), x.d)} proti létu</em><svg viewBox="0 0 200 54" preserveAspectRatio="none" aria-hidden="true">${L.map((a, i) => `<circle cx="${4 + diffDays(X.from, a.date) / N * 192}" cy="${6 + (hi - v[i]) / ((hi - lo) || 1) * 42}" r="3.2" fill="var(--run)" fill-opacity="${.35 + .65 * i / L.length}"/>`).join("")}</svg><p>${x.t}</p></div>`; }).join("");
  const c = X.rows[0]; $("#dynTxt").textContent = c.now ? `Kvůli holením zkus kadenci ${r0(c.now * 1.05)} místo ${r0(c.now)}, tedy o 5 % víc kroků při stejném tempu. Hodnoty závisí i na rychlosti: teď běháš rychleji než v létě.` : "";
}
function techContext() {
  const X = dynStats(), E = engineSeries(), e = E[E.length - 1], C = S.curves, p = [];
  if (X) p.push(`TECHNIKA BĚHU (42 dní / léto): ` + X.rows.filter(r => r.now && r.old).map(r => `${r.n} ${dec(r.now, r.d)}/${dec(r.old, r.d)} ${r.u}`).join(", "));
  if (e) p.push(`MOTOR: ${dec(e.l, 1)} l O2/min (VO2max ${e.v} × ${e.w} kg)`);
  if (C?.hr_1y) { const g = (k, s) => C[k]?.find(r => r.s === s)?.v; p.push(`NEJVYŠŠÍ UDRŽENÝ TEP V BĚHU rok / 42 dní: 5 min ${g("hr_1y", 300)}/${g("hr_42d", 300)}, 20 min ${g("hr_1y", 1200)}/${g("hr_42d", 1200)}, 30 min ${g("hr_1y", 1800)}/${g("hr_42d", 1800)}`); }
  if (C?.pace_1y) p.push(`NEJLEPŠÍ ČASY BĚHU za rok: ` + C.pace_1y.map(r => `${r.m} m ${fmtT(r.s / 60)}`).join(", "));
  return p.join("\n");
}
function renderCurves() {
  const C = S.curves, el = $("#hrc"); if (!C?.hr_1y?.length) { el.innerHTML = `<p class="note">Křivky se načtou s další synchronizací.</p>`; $("#paces").innerHTML = ""; $("#hrcTxt").textContent = ""; return; }
  const A = C.hr_1y.filter(r => r.s <= 3600), B = (C.hr_42d || []).filter(r => r.s <= 3600), W = Math.max(280, el.clientWidth || 600), H = 260, m = { l: 36, r: 14, t: 16, b: 28 };
  const all = A.concat(B).map(r => r.v), tk = niceTicks(Math.min(...all) - 2, Math.max(...all) + 2, 4), lo = tk[0], hi = tk[tk.length - 1], x = s => m.l + Math.log(s / 5) / Math.log(720) * (W - m.l - m.r), y = v => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b);
  let s = tk.map(v => `<line class="gridl" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("");
  s += [[5, "5 s"], [60, "1 min"], [300, "5"], [1200, W < 500 ? "" : "20"], [3600, "60 min"]].map(([t, l]) => `<text class="ax" x="${x(t)}" y="${H - 8}" text-anchor="${t === 5 ? "start" : t === 3600 ? "end" : "middle"}">${l}</text>`).join("");
  s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(ZN.lthr)}" y2="${y(ZN.lthr)}" stroke="var(--gold)" stroke-dasharray="6 5"/><text class="ax" x="${m.l + 6}" y="${y(ZN.lthr) + 16}" style="fill:var(--gold)">práh v profilu ${ZN.lthr}</text>`;
  s += [[B, "--run"], [A, "--ice"]].map(([L, c]) => `<path d="${pathOf(L.map(r => [x(r.s), y(r.v)]))}" fill="none" stroke="var(${c})" stroke-width="3"/>` + L.filter(r => (W < 500 ? [300, 1200] : [300, 1200, 1800]).includes(r.s)).map(r => `<circle cx="${x(r.s)}" cy="${y(r.v)}" r="4.5" fill="var(${c})"/><text class="ax" x="${x(r.s)}" y="${y(r.v) + (c === "--run" ? 20 : -10)}" text-anchor="middle" style="fill:var(${c})">${r.v}</text>`).join("")).join("");
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Nejvyšší udržený tep podle délky">${s}</svg>`;
  const t30 = A.find(r => r.s === 1800)?.v, n30 = B.find(r => r.s === 1200)?.v;
  $("#hrcTxt").textContent = t30 ? `Nejlepších 30 minut za rok jsi udržel ${t30} tepů, v profilu máš práh ${ZN.lthr}. ${t30 > ZN.lthr + 2 ? `Skutečný práh tak může být výš, letní horko ale tep zvedá.` : "To spolu sedí."}${n30 ? ` Za posledních 42 dní je 20minutové maximum ${n30}.` : ""} Rozhodne test: 30 minut naplno, průměr posledních 20.` : "";
  $("#paces").innerHTML = C.pace_1y.map(r => { const n = (C.pace_42d || []).find(q => q.m === r.m), top = r.s / r.m * 1000, now = n ? n.s / r.m * 1000 : null; return `<div class="hb"><span>${r.m === 1609 ? "1 míle" : r.m < 1000 ? r.m + " m" : r.m / 1000 + " km"}</span><div><i style="width:${clamp(270 / top * 100, 5, 100)}%;background:var(--run)"></i></div><b>${fmtT(r.s / 60)}</b><em>${secPace(top)}/km${now ? n.s === r.s ? ", z posledních 6 týdnů" : `, teď ${secPace(now)}` : ""}</em></div>`; }).join("");
}
function renderSplits() {
  const X = racePotential(), el = $("#splits"); if (!X.ok) { el.innerHTML = ""; return; }
  const mk = (n, L, t) => { const sum = L.reduce((a, b) => a + b, 0); return [n, L, sum]; }, A = mk("Teď", [X.cur[0], X.trans[0], X.cur[1], X.cur[2]]), B = mk("Cíl", [mean(X.pot[0]), X.trans[1], mean(X.pot[1]), mean(X.pot[2])]), top = Math.max(A[2], B[2]), c = ["--swim", "--muted", "--bike", "--run"], nm = ["Plavání", "Depo", "Kolo", "Běh"];
  el.innerHTML = [A, B].map(([n, L, t]) => `<div class="sp"><span>${n}</span><div>${L.map((v, i) => `<i style="flex:${v};background:var(${c[i]})" title="${nm[i]} ${fmtT(v)}">${i === 1 ? "" : `<u>${nm[i]}</u>${fmtT(v).replace(/:\d\d$/, m => v > 59 ? "" : m)}`}</i>`).join("")}<s style="flex:${Math.max(0, top - t)}"></s></div><b>${fmtT(t)}</b></div>`).join("");
}

/* ---------------- Záznamník: sekundové záznamy tréninků ---------------- */
const recCache = {};
S.recId = null; S.curves = null;
async function openRec(id) {
  const L = [...S.acts].sort((a, b) => b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id))); if (!L.length || S.source === "demo") { $("#recTitle").textContent = "Záznamy se ukážou s tvými daty"; return; }
  const i = Math.max(0, L.findIndex(a => a.id === id)), a = id ? L[i] : L.find(q => q.dur >= 20 && q.sport !== "strength") || L[0]; S.recId = a.id;
  const at = L.indexOf(a); $("#recPrev").disabled = at >= L.length - 1; $("#recNext").disabled = at <= 0; $("#recPrev").onclick = () => openRec(L[at + 1].id); $("#recNext").onclick = () => openRec(L[at - 1].id);
  $("#recTitle").textContent = a.name; $("#recSub").textContent = `${fmtDL(a.date)}, ${SPORTS[a.sport].toLowerCase()}${a.trainer ? " na trenažéru" : ""}`;
  const st = [["Čas", fmtDur(a.dur)], a.dist ? ["Vzdálenost", a.sport === "swim" ? r0(a.dist * 1000) + " m" : cz(a.dist) + " km"] : 0, a.dist && a.sport === "run" ? ["Tempo", secPace(a.dur * 60 / a.dist) + "/km"] : a.dist && a.sport === "swim" ? ["Tempo", secPace(a.dur * 6 / a.dist) + "/100 m"] : a.dist && a.sport === "bike" ? ["Rychlost", cz(a.dist / a.dur * 60) + " km/h"] : 0, a.hr ? ["Průměrný tep", r0(a.hr)] : 0, a.maxHr ? ["Nejvyšší tep", r0(a.maxHr)] : 0, ["Zátěž", a.tss + " TSS"], a.rpeEff ? ["Úsilí", a.rpeEff + "/10"] : 0, a.wOwn ? ["Tvoje watty", a.wOwn + " W"] : 0, a.kcal ? ["Energie", r0(a.kcal) + " kcal"] : 0, a.temp ? ["Teplota u zápěstí", r0(a.temp) + " °C"] : 0].filter(Boolean);
  $("#recStats").innerHTML = st.map(q => `<div><span>${q[0]}</span><b>${esc(q[1])}</b></div>`).join("");
  const k = a.date.slice(0, 7), box = $("#recChart"), rt = $("#recRoute"); box.innerHTML = `<p class="note">Načítám záznam…</p>`; rt.innerHTML = ""; rt.hidden = true; $("#recPlay").hidden = true;
  if (!recCache[k]) { if (!S.db) { box.innerHTML = `<p class="note">Záznam je dostupný jen v Claude.</p>`; return; } try { const s = await S.db.doc("streams/" + k).get(); recCache[k] = s.exists ? s.data().items || {} : {}; } catch (e) { box.innerHTML = `<p class="note">Záznam se nepodařilo načíst. Zkus to znovu.</p>`; return; } }
  if (S.recId === a.id) drawRec(a, recCache[k][a.id]);
}
let recTimer = 0;
function drawRec(a, r) {
  const box = $("#recChart"), rt = $("#recRoute"); clearInterval(recTimer);
  if (!r) { box.innerHTML = `<p class="note">K tomuhle tréninku hodinky podrobný záznam neposlaly, nebo ještě čeká na synchronizaci.</p>`; return; }
  const run = a.sport === "run", swim = a.sport === "swim", LN = [["hr", "Tep", "--bad", v => v + " tepů", 1], ["v", run || swim ? "Tempo" : "Rychlost", "--ice", v => v < 30 ? "stojí" : run ? secPace(100000 / v) + "/km" : swim ? secPace(10000 / v) + "/100 m" : cz(v * .036) + " km/h", 1], ["alt", "Výška", "--gold", v => r0(v) + " m"], ["cad", run ? "Kadence" : "Záběry a kadence", "--strength", v => v + "/min"], ["w", "Běžecký výkon", "--good", v => v + " W"]].filter(q => r[q[0]] && !(q[0] === "w" && !run));
  rt.hidden = !r.route; const W = Math.max(280, box.clientWidth || 700), h = 92, n = 120, x = i => 6 + i / (n - 1) * (W - 12);
  box.innerHTML = LN.map(([k, nm, c, f]) => { const d = r[k], q = d.filter(v => v != null && (k !== "v" || v > 30)); if (!q.length) return ""; let lo = Math.min(...q), hi = Math.max(...q); if (hi - lo < 6) { lo -= 3; hi += 3; } const y = v => 8 + (hi - clamp(v, lo, hi)) / (hi - lo) * (h - 16); const pts = d.map((v, i) => v == null ? null : [x(i), y(v)]).filter(Boolean);
    const zb = k === "hr" ? (a.sport === "bike" ? ZN.hrB : ZN.hr).map(([p, e], z) => { const t = Math.min(hi, e ?? hi), b = Math.max(lo, p ?? lo); return t > b ? `<rect x="0" y="${y(t)}" width="${W}" height="${y(b) - y(t)}" fill="var(--z${z + 1})" opacity=".2"/>` : ""; }).join("") : "";
    return `<div class="ln"><span>${nm}</span><b data-k="${k}" style="color:var(${c})"></b><svg viewBox="0 0 ${W} ${h}" width="${W}" height="${h}" aria-hidden="true">${zb}<path d="${pathOf(pts)}L${pts[pts.length - 1][0]},${h}L${pts[0][0]},${h}Z" fill="var(${c})" opacity=".13"/><path d="${pathOf(pts)}" fill="none" stroke="var(${c})" stroke-width="2"/><line class="cur" y1="0" y2="${h}" stroke="var(--ink)"/></svg></div>`; }).join("") + `<label class="scrub" for="recPos">Pozice v tréninku <output id="recT"></output><input type="range" id="recPos" min="0" max="${n - 1}" value="0"></label>`;
  if (r.route) { const mx = Math.max(...r.route.map(p => p[0])), my = Math.max(...r.route.map(p => p[1])); rt.innerHTML = `<svg viewBox="-40 -40 ${mx + 80} ${my + 80}" role="img" aria-label="Tvar trasy"><path d="${pathOf(r.route)}" fill="none" stroke="var(--ice)" stroke-opacity=".22" stroke-width="26" stroke-linejoin="round"/><path d="${pathOf(r.route)}" fill="none" stroke="var(--ice)" stroke-width="7" stroke-linejoin="round"/><circle id="recDot" r="20" fill="var(--gold)"/></svg>`; }
  const set = i => { $("#recPos").value = i; box.querySelectorAll(".cur").forEach(l => { l.setAttribute("x1", x(i)); l.setAttribute("x2", x(i)); }); LN.forEach(([k, , , f]) => { const e = box.querySelector(`[data-k="${k}"]`); if (e) e.textContent = r[k][i] == null ? "–" : f(r[k][i]); }); $("#recT").textContent = fmtT(r.s * i / (n - 1) / 60); const p = r.route?.[Math.min(i, r.route.length - 1)]; if (p) { $("#recDot").setAttribute("cx", p[0]); $("#recDot").setAttribute("cy", p[1]); } };
  $("#recPos").addEventListener("input", e => { clearInterval(recTimer); set(+e.target.value); });
  box.onpointermove = e => { if (e.pointerType !== "mouse" || e.target.closest(".scrub")) return; const q = box.getBoundingClientRect(); set(clamp(Math.round((e.clientX - q.left) / q.width * (n - 1)), 0, n - 1)); };
  const pb = $("#recPlay"); pb.hidden = false; pb.textContent = "Přehrát"; pb.onclick = () => { if (pb.textContent === "Zastavit") { clearInterval(recTimer); pb.textContent = "Přehrát"; return; } let i = +$("#recPos").value >= n - 1 ? 0 : +$("#recPos").value; pb.textContent = "Zastavit"; clearInterval(recTimer); recTimer = setInterval(() => { if (i >= n - 1 || !$("#recPos")) { clearInterval(recTimer); pb.textContent = "Přehrát"; return; } set(++i); }, 90); };
  const hi = r.hr ? r.hr.indexOf(Math.max(...r.hr.filter(v => v != null))) : 60; set(Math.max(0, hi));
}
function renderSpo2() { const d = S.m.days.slice(-60).map(q => ({ date: q.date, v: q.w?.spo2 })), v = d.map(q => q.v).filter(Boolean); if (!v.length) { $("#spo2").innerHTML = `<p class="note">Okysličení přibude s další synchronizací.</p>`; return; } lineChart($("#spo2"), { data: d, H: 170, label: "Noční okysličení krve", series: [{ key: "v", color: "ice", w: 2 }], tip: q => `<div><span>SpO₂</span><span>${q.v ? cz(q.v) + " %" : "–"}</span></div>` }); $("#spo2Txt").textContent = `Průměr za 60 nocí ${cz(mean(v))} %, nejmíň ${cz(Math.min(...v))} %. Měření ze zápěstí je orientační a není to zdravotnický přístroj. Kdyby průměr klesl pod 92 % na víc nocí, řekni to lékaři.${diffDays(d.filter(q => q.v).pop().date, TODAY) > 5 ? ` Od ${fmtD(d.filter(q => q.v).pop().date)} hodinky okysličení neposílají, nejspíš je v nich vypnuté.` : ""}`; }

/* ---------------- Věty nad obrazovkami, svaly, sporty, kalendář ---------------- */
const pct = (a, b) => b ? r0(a / b * 100) : 0;
const planHours = p => ({ plan: p.days.reduce((a, d) => a + d.items.reduce((x, i) => x + (i.sport === "other" ? 0 : i.mins || 0), 0), 0) / 60, done: S.acts.filter(a => a.date >= p.mon && a.date <= addDays(p.mon, 6)).reduce((a, x) => a + x.dur, 0) / 60 });
const nextItem = p => { for (const d of p.days) { if (d.date < TODAY || (d.date === TODAY && actsOn(TODAY).length)) continue; const it = d.items.find(i => i.sport !== "other"); if (it) return { d: d.date, it }; } return null; };
function renderSay() {
  const m = S.m, d = m.last, set = (v, a, b, p) => { if (!$("#h_" + v)) return; $("#h_" + v).innerHTML = `${esc(a)} <span>${esc(b)}</span>`; if (p != null) $("#p_" + v).textContent = p; };
  const X = racePotential(), R = m.race, goal = X.ok ? X.pot.reduce((a, q) => a + mean(q), 0) + X.trans[1] : null;
  set("zavod", R && R.left >= 0 ? `${R.left} dní do závodu.` : "Vyber si závod.", goal ? `Cíl je ${fmtT(goal)}.` : "Datum zadáš v nastavení.");
  const P = currentPlan(), H = planHours(P), N = nextItem(P);
  if (!H.plan) set("plan", "Regenerační týden.", "Teď rozhoduje odpočinek."); else set("plan", `${cz(H.done)} z ${cz(H.plan)} hodin hotovo.`, N ? `Dál ${N.it.title.split(" – ")[0].toLowerCase()}${N.d === TODAY ? " dnes" : N.d === addDays(TODAY, 1) ? " zítra" : ""}.` : "Týden je splněný.");
  const wk = d.ctl - (m.days[m.days.length - 8]?.ctl ?? d.ctl), E = engineSeries(), e = E[E.length - 1];
  set("vykon", `Kondice je ${r0(d.ctl)}.`, Math.abs(wk) < .3 ? "Drží se." : `${wk > 0 ? "Roste" : "Klesá"} o ${dec(Math.abs(wk), 1)} za týden.`, `Únava ${r0(d.atl)}, forma ${r0(d.tsb)}${e ? `, motor ${dec(e.l, 1)} l kyslíku za minutu` : ""}.`);
  const w = weightModel(); set("telo", w ? `${cz(w.last.w)} kg.` : "Tvoje tělo.", w?.T ? w.last.w > w.T.hi ? `Do cíle zbývá ${cz(w.last.w - w.T.hi)} kg.` : "Jsi v cílovém pásmu." : "Přidej první měření.", w ? `Poslední vážení ${fmtD(w.last.date)} Svaly, tuk, holeně a regenerace na jednom místě.` : "");
  const sl = m.days.slice(-7).map(q => q.w?.sleep).filter(Boolean), s7 = sl.length ? mean(sl) : null;
  set("spanek", s7 ? `Spíš ${cz(s7)} h.` : "Spánek.", s7 ? s7 >= 8 ? "To je přesně ono." : `Do osmi hodin chybí ${r0((8 - s7) * 60)} min.` : "Čekám na data.");
  const A = S.acts.filter(a => diffDays(a.date, TODAY) < 28), h = A.reduce((a, x) => a + x.dur, 0) / 60; set("zaznam", `${A.length} tréninků za 28 dní.`, `${r0(h)} hodin práce.`, "Přehraj si kterýkoli z nich vteřinu po vteřině.");
  set("data", S.source === "user" ? "Hodinky jsou napojené." : "Ukázková data.", S.source === "user" ? "Data chodí ráno a večer." : "Čekám na tvoje.", `${S.acts.length} tréninků a ${S.well.length} dní měření v kokpitu.`);
}
const MUSC = {
  delt: "M66 100c-10 2-20 12-21 30 6 2 13-2 17-10 3-7 6-14 4-20Z", chest: "M108 102c-14-6-32-4-38 4-4 12 0 26 10 30 12 4 24 2 28-4Z", arm: "M59 128c-6 4-11 16-12 32 4 6 10 4 12-2 4-10 5-22 0-30Z",
  abs: "M108 142c-8 2-16 2-20 0-2 26 0 56 8 84 4 6 9 10 12 10Z", quad: "M76 246c-6 30-6 64-1 94 6 8 18 8 23 0 5-28 8-54 6-80Z", shin: "M76 360c-3 26 2 54 6 84h6c2-26 6-54 5-82-5 6-13 4-17-2Z",
  trap: "M108 88c-8 2-24 8-38 12 12 8 26 16 38 44Z", lat: "M70 112c-3 22 4 50 12 72 8-2 20-10 26-18v-18c-10-26-24-34-38-36Z", low: "M86 188c8-4 16-10 22-18v54c-8 0-18 0-24-2 1-12 2-22 2-34Z",
  glute: "M80 228c-8 12-10 30-6 44 10 8 26 6 34-4v-40c-8 0-18 2-28 0Z", ham: "M74 282c-4 22-4 42 0 64 6 6 18 6 23 0 5-24 9-46 9-68-10 8-22 10-32 4Z", calf: "M74 356c-6 22-3 44 5 62 6 4 12 2 14-4 5-18 5-40 3-58-6 6-16 6-22 0Z"
};
const MNAME = { delt: "ramena", chest: "prsa", arm: "paže", abs: "břicho", quad: "přední stehna", shin: "holeně", trap: "trapézy", lat: "záda", low: "bedra", glute: "hýždě", ham: "zadní stehna", calf: "lýtka" };
const MW = {
  swim: { delt: 1, lat: 1, arm: .8, chest: .6, trap: .6, abs: .5, low: .3, glute: .3, quad: .2, calf: .2 }, bike: { quad: 1, glute: .8, ham: .5, calf: .5, low: .4, shin: .2, abs: .2 },
  run: { calf: 1, ham: .8, quad: .8, glute: .8, shin: .7, abs: .3, low: .3 }, strength: Object.fromEntries(Object.keys(MNAME).map(k => [k, k === "shin" ? .3 : .6])), other: { quad: .3, glute: .3, ham: .3, calf: .3, abs: .2, low: .2 }
};
function renderMuscles() {
  const L = {}; for (const k in MUSC) L[k] = 0;
  for (const a of S.acts) if (diffDays(a.date, TODAY) < 7) for (const [k, w] of Object.entries(MW[a.sport] || MW.other)) L[k] += (a.tss || 0) * w;
  const col = v => v < 8 ? "rgb(255 255 255/.16)" : v < 60 ? "var(--m1)" : v < 110 ? "var(--m2)" : v < 170 ? "var(--m3)" : "var(--m4)", body = Object.values(BODY).map(p => `<path d="${p}" fill="#a9c4ff" fill-opacity=".2"/>`).join("");
  const fig = (n, K) => { const h = K.map(k => `<path d="${MUSC[k]}" fill="${col(L[k])}" fill-opacity=".88" stroke="#0b1330" stroke-width="1.2"><title>${MNAME[k]}: ${r0(L[k])}</title></path>`).join(""); return `<figure><svg viewBox="14 8 192 466" role="img" aria-label="${n}">${body}${h}<g transform="translate(220) scale(-1 1)">${h}</g>${K.includes("abs") ? `<path d="M97 160h26M97 180h26M99 200h22" stroke="#0b1330" stroke-width="1.6" stroke-opacity=".6"/>` : ""}</svg>${n}</figure>`; };
  $("#mus").innerHTML = fig("Zepředu", ["delt", "chest", "arm", "abs", "quad", "shin"]) + fig("Zezadu", ["trap", "lat", "delt", "arm", "low", "glute", "ham", "calf"]);
  const T = Object.entries(L).sort((a, b) => b[1] - a[1]); $("#musTxt").textContent = T[0][1] < 8 ? "Za posledních 7 dní není co zobrazit." : `Nejvíc dostaly ${T.slice(0, 3).map(t => MNAME[t[0]]).join(", ")}, nejmíň ${MNAME[T[T.length - 1][0]]}. Hodinky neposílají jednotlivé cviky, posilovnu proto rozkládám rovnoměrně.`;
}
function renderDonut() {
  const A = S.acts.filter(a => diffDays(a.date, TODAY) < 90), t = {}; let all = 0; for (const a of A) { t[a.sport] = (t[a.sport] || 0) + a.dur; all += a.dur; }
  const L = Object.entries(t).sort((a, b) => b[1] - a[1]); let p = 0; const g = L.map(([k, v]) => { const f = p; p += v / all * 100; return `${COL[k]} ${f}% ${p}%`; }).join(",");
  $("#donut").innerHTML = all ? `<div class="ring" style="background:conic-gradient(${g})"><b>${r0(all / 60)}<small>hodin</small></b></div><ul>${L.map(([k, v]) => `<li><i style="background:${COL[k]}"></i>${SPORTS[k]}<b>${pct(v, all)} %</b></li>`).join("")}</ul>` : `<p class="note">Zatím bez tréninků.</p>`;
}
let blokI = -1;
function renderBlok() {
  const B = S.blok; $("#blokCard").hidden = !B; if (!B) return;
  const W = B.weeks, sum = (w, f) => w.days.reduce((a, d) => a + d.items.reduce((x, i) => x + (f(i) ? i.mins || 0 : 0), 0), 0), n = W.findIndex(w => addDays(w.mon, 6) >= TODAY);
  if (blokI < 0 || blokI >= W.length) blokI = n < 0 ? W.length - 1 : n;
  const w = W[blokI], top = Math.max(...W.map(q => sum(q, i => i.sport === "run")));
  $("#blokT").textContent = `Blok: ${B.title}`; $("#blokS").textContent = `${W.length} týdnů, ${fmtD(W[0].mon)}–${fmtD(addDays(W[W.length - 1].mon, 6))} Sloupce jsou minuty běhu. Klepni na týden.`;
  $("#blokW").innerHTML = W.map((q, i) => { const m = sum(q, x => x.sport === "run"); return `<button type="button" data-i="${i}" aria-pressed="${i === blokI}" aria-label="Týden ${i + 1}, ${esc(q.name)}, běh ${m} minut"><b>${m}</b><i style="height:${r0(10 + m / top * 54)}px"></i><span>${i + 1}. týden</span></button>`; }).join("");
  $("#blokN").innerHTML = `<b>${blokI + 1}. týden, ${esc(w.name)}.</b> ${esc(w.note)} Celkem ${cz(sum(w, i => i.sport !== "other") / 60)} h a k tomu pátek a sobota podle tebe.`;
  $("#blokD").innerHTML = w.days.map((d, i) => `<div class="day${d.date === TODAY ? " is-today" : ""}"><h4><span>${DOW[i]}</span><span class="note">${fmtD(d.date)}</span></h4>${d.items.map(x => itemHTML(x, false)).join("") || `<div class="rest">Volno</div>`}</div>`).join("");
}
function renderPlanBoard() {
  renderBlok();
  const P = currentPlan(), start = addDays(TODAY, -dowMon(TODAY) - 14);
  $("#calT").textContent = "Dva týdny zpátky, čtyři dopředu"; let s = DOW.map(d => `<span>${d}</span>`).join("");
  for (let i = 0; i < 42; i++) { const d = addDays(start, i); const ac = actsOn(d), pl = d >= TODAY && !ac.length ? ((d > addDays(P.mon, 6) ? weekFor(addDays(d, -dowMon(d))) : P)?.days.find(q => q.date === d)?.items || []).filter(q => q.sport !== "other") : [];
    s += `<div class="cd${d === TODAY ? " now" : ""}">${i && +d.slice(8) > 1 ? +d.slice(8) : fmtD(d)}${ac.slice(0, 3).map(a => `<i style="background:${COL[a.sport]}" title="${esc(a.name)}">${SPORTS[a.sport]} ${r0(a.dur)} min</i>`).join("")}${pl.slice(0, 2).map(q => `<i class="pl" style="border-color:${COL[q.sport]}" title="${esc(q.title)}">${SPORTS[q.sport]} ${q.mins} min</i>`).join("")}</div>`; }
  $("#cal").innerHTML = s;
}

function renderBoards() {
  if (cur && document.body.classList.contains("cil") !== (bgMode() === "cil")) { const v = cur; cur = ""; mark(v); }
  renderTrener(); renderSay(); renderMuscles(); renderDonut(); renderPlanBoard(); renderHolo(); renderShin(); renderMotor(); renderDyn(); renderCurves(); renderSplits(); renderSpo2();
  const last = [...S.acts.map(a => a.date), ...S.well.map(w => w.date)].filter(d => d <= TODAY).sort().pop(); $("#todayDate").textContent = fmtDL(TODAY); $("#lastData").textContent = last ? (last === TODAY ? "data z dneška" : "data do " + fmtD(last)) : "";
  if (S.source === "user") document.body.classList.remove("boot");
  if (S.db && S.source === "user" && !S.recReady) { S.recReady = true; if (cur === "vykon") openRec(S.recId); }
  const n = S.m.insights.length; $("#insMore").hidden = n <= 3; $("#insMore").textContent = $("#insights").classList.contains("all") ? "Jen nejdůležitější" : `Ukázat všech ${n}`;
}
Object.assign(GLOSS, {
  gate: { t: "Ranní semafor", d: "Počítá signály, které jsou proti tvému normálu mimo: HRV, klidový tep, spánek pod 6 hodin a energii 1–2. Jeden je oranžová, dva a víc červená. První dobrý den po červené je ještě oranžový.", dir: "mid", dirText: "Holeně se řeší zvlášť: 3/10 bez rychlosti, 4/10 a víc bez běhu." },
  ladder: { t: "Nejdelší běh týdne", d: "Jak dlouhý byl nejdelší běh v každém týdnu a kam roste podle plánu. Strop je nejdelší běh za posledních 30 dní plus 10 %.", dir: "up", dirText: "Roste pomalu a bez skoků." },
  t5: { t: "Test 5 km", d: "Jednou za blok na čas, v odlehčeném týdnu. Z výsledku se přepočítají tempa všech dalších intervalů a prahu.", dir: "down" },
  sezona: { t: "Sezona", d: "Šest kroků k závodu. Každý má jeden hlavní cíl a podmínku, po které jdeš dál. Týdny se skládají podle aktuálního kroku a podle toho, co jsi opravdu odtrénoval.", dir: "mid" },
  score: { t: "Co tě posune", d: "Čísla, která teď nejvíc rozhodují o výsledku na závodě, proti cíli aktuálního bloku.", dir: "up" },
  fuel: { t: "Kdy a co jíst", d: "Množství počítám na cílovou hmotnost a podle dnešního tréninku. Příklady jsou orientační.", dir: "mid" },
  dyn_cad: { t: "Kadence", d: "Počet kroků za minutu, oběma nohama. Kratší a častější krok zmenšuje náraz při dopadu.", dir: "up", dirText: "Mírně vyšší je pro holeně lepší. Zvyšuj po 5 %." },
  dyn_gct: { t: "Kontakt se zemí", d: "Jak dlouho je noha při každém kroku na zemi. Klesá s rychlostí a pružností.", dir: "down", r: "Rekreační běžci zhruba 250–320 ms." },
  dyn_vr: { t: "Vertikální poměr", d: "Výška odskoku proti délce kroku. Ukazuje, kolik energie ztrácíš pohybem nahoru.", dir: "down", r: "Pod 8 % velmi dobré, 8–10 % běžné." },
  dyn_step: { t: "Délka kroku", d: "Vzdálenost jednoho kroku. Přirozeně roste, když zrychluješ.", dir: "mid", dirText: "Sama o sobě není cíl. Příliš dlouhý krok brzdí a zatěžuje holeně." },
  hrc: { t: "Křivka tepu", d: "Nejvyšší průměrný tep, který jsi v běhu udržel po danou dobu. Modrá je za rok, červená za posledních 42 dní.", dir: "mid", dirText: "Sama není lepší ani horší. Hodnota kolem 30 minut odpovídá prahu." },
  motor: { t: "Celkový motor", d: "VO2max krát hmotnost. Ukazuje, jestli roste samotná výkonnost, nebo VO2max stoupá jen díky hubnutí.", dir: "up" },
  spo2: { t: "Okysličení krve (SpO₂)", d: "Průměr z noci podle hodinek.", dir: "up", r: "Běžně 95–100 %. Zápěstí umí měřit níž, než je skutečnost." },
  muscles: { t: "Zatížení svalů", d: "Zátěž každého tréninku rozdělená na svaly, které daný sport nejvíc používá. Je to odhad, ne měření.", dir: "mid", dirText: "Růžové svaly potřebují den dva klidu. Dlouho nezatížené si řekni v posilovně." },
  shinrun: { t: "Holeně a běh", d: "Sloupce jsou bolest z ranního check-inu, červené tečky dny, kdy jsi běžel. Větší tečka je delší běh.", dir: "down" }
});

/* ---------------- Start ---------------- */
async function initBoards() {
  addEventListener("hashchange", route);
  let t, w0 = innerWidth; addEventListener("resize", () => { if (innerWidth === w0) return; w0 = innerWidth; clearTimeout(t); t = setTimeout(() => { go(cur, false); redraw(); if (cur === "vykon") openRec(S.recId); }, 150); });
  $("#jarvisBtn").onclick = () => document.body.classList.contains("jarvis") ? closeJarvis() : openJarvis(); $("#jClose").onclick = closeJarvis;
  addEventListener("keydown", e => { if (e.key === "Escape" && document.body.classList.contains("jarvis") && !document.body.classList.contains("solo")) closeJarvis(); });
  $("#jAsk").onclick = () => { openJarvis(); $("#q").focus(); }; $("#jSpeak").onclick = e => speak($("#verdict").textContent + " " + $("#jsay").textContent, e.target);
  $("#jLoud").checked = loud; $("#jLoud").onchange = e => { loud = e.target.checked; try { localStorage.setItem("tk_loud", loud ? "1" : "0"); } catch (err) {} };
  $("#holoSeg").onclick = e => { const b = e.target.closest("button"); if (b) { holoMode = b.dataset.h; renderHolo(); } };
  $("#insMore").onclick = () => { $("#insights").classList.toggle("all"); renderBoards(); };
  $("#acts").addEventListener("click", e => { const b = e.target.closest("[data-open]"); if (b) { openRec(b.dataset.open); $("#recCard").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" }); } });
  $("#noDef").onclick = () => { S.profile = { ...S.profile, noDeficit: S.profile.noDeficit === TODAY ? "" : TODAY }; render(); saveProfile(); };
  $("#blokW").onclick = e => { const b = e.target.closest("button"); if (b) { blokI = +b.dataset.i; renderBlok(); $(`#blokW [data-i="${blokI}"]`).focus(); } };
  $("#p_bg").onchange = e => { S.profile = { ...S.profile, bg: e.target.value }; const v = cur; cur = ""; mark(v); saveProfile(); };
  initTrener(); initJump(); initCarousel(); route();
  if (!window.claude?.use) return;
  if (S.source === "demo") { document.body.classList.add("boot"); setTimeout(() => document.body.classList.remove("boot"), 10000); }
  window.claude.use("db").then(db => db?.doc("perf/curves").onSnapshot(s => { S.curves = s.exists ? s.data() : null; if (S.m) renderCurves(); }, () => {})).catch(() => {});
  window.claude.use("tts").then(v => { if (!v) return; tts = v; document.body.classList.add("voice"); v.onState(({ state }) => { setOrb(state === "speaking" ? "speak" : ""); $("#jSpeak").textContent = state === "speaking" ? "Ticho" : "Přečíst nahlas"; }); }).catch(() => {});
}
loadLocal(); initTips(); initUI(); initProfile(); initCoach(); applyData(); initBoards(); initDB();
