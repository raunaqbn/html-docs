import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { loadState, saveState, statePath } from './templates/hooks/canvas-lib.mjs'

function project(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'canvas-test-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  return cwd
}

const cli = fileURLToPath(new URL('./bin/init.mjs', import.meta.url))

test('Canvas requires explicit init, installs locally and ignores private state', (t) => {
  const cwd = project(t)
  const run = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' })
  assert.match(run(), /shares prompts/)
  assert.match(run('--help'), /shares prompts/)
  assert.deepEqual(readdirSync(cwd), [])

  run('init')
  run('init')
  const claude = join(cwd, '.claude')
  assert.ok(!readdirSync(claude).includes('settings.json'))
  const settings = JSON.parse(readFileSync(join(claude, 'settings.local.json'), 'utf8'))
  assert.equal(settings.hooks.SessionStart.length, 1)
  const rules = readFileSync(join(cwd, '.gitignore'), 'utf8').split('\n')
  for (const file of ['settings.local.json', 'canvas/steering/', 'canvas/state/', 'canvas/fleet.json']) {
    assert.equal(rules.filter((rule) => rule === '.claude/' + file).length, 1)
  }
})

test('Canvas restricts both new and previously saved session files to their owner', {
  skip: process.platform === 'win32',
}, (t) => {
  const cwd = project(t)
  const file = statePath(cwd, 'example')
  saveState(cwd, 'example', { step: 1 })
  assert.equal(statSync(file).mode & 0o777, 0o600)
  chmodSync(file, 0o644)
  saveState(cwd, 'example', { step: 2 })
  assert.equal(statSync(file).mode & 0o777, 0o600)
  assert.deepEqual(loadState(cwd, 'example'), { step: 2 })
})
