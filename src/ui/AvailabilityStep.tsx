import { useMemo, useState } from 'preact/hooks';
import { extractEntries, guessConfig, headerDateCols, type Layout, type SheetConfig } from '../lib/availability';
import { formatIt } from '../lib/dates';
import { colLetter } from '../lib/files';
import type { AvailSource } from '../state';
import { DropZone, GridPreview, RowFilterControl, Select, colOptions } from './common';

const LAYOUTS: { value: Layout; label: string; help: string }[] = [
  { value: 'righe-istruttori', label: 'Una riga per istruttore, una colonna per uscita', help: 'Le date sono nella riga di intestazione; nelle celle c\'è x / sì / no / forse.' },
  { value: 'righe-uscite', label: 'Una riga per uscita, una colonna per istruttore', help: 'La data è in una colonna; i nomi degli istruttori sono nell\'intestazione.' },
  { value: 'elenco', label: 'Una riga per uscita, nomi scritti nelle celle', help: 'Es. "Tom, Irene B. e lupo" in una o più colonne. Un "?" accanto al nome vale come forse.' },
];

export function AvailabilityStep(props: {
  sources: AvailSource[];
  setSources: (f: (s: AvailSource[]) => AvailSource[]) => void;
  onFiles: (f: File[]) => void;
  next: () => void;
}) {
  const update = (id: string, patch: Partial<AvailSource>) =>
    props.setSources((ss) => ss.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const remove = (id: string) => props.setSources((ss) => ss.filter((s) => s.id !== id));
  const duplicate = (id: string) =>
    props.setSources((ss) => {
      const i = ss.findIndex((s) => s.id === id);
      if (i < 0) return ss;
      const copy = { ...ss[i], id: `${ss[i].id}-copia-${Date.now()}`, label: `${ss[i].label} (2)`, enabled: true };
      return [...ss.slice(0, i + 1), copy, ...ss.slice(i + 1)];
    });

  return (
    <section class="stack">
      <div class="card">
        <h2>Fogli delle disponibilità</h2>
        <p class="muted">
          Da Google Fogli: <i>File → Scarica → Microsoft Excel (.xlsx)</i>. Puoi caricare più file insieme (alpinismo, arrampicata libera…);
          ogni scheda del file viene letta a parte. Il programma prova a capire da solo com'è fatto il foglio: controlla l'anteprima e correggi se serve. Se nello stesso foglio ci sono più corsi, usa il filtro righe e «Duplica» per separarli.
        </p>
        <DropZone multiple onFiles={props.onFiles}>
          <b>Trascina qui uno o più file</b><span>oppure <u>sceglili dal computer</u></span>
          <small>.xlsx o .csv</small>
        </DropZone>
      </div>
      {props.sources.map((s) => <SourceCard key={s.id} s={s} update={(p) => update(s.id, p)} remove={() => remove(s.id)} duplicate={() => duplicate(s.id)} />)}
      {props.sources.length > 0 && (
        <div class="actions">
          <button class="primary" disabled={!props.sources.some((s) => s.enabled)} onClick={props.next}>Avanti: abbinamenti →</button>
        </div>
      )}
    </section>
  );
}

function SourceCard(props: { s: AvailSource; update: (p: Partial<AvailSource>) => void; remove: () => void; duplicate: () => void }) {
  const { s } = props;
  const c = s.cfg;
  const [lastCol, setLastCol] = useState<number | null>(null);
  const entries = useMemo(() => extractEntries(s.rows, c), [s.rows, c]);
  const setCfg = (p: Partial<SheetConfig>) => props.update({ cfg: { ...c, ...p } });
  const opts = colOptions(s.rows, c.headerRow);
  const names = new Set(entries.map((e) => e.rawName));
  const dates = [...new Set(entries.map((e) => e.date))].sort();
  const yes = entries.filter((e) => e.mark === 'si').length;
  const maybe = entries.filter((e) => e.mark === 'forse').length;

  // colonne "di lettura": uscite (righe-istruttori) oppure istruttori/nomi (altri formati)
  const byInstr = c.layout === 'righe-istruttori';
  const candidateCols = byInstr ? headerDateCols(s.rows, c.headerRow, c.nameCol) : opts.map((o) => o.value).filter((x) => x !== c.dateCol);
  const selected = byInstr ? (c.dateCols ?? candidateCols) : c.listCols;
  const setSelected = (cols: number[]) => {
    const sorted = [...new Set(cols)].sort((a, b) => a - b);
    if (byInstr) setCfg({ dateCols: sorted.length === candidateCols.length && sorted.every((x, i) => x === candidateCols[i]) ? null : sorted });
    else setCfg({ listCols: sorted });
  };
  const pickCol = (col: number, shift: boolean) => {
    if (byInstr && col === c.nameCol) return;
    if (!byInstr && col === c.dateCol) return;
    if (shift && lastCol !== null) {
      const [a, b] = [Math.min(lastCol, col), Math.max(lastCol, col)];
      const range = candidateCols.filter((x) => x >= a && x <= b);
      setSelected([...selected, ...range]);
    } else {
      setSelected(selected.includes(col) ? selected.filter((x) => x !== col) : [...selected, col]);
    }
    setLastCol(col);
  };

  const hl: Record<number, string> = {};
  for (const x of selected) hl[x] = 'hl-sel';
  if (byInstr) hl[c.nameCol] = 'hl-name';
  else hl[c.dateCol] = 'hl-year';
  if (c.rowFilter) hl[c.rowFilter.col] = (hl[c.rowFilter.col] ?? '') + ' hl-filter';

  return (
    <div class={`card source ${s.enabled ? '' : 'disabled'}`}>
      <div class="row-between">
        <label class="check big">
          <input type="checkbox" checked={s.enabled} onChange={(e) => props.update({ enabled: (e.target as HTMLInputElement).checked })} />
          <span>
            <b>{s.fileName}</b>{s.multiSheet && <span class="muted"> · scheda «{s.sheetName}»</span>}
          </span>
        </label>
        <div class="btns">
          <button class="link" onClick={props.duplicate} title="Usa lo stesso foglio per un altro corso, con un filtro diverso">Duplica (altro corso)</button>
          <button class="link danger" onClick={props.remove}>Rimuovi</button>
        </div>
      </div>

      {s.enabled && (
        <>
          <div class="fields">
            <label class="field grow">
              <span>Nome del corso (per i risultati)</span>
              <input value={s.label} onInput={(e) => props.update({ label: (e.target as HTMLInputElement).value })} />
            </label>
            <label class="field">
              <span>Anno per le date senza anno</span>
              <input type="number" value={c.startYear} onChange={(e) => setCfg({ startYear: +(e.target as HTMLInputElement).value })} />
            </label>
          </div>
          <div class="fields">
            <Select<Layout>
              label="Com'è fatto il foglio" value={c.layout}
              options={LAYOUTS.map((l) => ({ value: l.value, label: l.label }))}
              onChange={(v) => {
                const g = guessConfig(s.rows, c.startYear);
                setCfg({ layout: v ?? 'righe-istruttori', listCols: v === g.layout ? g.listCols : [], dateCols: null });
              }}
            />
            <label class="field">
              <span>{byInstr ? 'Riga con le date' : 'Riga di intestazione'}</span>
              <input type="number" min={1} max={s.rows.length} value={c.headerRow + 1}
                onChange={(e) => setCfg({ headerRow: Math.max(0, +(e.target as HTMLInputElement).value - 1), dateCols: null })} />
            </label>
            {byInstr ? (
              <Select label="Colonna dei nomi" numeric value={c.nameCol} options={opts} onChange={(v) => setCfg({ nameCol: (v as number) ?? 0 })} />
            ) : (
              <Select label="Colonna delle date" numeric value={c.dateCol} options={opts} onChange={(v) => setCfg({ dateCol: (v as number) ?? 0 })} />
            )}
          </div>
          <p class="muted small">{LAYOUTS.find((l) => l.value === c.layout)?.help}</p>

          <div class="colpick">
            <span class="small muted">
              {byInstr ? 'Uscite da leggere:' : c.layout === 'righe-uscite' ? 'Colonne degli istruttori:' : 'Colonne con i nomi:'}
            </span>
            <span class="chip on">{selected.length} di {candidateCols.length} colonne</span>
            {selected.length > 0 && (
              <span class="small">{rangesLabel(selected)}</span>
            )}
            <button class="link" onClick={() => setSelected(candidateCols)}>tutte</button>
            <button class="link" onClick={() => setSelected([])}>nessuna</button>
            <span class="small muted">· clicca le lettere delle colonne nell'anteprima (Maiusc+clic per un intervallo)</span>
          </div>

          <RowFilterControl
            rows={s.rows} headerRow={c.headerRow} filter={c.rowFilter}
            exclude={byInstr ? [] : [c.dateCol]}
            onChange={(f) => setCfg({ rowFilter: f })}
          />

          <GridPreview rows={s.rows} headerRow={c.headerRow} hlCols={hl} rowFilter={c.rowFilter}
            onPickRow={(r) => setCfg({ headerRow: r, dateCols: null })} onPickCol={pickCol} />
          <p class="muted small legend">
            <span class="sw hdr" /> intestazione (clicca il numero di una riga per cambiarla)
            <span class="sw name" /> {byInstr ? 'nomi' : 'date'}
            <span class="sw sel" /> colonne lette
            {c.rowFilter && <><span class="sw out" /> righe escluse dal filtro</>}
          </p>

          <div class="stats">
            <div class="stat"><b>{names.size}</b><span>nomi diversi</span></div>
            <div class="stat"><b>{dates.length}</b><span>giornate</span></div>
            <div class="stat"><b>{yes}</b><span>disponibilità</span></div>
            {maybe > 0 && <div class="stat"><b>{maybe}</b><span>«forse»</span></div>}
            {dates.length > 0 && <div class="stat wide"><b>{formatIt(dates[0], false)} → {formatIt(dates[dates.length - 1], false)}</b><span>periodo letto</span></div>}
          </div>
          {entries.length === 0 && <div class="alert warn">Non ho trovato disponibilità con queste impostazioni: controlla l'anteprima.</div>}
          {entries.length > 0 && (
            <p class="small">
              Esempio di lettura:{' '}
              {entries.slice(0, 4).map((e) => <span class="chip">{e.rawName} · {formatIt(e.date)} · {e.mark}</span>)}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function rangesLabel(cols: number[]): string {
  const out: string[] = [];
  let i = 0;
  while (i < cols.length) {
    let j = i;
    while (j + 1 < cols.length && cols[j + 1] === cols[j] + 1) j++;
    out.push(i === j ? colLetter(cols[i]) : `${colLetter(cols[i])}–${colLetter(cols[j])}`);
    i = j + 1;
  }
  return out.join(', ');
}
