"""
main.py — audit a public repository and return a readable report.
"""
from __future__ import annotations

import os

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .checks import run_checks
from .fetch import RepoError, fetch_snapshot

app = FastAPI(title="Repo Health Auditor", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


class AuditRequest(BaseModel):
    repo: str = Field(min_length=8, max_length=300)


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/api/audit")
def audit(body: AuditRequest) -> dict:
    try:
        data = fetch_snapshot(body.repo)
    except RepoError as error:
        raise HTTPException(status_code=422, detail=str(error))
    report = run_checks(data["snapshot"])
    return {
        "repo": data["repo"],
        "branch": data["branch"],
        "stars": data["stars"],
        "pushed_at": data["pushed_at"],
        "file_count": data["file_count"],
        "files_read": len(data["snapshot"]),
        "truncated": data["truncated"],
        **report,
    }


DIST = os.environ.get("FRONTEND_DIST") or os.path.join(
    os.path.dirname(__file__), "..", "..", "frontend", "dist"
)
if os.path.isdir(DIST):
    app.mount("/", StaticFiles(directory=DIST, html=True), name="static")
