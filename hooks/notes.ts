// The section `## Gemerkt` of a CLAUDE.md, as text in and text out. Every other line stays byte for byte.

export const HEADING = '## Gemerkt'

export type Bullet = { rule: string; from: number; to: number }
type Line = { text: string; from: number; to: number; eol: string }
type Section = { heading: Line; end: number; bullets: Bullet[] }

function linesOf(text: string): Line[] {
  const all: Line[] = []
  const re = /([^\r\n]*)(\r\n|\n|\r|$)/g
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m[0] === '') break
    all.push({ text: m[1] as string, from: m.index, to: m.index + m[0].length, eol: m[2] as string })
  }
  return all
}

/** The section with its bullets; headings inside code blocks and comments are only text. */
function sectionOf(text: string): Section | undefined {
  const all = linesOf(text)
  let fence = ''
  let isComment = false
  let found: Section | undefined
  let isLoose = true
  for (const line of all) {
    const bare = line.text.replace(/^\ufeff/, '')
    if (isComment) {
      if (bare.includes('-->')) isComment = false
      continue
    }
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(bare)?.[1]
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && bare.trim() === mark) fence = ''
      continue
    }
    if (mark) {
      fence = mark
      isLoose = true
      continue
    }
    if (bare.lastIndexOf('<!--') > bare.lastIndexOf('-->')) {
      isComment = true
      continue
    }
    const heading = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/.exec(bare)
    if (heading) {
      if (found && (heading[1] as string).length <= 2) {
        found.end = line.from
        return found
      }
      if (!found && heading[1] === '##' && heading[2]?.trim().toLowerCase() === 'gemerkt') found = { heading: line, end: text.length, bullets: [] }
      isLoose = true
      continue
    }
    if (!found) continue
    const bullet = /^ {0,3}[-*+]\s+(.*)$/.exec(bare)
    const last = found.bullets.at(-1)
    if (bullet) {
      found.bullets.push({ rule: (bullet[1] as string).trim(), from: line.from, to: line.to })
      isLoose = false
    } else if (last && !isLoose && bare.trim()) {
      // A rule somebody wrapped by hand goes on in the next line.
      last.rule = `${last.rule} ${bare.trim()}`
      last.to = line.to
    } else isLoose = true
  }
  return found
}

export const rulesOf = (text: string): string[] => sectionOf(text)?.bullets.map(b => b.rule) ?? []

/** Bullets outside the section, only read to notice a rule that is there already. */
export function otherRules(text: string): string[] {
  const section = sectionOf(text)
  return linesOf(text).filter(l => !section || l.from < section.heading.from || l.from >= section.end)
    .map(l => /^\s*[-*+]\s+(.*)$/.exec(l.text)?.[1]?.trim() ?? '').filter(r => r.length > 3 && r.length <= 400)
}

const eolOf = (text: string) => /\r\n|\n|\r/.exec(text)?.[0] ?? '\n'

/** What an edit came to, and what taking it back needs. */
export type Edit = { text: string; inserted: string; madeSection: boolean }

/** Adds a bullet at the end of the section, making the section at the end of the file where there is none. */
export function addRule(text: string, rule: string): Edit {
  const section = sectionOf(text)
  if (!section) {
    const eol = eolOf(text)
    const isEnded = text === '' || /[\r\n]$/.test(text)
    const before = text === '' || text === '\ufeff' ? '' : /(?:\r\n|\n|\r(?!\n))[ \t]*(?:\r\n|\n|\r)$/.test(text) ? '' : isEnded ? eol : eol + eol
    const inserted = `${before}${HEADING}${eol}${eol}- ${rule}${isEnded || text === '\ufeff' ? eol : ''}`
    return { text: text + inserted, inserted, madeSection: true }
  }
  const last = section.bullets.at(-1)
  const at = last?.to ?? section.heading.to
  const before = text.slice(0, at)
  const eol = eolOf(before) === '\n' && !/\n/.test(before) ? eolOf(text) : /(\r\n|\n|\r)$/.exec(before)?.[0] ?? eolOf(text)
  const isEnded = /[\r\n]$/.test(before)
  // Under a bare heading the first bullet gets its blank line; the lines already there stay as they are.
  const gap = last ? '' : eol
  const tail = text.slice(at)
  const after = !last && tail.trim() && !/^[ \t]*(\r\n|\n|\r)/.test(tail) ? eol : ''
  const inserted = isEnded ? `${gap}- ${rule}${eol}${after}` : `${eol}${gap}- ${rule}`
  return { text: before + inserted + tail, inserted, madeSection: false }
}

const find = (text: string, rule: string) => sectionOf(text)?.bullets.find(b => b.rule === rule)

/** Puts one rule in another's place; undefined where the old one is gone. */
export function replaceRule(text: string, old: string, rule: string): string | undefined {
  const b = find(text, old)
  if (!b) return undefined
  const span = text.slice(b.from, b.to)
  const lead = /^\ufeff? {0,3}[-*+]\s+/.exec(span)?.[0] ?? '- '
  return `${text.slice(0, b.from)}${lead}${rule}${/(\r\n|\n|\r)$/.exec(span)?.[0] ?? ''}${text.slice(b.to)}`
}

/** Takes a rule out; undefined where it is gone already. */
export function removeRule(text: string, rule: string): string | undefined {
  const b = find(text, rule)
  if (!b) return undefined
  const before = text.slice(0, b.from)
  // The last line of a file without a final newline leaves none behind.
  if (b.to === text.length && !/[\r\n]$/.test(text)) return before.replace(/(\r\n|\n|\r)$/, '')
  return before + text.slice(b.to)
}

/** Takes back what `addRule` did: to the byte where nothing came after it, else only the bullet. */
export function undoAdd(text: string, rule: string, inserted: string, madeSection: boolean): string | undefined {
  if (text.endsWith(inserted) && find(text, rule)?.to === text.length) {
    if (madeSection || rulesOf(text).length > 0) return text.slice(0, text.length - inserted.length)
  }
  return removeRule(text, rule)
}

/** Puts a removed rule back behind the one it followed, or at the end of the section. */
export function putBack(text: string, rule: string, behind: string | undefined): string {
  const section = sectionOf(text)
  const first = section?.bullets[0]
  const at = behind === undefined ? first?.from : section?.bullets.find(b => b.rule === behind)?.to
  if (at === undefined || !/(^|[\r\n])$/.test(text.slice(0, at)) || at === text.length) return addRule(text, rule).text
  return `${text.slice(0, at)}- ${rule}${eolOf(text)}${text.slice(at)}`
}

/** Bytes a text takes in UTF-8, to notice a file that did not read as what it is. */
export function byteLength(text: string): number {
  let n = 0
  for (const c of text) {
    const p = c.codePointAt(0) as number
    n += p < 0x80 ? 1 : p < 0x800 ? 2 : p < 0x10000 ? 3 : 4
  }
  return n
}
