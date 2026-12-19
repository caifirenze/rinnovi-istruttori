import { describe, it, expect } from 'vitest';
import { parseDateCell, resolveYears } from '../src/lib/dates';
import { proposeMatch, scoreMember } from '../src/lib/matching';
import { parseMembers, guessMemberMapping } from '../src/lib/members';
import { addAlias, emptyStore } from '../src/lib/aliasStore';
import { guessConfig, extractEntries, splitNames, classifyMark } from '../src/lib/availability';
import { renewalStatus } from '../src/lib/renewal';
import { normalize } from '../src/lib/text';

const grid = [
  ['Elenco soci'],
  ['Cognome', 'Nome', 'Codice fiscale', 'Codice socio', 'Ultimo anno rinnovo'],
  ['NERI', 'TOMMASO', 'NRILRD80A01D612X', '1001', 2026],
  ['PIERI', 'EDOARDO', 'PRILSS85A01D612X', '1002', 2027],
  ['BARTOLI', 'IRENE', 'BRTSRA90A41D612X', '1003', '2025'],
  ['BIANCHI', 'IRENE', 'BNCSRA91A41D612X', '1006', '2026'],
  ['DE LUCA', 'MARIA CHIARA', 'DLCMCH88A41D612X', '1004', 2027],
  ['ROSSI', 'MARCO', 'RSSMRC70A01D612X', '1005', 2026],
] as any;

describe('soci', () => {
  const map = guessMemberMapping(grid);
  const ms = parseMembers(grid, map);
  it('trova le colonne', () => {
    expect(map.headerRow).toBe(1);
    expect(map.cols).toMatchObject({ cognome: 0, nome: 1, cf: 2, id: 3, anno: 4 });
    expect(ms).toHaveLength(6);
    expect(ms[0]).toMatchObject({ id: '1001', display: 'Tommaso Neri', lastYear: 2026 });
    expect(ms[4].display).toBe('Maria Chiara De Luca');
  });
  const p = (a: string, s = emptyStore()) => proposeMatch(normalize(a), ms, s);
  it('match', () => {
    expect(p('Tommaso Neri').status).toBe('sicuro');
    expect(p('neri tommaso').status).toBe('sicuro');
    expect(p('Tom').status).toBe('probabile');
    expect(p('Tom').candidates[0].memberId).toBe('1001');
    expect(p('Neri').status).toBe('probabile');
    expect(p('Irene B.').status).toBe('ambiguo');
    expect(p('Irene Ba').candidates[0].memberId).toBe('1003');
    expect(p('Irene Ba').status).toBe('sicuro');
    expect(p('Bartoli I.').status).toBe('sicuro');
    expect(p('Marco').status).toBe('probabile');
    expect(p('Bartolli').candidates[0].memberId).toBe('1003');
    expect(p('Maria De Luca').candidates[0].memberId).toBe('1004');
    expect(p('Chiara').candidates[0].memberId).toBe('1004');
    expect(p('lupo').status).toBe('nessuno');
    expect(p('Totale').status).toBe('nessuno');
  });
  it('memoria e alias bruciato', () => {
    let s = addAlias(emptyStore(), '1002', 'x', 'lupo');
    expect(p('Lupo', s).status).toBe('memoria');
    s = addAlias(s, '1005', 'y', 'lupo');
    expect(p('Lupo', s).status).toBe('ambiguo');
  });
  it('debug punteggi', () => {
    for (const a of ['Irene B', 'Tom', 'Edo', 'Neri', 'Bartolli', 'Chiara']) {
      console.log(a, ms.map((m) => scoreMember(a, m)).filter(Boolean).map((c) => `${c!.memberId}:${c!.score}`).join(' '));
    }
  });
});

describe('date', () => {
  it('parsing', () => {
    expect(parseDateCell('Sab 12/01 - Pania')).toEqual([{ y: null, m: 1, d: 12 }]);
    expect(parseDateCell('12/01/2027')).toEqual([{ y: 2027, m: 1, d: 12 }]);
    expect(parseDateCell('11-12/01')).toHaveLength(2);
    expect(parseDateCell('dom 18 gennaio 2027')).toEqual([{ y: 2027, m: 1, d: 18 }]);
    expect(parseDateCell('24-25 ott')).toHaveLength(2);
    expect(parseDateCell(new Date(Date.UTC(2027, 0, 12)))).toEqual([{ y: 2027, m: 1, d: 12 }]);
    expect(parseDateCell('Tom')).toEqual([]);
    expect(parseDateCell('x')).toEqual([]);
    expect(parseDateCell('ore 8.30')).toEqual([]);
  });
  it('anni', () => {
    const r = resolveYears([[{ y: null, m: 11, d: 10 }], [{ y: null, m: 12, d: 7 }], [{ y: null, m: 1, d: 12 }]], 2026);
    expect(r.flat()).toEqual(['2026-11-10', '2026-12-07', '2027-01-12']);
  });
});

describe('disponibilità', () => {
  it('righe-istruttori', () => {
    const g = [
      ['Corso A1 2027'],
      ['Istruttore', 'sab 10/01', 'dom 11/01', '24/01 Pania', 'Note'],
      ['Tom', 'x', null, 'forse', ''],
      ['Irene B.', 'no', 'sì', 'x', 'ciao'],
    ] as any;
    const cfg = guessConfig(g, 2027);
    expect(cfg.layout).toBe('righe-istruttori');
    expect(cfg.headerRow).toBe(1);
    const e = extractEntries(g, cfg);
    expect(e.map((x) => `${x.rawName}|${x.date}|${x.mark}`)).toEqual([
      'Tom|2027-01-10|si', 'Tom|2027-01-24|forse', 'Irene B.|2027-01-10|no', 'Irene B.|2027-01-11|si', 'Irene B.|2027-01-24|si',
    ]);
  });
  it('righe-uscite', () => {
    const g = [
      ['Data', 'Località', 'Tom', 'Lupo', 'Irene B'],
      ['10/01/2027', 'Pania', 'x', '', 'x'],
      ['24/01/2027', 'Apuane', '', 'x', '?'],
    ] as any;
    const cfg = guessConfig(g, 2027);
    expect(cfg.layout).toBe('righe-uscite');
    expect(cfg.listCols).toEqual([2, 3, 4]);
    const e = extractEntries(g, cfg);
    expect(e).toHaveLength(4);
    expect(e[0]).toMatchObject({ rawName: 'Tom', date: '2027-01-10', label: 'Pania' });
  });
  it('elenco', () => {
    const g = [
      ['Data', 'Uscita', 'Istruttori'],
      ['10/01/2027', 'Pania', 'Tom, Irene B. e lupo'],
      ['24/01/2027', 'Apuane', 'Neri; Marco?'],
    ] as any;
    const cfg = guessConfig(g, 2027);
    expect(cfg.layout).toBe('elenco');
    expect(cfg.listCols).toEqual([2]);
    const e = extractEntries(g, cfg);
    expect(e.map((x) => x.rawName)).toEqual(['Tom', 'Irene B.', 'lupo', 'Neri', 'Marco']);
    expect(e[4].mark).toBe('forse');
  });
  it('varie', () => {
    expect(splitNames('Tom / Irene B + Marco')).toEqual(['Tom', 'Irene B', 'Marco']);
    expect(classifyMark('-')).toBe('no');
    expect(classifyMark('OK')).toBe('si');
    expect(classifyMark('?')).toBe('forse');
  });
});

describe('rinnovo', () => {
  it('stati: per uscite del 2027 serve il rinnovo 2027', () => {
    expect(renewalStatus(2027, '2027-01-10')).toBe('ok');
    expect(renewalStatus(2028, '2027-06-10')).toBe('ok');
    expect(renewalStatus(2026, '2027-01-10')).toBe('scaduto');
    expect(renewalStatus(2026, '2026-12-20')).toBe('ok');
    expect(renewalStatus(null, '2027-01-10')).toBe('sconosciuto');
  });
});

describe('alias salvato ma ambiguo', () => {
  it('irene b salvato su Bartoli va ricontrollato perché esiste Irene Bianchi', async () => {
    const { parseMembers, guessMemberMapping } = await import('../src/lib/members');
    const g = [['Cognome', 'Nome', 'Codice socio', 'Anno'], ['BARTOLI', 'IRENE', '1', 2025], ['BIANCHI', 'IRENE', '2', 2026], ['NERI', 'TOMMASO', '3', 2026]] as any;
    const ms = parseMembers(g, guessMemberMapping(g));
    const s = addAlias(addAlias(emptyStore(), '1', 'x', 'irene b'), '3', 'y', 'tom');
    expect(proposeMatch('irene b', ms, s).status).toBe('probabile');
    expect(proposeMatch('irene b', ms, s).candidates[0].memberId).toBe('1');
    expect(proposeMatch('tom', ms, s).status).toBe('memoria');
  });
});

describe('filtro righe e colonne', () => {
  it('stesso foglio, due corsi', () => {
    const g = [
      ['Uscita', 'Data', 'Corso', 'Tom', 'Irene B.'],
      ['Palestra', '16/01/2027', 'AL1', 'x', null],
      ['Candalla', '17/01/2027', 'Arrampicata', null, 'x'],
      ['Pania', '30/01/2027', 'AL1', 'x', 'x'],
    ] as any;
    const cfg = guessConfig(g, 2027);
    expect(cfg.layout).toBe('righe-uscite');
    expect(cfg.dateCol).toBe(1);
    expect(cfg.listCols).toEqual([3, 4]);
    const al1 = extractEntries(g, { ...cfg, rowFilter: { col: 2, values: ['AL1'] } });
    expect(al1.map((e) => `${e.rawName}|${e.date}`)).toEqual(['Tom|2027-01-16', 'Tom|2027-01-30', 'Irene B.|2027-01-30']);
    expect(al1[0].label).toBe('Palestra · AL1');
  });
  it('solo alcune uscite', () => {
    const g = [['Nome', '10/01/2027', '24/01/2027', '07/02/2027'], ['Tom', 'x', 'x', 'x']] as any;
    const cfg = guessConfig(g, 2027);
    expect(extractEntries(g, { ...cfg, dateCols: [1, 3] }).map((e) => e.date)).toEqual(['2027-01-10', '2027-02-07']);
  });
});

describe('omonimi e dati del socio', () => {
  it('segna gli omonimi e tiene tutti i dati della riga', async () => {
    const { parseMembers, guessMemberMapping, memberHint } = await import('../src/lib/members');
    const g = [
      ['Codice socio', 'Cognome', 'Nome', 'Data di nascita', 'Qualifica', 'Anno ultimo rinnovo'],
      ['10', 'ROSSI', 'MARCO', new Date(Date.UTC(1970, 0, 5)), 'INA', 2027],
      ['11', 'ROSSI', 'MARCO', new Date(Date.UTC(1992, 6, 20)), 'Sezionale', 2025],
      ['12', 'NERI', 'TOMMASO', null, null, 2026],
    ] as any;
    const ms = parseMembers(g, guessMemberMapping(g));
    expect(ms.map((m) => m.homonym)).toEqual([true, true, false]);
    expect(ms[1].details).toContainEqual({ label: 'Data di nascita', value: '20/07/1992' });
    expect(memberHint(ms[0])).toBe('ID 10 · INA · nato/a 05/01/1970');
    expect(ms[0].lastYear).toBe(2027);
    expect(ms[1].qualifica).toBe('Sezionale');
    const senza = parseMembers(g, { ...guessMemberMapping(g), cols: { ...guessMemberMapping(g).cols, qualifica: undefined } });
    expect(memberHint(senza[0])).toBe('ID 10 · nato/a 05/01/1970');
    expect(proposeMatch('marco rossi', ms, emptyStore()).status).toBe('ambiguo');
  });
});
