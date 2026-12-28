import { useCallback, useEffect, useState } from 'react'
import { Loader2, Moon, Search, ShieldCheck, Sun } from 'lucide-react'
import Report from './components/Report.jsx'
import { fetchSnapshot } from './lib/fetch.js'
import { runChecks } from './lib/checks.js'

const THEME_KEY = 'repo-audit.theme'

export default function App() {
  const [repo, setRepo] = useState('')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || 'dark')

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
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
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b hairline px-4">
        <ShieldCheck size={16} className="text-accent" strokeWidth={2} />
        <span className="text-[13px] font-semibold tracking-tight">Repo Health Auditor</span>
        <span className="ml-2 text-2xs muted">what a reviewer notices, before they notice it</span>
        <button
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="ml-auto rounded p-1.5 muted hover:bg-[rgba(127,127,127,0.08)]"
          title="Toggle theme"
        >
          {theme === 'dark' ? <Sun size={14} strokeWidth={1.8} /> : <Moon size={14} strokeWidth={1.8} />}
        </button>
      </header>

      <div className="mx-auto w-full max-w-[980px] px-4 pt-4">
        <div className="flex gap-2">
          <input
            value={repo}
            onChange={(e) => setRepo(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && audit()}
            placeholder="https://github.com/owner/repo"
            className="field flex-1 font-mono text-[12.5px]"
          />
          <button className="btn-primary" onClick={audit} disabled={busy || repo.trim().length < 8}>
            {busy ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} strokeWidth={2} />}
            {busy ? 'Reading' : 'Audit'}
          </button>
        </div>
        <p className="mt-1.5 text-2xs muted">
          Public repositories only, read straight from GitHub in this tab. No token, so about 60 audits an hour.
        </p>
        {error ? <p className="mt-2 text-xs text-red-500">{error}</p> : null}
      </div>

      {result ? (
        <div className="flex-1 overflow-auto">
          <Report result={result} />
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 pb-16 text-center">
          <ShieldCheck size={18} className="muted" strokeWidth={1.6} />
          <p className="text-sm font-medium">Paste a repository URL</p>
          <p className="max-w-sm text-xs muted">
            Tests, CI, a committed .env, a README that promises a script the project does not have: it checks the things
            a reviewer finds in the first five minutes.
          </p>
        </div>
      )}
    </div>
  )
}
