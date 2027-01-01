/**
 * checks.js — the same rules as backend/app/checks.py, in the browser.
 *
 * The deployed auditor is a static page, so it talks to api.github.com itself
 * (public repos only, no token) and runs these checks locally. Every check is a
 * pure function over a snapshot, which is what the tests exercise.
 */

export const HIGH = 'high'
export const MEDIUM = 'medium'
export const LOW = 'low'

const TEST_PATH = /(^|\/)(tests?|__tests__|spec)\/|(_test\.|\.test\.|test_|_spec\.)/
const CI_PATH = /^\.github\/workflows\/[^/]+\.ya?ml$|^\.gitlab-ci\.yml$|^\.circleci\/config\.yml$/
const SECRET_HINTS =
  /(sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN (RSA |EC )?PRIVATE KEY-----|(api[_-]?key|secret|password|token)\s*[:=]\s*['"][^'"]{12,}['"])/i
const BUILD_ARTIFACTS = /(^|\/)(node_modules|dist|build|\.next|__pycache__|\.venv)\//

const finding = (check, severity, message, evidence = '') => ({ check, severity, message, evidence })

export function manifestOf(snapshot) {
  const info = { kind: null, scripts: {}, deps: [] }
  if (snapshot['package.json'] !== undefined) {
    info.kind = 'node'
    try {
      const data = JSON.parse(snapshot['package.json'])
      info.scripts = data.scripts || {}
      info.deps = Object.keys(data.dependencies || {})
    } catch {
      info.broken = 'package.json is not valid JSON'
    }
  } else if (snapshot['pyproject.toml'] !== undefined || snapshot['requirements.txt'] !== undefined) {
    info.kind = 'python'
  } else if (Object.keys(snapshot).some((p) => p.endsWith('.py'))) {
    info.kind = 'python'
  }
  return info
}

export function checkTests(snapshot, manifest) {
  const findings = []
  const tests = Object.keys(snapshot).filter((p) => TEST_PATH.test(p))
  if (tests.length === 0) {
    findings.push(finding('tests', HIGH, 'No test files at all.', 'looked for tests/, test_*.py, *.test.js'))
  } else if (tests.length < 3) {
    findings.push(finding('tests', MEDIUM, `Only ${tests.length} test file(s).`, tests.slice(0, 3).join(', ')))
  }
  const hasRunner = ['test', 'tests', 'pytest'].some((k) => k in manifest.scripts)
  if (tests.length && manifest.kind === 'node' && !hasRunner) {
    findings.push(finding('tests', MEDIUM, 'Tests exist but package.json has no test script.', 'add scripts.test so npm test works'))
  }
  return findings
}

export function checkCi(snapshot) {
  const workflows = Object.keys(snapshot).filter((p) => CI_PATH.test(p))
  if (workflows.length === 0) {
    return [finding('ci', MEDIUM, 'No CI configuration.', 'nothing runs the tests on a push')]
  }
  const runsTests = workflows.some((p) => /\b(npm (run )?test|pytest|go test|cargo test|mvn test|node --test)\b/.test(snapshot[p]))
  // A workflow that runs the tests is the thing we wanted. Nothing to report.
  if (runsTests) return []
  return [finding('ci', MEDIUM, 'CI exists but never runs the tests.', workflows[0])]
}

export function checkSecrets(snapshot) {
  const findings = []
  for (const [path, text] of Object.entries(snapshot)) {
    if (/\.(lock|png|jpg|jpeg|svg|ico)$/.test(path)) continue
    if (SECRET_HINTS.test(text || '')) {
      findings.push(finding('secrets', HIGH, 'Something that looks like a credential is committed.', path))
    }
    if (/(^|\/)\.env$/.test(path)) {
      findings.push(finding('secrets', HIGH, '.env is committed.', path))
    }
  }
  return findings
}

export function checkArtifacts(snapshot) {
  const artifacts = Object.keys(snapshot).filter((p) => BUILD_ARTIFACTS.test(p))
  if (!artifacts.length) return []
  return [finding('artifacts', MEDIUM, `${artifacts.length} committed build or dependency files.`, artifacts.slice(0, 3).join(', '))]
}

const README_NAMES = ['readme.md', 'readme.markdown', 'readme.rst', 'readme.txt', 'readme']

export function readmePath(snapshot) {
  const paths = Object.keys(snapshot)
  const exact = README_NAMES.map((name) => paths.find((p) => p.toLowerCase() === name)).find(Boolean)
  if (exact) return exact
  // README.hf.md and README.space.md are variants for a host; the shortest name is the plain one.
  return paths.filter((p) => /^readme/i.test(p)).sort((a, b) => a.length - b.length)[0] || null
}

export function checkReadme(snapshot, manifest) {
  const path = readmePath(snapshot)
  if (!path) return [finding('readme', HIGH, 'No README.', 'a visitor has no idea how to run this')]
  const readme = snapshot[path]
  const findings = []
  if (readme.trim().length < 400) findings.push(finding('readme', MEDIUM, 'README is very short.', `${readme.trim().length} characters`))
  if (!readme.includes('```')) findings.push(finding('readme', MEDIUM, 'README has no code block, so probably no setup commands.', 'show the install and run commands'))
  if (!/\b(test|tests|pytest|npm test)\b/i.test(readme)) findings.push(finding('readme', LOW, 'README never mentions tests.', ''))

  const claimed = new Set([...readme.matchAll(/npm run ([a-z:\-]+)/g)].map((m) => m[1]))
  const scripts = new Set(Object.keys(manifest.scripts || {}))
  const missing = [...claimed].filter((name) => !scripts.has(name))
  if (missing.length) {
    findings.push(finding('readme', MEDIUM, `README tells the reader to run a script that does not exist: ${missing.sort().join(', ')}.`, `package.json scripts: ${[...scripts].sort().join(', ') || 'none'}`))
  }
  return findings
}

export function checkInstall(snapshot, manifest) {
  if (manifest.broken) return [finding('install', HIGH, manifest.broken, 'package.json')]
  if (manifest.kind === 'node' && !['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml'].some((p) => p in snapshot)) {
    return [finding('install', MEDIUM, 'No lockfile, so installs are not reproducible.', 'commit package-lock.json')]
  }
  if (manifest.kind === 'python' && !['requirements.txt', 'pyproject.toml', 'Pipfile'].some((p) => p in snapshot)) {
    return [finding('install', HIGH, 'No dependency manifest.', 'requirements.txt or pyproject.toml')]
  }
  return []
}

export function checkLicense(snapshot) {
  return Object.keys(snapshot).some((p) => /^licen[cs]e/i.test(p))
    ? []
    : [finding('license', LOW, 'No licence file.', 'public code with no licence is not reusable')]
}

const WEIGHTS = { [HIGH]: 18, [MEDIUM]: 8, [LOW]: 3 }
const ORDER = { [HIGH]: 0, [MEDIUM]: 1, [LOW]: 2 }

export function runChecks(snapshot) {
  const manifest = manifestOf(snapshot)
  // A check that finds nothing still ran: it is counted as checked, not as a finding.
  const checks = [
    () => checkTests(snapshot, manifest),
    () => checkCi(snapshot),
    () => checkSecrets(snapshot),
    () => checkArtifacts(snapshot),
    () => checkReadme(snapshot, manifest),
    () => checkInstall(snapshot, manifest),
    () => checkLicense(snapshot),
  ]
  const findings = []
  let passed = 0
  for (const check of checks) {
    const found = check()
    if (found.length === 0) passed += 1
    findings.push(...found)
  }
  const penalty = findings.reduce((total, f) => total + WEIGHTS[f.severity], 0)
  findings.sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || a.check.localeCompare(b.check))
  return {
    score: Math.max(0, 100 - penalty),
    kind: manifest.kind,
    checks: { run: checks.length, passed },
    counts: {
      [HIGH]: findings.filter((f) => f.severity === HIGH).length,
      [MEDIUM]: findings.filter((f) => f.severity === MEDIUM).length,
      [LOW]: findings.filter((f) => f.severity === LOW).length,
    },
    findings,
  }
}
