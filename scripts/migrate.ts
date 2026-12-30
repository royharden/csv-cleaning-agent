import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { parseBytes } from '../src/core/csv/parse.ts';
import { preview, migrate } from './migration.ts';

function evaluate() {
  const input = { crm: readFileSync('fixtures/demo/crm.csv'), billing: readFileSync('fixtures/demo/billing.csv') };
  const raw = (bytes: Uint8Array) => {
    const result = parseBytes(bytes, { delimiter: ',' });
    if (!result.ok) throw new Error('Fixture rejected');
    return result.table.rows;
  };
  const gold = new Set(['B1:C1','B2:C2','B3:C3','B4:C5']);
  const crm = raw(input.crm);
  const baseline = raw(input.billing).flatMap(([id,,email]) => {
    const found = crm.find(c => c[2] === email);
    return found ? [id + ':' + found[0]] : [];
  });
  const start = performance.now();
  const plan = preview(input);
  const elapsed = performance.now() - start;
  const target = migrate(input, plan.digest, []);
  const restored = migrate(input, plan.digest, target, true);
  const repeat = migrate(input, plan.digest, restored);
  const drift = JSON.stringify(target) !== JSON.stringify(repeat);
  const score = (links: string[]) => {
    const hits = links.filter(l => gold.has(l)).length;
    return { hits, predicted: links.length, labelled: gold.size, falseMerges: links.length - hits,
      unresolved: plan.contract.sourceRows - links.length, precision: hits / links.length, recall: hits / gold.size };
  };
  const measured = score(target.map(l => l.billing + ':' + l.crm));
  console.log(JSON.stringify({ ...plan, baseline: score(baseline), measured, restoredRows: restored.length,
    drift, previewMs: elapsed }, null, 2));
  if (drift || restored.length || measured.falseMerges || measured.recall < 0.5) throw new Error('Budget exceeded');
}

function readSource(path: string) {
  const info = statSync(path);
  if (!info.isFile() || info.size > 5_000_000) throw new Error('Expected a CSV file up to 5 MB');
  return readFileSync(path);
}

function run(args: string[]) {
  if (args.length === 1 && args[0] === 'demo') return evaluate();
  const [mode, crm, billing, approval, file, output] = args;
  if (!((mode === 'preview' && args.length === 3) || (mode === 'apply' && args.length === 5) ||
    (mode === 'undo' && args.length === 6))) throw new Error('Expected preview, apply or undo');
  const input = { crm: readSource(crm), billing: readSource(billing) };
  if (mode === 'preview') return console.log(JSON.stringify(preview(input), null, 2));
  const undo = mode === 'undo';
  const rows = migrate(input, approval, undo ? JSON.parse(readSource(file).toString('utf8')) : [], undo);
  writeFileSync(undo ? output : file, JSON.stringify(rows, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(undo ? 'Restored empty relation in new file' : 'Created link relation');
}

try { run(process.argv.slice(2)); }
catch (error) {
  const message = error instanceof Error && !('code' in error) && !(error instanceof SyntaxError)
    ? error.message : 'Check files, JSON and output availability';
  console.error('Migration stopped. ' + message);
  process.exitCode = 1;
}
