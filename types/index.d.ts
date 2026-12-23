export type Which = 'project' | 'global'
/** A rule in the way of the new one, and the file it stands in. */
export type Clash = { which: Which; rule: string }
/** A rule the crab proposes. The two paths are fixed as it is made, so a press writes what the row shows. */
export type Offer = { id: number; rule: string; project: string; global: string; clashes: Clash[]; isEditing: boolean; note: string; isFromWorktree?: boolean }
/** One step to take back, in the order given. */
export type Step =
  | { kind: 'added'; path: string; rule: string; inserted: string; madeSection: boolean; madeFile: boolean }
  | { kind: 'replaced'; path: string; rule: string; old: string }
  | { kind: 'removed'; path: string; rule: string; behind?: string }
export type Done = { id: number; text: string; steps: Step[]; isShown: boolean }
export type Listed = { which: Which; path: string; rules: string[]; note: string }
export type Desk = { files: Listed[]; editing: { which: Which; rule: string } | null; confirming: { which: Which; rule: string } | null; note: string }

declare module 'claude-code' {
  interface PluginState {
    eselsohr: { offers: Shaped<Offer[]>; done: Shaped<Done | null>; desk: Shaped<Desk>; declined: string[]; favorite: string }
  }
}
