#!/usr/bin/env python3
"""Stáhne aktivity a wellness z intervals.icu a připraví měsíční dokumenty pro Triatlon Kokpit.

Použití:  python3 -I sync/intervals_sync.py <athlete_id> <out_dir> [pocet_mesicu]

API klíč se nikde neuvádí: v Claude Code cloud prostředí ho do požadavků
na intervals.icu vkládá síťová proxy. Pro jiné prostředí nastav proměnnou
INTERVALS_API_KEY.

Výstup: <out_dir>/activities-YYYY-MM.json a <out_dir>/wellness-YYYY-MM.json,
každý ve tvaru {"month": "YYYY-MM", "items": [...]}. Zapisuje se do databáze
artefaktu do kolekcí "activities", "wellness" a "streams" s doc_id = YYYY-MM
a perf-curves.json do dokumentu perf/curves.
Stahuje celé měsíce, takže dokument měsíce lze vždy celý přepsat (set).
"""
import base64, collections, concurrent.futures, datetime, json, math, os, sys, urllib.error, urllib.request

SPORT = {"Swim": "swim", "OpenWaterSwim": "swim", "Ride": "bike", "VirtualRide": "bike",
         "MountainBikeRide": "bike", "GravelRide": "bike", "TrackRide": "bike", "Cyclocross": "bike",
         "Run": "run", "VirtualRun": "run", "TrailRun": "run", "WeightTraining": "strength"}


def get(url):
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "triatlon-kokpit-sync/1.0"})
    key = os.environ.get("INTERVALS_API_KEY")
    if key:
        req.add_header("Authorization", "Basic " + base64.b64encode(f"API_KEY:{key}".encode()).decode())
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def convert_activity(x):
    sport = SPORT.get(x.get("type"), "other")
    secs = x.get("moving_time") or x.get("elapsed_time") or 0
    if not secs:
        return None
    dur = round(secs / 60)
    dist = round((x.get("distance") or 0) / 1000, 2 if sport == "swim" else 1)
    z = x.get("icu_hr_zone_times")
    if z:
        zz = [s / 60 for s in z[:5]] + [0] * max(0, 5 - len(z))
        zz[4] += sum(z[5:]) / 60
        z = [round(v) for v in zz]
    tss = x.get("icu_training_load")
    a = {"id": "icu-" + str(x["id"]), "date": x["start_date_local"][:10], "sport": sport,
         "name": (x.get("name") or x.get("type") or "Trénink")[:80], "type": x.get("type"),
         "dur": dur, "dist": dist, "tss": round(tss if tss is not None else dur * 0.5),
         "hr": x.get("average_heartrate"), "maxHr": x.get("max_heartrate"),
         "elev": round(x.get("total_elevation_gain") or 0), "z": z}
    extra = {"w": x.get("icu_average_watts"), "np": x.get("icu_weighted_avg_watts"),
             "ef": x.get("icu_efficiency_factor"), "dec": x.get("decoupling"),
             "spd": x.get("average_speed"), "cad": x.get("average_cadence"),
             "kcal": x.get("calories"), "rpe": x.get("icu_rpe") or x.get("perceived_exertion"),
             "eftp": x.get("icu_rolling_ftp"), "trainer": x.get("trainer"),
             # dynamika běhu z hodinek: kontakt se zemí (ms), vertikální oscilace (mm), vertikální poměr (%), délka kroku (mm)
             "gct": x.get("average_stance_time"), "vo": x.get("average_vertical_oscillation"),
             "vr": x.get("average_vertical_ratio"), "step": x.get("average_step_length"),
             "gap": x.get("gap"), "temp": x.get("average_temp")}
    for k, v in extra.items():
        if v is not None and v is not False:
            a[k] = round(v, 3) if isinstance(v, float) else v
    return a


def convert_wellness(w):
    e = {"date": w["id"]}
    if w.get("hrv"): e["hrv"] = round(w["hrv"])
    if w.get("restingHR"): e["rhr"] = w["restingHR"]
    if w.get("sleepSecs"): e["sleep"] = round(w["sleepSecs"] / 3600, 1)
    if w.get("sleepScore"): e["sleepScore"] = round(w["sleepScore"])
    if w.get("weight"): e["weight"] = w["weight"]
    if w.get("steps"): e["steps"] = w["steps"]
    if w.get("stress"): e["stress"] = round(w["stress"])
    if w.get("vo2max"): e["vo2max"] = w["vo2max"]
    if w.get("avgSleepingHR"): e["sleepHr"] = w["avgSleepingHR"]
    if w.get("respiration"): e["resp"] = w["respiration"]
    if w.get("spO2"): e["spo2"] = round(w["spO2"], 1)
    if w.get("floorsClimbed"): e["floors"] = w["floorsClimbed"]
    return e if len(e) > 1 else None


POINTS = 120  # bodů na záznam, aby se měsíc vešel do jednoho dokumentu databáze (256 KB)


def convert_streams(raw):
    """Sekundový záznam zmenší na POINTS bodů. Trasa je jen tvar bez zeměpisných souřadnic."""
    st = {x["type"]: x for x in raw}
    t = (st.get("time") or {}).get("data") or []
    if len(t) < 30:
        return None
    end, n = t[-1], len(t)
    edges, j = [], 0
    for k in range(POINTS):
        a = j
        while j < n and t[j] <= end * (k + 1) / POINTS:
            j += 1
        edges.append((a, j))
    def avg(name, mul=1, digits=0):
        d = (st.get(name) or {}).get("data")
        if not d or len(d) != n:
            return None
        out = []
        for a, b in edges:
            v = [x for x in d[a:b] if isinstance(x, (int, float))]
            out.append((round(sum(v) / len(v) * mul, digits) if digits else round(sum(v) / len(v) * mul)) if v else None)
        return out if any(x for x in out) else None
    r = {"s": end, "hr": avg("heartrate"), "v": avg("velocity_smooth", 100), "cad": avg("cadence", 2),
         "alt": avg("fixed_altitude" if "fixed_altitude" in st else "altitude", 1, 1), "w": avg("watts")}
    g = st.get("latlng")
    if g and g.get("data") and g.get("data2") and len(g["data"]) == n:
        pts = [(g["data"][a], g["data2"][a]) for a, b in edges if a < n]
        pts = [q for q in pts if q[0] is not None and q[1] is not None]
        if len(pts) > 10:
            la = [q[0] for q in pts]; lo = [q[1] for q in pts]
            k = math.cos(math.radians(sum(la) / len(la)))
            size = max(max(la) - min(la), (max(lo) - min(lo)) * k) or 1
            r["route"] = [[round((y - min(lo)) * k / size * 1000), round((max(la) - x) / size * 1000)] for x, y in pts]
    return {k: v for k, v in r.items() if v is not None}


def hr_seconds(raw):
    """Kolik sekund na kterém tepu: [nejnižší tep, [sekundy po jednom tepu]]. Kokpit z toho počítá zóny podle profilu."""
    st = {x["type"]: x.get("data") or [] for x in raw}
    t, h = st.get("time") or [], st.get("heartrate") or []
    if len(t) < 30 or len(h) != len(t):
        return None
    c = collections.Counter()
    for i in range(1, len(t)):
        if isinstance(h[i], (int, float)) and h[i] > 30:
            c[round(h[i])] += min(max(t[i] - t[i - 1], 0), 10)  # delší mezera je pauza
    return [min(c), [round(c[b]) for b in range(min(c), max(c) + 1)]] if c else None


def convert_curves(athlete_base):
    """Nejlepší výkony běhu: tempo podle vzdálenosti a tep podle délky, za rok a za 42 dní."""
    out = {}
    pace = get(athlete_base + "/pace-curves.json?type=Run&curves=1y,42d&includeRanks=false")["list"]
    hr = get(athlete_base + "/hr-curves.json?type=Run&curves=1y,42d")["list"]
    for c in pace:
        rows = []
        for want in (400, 805, 1000, 1609, 3000, 5000, 10000, 15000):
            i = min(range(len(c["distance"])), key=lambda i: abs(c["distance"][i] - want), default=None)
            if i is not None and abs(c["distance"][i] - want) < want * 0.03:
                rows.append({"m": want, "s": c["values"][i]})
        out["pace_" + c["id"]] = rows
    for c in hr:
        out["hr_" + c["id"]] = [{"s": s, "v": v} for s, v in zip(c["secs"], c["values"])
                                if s in (5, 15, 30, 60, 120, 180, 300, 480, 600, 900, 1200, 1800, 2400, 3000, 3600, 5400, 7200) and v]
    return out


def main():
    athlete, out = sys.argv[1], sys.argv[2]
    months = int(sys.argv[3]) if len(sys.argv) > 3 else 2
    today = datetime.date.today()
    first = today.replace(day=1)
    for _ in range(months - 1):
        first = (first - datetime.timedelta(days=1)).replace(day=1)
    base = f"https://intervals.icu/api/v1/athlete/{athlete}"
    q = f"?oldest={first.isoformat()}&newest={today.isoformat()}"
    acts = get(base + "/activities" + q)
    well = get(base + "/wellness" + q)
    groups = {"activities": collections.defaultdict(list), "wellness": collections.defaultdict(list)}
    for x in acts:
        a = convert_activity(x)
        if a: groups["activities"][a["date"][:7]].append(a)
    for w in well:
        e = convert_wellness(w)
        if e: groups["wellness"][e["date"][:7]].append(e)
    os.makedirs(out, exist_ok=True)
    m = first
    written = []
    while m <= today:  # každý měsíc v rozsahu, i prázdný, aby se smazané aktivity propsaly
        k = m.strftime("%Y-%m")
        for name, g in groups.items():
            path = os.path.join(out, f"{name}-{k}.json")
            with open(path, "w") as f:
                json.dump({"month": k, "items": sorted(g.get(k, []), key=lambda i: i["date"])}, f, ensure_ascii=False)
            written.append(f"{name}/{k}: {len(g.get(k, []))}")
        m = (m + datetime.timedelta(days=32)).replace(day=1)
    # podrobné záznamy tréninků a křivky; když selžou, základní data výše jsou už hotová
    streams, sec = collections.defaultdict(dict), {}

    def load(x):
        try:
            raw = get(f"https://intervals.icu/api/v1/activity/{x['id']}/streams.json")
            return x, convert_streams(raw), hr_seconds(raw)
        except (urllib.error.URLError, ValueError, KeyError) as e:
            print("záznam přeskočen", x["id"], e, file=sys.stderr)
            return x, None, None

    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        for x, r, hh in pool.map(load, [x for x in acts if x.get("stream_types")]):
            if r:
                streams[x["start_date_local"][:7]]["icu-" + str(x["id"])] = r
            if hh:
                sec["icu-" + str(x["id"])] = hh
    for k, items in groups["activities"].items():
        for a in items:
            if a["id"] in sec:
                a["hh"] = sec[a["id"]]
        with open(os.path.join(out, f"activities-{k}.json"), "w") as f:
            json.dump({"month": k, "items": sorted(items, key=lambda i: i["date"])}, f, ensure_ascii=False)
    for k, items in streams.items():
        with open(os.path.join(out, f"streams-{k}.json"), "w") as f:
            json.dump({"month": k, "items": items}, f, separators=(",", ":"))
        written.append(f"streams/{k}: {len(items)}")
    try:
        with open(os.path.join(out, "perf-curves.json"), "w") as f:
            json.dump(dict(convert_curves(base), updated=today.isoformat()), f)
        written.append("perf/curves: 1")
    except (urllib.error.URLError, ValueError, KeyError) as e:
        print("křivky přeskočeny", e, file=sys.stderr)
    print("\n".join(written))


if __name__ == "__main__":
    main()
