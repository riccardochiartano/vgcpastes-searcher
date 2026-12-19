# VGCPastes Searcher (`vgcpastes-searcher`)

[Live App](https://riccardochiartano.github.io/vgcpastes-searcher/)


A static, client-side search and browsing web app for **Champions M-D** VGC teams sourced from the public **VGCPastes Repository**. Built with Vanilla HTML/CSS/JS and deployed via GitHub Actions + GitHub Pages artifacts (no data commits in Git history).

## Credits, AI Assistance & Affiliation Notice

- **Upstream source:** [VGCPastes Repository](https://docs.google.com/spreadsheets/d/1axlwmzPA49rYkqXh7zHvAtSP-TKbM0ijGYBPRflLSWw/edit?gid=1931060032#gid=1931060032) (currently syncing the **Champions M-D** tab).
- **AI-assisted development:** This project—including its code, scripts, GitHub Actions workflow, and documentation—was created with the help of AI.
- **No affiliation:** This tool is an independent project and is **not affiliated with, endorsed by, sponsored by, or officially connected to** the VGCPastes Repository team.
- **Replica / Rental codes:** In-game codes can expire, be revoked, or become unavailable at any time. Always verify status before relying on a code for tournaments or ladder.
- **Missing or unreachable pastes:** If a `pokepast.es` link is missing, private, or returns an error, the team is still displayed using the spreadsheet metadata with `PokéPaste unavailable` in the move/set details.

## Project Layout

- `.github/workflows/deploy-md.yml` — Scheduled (daily) + manual sync, build, guardrail check, and Pages artifact deploy.
- `scripts/sync_md.py` — Fetches the M-D CSV, caches PokéPaste raw texts, normalizes Pokémon forms, validates output, and writes `dist/data/teams_md.json`.
- `web/` — Static UI (`index.html`, `styles.css`, `js/*`) with light/dark mode, AND/OR filters, and wildcard (`*`) form matching.

## Local Development

```bash
python3 -m venv .venv
source .venv/bin/activate

# Sync Champions M-D into dist/data/teams_md.json (cache stored in data/cache)
MIN_TEAMS=10 python3 scripts/sync_md.py

# Serve web/ locally (copy dist/data/teams_md.json to web/data/teams_md.json if testing standalone)
python3 -m http.server 8080 --directory web
