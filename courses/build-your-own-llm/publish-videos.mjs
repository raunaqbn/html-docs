import { execFile } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { join } from 'node:path'

const execFileAsync = promisify(execFile)
const root = new URL('.', import.meta.url).pathname
const repo = new URL('../..', import.meta.url).pathname
const renderer = join(repo, 'packages', 'html-video', 'src', 'cli.ts')
const project = JSON.parse(await readFile(join(root, 'course.project.json'), 'utf8'))
const force = process.argv.includes('--force')
const workersOption = Number(process.argv.find((value) => value.startsWith('--workers='))?.split('=')[1] ?? 2)
const only = new Set((process.argv.find((value) => value.startsWith('--only='))?.split('=')[1] ?? '').split(',').filter(Boolean))
const state = await readFile(join(root, 'video-publication.json'), 'utf8')
  .then((value) => JSON.parse(value))
  .catch(() => ({
    attention: {
      title: 'Build causal self-attention, then a Transformer · motion study',
      share_url: 'https://www.html-docs.com/v/d932f268d7',
      compositionId: '2e45d843-b218-45ac-af1b-39d3a350d38c',
      studio_url: '/videos/2e45d843-b218-45ac-af1b-39d3a350d38c/studio',
    },
  }))

const lessons = project.modules.flatMap((courseModule) => courseModule.lessons)
const selectedLessons = only.size ? lessons.filter((lesson) => only.has(lesson.id)) : lessons
const queue = force ? [...selectedLessons] : selectedLessons.filter((lesson) => !state[lesson.id])
let stateWrite = Promise.resolve()

function parseResult(stdout) {
  const trimmed = stdout.trim()
  const start = trimmed.lastIndexOf('\n{')
  return JSON.parse(start >= 0 ? trimmed.slice(start + 1) : trimmed)
}

async function publish(lesson) {
  const lessonDir = join(root, lesson.videoProject, '..')
  const { stdout } = await execFileAsync(process.execPath, [
    '--import',
    'tsx',
    renderer,
    'publish',
    lessonDir,
    '--prompt',
    `Teach “${lesson.title}” as a narrated build-along: orient the useful win, trace the invariant chain, explain the causal mechanism, connect it to code, and land on the tested build gate.`,
    '--provider',
    'codex',
    '--quality',
    'standard',
  ], {
    cwd: repo,
    env: process.env,
    maxBuffer: 8 * 1024 * 1024,
  })
  const result = parseResult(stdout)
  state[lesson.id] = {
    title: result.title,
    video_url: result.video_url,
    poster_url: result.poster_url,
    share_url: result.share_url,
    studio_url: result.studio_url,
    compositionId: result.compositionId,
  }
  stateWrite = stateWrite.then(() => writeFile(join(root, 'video-publication.json'), `${JSON.stringify(state, null, 2)}\n`))
  await stateWrite
  process.stdout.write(`${lesson.id}\t${result.compositionId}\t${result.share_url}\n`)
}

const workers = Array.from({ length: Math.min(Math.max(1, workersOption), queue.length) }, async () => {
  while (queue.length) {
    const lesson = queue.shift()
    if (lesson) await publish(lesson)
  }
})

await Promise.all(workers)
console.log(JSON.stringify({ published: Object.keys(state).length, lessons: lessons.length }, null, 2))
