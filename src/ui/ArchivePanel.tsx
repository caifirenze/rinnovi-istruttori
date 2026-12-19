import { useState } from 'preact/hooks';
import { emptyStore, mergeStores, removeAlias, sanitize, unignoreAlias, type AliasStore } from '../lib/aliasStore';
import { download } from '../lib/renewal';

export function ArchivePanel(props: { store: AliasStore; setStore: (s: AliasStore) => void; onClose: () => void }) {
  const { store } = props;
  const [msg, setMsg] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const entries = Object.entries(store.members).sort((a, b) => a[1].label.localeCompare(b[1].label));
  // alias usati per più persone ("bruciati")
  const count = new Map<string, number>();
  for (const [, v] of entries) for (const a of v.aliases) count.set(a, (count.get(a) ?? 0) + 1);

  const exportJson = () => {
    const d = new Date().toISOString().slice(0, 10);
    download(`abbinamenti-istruttori_${d}.json`, JSON.stringify(store, null, 2), 'application/json');
  };
  const importJson = async (file: File) => {
    try {
      const incoming = sanitize(JSON.parse(await file.text()));
      props.setStore(mergeStores(store, incoming));
      setMsg(`Importati gli abbinamenti da ${file.name} (uniti a quelli che avevi).`);
    } catch {
      setMsg('Il file non sembra un export di abbinamenti valido.');
    }
  };

  return (
    <div class="modal-back" onClick={props.onClose}>
      <div class="modal card" role="dialog" aria-label="Abbinamenti salvati" onClick={(e) => e.stopPropagation()}>
        <div class="row-between">
          <h2>Abbinamenti salvati</h2>
          <button class="link" onClick={props.onClose}>chiudi ✕</button>
        </div>
        <p class="muted small">
          Sono salvati solo in questo browser. Per passarli a un collega: <b>Esporta</b> e mandagli il file; lui fa <b>Importa</b> (gli abbinamenti si sommano ai suoi).
        </p>
        <div class="btns">
          <button class="ghost" onClick={exportJson}>Esporta (.json)</button>
          <label class="button ghost">
            Importa…
            <input type="file" accept=".json,application/json" hidden onChange={(e) => {
              const f = (e.target as HTMLInputElement).files?.[0];
              if (f) void importJson(f);
              (e.target as HTMLInputElement).value = '';
            }} />
          </label>
          <button class="ghost danger" onClick={() => { if (sure) { props.setStore(emptyStore()); setSure(false); setMsg('Abbinamenti cancellati.'); } else setSure(true); }}>
            {sure ? 'Sicuro? Clicca di nuovo per cancellare tutto' : 'Cancella tutto'}
          </button>
        </div>
        {msg && <div class="alert">{msg}</div>}

        {entries.length === 0 && !store.ignored.length ? (
          <p class="muted">Nessun abbinamento salvato per ora.</p>
        ) : (
          <table class="list">
            <thead><tr><th>Istruttore</th><th>Come viene scritto nei fogli</th></tr></thead>
            <tbody>
              {entries.map(([id, v]) => (
                <tr>
                  <td>{v.label}</td>
                  <td>
                    <div class="chips">
                      {v.aliases.map((a) => (
                        <span class={`chip ${count.get(a)! > 1 ? 'burned' : ''}`} title={count.get(a)! > 1 ? 'Usato per più persone: verrà sempre chiesto' : ''}>
                          {a}
                          <button class="x" aria-label={`Togli ${a}`} onClick={() => props.setStore(removeAlias(store, id, a))}>×</button>
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
              {store.ignored.length > 0 && (
                <tr>
                  <td class="muted">Ignorati (non istruttori)</td>
                  <td>
                    <div class="chips">
                      {store.ignored.map((a) => (
                        <span class="chip">{a}<button class="x" aria-label={`Togli ${a}`} onClick={() => props.setStore(unignoreAlias(store, a))}>×</button></span>
                      ))}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
