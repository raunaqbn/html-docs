import { execFile } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { join } from 'node:path'

const execFileAsync = promisify(execFile)
const root = new URL('.', import.meta.url).pathname
const repo = new URL('../..', import.meta.url).pathname
const script = '/Users/raunaqnaidu/.codex/skills/html-docs/scripts/video.sh'
const project = JSON.parse(await readFile(join(root, 'course.project.json'), 'utf8'))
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
const queue = lessons.filter((lesson) => !state[lesson.id])

function parseResult(stdout) {
  const trimmed = stdout.trim()
  const start = trimmed.lastIndexOf('\n{')
  return JSON.parse(start >= 0 ? trimmed.slice(start + 1) : trimmed)
}

async function publish(lesson) {
  const lessonDir = join(root, lesson.videoProject, '..')
  const { stdout } = await execFileAsync(script, [
    'publish',
    lessonDir,
    '--prompt',
    `Teach the central mechanism of “${lesson.title}” as a precise silent motion study, then land on the build gate.`,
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
  await writeFile(join(root, 'video-publication.json'), `${JSON.stringify(state, null, 2)}\n`)
  process.stdout.write(`${lesson.id}\t${result.compositionId}\t${result.share_url}\n`)
}

const workers = Array.from({ length: Math.min(1, queue.length) }, async () => {
  while (queue.length) {
    const lesson = queue.shift()
    if (lesson) await publish(lesson)
  }
})

await Promise.all(workers)
console.log(JSON.stringify({ published: Object.keys(state).length, lessons: lessons.length }, null, 2))
