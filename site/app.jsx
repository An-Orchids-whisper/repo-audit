import { useCallback, useEffect, useState } from 'react'
import Report from './report.jsx'
import { fetchSnapshot } from './fetch.js'
import { runChecks } from '../frontend/src/lib/checks.js'

const THEME_KEY = 'repo-audit.theme'

export default function App() {
  const [repo, setRepo] = useState('')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || 'light')

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('p-dark-mode', theme === 'dark')
    root.style.colorScheme = theme === 'dark' ? 'dark' : 'light'
    localStorage.setItem(THEME_KEY, theme)
  }, [theme])

  const audit = useCallback(async () => {
    if (repo.trim().length < 8) return
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const data = await fetchSnapshot(repo)
      const report = runChecks(data.snapshot)
      setResult({ ...data, ...report })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }, [repo])

  return (
    <div className="ra-shell">
      <header className="ra-head">
        <h1 className="ra-wordmark">Repo Health Auditor</h1>
        <p className="ra-sub">what a reviewer notices in the first five minutes</p>
        <button className="ra-theme" type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? 'light' : 'dark'} appearance
        </button>
      </header>

      <div className="ra-form">
        <input
          value={repo}
          onChange={(event) => setRepo(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && audit()}
          placeholder="https://github.com/owner/repo"
          aria-label="Repository URL"
        />
        <button className="ra-submit" onClick={audit} disabled={busy || repo.trim().length < 8}>
          {busy ? 'reading…' : 'audit →'}
        </button>
      </div>
      <p className="ra-hint">public repositories only · read in this tab from GitHub's API · no token, so about 60 an hour</p>
      {error ? <p className="ra-error">{error}</p> : null}

      {result ? (
        <Report result={result} />
      ) : (
        <div className="ra-idle">
          <p className="ra-idle-title">No repository audited yet.</p>
          <p className="ra-idle-copy">
            Paste a public repository above. The report covers tests, CI, a committed .env, a README that promises a
            script the project does not have, build output in the tree, and the licence. A check that passes is counted
            but not listed, and the score is 100 minus a weight per finding.
          </p>
        </div>
      )}

      <footer className="ra-foot">Built in Gwalior, January 2027.</footer>
    </div>
  )
}
