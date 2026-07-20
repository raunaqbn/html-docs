#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { captureSnapshots, getSampleTimes, renderComposition, validateCompositionStatic, videoCompositionSchema } from './index'

async function main() {
  const [command, file, ...args] = process.argv.slice(2)
  if (!command || !file) usage()
  const composition = videoCompositionSchema.parse(JSON.parse(await readFile(resolve(file), 'utf8')))
  if (command === 'check') {
    const report = validateCompositionStatic(composition)
    console.log(JSON.stringify(report, null, 2))
    process.exitCode = report.ok ? 0 : 1
    return
  }
  if (command === 'snapshot') {
    const atIndex = args.indexOf('--at')
    const times = atIndex >= 0 && args[atIndex + 1]
      ? args[atIndex + 1].split(',').map(Number)
      : getSampleTimes(composition)
    const snapshots = await captureSnapshots(composition, times)
    for (const snapshot of snapshots) await writeFile(resolve(`snapshot-${snapshot.timeMs}.png`), snapshot.png)
    console.log(`Wrote ${snapshots.length} snapshots.`)
    return
  }
  if (command === 'render') {
    const outputIndex = args.indexOf('--output')
    const outputPath = outputIndex >= 0 && args[outputIndex + 1] ? resolve(args[outputIndex + 1]) : resolve('render.mp4')
    const result = await renderComposition(composition, { outputPath })
    console.log(JSON.stringify(result, null, 2))
    return
  }
  usage()
}

function usage(): never {
  console.error('Usage: html-video <check|snapshot|render> composition.json [--at 0,1000] [--output out.mp4]')
  process.exit(2)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : error)
  process.exit(1)
})
