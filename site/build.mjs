/**
 * build.mjs — bundle site/ into the single index.html that GitHub Pages serves.
 *
 * One file, no assets, no network at runtime except api.github.com. The rules it
 * runs are frontend/src/lib/checks.js, the same file the tests in frontend/test
 * and the Python port in backend/app are checked against.
 */
import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(here, '..', 'index.html')

const bundle = await build({
  entryPoints: [path.join(here, 'main.jsx')],
  bundle: true,
  minify: true,
  format: 'iife',
  jsx: 'automatic',
  target: 'es2020',
  legalComments: 'inline',
  define: { 'process.env.NODE_ENV': '"production"' },
  write: false,
})

const js = bundle.outputFiles[0].text
const css = await readFile(path.join(here, 'styles.css'), 'utf8')
const template = await readFile(path.join(here, 'index.html'), 'utf8')

const html = template.replace('/* CSS */', () => css).replace('/* JS */', () => js)
await writeFile(out, html)
console.log(`wrote ${out} (${html.length} bytes)`)
