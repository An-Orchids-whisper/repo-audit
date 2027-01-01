/**
 * fetch.js — read a public repository through GitHub's REST API, in the tab.
 *
 * No token: the page is static and asks api.github.com directly, so the rate
 * limit is 60 requests an hour. One audit costs one tree call plus one call per
 * file it reads, which is why the file list is capped.
 */

const API = 'https://api.github.com'
const HEADERS = { Accept: 'application/vnd.github+json' }

const MANIFEST_PATH =
  /^(readme[^/]*|package\.json|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|pyproject\.toml|requirements\.txt|pipfile|go\.mod|cargo\.toml|licen[cs]e[^/]*|\.env|\.github\/workflows\/[^/]+\.ya?ml|\.gitlab-ci\.yml|\.circleci\/config\.yml)$/i
const TEST_PATH = /(^|\/)(tests?|__tests__|spec)\/|(_test\.|\.test\.|test_|_spec\.)/i

export function parseRepo(url) {
  const match = /github\.com[/:]([^/\s]+)\/([^/\s#?]+)/.exec((url || '').trim())
  if (!match) throw new Error('That does not look like a GitHub repository URL.')
  return { owner: match[1], name: match[2].replace(/\.git$/, '') }
}

async function api(path) {
  const response = await fetch(`${API}${path}`, { headers: HEADERS })
  if (response.status === 404) throw new Error('Repository not found, or it is private.')
  if (response.status === 403) throw new Error('GitHub rate limit reached. Try again in a few minutes.')
  if (!response.ok) throw new Error(`GitHub answered ${response.status}.`)
  return response.json()
}

export async function fetchSnapshot(url, cap = 40) {
  const { owner, name } = parseRepo(url)
  const meta = await api(`/repos/${owner}/${name}`)
  const branch = meta.default_branch || 'main'
  const tree = (await api(`/repos/${owner}/${name}/git/trees/${branch}?recursive=1`)).tree || []
  const paths = tree.filter((node) => node.type === 'blob').map((node) => node.path)

  // The files that carry the findings first, then a few tests to count them.
  const manifests = paths.filter((path) => MANIFEST_PATH.test(path))
  const tests = paths.filter((path) => TEST_PATH.test(path)).slice(0, 10)
  const wanted = [...new Set([...manifests, ...tests])].slice(0, cap)

  const snapshot = {}
  const reads = await Promise.all(
    wanted.map(async (path) => {
      try {
        const file = await fetch(`${API}/repos/${owner}/${name}/contents/${path}?ref=${branch}`, { headers: HEADERS })
        if (!file.ok) return null
        const body = await file.json()
        if (body.encoding !== 'base64' || !body.content) return null
        const binary = atob(body.content.replace(/\n/g, ''))
        const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0))
        return [path, new TextDecoder().decode(bytes)]
      } catch {
        return null
      }
    }),
  )
  for (const entry of reads) if (entry) snapshot[entry[0]] = entry[1]

  return {
    repo: `${owner}/${name}`,
    branch,
    stars: meta.stargazers_count || 0,
    pushedAt: meta.pushed_at,
    fileCount: paths.length,
    filesRead: Object.keys(snapshot).length,
    truncated: paths.length > wanted.length,
    snapshot,
  }
}
