import type { Invoke, ProviderReply } from '../../src/core/planners/llm.ts';
import type { SyntheticPairState } from '../../supabase/functions/judge-categories/provider.ts';
import type { Table } from '../../src/core/table.ts';

export interface LiveRuntime {
  readonly invoke: Invoke;
  readonly direct: (table: Table, hash: string) => Promise<ProviderReply>;
  readonly testPair: (state: SyntheticPairState) => Promise<ProviderReply>;
  readonly thresholds: unknown;
  readonly begin: () => void;
  readonly last: () => { readonly cost_usd: number | null; readonly latency_ms: number | null; readonly provider?: string; readonly model?: string };
}
export async function createLiveRuntime(_root: string, _ledgerPath: string): Promise<LiveRuntime> {
  throw new Error('Paid evaluation disabled');
}
