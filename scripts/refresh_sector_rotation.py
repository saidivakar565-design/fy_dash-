#!/usr/bin/env python3
"""Refresh data/sector_rotation.json from public NSE constituent lists and Yahoo daily bars.

Robust against slow or blocked sources:
- NSE constituent fetches: timeout 8s, at most 1 retry; only once a week
- On NSE failure, reuse data/constituents.json already in the repo
- Yahoo prices: batched spark requests, timeout 8s, at most 1 retry
- Hard deadline (~12 min) then write JSON with per-piece stale flags
- If market data is unchanged, leave the existing JSON in place
Stdlib only. No API keys. The Swing Lab radar snapshot is preserved as-is.
"""
from __future__ import annotations

import csv
import io
import json
import os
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

HTTP_TIMEOUT = 8  # seconds, must be <= 10
MAX_RETRIES = 1  # one retry = two attempts
CONSTITUENT_MAX_AGE_DAYS = 7
YAHOO_BATCH = 15
DEADLINE_SEC = 12 * 60  # headroom under the 15-minute job timeout
SLEEP_BETWEEN = 0.15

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

SPARK_URLS = (
    "https://query1.finance.yahoo.com/v7/finance/spark?{qs}",
    "https://query2.finance.yahoo.com/v7/finance/spark?{qs}",
)
CHART_URLS = (
    "https://query1.finance.yahoo.com/v8/finance/chart/{sym}?interval=1d&range=3mo&events=div%2Csplit",
    "https://query2.finance.yahoo.com/v8/finance/chart/{sym}?interval=1d&range=3mo&events=div%2Csplit",
)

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


class RateLimited(Exception):
    """HTTP 429 from Yahoo or NSE."""


class Budget:
    def __init__(self, seconds: float) -> None:
        self.deadline = time.monotonic() + seconds

    def remaining(self) -> float:
        return self.deadline - time.monotonic()

    def ok(self, need: float = HTTP_TIMEOUT) -> bool:
        return self.remaining() > need


def now_ist() -> datetime:
    return datetime.now(IST)


def log(msg: str) -> None:
    print(msg, flush=True)


def parse_ist(text: str | None) -> datetime | None:
    if not text:
        return None
    text = str(text).strip().replace(" IST", "")
    for fmt in ("%Y-%m-%d %H:%M", "%Y-%m-%d %H:%M:%S"):
        try:
            return datetime.strptime(text, fmt).replace(tzinfo=IST)
        except ValueError:
            continue
    return None


def http_get(url: str, headers: dict, timeout: int = HTTP_TIMEOUT) -> bytes:
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.read()
    except urllib.error.HTTPError as exc:
        log(f"http fail {url}: HTTP {exc.code}")
        if exc.code == 429:
            raise RateLimited(url) from exc
        raise


def http_get_retry(url: str, headers: dict, timeout: int = HTTP_TIMEOUT) -> bytes:
    last = None
    for attempt in range(MAX_RETRIES + 1):
        try:
            return http_get(url, headers, timeout=timeout)
        except RateLimited:
            raise
        except Exception as exc:
            last = exc
            if attempt >= MAX_RETRIES:
                break
            time.sleep(0.25)
    raise last  # type: ignore


def fetch_csv(url: str) -> list[dict]:
    raw = http_get_retry(url, NSE_HEADERS, timeout=HTTP_TIMEOUT)
    text = raw.decode("utf-8-sig", errors="replace")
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


def bars_from_chart(payload: dict) -> list[tuple[str, float]]:
    res = (payload.get("chart") or {}).get("result") or []
    if not res:
        return []
    r0 = res[0]
    ts = r0.get("timestamp") or []
    closes = ((r0.get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
    rows = []
    for t, c in zip(ts, closes):
        if c is None:
            continue
        day = datetime.fromtimestamp(t, tz=timezone.utc).astimezone(IST).date().isoformat()
        rows.append((day, float(c)))
    return rows


def bars_from_spark_item(item: dict) -> list[tuple[str, float]]:
    resp = (item.get("response") or [{}])[0] or {}
    ts = resp.get("timestamp") or []
    closes = (((resp.get("indicators") or {}).get("quote") or [{}])[0].get("close")) or []
    rows = []
    for t, c in zip(ts, closes):
        if c is None:
            continue
        day = datetime.fromtimestamp(t, tz=timezone.utc).astimezone(IST).date().isoformat()
        rows.append((day, float(c)))
    return rows


def fetch_spark_batch(tickers: list[str], budget: Budget) -> dict[str, list[tuple[str, float]]]:
    if not tickers or not budget.ok():
        return {}
    qs = urllib.parse.urlencode({
        "symbols": ",".join(tickers),
        "range": "3mo",
        "interval": "1d",
    })
    last_err = None
    for url_t in SPARK_URLS:
        if not budget.ok():
            break
        try:
            raw = http_get_retry(url_t.format(qs=qs), YAHOO_HEADERS, timeout=HTTP_TIMEOUT)
        except RateLimited:
            raise
        except Exception as exc:
            last_err = exc
            continue
        try:
            data = json.loads(raw)
        except json.JSONDecodeError as exc:
            last_err = exc
            continue
        out: dict[str, list[tuple[str, float]]] = {}
        for item in ((data.get("spark") or {}).get("result") or []):
            sym = item.get("symbol")
            rows = bars_from_spark_item(item)
            if sym and len(rows) >= 2:
                out[sym] = rows
        if out:
            return out
    if last_err:
        raise last_err
    return {}


def fetch_chart_one(ticker: str, budget: Budget) -> list[tuple[str, float]]:
    if not budget.ok():
        return []
    enc = urllib.parse.quote(ticker, safe="")
    for url_t in CHART_URLS:
        if not budget.ok():
            break
        try:
            raw = http_get_retry(url_t.format(sym=enc), YAHOO_HEADERS, timeout=HTTP_TIMEOUT)
        except RateLimited:
            raise
        except Exception:
            continue
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            continue
        rows = bars_from_chart(data)
        if len(rows) >= 2:
            return rows
    return []


def fetch_yahoo_bars(
    wanted: list[tuple[str, str]],
    notes: list[str],
    stale_parts: dict,
    budget: Budget,
) -> dict[str, list[tuple[str, float]]]:
    """wanted: list of (key, yahoo_ticker). Returns bars keyed by key."""
    ticker_to_keys: dict[str, list[str]] = {}
    order: list[str] = []
    for key, ticker in wanted:
        if ticker not in ticker_to_keys:
            ticker_to_keys[ticker] = []
            order.append(ticker)
        ticker_to_keys[ticker].append(key)

    by_ticker: dict[str, list[tuple[str, float]]] = {}
    consecutive_fails = 0

    for i in range(0, len(order), YAHOO_BATCH):
        if not budget.ok():
            notes.append("prices: stopped early (time budget); kept previous prices for the rest")
            stale_parts["prices"] = True
            break
        chunk = order[i : i + YAHOO_BATCH]
        try:
            got = fetch_spark_batch(chunk, budget)
        except RateLimited:
            notes.append("prices: Yahoo rate-limited (HTTP 429); stopping further downloads")
            stale_parts["prices"] = True
            break
        except Exception as exc:
            log(f"yahoo batch failed: {type(exc).__name__}: {exc}")
            got = {}

        if got:
            by_ticker.update(got)
            consecutive_fails = 0
        else:
            consecutive_fails += 1
            # Chart fallback only for Nifty / official index tickers, and only if not rate-limited
            for t in chunk:
                if t in by_ticker:
                    continue
                if t.startswith("^") or t in YAHOO_INDEX.values():
                    try:
                        rows = fetch_chart_one(t, budget)
                    except RateLimited:
                        notes.append("prices: Yahoo rate-limited (HTTP 429); stopping further downloads")
                        stale_parts["prices"] = True
                        got = None  # type: ignore
                        break
                    if rows:
                        by_ticker[t] = rows
            if got is None:
                break
            if consecutive_fails >= 2:
                notes.append("prices: Yahoo failed repeatedly; stopping further downloads")
                stale_parts["prices"] = True
                break
        time.sleep(SLEEP_BETWEEN)

    bars: dict[str, list[tuple[str, float]]] = {}
    for ticker, keys in ticker_to_keys.items():
        rows = by_ticker.get(ticker)
        if rows:
            for k in keys:
                bars[k] = rows

    have = len(bars)
    total = len(wanted)
    log(f"yahoo: got bars for {have}/{total} keys ({len(by_ticker)} tickers)")
    if have == 0:
        notes.append("prices: Yahoo returned no bars; kept previous session prices")
        stale_parts["prices"] = True
    elif have < total:
        notes.append(f"prices: Yahoo missing {total - have} of {total} tickers; kept previous prices for those")
        stale_parts["prices"] = True
    return bars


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
    try:
        return json.loads(path.read_text())
    except (OSError, json.JSONDecodeError) as exc:
        log(f"warn: could not read {path}: {exc}")
        return default


def constituents_fresh(cached: dict, now: datetime) -> bool:
    if os.environ.get("FORCE_CONSTITUENTS") == "1":
        return False
    stamp = parse_ist(cached.get("updated_ist"))
    if not stamp or not (cached.get("indices") or {}):
        return False
    return (now - stamp) < timedelta(days=CONSTITUENT_MAX_AGE_DAYS)


def fetch_constituents(cached: dict, notes: list[str], stale_parts: dict, budget: Budget, now: datetime) -> tuple[dict, int, int, bool]:
    """Return (new_const, nse_ok, nse_fail, wrote_new_membership_flag unused)."""
    cached_ix = cached.get("indices") or {}
    if constituents_fresh(cached, now):
        log(f"constituents: using repo cache (updated {cached.get('updated_ist')}, weekly refresh only)")
        return dict(cached_ix), 0, 0, False

    log("constituents: weekly refresh window, fetching official NSE lists")
    new_const: dict = {}
    nse_ok = 0
    nse_fail = 0
    for name, url, _kind in INDEX_SOURCES:
        if not budget.ok():
            notes.append("constituents: stopped early (time budget); used cache for the rest")
            stale_parts["constituents"] = True
            for rest_name, _u, _k in INDEX_SOURCES:
                if rest_name not in new_const and (cached_ix.get(rest_name) or {}).get("symbols"):
                    new_const[rest_name] = dict(cached_ix[rest_name])
            break
        cached_row = cached_ix.get(name) or {}
        if not url:
            if cached_row.get("symbols"):
                row = dict(cached_row)
                row["official"] = False
                new_const[name] = row
            continue
        try:
            rows = fetch_csv(url)
            new_const[name] = {"source": url, "official": True, "symbols": rows}
            nse_ok += 1
            time.sleep(SLEEP_BETWEEN)
        except RateLimited:
            nse_fail += 1
            notes.append("constituents: NSE/niftyindices rate-limited; used cached lists")
            stale_parts["constituents"] = True
            if cached_row.get("symbols"):
                new_const[name] = dict(cached_row)
            for rest_name, _u, _k in INDEX_SOURCES:
                if rest_name not in new_const and (cached_ix.get(rest_name) or {}).get("symbols"):
                    new_const[rest_name] = dict(cached_ix[rest_name])
            break
        except Exception as e:
            nse_fail += 1
            log(f"NSE list failed for {name}: {type(e).__name__}")
            if cached_row.get("symbols"):
                new_const[name] = dict(cached_row)
                notes.append(f"{name}: used cached membership (NSE/niftyindices fetch failed)")
            else:
                notes.append(f"{name}: no membership list available")
            stale_parts["constituents"] = True
            time.sleep(0.2)

    if nse_ok == 0 and nse_fail:
        notes.append("All official constituent downloads failed; using last-good lists in the repo")
        stale_parts["constituents"] = True
        if not new_const and cached_ix:
            return dict(cached_ix), nse_ok, nse_fail, False

    return new_const, nse_ok, nse_fail, True


def prev_price_map(prev: dict) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for ix in prev.get("indices") or []:
        if not isinstance(ix, dict):
            continue
        for m in ix.get("members") or []:
            sym = m.get("sym")
            if sym and sym not in out:
                out[sym] = {"ltp": m.get("ltp"), "pct": m.get("pct"), "name": m.get("name")}
    return out


def prev_sector_map(prev: dict) -> dict[str, dict]:
    return {s.get("name"): s for s in (prev.get("sectors") or []) if isinstance(s, dict) and s.get("name")}


def membership_signature(const: dict) -> dict:
    return {
        name: [m.get("sym") for m in (row.get("symbols") or [])]
        for name, row in const.items()
    }


def core_payload(data: dict) -> dict:
    """Fields that count as a real data change (ignore run stamps and notes)."""
    indices = data.get("indices") or []
    if isinstance(indices, dict):
        index_list = list(indices.values())
    else:
        index_list = indices
    sectors = [
        {"name": s.get("name"), "chg": s.get("chg")}
        for s in (data.get("sectors") or [])
        if isinstance(s, dict)
    ]
    sectors.sort(key=lambda s: s.get("name") or "")
    indices = [
        {
            "name": ix.get("name"),
            "members": sorted(
                [
                    {"sym": m.get("sym"), "ltp": m.get("ltp"), "pct": m.get("pct")}
                    for m in (ix.get("members") or [])
                ],
                key=lambda m: m.get("sym") or "",
            ),
        }
        for ix in index_list
        if isinstance(ix, dict)
    ]
    indices.sort(key=lambda ix: ix.get("name") or "")
    return {
        "last_session": data.get("last_session"),
        "nifty": data.get("nifty"),
        "sectors": sectors,
        "indices": indices,
        "radar": data.get("radar"),
    }


def build_output(
    prev: dict,
    new_const: dict,
    bars: dict,
    notes: list[str],
    stale_parts: dict,
    now: datetime,
) -> dict:
    prev_prices = prev_price_map(prev)
    prev_secs = prev_sector_map(prev)

    if "NIFTY50" not in bars:
        if "nifty" not in stale_parts:
            notes.append("nifty: used previous close (Yahoo missed ^NSEI)")
            stale_parts["nifty"] = True
        nifty_chg = (prev.get("nifty") or {}).get("chg") or {"today": None, "w1": None, "m1": None}
        nifty_last = (prev.get("nifty") or {}).get("last")
        last_session = prev.get("last_session")
        last_label = prev.get("last_session_label")
    else:
        nb = bars["NIFTY50"]
        last_session = nb[-1][0]
        nifty_last = round(nb[-1][1], 2)
        nifty_chg = {"today": today_pct(nb), "w1": ret(nb, 5), "m1": ret(nb, 21)}
        try:
            d = datetime.fromisoformat(last_session)
            last_label = d.strftime("%a %d %b %Y")
        except Exception:
            last_label = prev.get("last_session_label") or last_session

    try:
        if last_session:
            age = (now.date() - datetime.fromisoformat(str(last_session)).date()).days
            # Flag only when the last bar is older than a long weekend on a weekday-style refresh
            if age > 4:
                notes.append(f"Last Yahoo session {last_session} is {age} days old")
                stale_parts["session"] = True
    except Exception:
        pass

    priced_count = 0
    missing_count = 0

    def price_member(sym: str, name: str) -> dict:
        nonlocal priced_count, missing_count
        b = bars.get(sym)
        if b:
            priced_count += 1
            return {"sym": sym, "name": name, "ltp": round(b[-1][1], 2), "pct": today_pct(b)}
        missing_count += 1
        old = prev_prices.get(sym) or {}
        return {
            "sym": sym,
            "name": name or old.get("name") or "",
            "ltp": old.get("ltp"),
            "pct": old.get("pct"),
        }

    sectors = []
    for short, index, official, group in CHART_SECTORS:
        chg = {"today": None, "w1": None, "m1": None}
        used_prev = False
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
            else:
                prev_chg = (prev_secs.get(short) or {}).get("chg")
                if prev_chg:
                    chg = prev_chg
                    used_prev = True
                else:
                    notes.append(f"{short}: no index or member prices")
                    stale_parts["prices"] = True
        prev_s = prev_secs.get(short) or {}
        official_n = len((new_const.get(official) or {}).get("symbols") or [])
        sectors.append({
            "name": short,
            "index": index,
            "official": official,
            "group": group,
            # Keep last-known n/size so bubble sizes stay stable; lists live under indices.
            "n": prev_s.get("n") if prev_s.get("n") is not None else official_n,
            "size": prev_s.get("size"),
            "chg": chg,
        })
        if used_prev:
            stale_parts.setdefault("prices", True)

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

    radar = prev.get("radar") or {
        "included": False,
        "auto_refresh": False,
        "note": "No radar snapshot in this file.",
        "triggered": [],
        "ready": [],
        "open": [],
        "ready_count": 0,
        "triggered_count": 0,
        "open_count": 0,
    }
    if isinstance(radar, dict):
        radar = dict(radar)
        radar["auto_refresh"] = False
        if not radar.get("note"):
            radar["note"] = "Swing Lab snapshot; the daily job does not recompute this list."

    # Keep the previous on-screen order so a no-op refresh does not reshuffle the file
    prev_sec_order = [s.get("name") for s in (prev.get("sectors") or []) if isinstance(s, dict)]
    if prev_sec_order:
        sectors.sort(key=lambda s: prev_sec_order.index(s["name"]) if s["name"] in prev_sec_order else 999)
    prev_ix = prev.get("indices") or []
    if isinstance(prev_ix, list) and prev_ix:
        prev_ix_order = [ix.get("name") for ix in prev_ix if isinstance(ix, dict)]
        indices.sort(key=lambda ix: prev_ix_order.index(ix["name"]) if ix["name"] in prev_ix_order else 999)

    uniq = []
    for n in notes:
        if n not in uniq:
            uniq.append(n)

    generated = now.strftime("%Y-%m-%d %H:%M IST")
    out = {
        "schema": 1,
        "last_session": last_session,
        "last_session_label": last_label,
        "generated_ist": generated,
        "stale": bool(stale_parts) or bool(uniq),
        "stale_parts": dict(stale_parts),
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
    if "yahoo_fill" in (prev or {}):
        # Preserve only when we reused previous prices for those symbols
        out["yahoo_fill"] = prev.get("yahoo_fill")
    return out, priced_count, missing_count


def write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def main() -> int:
    now = now_ist()
    budget = Budget(DEADLINE_SEC)
    notes: list[str] = []
    stale_parts: dict = {}
    prev = load_json(OUT, {})
    cached = load_json(CONST_PATH, {"indices": {}})

    new_const, nse_ok, nse_fail, attempted_nse = fetch_constituents(
        cached, notes, stale_parts, budget, now
    )
    if not new_const and (cached.get("indices") or {}):
        new_const = dict(cached.get("indices") or {})

    wanted: list[tuple[str, str]] = [("NIFTY50", "^NSEI")]
    for _short, index, official, _g in CHART_SECTORS:
        y = YAHOO_INDEX.get(index)
        if y:
            wanted.append((f"IDX:{index}", y))
    seen_sym = set()
    for name, row in new_const.items():
        for m in row.get("symbols") or []:
            sym = m["sym"]
            if sym in seen_sym:
                continue
            seen_sym.add(sym)
            wanted.append((sym, sym + ".NS"))

    bars = fetch_yahoo_bars(wanted, notes, stale_parts, budget)
    if not bars and prev:
        log("Yahoo returned no bars; leaving existing sector_rotation.json in place")
        log(f"stale_parts={json.dumps(stale_parts)} nse_ok={nse_ok} nse_fail={nse_fail}")
        if notes:
            log("notes: " + " | ".join(notes))
        return 0
    out, priced_count, missing_count = build_output(prev, new_const, bars, notes, stale_parts, now)

    cached_ix = cached.get("indices") or {}
    if attempted_nse and membership_signature(new_const) != membership_signature(cached_ix):
        write_json(CONST_PATH, {
            "updated_ist": now.strftime("%Y-%m-%d %H:%M IST"),
            "notes": "Cached official membership lists. Nifty Infrastructure uses the last-good list when no official CSV exists.",
            "indices": new_const,
        })
        log(f"Wrote {CONST_PATH} (membership changed)")
    else:
        log("constituents membership unchanged; cache file left as-is")

    if prev and core_payload(prev) == core_payload(out):
        log("No market-data change; leaving existing sector_rotation.json in place")
        log(f"stale_parts={json.dumps(stale_parts)} nse_ok={nse_ok} nse_fail={nse_fail} priced={priced_count} missing={missing_count}")
        if notes:
            log("notes: " + " | ".join(notes))
        return 0

    write_json(OUT, out)
    log(
        f"Wrote {OUT} session={out.get('last_session')} nse_ok={nse_ok} nse_fail={nse_fail} "
        f"priced={priced_count} missing={missing_count} stale={out.get('stale')} parts={json.dumps(stale_parts)}"
    )
    if notes:
        log("notes: " + " | ".join(notes))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:
        print(f"FATAL: {type(e).__name__}: {e}", file=sys.stderr)
        # Prefer keeping the last-good JSON over failing the job with a hang or empty file
        try:
            if OUT.exists():
                log("existing sector_rotation.json left unchanged after fatal error")
                sys.exit(0)
        except Exception:
            pass
        sys.exit(1)
