import type { Table } from '../table.ts';

export function displayCell(value: string): string {
  return /^[\s\p{Cf}\p{Cc}]*[=+\-@＝＋－＠\t\r\n]/u.test(value) ? "'" + value : value;
}

export function displayTable(table: Table): Table {
  return { ...table, cols: table.cols.map(c => ({ ...c, name: displayCell(c.name) })),
    rows: table.rows.map(row => row.map(displayCell)) };
}
