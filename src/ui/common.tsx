import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { colLetter, type Grid } from '../lib/files';
import { cellText } from '../lib/text';
import { rowPasses, type RowFilter } from '../lib/availability';

export function DropZone(props: { multiple?: boolean; onFiles: (f: File[]) => void; children: ComponentChildren; compact?: boolean }) {
  const [over, setOver] = useState(false);
  return (
    <label
      class={`drop ${over ? 'over' : ''} ${props.compact ? 'compact' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const fs = [...(e.dataTransfer?.files ?? [])];
        if (fs.length) props.onFiles(props.multiple ? fs : fs.slice(0, 1));
      }}
    >
      <input
        type="file"
        accept=".xlsx,.csv,.tsv,.txt"
        multiple={props.multiple}
        onChange={(e) => {
          const fs = [...((e.target as HTMLInputElement).files ?? [])];
          if (fs.length) props.onFiles(fs);
          (e.target as HTMLInputElement).value = '';
        }}
      />
      {props.children}
    </label>
  );
}

export function colOptions(rows: Grid, headerRow: number) {
  const w = rows.reduce((m, r) => Math.max(m, r.length), 0);
  return Array.from({ length: w }, (_, i) => {
    const h = cellText(rows[headerRow]?.[i]);
    return { value: i, label: `${colLetter(i)}${h ? ` · ${h.slice(0, 28)}` : ''}` };
  });
}

export function GridPreview(props: {
  rows: Grid;
  headerRow?: number;
  hlCols?: Record<number, string>; // colonna → classe
  maxRows?: number;
  onPickRow?: (r: number) => void;
  onPickCol?: (c: number, shift: boolean) => void;
  rowFilter?: RowFilter | null;
}) {
  const { rows, headerRow, hlCols = {}, maxRows = 40 } = props;
  const w = Math.min(rows.reduce((m, r) => Math.max(m, r.length), 0), 60);
  const start = Math.max(0, (headerRow ?? 0) - 2);
  const shown = rows.slice(start, start + maxRows);
  return (
    <div class="grid-wrap">
      <table class="grid">
        <thead>
          <tr>
            <th />
            {Array.from({ length: w }, (_, c) => (
              <th
                class={`${hlCols[c] ?? ''} ${props.onPickCol ? 'pick' : ''}`}
                title={props.onPickCol ? 'Clic: includi/escludi la colonna · Maiusc+clic: seleziona un intervallo' : ''}
                onClick={(e) => props.onPickCol?.(c, (e as MouseEvent).shiftKey)}
              >{colLetter(c)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((row, i) => {
            const r = start + i;
            const out = headerRow !== undefined && r > headerRow && !rowPasses(row, props.rowFilter ?? null);
            return (
              <tr class={`${r === headerRow ? 'hdr' : ''} ${out ? 'out' : ''}`}>
                <th
                  class={props.onPickRow ? 'pick' : ''}
                  title={props.onPickRow ? 'Usa questa riga come intestazione' : ''}
                  onClick={() => props.onPickRow?.(r)}
                >{r + 1}</th>
                {Array.from({ length: w }, (_, c) => <td class={hlCols[c] ?? ''} title={cellText(row[c])}>{cellText(row[c]).slice(0, 24)}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length > start + maxRows && <p class="muted small pad">… altre {rows.length - start - maxRows} righe</p>}
    </div>
  );
}

/** Filtro righe: tieni solo quelle in cui una colonna ha certi valori. */
export function RowFilterControl(props: {
  rows: Grid;
  headerRow: number;
  filter: RowFilter | null;
  onChange: (f: RowFilter | null) => void;
  exclude?: number[];
}) {
  const { rows, headerRow, filter } = props;
  const opts = colOptions(rows, headerRow).filter((o) => !props.exclude?.includes(o.value));
  const counts = new Map<string, number>();
  if (filter) for (const r of rows.slice(headerRow + 1)) {
    const v = cellText(r[filter.col]);
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const values = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40);
  return (
    <div class="rowfilter">
      <label class="field">
        <span>Filtra le righe per colonna</span>
        <select
          value={filter ? String(filter.col) : ''}
          onChange={(e) => {
            const v = (e.target as HTMLSelectElement).value;
            if (v === '') return props.onChange(null);
            const col = +v;
            const all = [...new Set(rows.slice(headerRow + 1).map((r) => cellText(r[col])))];
            props.onChange({ col, values: all });
          }}
        >
          <option value="">— nessun filtro: tutte le righe —</option>
          {opts.map((o) => <option value={String(o.value)}>{o.label}</option>)}
        </select>
      </label>
      {filter && (
        <div class="chips">
          <span class="small muted">Tieni le righe con:</span>
          {values.map(([v, n]) => {
            const on = filter.values.includes(v);
            return (
              <label class={`chip ${on ? 'on' : ''}`}>
                <input type="checkbox" checked={on} onChange={() =>
                  props.onChange({ ...filter, values: on ? filter.values.filter((x) => x !== v) : [...filter.values, v] })} />
                {v === '' ? <i>(vuota)</i> : v.slice(0, 30)} <small class="muted">{n}</small>
              </label>
            );
          })}
          <button class="link" onClick={() => props.onChange({ ...filter, values: values.map(([v]) => v) })}>tutte</button>
          <button class="link" onClick={() => props.onChange({ ...filter, values: [] })}>nessuna</button>
        </div>
      )}
    </div>
  );
}

export function Select<T extends string | number>(props: {
  label: string;
  value: T | undefined;
  options: { value: T | ''; label: string }[];
  onChange: (v: T | undefined) => void;
  numeric?: boolean;
}) {
  return (
    <label class="field">
      <span>{props.label}</span>
      <select
        value={props.value === undefined ? '' : String(props.value)}
        onChange={(e) => {
          const v = (e.target as HTMLSelectElement).value;
          props.onChange(v === '' ? undefined : ((props.numeric ? Number(v) : v) as T));
        }}
      >
        {props.options.map((o) => <option value={String(o.value)}>{o.label}</option>)}
      </select>
    </label>
  );
}
