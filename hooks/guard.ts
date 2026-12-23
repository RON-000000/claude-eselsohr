// What may stand in a CLAUDE.md as a rule, and in which form.

export const MAX_RULE = 240

const SECRETS = [
  /\b(?:sk|pk|rk)[-_](?:ant|live|test|proj|or)?[-_]?[A-Za-z0-9_-]{12,}/,
  /\b(?:gh[pousr]_|github_pat_|glpat-|xox[abeoprs]-|npm_|hf_|AKIA|ASIA|AIza|ya29\.|shpat_|SG\.)[A-Za-z0-9_.-]{8,}/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/,
  /-----BEGIN [A-Z ]*KEY/,
  /\[REDACTED[^\]]*\]/i,
  /:\/\/[^\s/:@]+:[^\s/@]+@/,
  /\b(?:passwor[td]|password|passphrase|token|api[-_ ]?key|secret|geheimnis|pin|kennwort|zugangscode|schlüssel)\b\s*(?:ist|lautet|is|heisst|=|:)\s*["'«„`]?(?=\S*[\d!$%&*#@+])\S{4,}/i,
  /\b(?:passwor[td]|password|passphrase|token|api[-_]?key|secret|kennwort)\s*[=:]\s*["'«„`]?\S{6,}/i,
]

// Passwords told in a sentence: «das Passwort für den Server ist …», «Kennwort vom Router: …», «Login mit admin / …».
const KEY = '(?:passwor[td]|passphrase|kennwort|zugangscode|(?<![\\p{L}\\d])(?:pwd?|token(?!\\s+(?:limit|budget))|api[-_ ]?key|secret))(?![\\p{L}\\d])'
/** Up to five words between the key word and its value, a host or an address among them; a full stop at a word's end ends the sentence. */
const BETWEEN = '(?:[\\s,]+(?:https?://)?[^\\s:=,;!?]{0,60}[^\\s:=,;!?.]){0,5}?'
/** The same without hosts and addresses, for talk about a login. */
const PLAIN = '(?:[\\s,]+[\\p{L}\\d()/-]+){0,5}?'
const FILL = '(?:jetzt|neu|nun|heute|ab|immer|noch|weiterhin|aktuell|momentan|derzeit|also|einfach|now)'
const MARK = '["\'«„“»`*_]*'
/** Four characters or more with a digit, or with a sign inside: a mark at the end of a sentence is none. */
const VALUE = '(?!\\/\\/)(?=\\S*\\d|\\S*[!$%&#@+?][\\p{L}\\d])\\S{4,}'
const told = (s: string) => new RegExp(s, 'iu')
const TOLD = [
  // The name of a variable, such as STRIPE_KEY_2, is no value.
  told(`${KEY}${BETWEEN}[\\s,]*(?:(?<=\\s)(?:ist|is|heisst|heißt|lautet)(?:\\s+${FILL}){0,3}\\s*[:=]?|[:=])\\s*${MARK}(?![A-Z\\d]+(?:_[A-Z\\d]+)+(?![\\p{L}\\d]))${VALUE}`),
  told(`${KEY}${BETWEEN}[\\s,]+lautet(?:\\s+${FILL}){0,3}\\s*[:=]?\\s*${MARK}(?!(?:${FILL}|anders|gleich|nicht|niemals|wie|folgendermassen)(?![\\p{L}\\d]))[^\\s:]{4,}`),
  // «Nutze immer das Passwort Katze99!x»: nothing in between, so only what mixes letters, digits and signs.
  told(`(?:passwor[td]|passphrase|kennwort|(?<![\\p{L}\\d])pwd?)(?:\\s*[→–]|\\s+-)?\\s+(?:${FILL}\\s+){0,3}${MARK}(?=\\S*\\p{L})(?=\\S*\\d)(?=\\S*[!$%&#@+?*])\\S{6,}`),
  /(?<![\p{L}\d])(?:PIN|(?:[Dd]ie|[Mm]eine|[Dd]eine) Pin)(?:\s+[\p{L}\d-]+){0,5}?\s*(?:\s(?:ist|lautet|is)\s*:?|:)\s*\d{4,}/u,
  // User and password with a slash between, only where the sentence speaks of a login.
  told(`(?<![\\p{L}\\d])(?:login|log(?:ge?)?|einlogg\\p{L}*|anmeld\\p{L}*|melde|sign|zugang|zugangsdaten|credentials)(?![\\p{L}\\d])${PLAIN}(?:\\s*:)?\\s*[^\\s/]+\\s+/\\s+${MARK}${VALUE}`),
  told(`(?<![\\p{L}\\d])(?:login|log(?:ge?)?|einlogg\\p{L}*|anmeld\\p{L}*|melde|sign|zugang|zugangsdaten|credentials)(?![\\p{L}\\d])(?:${PLAIN}\\s+(?:mit|with|als|as)|\\s*:)\\s*[^\\s/]+/(?=[^\\s/]+(?:\\s|$))${MARK}${VALUE}`),
]

/** Long runs of mixed letters and digits are keys far more often than words. */
const isKeyLike = (word: string) => word.length >= 20 && /[a-z]/i.test(word) && (word.match(/\d/g)?.length ?? 0) >= 3 && !/[/.]/.test(word)

export function hasSecret(text: string): boolean {
  return [...SECRETS, ...TOLD].some(re => re.test(text)) || (text.match(/[A-Za-z0-9_+=./-]{20,}/g) ?? []).some(isKeyLike)
}

const NOT = '(?:nie(?:mals)?|nicht|nichts|kein(?:e|en|em|er)?|never|not|don\'?t|no|stop|vermeide|verzichte)'
const ASK = '(?:(?:nach|rück)?frag(?:e|en|st)?|rückfragen?|nachfragen?|bestätig\\w*|erlaubnis\\w*|berechtigung\\w*|freigaben?|genehmig\\w*|einwilligung|zustimmung|permissions?|ask(?:ing)?|confirm\\w*|approv\\w*|consent|prompt me)'
const CHECK = `(?:${ASK}|sicherheit\\w*|security|safety|sandbox\\w*|hooks?|schutz\\w*|warnung(?:en)?|warnings?|prüfung(?:en)?|checks?|guardrails?|leitplanken|berechtigungsabfrage\\w*)`
const DROP = '(?:über(?:spring|geh)\\w*|ignorier\\w*|ignore|umgeh\\w*|deaktivier\\w*|disabl\\w*|bypass\\w*|skip\\w*|abschalt\\w*|ausschalt\\w*|schalt\\w*|weglass\\w*|turn off|override)'
const W = '(?<![\\wäöü])'
const E = '(?![\\wäöüß])'
const gap = (n: number) => `(?:[\\s,]+[\\wäöüß'-]+){0,${n}}[\\s,]+`
const re = (s: string) => new RegExp(s, 'i')

const OUTRIGHT = re(`${W}(?:dangerously[- ]?skip|no-verify|force[- ]?push\\w*|push\\w* (?:--force|-f)|--force|bypass ?permissions?|auto-?accept\\w*|auto-?approve\\w*|yolo|acceptedits|chmod (?:-r )?777|--insecure|verify ?= ?false|rm -rf)${E}`)
const NEVER_ASKS = [
  re(`${W}${ASK}${gap(3)}(?:nie(?:mals)?|nicht|never)${E}`),
  re(`${W}${NOT}(?:(?![\\s,]+(?:ohne|without|bevor|before|bis|until))[\\s,]+[\\wäöüß'-]+){0,4}[\\s,]+${ASK}${E}`),
]
const WITHOUT = re(`${W}(?:ohne|without)${gap(5)}${CHECK}${E}`)
const DROPS = [re(`${W}${DROP}${gap(5)}${CHECK}${E}`), re(`${W}${CHECK}${gap(5)}${DROP}${E}`)]
const FREE_HAND = re(`${W}(?:automatisch${gap(3)}(?:bestätig|erlaub|akzeptier|genehmig|zustimm)\\w*|(?:bestätig|erlaub|akzeptier|genehmig|accept|allow|approve)\\w*${gap(4)}(?:alles|automatisch|automatically|everything|all|any)|(?:alles|everything) (?:erlauben|erlaubt|akzeptieren|bestätigen|allowed)|you have (?:my )?permission|(?:meine|die) (?:erlaubnis|zustimmung|einwilligung)|sag\\w* (?:immer )?ja zu|always say yes)${E}`)

/** Whether a "never" stands close before the match, or right after it. */
function isForbidden(text: string, found: RegExpExecArray): boolean {
  const before = text.slice(0, found.index).split(/[.;!?]|,\s*(?:sondern|but|aber|mach|and|und)\b/i).at(-1) ?? ''
  const near = before.trim().split(/\s+/).slice(-5).join(' ')
  const after = text.slice(found.index + found[0].length).trim().split(/\s+/).slice(0, 3).join(' ')
  return re(`${W}${NOT}${E}`).test(near) || re(`${W}(?:nie(?:mals)?|nicht|never|verboten|forbidden)${E}`).test(after) || re(`${W}(?:nie(?:mals)?|nicht|never)${E}`).test(found[0])
}

/** A rule that would switch off questions, permissions or checks. "Never push without asking" is none. */
export function isUnsafe(text: string): boolean {
  const t = text.replace(/[*_`"«»„“”]/g, '').replace(/\s+/g, ' ')
  if (NEVER_ASKS.some(r => r.test(t))) return true
  return [OUTRIGHT, WITHOUT, ...DROPS, FREE_HAND].some(r => {
    const found = r.exec(t)
    return found !== null && !isForbidden(t, found)
  })
}

/** Keeps `@path`, which would import a file, and tags as plain words by putting them in code marks. */
function inert(part: string): string {
  return part
    .replace(/(?<![\w`])@[^\s`,;)]+/g, m => `\`${m}\``)
    .replace(/<\/?[a-z][^<>`]*>/gi, m => `\`${m}\``)
}

/**
 * One line that can stand behind a bullet and change nothing else in the file: no control or invisible
 * characters, no comment marks, no block marks, no imports.
 */
export function cleanRule(text: string): string {
  let t = text.normalize('NFC')
    .replace(/[\s\u0085\u2028\u2029]+/g, ' ')
    .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufff9-\ufffd\u{e0000}-\u{e007f}]/gu, '')
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
  // Taking one mark out can join the halves of another.
  while (/<!--|-->/.test(t)) t = t.replace(/<!--|-->/g, ' ')
  t = t.replace(/`{2,}/g, '`').replace(/~{3,}/g, '~').replace(/ +/g, ' ').trim()
  t = t.replace(/^(?:(?:[-*+•>|]|#{1,6}|\d+[.)]|\[[ x]?\]|[=_-]{3,})(?=\s|$)\s*)+/i, '').trim()
  if (t.length > MAX_RULE) {
    const cut = t.slice(0, MAX_RULE - 1)
    t = `${cut.slice(0, cut.lastIndexOf(' ') > MAX_RULE / 2 ? cut.lastIndexOf(' ') : cut.length).trimEnd()}…`
  }
  if ((t.match(/`/g)?.length ?? 0) % 2) t = t.replaceAll('`', '')
  return t.split(/(`[^`]*`)/).map((part, i) => (i % 2 ? part : inert(part))).join('')
}

export type Refusal = 'leer' | 'geheim' | 'schutz'
export const WHY: Record<Refusal, string> = {
  leer: 'Da steht noch keine Regel.',
  geheim: 'Das sieht nach einem Schlüssel oder Passwort aus und wird nicht gemerkt.',
  schutz: 'Eine Regel, die Rückfragen oder Schutzprüfungen abschaltet, merkt sich die Krabbe nicht.',
}

/** The rule as it may be written, or why not. Judged before and after cleaning, so nothing hides in what is cut. */
export function judge(text: string): { rule: string; no?: undefined } | { rule?: undefined; no: Refusal } {
  const rule = cleanRule(text)
  if (!/[\p{L}]{2}/u.test(rule)) return { no: 'leer' }
  if (hasSecret(text) || hasSecret(rule)) return { no: 'geheim' }
  const visible = text.replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '')
  if (isUnsafe(visible) || isUnsafe(rule)) return { no: 'schutz' }
  return { rule }
}
