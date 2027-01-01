# Repo Health Auditor

<p align="center"><a href="https://an-orchids-whisper.github.io/repo-audit/"><img src="screenshot.png" alt="Repo Health Auditor: 97 out of 100, with the one finding it raised on my own repo" width="900"></a></p>

[![tests](https://github.com/An-Orchids-whisper/repo-audit/actions/workflows/tests.yml/badge.svg)](https://github.com/An-Orchids-whisper/repo-audit/actions/workflows/tests.yml)

Paste a public GitHub repository URL and get a report of what a reviewer would
notice, with a severity per finding and a score out of 100.

Live on GitHub Pages: the page reads the repository from GitHub's public API
itself, in your browser, with no token.

## What it checks

| check | what it looks at | severity when it fires |
|---|---|---|
| tests | test files, and whether `package.json` has a test script | high if none, medium if fewer than three or no script |
| ci | workflow files, and whether any of them run the tests | medium if missing, or if the tests never run |
| secrets | a committed `.env`, an API key or private key in any file | high |
| artifacts | committed `node_modules`, `dist`, `__pycache__` | medium |
| readme | length, a code block, a mention of tests, and scripts it promises that do not exist | high if missing, medium otherwise |
| install | lockfile for node, a dependency manifest for python | high for python, medium for node |
| license | a licence file | low |

The score is 100 minus 18 per high, 8 per medium and 3 per low finding, floored
at zero. A check that passes is counted as checked and is not listed: only
things that are wrong appear in the report.

## Why the rules are separate from the fetching

Every check is a pure function over a snapshot of `path -> text`. That is what
the tests exercise, so the rules can change without a network call, and the same
rules run in the browser (the deployed page) and in the FastAPI service.

## Run it

```bash
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m uvicorn app.main:app --reload --port 8002
```

```bash
curl -s localhost:8002/api/audit -H 'content-type: application/json' \
  -d '{"repo":"https://github.com/owner/name"}'
```

Frontend, the API-backed development view: `cd frontend && npm install && npm run dev`.

The deployed page is one file, built from `site/`:

```bash
cd site && npm install && npm run build
```

That bundles `site/main.jsx` and `site/styles.css` into the `index.html` at the
repository root, which is what GitHub Pages serves. `site/app.jsx` imports the
rules from `frontend/src/lib/checks.js`, so the page and the tests cannot drift
apart.

## Tests

- `cd backend && .venv/bin/python -m pytest -q` — 16 tests
- `cd frontend && npm test` — 13 tests on the same rules in JavaScript

## Known gaps

- Only public repositories, and only the files the checks need (40 at most).
- No look at commit history or issues; the report is about the code as it stands.
- JavaScript and Python are understood; Go and Rust repos get the language-neutral checks only.
