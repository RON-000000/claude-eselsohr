import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Clash, Desk, Done, Listed, Offer, Step, Which } from '../types'
import { relate } from './alike'
import { figure, shellOf } from './figure'
import { change, dropEmpty, readText, runsInWorktree, targets } from './files'
import { hasSecret, isUnsafe, judge, WHY } from './guard'
import { hear, isTypedBy, stampOf, tidy } from './hear'
import { LABELS, SCRIBE, shortPath, WHERE } from './look'
import { addRule, HEADING, otherRules, putBack, removeRule, replaceRule, rulesOf, undoAdd } from './notes'
import { madeWay } from './order'
import { phrase } from './phrase'
import { favoriteOf, readFavorite } from './shared'

const PANE = 'eselsohr'
const EMPTY_DESK: Desk = { files: [], editing: null, confirming: null, note: '' }
const offers = atom({ plugin: 'eselsohr', key: 'offers' } as const, [], { shape: 'offers-1' })
const done = atom({ plugin: 'eselsohr', key: 'done' } as const, null, { shape: 'done-1' })
const desk = atom({ plugin: 'eselsohr', key: 'desk' } as const, EMPTY_DESK, { shape: 'desk-1' })
const declined = atom({ plugin: 'eselsohr', key: 'declined' } as const, [])
const shared = atom({ plugin: 'eselsohr', key: 'favorite' } as const, '')

/** How long an offer stands once it is its turn, and the way back after writing. */
const OFFER_MS = 5 * 60_000
const DONE_MS = 20_000
const MAX_WAITING = 5
/** How much of the transcript's end is searched for the stamp of the prompt. */
const TAIL = 262_144
/** How long the row of a prompt is waited for; one typed while Claude works gets its row late. */
const WAITS = [0, 300, 1000, 3000, 10_000, 30_000, 60_000]

let timer: { id: number; cancel: () => void } | undefined
let isBusy = false
/** How long the offer on show was out of sight since its timer started: made way for another row, or for a survey. */
const away: { since: number | undefined; ms: number } = { since: undefined, ms: 0 }

const wordsOf = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 160)

async function newId($: EngineInterface): Promise<number> {
  const [now, waiting, last] = await Promise.all([$.clock.now(), read($, offers), read($, done)])
  return Math.max(now, last?.id ?? 0, ...waiting.map(o => o.id)) + 1
}

/** One timer, for the offer on show. The next one gets its own time when its turn comes. */
async function arm($: EngineInterface): Promise<void> {
  const head = (await read($, offers))[0]
  if (timer?.id === head?.id) return
  timer?.cancel()
  timer = undefined
  if (!head) return
  away.ms = 0
  if (away.since !== undefined) away.since = await $.clock.now()
  start($, head.id, OFFER_MS)
}

function start($: EngineInterface, id: number, ms: number): void {
  timer?.cancel()
  timer = { id, cancel: $.clock.after(ms, () => void expire($, id).catch(() => undefined)).cancel }
}

/** Notes when the offer goes out of sight and comes back. Drawing may not write state, so the timer asks later. */
function sight(isShown: boolean, now: number): void {
  if (isShown && away.since !== undefined) {
    away.ms += now - away.since
    away.since = undefined
  } else if (!isShown) away.since ??= now
}

async function expire($: EngineInterface, id: number): Promise<void> {
  timer = undefined
  const now = await $.clock.now()
  const missed = away.ms + (away.since === undefined ? 0 : now - away.since)
  if (missed >= 1000 && (await read($, offers))[0]?.id === id) {
    // It gets the time back in which nobody could see it.
    away.ms = 0
    if (away.since !== undefined) away.since = now
    return start($, id, Math.max(missed, 10_000))
  }
  // Nobody loses a rule while rewording it: that offer gets its time anew.
  if (!(await read($, offers)).some(o => o.id === id && o.isEditing)) await update($, offers, all => all.filter(o => o.id !== id))
  await arm($)
}

async function dismiss($: EngineInterface, id: number): Promise<void> {
  await update($, offers, all => all.filter(o => o.id !== id))
  await arm($)
}

async function isSecret($: EngineInterface, text: string): Promise<boolean> {
  if (hasSecret(text)) return true
  // Claude Code's own search for credentials knows more kinds. Where it cannot tell, the text counts as one.
  return (await $.session.redact(text).catch(() => undefined)) !== text
}

/** What stands in the way of a rule in the two files: the same one already, or its opposite in our section. */
async function compare($: EngineInterface, rule: string, paths: Record<Which, string>): Promise<{ same?: { which: Which; rule: string }; clashes: Clash[] }> {
  const clashes: Clash[] = []
  for (const which of ['project', 'global'] as const) {
    if (!paths[which] || (which === 'global' && paths.global === paths.project)) continue
    const text = await readText($, paths[which]).catch(() => '')
    const own = rulesOf(text)
    const same = [...own, ...otherRules(text)].find(r => relate(rule, r) === 'same')
    if (same) return { same: { which, rule: same }, clashes: [] }
    for (const r of own) if (relate(rule, r) === 'against') clashes.push({ which, rule: r })
  }
  return { clashes }
}

type Proposed = { kind: 'offered'; offer: Offer } | { kind: 'known'; rule: string; path: string } | { kind: 'full' } | { kind: 'waiting' }
/** Puts a clean rule up for a press. Writes nothing. */
async function propose($: EngineInterface, rule: string): Promise<Proposed> {
  const paths = await targets($)
  const { same, clashes } = await compare($, rule, paths)
  if (same) return { kind: 'known', rule: same.rule, path: paths[same.which] }
  const waiting = await read($, offers)
  if (waiting.some(o => relate(o.rule, rule) === 'same' || o.rule === rule)) return { kind: 'waiting' }
  if (waiting.length >= MAX_WAITING) return { kind: 'full' }
  const offer: Offer = { id: await newId($), rule, project: paths.project, global: paths.global, clashes, isEditing: false, note: '', isFromWorktree: await runsInWorktree($) }
  await update($, offers, all => [...all, offer])
  await arm($)
  return { kind: 'offered', offer }
}

async function homeOf($: EngineInterface): Promise<string> {
  return (await $.env.get('HOME').catch(() => undefined)) ?? ''
}

async function stampNow($: EngineInterface, text: string, since: number): Promise<'typed' | 'other' | undefined> {
  try {
    const path = (await $.session.info()).transcriptPath
    if (!path) return undefined
    const { size } = await $.fs.stat(path)
    return stampOf(await $.fs.read(path, { offset: Math.max(0, size - TAIL), length: TAIL }), text, since)
  } catch {
    return undefined
  }
}

/** Whether the person typed it. `sdk` alone does not say so: there the stamp has to, or it counts as foreign. */
async function isOwn($: EngineInterface, text: string, kind: string, since: number): Promise<boolean> {
  if (kind !== 'sdk') return (await stampNow($, text, since)) !== 'other'
  for (const ms of WAITS) {
    if (ms) await $.clock.sleep(ms)
    const stamp = await stampNow($, text, since)
    if (stamp) return stamp === 'typed'
  }
  return false
}

/** Looks at a prompt that is already on its way, and offers a rule where there is one. */
async function consider($: EngineInterface, text: string, origin: { kind: string }, usesModel: boolean, since: number): Promise<void> {
  const heard = hear(text)
  if (!heard || (!usesModel && heard.how !== 'sure')) return
  if (!isTypedBy(origin, (await $.session.surfaces().catch(() => [])).length > 0)) return
  if (isUnsafe(heard.sentence) || (await isSecret($, heard.around)) || !(await isOwn($, text, origin.kind, since))) return
  const own = tidy(heard.sentence)
  const phrased = usesModel ? await phrase($, heard) : undefined
  if (phrased === '' || (phrased === undefined && heard.how !== 'sure')) return
  const { rule } = judge(phrased ?? own)
  if (!rule || (await isSecret($, rule))) return
  if ((await read($, declined)).some(d => d === rule || relate(d, rule) === 'same')) return
  const said = await propose($, rule)
  if (said.kind === 'known') $.ui.toast(`Diese Regel steht schon in ${shortPath(said.path, await homeOf($))}: «${said.rule}»`, { timeoutMs: 6000 })
}

/** Shows what was written, with the way back. */
async function finish($: EngineInterface, text: string, steps: Step[]): Promise<void> {
  const id = await newId($)
  await update($, done, () => ({ id, text, steps, isShown: true }))
  $.clock.after(DONE_MS, () => void update($, done, d => (d?.id === id ? { ...d, isShown: false } : d)).catch(() => undefined))
  $.ui.toast(`${text} Zurück geht es mit «Rückgängig» oder /merken zurück.`, { timeoutMs: 6000 })
}

class Known extends Error {}
class Clashing extends Error {}

/** Writes one rule into one file: in the place of the ones it replaces, or at the end of the section. */
async function writeRule($: EngineInterface, path: string, rule: string, replaced: readonly string[]): Promise<Step[]> {
  let steps: Step[] = []
  await change($, path, (text, isNew) => {
    steps = []
    const own = rulesOf(text)
    // The file may have changed since the offer was made. What the row did not show is not decided here.
    if (own.some(r => !replaced.includes(r) && relate(rule, r) === 'same')) throw new Known('Diese Regel steht schon da.')
    if (own.some(r => !replaced.includes(r) && relate(rule, r) === 'against')) throw new Clashing('Dort steht inzwischen eine Regel, die dem widerspricht.')
    let next = text
    for (const old of replaced) {
      const list = rulesOf(next)
      const at = list.indexOf(old)
      if (at < 0) continue
      const isFirst = steps.length === 0
      next = (isFirst ? replaceRule(next, old, rule) : removeRule(next, old)) ?? next
      steps.push(isFirst ? { kind: 'replaced', path, rule, old } : { kind: 'removed', path, rule: old, ...(at > 0 ? { behind: list[at - 1] as string } : {}) })
    }
    if (steps.length) return next
    const edit = addRule(text, rule)
    steps = [{ kind: 'added', path, rule, inserted: edit.inserted, madeSection: edit.madeSection, madeFile: isNew }]
    return edit.text
  })
  return steps
}

/** The press on one of the two files. */
async function keep($: EngineInterface, id: number, which: Which): Promise<void> {
  if (isBusy) return
  isBusy = true
  try {
    const offer = (await read($, offers)).find(o => o.id === id)
    if (!offer) return
    const { rule, no } = judge(offer.rule)
    if (no || !rule) return void (await update($, offers, all => all.map(o => (o.id === id ? { ...o, note: WHY[no ?? 'leer'] } : o))))
    const path = offer[which]
    try {
      const steps = await writeRule($, path, rule, offer.clashes.filter(c => c.which === which).map(c => c.rule))
      await dismiss($, id)
      await finish($, `Gemerkt in ${shortPath(path, await homeOf($))}: «${rule}»`, steps)
    } catch (error) {
      if (error instanceof Known) {
        await dismiss($, id)
        $.ui.toast(wordsOf(error))
      } else if (error instanceof Clashing) {
        const { clashes } = await compare($, rule, { project: offer.project, global: offer.global })
        await update($, offers, all => all.map(o => (o.id === id ? { ...o, clashes, note: wordsOf(error) } : o)))
      } else await update($, offers, all => all.map(o => (o.id === id ? { ...o, note: wordsOf(error) } : o)))
    }
    await refreshDesk($)
  } finally {
    isBusy = false
  }
}

async function decline($: EngineInterface, offer: Offer): Promise<void> {
  await update($, declined, all => [...all, offer.rule].slice(-50))
  await dismiss($, offer.id)
}

/** Takes a reworded rule into the offer. Still nothing is written. */
async function reword($: EngineInterface, id: number, text: string): Promise<void> {
  const offer = (await read($, offers)).find(o => o.id === id)
  if (!offer) return
  const { rule, no } = judge(text)
  let note = no ? WHY[no] : ''
  if (rule && (await isSecret($, rule))) note = WHY.geheim
  if (note || !rule) return void (await update($, offers, all => all.map(o => (o.id === id ? { ...o, note } : o))))
  const { same, clashes } = await compare($, rule, { project: offer.project, global: offer.global })
  if (same) return void (await update($, offers, all => all.map(o => (o.id === id ? { ...o, note: `Steht schon da: «${same.rule}»` } : o))))
  await update($, offers, all => all.map(o => (o.id === id ? { ...o, rule, clashes, isEditing: false, note: '' } : o)))
}

async function takeBack($: EngineInterface): Promise<string> {
  const last = await read($, done)
  if (!last) return 'Es gibt nichts zurückzunehmen.'
  if (isBusy) return 'Einen Moment, die Krabbe schreibt noch.'
  isBusy = true
  let left = [...last.steps]
  try {
    for (const step of [...last.steps].reverse()) {
      const isFound = await change($, step.path, text => {
        if (step.kind === 'added') return undoAdd(text, step.rule, step.inserted, step.madeSection)
        if (step.kind === 'replaced') return replaceRule(text, step.rule, step.old)
        return rulesOf(text).includes(step.rule) ? text : putBack(text, step.rule, step.behind)
      })
      if (!isFound) throw new Error('Die Regel steht nicht mehr so da.')
      if (step.kind === 'added' && step.madeFile) await dropEmpty($, step.path).catch(() => undefined)
      left = left.filter(s => s !== step)
    }
    await update($, done, () => null)
    return 'Zurückgenommen.'
  } catch (error) {
    // What is done stays done, so a second try only does the rest.
    await update($, done, d => (d ? { ...d, steps: left } : d))
    return `Das Zurücknehmen hat nicht geklappt. ${wordsOf(error)}`
  } finally {
    isBusy = false
    await refreshDesk($).catch(() => undefined)
  }
}

async function loadDesk($: EngineInterface, paths: Record<Which, string>): Promise<Listed[]> {
  const list: Listed[] = []
  for (const which of ['project', 'global'] as const) {
    const path = paths[which]
    if (!path || list.some(f => f.path === path)) continue
    try {
      list.push({ which, path, rules: rulesOf(await readText($, path)), note: '' })
    } catch (error) {
      list.push({ which, path, rules: [], note: wordsOf(error) })
    }
  }
  return list
}

/** Reads the lists again where they were shown before; the files stay the ones the pane opened with. */
async function refreshDesk($: EngineInterface, note = ''): Promise<void> {
  const now = await read($, desk)
  if (!now.files.length) return
  const pathOf = (which: Which) => now.files.find(f => f.which === which)?.path ?? ''
  const files = await loadDesk($, { project: pathOf('project'), global: pathOf('global') })
  await update($, desk, () => ({ files, editing: null, confirming: null, note }))
}

type Act = { kind: 'remove' | 'move'; which: Which; rule: string } | { kind: 'edit'; which: Which; rule: string; to: string }
/** What a press in the pane does to the files. */
async function act($: EngineInterface, a: Act): Promise<void> {
  if (isBusy) return
  isBusy = true
  try {
    const { files } = await read($, desk)
    const file = files.find(f => f.which === a.which)
    if (!file) return
    if (a.kind === 'edit') {
      const { rule, no } = judge(a.to)
      const why = no ? WHY[no] : (await isSecret($, rule)) ? WHY.geheim : ''
      if (why || !rule) return void (await update($, desk, d => ({ ...d, note: why })))
      if (rule !== a.rule) {
        const isFound = await change($, file.path, text => (rulesOf(text).includes(rule) ? undefined : replaceRule(text, a.rule, rule)))
        if (!isFound) throw new Error('Die alte Regel ist nicht mehr da, oder die neue steht schon in der Liste.')
        await finish($, `Geändert: «${rule}»`, [{ kind: 'replaced', path: file.path, rule, old: a.rule }])
      }
      return void (await refreshDesk($))
    }
    const steps: Step[] = []
    if (a.kind === 'move') {
      const other = files.find(f => f.which !== a.which)
      if (!other) return
      const { rule, no } = judge(a.rule)
      if (no || !rule) throw new Error(WHY[no ?? 'leer'])
      // First there, then away: a failure in between leaves the rule twice, never lost.
      await writeRule($, other.path, rule, []).then(s => steps.push(...s), error => {
        if (!(error instanceof Known)) throw error
      })
    }
    let behind: string | undefined
    let isFound = false
    try {
      isFound = await change($, file.path, text => {
        const list = rulesOf(text)
        const at = list.indexOf(a.rule)
        behind = at > 0 ? list[at - 1] : undefined
        return removeRule(text, a.rule)
      })
    } finally {
      if (isFound) steps.push({ kind: 'removed', path: file.path, rule: a.rule, ...(behind === undefined ? {} : { behind }) })
      if (steps.length) await finish($, a.kind === 'move' ? `Verschoben: «${a.rule}»` : `Entfernt: «${a.rule}»`, steps)
    }
    await refreshDesk($, isFound ? '' : 'Diese Regel stand nicht mehr da.')
  } catch (error) {
    await refreshDesk($, wordsOf(error))
  } finally {
    isBusy = false
  }
}

export const register: Register = (on, options) => {
  const listens = options.vorschlagen !== 'aus'
  const usesModel = (options.formulieren ?? 'Haiku') === 'Haiku'
  const moves = options.bewegung !== 'aus'
  const outfitOf = (code: string) => favoriteOf(options.lieblingskrabbe, code)?.outfit ?? SCRIBE

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'merken', description: 'Zeigt die gemerkten Regeln. /merken <Regel> merkt eine neue, /merken zurück nimmt die letzte Änderung zurück' })
    // Timers did not come along, so nothing old may stay on show.
    await update($, offers, () => [])
    await update($, done, d => (d ? { ...d, isShown: false } : d))
    void readFavorite($).then(code => update($, shared, () => code)).catch(() => undefined)
    return next(e)
  })
  on('turn.start', async ($, e, next) => {
    if (!e.agentId) void readFavorite($).then(code => update($, shared, () => code)).catch(() => undefined)
    return next(e)
  })

  // The prompt goes first and unchanged; the crab listens afterwards, beside the turn.
  on('prompt.submit', async ($, e, next) => {
    const at = $.clock.now().catch(() => 0)
    const entered = await next(e)
    if (listens && entered.drop === undefined && !e.command && !e.isMeta) void at.then(now => consider($, e.text, e.origin, usesModel, now - 2000)).catch(() => undefined)
    return entered
    // Should this hook ever fail, the prompt still has to get through.
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'merken' }, async ($, e) => {
    const word = (e.args ?? '').trim()
    const surfaces = await $.session.surfaces().catch(() => [])
    if (!word) {
      const files = await loadDesk($, await targets($))
      await update($, desk, () => ({ ...EMPTY_DESK, files }))
      const placed = surfaces.length ? await $.ui.open({ id: PANE, title: 'Eselsohr' }).catch(() => undefined) : undefined
      if (placed?.isPlaced) return { text: 'Deine gemerkten Regeln sind offen.' }
      const home = await homeOf($)
      return { text: files.map(f => [`${WHERE[f.which]} (${shortPath(f.path, home)}):`, ...(f.note ? [f.note] : f.rules.length ? f.rules.map(r => `- ${r}`) : ['Noch nichts gemerkt.'])].join('\n')).join('\n\n') }
    }
    if (!isTypedBy(e.origin, true)) return { text: 'Regeln merkt sich die Krabbe nur von dir selbst.' }
    if (/^(zurück|zurueck|rückgängig|undo)$/i.test(word)) return { text: await takeBack($) }
    const { rule, no } = judge(word)
    if (no || !rule) return { text: WHY[no ?? 'leer'] }
    if (await isSecret($, rule)) return { text: WHY.geheim }
    if (!surfaces.length) return { text: 'Hier gibt es keinen Bildschirm für die Knöpfe. Es wurde nichts gemerkt.' }
    const said = await propose($, rule)
    if (said.kind === 'known') return { text: `Steht schon in ${shortPath(said.path, await homeOf($))}: «${said.rule}»` }
    if (said.kind === 'waiting') return { text: 'Diese Regel wartet schon über dem Eingabefeld.' }
    if (said.kind === 'full') return { text: 'Es warten schon fünf Regeln über dem Eingabefeld. Entscheide zuerst über diese.' }
    return { text: 'Wähle über dem Eingabefeld, wo die Regel hinkommt. Vorher wird nichts geschrieben.' }
  })

  on('ui.render', { component: 'AbovePromptList' }, async ($, e, next) => {
    const rows = madeWay(e.props.rows, 'eselsohr')
    if ((await read($, offers)).length) sight(rows.some(r => r.plugin === 'eselsohr'), await $.clock.now())
    return next({ ...e, props: { ...e.props, rows } })
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const [waiting, last, code, home] = await Promise.all([read($, offers), read($, done), read($, shared), homeOf($)])
    const o = waiting[0]
    const isBack = last?.isShown === true
    if (!o && !isBack) return next(e)
    const elements = $.ui.resolve(e)
    const { Box, Text, Button, Input } = elements
    const outfit = outfitOf(code)
    // The terminal's table names an Svg too, but nothing of it is drawn there.
    const crab = (width: number, alt: string) => (e.surface !== 'terminal' && 'Svg' in elements ? <elements.Svg source={figure('merken', outfit, moves)} alt={alt} width={width} height={width * 0.8} isInteractive /> : <Text color={shellOf(outfit.tone).base}>▟█▙</Text>)
    const hasBoth = o !== undefined && o.global !== '' && o.global !== o.project
    const clashOf = (which: Which) => o?.clashes.some(c => c.which === which) === true
    // While Claude works the offer takes one line. A field somebody types in stays as it is.
    const isSmall = e.props.isWorking && o?.isEditing === false
    const button = (which: Which, isMain: boolean) => o && <Button key={which} {...(isMain ? { variant: 'primary' as const } : {})} onPress={() => keep($, o.id, which)}>{clashOf(which) ? LABELS.replace[which] : LABELS[which]}</Button>
    const question = o && `${o.clashes.length ? 'Das widerspricht einer gemerkten Regel. Ersetzen?' : 'Soll ich mir das merken?'}${waiting.length > 1 ? ` · 1 von ${waiting.length}` : ''}`
    const buttons = o && (
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        {button('project', !clashOf('global') || clashOf('project'))}
        {hasBoth && button('global', clashOf('global') && !clashOf('project'))}
        <Button key="aendern" onPress={() => update($, offers, all => all.map(x => (x.id === o.id ? { ...x, isEditing: true, note: '' } : x)))}>{LABELS.edit}</Button>
        <Button key="nicht" onPress={() => decline($, o)}>{LABELS.drop}</Button>
      </Box>
    )
    return (
      <Box flexDirection="column">
        {isBack && last && (
          <Box flexDirection="row" flexWrap="wrap" alignItems="center" gap={1}>
            {!o && !e.props.isWorking && crab(45, 'Die Krabbe hat es notiert')}
            <Box flexShrink={1}><Text dimColor>{last.text}</Text></Box>
            <Button key="rueckgaengig" onPress={async () => $.ui.toast(await takeBack($))}>{LABELS.undo}</Button>
          </Box>
        )}
        {o && isSmall && (
          <Box flexDirection="row" flexWrap="wrap" alignItems="center" gap={1}>
            <Box flexShrink={1}><Text>{[`${question} ${o.clashes.length ? 'Neu: ' : ''}${o.rule}`, ...o.clashes.map(c => `Bisher (${WHERE[c.which]}): ${c.rule}`)].join(' · ')}</Text></Box>
            {o.note !== '' && <Text color="warning">{o.note}</Text>}
            {buttons}
          </Box>
        )}
        {o && !isSmall && (
          <Box flexDirection="row" alignItems="center" gap={1}>
            {crab(80, 'Eine Krabbe mit Notizzettel')}
            <Box flexDirection="column" gap={1} flexShrink={1}>
              <Box flexDirection="column">
                <Text dimColor>{question}</Text>
                {o.isEditing ? (
                  <Input key={`regel:${o.id}`} label="Regel" value={o.rule} submitLabel="übernehmen" autoFocus onSubmit={v => void reword($, o.id, v).catch(() => undefined)} />
                ) : (
                  <Text bold>{o.clashes.length ? `Neu: ${o.rule}` : o.rule}</Text>
                )}
                {!o.isEditing && o.clashes.map(c => <Text key={`alt:${c.which}:${c.rule}`}>{`Bisher (${WHERE[c.which]}): ${c.rule}`}</Text>)}
                {o.note !== '' && <Text color="warning">{o.note}</Text>}
              </Box>
              {!o.isEditing && (
                <Box flexDirection="column">
                  <Text dimColor wrap="truncate-start">{`Projekt: ${shortPath(o.project, home)}`}</Text>
                  {hasBoth && <Text dimColor wrap="truncate-start">{`Alle: ${shortPath(o.global, home)}`}</Text>}
                  {o.isFromWorktree && <Text dimColor>Diese Sitzung läuft in einem Worktree. Die Regel kommt ins Projekt selbst, hier gilt sie womöglich erst nach einem Merge.</Text>}
                </Box>
              )}
              {o.isEditing ? (
                <Button key="abbrechen" onPress={() => update($, offers, all => all.map(x => (x.id === o.id ? { ...x, isEditing: false, note: '' } : x)))}>{LABELS.cancel}</Button>
              ) : buttons}
            </Box>
          </Box>
        )}
        {await next(e)}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Box, Text, Button, Input } = elements
    const [d, last, code, home] = await Promise.all([read($, desk), read($, done), read($, shared), homeOf($)])
    const outfit = outfitOf(code)
    const is = (at: Desk['editing'], which: Which, rule: string) => at?.which === which && at.rule === rule
    const hasOther = d.files.length > 1
    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="row" alignItems="center" gap={1}>
          {e.surface !== 'terminal' && 'Svg' in elements ? <elements.Svg source={figure('merken', outfit, moves)} alt="Eine Krabbe mit Notizzettel" width={70} height={56} isInteractive /> : <Text color={shellOf(outfit.tone).base}>▟█▙</Text>}
          <Text dimColor>{`Hier stehen die Regeln aus dem Abschnitt «${HEADING}». Claude liest sie zu Beginn jeder Sitzung.`}</Text>
        </Box>
        {d.note !== '' && <Text color="warning">{d.note}</Text>}
        {d.files.length === 0 && <Text dimColor>Tippe /merken, um die Regeln zu laden.</Text>}
        {d.files.map(f => (
          <Box key={f.which} flexDirection="column" gap={1}>
            <Box flexDirection="column">
              <Text bold>{WHERE[f.which]}</Text>
              <Text dimColor wrap="truncate-start">{shortPath(f.path, home)}</Text>
            </Box>
            {f.note !== '' && <Text color="warning">{f.note}</Text>}
            {f.note === '' && f.rules.length === 0 && <Text dimColor>Noch nichts gemerkt.</Text>}
            {f.rules.map((rule, i) => {
              const at = { which: f.which, rule }
              const id = `${f.which}:${i}`
              if (is(d.editing, f.which, rule)) {
                return (
                  <Box key={id} flexDirection="column">
                    <Input key={`text:${id}`} label="Regel" value={rule} submitLabel="übernehmen" autoFocus onSubmit={v => void act($, { kind: 'edit', ...at, to: v })} />
                    <Button key={`abbrechen:${id}`} onPress={() => update($, desk, x => ({ ...x, editing: null, note: '' }))}>{LABELS.cancel}</Button>
                  </Box>
                )
              }
              return (
                <Box key={id} flexDirection="column">
                  <Text>{rule}</Text>
                  {is(d.confirming, f.which, rule) ? (
                    <Box flexDirection="row" flexWrap="wrap" gap={1}>
                      <Button key={`behalten:${id}`} onPress={() => update($, desk, x => ({ ...x, confirming: null }))}>{LABELS.cancel}</Button>
                      <Button key={`wirklich:${id}`} variant="primary" onPress={() => act($, { kind: 'remove', ...at })}>{LABELS.sure}</Button>
                    </Box>
                  ) : (
                    <Box flexDirection="row" flexWrap="wrap" gap={1}>
                      <Button key={`aendern:${id}`} onPress={() => update($, desk, x => ({ ...x, editing: at, confirming: null, note: '' }))}>{LABELS.edit}</Button>
                      {hasOther && <Button key={`schieben:${id}`} onPress={() => act($, { kind: 'move', ...at })}>{LABELS.move[f.which]}</Button>}
                      <Button key={`entfernen:${id}`} onPress={() => update($, desk, x => ({ ...x, confirming: at, editing: null, note: '' }))}>{LABELS.remove}</Button>
                    </Box>
                  )}
                </Box>
              )
            })}
          </Box>
        ))}
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {last && last.steps.length > 0 && <Button key="zurueck" onPress={async () => $.ui.toast(await takeBack($))}>Letzte Änderung zurücknehmen</Button>}
          <Button key="neu" onPress={() => refreshDesk($)}>Neu laden</Button>
        </Box>
      </Box>
    )
  })
}
