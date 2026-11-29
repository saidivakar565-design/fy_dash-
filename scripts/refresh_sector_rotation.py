#!/usr/bin/env python3
"""Refresh data/sector_rotation.json from public NSE constituent lists and Yahoo daily bars.

No API keys. If NSE blocks this host, keep data/constituents.json and mark the
output stale. The Swing Lab radar snapshot is preserved as-is (not recomputed).
"""
from __future__ import annotations

import csv
import io
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUT = DATA / "sector_rotation.json"
CONST_PATH = DATA / "constituents.json"

IST = timezone(timedelta(hours=5, minutes=30))

NSE_HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "text/csv,application/json,*/*",
    "Referer": "https://www.nseindia.com/",
    "Accept-Language": "en-IN,en;q=0.9",
}
YAHOO_HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "application/json",
}

# Official lists shown in Sectors → Stocks (bubble chart uses the 20 short names below).
INDEX_SOURCES = [
    ("Nifty India Defence", "https://nsearchives.nseindia.com/content/indices/ind_niftyindiadefence_list.csv", "thematic"),
    ("Nifty India Railways PSU", "https://nsearchives.nseindia.com/content/indices/ind_niftyIndiaRailwaysPSU_list.csv", "thematic"),
    ("Nifty India Tourism", "https://www.niftyindices.com/IndexConstituent/ind_niftyIndiaTourism_list.csv", "thematic"),
    ("Nifty Capital Markets", "https://nsearchives.nseindia.com/content/indices/ind_niftyCapitalMarkets_list.csv", "thematic"),
    ("Nifty Cement", "https://nsearchives.nseindia.com/content/indices/ind_niftyCement_list.csv", "thematic"),
    ("Nifty Energy", "https://nsearchives.nseindia.com/content/indices/ind_niftyenergylist.csv", "thematic"),
    ("Nifty Infrastructure", None, "thematic"),  # official CSV not published; keep cache
    ("Nifty Auto", "https://nsearchives.nseindia.com/content/indices/ind_niftyautolist.csv", "sectoral"),
    ("Nifty Bank", "https://nsearchives.nseindia.com/content/indices/ind_niftybanklist.csv", "sectoral"),
    ("Nifty Private Bank", "https://nsearchives.nseindia.com/content/indices/ind_nifty_privatebanklist.csv", "sectoral"),
    ("Nifty PSU Bank", "https://nsearchives.nseindia.com/content/indices/ind_niftypsubanklist.csv", "sectoral"),
    ("Nifty Financial Services", "https://nsearchives.nseindia.com/content/indices/ind_niftyfinancelist.csv", "sectoral"),
    ("Nifty FMCG", "https://nsearchives.nseindia.com/content/indices/ind_niftyfmcglist.csv", "sectoral"),
    ("Nifty IT", "https://nsearchives.nseindia.com/content/indices/ind_niftyitlist.csv", "sectoral"),
    ("Nifty Media", "https://nsearchives.nseindia.com/content/indices/ind_niftymedialist.csv", "sectoral"),
    ("Nifty Metal", "https://nsearchives.nseindia.com/content/indices/ind_niftymetallist.csv", "sectoral"),
    ("Nifty Pharma", "https://nsearchives.nseindia.com/content/indices/ind_niftypharmalist.csv", "sectoral"),
    ("Nifty Healthcare", "https://nsearchives.nseindia.com/content/indices/ind_niftyhealthcarelist.csv", "sectoral"),
    ("Nifty Realty", "https://nsearchives.nseindia.com/content/indices/ind_niftyrealtylist.csv", "sectoral"),
    ("Nifty Consumer Durables", "https://nsearchives.nseindia.com/content/indices/ind_niftyconsumerdurableslist.csv", "sectoral"),
    ("Nifty Oil & Gas", "https://nsearchives.nseindia.com/content/indices/ind_niftyoilgaslist.csv", "sectoral"),
    ("Nifty Chemicals", "https://nsearchives.nseindia.com/content/indices/ind_niftyChemicals_list.csv", "sectoral"),
    ("Nifty MidSmall Financial Services", "https://nsearchives.nseindia.com/content/indices/ind_niftymidsmallfinancailservice_list.csv", "sectoral"),
    ("Nifty MidSmall Healthcare", "https://nsearchives.nseindia.com/content/indices/ind_niftymidsmallhealthcare_list.csv", "sectoral"),
    ("Nifty MidSmall IT & Telecom", "https://nsearchives.nseindia.com/content/indices/ind_niftymidsmallitAndtelecom_list.csv", "sectoral"),
    ("Nifty500 Healthcare", "https://nsearchives.nseindia.com/content/indices/ind_nifty500Healthcare_list.csv", "sectoral"),
    ("Nifty Commodities", "https://nsearchives.nseindia.com/content/indices/ind_niftycommoditieslist.csv", "other"),
    ("Nifty Consumption", "https://nsearchives.nseindia.com/content/indices/ind_niftyconsumptionlist.csv", "other"),
    ("Nifty Services Sector", "https://nsearchives.nseindia.com/content/indices/ind_niftyservicelist.csv", "other"),
    ("Nifty CPSE", "https://nsearchives.nseindia.com/content/indices/ind_niftycpselist.csv", "other"),
    ("Nifty PSE", "https://nsearchives.nseindia.com/content/indices/ind_niftypselist.csv", "other"),
    ("Nifty MNC", "https://nsearchives.nseindia.com/content/indices/ind_niftymnclist.csv", "other"),
]

CHART_SECTORS = [
    ("Railways", "NIFTY INDIA RAILWAYS PSU", "Nifty India Railways PSU", "Industrials & PSU"),
    ("Energy", "NIFTY ENERGY", "Nifty Energy", "Commodities & energy"),
    ("Infra", "NIFTY INFRASTRUCTURE", "Nifty Infrastructure", "Industrials & PSU"),
    ("Cons Durables", "NIFTY CONSUMER DURABLES", "Nifty Consumer Durables", "Consumption"),
    ("Metal", "NIFTY METAL", "Nifty Metal", "Commodities & energy"),
    ("Tourism", "NIFTY INDIA TOURISM", "Nifty India Tourism", "Consumption"),
    ("Defence", "NIFTY INDIA DEFENCE", "Nifty India Defence", "Industrials & PSU"),
    ("Auto", "NIFTY AUTO", "Nifty Auto", "Consumption"),
    ("Chemicals", "NIFTY CHEMICALS", "Nifty Chemicals", "Commodities & energy"),
    ("PSU Bank", "NIFTY PSU BANK", "Nifty PSU Bank", "Financials"),
    ("Cap Markets", "NIFTY CAPITAL MARKETS", "Nifty Capital Markets", "Financials"),
    ("Realty", "NIFTY REALTY", "Nifty Realty", "Consumption"),
    ("FMCG", "NIFTY FMCG", "Nifty FMCG", "Consumption"),
    ("Fin Services", "NIFTY FINANCIAL SERVICES", "Nifty Financial Services", "Financials"),
    ("Healthcare", "NIFTY HEALTHCARE INDEX", "Nifty Healthcare", "Healthcare"),
    ("IT", "NIFTY IT", "Nifty IT", "Tech & media"),
    ("Bank", "NIFTY BANK", "Nifty Bank", "Financials"),
    ("Pharma", "NIFTY PHARMA", "Nifty Pharma", "Healthcare"),
    ("Media", "NIFTY MEDIA", "Nifty Media", "Tech & media"),
    ("Cement", "NIFTY CEMENT", "Nifty Cement", "Commodities & energy"),
]

GROUPS = ["Tech & media", "Financials", "Healthcare", "Consumption", "Commodities & energy", "Industrials & PSU"]

# Yahoo tickers for official sector indices (market-lab map + a few extra guesses).
YAHOO_INDEX = {
    "NIFTY 50": "^NSEI",
    "NIFTY BANK": "^NSEBANK",
    "NIFTY IT": "^CNXIT",
    "NIFTY AUTO": "^CNXAUTO",
    "NIFTY PHARMA": "^CNXPHARMA",
    "NIFTY FMCG": "^CNXFMCG",
    "NIFTY METAL": "^CNXMETAL",
    "NIFTY REALTY": "^CNXREALTY",
    "NIFTY ENERGY": "^CNXENERGY",
    "NIFTY PSU BANK": "^CNXPSUBANK",
    "NIFTY MEDIA": "^CNXMEDIA",
    "NIFTY INFRASTRUCTURE": "^CNXINFRA",
    "NIFTY FINANCIAL SERVICES": "NIFTY_FIN_SERVICE.NS",
    "NIFTY HEALTHCARE INDEX": "NIFTY_HEALTHCARE.NS",
    "NIFTY CONSUMER DURABLES": "NIFTY_CONSR_DURBL.NS",
}


def now_ist() -> datetime:
    return datetime.now(IST)


def log(msg: str) -> None:
    print(msg, flush=True)


def http_get(url: str, headers: dict, timeout: int = 25) -> bytes:
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def fetch_csv(url: str) -> list[dict]:
    raw = http_get(url, NSE_HEADERS)
    # Some NSE responses are UTF-8 with BOM
    text = raw.decode("utf-8-sig", errors="replace")
    # skip leading blank / title rows until we see a Symbol-like header
    lines = text.splitlines()
    start = 0
    for i, line in enumerate(lines[:8]):
        low = line.lower()
        if "symbol" in low or "ticker" in low:
            start = i
            break
    rows = list(csv.DictReader(io.StringIO("\n".join(lines[start:]))))
    out = []
    for r in rows:
        keys = {k.strip().lower(): k for k in r.keys() if k}
        sym_k = keys.get("symbol") or keys.get("ticker") or keys.get("scrip")
        name_k = keys.get("company name") or keys.get("company") or keys.get("security name") or keys.get("name")
        if not sym_k:
            continue
        sym = (r.get(sym_k) or "").strip()
        if not sym or sym.lower() == "symbol":
            continue
        out.append({"sym": sym, "name": (r.get(name_k) or "").strip() if name_k else ""})
    if len(out) < 3:
        raise ValueError(f"too few rows from {url}: {len(out)}")
    return out


def yahoo_daily(ticker: str, rng: str = "3mo") -> list[tuple[str, float]]:
    url = (
        "https://query1.finance.yahoo.com/v8/finance/chart/"
        + urllib.parse.quote(ticker)
        + f"?interval=1d&range={rng}&events=div%2Csplit"
    )
    last_err = None
    for attempt in range(3):
        try:
            raw = http_get(url, YAHOO_HEADERS, timeout=20)
            d = json.loads(raw)
            res = (d.get("chart") or {}).get("result") or []
            if not res:
                raise ValueError("empty yahoo result")
            r0 = res[0]
            ts = r0.get("timestamp") or []
            closes = ((r0.get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
            rows = []
            for t, c in zip(ts, closes):
                if c is None:
                    continue
                day = datetime.fromtimestamp(t, tz=timezone.utc).astimezone(IST).date().isoformat()
                rows.append((day, float(c)))
            if len(rows) < 5:
                raise ValueError("not enough bars")
            return rows
        except Exception as e:
            last_err = e
            time.sleep(0.8 * (attempt + 1))
    raise last_err  # type: ignore


def ret(bars: list[tuple[str, float]], sessions: int) -> float | None:
    if not bars or sessions < 1 or len(bars) < sessions + 1:
        return None
    last = bars[-1][1]
    prev = bars[-(sessions + 1)][1]
    if prev == 0:
        return None
    return round((last / prev - 1) * 100, 2)


def today_pct(bars: list[tuple[str, float]]) -> float | None:
    return ret(bars, 1)


def mean(vals: list[float | None]) -> float | None:
    xs = [v for v in vals if v is not None]
    if not xs:
        return None
    return round(sum(xs) / len(xs), 2)


def load_json(path: Path, default):
    if not path.exists():
        return default
    return json.loads(path.read_text())


def main() -> int:
    stale_notes: list[str] = []
    prev = load_json(OUT, {})
    cached = load_json(CONST_PATH, {"indices": {}})
    cached_ix = cached.get("indices") or {}

    # 1) Refresh constituent lists where possible
    new_const = {}
    nse_ok = 0
    nse_fail = 0
    for name, url, _kind in INDEX_SOURCES:
        cached_row = cached_ix.get(name) or {}
        if not url:
            if cached_row.get("symbols"):
                new_const[name] = dict(cached_row)
                new_const[name]["official"] = False
                stale_notes.append(f"{name}: official CSV not published, used cached membership")
            continue
        try:
            rows = fetch_csv(url)
            new_const[name] = {"source": url, "official": True, "symbols": rows}
            nse_ok += 1
            time.sleep(0.35)
        except Exception as e:
            nse_fail += 1
            log(f"NSE list failed for {name}: {type(e).__name__}")
            if cached_row.get("symbols"):
                new_const[name] = dict(cached_row)
                stale_notes.append(f"{name}: used cached membership (NSE/niftyindices fetch failed)")
            else:
                stale_notes.append(f"{name}: no membership list available")
            time.sleep(0.2)

    if nse_ok == 0 and nse_fail:
        stale_notes.append("All official constituent downloads failed; using last-good lists in the repo")

    # 2) Yahoo bars for Nifty, known index tickers, and every unique symbol
    bars: dict[str, list[tuple[str, float]]] = {}
    tickers: list[tuple[str, str]] = [("NIFTY50", "^NSEI")]
    for _short, index, official, _g in CHART_SECTORS:
        y = YAHOO_INDEX.get(index)
        if y:
            tickers.append((f"IDX:{index}", y))
    seen_sym = set()
    for name, row in new_const.items():
        for m in row.get("symbols") or []:
            sym = m["sym"]
            if sym in seen_sym:
                continue
            seen_sym.add(sym)
            tickers.append((sym, sym + ".NS"))

    failed_prices = 0
    for i, (key, ticker) in enumerate(tickers):
        try:
            bars[key] = yahoo_daily(ticker)
        except Exception as e:
            failed_prices += 1
            if failed_prices <= 12 or failed_prices % 25 == 0:
                log(f"Yahoo failed for {key} ({ticker}): {type(e).__name__}")
        if i % 20 == 19:
            time.sleep(0.6)
        else:
            time.sleep(0.12)

    if "NIFTY50" not in bars:
        stale_notes.append("Nifty 50 Yahoo bars missing")
        nifty_chg = {"today": None, "w1": None, "m1": None}
        nifty_last = ((prev.get("nifty") or {}).get("last"))
        last_session = prev.get("last_session")
        last_label = prev.get("last_session_label")
    else:
        nb = bars["NIFTY50"]
        last_session = nb[-1][0]
        nifty_last = round(nb[-1][1], 2)
        nifty_chg = {"today": today_pct(nb), "w1": ret(nb, 5), "m1": ret(nb, 21)}
        d = datetime.fromisoformat(last_session)
        last_label = d.strftime("%a %d %b %Y")  # e.g. Fri 27 Nov 2026

    # If last bar is older than 4 calendar days on a weekday run, flag stale
    try:
        if last_session:
            age = (now_ist().date() - datetime.fromisoformat(last_session).date()).days
            if age > 4:
                stale_notes.append(f"Last Yahoo session {last_session} is {age} days old")
    except Exception:
        pass

    priced_count = 0
    missing_count = 0

    def price_member(sym: str, name: str) -> dict:
        nonlocal priced_count, missing_count
        b = bars.get(sym)
        if not b:
            missing_count += 1
            return {"sym": sym, "name": name, "ltp": None, "pct": None}
        priced_count += 1
        return {"sym": sym, "name": name, "ltp": round(b[-1][1], 2), "pct": today_pct(b)}

    # 3) Chart sectors: prefer official index bars, else equal-weight members
    sectors = []
    for short, index, official, group in CHART_SECTORS:
        chg = {"today": None, "w1": None, "m1": None}
        src_key = f"IDX:{index}"
        if src_key in bars:
            b = bars[src_key]
            chg = {"today": today_pct(b), "w1": ret(b, 5), "m1": ret(b, 21)}
        else:
            mems = (new_const.get(official) or {}).get("symbols") or []
            series = [bars[m["sym"]] for m in mems if m["sym"] in bars]
            if series:
                chg = {
                    "today": mean([today_pct(b) for b in series]),
                    "w1": mean([ret(b, 5) for b in series]),
                    "m1": mean([ret(b, 21) for b in series]),
                }
                stale_notes.append(f"{short}: no Yahoo index ticker, used equal-weight members")
            else:
                stale_notes.append(f"{short}: no index or member prices")
        sectors.append({
            "name": short,
            "index": index,
            "official": official,
            "group": group,
            "n": len((new_const.get(official) or {}).get("symbols") or []),
            "size": None,
            "chg": chg,
        })

    # 4) Index tables
    indices = []
    chg_today_by_official = {s["official"]: (s["chg"] or {}).get("today") for s in sectors}
    for name, url, kind in INDEX_SOURCES:
        row = new_const.get(name) or {}
        members = [price_member(m["sym"], m.get("name") or "") for m in row.get("symbols") or []]
        chg = chg_today_by_official.get(name)
        if chg is None:
            chg = mean([m["pct"] for m in members])
        indices.append({
            "name": name,
            "kind": kind,
            "on_chart": any(s["official"] == name for s in sectors),
            "official": bool(row.get("official", True)) and url is not None,
            "source": row.get("source") or url,
            "count": len(members),
            "chg_pct": chg,
            "members": members,
        })

    # Preserve radar snapshot
    radar = (prev.get("radar") or {
        "included": False,
        "auto_refresh": False,
        "note": "No radar snapshot in this file.",
        "triggered": [],
        "ready": [],
        "open": [],
        "ready_count": 0,
        "triggered_count": 0,
        "open_count": 0,
    })
    radar["auto_refresh"] = False
    if not radar.get("note"):
        radar["note"] = "Swing Lab snapshot; the daily job does not recompute this list."

    if failed_prices:
        stale_notes.append(f"Yahoo bars missing for {failed_prices} of {len(tickers)} tickers")

    # Deduplicate stale notes, keep short
    uniq = []
    for n in stale_notes:
        if n not in uniq:
            uniq.append(n)

    generated = now_ist().strftime("%Y-%m-%d %H:%M IST")
    out = {
        "schema": 1,
        "last_session": last_session,
        "last_session_label": last_label,
        "generated_ist": generated,
        "stale": bool(uniq),
        "stale_notes": uniq,
        "sources": [
            "Official NSE / Nifty constituent CSVs (nsearchives.nseindia.com; Tourism from niftyindices.com)",
            "Yahoo Finance daily bars for last price and Today / 1W (5 sessions) / 1M (21 sessions) moves",
            "Nifty Infrastructure members from the repo cache when the official CSV is missing",
        ],
        "nifty": {"last": nifty_last, "chg": nifty_chg},
        "groups": GROUPS,
        "sectors": sectors,
        "radar": radar,
        "indices": indices,
    }

    DATA.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n")
    CONST_PATH.write_text(json.dumps({
        "updated_ist": generated,
        "notes": "Cached official membership lists. Nifty Infrastructure uses the last-good list when no official CSV exists.",
        "indices": new_const,
    }, indent=2, ensure_ascii=False) + "\n")
    log(f"Wrote {OUT} session={last_session} nse_ok={nse_ok} nse_fail={nse_fail} priced={priced_count} missing={missing_count} stale={bool(uniq)}")
    # Always exit 0 if we wrote a file — a partial refresh is still useful.
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:
        print(f"FATAL: {type(e).__name__}: {e}", file=sys.stderr)
        sys.exit(1)
