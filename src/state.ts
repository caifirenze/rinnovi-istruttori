import type { LoadedSheet } from './lib/files';
import type { MemberMapping } from './lib/members';
import type { SheetConfig, Entry } from './lib/availability';
import type { Proposal } from './lib/matching';

export interface MembersSource {
  fileName: string;
  sheets: LoadedSheet[];
  sheetIdx: number;
  mapping: MemberMapping;
}

export interface AvailSource {
  id: string;
  fileName: string;
  sheetName: string;
  multiSheet: boolean;
  rows: LoadedSheet['rows'];
  cfg: SheetConfig;
  enabled: boolean;
  label: string; // nome del corso mostrato nei risultati
}

export interface SourcedEntry extends Entry {
  sourceId: string;
  key: string; // nome normalizzato
}

/** Decisione presa in questa sessione su un nome scritto a mano. */
export interface Decision {
  memberId: string | null; // null = non è un istruttore / ignora
  confirmed: boolean;
}

export interface NameGroup {
  key: string;
  variants: string[];
  sources: string[]; // id delle fonti
  count: number;
  proposal: Proposal;
}

/** Abbinamento effettivo: decisione esplicita oppure proposta automatica. */
export function effective(g: NameGroup, d: Decision | undefined): Decision & { auto: boolean } {
  if (d) return { ...d, auto: false };
  const p = g.proposal;
  switch (p.status) {
    case 'memoria':
    case 'sicuro':
      return { memberId: p.candidates[0].memberId, confirmed: true, auto: true };
    case 'ignorato':
      return { memberId: null, confirmed: true, auto: true };
    case 'probabile':
      return { memberId: p.candidates[0].memberId, confirmed: false, auto: true };
    default:
      return { memberId: null, confirmed: false, auto: true };
  }
}
