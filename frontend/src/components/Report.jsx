import { AlertTriangle, CheckCircle2, Info } from 'lucide-react'

const SEVERITY = {
  high: { label: 'High', className: 'text-red-500', Icon: AlertTriangle },
  medium: { label: 'Medium', className: 'text-amber-500', Icon: Info },
  low: { label: 'Low', className: 'text-[color:var(--muted)]', Icon: CheckCircle2 },
}

export default function Report({ result }) {
  const { repo, branch, stars, pushedAt, fileCount, filesRead, truncated, score, counts, findings } = result
  const tone = score >= 85 ? 'text-emerald-500' : score >= 60 ? 'text-amber-500' : 'text-red-500'

  return (
    <div className="mx-auto w-full max-w-[980px] px-4 py-4">
      <div className="flex items-start gap-4 rounded-md border hairline p-4">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium">{repo}</p>
          <p className="mt-0.5 font-mono text-2xs muted">
            {branch} · {fileCount} files · {filesRead} read{truncated ? ' (capped)' : ''} · {stars} stars
            {pushedAt ? ` · last push ${new Date(pushedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
          </p>
        </div>
        <div className="text-right">
          <p className={`font-mono text-2xl ${tone}`}>{score}</p>
          <p className="text-2xs muted">out of 100</p>
        </div>
      </div>

      <div className="mt-2 flex gap-3 text-2xs muted">
        <span>{counts.high} high</span>
        <span>{counts.medium} medium</span>
        <span>{counts.low} low</span>
      </div>

      <div className="mt-4 overflow-hidden rounded-md border hairline">
        <div className="grid grid-cols-[90px_120px_1fr] gap-3 border-b hairline px-3 py-1.5 text-2xs uppercase tracking-wide muted">
          <span>Severity</span>
          <span>Check</span>
          <span>What a reviewer sees</span>
        </div>
        {findings.map((f, i) => {
          const { label, className, Icon } = SEVERITY[f.severity]
          return (
            <div key={i} className="grid grid-cols-[90px_120px_1fr] items-start gap-3 border-b hairline px-3 py-2 text-[13px]">
              <span className={`flex items-center gap-1 text-2xs ${className}`}>
                <Icon size={12} strokeWidth={2} /> {label}
              </span>
              <span className="font-mono text-2xs muted">{f.check}</span>
              <div className="min-w-0">
                <p>{f.message}</p>
                {f.evidence ? <p className="mt-0.5 truncate font-mono text-2xs muted">{f.evidence}</p> : null}
              </div>
            </div>
          )
        })}
        {findings.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs muted">Nothing to flag. That is rare.</div>
        ) : null}
      </div>
    </div>
  )
}
