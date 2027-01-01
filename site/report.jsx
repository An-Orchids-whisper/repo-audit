const LABEL = { high: 'high', medium: 'medium', low: 'low' }

export default function Report({ result }) {
  const { repo, branch, stars, pushedAt, fileCount, filesRead, truncated, score, checks, counts, findings } = result
  const tone = score >= 85 ? 'good' : score >= 60 ? 'ok' : 'bad'
  const pushed = pushedAt
    ? ` · last push ${new Date(pushedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`
    : ''

  return (
    <div className="ra-body">
      <div className="ra-main">
        {findings.length === 0 ? (
          <p className="ra-none">Nothing to flag. That is rare.</p>
        ) : (
          <table className="ra-findings">
            <thead>
              <tr>
                <th>severity</th>
                <th>check</th>
                <th>what a reviewer sees</th>
              </tr>
            </thead>
            <tbody>
              {findings.map((finding, index) => (
                <tr key={index}>
                  <td>
                    <span className="ra-sev" data-sev={finding.severity}>
                      {LABEL[finding.severity]}
                    </span>
                  </td>
                  <td className="ra-check">{finding.check}</td>
                  <td>
                    <p className="ra-message">{finding.message}</p>
                    {finding.evidence ? <p className="ra-evidence">{finding.evidence}</p> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <aside className="ra-side">
        <p className="ra-side-label">score</p>
        <p className="ra-score" data-tone={tone}>
          {score}
        </p>
        <p className="ra-score-of">out of 100</p>
        <p className="ra-meta">
          {repo}
          <br />
          {branch} · {fileCount} files · {filesRead} read{truncated ? ' (capped)' : ''}
          <br />
          {stars} stars{pushed}
        </p>
        <ul className="ra-counts">
          <li>
            <b>{counts.high}</b> high
          </li>
          <li>
            <b>{counts.medium}</b> medium
          </li>
          <li>
            <b>{counts.low}</b> low
          </li>
        </ul>
        {checks ? (
          <p className="ra-checks">
            {checks.passed} of {checks.run} checks passed
          </p>
        ) : null}
      </aside>
    </div>
  )
}
