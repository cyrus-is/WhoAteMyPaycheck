/**
 * Which dropped or chosen files load, and what the user is told about the rest. The drop box, the
 * file picker and a drop anywhere on the page all go through these, so they behave the same.
 */

/** A text file may be a bank's export under another name; one that isn't fails as such when parsed */
function isText(file: File): boolean {
  return /\.(csv|tsv|txt)$/i.test(file.name) || file.type.startsWith('text/')
}

/** The files to load, and the ones refused for not being text files, each in the order given */
export function splitDropped(files: File[]): { csv: File[]; refused: File[] } {
  return { csv: files.filter(isText), refused: files.filter((f) => !isText(f)) }
}

const NAMES_SHOWN = 3

/** Names the refused files, each once and at most three, and says how to get a CSV instead */
export function notCsvMessage(refused: File[]): string {
  const unique = [...new Set(refused.map((f) => f.name))]
  const others = unique.length - NAMES_SHOWN
  const parts = others > 0 ? [...unique.slice(0, NAMES_SHOWN), `${others} other${others === 1 ? '' : 's'}`] : unique
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
  const verb = unique.length === 1 ? "isn't a CSV file" : "aren't CSV files"
  return `${list} ${verb}. On your bank's website, look for Download or Export and choose CSV.`
}

/**
 * Whether a drag carries files, rather than text or a link. While dragging, only `types` says so:
 * the browser keeps `files` empty until the drop
 */
export function carriesFiles(data: Pick<DataTransfer, 'types' | 'files'> | null): boolean {
  if (!data) return false
  return Array.from(data.types ?? []).includes('Files') || (data.files?.length ?? 0) > 0
}
