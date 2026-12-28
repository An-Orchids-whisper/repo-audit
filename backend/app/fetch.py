"""
fetch.py — pull the files a review needs out of a public GitHub repo.

Only public repos, no token: 60 requests an hour per address is enough for this
and means the tool works for anyone who opens it. The file list is capped so one
huge repo cannot turn into a hundred requests.
"""
from __future__ import annotations

import base64
import json
import re
import urllib.error
import urllib.request

API = "https://api.github.com"
UA = {"User-Agent": "repo-health-auditor", "Accept": "application/vnd.github+json"}

# The files that decide every check. Everything else is only counted.
WANTED = re.compile(
    r"(?i)^(readme[^/]*|package\.json|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|pyproject\.toml|"
    r"requirements\.txt|pipfile|go\.mod|cargo\.toml|licen[cs]e[^/]*|\.env|"
    r"\.github/workflows/[^/]+\.ya?ml|\.gitlab-ci\.yml|\.circleci/config\.yml)$"
)
TEST_OR_SOURCE = re.compile(r"(?i)(^|/)(tests?|__tests__|spec)/|(_test\.|\.test\.|test_|_spec\.)")


class RepoError(Exception):
    pass


def parse_repo(url: str) -> tuple[str, str]:
    match = re.search(r"github\.com[/:]([^/\s]+)/([^/\s#?]+)", url.strip())
    if not match:
        raise RepoError("That does not look like a GitHub repository URL.")
    owner, name = match.group(1), match.group(2).removesuffix(".git")
    return owner, name


def _get(path: str) -> dict:
    request = urllib.request.Request(f"{API}{path}", headers=UA)
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return json.loads(response.read().decode())
    except urllib.error.HTTPError as error:
        if error.code == 404:
            raise RepoError("Repository not found, or it is private.")
        if error.code == 403:
            raise RepoError("GitHub rate limit reached. Try again in a few minutes.")
        raise RepoError(f"GitHub answered {error.code}.")
    except urllib.error.URLError:
        raise RepoError("Could not reach GitHub.")


def fetch_snapshot(url: str, max_files: int = 400) -> dict:
    owner, name = parse_repo(url)
    meta = _get(f"/repos/{owner}/{name}")
    branch = meta.get("default_branch", "main")
    tree = _get(f"/repos/{owner}/{name}/git/trees/{branch}?recursive=1")
    paths = [node["path"] for node in tree.get("tree", []) if node.get("type") == "blob"]

    wanted = [p for p in paths if WANTED.match(p)]
    tests = [p for p in paths if TEST_OR_SOURCE.search(p)][:10]
    keep = list(dict.fromkeys(wanted + tests))[:max_files]

    snapshot = {}
    for path in keep:
        data = _get(f"/repos/{owner}/{name}/contents/{path}?ref={branch}")
        if data.get("encoding") == "base64":
            try:
                snapshot[path] = base64.b64decode(data.get("content", "")).decode("utf-8", "replace")
            except Exception:
                continue

    return {
        "repo": f"{owner}/{name}",
        "branch": branch,
        "stars": meta.get("stargazers_count", 0),
        "pushed_at": meta.get("pushed_at"),
        "open_issues": meta.get("open_issues_count", 0),
        "license": (meta.get("license") or {}).get("spdx_id"),
        "file_count": len(paths),
        "snapshot": snapshot,
        "truncated": len(paths) > len(keep),
    }
