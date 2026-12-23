import type { Which } from '../types'
import type { Outfit } from './figure'

/** Who keeps the notes where nobody has a favorite. */
export const SCRIBE: Outfit = { tone: 'ton', hat: 'keiner', face: 'brille', sky: 'keiner' }
export const WHERE: Record<Which, string> = { project: 'Dieses Projekt', global: 'Alle Projekte' }
export const LABELS = {
  project: 'Für dieses Projekt', global: 'Für alle Projekte', edit: 'Ändern', drop: 'Nicht merken', undo: 'Rückgängig', cancel: 'Abbrechen',
  replace: { project: 'In diesem Projekt ersetzen', global: 'Für alle ersetzen' },
  move: { project: 'Zu allen Projekten', global: 'Nur dieses Projekt' },
  remove: 'Entfernen', sure: 'Wirklich entfernen',
} as const

/** A path as people read it, with ~ for the home folder. */
export const shortPath = (path: string, home: string) => (home && path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path)
