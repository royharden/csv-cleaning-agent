import type { ParseMeta } from '../core/csv/parse.ts';
import type { Table, ColumnId } from '../core/table.ts';
import type { JournalEvent } from '../core/journal/events.ts';
import type { Decision } from '../core/review/state.ts';
import type { Ruling } from '../core/rulings/rulings.ts';

export interface SavedReview {
  readonly input: Table;
  readonly rawSteps: readonly unknown[];
  readonly decisions: readonly Decision[];
  readonly outboundColumnIds: readonly ColumnId[];
  readonly excludedColumnIds: readonly ColumnId[];
}
export interface SavedSession {
  readonly version: 1;
  readonly filename: string;
  readonly original: Blob;
  readonly input: Table;
  readonly meta: ParseMeta;
  readonly acknowledged: boolean;
  readonly excluded: readonly ColumnId[];
  readonly events: readonly JournalEvent[];
  readonly rulings: readonly Ruling[];
  readonly review?: SavedReview;
  readonly source: string;
  readonly notes: readonly string[];
}
// Session state is confined to the current page. No persistent journal writes.
let current: SavedSession | null = null;
export async function saveSession(session: SavedSession): Promise<void> {
  current = session;
}
export async function loadSession(): Promise<SavedSession | null> {
  return current;
}
