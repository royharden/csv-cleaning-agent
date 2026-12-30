import { createHash } from 'node:crypto';
import { parseBytes } from '../src/core/csv/parse.ts';
import { buildLocalProfile } from '../src/core/profile/profile.ts';

export type Sources = { crm: Uint8Array; billing: Uint8Array };
type Account = { id: string; email: string; name: string; cents: bigint };
type Link = { billing: string; crm: string; cents: string };
type Hold = { billing: string; reason: string; cents: string };
const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/gu, ' ');

function read(bytes: Uint8Array, billing: boolean) {
  const parsed = parseBytes(bytes, { delimiter: ',' });
  const headers = billing ? ['billing_id','name','email','cents'] : ['crm_id','name','email'];
  if (!parsed.ok || parsed.meta.warnings.length || !parsed.table.rows.length ||
      JSON.stringify(parsed.table.cols.map(c => c.name)) !== JSON.stringify(headers))
    throw new Error('Invalid CSV, encoding or headers');
  const ids = new Set<string>();
  const rows = parsed.table.rows.map((row, i) => {
    const [id, name, email, amount] = row;
    if (row.length !== headers.length || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || ids.has(id) ||
        (billing && !/^(0|-?[1-9]\d{0,17})$/.test(amount)))
      throw new Error('Invalid width, ID or cents at data record ' + (i + 1));
    ids.add(id);
    return { id, name: normalize(name), email: normalize(email), cents: billing ? BigInt(amount) : 0n };
  });
  const profile = buildLocalProfile(parsed.table);
  return { rows, profile: { records: profile.records, columns: profile.columns.map(
    ({ empty, distinct, formula_like }) => ({ empty, distinct, formula_like })) } };
}

function index(rows: Account[]) {
  const groups = new Map<string, Account[]>();
  for (const row of rows) {
    const group = groups.get(row.email) ?? [];
    group.push(row);
    groups.set(row.email, group);
  }
  return groups;
}

const sum = (rows: { cents: string | bigint }[]) =>
  rows.reduce((total, row) => total + BigInt(row.cents), 0n);

export function preview(input: Sources) {
  const crm = read(input.crm, false);
  const billing = read(input.billing, true);
  const candidates = index(crm.rows);
  const bills = index(billing.rows);
  const links: Link[] = [];
  const holds: Hold[] = [];
  for (const row of billing.rows) {
    const matches = candidates.get(row.email) ?? [];
    const item = { billing: row.id, cents: String(row.cents) };
    let reason = '';
    if (!/^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(row.email))
      reason = 'invalid-email';
    else if (!matches.length) reason = 'unmatched';
    else if (matches.length > 1) reason = 'shared-email';
    else if (bills.get(row.email)!.length > 1) reason = 'multiple-bills';
    else if (!row.name || row.name !== matches[0].name) reason = 'name-conflict';
    if (reason) holds.push({ ...item, reason });
    else links.push({ ...item, crm: matches[0].id });
  }
  const delta = sum(billing.rows) - sum(links) - sum(holds);
  if (delta || links.length + holds.length !== billing.rows.length) throw new Error('Control mismatch');
  const contract = {
    version: 1, currency: 'USD', sourceRows: billing.rows.length, importedRows: links.length,
    heldRows: holds.length, sourceCents: String(sum(billing.rows)), importedCents: String(sum(links)),
    heldCents: String(sum(holds)), deltaCents: String(delta),
    quarantine: holds.map(h => h.reason),
  };
  const report = { profiles: { crm: crm.profile, billing: billing.profile }, links, holds, contract };
  const digest = createHash('sha256').update(String(input.crm.length) + ':').update(input.crm)
    .update(input.billing).update(JSON.stringify(report)).digest('hex');
  return { digest, ...report };
}

// Target is a separate relation keyed by billing ID. Source files remain immutable.
export function migrate(input: Sources, approval: string, target: Link[], undo = false) {
  const plan = preview(input);
  if (plan.digest !== approval) throw new Error('Missing or stale approval');
  const before = undo ? plan.links : [];
  const after = undo ? [] : plan.links;
  if (JSON.stringify(target) !== JSON.stringify(before)) throw new Error('Target drift or duplicate operation');
  return after;
}
