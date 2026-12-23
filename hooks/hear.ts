// Hears a lasting rule in what a person typed. No model here: only patterns, tuned to stay quiet.

/** `sure`: clear enough to offer as it stands. `maybe`: worth one question to the model, never an offer of its own. */
export type Heard = { sentence: string; around: string; how: 'sure' | 'maybe' }

const MAX_TYPED = 1200
const MAX_LINES = 12

/** Senders a person types through. `sdk` is the desktop app, and `claude -p` too, which has no screen. */
export function isTypedBy(origin: { kind: string } | undefined, hasSurface: boolean): boolean {
  return hasSurface && (origin?.kind === 'composer' || origin?.kind === 'bridge' || origin?.kind === 'sdk')
}

/**
 * What the app noted in the transcript about this very prompt. The desktop app sends the briefs of other
 * sessions through the same door as typed prompts, and only this stamp tells them apart. Undefined where
 * no row of the prompt is there (yet): rows older than `since` belong to an earlier one.
 */
export function stampOf(tail: string, text: string, since = 0): 'typed' | 'other' | undefined {
  const lines = tail.split('\n')
  const start = text.trim().slice(0, 200)
  const wordsIn = (content: unknown) => (typeof content === 'string' ? content : Array.isArray(content) ? content.map(b => (typeof b?.text === 'string' ? b.text : '')).join('\n') : '')
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i] as string
    if (!line.includes('"user"') && !line.includes('"queued_command"')) continue
    try {
      const row = JSON.parse(line)
      // Typed while Claude was working: such a prompt stands in a row of another kind.
      const queued = row?.type === 'attachment' && row.attachment?.type === 'queued_command' ? row.attachment : undefined
      if (!queued && row?.type !== 'user') continue
      if (!wordsIn(queued ? queued.prompt : row.message?.content).includes(start)) continue
      if (Date.parse(row.timestamp) < since) return undefined
      const isTyped = queued ? queued.humanTurn === true && queued.origin?.kind === 'human' : row.turnOrigin === 'human'
      return isTyped && row.hostSaysNotTyped !== true ? 'typed' : 'other'
    } catch {
      // The first line of a tail is usually cut.
    }
  }
  return undefined
}

/** The person's own words: without code, tagged blocks, quotations and lists. '' where the whole looks brought in. */
export function typedOnly(text: string): string {
  if (text.length > 100_000) return ''
  let t = text.replace(/\r\n?/g, '\n')
  // Tagged blocks come from the app, other mods or a paste. One that never closes takes the rest with it.
  for (let i = 0; i < 20; i += 1) {
    const open = /<([a-z][\w-]*)\b[^<>\n]*>/i.exec(t)
    if (!open) break
    const name = open[1] as string
    const isBlock = /[_-]/.test(name) || t.slice(open.index + open[0].length).startsWith('\n')
    const close = t.toLowerCase().indexOf(`</${name.toLowerCase()}`, open.index)
    if (close < 0 && !isBlock) {
      t = `${t.slice(0, open.index)}‹${name}›${t.slice(open.index + open[0].length)}`
      continue
    }
    const end = close < 0 ? t.length : t.indexOf('>', close) + 1 || t.length
    t = `${t.slice(0, open.index)}\n${t.slice(end)}`
  }
  t = t.replace(/(^|\n)[ \t]*(```|~~~)[\s\S]*?(\n[ \t]*\2[^\n]*|$)/g, '\n').replace(/\[(Pasted text|Eingefügter Text|Image|Bild)[^\]]*\]/gi, ' ')
  if (/^\s*(Another Claude session|Background \(from the session|Base directory for this skill)/i.test(t)) return ''
  const lines = t.split('\n').filter(l => l.trim())
  if (t.trim().length > MAX_TYPED || lines.length > MAX_LINES) return ''
  // Lists, headings, tables, shell lines and logs are brought in far more often than they are typed.
  return lines.filter(l => !/^\s*([-*+•>|#$%]|\d+[.)]\s|\d{2,4}[-:]\d{2}|\[?(error|warn|info|debug)\b|at\s+\S+\s*\()/i.test(l)).join('\n').trim()
}

/** Splits into sentences; the dots of short forms and file names do not end one. */
export function sentences(text: string): string[] {
  const held = text.replace(/\b(z|d|u|o|i|v)\.\s?(b|h|a|ä|d)\./gi, m => m.replace(/\./g, '\u0001')).replace(/\b(bzw|usw|etc|ca|vgl|inkl|evtl|e\.g|i\.e|vs|nr)\./gi, m => m.replace(/\./g, '\u0001'))
  return held.split(/(?<=[.!?…])\s+|\n+/).map(s => s.replaceAll('\u0001', '.').trim()).filter(Boolean)
}

const FILLER = /^(?:(?:nein|nee|nö|ja|also|ähm?|öhm?|hm+|bitte|ok(?:ay)?|und|aber|hey|hallo|claude|doch|(?:stopp?|halt|du|no)(?=\s*[,.:;!-])|no(?=\s+(?:please|use|always|never|don))|moment|genau|gut|danke|super|sorry|merci|naja|so|ach|nochmal|übrigens|dann|easy|perfekt|yes|yeah|please|and|but|also|well|hi|wait|thanks|great|btw|oh|actually|just)(?=[\s,.:;!-]|$)[\s,.:;!-]*)+/i

// Orders about how to work, not about what a program should do.
const DO_DE = 'nimm|nutze?|benutze?|benütze?|verwende?|schreibe?|antworte?|frage?|committe?|commite?|pushe?|teste?|prüfe?|überprüfe?|lass|lasse|lies|lese|sage?|sprich|spreche|rede|erkläre?|formatiere?|installiere?|starte?|führe?|halte|bleibe?|achte|denke?|vergiss|lösche?|fasse?|gib|arbeite?|beantworte?|melde|zeige?|mache?|erstelle?|benenne?|nenne?|kommentiere?|ändere?|fass|vermeide?|verzichte?|duze?|sieze?|rate|plane?|warte?|übersetze?|informiere?|hol|hole|respektiere?|beachte'
const LOOSE_DE = /^(zeige?|mache?|erstelle?|gib|halte|lasse?|ändere?|starte?|führe?|fasse?|lösche?|nenne?|sage?|hole?)$/i
const INF_DE = 'nehmen|nutzen|benutzen|benützen|verwenden|schreiben|antworten|fragen|nachfragen|committen|commiten|pushen|testen|prüfen|überprüfen|lesen|sagen|sprechen|reden|erklären|formatieren|installieren|beantworten|kommentieren|löschen|arbeiten|duzen|siezen|planen|abwarten|warten|übersetzen|melden|beachten|mergen|bestätigen|ausführen|laufen lassen|anfassen|benennen'
const DO_EN = 'use|run|write|commit|push|ask|answer|reply|respond|test|check|speak|talk|format|explain|install|read|prefer|comment|follow|avoid|work|merge|tell|include|name|keep|touch|edit|delete|add|make|create|put|start|show|give'
const LOOSE_EN = /^(add|make|create|put|start|show|give|include|keep|delete|edit)$/i
// Said for one-off orders as often as for rules, so they never make a clear rule by themselves.
const MORE_DE = 'deploye?|baue?|speichere?|öffne|lade|stelle?|lege?|setze?|füge|veröffentliche|exportiere'
const MORE_EN = 'deploy|build|save|open|upload|publish|set'

const NEVER_LASTING = 'noch|wieder|mehr(?= )|öfter|besser|schlechter|schlimmer|langsamer|schneller|grösser|kleiner|das gleiche|dasselbe|das selbe|derselbe|dieselbe|der gleiche|die gleiche'
const ALWAYS = `(?:immer(?!\\s+(?:${NEVER_LASTING})\\b)(?<!wie immer)|jedes ?mal|stets|prinzipiell)`
const NEVER = '(?:nie(?:mals)?(?: mehr| wieder)?|kein(?:e|en|em|er)?\\b[^,.;]{0,40}\\bmehr|nicht mehr|nur noch)'
const LASTING_DE = '(?:ab (?:jetzt|sofort|heute|nun)|von (?:jetzt|nun|heute) an|künftig|zukünftig|in zukunft|in der zukunft|(?:beim )?nächste[ns] mal|das nächste mal|grundsätzlich|generell|für die zukunft)'
const LASTING_EN = '(?:from now on|from here on|going forward|in (?:the )?future|next time|as a rule|in general)'

/** A question put to Claude: "prüfe, warum nie …" tells of the thing, not of how to work. `if` and `wie` only after a verb of looking. */
const ASKED = /(?<![\wäöü])(?:ob|warum|wieso|weshalb|why|whether)(?![\wäöüß])[^,;]*$/i
const ASKED_HOW = /^(?:über)?(?:prüfe?|teste?|zeige?|erkläre?|sage?|lies|lese|frage?|check|test|tell|show|explain|read|ask)(?![\wäöüß])[^,;]*\s(?:wie|how|if)\s[^,;]*$/i
/** A second clause about something else: "read the log, it always fails". */
const ABOUT_IT = /,\s*(?:it|he|she|they|es|er|da)\s[^,;]*$/i

/** Said for the task at hand, so no rule. */
const ONCE = /\b(diesmal|dieses mal|dies mal|für dieses eine mal|nur (hier|jetzt|heute|kurz|dieses|diese|diesen)|ausnahmsweise|vorerst|fürs erste|vorläufig|für den moment|im moment|gerade eben|for now|this time|just (this )?once|right now|for this (one|task|file|time)|today only|für (diese|diesen|dieses) (datei|task|aufgabe|fall|button|seite|commit|test|bild|text))\b/i
/** Reports what someone else said. */
const REPORTED = /\b(kund(?:e|in|en)|chef(?:in)?|dozent(?:in)?|lehrer(?:in)?|kolleg(?:e|in|en)|er|sie|jemand|doku(?:mentation)?|fehlermeldung|artikel|mail|he|she|client|customer|boss|docs?|documentation|article|error)\s+(?:\w+\s+)?(schreib(?:t|en)|sag(?:t|en|te|ten)|mein(?:t|en|te)|will|wollen|möchte|steht|says?|said|wrote|writes|wants?|told)\b/i
/** The text of something to be written, not an order to Claude. */
const FOR_A_TEXT = /\b(readme|changelog|fehlermeldung|tooltip|platzhalter|überschrift|slogan|newsletter|e-?mail an|blog(?:post|artikel)?|landing ?page|in den text|in die (?:doku|datei|mail)|ins? (?:dokument|formular)|auf die (?:seite|website|webseite)|into the (?:docs?|readme|text)|on the (?:page|site|website))\b/i

const has = (s: string, re: string) => new RegExp(`(?<![\\wäöü])(?:${re})(?![\\wäöüß])`, 'i').test(s)

/** Keeps the length, so that a word inside quotation marks neither starts nor ends a match. */
const masked = (s: string) => s.replace(/«[^»]*»|„[^“”"]*[“”"]|“[^”]*”|"[^"]*"|`[^`]*`|‚[^‘]*‘/g, m => '§'.repeat(m.length))
/** The part before a clause that tells about the thing itself: "ein Skript, das immer …". */
const mainClause = (s: string) => s.split(/,\s*(?:der|die|das|den|dem|wo|which|who|weil|because|damit|sodass|so dass)\b|\s(?:damit|sodass|so dass|weil|because|so that|which|that)\s/i)[0] as string

function weigh(raw: string): 'sure' | 'maybe' | undefined {
  const all = masked(raw).replace(/\s+/g, ' ').trim()
  const s = all.replace(FILLER, '')
  if (!s || s.length > 400 || ONCE.test(all) || REPORTED.test(all) || FOR_A_TEXT.test(all)) return undefined
  if (/\?\s*$/.test(all) && !/^(?:kannst|könntest|würdest|can|could|would|will) (?:du|you)\b/i.test(s)) return undefined
  const isAsked = /^(?:kannst|könntest|würdest|can|could|would|will) (?:du|you)\b/i.test(s)

  // Complaints about having said it before.
  const said = /\b(?:ich )?hab(?:e)?(?: ich)?(?: es| das)?(?: dir)?(?: doch)?(?: schon| bereits| mehrmals| x ?mal| \w+ ?mal)* (?:gesagt|geschrieben|erklärt)\b|\bwie oft (?:muss|soll) ich\b|\bi(?:'ve| have)?(?: already)? told you\b|\bi already said\b|\bhow many times\b/i.exec(s)
  if (said) {
    const rest = s.slice(said.index + said[0].length)
    if (has(rest, `${ALWAYS}|${NEVER}|kein(?:e|en|em|er)?|never|always|not to|stop|don'?t`)) return 'sure'
    return has(rest, 'du sollst|sollst|nicht|ohne|nur|auf (?:deutsch|englisch)|to|you should') ? 'maybe' : undefined
  }
  const remember = /^(?:merke? dir|merk es dir|vergiss (?:nie|nicht)|remember|keep in mind|denk (?:immer |bitte )?dr?an)\b[\s,:]*(?:dass |that |to )?/i.exec(s)
  if (remember) {
    const rest = s.slice(remember[0].length)
    if (rest.split(' ').length < 3) return undefined
    return has(rest, `${ALWAYS}|${NEVER}|kein(?:e|en)?|always|never|${LASTING_DE}|${LASTING_EN}`) ? 'sure' : 'maybe'
  }

  const main = mainClause(s)
  const first = /^[\wäöü'-]+/i.exec(main)?.[0] ?? ''
  const ordersDe = new RegExp(`^(?:${DO_DE}|${MORE_DE})$`, 'i').test(first)
  const ordersEn = new RegExp(`^(?:${DO_EN}|${MORE_EN})$`, 'i').test(first)
  const isMore = new RegExp(`^(?:${MORE_DE}|${MORE_EN})$`, 'i').test(first)
  const isLoose = isMore || LOOSE_DE.test(first) || LOOSE_EN.test(first)
  const you = /\b(?:du sollst|sollst du|du musst|musst du|du darfst|darfst du|du kannst|kannst du|könntest du|würdest du)\b/i.test(main)
  const wish = /\b(?:ich|wir) (?:will|wollen|möchte|möchten|mag|mögen|brauche|hätte gern(?:e)?)\b|\b(?:will|möchte) ich\b|\bmir ist (?:es )?wichtig\b/i.test(main)

  const before = main.slice(0, new RegExp(`(?<![\\wäöü])(?:${ALWAYS}|${NEVER}|nie(?:mals)?|${LASTING_DE}|${LASTING_EN}|always|never|every time)(?![\\wäöüß])`, 'i').exec(main)?.index ?? 0)
  const isInQuestion = ASKED.test(before) || ASKED_HOW.test(before)
  // Behind an "und" the sentence may have gone back to the order.
  const isPastQuestion = isInQuestion && /\s(?:und|and|aber|but)\s/i.test(before)
  if (isInQuestion && !isPastQuestion) return undefined
  // "Nimm das nicht mehr" can be meant for this once.
  const isWeak = isPastQuestion || ABOUT_IT.test(before) || !has(main, `${ALWAYS}|nie(?:mals)?|always|never|every time`)

  // "Ab jetzt …", "from now on …"
  const lasting = new RegExp(`(?<![\\wäöü])(?:${LASTING_DE}|${LASTING_EN})(?![\\wäöü])`, 'i').exec(main)
  if (lasting) {
    const rest = `${main.slice(0, lasting.index)} ${main.slice(lasting.index + lasting[0].length)}`.trim().replace(FILLER, '')
    const orders = has(rest, `${DO_DE}|${INF_DE}`) || /\b(?:please|always|never|don'?t|do not|only|i want you to|you should)\b/i.test(rest) || new RegExp(`^(?:,\\s*)?(?:${DO_EN})\\b`, 'i').test(rest)
    // "In Zukunft wollen wir …" tells of plans.
    if (/\b(?:wollen|möchten|werden|planen) wir\b|\bwir (?:wollen|möchten|werden|planen)\b|\bwe (?:will|want|plan)\b/i.test(rest) && !you) return undefined
    if (/^(?:grundsätzlich|generell)$/i.test(lasting[0]) && ASKED_HOW.test(`${main} `)) return 'maybe'
    if (orders || you) return 'sure'
    if (new RegExp(`^(?:${MORE_DE}|${MORE_EN})(?!\\s+(?:ich|wir)\\b)(?![\\wäöüß])`, 'i').test(rest)) return 'maybe'
    return wish || has(rest, `kein(?:e|en|em|er)?|nur noch|${ALWAYS}|nie(?:mals)?`) ? 'maybe' : undefined
  }

  if (/\bich (?:will|möchte) nicht,? dass du\b/i.test(main)) return 'maybe'
  const always = has(main, `${ALWAYS}|${NEVER}|nie(?:mals)?`)
  if (always) {
    // "Mach das nicht mehr" names nothing to keep.
    if (/^\w+ (?:das|es|so was|sowas) (?:bitte )?(?:nicht mehr|nie wieder|nie mehr|nie)[.! ]*$/i.test(s)) return undefined
    if (ordersDe) return isLoose || isWeak ? 'maybe' : 'sure'
    if (you) return isWeak ? 'maybe' : 'sure'
    // "Immer erst fragen", "nie ohne Test committen"
    if (new RegExp(`^(?:${ALWAYS}|nie(?:mals)?(?: mehr| wieder)?|nur noch|kein(?:e|en)?)(?![\\wäöü])`, 'i').test(main)) {
      if (has(main, INF_DE)) return isWeak ? 'maybe' : 'sure'
      return /\bbitte\b/i.test(all) && main.split(' ').length <= 9 || /^kein(?:e|en)?\b.*\bmehr\b/i.test(main) && main.split(' ').length <= 6 ? 'maybe' : undefined
    }
    if (wish) return 'maybe'
    if (/^wenn du\b/i.test(s) && has(s, DO_DE)) return 'sure'
    if (/^(?:die |alle |deine |meine )?(?:commits?|commit-?nachrichten|antworten|kommentare|tests?|branches|variablen?|texte|pull requests?|prs?)\b.*\b(?:sollen|sollten|müssen|soll|muss|immer|nie)\b/i.test(main)) return 'maybe'
  }
  // "Mach keine Commits ohne mein Ok"
  if (ordersDe && has(main, 'kein(?:e|en|em|er)?\\b[^,;]*\\bohne')) return 'maybe'
  if (/^(?:immer wenn|jedes ?mal,? wenn) du\b/i.test(s) && has(s, DO_DE)) return 'sure'
  // "In diesem Projekt nehmen wir pnpm", "wir schreiben hier Deutsch"
  if (/\b(?:in diesem (?:projekt|repo)|hier)\b/i.test(main) && /\b(?:nehmen|nutzen|benutzen|verwenden|schreiben) wir\b|\bwir (?:nehmen|nutzen|benutzen|verwenden|schreiben)\b/i.test(main)) return 'maybe'
  if (/\b(?:du hast|du bist|du benutzt|du nimmst|du schreibst)\b.*\bschon wieder\b|\bschon wieder\b.*\b(?:du|hast du)\b/i.test(s) && /\b(?:nicht|statt|kein(?:e|en)?|sondern|wir (?:nehmen|nutzen|verwenden)|ohne)\b/i.test(s)) return 'maybe'
  if (/^hör(?:e)? (?:bitte )?(?:endlich )?auf\b.*\bzu \w+en\b|^hör(?:e)? (?:bitte )?(?:endlich )?auf mit\b/i.test(s)) return 'maybe'

  // English
  const adverb = /^(?:you should |you must |i want you to |remember to )?(always|never|don'?t ever|do not ever)\s+([a-z]+)/i.exec(main)
  if (adverb && !/^never\s?mind/i.test(s)) {
    const verb = adverb[2] as string
    if (new RegExp(`^(?:${MORE_EN})$`, 'i').test(verb)) return 'maybe'
    if (new RegExp(`^(?:${DO_EN})$`, 'i').test(verb)) return LOOSE_EN.test(verb) ? 'maybe' : 'sure'
    return undefined
  }
  if (ordersEn && /\b(?:always|never|every time|not .+ anymore)\b/i.test(main)) return isLoose || isWeak ? 'maybe' : 'sure'
  if (/^(?:don'?t|do not) (?:ever )?[a-z]+\b.*\b(?:anymore|ever again|again)\b/i.test(main)) return 'maybe'
  if (/^stop (?:adding|using|writing|putting|running|committing|pushing|creating|saying|making)\b/i.test(main)) return 'maybe'
  if (/^(?:whenever|every time) you\b/i.test(s) && has(s, DO_EN)) return 'sure'
  if (/^(?:in this (?:project|repo),? )?we (?:always|never|only) (?:use|write|run)\b|^in this (?:project|repo),? we (?:use|write)\b/i.test(main)) return 'maybe'
  if (/^i (?:always|never) want\b/i.test(main)) return 'maybe'
  return isAsked && has(main, `${ALWAYS}|always`) ? 'maybe' : undefined
}

/** The rule a prompt states, or undefined. Of several the first clear one, else the first at all. */
export function hear(text: string): Heard | undefined {
  if (/^\s*[/!#]/.test(text)) return undefined
  const all = sentences(typedOnly(text))
  let best: Heard | undefined
  for (const [i, sentence] of all.entries()) {
    const how = weigh(sentence)
    if (!how || (best && how === 'maybe')) continue
    best = { sentence, around: [all[i - 1], sentence, all[i + 1]].filter(Boolean).join(' ').slice(0, 600), how }
    if (how === 'sure') break
  }
  return best
}

/** A sentence fit to stand as a rule: without the "nein, bitte" in front. */
export function tidy(sentence: string): string {
  const s = sentence.replace(FILLER, '').trim() || sentence.trim()
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}`
}
