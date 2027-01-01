from app.checks import HIGH, LOW, MEDIUM, run_checks

GOOD = {
    "README.md": "# Thing\n\n" + "Words about the project. " * 40 + "\n\n```bash\nnpm ci\nnpm test\n```\n\nTests run with npm test.\n",
    "package.json": '{"name":"thing","scripts":{"test":"node --test"},"dependencies":{"react":"^18"}}',
    "package-lock.json": "{}",
    ".github/workflows/ci.yml": "jobs:\n  t:\n    steps:\n      - run: npm test\n",
    "src/app.js": "export const a = 1\n",
    "tests/app.test.js": "test('a', () => {})\n",
    "tests/more.test.js": "test('b', () => {})\n",
    "tests/third.test.js": "test('c', () => {})\n",
    "LICENSE": "MIT",
}


def severities(report):
    return {f["check"]: f["severity"] for f in report["findings"]}


def test_a_clean_repo_scores_high():
    report = run_checks(GOOD)
    assert report["score"] >= 95
    assert report["counts"][HIGH] == 0


def test_no_tests_is_high():
    report = run_checks({k: v for k, v in GOOD.items() if not k.startswith("tests/")})
    assert severities(report)["tests"] == HIGH


def test_ci_that_never_runs_tests_is_medium():
    snapshot = dict(GOOD)
    snapshot[".github/workflows/ci.yml"] = "jobs:\n  t:\n    steps:\n      - run: echo hi\n"
    assert severities(run_checks(snapshot))["ci"] == MEDIUM


def test_committed_env_and_key_are_high():
    snapshot = dict(GOOD)
    snapshot[".env"] = "API_KEY=abcdefghijklmnop\n"
    snapshot["src/config.js"] = 'const apiKey = "sk-abcdefghijklmnopqrstuvwxyz123456"\n'
    report = run_checks(snapshot)
    assert severities(report)["secrets"] == HIGH
    assert report["counts"][HIGH] >= 1


def test_committed_node_modules_is_medium():
    snapshot = dict(GOOD)
    snapshot["node_modules/react/index.js"] = "module.exports = {}\n"
    assert severities(run_checks(snapshot))["artifacts"] == MEDIUM


def test_readme_promising_a_script_that_does_not_exist():
    snapshot = dict(GOOD)
    snapshot["README.md"] = GOOD["README.md"] + "\n```bash\nnpm run deploy\n```\n"
    findings = run_checks(snapshot)["findings"]
    assert any("deploy" in f["message"] and f["severity"] == MEDIUM for f in findings)


def test_missing_lockfile_and_licence_are_low_or_medium():
    snapshot = dict(GOOD)
    snapshot.pop("package-lock.json")
    snapshot.pop("LICENSE")
    report = run_checks(snapshot)
    assert severities(report)["install"] == MEDIUM
    assert severities(report)["license"] == LOW


def test_python_project_without_manifest_is_high():
    snapshot = {"README.md": "x" * 500, "app/main.py": "print('hi')", "tests/test_a.py": "def test(): pass"}
    assert severities(run_checks(snapshot))["install"] == HIGH


def test_an_empty_repo_scores_low_but_not_negative():
    report = run_checks({})
    assert 0 <= report["score"] < 60
    assert report["counts"][HIGH] >= 2


def test_ci_that_runs_the_tests_is_not_a_finding():
    report = run_checks(GOOD)
    assert "ci" not in severities(report)


def test_a_clean_repo_has_nothing_to_flag():
    report = run_checks(GOOD)
    assert report["findings"] == []
    assert report["score"] == 100
    assert report["checks"]["passed"] == report["checks"]["run"]


def test_a_passing_check_is_counted_as_checked_not_as_a_finding():
    snapshot = dict(GOOD)
    snapshot.pop("LICENSE")
    report = run_checks(snapshot)
    assert report["checks"] == {"run": 7, "passed": 6}
    assert report["score"] == 97
    assert [f["check"] for f in report["findings"]] == ["license"]


def test_the_plain_readme_wins_over_a_host_specific_variant():
    snapshot = dict(GOOD)
    snapshot["README.hf.md"] = "A short note for the model hub. No commands."
    report = run_checks(snapshot)
    assert report["findings"] == []
    assert report["score"] == 100
