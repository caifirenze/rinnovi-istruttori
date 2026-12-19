export interface DateParts {
  y: number | null;
  m: number;
  d: number;
}

const MONTHS: Record<string, number> = {
  gen: 1, gennaio: 1, feb: 2, febbraio: 2, mar: 3, marzo: 3, apr: 4, aprile: 4,
  mag: 5, maggio: 5, giu: 6, giugno: 6, lug: 7, luglio: 7, ago: 8, agosto: 8,
  set: 9, sett: 9, settembre: 9, ott: 10, ottobre: 10, nov: 11, novembre: 11,
  dic: 12, dicembre: 12,
};
const MONTH_RE = '(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|gen|feb|mar|apr|mag|giu|lug|ago|sett|set|ott|nov|dic)';

function year(s: string | undefined): number | null {
  if (!s) return null;
  const n = parseInt(s, 10);
  return s.length <= 2 ? 2000 + n : n;
}

function valid(p: DateParts): boolean {
  return p.m >= 1 && p.m <= 12 && p.d >= 1 && p.d <= 31 && (p.y === null || (p.y >= 2000 && p.y <= 2100));
}

/**
 * Estrae una o più date da una cella (oggetto Date, numero seriale Excel o testo).
 * Il testo può contenere altro, es. "Sab 12/01 - Pania", "11-12 gen", "12 gennaio 2027".
 * Restituisce [] se non trova date.
 */
export function parseDateCell(v: unknown): DateParts[] {
  if (v instanceof Date && !isNaN(v.getTime())) {
    // read-excel-file restituisce le date come mezzanotte UTC
    return [{ y: v.getUTCFullYear(), m: v.getUTCMonth() + 1, d: v.getUTCDate() }];
  }
  if (typeof v === 'number') {
    // numero seriale Excel plausibile (2017-2050)
    if (Number.isInteger(v) && v > 42700 && v < 55200) {
      const dt = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
      return [{ y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() }];
    }
    return [];
  }
  if (typeof v !== 'string') return [];
  const s = v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let m: RegExpMatchArray | null;

  // ISO 2027-01-12
  if ((m = s.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/))) {
    const p = { y: +m[1], m: +m[2], d: +m[3] };
    return valid(p) ? [p] : [];
  }
  // 12/01/2027, 12-01-27, 12.01.2027
  if ((m = s.match(/\b(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})\b/))) {
    const p = { y: year(m[4]), m: +m[3], d: +m[1] };
    return valid(p) ? [p] : [];
  }
  // intervallo 11-12/01(/2027) oppure 11 e 12/01
  if ((m = s.match(/\b(\d{1,2})\s*(?:-|–|\be\b|&|\+)\s*(\d{1,2})\s*\/\s*(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/))) {
    const y = year(m[4]);
    const ps = [{ y, m: +m[3], d: +m[1] }, { y, m: +m[3], d: +m[2] }];
    return ps.every(valid) ? ps : [];
  }
  // 12/01 (senza anno)
  if ((m = s.match(/\b(\d{1,2})\/(\d{1,2})\b/))) {
    const p = { y: null, m: +m[2], d: +m[1] };
    return valid(p) ? [p] : [];
  }
  // 11-12 gen(naio) (2027)
  if ((m = s.match(new RegExp(`\\b(\\d{1,2})\\s*(?:-|–|\\be\\b|&|\\+)\\s*(\\d{1,2})\\s*${MONTH_RE}\\.?(?:\\s+(\\d{4}))?`)))) {
    const y = year(m[4]);
    const ps = [{ y, m: MONTHS[m[3]], d: +m[1] }, { y, m: MONTHS[m[3]], d: +m[2] }];
    return ps.every(valid) ? ps : [];
  }
  // 12 gen(naio) (2027)
  if ((m = s.match(new RegExp(`\\b(\\d{1,2})\\s*${MONTH_RE}\\.?(?:\\s+(\\d{4}|'?\\d{2}\\b))?`)))) {
    const p = { y: year(m[3]?.replace("'", '')), m: MONTHS[m[2]], d: +m[1] };
    return valid(p) ? [p] : [];
  }
  // 12.01 (solo col punto, per ultimo: potrebbe essere un orario)
  if ((m = s.match(/\b(\d{1,2})\.(\d{1,2})\b/)) && !/\bore\b|\bh\b/.test(s)) {
    const p = { y: null, m: +m[2], d: +m[1] };
    return valid(p) ? [p] : [];
  }
  return [];
}

export function looksLikeDate(v: unknown): boolean {
  return parseDateCell(v).length > 0;
}

/**
 * Assegna l'anno alle date che non ce l'hanno, seguendo l'ordine in cui compaiono:
 * si parte da `startYear` e si passa all'anno successivo quando il mese "torna indietro"
 * (es. da dicembre a gennaio). Le date con anno esplicito aggiornano l'anno corrente.
 */
export function resolveYears(seq: DateParts[][], startYear: number): string[][] {
  let cur = startYear;
  let prevMonth: number | null = null;
  return seq.map((parts) =>
    parts.map((p) => {
      if (p.y !== null) {
        cur = p.y;
      } else if (prevMonth !== null && p.m < prevMonth - 2) {
        cur += 1;
      }
      prevMonth = p.m;
      return iso(p.y ?? cur, p.m, p.d);
    }),
  );
}

export function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const WD = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
const MN = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
export function formatIt(isoDate: string, withWeekday = true): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${withWeekday ? WD[wd] + ' ' : ''}${d} ${MN[m - 1]} ${y}`;
}
