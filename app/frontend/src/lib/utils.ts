import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Color palette used across matrix / charts / tree for subproblem blocks. */
export const BLOCK_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6']
export const MASTER_COLOR = '#ef4444'

/** Return a stable color for a given block index (cycles through the palette). */
export function blockColor(block: number | null | undefined): string {
  if (block == null) return MASTER_COLOR
  return BLOCK_COLORS[block % BLOCK_COLORS.length]
}

/** Format a possibly-null number to a fixed-precision string, or a dash. */
export function fmt(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return value.toFixed(digits)
}
