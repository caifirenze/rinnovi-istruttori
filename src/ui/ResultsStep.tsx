import { useMemo, useState } from 'preact/hooks';
import type { Member } from '../lib/members';
import { formatIt, iso } from '../lib/dates';
import { STATUS_LABEL, download, renewalStatus, toCsv, worst, type RenewalStatus } from '../lib/renewal';
import { effective, type AvailSource, type Decision, type NameGroup, type SourcedEntry } from '../state';

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

interface Row {
  member: Member;
  status: RenewalStatus;
  dates: { date: string; source: string; label: string; mark: string; status: RenewalStatus }[];
}

export function ResultsStep(props: {
  entries: SourcedEntry[];
  groups: NameGroup[];
  decisions: Record<string, Decision>;
  memberById: Map<string, Member>;
  sources: AvailSource[];
  gotoReview: () => void;
  hasMembers: boolean;
}) {
  const { entries, groups, decisions, memberById } = props;
  const allDates = useMemo(() => [...new Set(entries.map((e) => e.date))].sort(), [entries]);
  const months = useMemo(() => [...new Set(allDates.map((d) => d.slice(0, 7)))], [allDates]);
  const today = new Date();
  const todayIso = iso(today.getFullYear(), today.getMonth() + 1, today.getDate());

  const [from, setFrom] = useState(() => (allDates.find((d) => d >= todayIso) ?? allDates[0] ?? todayIso));
  const [to, setTo] = useState(() => allDates[allDates.length - 1] ?? todayIso);
  const [maybe, setMaybe] = useState(true);
  const [onlyProblems, setOnlyProblems] = useState(true);
  const [srcOff, setSrcOff] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState<'nomi' | 'email' | null>(null);

  const enabledSources = props.sources.filter((s) => s.enabled);
  const srcLabel = new Map(props.sources.map((s) => [s.id, s.label]));
  const eff = useMemo(() => new Map(groups.map((g) => [g.key, effective(g, decisions[g.key])])), [groups, decisions]);

  const inRange = entries.filter(
    (e) => e.date >= from && e.date <= to && !srcOff.has(e.sourceId) && (e.mark === 'si' || (maybe && e.mark === 'forse')),
  );

  const { rows, unresolved } = useMemo(() => {
    const byMember = new Map<string, Row>();
    const unresolved = new Map<string, { name: string; n: number; pending: boolean }>();
    for (const e of inRange) {
      const d = eff.get(e.key);
      if (!d || !d.confirmed || !d.memberId) {
        if (d?.confirmed) continue; // ignorato
        const u = unresolved.get(e.key) ?? { name: e.rawName, n: 0, pending: !!d?.memberId };
        u.n++;
        unresolved.set(e.key, u);
        continue;
      }
      const m = memberById.get(d.memberId);
      if (!m) continue;
      const st = renewalStatus(m.lastYear, e.date);
      const r = byMember.get(m.id) ?? { member: m, status: 'ok' as RenewalStatus, dates: [] };
      r.status = worst(r.status, st);
      r.dates.push({ date: e.date, source: e.sourceId, label: e.label, mark: e.mark, status: st });
      byMember.set(m.id, r);
    }
    const rows = [...byMember.values()].sort((a, b) => {
      const o: RenewalStatus[] = ['scaduto', 'sconosciuto', 'ok'];
      return o.indexOf(a.status) - o.indexOf(b.status) || a.member.cognome.localeCompare(b.member.cognome);
    });
    for (const r of rows) r.dates.sort((a, b) => a.date.localeCompare(b.date));
    return { rows, unresolved: [...unresolved.values()] };
  }, [inRange, eff, memberById]);

  const shown = onlyProblems ? rows.filter((r) => r.status === 'scaduto' || r.status === 'sconosciuto') : rows;
  const count = (s: RenewalStatus) => rows.filter((r) => r.status === s).length;

  if (!props.hasMembers || !entries.length) {
    return <section class="card"><h2>Rinnovi</h2><p>Carica prima l'export dei soci e almeno un foglio delle disponibilità.</p></section>;
  }

  const exportCsv = () => {
    const out: (string | number)[][] = [['Cognome', 'Nome', 'ID socio', 'Codice fiscale', 'Email', 'Ultimo rinnovo', 'Stato', 'Prima uscita', 'N. disponibilità', 'Uscite']];
    for (const r of shown) {
      out.push([
        r.member.cognome, r.member.nome, r.member.socioId, r.member.cf, r.member.email, r.member.lastYear ?? '', STATUS_LABEL[r.status],
        r.dates[0].date, r.dates.length,
        r.dates.map((d) => `${d.date} ${srcLabel.get(d.source) ?? ''}${d.mark === 'forse' ? ' (forse)' : ''}`).join(', '),
      ]);
    }
    download(`rinnovi_${from}_${to}.csv`, toCsv(out));
  };
  const copyNames = async () => {
    const txt = shown
      .map((r) => `${r.member.display} (ultimo rinnovo: ${r.member.lastYear ?? 'n.d.'})${r.member.email ? ` — ${r.member.email}` : ''}`)
      .join('\n');
    try { await navigator.clipboard.writeText(txt); setCopied('nomi'); setTimeout(() => setCopied(null), 2000); } catch { /* */ }
  };
  const emails = [...new Set(shown.map((r) => r.member.email).filter(Boolean))];
  const hasEmail = rows.some((r) => r.member.email);
  /** indirizzi separati da virgola, da incollare in Ccn */
  const copyEmails = async () => {
    try { await navigator.clipboard.writeText(emails.join(', ')); setCopied('email'); setTimeout(() => setCopied(null), 2000); } catch { /* */ }
  };
  const setMonth = (ym: string) => {
    const [y, m] = ym.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    setFrom(`${ym}-01`);
    setTo(`${ym}-${String(last).padStart(2, '0')}`);
  };
  const pendingUnresolved = unresolved.filter((u) => u.pending).length;

  return (
    <section class="stack">
      <div class="card">
        <h2>Chi ha dato disponibilità e non ha ancora rinnovato</h2>
        <div class="fields">
          <label class="field"><span>Dal</span><input type="date" value={from} onChange={(e) => setFrom((e.target as HTMLInputElement).value)} /></label>
          <label class="field"><span>Al</span><input type="date" value={to} onChange={(e) => setTo((e.target as HTMLInputElement).value)} /></label>
          <div class="field grow">
            <span>Mesi con uscite</span>
            <div class="chips">
              {months.map((ym) => {
                const [y, m] = ym.split('-').map(Number);
                const on = from === `${ym}-01` && to.startsWith(ym);
                return <button class={`chip ${on ? 'on' : ''}`} onClick={() => setMonth(ym)}>{MESI[m - 1]} {y}</button>;
              })}
              <button class="chip" onClick={() => { setFrom(allDates[0]); setTo(allDates[allDates.length - 1]); }}>tutto</button>
            </div>
          </div>
        </div>
        {enabledSources.length > 1 && (
          <div class="chips">
            <span class="small muted">Corsi:</span>
            {enabledSources.map((s) => (
              <label class={`chip ${srcOff.has(s.id) ? '' : 'on'}`}>
                <input type="checkbox" checked={!srcOff.has(s.id)} onChange={() => {
                  const n = new Set(srcOff);
                  if (n.has(s.id)) n.delete(s.id); else n.add(s.id);
                  setSrcOff(n);
                }} />{s.label}
              </label>
            ))}
          </div>
        )}
        <div class="opts">
          <label class="check small"><input type="checkbox" checked={maybe} onChange={() => setMaybe(!maybe)} /> conta anche i «forse»</label>
        </div>
      </div>

      {unresolved.length > 0 && (
        <div class="alert warn">
          <b>{unresolved.length} nomi</b> con disponibilità in questo periodo non sono ancora abbinati
          {pendingUnresolved > 0 && ` (${pendingUnresolved} solo da confermare)`} e quindi non sono nell'elenco:{' '}
          {unresolved.slice(0, 8).map((u) => <span class="chip">{u.name}</span>)}
          {unresolved.length > 8 && '…'}{' '}
          <button class="link" onClick={props.gotoReview}>Vai agli abbinamenti</button>
        </div>
      )}

      <div class="card">
        <div class="stats">
          <div class={`stat ${count('scaduto') ? 'bad' : ''}`}><b>{count('scaduto')}</b><span>da rinnovare</span></div>
          {count('sconosciuto') > 0 && <div class="stat warnc"><b>{count('sconosciuto')}</b><span>anno non indicato</span></div>}
          <div class="stat"><b>{count('ok')}</b><span>in regola</span></div>
          <div class="stat"><b>{rows.length}</b><span>disponibili nel periodo</span></div>
        </div>
        <div class="row-between">
          <label class="check"><input type="checkbox" checked={onlyProblems} onChange={() => setOnlyProblems(!onlyProblems)} /> mostra solo chi deve rinnovare</label>
          <div class="btns">
            <button class="ghost" onClick={copyNames} disabled={!shown.length}>{copied === 'nomi' ? 'Copiato ✓' : 'Copia nomi'}</button>
            {hasEmail && (
              <button class="ghost" onClick={copyEmails} disabled={!emails.length} title="Indirizzi separati da virgola, da incollare in Ccn">
                {copied === 'email' ? 'Copiato ✓' : `Copia email (${emails.length})`}
              </button>
            )}
            <button class="ghost" onClick={exportCsv} disabled={!shown.length}>Scarica CSV</button>
          </div>
        </div>
        {shown.length === 0 ? (
          <div class="empty-ok">{rows.length ? 'Nessuno da segnalare: chi ha dato disponibilità ha rinnovato.' : 'Nessuna disponibilità abbinata in questo periodo.'}</div>
        ) : (
          <table class="list results">
            <thead><tr><th>Istruttore</th>{hasEmail && <th>Email</th>}<th>Ultimo rinnovo</th><th>Stato</th><th>Disponibilità nel periodo</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr>
                  <td><b>{r.member.display}</b><small class="muted block">{r.member.socioId}</small></td>
                  {hasEmail && <td class="email">{r.member.email ? <a href={`mailto:${r.member.email}`}>{r.member.email}</a> : <span class="muted">—</span>}</td>}
                  <td class="num">{r.member.lastYear ?? '—'}</td>
                  <td><span class={`badge st-${r.status}`}>{STATUS_LABEL[r.status]}</span></td>
                  <td>
                    <div class="chips">
                      {r.dates.map((d) => (
                        <span class={`chip date st-${d.status}`} title={`${srcLabel.get(d.source)}${d.label ? ' · ' + d.label : ''}`}>
                          {formatIt(d.date)}{enabledSources.length > 1 ? ` · ${srcLabel.get(d.source)}` : ''}{d.mark === 'forse' ? ' (forse)' : ''}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
