# Disponibilità & rinnovi istruttori

Pagina statica che incrocia l'export degli istruttori dal sito del CAI con i fogli delle disponibilità
alle uscite, e dice chi ha dato disponibilità in un periodo senza aver ancora rinnovato il bollino.

**I file non lasciano mai il computer**: vengono letti dal browser, nessun server, nessun upload.
Gli abbinamenti "soprannome → istruttore" sono salvati nel `localStorage` del browser.

## Come si usa

1. **Soci** — carica l'export (.xlsx o .csv). Le colonne (cognome, nome, ID socio, codice fiscale,
   anno ultimo rinnovo) vengono riconosciute da sole; si possono correggere a mano.
2. **Disponibilità** — carica uno o più fogli (da Google Fogli: *File → Scarica → .xlsx*).
   Ogni scheda è letta a parte. Tre formati riconosciuti:
   - una riga per istruttore, una colonna per uscita (date nell'intestazione, celle x / sì / no / forse);
   - una riga per uscita, una colonna per istruttore;
   - una riga per uscita, nomi scritti nelle celle ("Tom, Irene B. e lupo"; un `?` vale come forse).
   Le date senza anno ("sab 12/01") prendono l'anno indicato e passano all'anno dopo quando il mese torna indietro (dic → gen).
3. **Abbinamenti** — ogni nome scritto a mano va collegato a un socio:
   - *abbinati*: corrispondenza esatta (nome + cognome, nome + iniziale univoca) o abbinamento salvato;
   - *da confermare*: proposti ma non ovvi (solo nome, solo cognome, abbreviazioni, errori di battitura);
   - *da abbinare*: nessun suggerimento o più persone possibili.
   Ogni conferma viene salvata; una persona può avere più alias. Se lo stesso alias è stato abbinato a
   persone diverse è "bruciato" e viene sempre richiesto. Un alias salvato che però va bene anche per
   un'altra persona (es. "Irene B" con due Irene B.) torna tra i *da confermare*.
4. **Rinnovi** — scegli il periodo (o un mese), i corsi, e ottieni l'elenco di chi deve rinnovare.
   Per gli istruttori il rinnovo va fatto entro il 31 dicembre dell'anno prima: un'uscita del 2027
   richiede il rinnovo 2027, senza proroga al 31 marzo.
   Esportazione CSV (si apre direttamente in Excel) e "copia nomi".

Il pulsante **Abbinamenti salvati** permette di vederli, cancellarli, esportarli in JSON e importarli
(per passarli a un collega: gli abbinamenti si sommano).

## Sviluppo

L'ambiente (Node 22, Python con openpyxl) è descritto in `flake.nix`:

```sh
nix develop          # oppure, con direnv: direnv allow (una volta sola)
npm ci
npm run dev          # http://localhost:5173
npm test             # test della logica (matching, date, lettura fogli)
npm run build        # dist/ per GitHub Pages
npm run build:single # dist-single/index.html: un unico file da aprire anche offline
```

`esempi/` contiene file **inventati** per provare (`python3 esempi/genera_esempi.py` li rigenera).

## Pubblicare su GitHub Pages

Crea il repository (es. `caifirenze.github.io` o un repo qualunque), fai push su `main`, poi in
*Settings → Pages* scegli **Source: GitHub Actions**. Il workflow in `.github/workflows/pages.yml`
fa test, build e pubblicazione.

## Struttura

- `src/lib/aliasStore.ts` — archivio alias. Il resto dell'app usa solo l'interfaccia `AliasBackend`
  (`load`/`save`): per passare a uno Spreadsheet condiviso con login Google basta scrivere un altro backend.
- `src/lib/matching.ts` — punteggio di somiglianza e classificazione (sicuro / probabile / ambiguo).
- `src/lib/availability.ts` — riconoscimento del formato dei fogli ed estrazione delle disponibilità.
- `src/lib/dates.ts` — date in tutti i modi in cui vengono scritte a mano.
- `src/lib/renewal.ts` — stato del rinnovo per data.
- `src/ui/` — i quattro passi dell'interfaccia (Preact).

## Limiti noti

- File `.xls` (vecchio Excel) e `.ods` non sono letti: salvarli come `.xlsx` o `.csv`.
- Lo stesso soprannome vale per tutti i fogli caricati insieme (se "Tom" in un corso è una persona e
  in un altro un'altra, va abbinato a mano e l'alias diventa "bruciato").
