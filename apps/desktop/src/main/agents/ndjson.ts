/** Line-buffered NDJSON parser for child-process stdout streams. */

export function createNdjsonParser(onValue: (value: unknown) => void): (chunk: Buffer) => void {
  let buffer = ''
  return (chunk: Buffer) => {
    buffer += chunk.toString('utf8')
    let newline: number
    while ((newline = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      if (!line) continue
      try {
        onValue(JSON.parse(line))
      } catch {
        // Non-JSON noise on stdout (npm warnings etc.) — ignore.
      }
    }
  }
}
