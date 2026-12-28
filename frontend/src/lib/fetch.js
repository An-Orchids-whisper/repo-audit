/**
 * fetch.js — read a public repo straight from api.github.com in the browser.
 *
 * GitHub allows cross-origin reads of public repositories, so the deployed
 * auditor needs no server and no token. The anonymous limit is 60 requests an
 * hour, which is why only the files the checks need are fetched.
 */

const API = 'https://api.github.com'
const HEADERS = { Accept: 'application/vnd.github+json' }

const WANTED =
  /^(readme[^/]*|package\.json|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|pyproject\.toml|requirements\.txt|pipfile|go\.mod|cargo\.toml|licen[cs]e[^/]*|\.env|\.github\/workflows\/[^/]+\.ya?ml|\.gitlab-ci\.yml|\.circleci\/config\.yml)$/i
const TEST_OR_SOURCE = /(^|\/)(tests?|__tests__|spec)\/|(_test\.|\.test\.|test_|_spec\.)/i

export function parseRepo(url) {
  const match = /github\.com[/:]([^/\s]+)\/([^/\s#?]+)/.exec((url || '').trim())
  if (!match) throw new Error('That does not look like a GitHub repository URL.')
  return { owner: match[1], name: match[2].replace(/\.git$/, '') }
}

async function get(path) {
  const res = await fetch(`${API}${path}`, { headers: HEADERS })
  if (res.status === 404) throw new Error('Repository not found, or it is private.')
  if (res.status === 403) throw new Error('GitHub rate limit reached. Try again in a few minutes.')
  if (!res.ok) throw new Error(`GitHub answered ${res.status}.`)
  return res.json()
}

export async function fetchSnapshot(url, maxFiles = 40) {
  const { owner, name } = parseRepo(url)
  const meta = await get(`/repos/${owner}/${name}`)
  const branch = meta.default_branch || 'main'
  const tree = await get(`/repos/${owner}/${name}/git/trees/${branch}?recursive=1`)
  const paths = (tree.tree || []).filter((n) => n.type === 'blob').map((n) => n.path)

  const wanted = paths.filter((p) => WANTED.test(p))
  const tests = paths.filter((p) => TEST_OR_SOURCE.test(p)).slice(0, 10)
  const keep = [...new Set([...wanted, ...tests])].slice(0, maxFiles)

  const snapshot = {}
  const results = await Promise.all(
    keep.map(async (path) => {
      try {
        const res = await fetch(`${API}/repos/${owner}/${name}/contents/${path}?ref=${branch}`, { headers: HEADERS })
        if (!res.ok) return null
        const data = await res.json()
        if (data.encoding !== 'base64' || !data.content) return null
        const binary = atob(data.content.replace(/\n/g, ''))
        const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
        return [path, new TextDecoder().decode(bytes)]
      } catch {
        return null
      }
    }),
  )
  for (const entry of results) if (entry) snapshot[entry[0]] = entry[1]

  return {
    repo: `${owner}/${name}`,
    branch,
    stars: meta.stargazers_count || 0,
    pushedAt: meta.pushed_at,
    fileCount: paths.length,
    filesRead: Object.keys(snapshot).length,
    truncated: paths.length > keep.length,
    snapshot,
  }
}
