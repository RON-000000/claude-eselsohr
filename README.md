# Eselsohr

![Eine Krabbe bietet an, eine Regel zu notieren](docs/eselsohr.svg)
![Die Liste der gemerkten Regeln](docs/eselsohr-liste.svg)

Du sagst Claude etwas, das ab jetzt immer gelten soll: «nein, nimm immer pnpm», «bitte nie ohne Test committen». In der nächsten Sitzung ist es vergessen. Eselsohr hört solche Sätze heraus, und eine Krabbe mit Notizzettel bietet über dem Eingabefeld an, die Regel in die CLAUDE.md zu schreiben. Die liest Claude Code zu Beginn jeder Sitzung.

- **Für dieses Projekt:** schreibt in die CLAUDE.md des Projekts.
- **Für alle Projekte:** schreibt in deine eigene, `~/.claude/CLAUDE.md`, oder in den Ordner aus `CLAUDE_CONFIG_DIR`.
- **Ändern:** Du formulierst die Regel zuerst um.
- **Nicht merken:** Das Angebot verschwindet und kommt in dieser Sitzung nicht wieder.

Beide Pfade stehen beim Angebot. Ohne Druck auf einen Knopf wird nichts geschrieben. Ein Angebot verschwindet nach fünf Minuten von selbst. Warten mehrere, kommen sie nacheinander, höchstens fünf.

Während Claude arbeitet, schrumpft das Angebot auf eine Textzeile mit den Knöpfen, ohne Bild und Pfade. Wohin geschrieben wurde, steht nach dem Druck in der Meldung. Zeigt eine andere Krabben-Mod gerade etwas Wichtigeres über dem Eingabefeld, wartet das Angebot, und seine fünf Minuten laufen so lange nicht.

Nach dem Schreiben steht dort kurz «Rückgängig». `/merken zurück` nimmt die letzte Änderung auch später in der Sitzung zurück.

## Befehle

- `/merken` öffnet die Liste der gemerkten Regeln beider Dateien, zum Ändern, Verschieben und Entfernen. Entfernen braucht einen zweiten Druck.
- `/merken <Regel>` bietet genau diese Regel an, ohne KI.
- `/merken zurück` nimmt die letzte Änderung zurück.

## Wann sie sich meldet

Nur wenn ein Satz nach einer bleibenden Regel klingt, auf Deutsch oder Englisch. Aufträge für den Moment («nimm diesmal npm»), Fragen, Zitate und Wünsche an das Programm, das du baust, sollen still bleiben. Im Zweifel meldet sie sich nicht. Sätze, die auch nur für jetzt gemeint sein können («Nimm das Bild nicht mehr», «Deploye immer zuerst auf staging»), beurteilt Haiku. Mit «ohne KI» bleiben sie still.

Steht die Regel schon da, auch etwas anders formuliert, sagt sie dir nur, wo. Widerspricht sie einer gemerkten Regel, zeigt sie die alte und bietet an, sie zu ersetzen.

## Was es kostet

Das Erkennen ist kostenlos und läuft auf deinem Rechner. Klingt ein Satz nach einer Regel, geht er in der Einstellung «Formulieren: Haiku» (ab Werk) in **einer kleinen Anfrage an Claude Haiku**. Es fasst die Regel kurz und klar oder sagt, dass es keine ist. Das sind einige hundert Tokens und zählt zu deinem Verbrauch. Mit «ohne KI» gibt es keine Anfrage: Dann bietet die Krabbe deinen Satz so an, wie du ihn geschrieben hast, und nur bei eindeutigen Regeln. Deine Nachricht selbst wird nie verändert oder aufgehalten.

## Wohin geschrieben wird

In einen eigenen Abschnitt `## Gemerkt`, eine Zeile pro Regel. Fehlt der Abschnitt oder die Datei, legt die Mod sie an. Alle anderen Zeilen bleiben, wie sie sind, auch Zeilenenden und der Schluss der Datei. Ist die CLAUDE.md eine Verknüpfung, bleibt sie eine.

«Dieses Projekt» ist der Ordner der Sitzung. Ist das ein Sammelordner mit vielen Projekten, nimmt die Mod das Projekt, in dem Claude in dieser Sitzung gearbeitet hat, wenn es nur eines war, sonst den Sammelordner. Hat ein Projekt nur eine `.claude/CLAUDE.md`, kommt die Regel dorthin.

Läuft die Sitzung in einem Worktree unter `.claude/worktrees`, kommt die Regel ins Projekt selbst, nicht in die Kopie, die später gelöscht wird. Das steht auch beim Angebot. Der laufende Worktree hat seine eigene CLAUDE.md und sieht die Regel womöglich erst nach einem Merge.

## Was sie sich nicht merkt

- Text, der nicht von dir ist: aus Dateien, Werkzeugen, erkennbar eingefügten Blöcken, anderen Mods, anderen Sitzungen, geplanten Aufgaben und Meldungen.
- Was nach Schlüssel, Token oder Passwort aussieht, auch mitten im Satz: «Das Passwort für den Server ist …», «Passwort lautet …», «Login mit admin / …».
- Regeln, die Rückfragen, Berechtigungen oder Schutzprüfungen abschalten würden.

## Einstellungen

- **Vorschlagen** (an): aus heisst, es geht nur noch mit `/merken`.
- **Formulieren** (Haiku): oder «ohne KI».
- **Bewegung** (an): aus lässt die Krabbe stillstehen.
- **Lieblingskrabbe** (leer): eine Krabbe nur für diese Mod.

## Installieren

```bash
claude plugin install eselsohr --marketplace RON-000000/claude-eselsohr
```

In der Desktop-App geht es auch über + neben dem Eingabefeld, dann Plugins, «Add marketplace» mit `RON-000000/claude-eselsohr` und «Add plugin».

## Lieblingskrabbe

Im [Krabben-Studio](https://claude.ai/artifact/U2SLPkFUeryKgRmyCkurtN) hat jede Krabbe einen Code. Eine gewählte Lieblingskrabbe gilt in allen Krabben-Mods: mit `/krabben <Code>` in Krabbenteam oder «Überall verwenden» im Konfigurator der Kulissen. Gespeichert wird sie in `~/.claude/krabbe.json`. Ohne Lieblingskrabbe führt eine mit Brille das Notizheft.

## Daten

- **Liest:** deine Nachrichten beim Absenden, die beiden CLAUDE.md und die Lieblingskrabbe. Klingt etwas nach einer Regel, auch das Ende des Sitzungsprotokolls, um Nachrichten anderer Sitzungen zu erkennen. Steht dort nicht, dass du die Nachricht getippt hast, gibt es in der Desktop-App kein Angebot. Für den Projektordner schaut sie, welche Dateien Claude zuletzt berührt hat, nicht was darin steht.
- **Schreibt:** nur in die CLAUDE.md, die du mit einem Knopf wählst.
- **Sendet:** in der Einstellung «Haiku» den Satz, der nach einer Regel klingt, mit dem Satz davor und danach, an Claude über deine Anmeldung bei Claude Code. Sieht etwas darin nach einem Schlüssel aus, wird nichts gesendet. Sonst greift sie nicht aufs Netz zu.

## Grenzen

- Die Erkennung arbeitet mit Mustern. Sie überhört Regeln, die ungewöhnlich formuliert sind, in Listen stehen oder in Nachrichten mit mehr als 1200 Zeichen oder 12 Zeilen. Dafür gibt es `/merken <Regel>`.
- Eingefügten Text erkennt sie an den Markierungen von Claude Code, an Codeblöcken, Zitaten und Listen. Ein kurzer eingefügter Satz ohne Markierung sieht aus wie getippt oder diktiert. Auch er wird nur angeboten.
- Hängt an einer Nachricht ein grosses Bild, gibt es in der Desktop-App meist kein Angebot: Ihr Eintrag im Sitzungsprotokoll ist dann länger als der Teil, den die Mod liest. Auch dafür gibt es `/merken <Regel>`.
- Gleiche und gegenteilige Regeln findet sie über die Wörter, nicht über den Sinn. Ersetzen kann sie nur Regeln im Abschnitt «Gemerkt».
- Schlüssel, Passwörter und Schutzregeln erkennt sie nach bestem Bemühen, nicht lückenlos. Ein Passwort ohne Ziffer und Sonderzeichen fällt ihr nur nach «lautet» oder direkt nach «Passwort:» auf. Lies die Regel, bevor du drückst.
- Claude hält sich meistens an die CLAUDE.md, aber nicht garantiert. Eine laufende Sitzung liest eine neue Regel womöglich erst beim nächsten Start.
- Schreibt ein anderes Programm im selben Augenblick in die Datei, kann dessen Änderung verloren gehen. Änderungen davor bemerkt die Mod und behält sie.

## Herkunft

Eigene Umsetzung. Die Figur ist selbst gezeichnet und eng an das Maskottchen von Claude Code angelehnt, das Anthropic gehört. Das Projekt steht in keiner Verbindung zu Anthropic. Lizenz des Codes: MIT
