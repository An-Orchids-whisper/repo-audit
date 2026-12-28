import pytest
from fastapi.testclient import TestClient

import app.main as main_module
from app.fetch import RepoError


@pytest.fixture()
def client():
    with TestClient(main_module.app) as c:
        yield c


def test_audit_returns_a_report(client, monkeypatch):
    monkeypatch.setattr(
        main_module,
        "fetch_snapshot",
        lambda url: {
            "repo": "someone/thing",
            "branch": "main",
            "stars": 3,
            "pushed_at": "2026-12-01T00:00:00Z",
            "open_issues": 0,
            "license": "MIT",
            "file_count": 12,
            "snapshot": {"README.md": "# x\n```bash\nnpm test\n```\n" + "y" * 500},
            "truncated": False,
        },
    )
    res = client.post("/api/audit", json={"repo": "https://github.com/someone/thing"})
    body = res.json()
    assert res.status_code == 200
    assert body["repo"] == "someone/thing"
    assert 0 <= body["score"] <= 100
    assert isinstance(body["findings"], list)


def test_bad_repo_is_a_422(client, monkeypatch):
    def boom(url):
        raise RepoError("Repository not found, or it is private.")

    monkeypatch.setattr(main_module, "fetch_snapshot", boom)
    res = client.post("/api/audit", json={"repo": "https://github.com/nobody/nothing"})
    assert res.status_code == 422
    assert "not found" in res.json()["detail"]


def test_short_repo_string_is_rejected(client):
    assert client.post("/api/audit", json={"repo": "abc"}).status_code == 422
