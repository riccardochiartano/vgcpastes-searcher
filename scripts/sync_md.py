#!/usr/bin/env python3
"""Sync Champions M-D teams from VGCPastes CSV and enrich with cached PokéPastes."""

from __future__ import annotations

import csv
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

SHEET_ID = "1axlwmzPA49rYkqXh7zHvAtSP-TKbM0ijGYBPRflLSWw"
GID_MD = "1931060032"
CSV_URL = (
    f"https://docs.google.com/spreadsheets/d/{SHEET_ID}/export?format=csv&gid={GID_MD}"
)

ITEM_COLS = [7, 10, 13, 16, 19, 22]          # H, K, N, Q, T, W
POKEMON_TEXT_COLS = [37, 38, 39, 40, 41, 42]  # AL, AM, AN, AO, AP, AQ

DEFAULT_CACHE_DIR = Path("data/cache/pokepastes")
DEFAULT_OUT_FILE = Path("dist/data/teams_md.json")
FAILED_TTL_SECONDS = 60 * 60 * 24 * 3  # Retry failed pastes every 3 days


def env_int(name: str, default: int) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        return default


def env_float(name: str, default: float) -> float:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        return float(raw)
    except ValueError:
        return default


def fetch_text(url: str, timeout: int = 25, retries: int = 3) -> str:
    last_err: Exception | None = None
    headers = {
        "User-Agent": "vgcpastes-searcher/1.0 (+https://github.com/vgcpastes-searcher)",
        "Accept": "text/plain,text/csv,*/*",
    }
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                charset = resp.headers.get_content_charset() or "utf-8"
                return resp.read().decode(charset, errors="replace")
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_err = exc
            if attempt < retries - 1:
                time.sleep(1.5 * (attempt + 1))
    assert last_err is not None
    raise last_err


def normalize_pokemon(raw_name: str) -> dict[str, Any]:
    cleaned = " ".join(raw_name.strip().split())
    slug = re.sub(r"[^a-z0-9-]+", "-", cleaned.lower()).strip("-")
    parts = [p for p in slug.split("-") if p]
    species = parts[0] if parts else ""
    form_tokens = parts[1:] if len(parts) > 1 else []
    return {
        "raw": cleaned,
        "slug": slug,
        "species": species,
        "forms": form_tokens,
    }


def extract_paste_id(paste_url: str) -> str | None:
    if not paste_url:
        return None
    match = re.search(r"pokepast\.es/([A-Za-z0-9_-]+)", paste_url.strip())
    if not match:
        return None
    paste_id = match.group(1)
    if paste_id.endswith("/raw"):
        paste_id = paste_id[:-4]
    return paste_id or None


def parse_pokepaste(text: str) -> dict[str, Any]:
    """Parse Showdown/PokéPaste text into per-Pokémon sets and a flat moves list."""
    sets: list[dict[str, Any]] = []
    all_moves: list[str] = []
    current: dict[str, Any] | None = None

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            if current:
                sets.append(current)
                current = None
            continue

        if line.startswith("- "):
            if current is not None:
                move = line[2:].strip()
                if move:
                    current["moves"].append(move)
                    if move not in all_moves:
                        all_moves.append(move)
            continue

        if line.lower().startswith("ability:"):
            if current is not None:
                current["ability"] = line.split(":", 1)[1].strip()
            continue

        if line.lower().startswith("evs:"):
            if current is not None:
                current["evs"] = line.split(":", 1)[1].strip()
            continue

        if line.lower().startswith("ivs:"):
            if current is not None:
                current["ivs"] = line.split(":", 1)[1].strip()
            continue

        if line.lower().startswith("tera type:"):
            if current is not None:
                current["tera_type"] = line.split(":", 1)[1].strip()
            continue

        if line.endswith("Nature"):
            if current is not None:
                current["nature"] = line
            continue

        if current is not None:
            sets.append(current)

        item = ""
        name_part = line
        if " @ " in line:
            name_part, item = line.split(" @ ", 1)
        name_part = re.sub(r"\s*\([MF]\)\s*$", "", name_part.strip())
        current = {
            "pokemon": name_part.strip(),
            "item": item.strip(),
            "ability": "",
            "tera_type": "",
            "nature": "",
            "evs": "",
            "ivs": "",
            "moves": [],
        }

    if current is not None:
        sets.append(current)

    return {"sets": sets, "moves": all_moves}


def load_pokepaste_data(
    paste_url: str, cache_dir: Path, delay_seconds: float
) -> dict[str, Any]:
    paste_id = extract_paste_id(paste_url)
    if not paste_id:
        return {"status": "missing", "moves": [], "sets": []}

    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_file = cache_dir / f"{paste_id}.json"
    now = int(time.time())

    if cache_file.exists():
        try:
            cached = json.loads(cache_file.read_text(encoding="utf-8"))
            status = cached.get("status", "unavailable")
            fetched_at = int(cached.get("fetched_at", 0))
            if status == "ok":
                return {
                    "status": "ok",
                    "moves": cached.get("moves", []),
                    "sets": cached.get("sets", []),
                }
            if (now - fetched_at) < FAILED_TTL_SECONDS:
                return {"status": "unavailable", "moves": [], "sets": []}
        except (json.JSONDecodeError, OSError):
            pass

    raw_url = f"https://pokepast.es/{paste_id}/raw"
    try:
        raw_text = fetch_text(raw_url, timeout=20, retries=2)
        parsed = parse_pokepaste(raw_text)
        if not parsed["sets"] and "<html" in raw_text.lower():
            raise ValueError("Received HTML instead of PokéPaste text")

        payload = {
            "paste_id": paste_id,
            "status": "ok",
            "fetched_at": now,
            "moves": parsed["moves"],
            "sets": parsed["sets"],
        }
        cache_file.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        if delay_seconds > 0:
            time.sleep(delay_seconds)
        return {"status": "ok", "moves": parsed["moves"], "sets": parsed["sets"]}
    except Exception as exc:
        payload = {
            "paste_id": paste_id,
            "status": "unavailable",
            "fetched_at": now,
            "error": str(exc)[:200],
            "moves": [],
            "sets": [],
        }
        cache_file.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        return {"status": "unavailable", "moves": [], "sets": []}


def find_header_row(rows: list[list[str]]) -> tuple[int, list[str]]:
    for idx, row in enumerate(rows):
        cells = [c.strip() for c in row]
        if "Pokepaste" in cells and ("Team Description" in cells or "Team ID" in cells):
            return idx, cells
    raise RuntimeError("Could not locate header row in CSV.")


def find_col_index(headers: list[str], *candidates: str) -> int | None:
    lowered = [h.lower() for h in headers]
    for cand in candidates:
        c_low = cand.lower()
        for i, h in enumerate(lowered):
            if h == c_low or h.startswith(c_low):
                return i
    return None


def main() -> int:
    cache_dir = Path(os.getenv("PASTE_CACHE_DIR", str(DEFAULT_CACHE_DIR)))
    out_file = Path(os.getenv("OUT_FILE", str(DEFAULT_OUT_FILE)))
    min_teams = env_int("MIN_TEAMS", 20)
    prev_count = env_int("PREV_TEAM_COUNT", 0)
    max_drop_ratio = env_float("MAX_DROP_RATIO", 0.35)
    delay_seconds = env_float("PASTE_DELAY_SECONDS", 0.3)
    max_new_pastes = env_int("MAX_NEW_PASTES", 0)

    csv_text = fetch_text(CSV_URL, timeout=30, retries=3)
    if not csv_text.strip():
        print("ERROR: Empty CSV response from Google Sheets.", file=sys.stderr)
        return 1

    rows = list(csv.reader(io.StringIO(csv_text)))
    header_idx, headers = find_header_row(rows)
    data_start = header_idx + 1

    idx_id = find_col_index(headers, "Team ID")
    idx_desc = find_col_index(headers, "Team Description")
    idx_full_name = find_col_index(headers, "Full Name")
    idx_paste = find_col_index(headers, "Pokepaste")
    idx_replica_status = find_col_index(headers, "Replica Status")
    idx_replica_code = find_col_index(headers, "Replica Code")
    idx_date = find_col_index(headers, "Date Shared")
    idx_tour = find_col_index(headers, "Tournament / Event")
    idx_rank = find_col_index(headers, "Rank")
    idx_source = find_col_index(headers, "Link to Source")
    idx_report = find_col_index(headers, "Report / Video")
    idx_owner = find_col_index(headers, "Owner")

    teams: list[dict[str, Any]] = []
    new_fetches = 0

    for row in rows[data_start:]:
        if idx_id is None or idx_id >= len(row):
            continue
        team_id = row[idx_id].strip()
        if not re.fullmatch(r"MD\d+", team_id):
            continue

        def get_cell(idx: int | None) -> str:
            if idx is None or idx >= len(row):
                return ""
            return row[idx].strip()

        pokepaste_url = get_cell(idx_paste)
        paste_id = extract_paste_id(pokepaste_url)
        was_cached = paste_id is not None and (cache_dir / f"{paste_id}.json").exists()

        if max_new_pastes > 0 and not was_cached and new_fetches >= max_new_pastes:
            paste_data = {"status": "unavailable", "moves": [], "sets": []}
        else:
            paste_data = load_pokepaste_data(pokepaste_url, cache_dir, delay_seconds)
            if paste_id and not was_cached:
                new_fetches += 1

        parsed_sets = paste_data.get("sets") or []

        raw_pokemon = [get_cell(i) for i in POKEMON_TEXT_COLS]
        if not any(raw_pokemon) and parsed_sets:
            raw_pokemon = [(s.get("pokemon") or "").strip() for s in parsed_sets[:6]]
        pokemon_entries = [
            normalize_pokemon(p) for p in raw_pokemon if p and p.lower() != "none"
        ]

        raw_items = [get_cell(i) for i in ITEM_COLS]
        if not any(raw_items) and parsed_sets:
            by_poke = {
                (s.get("pokemon") or "").strip().lower(): (s.get("item") or "").strip()
                for s in parsed_sets
            }
            raw_items = [
                by_poke.get((p.get("raw") or "").lower(), "") for p in pokemon_entries
            ] or [(s.get("item") or "").strip() for s in parsed_sets[:6]]
        items = [x if x and x.lower() != "none" else "" for x in raw_items[:6]]

        replica_code = get_cell(idx_replica_code)
        replica_status_raw = get_cell(idx_replica_status)
        has_replica = bool(replica_code and replica_code.lower() != "none") and (
            replica_status_raw in {"✔", "Yes", "True", "true", ""}
        )

        creator = get_cell(idx_owner) or get_cell(idx_full_name)
        paste_status = paste_data["status"]
        if not pokepaste_url:
            paste_status = "missing"
        description = get_cell(idx_desc)
        teams.append(
            {
                "id": team_id,
                "title": description or team_id,
                "description": description,
                "creator": creator,
                "full_name": get_cell(idx_full_name),
                "pokemon": pokemon_entries,
                "items": items,
                "pokepaste": pokepaste_url,
                "paste_status": paste_status,
                "paste_label": (
                    "Available" if paste_status == "ok" else "PokéPaste unavailable"
                ),
                "replica_code": "" if replica_code.lower() == "none" else replica_code,
                "has_replica": has_replica,
                "date": get_cell(idx_date),
                "tournament": get_cell(idx_tour),
                "rank": get_cell(idx_rank),
                "source": get_cell(idx_source),
                "report": get_cell(idx_report),
                "moves": paste_data["moves"],
                "sets": parsed_sets,
            }
        )

    if len(teams) < min_teams:
        print(
            f"GUARDRAIL FAILED: only {len(teams)} teams parsed (< MIN_TEAMS={min_teams}).",
            file=sys.stderr,
        )
        return 1

    if prev_count > 0:
        drop_ratio = (prev_count - len(teams)) / prev_count
        if drop_ratio > max_drop_ratio:
            print(
                f"GUARDRAIL FAILED: team count dropped from {prev_count} to {len(teams)} "
                f"({drop_ratio:.1%} > MAX_DROP_RATIO={max_drop_ratio:.1%}).",
                file=sys.stderr,
            )
            return 1

    out_file.parent.mkdir(parents=True, exist_ok=True)
    output_doc = {
        "repository": "Champions M-D",
        "source_sheet_id": SHEET_ID,
        "gid": GID_MD,
        "team_count": len(teams),
        "new_pastes_fetched": new_fetches,
        "teams": teams,
    }
    out_file.write_text(
        json.dumps(output_doc, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"OK: wrote {len(teams)} teams to {out_file} (new pastes fetched: {new_fetches})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
