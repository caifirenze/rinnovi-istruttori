import { useMemo, useState } from 'preact/hooks';
import { memberHint, memberTooltip, type Member } from '../lib/members';
import { normalize } from '../lib/text';
import { effective, type AvailSource, type Decision, type NameGroup } from '../state';

type Section = 'todo' | 'review' | 'done' | 'ignored';

const SECTION_INFO: Record<Section, { title: string; help: string }> = {
  todo: { title: 'Da abbinare', help: 'Nessun suggerimento sicuro: scegli tu la persona.' },
  review: { title: 'Da confermare', help: 'Abbinamenti proposti in automatico ma non ovvi: controllali.' },
  done: { title: 'Abbinati', help: 'Corrispondenza esatta o abbinamento già salvato in passato.' },
  ignored: { title: 'Non istruttori', help: 'Nomi da non considerare (righe di totali, allievi, note…).' },
};

export function ReviewStep(props: {
  groups: NameGroup[];
  members: Member[];
  memberById: Map<string, Member>;
  decisions: Record<string, Decision>;
  sources: AvailSource[];
  assign: (key: string, memberId: string | null) => void;
  confirmMany: (pairs: [string, string][]) => void;
  reopen: (key: string) => void;
  next: () => void;
  goto: (n: number) => void;
}) {
  const { groups, members, memberById, decisions } = props;
  const [active, setActive] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [openDone, setOpenDone] = useState(false);

  const srcLabel = useMemo(() => new Map(props.sources.map((s) => [s.id, s.label])), [props.sources]);

  const rows = groups.map((g) => ({ g, eff: effective(g, decisions[g.key]) }));
  const sectionOf = (eff: ReturnType<typeof effective>): Section =>
    eff.confirmed ? (eff.memberId ? 'done' : 'ignored') : eff.memberId ? 'review' : 'todo';
  const by: Record<Section, typeof rows> = { todo: [], review: [], done: [], ignored: [] };
  for (const r of rows) by[sectionOf(r.eff)].push(r);

  const used = new Set(rows.filter((r) => r.eff.memberId).map((r) => r.eff.memberId!));
  const q = normalize(search);
  const sortedMembers = useMemo(() => [...members].sort((a, b) => a.cognome.localeCompare(b.cognome) || a.nome.localeCompare(b.nome)), [members]);
  const panelMembers = sortedMembers.filter(
    (m) => (showAll || !used.has(m.id)) && (!q || normalize(`${m.nome} ${m.cognome} ${m.socioId} ${m.cf}`).includes(q)),
  );
  const activeKey = active && rows.some((r) => r.g.key === active && !r.eff.confirmed) ? active : by.todo[0]?.g.key ?? by.review[0]?.g.key ?? null;
  const activeGroup = groups.find((g) => g.key === activeKey);

  if (!members.length) {
    return <section class="card"><h2>Abbinamenti</h2><p>Prima carica l'export dei soci.</p><button class="primary" onClick={() => props.goto(1)}>Vai ai soci</button></section>;
  }
  if (!groups.length) {
    return <section class="card"><h2>Abbinamenti</h2><p>Prima carica almeno un foglio delle disponibilità.</p><button class="primary" onClick={() => props.goto(2)}>Vai alle disponibilità</button></section>;
  }

  const renderRow = ({ g, eff }: (typeof rows)[number]) => {
    const isActive = g.key === activeKey;
    const m = eff.memberId ? memberById.get(eff.memberId) : undefined;
    const cand = g.proposal.candidates;
    const top = cand[0];
    const suggested = cand.map((c) => memberById.get(c.memberId)).filter((x): x is Member => !!x);
    const badge = (() => {
      if (eff.auto) {
        switch (g.proposal.status) {
          case 'memoria': return <span class="badge ok">salvato</span>;
          case 'sicuro': return <span class="badge ok">{top?.reason}</span>;
          case 'ignorato': return <span class="badge">ignorato in passato</span>;
          case 'probabile': return <span class="badge warn">{top?.reason}</span>;
          case 'ambiguo': return <span class="badge warn">{g.proposal.note ?? `${cand.length} persone possibili`}</span>;
          default: return cand.length ? <span class="badge">suggerimenti deboli</span> : <span class="badge">nessun suggerimento</span>;
        }
      }
      return eff.confirmed ? <span class="badge ok">confermato ora</span> : null;
    })();

    return (
      <div class={`nrow ${isActive ? 'active' : ''}`} onClick={() => !eff.confirmed && setActive(g.key)}>
        <div class="raw">
          <b>{g.variants[0]}</b>
          {g.variants.length > 1 && <small class="muted"> anche: {g.variants.slice(1).join(', ')}</small>}
          <small class="muted">{g.sources.map((s) => srcLabel.get(s)).join(' · ')} · {g.count} disp.</small>
        </div>
        <div class="arrow" aria-hidden="true">→</div>
        <div class="target">
          {eff.confirmed ? (
            <div class="chosen">
              {m ? <b title={memberTooltip(m)}>{m.display}</b> : <i class="muted">non è un istruttore</i>}
              {m?.homonym && <span class="badge warn">omonimo</span>}
              {m && <small class="muted">{memberHint(m)}{m.lastYear ? ` · rinnovo ${m.lastYear}` : ''}</small>}
              {m && <MemberInfo m={m} />}
              {badge}
              <button class="link" onClick={(e) => { e.stopPropagation(); props.reopen(g.key); setActive(g.key); }}>cambia</button>
            </div>
          ) : (
            <div class="choose">
              <select
                value={eff.memberId ?? ''}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => {
                  const v = (e.target as HTMLSelectElement).value;
                  if (v === '__ignore') props.assign(g.key, null);
                  else if (v) props.assign(g.key, v);
                }}
              >
                <option value="">— scegli —</option>
                {suggested.length > 0 && (
                  <optgroup label="Suggeriti">
                    {suggested.map((s, i) => (
                      <option value={s.id} title={memberTooltip(s)}>
                        {s.display} ({cand[i].score}%){s.homonym || suggested.some((o) => o !== s && o.display === s.display) ? ` — ${memberHint(s)}` : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Tutti gli istruttori">
                  {sortedMembers.map((s) => (
                    <option value={s.id} title={memberTooltip(s)}>
                      {s.cognome} {s.nome} — {memberHint(s) || 'senza ID'}{used.has(s.id) ? ' · già abbinato' : ''}
                    </option>
                  ))}
                </optgroup>
                <option value="__ignore">✕ non è un istruttore</option>
              </select>
              {badge}
              {m && (
                <div class="mhint">
                  {m.homonym && <span class="badge warn">omonimo</span>}
                  <small class="muted">{memberHint(m)}{m.lastYear ? ` · rinnovo ${m.lastYear}` : ''}</small>
                  <MemberInfo m={m} />
                </div>
              )}
              {eff.memberId && (
                <button class="small primary" onClick={(e) => { e.stopPropagation(); props.assign(g.key, eff.memberId); }}>✓ Conferma</button>
              )}
              {/* sempre disponibile: anche con una persona proposta o dopo «cambia» */}
              <button class="small ghost" title="Non è un istruttore: non considerarlo" onClick={(e) => { e.stopPropagation(); props.assign(g.key, null); }}>Ignora</button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const section = (s: Section, collapsible = false, open = true, toggle?: () => void) =>
    by[s].length > 0 && (
      <div class={`section sec-${s}`}>
        <div class="section-head">
          <h3>{SECTION_INFO[s].title} <span class="pill">{by[s].length}</span></h3>
          <span class="muted small">{SECTION_INFO[s].help}</span>
          {s === 'review' && (
            <button class="small" onClick={() => props.confirmMany(by.review.map((r) => [r.g.key, r.eff.memberId!]))}>
              ✓ Conferma tutti ({by.review.length})
            </button>
          )}
          {collapsible && <button class="link" onClick={toggle}>{open ? 'nascondi' : 'mostra'}</button>}
        </div>
        {open && by[s].map(renderRow)}
      </div>
    );

  return (
    <section class="review">
      <div class="review-main">
        <div class="card">
          <h2>Abbinamenti</h2>
          <p class="muted">
            Ogni nome scritto nei fogli va collegato a un istruttore dell'export. Quello che confermi viene ricordato
            (anche più soprannomi per la stessa persona), ma i casi non ovvi vengono sempre riproposti da controllare.
          </p>
          <div class="stats">
            <div class={`stat ${by.todo.length ? 'bad' : ''}`}><b>{by.todo.length}</b><span>da abbinare</span></div>
            <div class={`stat ${by.review.length ? 'warnc' : ''}`}><b>{by.review.length}</b><span>da confermare</span></div>
            <div class="stat"><b>{by.done.length}</b><span>abbinati</span></div>
            <div class="stat"><b>{by.ignored.length}</b><span>ignorati</span></div>
          </div>
        </div>
        <div class="card flush">
          {section('todo')}
          {section('review')}
          {section('done', true, openDone, () => setOpenDone(!openDone))}
          {section('ignored', true, openDone, () => setOpenDone(!openDone))}
          {!by.todo.length && !by.review.length && (
            <div class="empty-ok">Tutti i nomi sono abbinati. <button class="primary" onClick={props.next}>Vai ai rinnovi →</button></div>
          )}
        </div>
      </div>

      <aside class="card side">
        <h3>{showAll ? 'Tutti gli istruttori' : 'Istruttori non ancora abbinati'}</h3>
        {activeGroup ? (
          <p class="small hint">Clicca un nome per abbinarlo a <b>«{activeGroup.variants[0]}»</b></p>
        ) : (
          <p class="small muted">Seleziona un nome a sinistra, poi clicca qui la persona giusta.</p>
        )}
        <input type="search" placeholder="Cerca…" value={search} onInput={(e) => setSearch((e.target as HTMLInputElement).value)} />
        <label class="check small"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll((e.target as HTMLInputElement).checked)} /> mostra anche quelli già abbinati</label>
        <ul class="mlist">
          {panelMembers.map((m) => (
            <li>
              <button disabled={!activeKey} title={memberTooltip(m)} onClick={() => activeKey && props.assign(activeKey, m.id)}>
                <span>{m.cognome} {m.nome}{m.homonym && <span class="badge warn">omonimo</span>}</span>
                <small class="muted">{used.has(m.id) ? 'già abbinato' : memberHint(m)}</small>
              </button>
            </li>
          ))}
          {!panelMembers.length && <li class="muted small">Nessuno</li>}
        </ul>
        <p class="muted small">Chi non compare in nessun foglio resta qui: è normale (non ha dato disponibilità).</p>
      </aside>
    </section>
  );
}

/** Pulsante che apre tutti i dati della riga dell'export, utile con gli omonimi. */
function MemberInfo({ m }: { m: Member }) {
  const [open, setOpen] = useState(false);
  return (
    <span class="minfo" onClick={(e) => e.stopPropagation()}>
      <button class="link" title={memberTooltip(m)} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'chiudi dati' : 'dati'}
      </button>
      {open && (
        <dl class="mdetails">
          {m.details.map((d) => (
            <>
              <dt>{d.label}</dt>
              <dd>{d.value}</dd>
            </>
          ))}
        </dl>
      )}
    </span>
  );
}
