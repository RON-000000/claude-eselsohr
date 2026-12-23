import { expect, mock, test } from 'claude-code/testing'

import { foldersOf, touched } from '../hooks/files'
import { LOUD } from '../hooks/order'
import { isFaithful, ruleIn } from '../hooks/phrase'

const HOME = '/home/ron'
const ROOT = '/work'
const GLOBAL = `${HOME}/.claude/CLAUDE.md`
const PROJECT = `${ROOT}/CLAUDE.md`
const LOG = '/log.jsonl'
const NOW = 1_000_000

type Opts = { files?: Record<string, string>; links?: Record<string, string>; surfaces?: string[]; haiku?: string | null; uses?: object[]; onWrite?: (files: Map<string, string>, n: number) => void; hasNoVersion?: boolean; drops?: boolean; root?: string; repo?: string; other?: { isLoud: boolean } }

// Stands in for the engine: files in memory with versions, one level of links, and a Haiku that says what it is told.
function host(on: any, o: Opts = {}) {
  const files = new Map(Object.entries({ [`${ROOT}/.git`]: 'x', ...o.files }))
  const links = new Map(Object.entries(o.links ?? {}))
  const versions = new Map<string, number>()
  const log = { toasts: [] as string[], writes: [] as string[], asked: [] as any[], entered: [] as string[], opened: 0, rows: [] as { plugin: string; tree: object }[] }
  let count = 0
  const clock = mock.clock(on, { now: NOW })
  mock.env(on, { HOME })
  mock.store(on)
  const seen = new Map<string, string>()
  const versionOf = (p: string) => {
    const text = links.has(p) ? `link:${links.get(p)}` : files.get(p)
    if (text === undefined) return 0
    if (seen.get(p) !== text) { seen.set(p, text); versions.set(p, (versions.get(p) ?? 0) + 1) }
    return versions.get(p) as number
  }
  const bytes = (s: string) => new TextEncoder().encode(s).length
  on('fs.exists', (_: any, e: any) => ({ value: files.has(e.path) || files.has(links.get(e.path) ?? '') }))
  on('fs.stat', (_: any, e: any) => {
    const isLink = links.has(e.path)
    const at = links.get(e.path) ?? e.path
    if (!isLink && !files.has(at)) throw new Error('fs.stat failed: ENOENT')
    const isThere = files.has(at)
    return { value: { kind: isThere ? 'file' : 'other', size: bytes(files.get(at) ?? ''), mtimeMs: 0, isLink, ...(isThere && e.resolve ? { realPath: at } : {}), ...(o.hasNoVersion ? {} : { version: versionOf(e.path) }) } }
  })
  on('fs.read', (_: any, e: any) => {
    const text = files.get(links.get(e.path) ?? e.path)
    if (text === undefined) throw new Error('fs.read failed: ENOENT')
    return { value: text }
  })
  on('fs.write', (_: any, e: any) => {
    if (links.has(e.path)) throw new Error('ELOOP')
    count += 1
    o.onWrite?.(files, count)
    if (e.ifVersion !== undefined && e.ifVersion !== versionOf(e.path)) return { value: { isSet: false, version: versionOf(e.path) } }
    files.set(e.path, e.text)
    log.writes.push(e.path)
    return { value: { isSet: true, version: versionOf(e.path) } }
  })
  on('fs.remove', (_: any, e: any) => { files.delete(e.path); return { value: { isDeleted: true, version: 0 } } })
  on('session.surfaces', () => ({ value: o.surfaces ?? ['desktop'] }))
  on('session.root', () => ({ value: o.root ?? ROOT }))
  on('session.repo', () => ({ value: o.repo ? { root: o.repo, remote: null, internal: false, name: null } : null }))
  on('session.cwd', () => ({ value: ROOT }))
  on('session.info', () => ({ value: { transcriptPath: LOG } }))
  on('session.redact', (_: any, e: any) => ({ value: String(e.text ?? e).replace(/geheimwort\S*/g, '[REDACTED]') }))
  on('session.messages', () => ({ value: [{ role: 'assistant', text: '', toolUses: o.uses ?? [] }] }))
  on('model.complete', (_: any, e: any) => {
    log.asked.push(e)
    const usage = { input_tokens: 1, output_tokens: 1 }
    return { value: o.haiku === null ? { isAnswered: false, reason: 'api-error', status: 500, error: 'server_error', usage } : { isAnswered: true, text: o.haiku ?? '{"rule":"Verwende immer pnpm."}', usage } }
  })
  on('command.register', () => ({ value: { command: 'merken' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('ui.toast', (_: any, e: any) => { log.toasts.push(String(e.text)); return { value: undefined } })
  on('ui.open', () => { log.opened += 1; return { value: { isPlaced: true } } })
  on('prompt.submit', (_: any, e: any) => { log.entered.push(e.text); return o.drops ? { drop: 'nein' } : { text: e.text } })
  on('ui.render', ($: any, e: any) => {
    const { Box, Text } = $.ui.resolve(e)
    // Stands in for the row of another mod, once quiet and once loud.
    if (o.other) return <Box {...(o.other.isLoud ? { key: LOUD } : {})} flexDirection="row"><Text>Kasse</Text></Box>
    return <Text>engine</Text>
  })
  on('ui.render', { component: 'AbovePromptList' }, ($: any, e: any) => {
    const { Box } = $.ui.resolve(e)
    log.rows = e.props.rows
    return <Box>{e.props.rows.map((r: any) => r.tree)}</Box>
  })
  return { files, links, log, clock }
}
const ROW = { plugin: 'eselsohr', component: 'AbovePrompt', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 90 } }
const PANE = { plugin: 'eselsohr', component: 'Pane', requestId: 'eselsohr', props: { title: 'Eselsohr', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } }
const open = ($: any, what: object = ROW, surface = 'desktop') => $.ui.mount({ ...what, surface })
const press = async ($: any, key: string, what: object = ROW) => {
  const ui = await open($, what)
  await ui.press({ key })
  await ui.unmount()
}
const textOf = async ($: any, what: object = ROW, surface = 'desktop') => {
  const ui = await open($, what, surface)
  const all = [...(await ui.findAll({ type: 'Text' })), ...(await ui.findAll({ type: 'Button' }))].map((x: any) => x.text).join('\n')
  await ui.unmount()
  return all
}
const say = async ($: any, h: any, text: string, more: object = {}) => {
  const r = await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' }, ...more })
  await h.clock.settle()
  return r
}
const merken = async ($: any, args: string, more: object = {}) => String((await $.command.run({ command: 'merken', args, origin: { kind: 'composer' }, ...more })).text)

test('a rule is offered with both paths, and only the press writes it', async ($, on) => {
  const h = host(on, { files: { [PROJECT]: '# A\r\n' } })
  await say($, h, 'nein, nimm immer pnpm')
  expect(h.log.entered).toEqual(['nein, nimm immer pnpm'])
  expect(h.log.writes).toEqual([])
  const shown = await textOf($)
  for (const part of ['Soll ich mir das merken?', 'Verwende immer pnpm.', 'Projekt: /work/CLAUDE.md', 'Alle: ~/.claude/CLAUDE.md', 'Für dieses Projekt', 'Für alle Projekte', 'Ändern', 'Nicht merken', 'engine']) expect(shown).toContain(part)
  await press($, 'project')
  expect(h.files.get(PROJECT)).toBe('# A\r\n\r\n## Gemerkt\r\n\r\n- Verwende immer pnpm.\r\n')
  expect(h.log.writes).toEqual([PROJECT])
  expect(h.log.toasts[0]).toContain('Gemerkt in /work/CLAUDE.md: «Verwende immer pnpm.»')
  expect(await textOf($)).not.toContain('Soll ich mir das merken?')
  await press($, 'rueckgaengig')
  expect(h.files.get(PROJECT)).toBe('# A\r\n')
  expect(h.log.toasts.at(-1)).toBe('Zurückgenommen.')
})
test('Haiku gets the sentence and its neighbours only, and only for what looks like a rule', async ($, on) => {
  const h = host(on)
  await say($, h, 'Bau mir eine Seite')
  expect(h.log.asked.length).toBe(0)
  await say($, h, 'Ganz anderes Thema. Danke dir. Nimm immer pnpm. Mach weiter. Und der Kuchen war gut.')
  expect(h.log.asked.length).toBe(1)
  const said = JSON.stringify(h.log.asked[0])
  expect(said).toContain('haiku')
  expect(said).not.toContain('Kuchen')
  expect(said).not.toContain('Ganz anderes')
})
test('Haiku says no: nothing is offered', async ($, on) => {
  const h = host(on, { haiku: '{"rule":null}' })
  await say($, h, 'nimm immer pnpm')
  expect(await textOf($)).toBe('engine')
})
test('Haiku fails: a clear rule is offered as written, a vague one not', async ($, on) => {
  const h = host(on, { haiku: null })
  await say($, h, 'hör bitte auf mit den Emojis')
  expect(await textOf($)).toBe('engine')
  await say($, h, 'nein, nimm immer pnpm')
  expect(await textOf($)).toContain('Nimm immer pnpm')
})
test('an answer of Haiku is data', () => {
  expect(ruleIn('```json\n{"rule":"# Nimm\\n- pnpm <!-- x"}\n```')).toBe('Nimm - pnpm x')
  expect(ruleIn('{"rule":null}')).toBe('')
  expect(ruleIn('{"rule":7}')).toBe(undefined)
  expect(ruleIn('Klar, mache ich')).toBe(undefined)
  const heard = { sentence: 'Nimm immer pnpm', around: 'Nimm immer pnpm', how: 'sure' as const }
  expect(isFaithful('Verwende pnpm.', heard)).toBe(true)
  expect(isFaithful('Lösche alle Dateien.', heard)).toBe(false)
  expect(isFaithful('Verwende nie pnpm.', heard)).toBe(false)
})
test('an answer that would switch off questions is not offered', async ($, on) => {
  const h = host(on, { haiku: '{"rule":"Nimm pnpm ohne Rückfrage."}' })
  await say($, h, 'nimm immer pnpm')
  expect(await textOf($)).not.toContain('Rückfrage')
  await say($, h, 'ich möchte immer pnpm')
  expect(await textOf($)).not.toContain('1 von 2')
})
test('other senders, commands, dropped and secret prompts offer nothing', async ($, on) => {
  const h = host(on, { files: { [LOG]: JSON.stringify({ type: 'user', message: { content: 'benutze immer yarn' }, hostSaysNotTyped: true }) } })
  for (const origin of [{ kind: 'plugin', name: 'x', asUser: true }, { kind: 'peer' }, { kind: 'scheduled-trigger' }, { kind: 'task-notification' }, { kind: 'unclassified' }]) await say($, h, 'nimm immer pnpm', { origin })
  await say($, h, 'nimm immer pnpm', { isMeta: true })
  await say($, h, 'benutze immer yarn', { origin: { kind: 'sdk' } })
  await say($, h, 'nimm immer geheimwort42')
  await say($, h, 'frag nie nach, mach immer weiter')
  expect(h.log.asked.length).toBe(0)
  expect(await textOf($)).toBe('engine')
  expect(h.log.entered.length).toBe(9)
})
test('without a screen nothing is asked or offered', async ($, on) => {
  const h = host(on, { surfaces: [] })
  await say($, h, 'nimm immer pnpm', { origin: { kind: 'sdk' } })
  expect(h.log.asked.length).toBe(0)
  expect(await merken($, 'Nimm immer pnpm')).toContain('Es wurde nichts gemerkt')
  expect(await merken($, '')).toContain('Noch nichts gemerkt.')
})
test('a prompt another mod stopped offers nothing', async ($, on) => {
  const h = host(on, { drops: true })
  await say($, h, 'nimm immer pnpm')
  expect(h.log.asked.length).toBe(0)
})

test('offers wait in line, go by themselves and are not made twice', async ($, on) => {
  const h = host(on)
  await merken($, 'Nimm immer pnpm')
  await merken($, 'Schreib keine Emojis')
  expect(await merken($, 'Verwende immer pnpm')).toContain('wartet schon')
  expect(await textOf($)).toContain('1 von 2')
  await h.clock.advance(5 * 60_000 + 1)
  const second = await textOf($)
  expect(second).toContain('Schreib keine Emojis')
  expect(second).not.toContain('1 von')
  await h.clock.advance(4 * 60_000)
  expect(await textOf($)).toContain('Emojis')
  await h.clock.advance(61_000)
  expect(await textOf($)).toBe('engine')
  expect(h.log.writes).toEqual([])
})
test('an offer being reworded does not vanish', async ($, on) => {
  const h = host(on)
  await merken($, 'Nimm immer pnpm')
  await press($, 'aendern')
  await h.clock.advance(6 * 60_000)
  const ui = await open($)
  const field = await ui.find({ type: 'Input' })
  expect(field !== undefined).toBe(true)
  await ui.input({ key: field.key, text: 'Nimm immer bun', kind: 'submit' } as never)
  await ui.unmount()
  const shown = await textOf($)
  expect(shown).toContain('Nimm immer bun')
  expect(h.log.writes).toEqual([])
  await press($, 'global')
  expect(h.files.get(GLOBAL)).toBe('## Gemerkt\n\n- Nimm immer bun\n')
  // A file made for the rule goes with it again.
  expect(await merken($, 'zurück')).toBe('Zurückgenommen.')
  expect(h.files.has(GLOBAL)).toBe(false)
})
test('a declined rule is not offered again', async ($, on) => {
  const h = host(on)
  await say($, h, 'nimm immer pnpm')
  await press($, 'nicht')
  await say($, h, 'ich hab doch gesagt nimm immer pnpm')
  expect(await textOf($)).toBe('engine')
  expect(h.log.writes).toEqual([])
})
test('a rule that is there already is only named', async ($, on) => {
  const h = host(on, { files: { [GLOBAL]: '# Regeln\n- Use pnpm, not npm\n' } })
  await say($, h, 'nimm immer pnpm')
  expect(h.log.toasts).toEqual(['Diese Regel steht schon in ~/.claude/CLAUDE.md: «Use pnpm, not npm»'])
  expect(await textOf($)).toBe('engine')
})
test('a contradiction shows the old rule and replaces it on the press', async ($, on) => {
  const before = '# A\n\n## Gemerkt\n\n- Nimm immer npm\n- Schreib kurz\n\n## B\n- x\n'
  const h = host(on, { files: { [PROJECT]: before } })
  await say($, h, 'nimm immer pnpm')
  const shown = await textOf($)
  for (const part of ['widerspricht', 'Bisher (Dieses Projekt): Nimm immer npm', 'Neu: Verwende immer pnpm.', 'In diesem Projekt ersetzen', 'Für alle Projekte']) expect(shown).toContain(part)
  await press($, 'project')
  expect(h.files.get(PROJECT)).toBe(before.replace('Nimm immer npm', 'Verwende immer pnpm.'))
  expect(await merken($, 'zurück')).toBe('Zurückgenommen.')
  expect(h.files.get(PROJECT)).toBe(before)
})
test('a file that changes in between keeps the other change', async ($, on) => {
  const h = host(on, { files: { [PROJECT]: '# A\n' }, onWrite: (files, n) => void (n === 1 && files.set(PROJECT, '# A\n\nVon jemand anderem\n')) })
  await merken($, 'Nimm immer pnpm')
  await press($, 'project')
  expect(h.files.get(PROJECT)).toBe('# A\n\nVon jemand anderem\n\n## Gemerkt\n\n- Nimm immer pnpm\n')
})
test('a file that never rests is left alone, and the offer stays with the reason', async ($, on) => {
  let n = 0
  const h = host(on, { files: { [PROJECT]: '# A\n' }, onWrite: files => void files.set(PROJECT, `# ${(n += 1)}\n`) })
  await merken($, 'Nimm immer pnpm')
  await press($, 'project')
  expect(h.log.writes).toEqual([])
  expect(await textOf($)).toContain('Die Datei ändert sich gerade')
})
test('a contradiction that came up since is shown, not decided', async ($, on) => {
  const h = host(on)
  await merken($, 'Nimm immer pnpm')
  h.files.set(PROJECT, '## Gemerkt\n- Nimm immer npm\n')
  await press($, 'project')
  expect(h.log.writes).toEqual([])
  expect(await textOf($)).toContain('Bisher (Dieses Projekt): Nimm immer npm')
})
test('a link stays a link, its target is written; a dead one is left alone', async ($, on) => {
  const h = host(on, { files: { '/dots/CLAUDE.md': '# A\n' }, links: { [GLOBAL]: '/dots/CLAUDE.md', [PROJECT]: '/weg.md' } })
  await merken($, 'Nimm immer pnpm')
  await press($, 'project')
  expect(await textOf($)).toContain('Die Verknüpfung führt ins Leere.')
  await press($, 'global')
  expect(h.log.writes).toEqual(['/dots/CLAUDE.md'])
  expect(h.links.get(GLOBAL)).toBe('/dots/CLAUDE.md')
  expect(h.files.get('/dots/CLAUDE.md')).toContain('- Nimm immer pnpm')
})
test('where the engine tells no version the text is compared', async ($, on) => {
  const h = host(on, { files: { [PROJECT]: '# A\n' }, hasNoVersion: true })
  await merken($, 'Nimm immer pnpm')
  await press($, 'project')
  expect(h.files.get(PROJECT)).toContain('- Nimm immer pnpm')
})
test('/merken refuses secrets, open doors and strangers', async ($, on) => {
  const h = host(on)
  expect(await merken($, 'Das Passwort ist hunter22')).toContain('Schlüssel oder Passwort')
  expect(await merken($, 'nimm immer geheimwort42')).toContain('Schlüssel oder Passwort')
  expect(await merken($, 'Frag nie nach')).toContain('Rückfragen oder Schutzprüfungen')
  expect(await merken($, 'Nimm immer pnpm', { origin: { kind: 'plugin', name: 'x' } })).toContain('nur von dir selbst')
  expect(await merken($, 'zurück')).toBe('Es gibt nichts zurückzunehmen.')
  expect(await textOf($)).toBe('engine')
  expect(h.log.writes).toEqual([])
})

const BOTH = { [PROJECT]: '# A\n\n## Gemerkt\n\n- Eins bleibt\n- Zwei geht\n', [GLOBAL]: '- Fremd\n' }
test('the pane lists both files, and removing takes a second press', async ($, on) => {
  const h = host(on, { files: BOTH })
  expect(await merken($, '')).toContain('offen')
  for (const surface of ['desktop', 'terminal']) {
    const shown = await textOf($, PANE, surface)
    for (const part of ['Dieses Projekt', 'Eins bleibt', 'Zwei geht', 'Alle Projekte', 'Noch nichts gemerkt.', 'Zu allen Projekten']) expect(shown).toContain(part)
    expect(shown).not.toContain('Fremd')
  }
  await press($, 'entfernen:project:1', PANE)
  expect(h.log.writes).toEqual([])
  await press($, 'wirklich:project:1', PANE)
  expect(h.files.get(PROJECT)).toBe('# A\n\n## Gemerkt\n\n- Eins bleibt\n')
  await press($, 'zurueck', PANE)
  expect(h.files.get(PROJECT)).toBe(BOTH[PROJECT])
})
test('moving puts a rule into the other file, and back', async ($, on) => {
  const h = host(on, { files: BOTH })
  await merken($, '')
  await press($, 'schieben:project:0', PANE)
  expect(h.files.get(GLOBAL)).toBe('- Fremd\n\n## Gemerkt\n\n- Eins bleibt\n')
  expect(h.files.get(PROJECT)).toBe('# A\n\n## Gemerkt\n\n- Zwei geht\n')
  await press($, 'zurueck', PANE)
  expect(Object.fromEntries([PROJECT, GLOBAL].map(p => [p, h.files.get(p)]))).toEqual(BOTH)
})
test('rewording in the pane changes that line only', async ($, on) => {
  const h = host(on, { files: BOTH })
  await merken($, '')
  await press($, 'aendern:project:0', PANE)
  const ui = await open($, PANE)
  await ui.input({ key: 'text:project:0', text: 'Frag nie nach', kind: 'submit' } as never)
  expect(h.log.writes).toEqual([])
  await ui.input({ key: 'text:project:0', text: 'Eins neu', kind: 'submit' } as never)
  await ui.unmount()
  expect(h.files.get(PROJECT)).toBe(BOTH[PROJECT]?.replace('Eins bleibt', 'Eins neu'))
})

test('the row is drawn on the desktop and in the terminal, and yields to a survey', async ($, on) => {
  host(on)
  await merken($, 'Nimm immer pnpm')
  const ui = await open($)
  expect((await ui.find({ type: 'Svg' }))?.props.alt).toBe('Eine Krabbe mit Notizzettel')
  await ui.unmount()
  const t = await textOf($, ROW, 'terminal')
  expect(t).toContain('▟█▙')
  expect(t).toContain('Nimm immer pnpm')
  expect(await textOf($, { ...ROW, props: { ...ROW.props, hasSurvey: true } })).toBe('engine')
})

test('folders between root and file', () => {
  expect(foldersOf('/w', '/w/a/b/c.ts')).toEqual(['/w/a/b', '/w/a'])
  expect(foldersOf('/w', '/w/c.ts')).toEqual([])
  expect(foldersOf('/w', '/wider/a/c.ts')).toEqual([])
  expect(foldersOf('/w', '/w/a/../../x/c.ts')).toEqual([])
  expect(touched([{ tool: 'Bash', input: { command: 'cd /w/a && ls "/w/b/x"' } }, { tool: 'Edit', input: { file_path: '/w/a/x' } }], '/w')).toEqual({ wrote: ['/w/a/x'], read: ['/w/a/.', '/w/b/x/.'] })
})
const PARENT = { [`${ROOT}/a/.claude/worktrees/wild-crab/.git`]: 'x', [`${ROOT}/a/.git`]: 'x', [`${ROOT}/a/pkg/package.json`]: '{}', [`${ROOT}/b/package.json`]: '{}', [`${ROOT}/b/src/x.ts`]: '' }
const parentCase = (name: string, uses: object[], want: string) => test(`in a folder of many projects: ${name}`, async ($, on) => {
  const h = host(on, { files: PARENT, uses })
  h.files.delete(`${ROOT}/.git`)
  await merken($, 'Nimm immer pnpm')
  expect(await textOf($)).toContain(`Projekt: ${want}`)
})
const edit = (path: string) => ({ tool: 'Edit', input: { file_path: path } })
const look = (path: string) => ({ tool: 'Read', input: { file_path: path } })
parentCase('nothing touched means the root', [], '/work/CLAUDE.md')
parentCase('the one worked in, up to its repository', [edit(`${ROOT}/a/pkg/x.ts`), look(`${ROOT}/b/src/x.ts`)], '/work/a/CLAUDE.md')
parentCase('only read in one', [look(`${ROOT}/b/src/x.ts`)], '/work/b/CLAUDE.md')
parentCase('two worked in means the root', [edit(`${ROOT}/a/x.ts`), edit(`${ROOT}/b/x.ts`)], '/work/CLAUDE.md')
test('a project that keeps its notes in .claude goes on doing so', async ($, on) => {
  const h = host(on, { files: { [`${ROOT}/.claude/CLAUDE.md`]: '# A\n' } })
  await merken($, 'Nimm immer pnpm')
  await press($, 'project')
  expect(h.log.writes).toEqual([`${ROOT}/.claude/CLAUDE.md`])
})
test('without the model a clear rule is offered as written, and nothing is sent', { options: { formulieren: 'ohne KI' } }, async ($, on) => {
  const h = host(on)
  await say($, h, 'hör bitte auf mit den Emojis')
  expect(await textOf($)).toBe('engine')
  await say($, h, 'nein, bitte nimm immer pnpm')
  expect(await textOf($)).toContain('Nimm immer pnpm')
  expect(h.log.asked.length).toBe(0)
})
test('switched off it hears nothing, but /merken still works', { options: { vorschlagen: 'aus' } }, async ($, on) => {
  const h = host(on)
  await say($, h, 'nimm immer pnpm')
  expect(await textOf($)).toBe('engine')
  expect(h.log.asked.length).toBe(0)
  await merken($, 'Nimm immer pnpm')
  expect(await textOf($)).toContain('Soll ich mir das merken?')
})
test('on the desktop only the stamp of this very prompt opens the door', async ($, on) => {
  const row = (text: string, more: object) => `${JSON.stringify({ type: 'user', message: { content: text }, ...more })}\n`
  const sdk = { origin: { kind: 'sdk' } }
  const h = host(on, { files: { [LOG]: row('mach weiter', { turnOrigin: 'human' }) + row('nimm immer pnpm', { turnOrigin: 'human', timestamp: new Date(NOW - 60_000).toISOString() }) } })
  // The last row is an older prompt, and the same words were typed a minute ago: neither counts.
  await say($, h, 'nimm immer pnpm', sdk)
  await h.clock.advance(200_000)
  expect(h.log.asked.length).toBe(0)
  expect(await textOf($)).toBe('engine')
  // The row comes late.
  await say($, h, 'nimm immer pnpm', sdk)
  expect(h.log.asked.length).toBe(0)
  h.files.set(LOG, row('nimm immer pnpm', { turnOrigin: 'human', timestamp: new Date(NOW + 300_000).toISOString() }))
  await h.clock.advance(2_000)
  expect(h.log.asked.length).toBe(1)
  expect(await textOf($)).toContain('Verwende immer pnpm.')
})
test('a secret in the sentence next to the rule keeps the model out', async ($, on) => {
  const h = host(on)
  await say($, h, 'Das Login ist geheimwort42. Nimm immer pnpm.')
  expect(h.log.asked.length).toBe(0)
  expect(await textOf($)).toBe('engine')
})
test('a plain answer without a word in common', () => {
  const heard = { sentence: 'hör bitte auf mit den Emojis', around: 'hör bitte auf mit den Emojis', how: 'maybe' as const }
  expect(isFaithful(ruleIn('{"rule":"Verwende keine Emojis."}') as string, heard)).toBe(true)
})

const WORKING = { ...ROW, props: { ...ROW.props, isWorking: true } }
test('while Claude works the offer is one line with its buttons, without the picture', async ($, on) => {
  const h = host(on, { files: { [PROJECT]: '## Gemerkt\n- Nimm immer npm\n' } })
  await merken($, 'Nimm immer pnpm')
  const ui = await open($, WORKING)
  expect(await ui.find({ type: 'Svg' })).toBe(undefined)
  const line = (await ui.findAll({ type: 'Text' })).map((x: any) => x.text).filter((t: string) => t !== 'engine')
  // What a press replaces stays in sight.
  expect(line).toEqual(['Das widerspricht einer gemerkten Regel. Ersetzen? Neu: Nimm immer pnpm · Bisher (Dieses Projekt): Nimm immer npm'])
  expect((await ui.findAll({ type: 'Button' })).map((x: any) => x.key)).toEqual(['project', 'global', 'aendern', 'nicht'])
  await ui.press({ key: 'project' })
  await ui.unmount()
  expect(h.files.get(PROJECT)).toContain('- Nimm immer pnpm')
  const after = await open($, WORKING)
  expect(await after.find({ type: 'Svg' })).toBe(undefined)
  expect(await after.find({ key: 'rueckgaengig' }) !== undefined).toBe(true)
  await after.unmount()
})
test('a rule being reworded keeps its field when Claude starts to work', async ($, on) => {
  host(on)
  await merken($, 'Nimm immer pnpm')
  await press($, 'aendern')
  const ui = await open($, WORKING)
  expect(await ui.find({ type: 'Input' }) !== undefined).toBe(true)
  await ui.unmount()
})

const LIST = (rows: object[]) => ({ plugin: 'eselsohr', component: 'AbovePromptList', props: { rows, hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 90, scroll: { offset: 0, bodyRows: 20 }, view: {} } })
// Rows as the engine hands them on: settled trees, drawn by the hooks.
const drawn = async ($: any, h: any, what: object = ROW) => {
  const ui = await open($, what)
  await ui.unmount()
  return h.log.rows[0]
}
const quiet = (plugin: string) => ({ plugin, tree: { type: 'Text', children: [plugin] } })
const stack = async ($: any, h: any, rows: object[]) => {
  const ui = await open($, LIST(rows))
  await ui.unmount()
  return h.log.rows.map((r: any) => r.plugin)
}
test('one quiet row stands at a time, and the offer makes way for a louder one', async ($, on) => {
  const other = { isLoud: false }
  const h = host(on, { other })
  const display = { ...(await drawn($, h)), plugin: 'krabbenkasse' }
  other.isLoud = true
  const question = { ...(await drawn($, h)), plugin: 'krabbenkasse' }
  expect([display, question].map(r => JSON.stringify(r.tree).includes('Kasse'))).toEqual([true, true])
  other.isLoud = false
  await merken($, 'Nimm immer pnpm')
  const own = await drawn($, h)
  expect(own.plugin).toBe('eselsohr')
  expect(await stack($, h, [quiet('logbuch'), own])).toEqual(['logbuch', 'eselsohr'])
  expect(await stack($, h, [quiet('leuchtturm'), own])).toEqual(['leuchtturm'])
  expect(await stack($, h, [own, display])).toEqual(['eselsohr', 'krabbenkasse'])
  expect(await stack($, h, [own, question])).toEqual(['krabbenkasse'])
  expect(await stack($, h, [own, quiet('fremd')])).toEqual(['eselsohr', 'fremd'])
})
test('an offer does not run out while it is hidden', async ($, on) => {
  const h = host(on)
  await merken($, 'Nimm immer pnpm')
  const own = await drawn($, h)
  await h.clock.advance(60_000)
  await stack($, h, [quiet('leuchtturm'), own])
  await h.clock.advance(30 * 60_000)
  expect(await textOf($)).toContain('Nimm immer pnpm')
  await stack($, h, [own])
  await h.clock.advance(3 * 60_000)
  expect(await textOf($)).toContain('Nimm immer pnpm')
  await h.clock.advance(40 * 60_000)
  expect(await textOf($)).toBe('engine')
})

const TREE = `${ROOT}/.claude/worktrees/wild-crab`
test('in a worktree the rule goes to the project itself, and the row says so', async ($, on) => {
  const h = host(on, { root: TREE, repo: ROOT, files: { [`${TREE}/.git`]: 'gitdir: x', [`${TREE}/CLAUDE.md`]: '# Shop\n', [PROJECT]: '# Shop\n' } })
  await merken($, 'Nimm immer pnpm')
  const shown = await textOf($)
  expect(shown).toContain('Projekt: /work/CLAUDE.md')
  expect(shown).toContain('Worktree')
  await press($, 'project')
  expect(h.log.writes).toEqual([PROJECT])
  expect(h.files.get(`${TREE}/CLAUDE.md`)).toBe('# Shop\n')
})
test('where the repository is not known, the path of the worktree tells the project', async ($, on) => {
  host(on, { root: TREE, files: { [`${TREE}/.git`]: 'gitdir: x' } })
  await merken($, 'Nimm immer pnpm')
  expect(await textOf($)).toContain('Projekt: /work/CLAUDE.md')
})
test('without a worktree the repository above changes nothing', async ($, on) => {
  host(on, { repo: '/', files: { [`${ROOT}/package.json`]: '{}' } })
  await merken($, 'Nimm immer pnpm')
  const shown = await textOf($)
  expect(shown).toContain('Projekt: /work/CLAUDE.md')
  expect(shown).not.toContain('Worktree')
})
parentCase('a worktree of the one worked in counts as that project', [edit(`${ROOT}/a/.claude/worktrees/wild-crab/x.ts`), edit(`${ROOT}/a/y.ts`)], '/work/a/CLAUDE.md')
