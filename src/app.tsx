import { useEffect, useMemo, useState } from 'preact/hooks';
import { readSpreadsheet } from './lib/files';
import { guessMemberMapping, parseMembers, type Member } from './lib/members';
import { extractEntries, guessConfig } from './lib/availability';
import { proposeMatch } from './lib/matching';
import { normalize } from './lib/text';
import {
  addAlias, emptyStore, ignoreAlias, localBackend, removeAlias, unignoreAlias, type AliasStore,
} from './lib/aliasStore';
import { effective, type AvailSource, type Decision, type MembersSource, type NameGroup, type SourcedEntry } from './state';
import { MembersStep } from './ui/MembersStep';
import { AvailabilityStep } from './ui/AvailabilityStep';
import { ReviewStep } from './ui/ReviewStep';
import { ResultsStep } from './ui/ResultsStep';
import { ArchivePanel } from './ui/ArchivePanel';

const backend = localBackend;

export function App() {
  const [step, setStep] = useState(1);
  const [store, setStoreState] = useState<AliasStore>(emptyStore());
  const [membersSrc, setMembersSrc] = useState<MembersSource | null>(null);
  const [sources, setSources] = useState<AvailSource[]>([]);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { backend.load().then(setStoreState); }, []);
  const setStore = (s: AliasStore) => { setStoreState(s); void backend.save(s); };

  const members: Member[] = useMemo(() => {
    if (!membersSrc) return [];
    return parseMembers(membersSrc.sheets[membersSrc.sheetIdx].rows, membersSrc.mapping);
  }, [membersSrc]);
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const entries: SourcedEntry[] = useMemo(
    () =>
      sources
        .filter((s) => s.enabled)
        .flatMap((s) => extractEntries(s.rows, s.cfg).map((e) => ({ ...e, sourceId: s.id, key: normalize(e.rawName) })))
        .filter((e) => e.key),
    [sources],
  );

  const groups: NameGroup[] = useMemo(() => {
    const map = new Map<string, { variants: Set<string>; sources: Set<string>; count: number }>();
    for (const e of entries) {
      const g = map.get(e.key) ?? { variants: new Set(), sources: new Set(), count: 0 };
      g.variants.add(e.rawName);
      g.sources.add(e.sourceId);
      if (e.mark !== 'no') g.count++;
      map.set(e.key, g);
    }
    return [...map.entries()]
      .map(([key, g]) => ({
        key,
        variants: [...g.variants],
        sources: [...g.sources],
        count: g.count,
        proposal: proposeMatch(key, members, store),
      }))
      .sort((a, b) => a.key.localeCompare(b.key));
  }, [entries, members, store]);

  // --- azioni sugli abbinamenti ---
  const assign = (key: string, memberId: string | null) => {
    const prev = decisions[key] ?? (groups.find((g) => g.key === key) ? effective(groups.find((g) => g.key === key)!, undefined) : undefined);
    let s = store;
    // se era già confermato su un'altra persona, è una correzione: sposta l'alias
    if (prev?.confirmed && prev.memberId && prev.memberId !== memberId) s = removeAlias(s, prev.memberId, key);
    if (memberId) {
      const m = memberById.get(memberId);
      s = addAlias(s, memberId, m ? `${m.display}${m.socioId ? ` (${m.socioId})` : ''}` : memberId, key);
    } else {
      s = ignoreAlias(s, key);
    }
    setStore(s);
    setDecisions({ ...decisions, [key]: { memberId, confirmed: true } });
  };
  const confirmMany = (pairs: [string, string][]) => {
    let s = store;
    const d = { ...decisions };
    for (const [key, memberId] of pairs) {
      const m = memberById.get(memberId);
      s = addAlias(s, memberId, m ? `${m.display}${m.socioId ? ` (${m.socioId})` : ''}` : memberId, key);
      d[key] = { memberId, confirmed: true };
    }
    setStore(s);
    setDecisions(d);
  };
  const reopen = (key: string) => {
    const g = groups.find((x) => x.key === key);
    const cur = g ? effective(g, decisions[key]) : undefined;
    let s = store;
    if (cur?.confirmed) s = cur.memberId ? removeAlias(s, cur.memberId, key) : unignoreAlias(s, key);
    setStore(s);
    setDecisions({ ...decisions, [key]: { memberId: cur?.memberId ?? null, confirmed: false } });
  };

  // --- caricamento file ---
  const loadMembers = async (file: File) => {
    setError(null);
    try {
      const sheets = await readSpreadsheet(file);
      let idx = 0, bestScore = -1, mapping = guessMemberMapping(sheets[0].rows);
      sheets.forEach((sh, i) => {
        const mp = guessMemberMapping(sh.rows);
        const sc = Object.keys(mp.cols).length;
        if (sc > bestScore) { bestScore = sc; idx = i; mapping = mp; }
      });
      setMembersSrc({ fileName: file.name, sheets, sheetIdx: idx, mapping });
      setDecisions({});
    } catch (e) {
      setError(`${file.name}: ${(e as Error).message}`);
    }
  };

  const loadAvailability = async (files: File[]) => {
    setError(null);
    const year = new Date().getFullYear();
    const added: AvailSource[] = [];
    for (const file of files) {
      try {
        const sheets = await readSpreadsheet(file);
        sheets.forEach((sh, i) => {
          if (!sh.rows.length) return;
          const cfg = guessConfig(sh.rows, year);
          const n = extractEntries(sh.rows, cfg).length;
          const base = file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
          added.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${i}`,
            fileName: file.name,
            sheetName: sh.sheet,
            multiSheet: sheets.length > 1,
            rows: sh.rows,
            cfg,
            enabled: n > 0,
            label: sheets.length > 1 ? `${base} · ${sh.sheet}` : base,
          });
        });
      } catch (e) {
        setError(`${file.name}: ${(e as Error).message}`);
      }
    }
    setSources((s) => [...s, ...added]);
  };

  const pending = groups.filter((g) => !effective(g, decisions[g.key]).confirmed).length;
  const steps = [
    { n: 1, title: 'Soci', sub: members.length ? `${members.length} istruttori` : 'export dal sito CAI' },
    { n: 2, title: 'Disponibilità', sub: sources.length ? `${sources.filter((s) => s.enabled).length} fogli · ${groups.length} nomi` : 'fogli delle uscite' },
    { n: 3, title: 'Abbinamenti', sub: groups.length ? (pending ? `${pending} da rivedere` : 'tutto confermato') : '—' },
    { n: 4, title: 'Rinnovi', sub: 'chi deve ancora rinnovare' },
  ];

  return (
    <div class="app">
      <header class="top">
        <div class="brand">
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M2 27 L12 11 L17 18 L21 13 L30 27 Z" fill="currentColor" /><path d="M12 11 L14.5 15 L12.6 14 L10.4 14.8 Z" fill="#fff" opacity=".85" /></svg>
          <div>
            <h1>Disponibilità &amp; rinnovi</h1>
            <p>I file restano sul tuo computer: niente viene caricato in rete.</p>
          </div>
        </div>
        <button class="ghost" onClick={() => setArchiveOpen(true)}>
          Abbinamenti salvati <span class="pill">{Object.values(store.members).reduce((n, m) => n + m.aliases.length, 0)}</span>
        </button>
      </header>

      <nav class="steps">
        {steps.map((s) => (
          <button key={s.n} class={`step ${step === s.n ? 'active' : ''}`} onClick={() => setStep(s.n)}>
            <span class="num">{s.n}</span>
            <span class="txt"><b>{s.title}</b><small>{s.sub}</small></span>
          </button>
        ))}
      </nav>

      {error && <div class="alert error" role="alert">{error}<button class="link" onClick={() => setError(null)}>chiudi</button></div>}

      <main>
        {step === 1 && <MembersStep src={membersSrc} setSrc={setMembersSrc} members={members} onFile={loadMembers} next={() => setStep(2)} />}
        {step === 2 && <AvailabilityStep sources={sources} setSources={setSources} onFiles={loadAvailability} next={() => setStep(3)} />}
        {step === 3 && (
          <ReviewStep
            groups={groups} members={members} memberById={memberById} decisions={decisions} sources={sources}
            assign={assign} confirmMany={confirmMany} reopen={reopen} next={() => setStep(4)}
            goto={setStep}
          />
        )}
        {step === 4 && (
          <ResultsStep
            entries={entries} groups={groups} decisions={decisions} memberById={memberById} sources={sources}
            gotoReview={() => setStep(3)} hasMembers={members.length > 0}
          />
        )}
      </main>

      {archiveOpen && <ArchivePanel store={store} setStore={setStore} onClose={() => setArchiveOpen(false)} />}
    </div>
  );
}
