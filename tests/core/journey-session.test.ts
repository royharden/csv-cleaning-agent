/** Representative local journey: parse, reviewable rules plan, journal apply, ephemeral session. */
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { parseBytes } from '../../src/core/csv/parse.ts';
import { apply } from '../../src/core/journal/apply.ts';
import { createGenesis, parseJournal, serializeJournal } from '../../src/core/journal/events.ts';
import { createRulesPlanner } from '../../src/core/planners/rules.ts';
import { buildOutboundProfile } from '../../src/core/profile/outbound.ts';
import { buildLocalProfile } from '../../src/core/profile/profile.ts';
import { approvedPlan, createReviewState, decide, type ReviewState } from '../../src/core/review/state.ts';
import { saveSession, type SavedSession } from '../../src/store/idb.ts';

const DEMO = new URL('../../fixtures/demo/orders-demo.csv', import.meta.url);
const CREATED = '2026-11-12T00:00:00.000Z';

async function decideAll(start: ReviewState): Promise<ReviewState> {
  let review = start;
  for (let guard = 0; guard < 64; guard += 1) {
    const card = review.cards.find((item) => item.status === 'pending' || item.status === 'unconfirmed' || item.status === 'stale');
    if (card === undefined) return review;
    if (card.step === undefined) {
      review = await decide(review, { type: 'reject', index: card.index, reason: 'invalid step is not applied' });
      continue;
    }
    const missing = card.guards.find((hit) => !card.decision.confirmations.includes(hit.guard));
    if (missing !== undefined) {
      review = await decide(review, { type: 'confirm', index: card.index, guard: missing.guard });
      continue;
    }
    review = await decide(review, { type: 'approve', index: card.index, decidedAt: CREATED });
  }
  throw new Error('review did not settle');
}

function persisted(session: SavedSession) {
  return {
    version: session.version,
    filename: session.filename,
    input: session.input,
    meta: session.meta,
    acknowledged: session.acknowledged,
    excluded: [...session.excluded],
    events: session.events,
    rulings: session.rulings,
    review: session.review,
    source: session.source,
    notes: [...session.notes],
  };
}

describe('local csv plan journal and session reload', () => {
  it('keeps the reviewable plan and journal only until reload', async () => {
    const bytes = readFileSync(DEMO);
    const parsed = parseBytes(bytes);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const raw = new TextDecoder().decode(bytes);
    expect(raw).toContain(' Alice Chen ');
    const local = buildLocalProfile(parsed.table);
    const outbound = buildOutboundProfile(parsed.table, local, { excludedColumnIds: [] });
    const planned = await createRulesPlanner(parsed.table).plan(outbound.profile, local);
    expect(planned.steps.length).toBeGreaterThan(0);
    const review = await decideAll(await createReviewState(parsed.table, { version: 1, steps: planned.steps }, {
      outboundColumnIds: outbound.column_ids, excludedColumnIds: [],
    }));
    const plan = approvedPlan(review);
    expect(plan.approvals.length).toBeGreaterThan(0);
    const genesis = await createGenesis(parsed.table, parsed.meta, 'orders-demo-journey', CREATED);
    const folded = await apply(parsed.table, [genesis], plan, CREATED);
    const journal = serializeJournal(folded.events);
    expect(parseJournal(journal)).toEqual(folded.events);
    expect(folded.events.map((event) => event.kind)).toContain('apply');
    expect(folded.table.rows.some((row) => row.includes('Alice Chen'))).toBe(true);
    expect(folded.table.rows.some((row) => row.some((cell) => cell.includes(' Alice ')))).toBe(false);
    const saved: SavedSession = {
      version: 1,
      filename: 'orders-demo.csv',
      original: new Blob([bytes], { type: 'text/csv' }),
      input: parsed.table,
      meta: parsed.meta,
      acknowledged: true,
      excluded: [],
      events: folded.events,
      rulings: [],
      review: {
        input: review.input,
        rawSteps: review.rawSteps,
        decisions: review.decisions,
        outboundColumnIds: review.outboundColumnIds,
        excludedColumnIds: review.excludedColumnIds,
      },
      source: planned.source,
      notes: [...(planned.notes ?? [])],
    };
    await saveSession(saved);

    const fresh = await import('../../src/store/idb.ts');
    const loaded = await fresh.loadSession();
    vi.resetModules();
    expect(await (await import('../../src/store/idb.ts')).loadSession()).toBeNull();
    expect(loaded).not.toBeNull();
    if (loaded === null) return;
    expect(persisted(loaded)).toEqual(persisted(saved));
    expect(await loaded.original.text()).toBe(raw);
    const summary = {
      filename: loaded.filename,
      records: loaded.meta.records,
      columns: loaded.meta.columns,
      source: loaded.source,
      ops: plan.steps.map((step) => step.op),
      approved: plan.approvals.length,
      eventKinds: loaded.events.map((event) => event.kind),
      applyOps: loaded.events.flatMap((event) => event.kind === 'apply' ? [event.op] : []),
      reloadedAlice: loaded.events.length,
      journalLines: journal.trim().split('\n').length,
    };
    console.log(`JOURNEY_SUMMARY ${JSON.stringify(summary)}`);
  });
});
