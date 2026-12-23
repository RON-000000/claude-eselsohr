// Tells whether two rules say the same, or the opposite. By words alone, so it errs towards "neither".

export type Relation = 'same' | 'against' | 'apart'

const FOLD: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' }
/** Words that tell nothing about what a rule is about. */
const EMPTY = new Set(('bitte immer stets jedes mal grundsaetzlich generell kuenftig zukuenftig ab jetzt sofort von an in zukunft im am zu zum zur der die das den dem des ein eine einen einem einer und oder auch du ich wir mir mich dir sie es man ist sind sei '
  + 'soll sollst sollen musst muss darfst will moechte mehr nur noch als auf fuer mit bei beim vor nach bevor erst zuerst vorher dann wenn dass damit alle alles jede jeden jeder dieses diesem projekt hier ganz etwas statt anstatt sondern anstelle '
  + 'verwende verwenden benutze benutzen benutz nutze nutzen nutz nimm nehmen schreibe schreiben schreib geschrieben mach mache machen werden wird haben '
  + 'please always the a an and or to of on for with before after every time from now you i we me it is are be should must want use using write writing make do does instead rather all any this project').split(' '))
const NOT = new Set(['nie', 'niemals', 'nicht', 'kein', 'keine', 'keinen', 'keinem', 'keiner', 'keinerlei', 'ohne', 'never', 'not', 'dont', 'no', 'without', 'stop', 'avoid', 'vermeide', 'vermeiden', 'verzichte'])
/** Words of which a project has one. The strict ones only count where the rules are about the same thing. */
const CHOICES: { words: string[][]; isStrict: boolean }[] = [
  { words: [['npm'], ['pnpm'], ['yarn'], ['bun']], isStrict: false },
  { words: [['jest'], ['vitest'], ['mocha']], isStrict: false },
  { words: [['tabs', 'tab', 'tabulatoren'], ['spaces', 'leerzeichen', 'leerschlaege']], isStrict: false },
  { words: [['pip'], ['uv'], ['poetry']], isStrict: false },
  { words: [['duze', 'duzen', 'duform'], ['sieze', 'siezen', 'sieform']], isStrict: false },
  { words: [['deutsch', 'deutsche', 'deutschen', 'german'], ['englisch', 'englische', 'englischen', 'english'], ['franzoesisch', 'french'], ['italienisch', 'italian']], isStrict: true },
  { words: [['merge', 'merges', 'mergen'], ['rebase', 'rebasen']], isStrict: true },
  { words: [['kurz', 'kurze', 'knapp', 'short'], ['lang', 'lange', 'ausfuehrlich', 'ausfuehrliche', 'detailed', 'long']], isStrict: true },
]
const SAME_WORD: Record<string, string> = { reply: 'antwort', answer: 'antwort', respond: 'antwort', commits: 'commit', committe: 'commit', committen: 'commit', commite: 'commit', commiten: 'commit', commitnachrichten: 'commit', commitnachricht: 'commit', messages: 'commit', emoji: 'emoji', emojis: 'emoji', ask: 'frag', comments: 'kommentar', comment: 'kommentar', kommentare: 'kommentar', tests: 'test', teste: 'test', testen: 'test' }

const stem = (w: string) => SAME_WORD[w] ?? (w.length > 5 ? w.replace(/(?:est|ern|en|er|es|em|st|e|n|s|t)$/, '') : w.length > 3 ? w.replace(/[esn]$/, '') : w)

type Sense = { about: Set<string>; numbers: string; isNot: boolean; takes: Set<string>[]; leaves: Set<string>[] }

function senseOf(rule: string): Sense {
  const words = rule.toLowerCase().replace(/[äöüß]/g, c => FOLD[c] as string).replace(/don['’]t/g, 'dont')
    // "Hör auf mit …" and "lass … weg" say no without a word for it.
    .replace(/\bhoer(?:e|t)?\b((?:\s+\w+){0,2}?)\s+auf\b/g, 'kein$1').replace(/\blass(?:e|t)?\b([^.,;]{1,60}?)\sweg\b/g, 'kein$1')
    .replace(/\bstopp(?:e|t)?\s+mit\b/g, 'kein')
    .replace(/commit-/g, 'commit').replace(/(du|sie)-form/g, '$1form').match(/[a-z0-9]+(?:[./_-][a-z0-9]+)*/g) ?? []
  const about = new Set<string>()
  const numbers: string[] = []
  const takes = CHOICES.map(() => new Set<string>())
  const leaves = CHOICES.map(() => new Set<string>())
  let nots = 0
  let isLeaving = false
  for (const [i, w] of words.entries()) {
    const next = words[i + 1] ?? ''
    const isChoice = (x: string) => CHOICES.some(c => c.words.some(ws => ws.includes(x)))
    if (['statt', 'anstatt', 'instead', 'anstelle'].includes(w)) isLeaving = true
    if (w === 'sondern' || w === 'but') isLeaving = false
    if (NOT.has(w)) {
      // "pnpm, nicht npm" turns the npm down, not the rule.
      if (isChoice(next)) isLeaving = true
      else if (isChoice(words[i + 2] ?? '') && EMPTY.has(next)) isLeaving = true
      else nots += 1
      continue
    }
    const at = CHOICES.findIndex(c => c.words.some(ws => ws.includes(w)))
    if (at >= 0) {
      const kind = (CHOICES[at] as { words: string[][] }).words.findIndex(ws => ws.includes(w))
      ;((isLeaving ? leaves : takes)[at] as Set<string>).add(String(kind))
      isLeaving = false
      continue
    }
    if (/^\d+$/.test(w)) numbers.push(w)
    else if (!EMPTY.has(w)) about.add(stem(w))
  }
  return { about, numbers: numbers.join(' '), isNot: nots % 2 === 1, takes, leaves }
}

const meets = (a: Set<string>, b: Set<string>) => [...a].some(x => b.has(x))

export function relate(one: string, other: string): Relation {
  const [a, b] = [senseOf(one), senseOf(other)]
  const both = [...a.about].filter(w => b.about.has(w)).length
  const union = new Set([...a.about, ...b.about]).size
  const least = Math.min(a.about.size, b.about.size)
  const nearness = union ? both / union : 1
  let hasChoice = false
  let isSameChoice = true
  for (const [i, choice] of CHOICES.entries()) {
    const [ta, tb, la, lb] = [a.takes[i], b.takes[i], a.leaves[i], b.leaves[i]] as [Set<string>, Set<string>, Set<string>, Set<string>]
    if (!ta.size && !la.size && !tb.size && !lb.size) continue
    hasChoice = true
    const isSameTopic = choice.isStrict ? (least === 0 ? union === 0 : both / least >= 0.5) : least === 0 || both > 0
    const turnedA = a.isNot ? la : ta
    const turnedB = b.isNot ? lb : tb
    const awayA = a.isNot ? ta : la
    const awayB = b.isNot ? tb : lb
    if (isSameTopic && ((turnedA.size && turnedB.size && !meets(turnedA, turnedB)) || meets(turnedA, awayB) || meets(turnedB, awayA))) return 'against'
    if (!(meets(turnedA, turnedB) || (!turnedA.size && !turnedB.size && meets(awayA, awayB)))) isSameChoice = false
  }
  if (hasChoice) return isSameChoice && (union === 0 || nearness >= 0.6) ? 'same' : 'apart'
  if (!least) return 'apart'
  const isClose = nearness >= 0.6 || (least >= 3 && both / least >= 0.8)
  if (a.isNot !== b.isNot) return isClose || (least >= 1 && both === least && union <= least + 1) ? 'against' : 'apart'
  if (!isClose) return 'apart'
  return a.numbers === b.numbers ? 'same' : 'against'
}
