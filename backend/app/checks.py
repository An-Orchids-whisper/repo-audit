"""
checks.py — read a repository's files and say what a reviewer would notice.

Every check is a pure function over a snapshot (path -> text), so the rules can
be tested without touching the network, and the same rules run for any repo.
Each finding carries a severity so the report can be read in one pass:
  high   - someone cloning this cannot run it, or it leaks a secret
  medium - a reviewer will ask about it
  low    - polish
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, asdict

HIGH, MEDIUM, LOW = "high", "medium", "low"

TEST_PATH = re.compile(r"(^|/)(tests?|__tests__|spec)/|(_test\.|\.test\.|test_|_spec\.)")
CI_PATH = re.compile(r"^\.github/workflows/[^/]+\.ya?ml$|^\.gitlab-ci\.yml$|^\.circleci/config\.yml$")
SECRET_HINTS = re.compile(
    r"(sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN (RSA |EC )?PRIVATE KEY-----|"
    r"(api[_-]?key|secret|password|token)\s*[:=]\s*['\"][^'\"]{12,}['\"])",
    re.I,
)
BUILD_ARTIFACTS = re.compile(r"(^|/)(node_modules|dist|build|\.next|__pycache__|\.venv)/")


@dataclass
class Finding:
    check: str
    severity: str
    message: str
    evidence: str = ""

    def to_dict(self) -> dict:
        return asdict(self)


def _manifest(snapshot: dict[str, str]) -> dict:
    """The project's own description of itself, from whichever manifest exists."""
    info = {"kind": None, "scripts": {}, "deps": []}
    if "package.json" in snapshot:
        info["kind"] = "node"
        try:
            data = json.loads(snapshot["package.json"])
            info["scripts"] = data.get("scripts", {}) or {}
            info["deps"] = list((data.get("dependencies") or {}).keys())
        except json.JSONDecodeError:
            info["broken"] = "package.json is not valid JSON"
    elif "pyproject.toml" in snapshot:
        info["kind"] = "python"
        text = snapshot["pyproject.toml"]
        info["deps"] = re.findall(r'^\s*"?([A-Za-z0-9_.\-]+)"?\s*[><=~]', text, re.M)
    elif "requirements.txt" in snapshot:
        info["kind"] = "python"
        info["deps"] = [line.split("=")[0].strip() for line in snapshot["requirements.txt"].splitlines() if line.strip() and not line.startswith("#")]
    elif any(p.endswith(".py") for p in snapshot):
        # No manifest, but the files say what this is. That is the finding.
        info["kind"] = "python"
    return info


def check_tests(snapshot: dict[str, str], manifest: dict) -> list[Finding]:
    findings = []
    test_files = [p for p in snapshot if TEST_PATH.search(p)]
    if not test_files:
        findings.append(Finding("tests", HIGH, "No test files at all.", "looked for tests/, test_*.py, *.test.js"))
    elif len(test_files) < 3:
        findings.append(Finding("tests", MEDIUM, f"Only {len(test_files)} test file(s).", ", ".join(test_files[:3])))
    has_runner = any(k in manifest.get("scripts", {}) for k in ("test", "tests", "pytest"))
    if test_files and manifest.get("kind") == "node" and not has_runner:
        findings.append(Finding("tests", MEDIUM, "Tests exist but package.json has no test script.", "add scripts.test so npm test works"))
    return findings


def check_ci(snapshot: dict[str, str]) -> list[Finding]:
    workflows = [p for p in snapshot if CI_PATH.search(p)]
    if not workflows:
        return [Finding("ci", MEDIUM, "No CI configuration.", "nothing runs the tests on a push")]
    runs_tests = any(
        re.search(r"\b(npm (run )?test|pytest|go test|cargo test|mvn test|node --test)\b", snapshot[p])
        for p in workflows
    )
    if not runs_tests:
        return [Finding("ci", MEDIUM, "CI exists but never runs the tests.", workflows[0])]
    # A workflow that runs the tests is the thing we wanted. Nothing to report.
    return []


def check_secrets(snapshot: dict[str, str]) -> list[Finding]:
    findings = []
    for path, text in snapshot.items():
        if path.endswith((".lock", ".png", ".jpg", ".svg", ".ico")):
            continue
        match = SECRET_HINTS.search(text or "")
        if match:
            findings.append(Finding("secrets", HIGH, "Something that looks like a credential is committed.", path))
        if re.search(r"(^|/)\.env$", path):
            findings.append(Finding("secrets", HIGH, ".env is committed.", path))
    return findings


def check_artifacts(snapshot: dict[str, str]) -> list[Finding]:
    artifacts = [p for p in snapshot if BUILD_ARTIFACTS.search(p)]
    if not artifacts:
        return []
    sample = ", ".join(artifacts[:3])
    return [Finding("artifacts", MEDIUM, f"{len(artifacts)} committed build or dependency files.", sample)]


README_NAMES = ("readme.md", "readme.markdown", "readme.rst", "readme.txt", "readme")


def readme_path(snapshot: dict[str, str]) -> str | None:
    """The plain README, not the variant a host like Hugging Face or Spaces added."""
    lowered = {p.lower(): p for p in snapshot}
    for name in README_NAMES:
        if name in lowered:
            return lowered[name]
    variants = sorted((p for p in snapshot if p.lower().startswith("readme")), key=len)
    return variants[0] if variants else None


def check_readme(snapshot: dict[str, str], manifest: dict) -> list[Finding]:
    path = readme_path(snapshot)
    readme = snapshot[path] if path else None
    if not readme:
        return [Finding("readme", HIGH, "No README.", "a visitor has no idea how to run this")]
    findings = []
    if len(readme.strip()) < 400:
        findings.append(Finding("readme", MEDIUM, "README is very short.", f"{len(readme.strip())} characters"))
    if not re.search(r"```", readme):
        findings.append(Finding("readme", MEDIUM, "README has no code block, so probably no setup commands.", "show the install and run commands"))
    if not re.search(r"(?i)\b(test|tests|pytest|npm test)\b", readme):
        findings.append(Finding("readme", LOW, "README never mentions tests.", ""))
    # Claims that do not match the manifest are the ones that cost trust.
    claimed = set(re.findall(r"npm run ([a-z:\-]+)", readme))
    scripts = set(manifest.get("scripts", {}))
    missing = claimed - scripts
    if missing:
        findings.append(Finding("readme", MEDIUM, f"README tells the reader to run a script that does not exist: {', '.join(sorted(missing))}.", "package.json scripts: " + (", ".join(sorted(scripts)) or "none")))
    return findings


def check_install(snapshot: dict[str, str], manifest: dict) -> list[Finding]:
    kind = manifest.get("kind")
    if kind == "node" and "package-lock.json" not in snapshot and "yarn.lock" not in snapshot and "pnpm-lock.yaml" not in snapshot:
        return [Finding("install", MEDIUM, "No lockfile, so installs are not reproducible.", "commit package-lock.json")]
    if kind == "python" and not any(p in snapshot for p in ("requirements.txt", "pyproject.toml", "Pipfile")):
        return [Finding("install", HIGH, "No dependency manifest.", "requirements.txt or pyproject.toml")]
    if manifest.get("broken"):
        return [Finding("install", HIGH, manifest["broken"], "package.json")]
    return []


def check_license(snapshot: dict[str, str]) -> list[Finding]:
    if not any(re.match(r"(?i)^licen[cs]e", p) for p in snapshot):
        return [Finding("license", LOW, "No licence file.", "public code with no licence is not reusable")]
    return []


def run_checks(snapshot: dict[str, str]) -> dict:
    """All checks, a score out of 100, and the findings sorted by severity."""
    manifest = _manifest(snapshot)
    findings: list[Finding] = []
    passed = 0
    checks = (
        lambda: check_tests(snapshot, manifest),
        lambda: check_ci(snapshot),
        lambda: check_secrets(snapshot),
        lambda: check_artifacts(snapshot),
        lambda: check_readme(snapshot, manifest),
        lambda: check_install(snapshot, manifest),
        lambda: check_license(snapshot),
    )
    # A check that finds nothing still ran: it is counted as checked, not as a finding.
    for check in checks:
        found = check()
        if not found:
            passed += 1
        findings.extend(found)

    weights = {HIGH: 18, MEDIUM: 8, LOW: 3}
    penalty = sum(weights[f.severity] for f in findings)
    score = max(0, 100 - penalty)
    order = {HIGH: 0, MEDIUM: 1, LOW: 2}
    findings.sort(key=lambda f: (order[f.severity], f.check))
    return {
        "score": score,
        "kind": manifest.get("kind"),
        "checks": {"run": len(checks), "passed": passed},
        "files": len(snapshot),
        "counts": {s: sum(1 for f in findings if f.severity == s) for s in (HIGH, MEDIUM, LOW)},
        "findings": [f.to_dict() for f in findings],
    }
