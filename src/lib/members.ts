import type { Grid } from './files';
import { cellText, normalize, tokens } from './text';
import { rowPasses, type RowFilter } from './availability';

export interface Member {
  id: string;
  nome: string;
  cognome: string;
  display: string; // "Tommaso Neri"
  cf: string;
  qualifica: string;
  email: string;
  socioId: string;
  lastYear: number | null;
  nameTokens: string[];
  surnameTokens: string[];
  /** tutte le celle non vuote della riga dell'export, con l'intestazione della colonna */
  details: { label: string; value: string }[];
  /** c'è un altro socio con lo stesso nome e cognome */
  homonym: boolean;
}

export type MemberField = 'cognome' | 'nome' | 'nominativo' | 'cf' | 'id' | 'qualifica' | 'email' | 'anno';

export interface MemberMapping {
  headerRow: number;
  cols: Partial<Record<MemberField, number>>;
  /** se si usa la colonna "nominativo": ordine delle parole */
  nominativoOrder: 'cognome-nome' | 'nome-cognome';
  rowFilter?: RowFilter | null;
}

export const FIELD_LABELS: Record<MemberField, string> = {
  cognome: 'Cognome',
  nome: 'Nome',
  nominativo: 'Nominativo (nome e cognome insieme)',
  cf: 'Codice fiscale',
  id: 'ID socio / n. tessera',
  qualifica: 'Qualifica',
  email: 'Email (per contattarli)',
  anno: 'Anno ultimo rinnovo',
};

const PATTERNS: Record<MemberField, RegExp> = {
  cognome: /^cognome$|^cognome socio$/,
  nome: /^nome$|^nome socio$|^nome proprio$/,
  nominativo: /nominativo|cognome e nome|nome e cognome|cognome nome|nome cognome/,
  cf: /codice fiscale|^cf$|^c f$|cod fisc/,
  id: /tessera|id socio|codice socio|^id$|matricola|n socio|numero socio|^socio n|codice cai|cod socio/,
  qualifica: /qualific|^titolo|titolo istrut/,
  email: /mail|posta elettronica|^pec$/,
  anno: /rinnov|ultimo anno|anno.*(iscriz|tesser|associat|quota|bollino)|^quota|bollino|ultima quota|anno ultimo/,
};

export function guessMemberMapping(rows: Grid): MemberMapping {
  let best: MemberMapping = { headerRow: 0, cols: {}, nominativoOrder: 'cognome-nome' };
  let bestScore = -1;
  for (let r = 0; r < Math.min(rows.length, 25); r++) {
    const cols: MemberMapping['cols'] = {};
    rows[r].forEach((c, i) => {
      const n = normalize(c);
      if (!n) return;
      for (const f of Object.keys(PATTERNS) as MemberField[]) {
        if (cols[f] === undefined && PATTERNS[f].test(n)) {
          // "nome e cognome" non deve finire in "nome"
          if (f === 'nome' && PATTERNS.nominativo.test(n)) continue;
          cols[f] = i;
          break;
        }
      }
    });
    const score = Object.keys(cols).length;
    if (score > bestScore) {
      bestScore = score;
      best = { headerRow: r, cols, nominativoOrder: 'cognome-nome' };
    }
  }
  if (best.cols.cognome !== undefined && best.cols.nome !== undefined) delete best.cols.nominativo;
  return best;
}

export function parseYear(v: unknown): number | null {
  if (v instanceof Date) return v.getUTCFullYear();
  if (typeof v === 'number' && v >= 2000 && v <= 2100) return v;
  const years = (cellText(v).match(/\b(20\d{2})\b/g) ?? []).map(Number);
  return years.length ? Math.max(...years) : null;
}

const PARTICLES = new Set(['de', 'del', 'della', 'dei', 'degli', 'di', 'da', 'dal', 'dalla', 'lo', 'la', 'le', 'li', 'van', 'von', 'mc', 'd']);

function title(s: string): string {
  return s
    .toLowerCase()
    .replace(/(^|[\s'’-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
}

export function parseMembers(rows: Grid, map: MemberMapping): Member[] {
  const out: Member[] = [];
  const seen = new Set<string>();
  const get = (r: Grid[number], f: MemberField) => (map.cols[f] === undefined ? '' : cellText(r[map.cols[f]!]));
  for (let r = map.headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!rowPasses(row, map.rowFilter ?? null)) continue;
    let nome = get(row, 'nome');
    let cognome = get(row, 'cognome');
    if ((!nome || !cognome) && map.cols.nominativo !== undefined) {
      const parts = get(row, 'nominativo').split(/\s+/).filter(Boolean);
      if (parts.length >= 2) {
        if (map.nominativoOrder === 'nome-cognome') {
          let k = parts.length - 1;
          while (k > 1 && PARTICLES.has(normalize(parts[k - 1]))) k--;
          nome = parts.slice(0, k).join(' ');
          cognome = parts.slice(k).join(' ');
        } else {
          let k = 1;
          while (k < parts.length - 1 && PARTICLES.has(normalize(parts[k - 1]))) k++;
          cognome = parts.slice(0, k).join(' ');
          nome = parts.slice(k).join(' ');
        }
      }
    }
    if (!nome && !cognome) continue;
    const cf = get(row, 'cf').toUpperCase();
    const socioId = get(row, 'id');
    let id = socioId || cf || normalize(`${cognome} ${nome}`);
    if (seen.has(id)) id = `${id}#${r}`;
    seen.add(id);
    out.push({
      id,
      nome: title(nome),
      cognome: title(cognome),
      display: `${title(nome)} ${title(cognome)}`.trim(),
      cf,
      socioId,
      qualifica: get(row, 'qualifica'),
      email: get(row, 'email').replace(/^mailto:/i, ''),
      lastYear: map.cols.anno === undefined ? null : parseYear(row[map.cols.anno]),
      nameTokens: tokens(nome),
      surnameTokens: tokens(cognome),
      details: rowDetails(rows[map.headerRow] ?? [], row),
      homonym: false,
    });
  }
  // segna gli omonimi (stesso nome e cognome)
  const count = new Map<string, number>();
  for (const m of out) count.set(normalize(m.display), (count.get(normalize(m.display)) ?? 0) + 1);
  for (const m of out) m.homonym = (count.get(normalize(m.display)) ?? 0) > 1;
  return out;
}

function rowDetails(header: Grid[number], row: Grid[number]): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  row.forEach((v, i) => {
    if (v === null || v === undefined || v === '') return;
    const value = v instanceof Date
      ? `${String(v.getUTCDate()).padStart(2, '0')}/${String(v.getUTCMonth() + 1).padStart(2, '0')}/${v.getUTCFullYear()}`
      : cellText(v);
    if (value) out.push({ label: cellText(header[i]) || `Colonna ${i + 1}`, value });
  });
  return out;
}

/** Qualifica (es. IA, INAL, ISA), dalla colonna scelta al passo 1. */
export function memberQualifica(m: Member): string {
  return m.qualifica;
}

/** Testo breve per distinguere due soci: ID socio, qualifica e data di nascita, se ci sono. */
export function memberHint(m: Member): string {
  const parts: string[] = [];
  if (m.socioId) parts.push(`ID ${m.socioId}`);
  const q = memberQualifica(m);
  if (q) parts.push(q);
  const birth = m.details.find((d) => /nascit|nato|nata/i.test(d.label));
  if (birth) parts.push(`nato/a ${birth.value}`);
  else if (m.cf) parts.push(m.cf);
  return parts.join(' · ');
}

export function memberTooltip(m: Member): string {
  return [m.display + (m.homonym ? ' (omonimo)' : ''), ...m.details.map((d) => `${d.label}: ${d.value}`)].join('\n');
}
