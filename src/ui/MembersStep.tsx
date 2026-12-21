import { FIELD_LABELS, guessMemberMapping, type Member, type MemberField } from '../lib/members';
import type { MembersSource } from '../state';
import { DropZone, GridPreview, RowFilterControl, Select, colOptions } from './common';

const FIELDS: MemberField[] = ['cognome', 'nome', 'nominativo', 'id', 'cf', 'qualifica', 'email', 'anno'];

export function MembersStep(props: {
  src: MembersSource | null;
  setSrc: (s: MembersSource) => void;
  members: Member[];
  onFile: (f: File) => void;
  next: () => void;
}) {
  const { src, members } = props;
  if (!src) {
    return (
      <section class="card">
        <h2>Export dei soci dal sito CAI</h2>
        <p class="muted">Scarica dalla piattaforma del tesseramento l'elenco degli istruttori della scuola (in .xlsx o .csv) e trascinalo qui.</p>
        <DropZone onFiles={(f) => props.onFile(f[0])}>
          <b>Trascina qui il file</b><span>oppure <u>sceglilo dal computer</u></span>
          <small>.xlsx o .csv — i .xls vecchi vanno prima salvati come .xlsx</small>
        </DropZone>
      </section>
    );
  }
  const rows = src.sheets[src.sheetIdx].rows;
  const m = src.mapping;
  const opts = [{ value: '' as const, label: '— nessuna —' }, ...colOptions(rows, m.headerRow)];
  const setCol = (f: MemberField, v: number | undefined) => {
    const cols = { ...m.cols };
    if (v === undefined) delete cols[f]; else cols[f] = v;
    props.setSrc({ ...src, mapping: { ...m, cols } });
  };
  const hl: Record<number, string> = {};
  for (const f of FIELDS) if (m.cols[f] !== undefined) hl[m.cols[f]!] = f === 'anno' ? 'hl-year' : 'hl-name';

  const years = new Map<string, number>();
  for (const x of members) {
    const k = x.lastYear === null ? 'non indicato' : String(x.lastYear);
    years.set(k, (years.get(k) ?? 0) + 1);
  }
  const noName = m.cols.nominativo === undefined && (m.cols.nome === undefined || m.cols.cognome === undefined);

  return (
    <section class="card">
      <div class="row-between">
        <div>
          <h2>Export dei soci</h2>
          <p class="muted">{src.fileName}</p>
        </div>
        <DropZone compact onFiles={(f) => props.onFile(f[0])}>Carica un altro file</DropZone>
      </div>

      <div class="fields">
        {src.sheets.length > 1 && (
          <Select
            label="Foglio" numeric value={src.sheetIdx}
            options={src.sheets.map((s, i) => ({ value: i, label: s.sheet }))}
            onChange={(i) => {
              const idx = i ?? 0;
              props.setSrc({ ...src, sheetIdx: idx, mapping: guessMemberMapping(src.sheets[idx].rows) });
            }}
          />
        )}
        <label class="field">
          <span>Riga intestazione</span>
          <input type="number" min={1} max={rows.length} value={m.headerRow + 1}
            onChange={(e) => props.setSrc({ ...src, mapping: { ...m, headerRow: Math.max(0, +(e.target as HTMLInputElement).value - 1) } })} />
        </label>
        {FIELDS.map((f) => (
          <Select key={f} label={FIELD_LABELS[f]} numeric value={m.cols[f]} options={opts} onChange={(v) => setCol(f, v as number | undefined)} />
        ))}
        {m.cols.nominativo !== undefined && (
          <Select
            label="Ordine nel nominativo" value={m.nominativoOrder}
            options={[{ value: 'cognome-nome', label: 'Cognome Nome' }, { value: 'nome-cognome', label: 'Nome Cognome' }]}
            onChange={(v) => props.setSrc({ ...src, mapping: { ...m, nominativoOrder: v ?? 'cognome-nome' } })}
          />
        )}
      </div>

      {noName && <div class="alert warn">Indica le colonne di nome e cognome (oppure quella del nominativo).</div>}
      {m.cols.anno === undefined && <div class="alert warn">Indica la colonna con l'anno dell'ultimo rinnovo: senza non si può controllare niente.</div>}

      <div class="stats">
        <div class="stat"><b>{members.length}</b><span>istruttori letti</span></div>
        {[...years.entries()].sort().reverse().map(([y, n]) => (
          <div class="stat small"><b>{n}</b><span>rinnovo {y}</span></div>
        ))}
      </div>

      <RowFilterControl rows={rows} headerRow={m.headerRow} filter={m.rowFilter ?? null}
        onChange={(f) => props.setSrc({ ...src, mapping: { ...m, rowFilter: f } })} />
      <details open>
        <summary>Anteprima del file</summary>
        <GridPreview rows={rows} headerRow={m.headerRow} hlCols={hl} rowFilter={m.rowFilter ?? null}
          onPickRow={(r) => props.setSrc({ ...src, mapping: { ...m, headerRow: r, cols: guessMemberMapping([rows[r]]).cols } })} />
        <p class="muted small">Clicca sul numero di una riga per usarla come intestazione.</p>
      </details>

      {members.length > 0 && (
        <table class="list">
          <thead><tr><th>Nome</th><th>ID socio</th><th>Codice fiscale</th><th>Qualifica</th><th>Email</th><th>Ultimo rinnovo</th></tr></thead>
          <tbody>
            {members.slice(0, 6).map((x) => (
              <tr><td>{x.display}</td><td>{x.socioId}</td><td class="mono">{x.cf}</td><td>{x.qualifica}</td><td>{x.email}</td><td>{x.lastYear ?? '—'}</td></tr>
            ))}
          </tbody>
          {members.length > 6 && <caption class="muted small">primi 6 di {members.length}</caption>}
        </table>
      )}

      <div class="actions">
        <button class="primary" disabled={!members.length} onClick={props.next}>Avanti: fogli disponibilità →</button>
      </div>
    </section>
  );
}
