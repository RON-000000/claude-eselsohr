import type { EngineInterface } from 'claude-code'

import type { Which } from '../types'
import { byteLength } from './notes'
import { isWorktree, projectRoot } from './project'

const MAX_BYTES = 1_000_000
/** What a folder of its own project usually holds. A CLAUDE.md in the root is no sign: a parent of many projects may have one too. */
const MARKS = ['package.json', 'pyproject.toml', 'Cargo.toml', 'go.mod', 'composer.json', 'Gemfile', 'pubspec.yaml', '.claude-plugin/plugin.json']

const trimEnd = (path: string) => path.replace(/(?<=.)[\\/]+$/, '')

export async function globalPath($: EngineInterface): Promise<string> {
  const own = await $.env.get('CLAUDE_CONFIG_DIR').catch(() => undefined)
  const home = (await $.env.get('HOME').catch(() => undefined)) || (await $.env.get('USERPROFILE').catch(() => undefined)) || ''
  if (!own && !home) return ''
  return `${trimEnd(own || `${home}/.claude`)}/CLAUDE.md`
}

/** The folders between the root and a file, nearest first, without the root. */
export function foldersOf(root: string, path: string): string[] {
  const base = trimEnd(root)
  if (!path.startsWith(`${base}/`) || /(^|\/)\.\.(\/|$)/.test(path)) return []
  const parts = path.slice(base.length + 1).split('/').slice(0, -1)
  if (parts.some(p => p === 'node_modules' || p === '.git')) return []
  return parts.map((_, i) => `${base}/${parts.slice(0, parts.length - i).join('/')}`)
}

type Use = { tool: string; [key: string]: unknown }
/** The files Claude touched, those it wrote apart from those it only read. */
export function touched(uses: readonly Use[], root: string): { wrote: string[]; read: string[] } {
  const wrote: string[] = []
  const read: string[] = []
  const base = trimEnd(root)
  for (const use of uses) {
    const input = (typeof use.input === 'object' && use.input !== null ? use.input : use) as Record<string, unknown>
    const path = input.file_path ?? input.notebook_path
    if (typeof path === 'string') (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(use.tool) ? wrote : read).push(path)
    else if (typeof input.command === 'string') {
      for (const word of input.command.split(/[\s"'`;|&<>()=]+/)) if (word.startsWith(`${base}/`)) read.push(`${trimEnd(word)}/.`)
    }
  }
  return { wrote, read }
}

async function hasOne($: EngineInterface, dir: string, names: readonly string[]): Promise<boolean> {
  for (const name of names) if (await $.fs.exists(`${dir}/${name}`).catch(() => false)) return true
  return false
}

/** The project a file belongs to: the nearest repository, else the topmost folder that looks like a project. */
async function projectOf($: EngineInterface, folders: string[], seen: Map<string, Promise<number>>): Promise<string | undefined> {
  let top: string | undefined
  for (const dir of folders) {
    let kind = seen.get(dir)
    if (!kind) {
      if (seen.size > 60) return undefined
      kind = hasOne($, dir, ['.git']).then(async isRepo => (isRepo ? 2 : (await hasOne($, dir, [...MARKS, 'CLAUDE.md', '.claude/CLAUDE.md'])) ? 1 : 0))
      seen.set(dir, kind)
    }
    const found = await kind
    if (found === 2) return dir
    if (found === 1) top = dir
  }
  return top
}

async function sessionRoot($: EngineInterface): Promise<string> {
  return trimEnd((await $.session.root().catch(() => '')) || (await $.session.cwd()))
}

/** Whether the session runs in a worktree, a copy of the project that is thrown away one day. */
export async function runsInWorktree($: EngineInterface): Promise<boolean> {
  return isWorktree(await sessionRoot($))
}

/**
 * The folder "this project" means. The session's root where it is a project of its own; in a folder full of
 * projects the one Claude has worked in, if it was a single one; else the root again. A worktree stands for
 * the project it was cut from.
 */
async function projectFolder($: EngineInterface): Promise<string> {
  const root = await sessionRoot($)
  if (isWorktree(root)) return trimEnd(projectRoot((await $.session.repo().catch(() => null))?.root ?? root))
  if (await hasOne($, root, ['.git', ...MARKS])) return root
  const rows = await $.session.messages({ last: 80 }).catch(() => [])
  const { wrote, read } = touched(('deny' in rows ? [] : rows).flatMap(row => row.toolUses as unknown as Use[]), root)
  const seen = new Map<string, Promise<number>>()
  for (const paths of [wrote, read]) {
    const found = new Set<string>()
    for (const path of new Set(paths)) {
      const folders = foldersOf(root, path)
      if (!folders.length) continue
      const project = await projectOf($, folders, seen)
      if (project) found.add(projectRoot(project))
    }
    if (found.size === 1) return [...found][0] as string
    if (found.size > 1) return root
  }
  return root
}

/** The two files a rule can go to. */
export async function targets($: EngineInterface): Promise<Record<Which, string>> {
  const global = await globalPath($)
  const folder = await projectFolder($)
  const hidden = `${folder}/.claude/CLAUDE.md`
  // Claude Code reads both places; where only the second exists, the rule belongs there.
  const usesHidden = hidden !== global && !(await $.fs.exists(`${folder}/CLAUDE.md`).catch(() => false)) && (await $.fs.exists(hidden).catch(() => false))
  return { project: usesHidden ? hidden : `${folder}/CLAUDE.md`, global }
}

type Read = { text: string; at: string; version: number | undefined; isNew: boolean }

/** A file as it stands, through a link to where it leads. Rejects with words for the person where it cannot be handled safely. */
async function open($: EngineInterface, path: string): Promise<Read> {
  let stat
  try {
    stat = await $.fs.stat(path, { resolve: true })
  } catch {
    // Only a file that is surely not there counts as new; one that cannot be looked at does not.
    if ((await $.fs.exists(path).catch(() => true)) === false) return { text: '', at: path, version: 0, isNew: true }
    throw new Error('Die Datei lässt sich nicht lesen.')
  }
  if (stat.kind !== 'file' || (stat.isLink && !stat.realPath)) throw new Error(stat.isLink ? 'Die Verknüpfung führt ins Leere.' : 'Das ist keine Datei.')
  if (stat.size > MAX_BYTES) throw new Error('Die Datei ist zu gross.')
  const at = stat.isLink ? (stat.realPath as string) : path
  // Stat first, then read: whatever changes in between shows as another version when writing.
  const own = stat.isLink ? await $.fs.stat(at) : stat
  let text = String(await $.fs.read(at))
  if (byteLength(text) === own.size - 3 && !text.startsWith('\ufeff')) text = `\ufeff${text}`
  if (byteLength(text) !== own.size || text.includes('\0')) throw new Error('Die Datei ist kein lesbarer UTF-8-Text.')
  return { text, at, version: own.version, isNew: false }
}

export async function readText($: EngineInterface, path: string): Promise<string> {
  return (await open($, path)).text
}

/** Whether a version answers "written". Without a version the text is compared right before writing. */
async function put($: EngineInterface, held: Read, text: string): Promise<boolean> {
  if (held.version !== undefined) return (await $.fs.write(held.at, text, { ifVersion: held.version })).isSet
  if (String(await $.fs.read(held.at)) !== held.text.replace(/^\ufeff/, '') && String(await $.fs.read(held.at)) !== held.text) return false
  await $.fs.write(held.at, text)
  return true
}

/**
 * Changes a file by a function of its text. `edit` may answer undefined for "nothing to do". Where somebody
 * else wrote meanwhile the change is worked out anew on the fresh text, three times at most.
 */
export async function change($: EngineInterface, path: string, edit: (text: string, isNew: boolean) => string | undefined): Promise<boolean> {
  for (let i = 0; i < 3; i += 1) {
    const held = await open($, path)
    const text = edit(held.text, held.isNew)
    if (text === undefined) return false
    if (text === held.text) return true
    let isPut: boolean
    try {
      isPut = await put($, held, text)
    } catch {
      throw new Error('Die Datei lässt sich nicht schreiben.')
    }
    if (isPut) return true
  }
  throw new Error('Die Datei ändert sich gerade. Versuch es nochmals.')
}

/** Removes a file this mod made, only while it is empty. */
export async function dropEmpty($: EngineInterface, path: string): Promise<void> {
  const held = await open($, path)
  if (!held.isNew && held.text === '' && held.at === path && held.version !== undefined) await $.fs.remove(path, { ifVersion: held.version })
}
