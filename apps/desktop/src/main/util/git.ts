/**
 * Git plumbing for the session detail: diff stats (diff meter), full diff
 * text (the Diff tab), branch/ahead state and the user-gated push. Degrades
 * gracefully outside git repos or when git is unavailable.
 */

import { execFile } from 'node:child_process'

const GIT_ENV = {
  ...process.env,
  // macOS with an unaccepted Xcode license: route git through the
  // CommandLineTools shims instead of the Xcode ones.
  DEVELOPER_DIR: process.env.DEVELOPER_DIR ?? '/Library/Developer/CommandLineTools',
}

function git(cwd: string, args: string[], timeout = 8000): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      'git',
      args,
      { cwd, timeout, env: GIT_ENV, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => resolve(err ? null : String(stdout)),
    )
  })
}

/** Branch + sync state: what's committed-but-unpushed, what's still dirty. */
export interface GitSyncState {
  isRepo: boolean
  branch: string
  /** Commits on HEAD not on the upstream (what a push would send). */
  ahead: number
  behind: number
  /** True when there's no upstream to push to. */
  noUpstream: boolean
  dirtyFiles: number
}

export async function gitSyncState(cwd: string): Promise<GitSyncState> {
  const status = (await git(cwd, ['status', '--porcelain=v2', '--branch'])) ?? ''
  const branch = status.match(/^# branch\.head (.+)$/m)?.[1]?.trim()
  if (!branch) {
    return { isRepo: false, branch: '', ahead: 0, behind: 0, noUpstream: false, dirtyFiles: 0 }
  }
  const counts = status.match(/^# branch\.ab \+(\d+) -(\d+)$/m)
  const dirty = status.split('\n').filter((line) => line && !line.startsWith('#')).length
  if (!status.match(/^# branch\.upstream /m) || !counts) {
    return { isRepo: true, branch, ahead: 0, behind: 0, noUpstream: true, dirtyFiles: dirty }
  }
  return {
    isRepo: true,
    branch,
    ahead: Number(counts[1]) || 0,
    behind: Number(counts[2]) || 0,
    noUpstream: false,
    dirtyFiles: dirty,
  }
}

const DIFF_CAP = 400_000

/** The two diffs that matter before a push: uncommitted work, and commits
 *  the upstream hasn't seen. Each capped so a huge diff can't flood IPC. */
export async function diffFull(
  cwd: string,
): Promise<{ working: string; unpushed: string; capped: boolean }> {
  const working = (await git(cwd, ['diff', 'HEAD'])) ?? ''
  const unpushed = (await git(cwd, ['diff', '@{upstream}...HEAD'])) ?? ''
  return {
    working: working.slice(0, DIFF_CAP),
    unpushed: unpushed.slice(0, DIFF_CAP),
    capped: working.length > DIFF_CAP || unpushed.length > DIFF_CAP,
  }
}

/** User-gated push. Never called by agents — only the Push button. */
export async function gitPush(cwd: string): Promise<{ ok: boolean; message: string }> {
  return new Promise((resolve) => {
    execFile('git', ['push'], { cwd, timeout: 60_000, env: GIT_ENV }, (err, stdout, stderr) => {
      const out = `${stdout}\n${stderr}`.trim()
      resolve(err ? { ok: false, message: out || err.message } : { ok: true, message: out })
    })
  })
}

export interface DiffStat {
  isRepo: boolean
  files: number
  insertions: number
  deletions: number
}

export function diffShortstat(cwd: string): Promise<DiffStat> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['diff', '--shortstat'],
      {
        cwd,
        timeout: 4000,
        env: {
          ...process.env,
          // macOS with an unaccepted Xcode license: route git through the
          // CommandLineTools shims instead of the Xcode ones.
          DEVELOPER_DIR: process.env.DEVELOPER_DIR ?? '/Library/Developer/CommandLineTools',
        },
      },
      (err, stdout) => {
        if (err) {
          resolve({ isRepo: false, files: 0, insertions: 0, deletions: 0 })
          return
        }
        // "3 files changed, 184 insertions(+), 52 deletions(-)" or "" (clean)
        const s = stdout.trim()
        resolve({
          isRepo: true,
          files: Number(s.match(/(\d+) files? changed/)?.[1] ?? 0),
          insertions: Number(s.match(/(\d+) insertions?/)?.[1] ?? 0),
          deletions: Number(s.match(/(\d+) deletions?/)?.[1] ?? 0),
        })
      },
    )
  })
}
