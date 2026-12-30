import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import contract from '../../fixtures/demo/import-summary.json';
import { migrate, preview } from '../../scripts/migration.ts';

const input = { crm: readFileSync('fixtures/demo/crm.csv'), billing: readFileSync('fixtures/demo/billing.csv') };
const changed = (from: string, to: string) => ({ ...input, billing: Buffer.from(input.billing.toString().replace(from, to)) });

it('accounts for each billing record including a held refund', () => {
  const plan = preview(input);
  expect(plan.contract).toEqual(contract);
  expect(plan.contract).toMatchObject({ sourceRows: 8, importedRows: 2, heldRows: 6, sourceCents: '3000',
    importedCents: '1600', heldCents: '1400', deltaCents: '0' });
  expect(plan.contract.quarantine).toEqual(['shared-email','name-conflict','invalid-email','unmatched','multiple-bills','multiple-bills']);
  expect(plan.profiles.billing.columns[2].empty).toBe(1);
  expect(JSON.stringify(plan)).not.toContain('@example');
  expect(plan.links.map(l => l.crm)).toEqual(['C1','C2']);
});
it('requires exact approval even when totals agree and rejects a changed rollback target', () => {
  const { digest } = preview(input);
  expect(() => migrate(input, '', [])).toThrow();
  expect(() => migrate(changed('Eve West','Eve Hill'), digest, [])).toThrow();
  const target = migrate(input, digest, []);
  expect(() => migrate(input, digest, target)).toThrow();
  expect(() => migrate(input, digest, [...target].reverse(), true)).toThrow();
  expect(migrate(input, digest, migrate(input, digest, target, true))).toEqual(target);
});
it.each([['1250','12.50'],['1250',''],['B2','B1'],['B2',''],['1250','1,2'],['email','mail'],['Ben Cole','"bad']])(
  'rejects malformed batch %s -> %s', (a,b) => expect(() => preview(changed(a,b))).toThrow());
it('preserves integer precision and does not guess on a blank name', () => {
  expect(preview(changed('1250','999999999999999999')).contract.sourceCents).toBe('1000000000000001749');
  expect(preview(changed('Ben Cole','')).links).toHaveLength(1);
});
