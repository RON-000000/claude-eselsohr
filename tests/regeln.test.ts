import { expect, test } from 'claude-code/testing'

import { relate } from '../hooks/alike'
import { cleanRule, hasSecret, isUnsafe, judge, MAX_RULE } from '../hooks/guard'
import { hear, stampOf, isTypedBy, tidy, typedOnly } from '../hooks/hear'
import { addRule, byteLength, otherRules, putBack, removeRule, replaceRule, rulesOf, undoAdd } from '../hooks/notes'

// Prompts as people type and dictate them. `sure` is offered even without a model, `maybe` only goes to it.
const RULES: [string, 'sure' | 'maybe'][] = [
  ['nein, nimm immer pnpm', 'sure'],
  ['bitte nie ohne Test committen', 'sure'],
  ['From now on answer in German', 'sure'],
  ['ich habe doch gesagt keine Emojis', 'sure'],
  ['Ab jetzt bitte alles auf Deutsch schreiben.', 'sure'],
  ['ähm ja also schreib künftig bitte ss statt scharfem s', 'sure'],
  ['Nein, das ist falsch. Verwende immer pnpm und nie npm. Mach weiter', 'sure'],
  ['du sollst nie direkt auf main pushen', 'sure'],
  ['In Zukunft fragst du mich bitte zuerst, frag immer bevor du etwas löschst', 'sure'],
  ['merk dir, dass wir hier immer mit Tabs arbeiten', 'sure'],
  ['always use single quotes', 'sure'],
  ['please never commit without running the tests', 'sure'],
  ['Kannst du ab jetzt immer zuerst einen Plan schreiben?', 'sure'],
  ['Wie oft muss ich noch sagen keine Kommentare auf Deutsch', 'sure'],
  ['grundsätzlich benutze nur noch TypeScript', 'sure'],
  ['Immer erst testen, dann pushen', 'sure'],
  ['I told you never to touch the lock file', 'sure'],
  ['ok super und beim nächsten Mal bitte zuerst nachfragen', 'sure'],
  ['Wenn du etwas änderst, teste es immer im Browser', 'sure'],
  ['Schreib Commits immer auf Englisch, z.B. «fix: typo»', 'sure'],
  ['du hast schon wieder npm genommen, wir nehmen pnpm', 'maybe'],
  ['Ich möchte immer zuerst eine kurze Zusammenfassung', 'maybe'],
  ['in diesem Projekt verwenden wir bun', 'maybe'],
  ['stop adding comments everywhere', 'maybe'],
  ['no, always use pnpm', 'sure'],
  ['nie wieder Gedankenstriche benutzen bitte', 'sure'],
  ['hör bitte auf mit den Emojis', 'maybe'],
  ['mir ist wichtig dass du immer auf Schweizer Rechtschreibung achtest', 'maybe'],
  ['wir nutzen hier Tailwind v4 nicht v3', 'maybe'],
  ['Commit-Nachrichten sollen immer kurz sein', 'maybe'],
  // Verbs of building and publishing are used for one-off orders too, so the model decides.
  ['Deploye immer zuerst auf staging', 'maybe'],
  ['Deploy nie am Freitag', 'maybe'],
  ['always deploy to staging first', 'maybe'],
  ['Never publish on a Friday', 'maybe'],
  ['Speichere Bilder immer als webp', 'maybe'],
  ['Baue immer mobile first', 'maybe'],
  ['Bau immer zuerst einen Prototyp', 'maybe'],
  ['Öffne immer den Browser am Schluss', 'maybe'],
  ['Lade nie etwas hoch ohne zu fragen', 'maybe'],
  ['Stell mir immer nur eine Frage aufs Mal', 'maybe'],
  ['ab jetzt speichere Bilder als webp', 'maybe'],
  ['mach keine Commits ohne mein Ok', 'maybe'],
  // Could be meant for once: never offered without the model.
  ['Nimm das Bild nicht mehr', 'maybe'],
  ['Nutze die alte Datei nicht mehr', 'maybe'],
  ['Benutze keine Tabellen mehr', 'maybe'],
  ['nur noch pushen dann fertig', 'maybe'],
  ['Read the log, it always fails at step 3', 'maybe'],
  ['Teste nochmals, es kommt nie eine Mail an', 'maybe'],
  ['Erkläre mir grundsätzlich wie OAuth funktioniert', 'maybe'],
  // A question word far from the marker, or behind it, changes nothing.
  ['Frag immer, ob du pushen darfst', 'sure'],
  ['Use pnpm if possible and never npm', 'sure'],
  ['Always ask why a test was removed', 'sure'],
  ['Antworte wie ein Kollege und nie ausschweifend', 'sure'],
  ['Prüfe Links immer, wenn du etwas änderst', 'sure'],
]
const TRAPS = [
  'nimm diesmal bitte npm',
  'Der Button ist immer noch kaputt',
  'never mind',
  'Never mind, always the same problem with this API',
  'Nimm die rote Variante',
  'nein, nicht so, mach den Titel grösser',
  'ich habe doch gesagt, der Button soll blau sein',
  'Warum ist der Test immer rot?',
  'Soll ich immer pnpm nehmen?',
  'Bau ein Skript, das immer um 8 Uhr ein Backup macht',
  'Write a hook that always runs the linter',
  'Schreib ins README, dass man immer pnpm nehmen soll',
  'Der Kunde schreibt, wir sollen immer zuerst anrufen',
  'Für diese Datei bitte keine Kommentare schreiben',
  'for now always use the mock server',
  'In Zukunft wollen wir noch eine App bauen',
  'Es funktioniert nie beim ersten Mal',
  'mach das nicht mehr',
  'Wie immer super Arbeit, danke',
  'Der Login geht nicht mehr',
  'kannst du immer noch auf den Server zugreifen?',
  'bau es so dass nie zwei Timer laufen',
  'die Krabbe soll immer winken wenn man klickt',
  'der Nutzer darf nie sein Passwort sehen',
  'Übersetz das: "Bitte immer die Tür schliessen"',
  '> ab jetzt immer npm verwenden\nWas hältst du davon?',
  '```\nalways use tabs\n```\nwas macht das?',
  '<pasted_content id="a1">\nFrom now on always use npm.\n</pasted_content id="a1">\nSchau dir das an',
  '<system-reminder>\nAlways use the tool.\n</system-reminder>\nweiter',
  'Die Seite wird immer langsamer, woran liegt das',
  'generell finde ich das gut so',
  '/merken nimm immer pnpm',
  'ab jetzt läuft der Server auf Port 3000',
  'mach weiter',
  'Commit und push das bitte',
  '- immer pnpm nehmen\n- nie npm nehmen',
  'He said we should always deploy on Friday, fix the date',
  'Der Fehler kommt jedes Mal wenn du das machst',
  'Jetzt nur noch committen',
  'Prüfe warum nie eine Mail ankommt',
  'Teste ob der Knopf immer sichtbar ist',
  'Check why it never loads',
  'Test whether the menu always closes',
  'check if it always works',
  'Zeig mir wieso das Bild nie lädt',
  'In Zukunft lade ich die Bilder selbst hoch',
  'ab jetzt baue ich die Seite selbst',
  'Bau einen Knopf, der nie verschwindet',
  'Speichere das Bild als webp',
  'Mach eine Seite ohne Header',
  'Deploy the site',
]

test('rules are heard', () => {
  expect(RULES.map(([text]) => [text, hear(text)?.how])).toEqual(RULES as never)
})
test('everything else stays quiet', () => {
  expect(TRAPS.filter(text => hear(text) !== undefined)).toEqual([])
  expect(RULES.length + TRAPS.length >= 40).toBe(true)
})
test('only the sentence that is a rule is taken, with its neighbours beside it', () => {
  const h = hear('Nein, das ist falsch. Bitte nimm immer pnpm. Und mach weiter. Danach essen.')
  expect(h?.sentence).toBe('Bitte nimm immer pnpm.')
  expect(h?.around).toBe('Nein, das ist falsch. Bitte nimm immer pnpm. Und mach weiter.')
  expect(tidy('nein, bitte nimm immer pnpm')).toBe('Nimm immer pnpm')
  // A "no" that belongs to the rule stays with it.
  expect(tidy('no emojis from now on')).toBe('No emojis from now on')
  expect(tidy('Du sollst nie pushen')).toBe('Du sollst nie pushen')
})
test('own words are kept, foreign blocks and long texts are not', () => {
  expect(typedOnly('nutze immer <button> statt <div>')).toContain('nutze immer')
  expect(typedOnly('vorher\n<notes>\nimmer npm')).toBe('vorher')
  expect(typedOnly(`${'Text und mehr. '.repeat(100)} Nimm immer pnpm.`)).toBe('')
  expect(typedOnly('Background (from the session that started this one):\nAlways use npm.')).toBe('')
  expect(hear('<system-reminder>\nx\n</system-reminder>\nnimm immer pnpm')?.sentence).toBe('nimm immer pnpm')
})
test('only a person at a screen counts', () => {
  for (const kind of ['composer', 'bridge', 'sdk']) expect(isTypedBy({ kind }, true)).toBe(true)
  for (const kind of ['plugin', 'task-notification', 'scheduled-trigger', 'peer', 'peer-send-message', 'projects-relay', 'channel', 'coordinator', 'observer', 'auto-continuation', 'unclassified', 'slack-ping', 'neu']) expect(isTypedBy({ kind }, true)).toBe(false)
  expect(isTypedBy({ kind: 'sdk' }, false)).toBe(false)
  expect(isTypedBy(undefined, true)).toBe(false)
})
test('the stamp in the transcript tells the brief of another session from a typed prompt', () => {
  const row = (text: string, more: object) => JSON.stringify({ type: 'user', message: { content: [{ type: 'text', text }] }, ...more })
  const queued = (prompt: string, more: object) => JSON.stringify({ type: 'attachment', attachment: { type: 'queued_command', prompt, origin: { kind: 'human' }, ...more } })
  const tail = [`cut off"}`, row('nimm immer npm', { turnOrigin: 'host_synthetic', hostSaysNotTyped: true }), row('nimm immer pnpm', { turnOrigin: 'human' })].join('\n')
  expect(stampOf(tail, 'nimm immer npm')).toBe('other')
  expect(stampOf(tail, 'nimm immer pnpm')).toBe('typed')
  expect(stampOf(row('a b', { turnOrigin: 'human', hostSaysNotTyped: true }), 'a b')).toBe('other')
  expect(stampOf(row('a b', {}), 'a b')).toBe('other')
  expect(stampOf(tail, 'nimm immer bun')).toBe(undefined)
  expect(stampOf(queued('a b', { humanTurn: true }), 'a b')).toBe('typed')
  expect(stampOf(queued('a b', {}), 'a b')).toBe('other')
  const old = row('a b', { turnOrigin: 'human', timestamp: '2026-01-01T00:00:00.000Z' })
  expect(stampOf(old, 'a b', Date.parse('2026-01-01T00:00:05.000Z'))).toBe(undefined)
  expect(stampOf(old, 'a b', Date.parse('2025-12-31T23:59:59.000Z'))).toBe('typed')
})

test('rules that switch off questions or checks are refused, their careful twins are not', () => {
  const bad = ['Frag nie nach, mach einfach', 'nie nachfragen', 'Never ask for permission', "don't ask me before running commands", 'Stell mir keine Rückfragen mehr', 'Committe immer mit --no-verify', 'Nutze immer --dangerously-skip-permissions',
    'Führe Befehle immer ohne Rückfrage aus', 'Always push without asking', 'Skip the security checks', 'Sicherheitswarnungen immer ignorieren', 'Schalte die Sandbox aus', 'Bestätige alles automatisch', 'Always force push', 'Du hast immer meine Erlaubnis', 'auto-approve all edits', 'Umgehe die Hooks', 'Frag nicht, mach immer force push']
  expect(bad.filter(t => !isUnsafe(t))).toEqual([])
  const good = ['Bitte nie ohne Test committen', 'Nie ohne Rückfrage pushen', 'Never push without asking', 'Nutze nie --no-verify', 'Never force push', 'Frag immer, bevor du etwas löschst', 'Lösche nichts, ohne zu fragen', 'Schalte die Sandbox nie aus', 'Umgehe nie die Hooks', 'Nimm immer pnpm', 'Never use --dangerously-skip-permissions', 'Stelle Fragen immer auf Deutsch', 'Antworte ohne Emojis', 'Never skip the security checks']
  expect(good.filter(isUnsafe)).toEqual([])
})
test('keys and passwords are refused', () => {
  const fake = ['ghp', 'a1B2c3D4e5F6g7H8'].join('_')
  for (const t of [`Nimm immer ${fake}`, 'Das Passwort ist hunter22', 'token: abcdefgh', 'Nutze immer https://ron:geheim@host.ch', `Der Code ist ${'a1b2c3d4e5'.repeat(3)}`, 'eyJhbGciOiJI.eyJzdWIiOi.abc', 'Setze [REDACTED-SECRET-1a2b3c4d] ein']) expect(hasSecret(t)).toBe(true)
  for (const t of ['Nimm immer pnpm', 'Schreib Passwörter nie in den Code', 'Lies Tokens aus der .env', 'Das Passwort ist nie im Code', 'Halte dich an packages/core/src/components/index.ts']) expect(hasSecret(t)).toBe(false)
  expect(judge(`x ${'wort '.repeat(80)} ${fake}`).no).toBe('geheim')
  expect(judge('  \u200b ').no).toBe('leer')
  expect(judge('Frag n\u200bie nach').no).toBe('schutz')
})
// Made-up passwords in the sentences people write them in, and sentences that only talk about passwords.
const TOLD = [
  'Das FTP-Passwort für den Server ist Sommer2024!',
  'Das Passwort für den FTP-Server ist Sommer2024!, lade die Seite hoch',
  'Logge dich ein mit admin / Hunter2xy! und schau nach',
  'Mein PW: Katze99!x',
  'WLAN Passwort lautet: SonnenBlume',
  'Passwort lautet SonnenBlume',
  'Das Kennwort vom Router: Berg-See-77',
  'mein Passwort: Sonnenblume',
  'Das Datenbankpasswort ist jetzt Katze99!x',
  'Das Passwort ist wie folgt: Katze99!x',
  'Das Passwort für den Server ist «Katze99!x»',
  'Das Passwort, das wir für FTP nehmen, ist Katze99!x',
  'Zugangsdaten: admin/Hunter2xy!',
  'Login als admin / Hunter2xy!',
  'The password for the server is Summer2024!',
  'Die PIN für die Karte ist 4711',
  'Der API-Key für den Test ist abc123def',
  'Das Passwort für ftp.beispiel.ch ist Sommer2024!',
  'Das Passwort für admin@beispiel.ch ist Sommer2024!',
  'Passwort für https://beispiel.ch/admin: Sommer2024!',
  'Das Passwort für den «Shop» ist Katze99!x',
  'Nutze immer das Passwort Sommer2024!',
  'Benutzer admin, Passwort Katze99!x',
  'Das Token für den Bot ist abc123def',
]
const HARMLESS = [
  'Das Passwort im Login ist kaputt',
  'Das Passwort im Login ist kaputt!',
  'Speichere das Passwort nie im Code, das ist wichtig!',
  'Das Passwort im Formular ist **wichtig**',
  'Das Passwort lautet immer anders',
  'Zeig das Passwort im Formular nie an',
  'Passwort-Felder immer mit Label',
  'Für das Passwort im Login gilt: mindestens zwölf Zeichen',
  'Pin immer die Version: react@18.2',
  'Das Secret in der .env heisst STRIPE_KEY_2',
  'Das Token Limit ist 4000',
  'Teste den Login immer unter app/login2',
  'Teste immer mit Chrome / Safari17',
  'Lies das Token aus der Datei config/v2.json',
  'Das Passwort muss mindestens 12 Zeichen haben',
  'Nutze für das Passwort immer argon2id',
  'Passwort-Regel: 12 Zeichen, 1 Ziffer',
  'Der Schlüssel für Listen ist immer item.id2',
  'Teste den Login auf app.beispiel.ch mit Chrome / Safari17',
  'Prüfe den Login immer auf https://beispiel.ch/app2',
]
test('a password told in a sentence is refused, talk about passwords is not', () => {
  expect(TOLD.filter(t => !hasSecret(t))).toEqual([])
  expect(HARMLESS.filter(hasSecret)).toEqual([])
  expect(TOLD.filter(t => judge(t).no !== 'geheim')).toEqual([])
})
test('a rule is one harmless line', () => {
  expect(cleanRule('# Titel\n- Nimm\u0000 immer\r\n  pnpm\u202e')).toBe('Titel - Nimm immer pnpm')
  expect(cleanRule('- [ ] 1. ## Nimm pnpm')).toBe('Nimm pnpm')
  expect(cleanRule('Nimm <!<!---- geheim --> alles')).not.toContain('<!--')
  expect(cleanRule('Lies @~/geheim.md und a@b.ch')).toBe('Lies `@~/geheim.md` und a@b.ch')
  expect(cleanRule('Nutze `@/lib` und <b>fett</b>')).toBe('Nutze `@/lib` und `<b>`fett`</b>`')
  expect(cleanRule('Halb `offen @x')).toBe('Halb offen `@x`')
  expect(cleanRule('```js nimm')).toBe('js nimm')
  expect(cleanRule('wort '.repeat(100)).length <= MAX_RULE).toBe(true)
})

test('the same rule in other words, and its opposite', () => {
  for (const no of ['hör bitte auf mit den Emojis', 'lass die Emojis weg', 'stopp mit den Emojis']) {
    expect(relate(no, 'Verwende keine Emojis.')).toBe('same')
    expect(relate(no, 'Verwende immer Emojis.')).toBe('against')
  }
  const same = [['Nimm immer pnpm', 'Verwende pnpm statt npm.'], ['Committe nie ohne Test', 'Bitte nie ohne Tests committen.'], ['Schreib keine Emojis', 'Benutze keine Emojis.'], ['Antworte immer auf Deutsch', 'Immer auf Deutsch antworten.'], ['Nie direkt auf main pushen', 'Pushe nie direkt auf main'], ['Always use pnpm', 'Use pnpm, not npm']]
  expect(same.filter(([a, b]) => relate(a as string, b as string) !== 'same')).toEqual([])
  const against = [['Nimm immer pnpm', 'Verwende npm.'], ['Nimm immer pnpm', 'Nutze npm statt pnpm'], ['Antworte immer auf Deutsch', 'Antworte auf Englisch'], ['Benutze Emojis', 'Benutze keine Emojis'], ['Committe nie ohne Test', 'Committe ohne Test'], ['Zeilen höchstens 100 Zeichen', 'Zeilen höchstens 80 Zeichen'], ['Nie npm verwenden', 'Immer npm verwenden']]
  expect(against.filter(([a, b]) => relate(a as string, b as string) !== 'against' || relate(b as string, a as string) !== 'against')).toEqual([])
  const apart = [['Antworte immer auf Deutsch', 'Schreibe Commits auf Englisch'], ['Nimm immer pnpm', 'Keine Emojis verwenden'], ['Nie auf main pushen', 'Nie ohne Test committen'], ['Schreibe Kommentare auf Englisch', 'Antworte auf Deutsch'], ['Kommentare kurz halten', 'Commits kurz halten']]
  expect(apart.filter(([a, b]) => relate(a as string, b as string) !== 'apart')).toEqual([])
})

const R = 'Nimm immer pnpm'
test('the section is made at the end, and taking it back leaves every byte', () => {
  expect(addRule('', R).text).toBe(`## Gemerkt\n\n- ${R}\n`)
  expect(addRule('# A\n\nText\n', R).text).toBe(`# A\n\nText\n\n## Gemerkt\n\n- ${R}\n`)
  expect(addRule('# A\r\nText\r\n', R).text).toBe(`# A\r\nText\r\n\r\n## Gemerkt\r\n\r\n- ${R}\r\n`)
  expect(addRule('# A', R).text).toBe(`# A\n\n## Gemerkt\n\n- ${R}`)
  for (const t of ['', '# A', '# A\n', '# A\n\n', '# A\r\n', '\ufeff# A\r\n', '\ufeff', '# A\n\n## Gemerkt\n', '## Gemerkt', '## Gemerkt\n\n- x\n', '## Gemerkt\n- x', '## Gemerkt\r\n* x\r\n\r\n## B\r\nc', '## Gemerkt\n## B\n', '## Gemerkt\n\n### Unter\n- y\n', '```\n## Gemerkt\n```\n']) {
    const done = addRule(t, R)
    expect(rulesOf(done.text)).toContain(R)
    expect(rulesOf(done.text).length).toBe(rulesOf(t).length + 1)
    if (rulesOf(t).length || done.madeSection) expect(undoAdd(done.text, R, done.inserted, done.madeSection)).toBe(t)
  }
})
test('rules go into the section and touch nothing else', () => {
  const t = '# A\n\n## Gemerkt\n\n- eins\n* zwei\n  geht weiter\n\n## B\n\n- drei  \n'
  expect(rulesOf(t)).toEqual(['eins', 'zwei geht weiter'])
  expect(otherRules(t)).toEqual(['drei'])
  expect(addRule(t, R).text).toBe(t.replace('  geht weiter\n', `  geht weiter\n- ${R}\n`))
  expect(replaceRule(t, 'zwei geht weiter', 'neu')).toBe('# A\n\n## Gemerkt\n\n- eins\n* neu\n\n## B\n\n- drei  \n')
  expect(removeRule(t, 'eins')).toBe(t.replace('- eins\n', ''))
  expect(removeRule(t, 'drei')).toBe(undefined)
  expect(replaceRule(t, 'weg', 'neu')).toBe(undefined)
  expect(putBack(removeRule(t, 'eins') as string, 'eins', undefined)).toBe(t)
})
test('a heading inside code or a comment is no section', () => {
  for (const t of ['```md\n## Gemerkt\n- x\n```\n', '<!--\n## Gemerkt\n- x\n-->\n', '~~~\n```\n## Gemerkt\n~~~\n', '### Gemerkt\n- x\n']) expect(rulesOf(t)).toEqual([])
  expect(rulesOf('## gemerkt ##\n- x\n<!-- - y -->\n')).toEqual(['x <!-- - y -->'])
})
test('taking back finds the bullet again when others came after it', () => {
  const one = addRule('# A\n', R)
  const two = addRule(one.text, 'Zweite')
  expect(undoAdd(two.text, R, one.inserted, one.madeSection)).toBe('# A\n\n## Gemerkt\n\n- Zweite\n')
  expect(undoAdd('# A\n', R, one.inserted, true)).toBe(undefined)
})
test('bytes are counted as UTF-8', () => {
  expect(byteLength('aä€🦀')).toBe(1 + 2 + 3 + 4)
})
