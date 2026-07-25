import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'

const sourceRoot = resolve(
  process.argv[2]
    || process.env.HTML_DOCS_SKILL_SOURCE
    || join(process.cwd(), '..', 'html-docs-skill', 'html-docs'),
)
const targetRoot = resolve(process.cwd(), 'public', 'agents')

await mkdir(targetRoot, { recursive: true })
await Promise.all([
  cp(join(sourceRoot, 'references'), join(targetRoot, 'references'), {
    recursive: true,
    force: true,
  }),
  cp(join(sourceRoot, 'scripts'), join(targetRoot, 'scripts'), {
    recursive: true,
    force: true,
  }),
])

const skill = await readFile(join(sourceRoot, 'SKILL.md'), 'utf8')
await writeFile(join(targetRoot, 'skill.md'), skill)
console.log(`Synced ${basename(sourceRoot)}/SKILL.md and its release assets to public/agents.`)
