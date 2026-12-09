import Papa from 'papaparse'
import { findHeaderRow, headerlessColumns } from './parser'

export interface CsvReadResult {
  headers: string[]
  rows: Record<string, string>[]
  /** No header row was found, and the columns couldn't be told apart by what they hold */
  noHeaderRow?: true
}

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024 // 10 MB

export async function readCsvFile(file: File): Promise<CsvReadResult> {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error(
      `${file.name} is ${(file.size / 1024 / 1024).toFixed(1)} MB — files over 10 MB are not supported. ` +
        'Export a smaller date range from your bank.',
    )
  }
  try {
    return parseCsvText(decodeCsv(await readBytes(file)))
  } catch (err) {
    throw new Error(`Failed to parse ${file.name}: ${err instanceof Error ? err.message : String(err)}`)
  }
}

function readBytes(file: File): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error ?? new Error('could not read the file'))
    reader.readAsArrayBuffer(file)
  })
}

/**
 * A CSV file's text from its bytes: UTF-16 when it starts with a UTF-16 byte-order mark; UTF-8
 * when it starts with a UTF-8 one, or when any of its non-ASCII text is valid UTF-8 (stray invalid
 * bytes replaced, as before); otherwise, when it has non-ASCII bytes and none is valid UTF-8,
 * Windows-1252, which most exports that aren't UTF-8 use (a café's é would otherwise be garbled).
 * Windows-1252's accented letters, each followed by plain text, are never valid UTF-8. UTF-16
 * without a byte-order mark isn't recognized.
 */
export function decodeCsv(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  const text = new TextDecoder('utf-8').decode(bytes)
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return text
  let invalid = false
  for (const ch of text) {
    if (ch === '\ufffd') invalid = true
    else if (ch > '\u007f') return text
  }
  return invalid ? new TextDecoder('windows-1252').decode(bytes) : text
}

/**
 * The rows of a CSV's text under its header row, found past any account summary or title an
 * export puts above it (parser.ts findHeaderRow); header names trimmed, blank ones named by their
 * position, repeated ones numbered. A file with no header row whose columns can be told apart by
 * what they hold gets names for them (headerlessColumns); otherwise its first row is the header,
 * and format detection says what's missing.
 */
export function parseCsvText(text: string): CsvReadResult {
  const { data } = Papa.parse<string[]>(text, { skipEmptyLines: 'greedy' })
  const at = findHeaderRow(data)
  const named = at < 0 ? headerlessColumns(data) : null
  const [names, body] = at >= 0 ? [data[at], data.slice(at + 1)] : named ? [named, data] : [data[0] ?? [], data.slice(1)]
  const headers = uniqueHeaders(names)
  const rows = body.map((cells) => Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? ''])))
  return at < 0 && !named ? { headers, rows, noHeaderRow: true } : { headers, rows }
}

/** Trimmed header names, a blank one named by its position, a repeated one numbered: "Reference (2)". */
function uniqueHeaders(names: string[]): string[] {
  const seen = new Set<string>()
  return names.map((raw, i) => {
    const base = raw.trim() || `Column ${i + 1}`
    let name = base
    for (let n = 2; seen.has(name); n++) name = `${base} (${n})`
    seen.add(name)
    return name
  })
}
