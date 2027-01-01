import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HIGH, LOW, MEDIUM, runChecks } from '../src/lib/checks.js'

const GOOD = {
  'README.md': '# Thing\n\n' + 'Words about the project. '.repeat(40) + '\n\n```bash\nnpm ci\nnpm test\n```\n\nTests run with npm test.\n',
  'package.json': '{"name":"thing","scripts":{"test":"node --test"},"dependencies":{"react":"^18"}}',
  'package-lock.json': '{}',
  '.github/workflows/ci.yml': 'jobs:\n  t:\n    steps:\n      - run: npm test\n',
  'src/app.js': 'export const a = 1\n',
  'tests/a.test.js': 'test("a", () => {})\n',
  'tests/b.test.js': 'test("b", () => {})\n',
  'tests/c.test.js': 'test("c", () => {})\n',
  LICENSE: 'MIT',
}

const severityOf = (report, check) => report.findings.find((f) => f.check === check)?.severity

test('a clean repository scores high', () => {
  const report = runChecks(GOOD)
  assert.ok(report.score >= 95)
  assert.equal(report.counts[HIGH], 0)
})

test('no tests is high', () => {
  const snapshot = Object.fromEntries(Object.entries(GOOD).filter(([k]) => !k.startsWith('tests/')))
  assert.equal(severityOf(runChecks(snapshot), 'tests'), HIGH)
})

test('ci that never runs tests is medium', () => {
  const snapshot = { ...GOOD, '.github/workflows/ci.yml': 'jobs:\n  t:\n    steps:\n      - run: echo hi\n' }
  assert.equal(severityOf(runChecks(snapshot), 'ci'), MEDIUM)
})

test('a committed env file and key are high', () => {
  const snapshot = { ...GOOD, '.env': 'API_KEY=abcdefghijklmnop\n', 'src/config.js': 'const apiKey = "sk-abcdefghijklmnopqrstuvwxyz123456"\n' }
  const report = runChecks(snapshot)
  assert.equal(severityOf(report, 'secrets'), HIGH)
  assert.ok(report.counts[HIGH] >= 1)
})

test('committed node_modules is medium', () => {
  assert.equal(severityOf(runChecks({ ...GOOD, 'node_modules/react/index.js': 'x' }), 'artifacts'), MEDIUM)
})

test('a readme promising a script that does not exist is flagged', () => {
  const snapshot = { ...GOOD, 'README.md': GOOD['README.md'] + '\n```bash\nnpm run deploy\n```\n' }
  const finding = runChecks(snapshot).findings.find((f) => f.check === 'readme' && f.message.includes('deploy'))
  assert.ok(finding)
  assert.equal(finding.severity, MEDIUM)
})

test('missing lockfile and licence', () => {
  const snapshot = { ...GOOD }
  delete snapshot['package-lock.json']
  delete snapshot.LICENSE
  const report = runChecks(snapshot)
  assert.equal(severityOf(report, 'install'), MEDIUM)
  assert.equal(severityOf(report, 'license'), LOW)
})

test('a python project with no manifest is high', () => {
  const report = runChecks({ 'README.md': 'x'.repeat(500), 'app/main.py': "print('hi')", 'tests/test_a.py': 'def test(): pass' })
  assert.equal(severityOf(report, 'install'), HIGH)
})

test('an empty repository scores low but never negative', () => {
  const report = runChecks({})
  assert.ok(report.score >= 0 && report.score < 60)
  assert.ok(report.counts[HIGH] >= 2)
})

test('ci that runs the tests is not a finding', () => {
  assert.equal(severityOf(runChecks(GOOD), 'ci'), undefined)
})

test('a clean repository has nothing to flag', () => {
  const report = runChecks(GOOD)
  assert.deepEqual(report.findings, [])
  assert.equal(report.score, 100)
  assert.equal(report.checks.passed, report.checks.run)
})

test('a passing check is counted as checked, not as a finding', () => {
  const snapshot = { ...GOOD }
  delete snapshot.LICENSE
  const report = runChecks(snapshot)
  assert.equal(report.checks.run, 7)
  assert.equal(report.checks.passed, 6)
  assert.equal(report.score, 97)
  assert.deepEqual(report.findings.map((f) => f.check), ['license'])
})

test('the plain README wins over a host-specific variant', () => {
  const snapshot = { ...GOOD, 'README.hf.md': 'A short note for the model hub. No commands.' }
  const report = runChecks(snapshot)
  assert.deepEqual(report.findings, [])
  assert.equal(report.score, 100)
})
