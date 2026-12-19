import type { Grid } from './files';
import { looksLikeDate, parseDateCell, resolveYears, type DateParts } from './dates';
import { cellText, normalize } from './text';

/**
 * Tre modi in cui di solito è fatto un foglio disponibilità:
 * - righe-istruttori: ogni riga è un istruttore, le date sono nell'intestazione (una colonna per uscita)
 * - righe-uscite:     ogni riga è un'uscita con la sua data, gli istruttori sono nell'intestazione
 * - elenco:           ogni riga è un'uscita con la sua data, i nomi sono scritti in una o più celle
 */
export type Layout = 'righe-istruttori' | 'righe-uscite' | 'elenco';

export interface SheetConfig {
  layout: Layout;
  /** riga (0-based) con le date (righe-istruttori) o con i nomi (righe-uscite) */
  headerRow: number;
  /** colonna con i nomi (righe-istruttori) */
  nameCol: number;
  /** colonna con le date (righe-uscite, elenco) */
  dateCol: number;
  /** colonne con i nomi (elenco) */
  listCols: number[];
  /** anno da usare per le date scritte senza anno (es. "12/01") */
  startYear: number;
  /** righe-istruttori: colonne-uscita da leggere (null = tutte quelle con una data) */
  dateCols: number[] | null;
  /** tieni solo le righe in cui una colonna ha certi valori (es. Corso = A1) */
  rowFilter: RowFilter | null;
}

export interface RowFilter {
  col: number;
  values: string[]; // testo esatto delle celle da tenere ('' = cella vuota)
}

export function rowPasses(row: unknown[] | undefined, f: RowFilter | null): boolean {
  if (!f) return true;
  return f.values.includes(cellText(row?.[f.col]));
}

/** Colonne dell'intestazione che contengono una data. */
export function headerDateCols(rows: Grid, headerRow: number, nameCol: number): number[] {
  const out: number[] = [];
  (rows[headerRow] ?? []).forEach((v, c) => { if (c !== nameCol && looksLikeDate(v)) out.push(c); });
  return out;
}

export type Mark = 'si' | 'forse' | 'no';

export interface Entry {
  rawName: string;
  date: string; // ISO yyyy-mm-dd
  mark: Mark;
  cellValue: string;
  label: string; // testo dell'intestazione dell'uscita
}

const INSTR_HEADER = /istrutt|nomi|disponib|partecip|presenti|accompagn|chi c e|staff|aiuto/;
const NO_RE = /^(no|n|0|false|non disponibile|non disp|nd|n d|indisponibile|assente|impegnato|x no)$/;
const MAYBE_RE = /forse|^\?+$|da confermare|probabil|in dubbio|^f$|^\(.*\)$|tbc|^boh/;

/** Interpreta il contenuto di una cella di una griglia di disponibilità. */
export function classifyMark(v: unknown): Mark | null {
  if (v === null || v === undefined || v === '') return null;
  if (v === false) return 'no';
  if (v === true) return 'si';
  const raw = cellText(v);
  if (!raw) return null;
  if (/^[-–—✗✘❌×]+$/.test(raw)) return 'no';
  if (/^\?+$/.test(raw)) return 'forse';
  const n = normalize(raw);
  if (NO_RE.test(n)) return 'no';
  if (MAYBE_RE.test(raw.toLowerCase()) || MAYBE_RE.test(n)) return 'forse';
  return 'si';
}

/** Divide una cella "Tom, Irene B. e lupo" in nomi singoli. */
export function splitNames(v: unknown): string[] {
  return cellText(v)
    .split(/[,;/\n+]|\s+e\s+|\s+-\s+|\s{2,}/i)
    .map((s) => s.replace(/\(.*?\)/g, '').trim())
    .filter((s) => s && /\p{L}/u.test(s));
}

function isMarkLike(v: unknown): boolean {
  if (v === true || v === false) return true;
  if (typeof v === 'number') return v === 0 || v === 1;
  const t = cellText(v).toLowerCase();
  if (!t) return false;
  return /^(x+|si|sì|s|no|n|ok|v|1|0|\?+|-+|–|✓|✔|✗|✘|forse|f|disponibile|disp\.?|presente|nd|n\.d\.)$/.test(t);
}

function width(rows: Grid): number {
  return rows.reduce((m, r) => Math.max(m, r.length), 0);
}

/** Prova a capire da solo com'è fatto il foglio. */
export function guessConfig(rows: Grid, fallbackYear: number): SheetConfig {
  const W = width(rows);
  const scanRows = Math.min(rows.length, 30);
  // riga con più date (candidata righe-istruttori)
  let bestRow = 0, bestRowDates = 0;
  for (let r = 0; r < scanRows; r++) {
    const n = rows[r].filter(looksLikeDate).length;
    if (n > bestRowDates) { bestRowDates = n; bestRow = r; }
  }
  // colonna con più date (candidata righe-uscite / elenco)
  let bestCol = 0, bestColDates = 0;
  for (let c = 0; c < Math.min(W, 15); c++) {
    let n = 0;
    for (let r = 0; r < rows.length; r++) if (looksLikeDate(rows[r][c])) n++;
    if (n > bestColDates) { bestColDates = n; bestCol = c; }
  }

  const startYear = guessYear(rows) ?? fallbackYear;
  const base: SheetConfig = { layout: 'righe-istruttori', headerRow: bestRow, nameCol: 0, dateCol: bestCol, listCols: [], startYear, dateCols: null, rowFilter: null };

  if (bestRowDates >= bestColDates && bestRowDates >= 2) {
    // nome = colonna a sinistra della prima data con più testo
    const firstDateCol = rows[bestRow].findIndex(looksLikeDate);
    let nameCol = 0, bestText = -1;
    for (let c = 0; c < Math.max(1, firstDateCol); c++) {
      let n = 0;
      for (let r = bestRow + 1; r < rows.length; r++) {
        const t = cellText(rows[r][c]);
        if (t && /\p{L}/u.test(t) && !looksLikeDate(rows[r][c])) n++;
      }
      if (n > bestText) { bestText = n; nameCol = c; }
    }
    return { ...base, layout: 'righe-istruttori', nameCol };
  }

  // righe = uscite: trova la riga d'intestazione (quella subito sopra la prima data della colonna)
  const firstDataRow = rows.findIndex((r) => looksLikeDate(r[bestCol]));
  const headerRow = Math.max(0, firstDataRow - 1);
  const dataRows = rows.slice(firstDataRow).filter((r) => looksLikeDate(r[bestCol]));
  let markCells = 0, nameCells = 0;
  const nameCols: number[] = [];
  const markCols: number[] = [];
  for (let c = 0; c < W; c++) {
    if (c === bestCol) continue;
    let marks = 0, names = 0;
    for (const r of dataRows) {
      const v = r[c];
      if (!cellText(v) || looksLikeDate(v)) continue;
      if (isMarkLike(v)) marks++;
      else if (/\p{L}/u.test(cellText(v))) names++;
    }
    markCells += marks;
    nameCells += names;
    if (names > marks && names >= Math.max(1, dataRows.length * 0.3)) nameCols.push(c);
    else if (marks > names && cellText(rows[headerRow]?.[c]) && /\p{L}/u.test(cellText(rows[headerRow]?.[c]))) markCols.push(c);
  }
  // fra le colonne di testo, preferisci quelle con un'intestazione da "istruttori"
  // o con più nomi nella stessa cella; le altre (località, note…) diventano l'etichetta
  const byHeader = nameCols.filter((c) => INSTR_HEADER.test(normalize(rows[headerRow]?.[c])));
  const bySep = nameCols.filter((c) => dataRows.some((r) => splitNames(r[c]).length > 1));
  // più colonne con x/sì/no → una colonna per istruttore (le colonne descrittive restano etichetta)
  const listLike = byHeader.length > 0 || bySep.length > 0;
  if (markCols.length >= 2 || (markCols.length >= 1 && !listLike) || (markCells >= nameCells && !listLike))
    return { ...base, layout: 'righe-uscite', headerRow, dateCol: bestCol, listCols: markCols };
  const listCols = byHeader.length ? byHeader : bySep.length ? bySep : nameCols;
  return { ...base, layout: 'elenco', headerRow, dateCol: bestCol, listCols };
}

function guessYear(rows: Grid): number | null {
  for (const r of rows.slice(0, 40))
    for (const c of r) {
      const p = parseDateCell(c);
      if (p.length && p[0].y) return p[0].y;
    }
  return null;
}

/** Estrae tutte le disponibilità dal foglio secondo la configurazione. */
export function extractEntries(rows: Grid, cfg: SheetConfig): Entry[] {
  const out: Entry[] = [];
  if (cfg.layout === 'righe-istruttori') {
    const header = rows[cfg.headerRow] ?? [];
    const dateCols: { c: number; parts: DateParts[] }[] = [];
    header.forEach((v, c) => {
      if (c === cfg.nameCol) return;
      if (cfg.dateCols && !cfg.dateCols.includes(c)) return;
      const parts = parseDateCell(v);
      if (parts.length) dateCols.push({ c, parts });
    });
    const resolved = resolveYears(dateCols.map((d) => d.parts), cfg.startYear);
    for (let r = cfg.headerRow + 1; r < rows.length; r++) {
      if (!rowPasses(rows[r], cfg.rowFilter)) continue;
      const name = cellText(rows[r][cfg.nameCol]);
      if (!name || !/\p{L}/u.test(name)) continue;
      dateCols.forEach((dc, i) => {
        const mark = classifyMark(rows[r][dc.c]);
        if (!mark) return;
        for (const date of resolved[i])
          out.push({ rawName: name, date, mark, cellValue: cellText(rows[r][dc.c]), label: cellText(header[dc.c]) });
      });
    }
    return out;
  }

  const header = rows[cfg.headerRow] ?? [];
  const dataRows: { r: number; parts: DateParts[] }[] = [];
  for (let r = cfg.headerRow + 1; r < rows.length; r++) {
    const parts = parseDateCell(rows[r][cfg.dateCol]);
    if (parts.length && rowPasses(rows[r], cfg.rowFilter)) dataRows.push({ r, parts });
  }
  const resolved = resolveYears(dataRows.map((d) => d.parts), cfg.startYear);
  // etichetta dell'uscita: le altre celle di testo della riga (es. località, tipo di uscita)
  const labelOf = (r: number) => {
    const parts: string[] = [];
    rows[r].forEach((v, c) => {
      if (c === cfg.dateCol || cfg.listCols.includes(c)) return;
      const t = cellText(v);
      if (t && !looksLikeDate(v)) parts.push(t);
    });
    return parts.slice(0, 3).join(' · ');
  };

  dataRows.forEach((dr, i) => {
    const row = rows[dr.r];
    const label = labelOf(dr.r);
    for (const c of cfg.listCols) {
      if (cfg.layout === 'righe-uscite') {
        const name = cellText(header[c]);
        if (!name || !/\p{L}/u.test(name)) continue;
        const mark = classifyMark(row[c]);
        if (!mark) continue;
        for (const date of resolved[i]) out.push({ rawName: name, date, mark, cellValue: cellText(row[c]), label });
      } else {
        for (const name of splitNames(row[c])) {
          const mark: Mark = /\?|\bforse\b/i.test(name) ? 'forse' : 'si';
          const clean = name.replace(/\?+|\bforse\b/gi, '').trim();
          if (!clean) continue;
          for (const date of resolved[i]) out.push({ rawName: clean, date, mark, cellValue: cellText(row[c]), label });
        }
      }
    }
  });
  return out;
}
