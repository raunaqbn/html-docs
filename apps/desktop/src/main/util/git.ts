/**
 * Working-diff stats for the session detail's diff meter. Degrades to
 * { isRepo: false } outside git repos or when git is unavailable.
 */

import { execFile } from 'node:child_process'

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
