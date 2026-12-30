import { expect, it, vi } from 'vitest';
import { callGenerative } from '../../supabase/functions/propose-plan/provider.ts';
import { parseBytes } from '../../src/core/csv/parse.ts';
import { encodeTable } from '../../src/core/csv/serialize.ts';
import { displayCell, displayTable } from '../../src/core/csv/display.ts';
import { supabase } from '../../src/lib/supabase.ts';
import { createLiveRuntime } from '../../scripts/eval/ledger.ts';

it('blocks provider access before building requests', async () => {
  const spy = vi.spyOn(globalThis, 'fetch');
  try {
    expect(supabase).toBeNull();
    await expect(createLiveRuntime('.', 'unused')).rejects.toThrow('disabled');
    await expect(callGenerative({ system: 'synthetic', user: 'private@example.test' },
      { provider: 'anthropic', apiKey: 'synthetic-key', model: 'synthetic' })).rejects.toThrow('transport disabled');
    expect(spy).not.toHaveBeenCalled();
  } finally { spy.mockRestore(); }
});
it('protects spreadsheet display values', () => {
  for (const s of ['=1','  +1','-1','@A','\tX','\rX','\u200b＝1']) expect(displayCell(s)).toBe("'" + s);
  const raw = { cols: [{ id: 'c0', name: '=1' }], rows: [['@X']], rid: [0] };
  expect(displayTable(raw)).toEqual({ cols: [{ id: 'c0', name: "'=1" }], rows: [["'@X"]], rid: [0] });
  const bytes = encodeTable(displayTable(raw), { delimiter: ',', terminator: '\n', bom: false, trailing_terminator: true });
  const parsed = parseBytes(bytes, { delimiter: ',' });
  expect(parsed.ok && parsed.table).toEqual(displayTable(raw));
  expect(raw.rows[0][0]).toBe('@X');
  expect(displayCell('text')).toBe('text');
});

it('downloads an inert display copy while keeping raw evidence exact', async () => {
  const { AppController } = await import('../../src/app/controller.ts');
  const controller = new AppController();
  const raw = '=header,other\n"=A1,B2",@X\n';
  await controller.loadFile(new File([raw], 'input.csv'));
  expect(controller.getSnapshot().error).toBeUndefined();
  const events = JSON.stringify(controller.getSnapshot().session?.events);
  const blobs: Blob[] = [];
  const anchor = { click: vi.fn(), remove: vi.fn() };
  vi.stubGlobal('document', { createElement: () => anchor, body: { append: vi.fn() } });
  vi.spyOn(URL, 'createObjectURL').mockImplementation(blob => {
    blobs.push(blob as Blob);
    return 'blob:local';
  });
  try {
    await controller.export('cleaned');
    await controller.export('verification');
    await controller.export('original');
    expect(anchor.click).toHaveBeenCalledTimes(3);
    expect(await blobs[0].text()).toBe("'=header,other\n\"'=A1,B2\",'@X\n");
    expect(await blobs[1].text()).toBe(raw);
    expect(await blobs[2].text()).toBe(raw);
    expect(JSON.stringify(controller.getSnapshot().session?.events)).toBe(events);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
