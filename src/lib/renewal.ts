export type RenewalStatus = 'ok' | 'scaduto' | 'sconosciuto';

/**
 * Stato del bollino per un'uscita in una certa data.
 * Per gli istruttori il rinnovo dell'anno va fatto entro il 31 dicembre dell'anno prima,
 * quindi per un'uscita del 2027 serve il rinnovo 2027 (nessuna proroga al 31 marzo).
 * - ok: ha rinnovato per l'anno dell'uscita (o successivo)
 * - scaduto: non risulta il rinnovo per quell'anno
 */
export function renewalStatus(lastYear: number | null, isoDate: string): RenewalStatus {
  if (lastYear === null) return 'sconosciuto';
  return lastYear >= +isoDate.slice(0, 4) ? 'ok' : 'scaduto';
}

const ORDER: RenewalStatus[] = ['ok', 'sconosciuto', 'scaduto'];
export function worst(a: RenewalStatus, b: RenewalStatus): RenewalStatus {
  return ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b;
}

export const STATUS_LABEL: Record<RenewalStatus, string> = {
  ok: 'Rinnovato',
  scaduto: 'Da rinnovare',
  sconosciuto: 'Anno non indicato',
};

export function toCsv(rows: (string | number)[][]): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // separatore ";" e BOM: Excel in italiano lo apre direttamente
  return '\uFEFF' + rows.map((r) => r.map(esc).join(';')).join('\r\n');
}

export async function download(name: string, content: string, type = 'text/csv;charset=utf-8') {
  // Dentro l'anteprima su claude.ai i download passano dalla piattaforma; altrove (GitHub Pages) link normale.
  const w = window as unknown as { claude?: { use?: (n: string) => Promise<{ save: (o: { filename: string; data: string }) => Promise<unknown> } | null> } };
  if (w.claude?.use) {
    try {
      const d = await w.claude.use('downloads');
      if (d) { await d.save({ filename: name, data: content }); return; }
    } catch { /* annullato o non disponibile: si prova col link */ }
  }
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
