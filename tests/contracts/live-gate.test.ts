import { expect, it } from 'vitest';
import { liveGate } from '../../src/core/live/gate.ts';
it('denies paid calls even with configuration and a session', () => {
  for (const flag of [undefined, '0', '1']) {
    for (const authenticated of [true, false]) expect(liveGate(flag, true, authenticated).enabled).toBe(false);
  }
});
