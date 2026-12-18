# DDCost — indice sperimentale archivio preventivi

Base: `949f7db43ef95ec9a4679f9bf67ea9161ee9cef3`.
Nessun deploy, push, DDL o collegamento a database eseguito per preparare questa patch.

## Design

Il router conserva paginazione keyset (createdAt DESC, id DESC), limite, matcher esatto, accessi e forma del risultato. La ricerca senza testo non cambia. Per le ricerche di almeno 3 unità UTF-16, la modalità opt-in prefiltra per intersezione di massimo 8 trigrammi ASCII hex. I frammenti di 1–2 unità UTF-16 restano sul percorso legacy, senza lunghezza minima richiesta all'utente. Il matcher originale verifica tutti i candidati. La proiezione conserva campi e trasformazioni del matcher, inclusi codici stampati, nomi RAL IT/EN, finiture e fallback ID. Gli alias RAL aggiuntivi e i trigrammi provenienti da campi diversi possono generare falsi candidati, eliminati dal matcher.

L'indice è esterno alla tabella `quotes`: nessuna colonna aggiuntiva nei risultati e nessun impatto sul token di modifica `quoteWriteToken`. L'impronta SHA2 di JSON_ARRAY(client,reference,dataJson) è calcolata in TiDB sia durante la costruzione sia durante le query. Uno stato mancante, vecchio, o con impronta diversa rende sempre il preventivo candidato, anche dopo import, rinomina gruppi o aggiornamenti nello stesso secondo. L'indice e lo stato vengono scritti atomicamente in una transazione per preventivo. Il limite di 30.000 trigrammi unici non tronca silenziosamente: i record eccedenti o con estrazione problematica restano nel percorso legacy.

## Installazione SOLO su copia di collaudo

1. `git checkout 949f7db43ef95ec9a4679f9bf67ea9161ee9cef3` in una copia separata; `git apply --check /path/ddcost-quote-search.patch`, poi `git apply /path/ddcost-quote-search.patch`.
2. Installare dipendenze già previste dal progetto. `npm run check`, `npm run test`, `npm run build`. Nessun nuovo pacchetto.
3. Verificare su copia: `SELECT VERSION(); SHOW INDEX FROM quotes;` e `SELECT SHA2(JSON_ARRAY('cliente',NULL,'{}'),256);`. Applicare manualmente `db/quote-search-index.sql` alla copia. Se non esiste indice equivalente, valutare `CREATE INDEX ddcost_quotes_created_id ON quotes (createdAt,id);`. Non aggiungere indici duplicati. DDL separato da Drizzle: non eseguire `db:push` per questa patch. Le due tabelle sono gestite da questa DDL esplicita, non dallo schema Drizzle; eventuali future sincronizzazioni schema devono tenerne conto.
4. Compilare i tool con Node 22 ed esbuild già presente:

```sh
mkdir -p .ddcost-tools
./node_modules/.bin/esbuild scripts/rebuild-quote-search-index.ts scripts/benchmark-quote-search-index.ts --bundle --platform=node --format=esm --packages=external --outdir=.ddcost-tools --out-extension:.js=.mjs
```

5. Impostare `QUOTE_SEARCH_INDEX_DATABASE_URL` **solo** con connessione al clone di collaudo, tramite ambiente sicuro (non scrivere credenziali nel repo). Eseguire `node .ddcost-tools/rebuild-quote-search-index.mjs --apply`. L'operazione non altera `quotes`. Ripetibile: ricalcola solo record mancanti, obsoleti o con versione diversa. Esegue commit per singolo record; si può interrompere/riprendere. Eseguire di nuovo dopo import o modifiche, e valutare una cadenza di manutenzione; la ricerca rimane corretta anche prima del refresh. Non attivare alcun job automatico con questa patch.
6. Benchmark read-only sul clone senza scritture concorrenti:

```sh
node .ddcost-tools/benchmark-quote-search-index.mjs 'FCA00504' 'RAL9010' 'bianco puro' 'codice-inesistente' 'a' '01'
```

Il tool confronta 20 esecuzioni per modalità dopo warmup, alternando l'ordine, verifica identità degli ID (ordine compreso), e riporta p50/p95, righe e query applicative, byte JSON (non overhead di rete). Aggiungere query con note, revisioni, caratteri speciali, risultati molto vecchi e comuni. Su TiDB eseguire anche EXPLAIN / EXPLAIN ANALYZE delle query effettive e misurare RU e dimensione tabelle. Testare contemporaneità con saveDraft, finalizeDraft, update, saveRevision, createRevision, create, setOutcome, delete, renameProductGroup, import legacy. Il refresh non va eseguito contro la produzione senza una decisione separata.
7. Solo dopo esito positivo, abilitare sul processo di collaudo `DDCOST_QUOTE_SEARCH_INDEX=1`. Default disattivato. Per rollback impostare la variabile a 0 e riavviare il processo in un'eventuale finestra autorizzata; non serve annullare dati. Non effettuare deploy come parte del presente intervento.

## Gate di accettazione proposti

- Tutti i test esistenti e nuovi, TypeScript e build verdi; zero divergenze su ID, ordine e limite rispetto al matcher legacy.
- Su clone rappresentativo, misurare p95 e RU a 1k/10k/50k record; obiettivo indicativo: p95 almeno 30% inferiore per ricerche rare/negative, nessuna regressione significativa per query comuni (soglia proposta 10%). Non attivare se non raggiunti.
- Verificare spazio indice, durata rebuild, CPU/RU, letture e carico concorrente. Controllare `indexed`, `skipped` e numero di record stale; eventuali orfani (preventivi cancellati) non entrano nei risultati ma vanno rimossi con manutenzione separata, a scritture sospese. Non manipolare manualmente i grammi di un record con stato valido: in caso di dubbio azzerare entrambe le tabelle a feature flag spento e ricostruire.
- Incrementare `SEARCH_INDEX_VERSION` se cambiano campi, normalizzazione, dizionario RAL o helper di stampa. Non eliminare la protezione impronta senza inventario completo di tutti i writer, migrazioni/import e un meccanismo atomico di invalidazione.

## Limiti noti

Il guard SHA2 comporta ancora letture/hash lato TiDB, e l'OR potrebbe condurre a un piano non selettivo; non è promessa di complessità sublineare lato database. La riduzione dimostrata riguarda candidati/JSON applicativi; i tempi del benchmark sintetico in RAM non rappresentano tempi di produzione. Un indice a trigrammi aumenta lo spazio e il costo di ricostruzione. Nessuna modifica automatica ai writer, refresh esplicito; finché non aggiornato un record stale resta corretto ma viene trasferito al matcher. Nessuna pulizia orfani automatica. Se la feature è attivata prima della DDL, le query falliscono: mantenere flag spento fino a verifica delle tabelle. Non utilizzare modalità FTS preview o trigger. La suite completa e il piano SQL TiDB non sono stati eseguiti durante la preparazione (checkout e rete pacchetti non disponibili nel runtime). La patch è una proposta da validare, non una release.

## Test locali riproducibili senza dipendenze

`node --experimental-strip-types --test scripts/quote-search-grams.test.mjs`

Test eseguiti: proprietà substrings/trigrammi, benchmark sintetico 50k, simulazione SQLite di stato mancante/stale/versione, inclusa modifica solo del cliente e cancellazione. I test Vitest con helper reali e SQL prodotto da Drizzle sono inclusi ma da eseguire nel checkout completo.
