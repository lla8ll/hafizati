import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const root = join(here, '../..')
const cwd = mkdtempSync(join(tmpdir(), 'hafizati-post-'))
const lab = join(cwd, 'lab')
try {
  mkdirSync(join(lab, 'public'), { recursive: true })
  for (const path of ['public/index.html', 'public/app.js', 'public/sw.js',
    'public/manifest.webmanifest', 'twa-manifest.json']) {
    copyFileSync(join(root, path), join(lab, path))
  }
  execFileSync('git', ['apply', '--no-index', join(here, 'web.patch'),
    join(here, 'android-review-only.patch')], { cwd: lab, stdio: 'inherit' })
  for (const path of ['public/app.js', 'public/sw.js']) {
    execFileSync(process.execPath, ['--check', path], { cwd: lab, stdio: 'inherit' })
  }
  execFileSync(process.execPath, ['--test', join(here, 'test.mjs')], { cwd, stdio: 'inherit' })
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
