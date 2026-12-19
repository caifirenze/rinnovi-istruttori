import readExcelFile from 'read-excel-file/browser';
import Papa from 'papaparse';

export type Cell = string | number | boolean | Date | null;
export type Grid = Cell[][];

export interface LoadedSheet {
  sheet: string;
  rows: Grid;
}

/** Legge un file .xlsx o .csv/.tsv e restituisce tutti i fogli. Niente viene inviato in rete. */
export async function readSpreadsheet(file: File): Promise<LoadedSheet[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.tsv') || name.endsWith('.txt') || file.type === 'text/csv') {
    const text = await file.text();
    const res = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { skipEmptyLines: false });
    return [{ sheet: 'CSV', rows: trimGrid(res.data.map((r) => r.map((c) => (c === '' ? null : c)))) }];
  }
  if (name.endsWith('.xls') || name.endsWith('.ods')) {
    throw new Error(
      'Formato non supportato (.xls/.ods). Apri il file e salvalo come .xlsx o .csv, ' +
        'oppure da Google Fogli usa File → Scarica → Microsoft Excel (.xlsx).',
    );
  }
  const sheets = await readExcelFile(file);
  return sheets.map((s) => ({ sheet: s.sheet, rows: trimGrid(s.data as Grid) }));
}

function trimGrid(g: Grid): Grid {
  const rows = g.map((r) => r.map((c) => (typeof c === 'string' && c.trim() === '' ? null : c)));
  while (rows.length && rows[rows.length - 1].every((c) => c === null)) rows.pop();
  return rows;
}

export function colLetter(i: number): string {
  let s = '';
  i += 1;
  while (i > 0) {
    const r = (i - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    i = Math.floor((i - 1) / 26);
  }
  return s;
}
