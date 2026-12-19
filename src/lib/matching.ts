import type { Member } from './members';
import type { AliasStore } from './aliasStore';
import { jaroWinkler, normalize } from './text';

export interface Candidate {
  memberId: string;
  score: number; // 0..100
  reason: string;
}

export type MatchStatus = 'memoria' | 'sicuro' | 'probabile' | 'ambiguo' | 'nessuno' | 'ignorato';

export interface Proposal {
  key: string; // nome normalizzato
  status: MatchStatus;
  candidates: Candidate[]; // ordinati per punteggio
  note?: string;
}

type TM = 'exact' | 'initial' | 'prefix' | 'fuzzy' | null;

function tokMatch(a: string, t: string): TM {
  if (a === t) return 'exact';
  if (a.length === 1) return t[0] === a ? 'initial' : null;
  if (a.length >= 2 && t.length > a.length && t.startsWith(a)) return 'prefix';
  if (a.length >= 4 && t.length >= 4 && jaroWinkler(a, t) >= 0.9) return 'fuzzy';
  return null;
}

const RANK: Record<Exclude<TM, null>, number> = { exact: 4, fuzzy: 3, prefix: 2, initial: 1 };

function best(a: string, ts: string[]): TM {
  let b: TM = null;
  for (const t of ts) {
    const m = tokMatch(a, t);
    if (m && (!b || RANK[m] > RANK[b])) b = m;
  }
  return b;
}

/** Punteggio di somiglianza fra un nome scritto a mano e un socio. */
export function scoreMember(alias: string, m: Member): Candidate | null {
  const A = normalize(alias).split(' ').filter((t) => t && !/^\d+$/.test(t));
  if (!A.length) return null;
  const N = m.nameTokens;
  const S = m.surnameTokens;
  const fullN = N.join('');
  const fullS = S.join('');

  // assegna ogni token dell'alias a nome o cognome (il miglior abbinamento)
  let nHits: TM[] = [];
  let sHits: TM[] = [];
  let unmatched = 0;
  for (const a of A) {
    let bn = best(a, N);
    let bs = best(a, S);
    // cognomi composti scritti attaccati ("deluca") o nomi doppi ("mariachiara")
    if (!bs && S.length > 1) bs = tokMatch(a, fullS);
    if (!bn && N.length > 1) bn = tokMatch(a, fullN);
    if (!bn && !bs) { unmatched++; continue; }
    let toName: boolean;
    if (!bs) toName = true;
    else if (!bn) toName = false;
    else if (RANK[bn] !== RANK[bs]) toName = RANK[bn] > RANK[bs];
    else toName = !(nHits.length && !sHits.length); // a pari merito, riempi la parte ancora vuota
    if (toName) nHits.push(bn); else sHits.push(bs);
  }

  let score = 0;
  let reason = '';
  const allExact = (h: TM[]) => h.length > 0 && h.every((x) => x === 'exact');
  const has = (h: TM[]) => h.length > 0;
  if (has(nHits) && has(sHits)) {
    if (allExact(nHits) && allExact(sHits)) { score = 100; reason = 'nome e cognome'; }
    else if (allExact(nHits)) { score = 90; reason = 'nome + iniziale/parte del cognome'; }
    else if (allExact(sHits)) { score = 88; reason = 'cognome + iniziale/parte del nome'; }
    else { score = 75; reason = 'nome e cognome simili'; }
  } else if (has(sHits)) {
    if (allExact(sHits)) { score = 78; reason = 'solo cognome'; }
    else if (sHits.includes('fuzzy')) { score = 62; reason = 'cognome simile (errore di battitura?)'; }
    else if (sHits.includes('prefix')) { score = 52; reason = 'inizio del cognome'; }
    else { score = 0; }
  } else if (has(nHits)) {
    if (allExact(nHits)) { score = 62; reason = 'solo nome'; }
    else if (nHits.includes('prefix')) { score = 55; reason = 'abbreviazione del nome'; }
    else if (nHits.includes('fuzzy')) { score = 50; reason = 'nome simile'; }
    else { score = 0; }
  }
  if (score && unmatched) { score -= 25 * unmatched; reason += ` (${unmatched} parola non riconosciuta)`; }

  // iniziali ("ln") o nome+cognome scritti attaccati ("leoneri")
  if (score < 45 && A.length === 1) {
    const a = A[0];
    const initials = (N[0]?.[0] ?? '') + (S[0]?.[0] ?? '');
    if (a.length === 2 && (a === initials || a === initials.split('').reverse().join(''))) {
      score = 40; reason = 'iniziali';
    } else if (a.length >= 5) {
      const j = Math.max(jaroWinkler(a, fullN + fullS), jaroWinkler(a, fullS + fullN));
      if (j >= 0.88) { score = 45; reason = 'scritto attaccato / simile'; }
    }
  }
  return score > 0 ? { memberId: m.id, score, reason } : null;
}

export function proposeMatch(key: string, members: Member[], store: AliasStore): Proposal {
  if (store.ignored.includes(key)) return { key, status: 'ignorato', candidates: [] };

  const saved = members.filter((m) => store.members[m.id]?.aliases.includes(key));
  const scored = members
    .map((m) => scoreMember(key, m))
    .filter((c): c is Candidate => !!c)
    .sort((a, b) => b.score - a.score);

  if (saved.length === 1) {
    const rest = scored.filter((c) => c.memberId !== saved[0].id);
    const own = scored.find((c) => c.memberId === saved[0].id)?.score ?? 0;
    const rival = rest.find((c) => c.score >= 40 && c.score >= own - 10);
    if (rival) {
      // salvato, ma il nome di per sé va bene anche per un'altra persona (es. "Irene B"): si ricontrolla
      const other = members.find((m) => m.id === rival.memberId);
      return {
        key, status: 'probabile',
        candidates: [{ memberId: saved[0].id, score: 90, reason: `salvato, ma potrebbe essere anche ${other?.display ?? 'un altro'}` }, ...rest.slice(0, 3)],
      };
    }
    return { key, status: 'memoria', candidates: [{ memberId: saved[0].id, score: 100, reason: 'abbinamento salvato' }, ...rest.slice(0, 3)] };
  }
  if (saved.length > 1) {
    // alias "bruciato": salvato per più persone → decide l'utente
    const cands = saved.map((m) => ({ memberId: m.id, score: 100, reason: 'salvato anche per altri' }));
    return { key, status: 'ambiguo', candidates: cands, note: 'Questo nome è stato abbinato in passato a persone diverse' };
  }

  const top = scored[0];
  if (!top) return { key, status: 'nessuno', candidates: [] };
  const rivals = scored.filter((c) => c !== top && c.score >= top.score - 10);
  const cands = scored.slice(0, 5);
  if (rivals.length && top.score >= 40) return { key, status: 'ambiguo', candidates: cands };
  if (top.score >= 88) return { key, status: 'sicuro', candidates: cands };
  if (top.score >= 40) return { key, status: 'probabile', candidates: cands };
  return { key, status: 'nessuno', candidates: cands };
}
