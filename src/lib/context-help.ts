export type HelpTopic={title:string;description:string;example?:string;formula?:string;bandelle?:boolean};
type Entry=[RegExp,string,string?];
const entries:Entry[]=[
  [/tempo di preparazione|preparazione del preventivo|tempo inattivo|conteggio|continua a contare|^pausa$|^riprendi$/, "Il contatore somma il tempo dedicato a preparare il preventivo. Puoi fermarlo e riprenderlo. Dopo 10 minuti senza operazioni scegli se includerli. A ogni esportazione scegli se mostrare il tempo completo nel PDF. I tempi parziali restano interni e i costi non cambiano.", "Se lavori 25 minuti, salvi una bozza e il giorno dopo lavori altri 35 minuti, il PDF indica 1 ora."],
  [/ho finito|completa preventivo|salva preventivo/, "Conferma che la preparazione è conclusa. DDCost controlla i campi obbligatori e registra il tempo di preparazione. Se hai ancora verifiche da fare, scegli la bozza."],
  [/salva bozza|riprenderò più tardi/, "Conserva quanto hai inserito, anche se mancano dei dati. Il tempo già lavorato resta associato al preventivo e potrai riprendere la preparazione in seguito."],
  [/continua a lavorare|continua a compilare|resta qui/, "Torna al documento per completarlo. Nessuna modifica viene salvata o scartata."],
  [/esci senza salvare|abbandona/, "Lascia la pagina scartando le modifiche successive all’ultimo salvataggio. Se devi riprendere il lavoro, conserva prima una bozza."],
  [/sovrascrivi/, "Aggiorna la versione aperta mantenendo numero e revisione. Per conservare anche la versione precedente scegli una nuova revisione."],
  [/salva nuova versione|salva revisione|nuova revisione/, "Crea una revisione dello stesso documento e conserva la precedente per i confronti.", "Se il cliente cambia quantità dopo aver ricevuto la prima offerta, puoi conservare entrambe le versioni."],
  [/ripristina prezzi originali/, "Toglie i gruppi e il totale personalizzato dall’anteprima. Conferma con Applica per tornare ai prezzi precedenti al riequilibrio. Gli eventuali prezzi manuali delle singole righe restano validi."],
  [/escludi dal riequilibrio|prezzo modificabile dal riequilibrio/, "Una riga esclusa conserva il suo prezzo. Puoi così tenere fermi articoli che hai già concordato con il cliente."],
  [/ripartizione attrezzaggi|metodo di riequilibrio/, "Puoi dividere gli attrezzaggi tra i pezzi del gruppo, ordinare i prezzi dal più basso al più alto oppure fissarne alcuni e distribuire il residuo sulle altre righe."],
  [/incremento|incrementi/, "Stabilisce di quanto aumenta ciascun prezzo rispetto al precedente. Il prezzo iniziale è calcolato tenendo conto delle quantità e del totale da mantenere.", "Con il 10% e un primo prezzo di 10 €, il secondo è 11 € e il terzo 12,10 €."],
  [/prezzo fissato|residuo da distribuire/, "Fissa il prezzo del singolo pezzo. Lascia libero almeno un altro prezzo per assorbire la differenza, salvo che i prezzi inseriti raggiungano già il totale."],
  [/da distribuire|totale diverso|totale personalizzato|attribuisci la differenza/, "Indica quanto aggiungere o togliere al totale di partenza. Con più gruppi scegli quale assorbe la differenza. Le altre famiglie mantengono il proprio importo."],
  [/totale analitico|analitico\/pz/, "È il prezzo calcolato dai costi di produzione, dalle spese generali e dal margine, prima di eventuali rettifiche commerciali."],
  [/da mantenere|dopo le modifiche|proposto\/pz|subtotale del gruppo/, "Confronta l’importo di partenza con i prezzi proposti, moltiplicati per le rispettive quantità. I supplementi RAL vengono calcolati dopo il riequilibrio."],
  [/sotto costo/, "Il prezzo proposto è inferiore al costo completo di quella riga. Verifica il risultato dell’intero ordine e il rischio di una conferma parziale."],
  [/gruppo merceologico|crea nuovo gruppo|rinomina gruppo|rinomina in tutti/, "La famiglia merceologica identifica prodotti confrontabili. Rinominarla può aggiornare i documenti che la usano. Per il riequilibrio scegli solo articoli omogenei.", "Bandelle e cardini appartengono a famiglie diverse."],
  [/trattamenti già inclusi|già inclusi nelle ore/, "Attiva questa voce quando il tempo dei trattamenti è già compreso nelle ore di lavoro. In questo modo eviti di conteggiarlo due volte.", "Se le 3 ore totali comprendono 30 minuti di verniciatura interna, lascia la voce attiva. Per una fattura esterna separata disattivala."],
  [/trattament|separati per prodotto|un costo complessivo/, "Scegli una sola modalità. Puoi inserire un costo per pezzo su ciascuna riga oppure un importo comune da dividere tra i pezzi. Se il lavoro è già conteggiato nelle ore, usa l’opzione dedicata.", "Un trattamento esterno di 90 € su 45 pezzi pesa 2 € per pezzo."],
  [/imputazione ore|attribuire le ore|modalità.*lavor/, "Indica il tempo totale dell’offerta oppure quello di ciascun lotto. Con un solo prodotto i due valori coincidono. Le ore complessive si distribuiscono in proporzione ai pezzi."],
  [/attrezzagg|attrezz\. pz|setup/, "È il tempo per predisporre la macchina o cambiare attrezzatura per un lotto. Il costo si divide per i pezzi del lotto.", "Con 45 € di attrezzaggio, la quota è di 22,50 € su 2 pezzi e 1,50 € su 30 pezzi."],
  [/progettazione/, "Il tempo di progettazione moltiplicato per la tariffa dà il costo tecnico comune. Il modello attuale lo distribuisce tra i pezzi con costificazione, escludendo serie e forfait.", "2 ore a 50 €/h su 100 pezzi incidono per 1 € a pezzo."],
  [/costo.*(ora|€\/h|lavoro)|tariffa|€\/min/, "È il costo di un’ora di manodopera usato per valorizzare il tempo di produzione. Il valore al minuto si ottiene dividendo per 60.", "Con 24 €/h, 15 minuti costano 6 €."],
  [/ore.*lavor|lavor.*ore|ore totali|ore attribuite/, "Inserisci le ore necessarie alla produzione del lotto o dell’intera offerta, secondo la modalità scelta. Il campo accetta due decimali e mostra ore e minuti.", "1,5 significa 1 ora e 30 minuti. Per 1 ora e 45 minuti scrivi 1,75."],
  [/costo primo|costo diretto/, "Somma i costi diretti di produzione per pezzo, prima delle spese generali e del margine."],
  [/spese gen|ricarico/, "È la quota aggiunta al costo diretto per coprire i costi generali dell’azienda.", "Con un costo diretto di 10 € e spese del 75%, il costo completo è 17,50 €."],
  [/full cost|costo completo/, "È il costo per pezzo comprensivo delle spese generali. Confrontalo con il prezzo netto di vendita per capire quanto rimane."],
  [/margine lordo/, "Misura quanto resta del prezzo dopo i costi diretti, prima di coprire le spese generali."],
  [/margine|prezzo min/, "Il margine netto è la quota del prezzo di vendita che resta dopo il costo completo. Il margine desiderato serve a calcolare il prezzo. Quello effettivo tiene conto delle rettifiche.", "Con costo completo di 8 € e margine desiderato del 20%, il prezzo è 10 €. Restano 2 €."],
  [/prezzo manuale|netto manuale/, "Imposta direttamente il prezzo per pezzo. Svuota il campo per tornare al prezzo calcolato. Verifica l’effetto sul margine."],
  [/generare lordo|listino lordo|lordo.*sconto/, "Ricava il prezzo di listino da cui partire per ottenere il netto già calcolato dopo gli sconti.", "Per ottenere 54 € netti con sconti 40+10 occorre un listino di 100 €."],
  [/scont/, "Gli sconti successivi si applicano uno dopo l’altro all’importo residuo.", "Da 100 €, con 40+10 si passa prima a 60 € e poi a 54 €."],
  [/forfait/, "Inserisci un importo totale concordato per la voce. La riga resta fuori dalla ripartizione delle ore, dei costi comuni e del riequilibrio."],
  [/sconfezionamento/, "Tiene conto del costo aggiuntivo per fornire una quantità che richiede l’apertura della confezione standard."],
  [/di serie|prezzo unitario base/, "Usa il prezzo di vendita già disponibile per un articolo di serie. Puoi applicare lo sconto previsto senza ricostruire il costo di produzione."],
  [/totale riga|totale prodotto|totale lotto/, "È il valore della fornitura per questa riga o lotto, ottenuto dal prezzo netto unitario e dalla quantità.", "30 pezzi a 12 € valgono 360 €."],
  [/totale preventivo|totale documento|totale offerta/, "È la somma degli importi finali delle righe, compresi gli eventuali supplementi applicati all’offerta. Rivedila prima di inviare la proposta."],
  [/prezzo netto|prezzo finale|prezzo di vendita|prezzo unitario/, "È il prezzo finale di un pezzo, dopo le rettifiche e gli eventuali sconti o supplementi. Moltiplicato per i pezzi dà il valore della riga."],
  [/quantit|quanti pezzi|prodotti \/ pezzi|numero di pezzi/, "Indica quanti pezzi comprende la riga. La quantità determina il totale e l’incidenza per pezzo dei costi fissi.", "Con 30 pezzi un costo fisso di 60 € incide per 2 € a pezzo."],
  [/oggetto.*modifica|nuovo oggetto|modifica nome/, "Specifica quali aspetti del prodotto standard cambiano per questa richiesta. Puoi indicarne diversi o aggiungere una voce mancante.", "Per una bandella su misura puoi indicare lunghezza e foratura."],
  [/genera codice|temporane|progressivo automatico|suffisso/, "Identifica un articolo su misura prima che abbia un codice definitivo. Controlla famiglia, materiale e finitura prima di confermare il codice."],
  [/codice articolo|^codice$|codice prodotto/, "Identifica l’articolo esatto. Controlla che il codice corrisponda alla variante, al materiale e alla finitura richiesti."],
  [/goffrat|verniciatura|\bral\b|cambio colore/, "Indica il colore e la finitura richiesti. Verifica i supplementi per articolo e il costo di cambio colore applicato una sola volta all’ordine.", "Se il cliente richiede RAL 9010, selezionalo e verifica il codice verniciato presentato nel PDF."],
  [/inox|aisi/, "Seleziona la qualità dell’acciaio inox prevista dal disegno o dal capitolato. La scelta distingue, per esempio, AISI 304 e AISI 316."],
  [/peso|geometria|materiale.*kg|costo.*materiale|materia prima/, "Quando conosci il costo del materiale per pezzo puoi inserirlo direttamente. Altrimenti usa forma, dimensioni e prezzo al kg per valorizzare il peso.", "Un pezzo da 0,25 kg con materiale a 4 €/kg costa 1 €."],
  [/materiale/, "Indica il materiale con cui verrà realizzato il pezzo. Serve a identificare la variante e a determinare i dati tecnici da compilare."],
  [/riferimento interno/, "Inserisci un riferimento utile a rintracciare il documento in azienda, per esempio il numero della pratica."],
  [/riferimento cliente|riferimento.*offerta/, "Riporta il riferimento fornito dal cliente per riconoscere la sua richiesta, per esempio cantiere o numero del disegno."],
  [/consegna|settimane/, "Indica il tempo previsto dalla conferma scritta dell’ordine. Lascia vuoto se il termine è ancora da concordare.", "Inserendo 3, il PDF riporta una consegna stimata di 3 settimane."],
  [/note cliente|note da mostrare/, "Questo testo può comparire nella copia del cliente. Inserisci solo informazioni che vuoi condividere con lui."],
  [/note fornitori/, "Promemoria per gli aspetti da concordare con i fornitori. Rimane escluso dal PDF cliente."],
  [/note generali|note interne/, "Usa questo spazio per informazioni di lavoro riservate. Restano fuori dalla copia destinata al cliente."],
  [/cliente|ragione sociale/, "Indica l’azienda o la persona a cui è destinata la proposta. Il nominativo permette anche di ritrovare il documento in archivio."],
  [/descrizione/, "Descrivi in modo riconoscibile l’articolo o la lavorazione. Specifica le caratteristiche che distinguono questa riga dalle altre.", "Bandella dritta da 250 mm, finitura nera goffrata."],
];
const actions:Entry[]=[
  [/riduci menu|espandi menu/, "Mostra o nasconde i nomi delle sezioni per lasciare più spazio alla pagina di lavoro. DDCost ricorda la scelta su questo dispositivo."],
  [/^home$/, "Torna alla pagina iniziale con i collegamenti ai moduli di DDCost."],
  [/^esci$/, "Chiude la sessione dell’account. Salva il lavoro prima di uscire, soprattutto se stai compilando una bozza."],
  [/notifiche|documenti condivisi/, "Consulta i documenti che i colleghi hanno reso disponibili per il passaggio al commerciale. Apri la voce per leggere i dettagli."],
  [/associat.*progetto|^progetto$|riferimento \/ progetto/, "Collega il documento alla commessa o al progetto a cui si riferisce. Usa lo stesso riferimento per ritrovare le richieste collegate."],
  [/^rif\. offerta/, "Inserisci il riferimento con cui riconoscere questa offerta, ad esempio il numero della richiesta del cliente."],
  [/genera preventivo per cliente finale|pdf distributore|cliente finale/, "Prepara le due copie destinate al cliente finale e al distributore. Verifica il prezzo assegnato a ciascuno prima di esportarle."],
  [/scegli prodotto da cicli/, "Richiama il ciclo standard da cui ricavare costi e prezzi per i lotti dell’offerta. Verifica di aver selezionato la revisione desiderata."],
  [/nuova offerta|salva offerta/, "Gestisci la proposta commerciale per i prodotti standard. Includi solo i lotti e le condizioni che vuoi sottoporre al cliente."],
  [/nuovo preventivo/, "Inizia una proposta su misura. Imposta i prodotti e i costi comuni. Il tempo di preparazione viene registrato separatamente."],
  [/gener.*listin/, "Calcola il prezzo lordo da mostrare prima degli sconti. Verifica quali righe e lotti sono selezionati prima di applicarlo."],
  [/mostra eliminati/, "Mostra anche le versioni rimosse dall’archivio corrente, così puoi individuare una revisione da recuperare."],
  [/nuovo ciclo|aggiungi riga al ciclo/, "Definisci le voci necessarie a produrre un articolo. Aggiungi materiali, componenti e fasi di lavoro e verifica il costo per ciascun lotto."],
  [/importa ciclo esistente/, "Parti dalle righe di un ciclo già presente in archivio. Controlla le quantità e le lavorazioni prima di ricalcolare."],
  [/rimuovi lotto|lotto simulato|^\+ lotto/, "Gestisci le quantità da confrontare nella simulazione. La riga di ciascun lotto mostra come cambiano costo e prezzo minimo per pezzo."],
  [/^nr$|^nr\.|numero componenti/, "Indica quante unità di questo componente servono per realizzare un pezzo dell’assieme.", "Se ogni cerniera usa due ribattini, indica 2."],
  [/valore categoria/, "Somma dei costi della categoria indicata per il lotto corrente. Apri le singole righe del ciclo per capire quali voci incidono di più."],
  [/tempo di confezionamento/, "Indica il tempo necessario per imballare i pezzi. Controlla se è già compreso in un’altra lavorazione prima di aggiungerlo."],
  [/^totale$|^righe$|^azioni$|^numero$|^data creazione$|^rev\.|^id$/, "Questa colonna si riferisce al documento della stessa riga. Verifica il numero e la revisione prima di aprirlo, copiarlo o modificarlo."],
  [/preventivi vinti|preventivi persi|preventivi in attesa|preventivi definitivi/, "Riepiloga numero o valore dei preventivi definitivi con questo esito. Le bozze restano escluse e la ricerca nell’elenco non cambia il riepilogo."],
  [/gestione listini/, "Apre le tabelle dei prezzi della linea selezionata. Puoi provare una variazione percentuale sulle celle scelte prima di salvare."],
  [/zanca|zancatura/, "Identifica la piega che porta le due parti della bandella su piani diversi. Scegli la variante prevista dal disegno e controlla la misura richiesta."],
  [/sormonto/, "Seleziona questa lavorazione solo quando il disegno prevede il sormonto. Il relativo supplemento viene aggiunto al prezzo base del pezzo."],
  [/altre pieghe|rinforzi saldati/, "Segnala questa personalizzazione tra le differenze rispetto al prodotto standard. Verifica il tempo e il materiale necessari nelle voci di costo."],
  [/^aggiungi$/, "Inserisce la nuova voce nell’elenco. Controlla il testo digitato per evitare duplicati."],
  [/^occhio standard|occhio decentrato|posizione occhio/, "Scegli la posizione dell’occhio prevista dal disegno. Se è a misura, verifica la quota con il cliente prima di confermare la produzione."],
  [/accessi colleghi|object id microsoft|email aziendale|accesso abilitato/, "Identifica il collega autorizzato nel sistema aziendale. Verifica l’identità Microsoft e il livello di accesso prima di salvare."],
  [/verifica archivio|migrazione_248/, "Controlla il file di migrazione e i dati attesi prima di procedere. La verifica preliminare lascia invariato l’archivio."],
  [/mai esportate|esporta.*chatgpt|export a chatgpt/, "Prepara le segnalazioni da esaminare. Se non selezioni righe, l’esportazione considera solo quelle mai esportate."],
  [/^selezionati$|seleziona tutt/, "Indica le voci su cui verrà applicata l’azione collettiva. Controlla la selezione prima di confermare."],
  [/^salva$/, "Conserva i dati inseriti. Se hai cambiato i costi, ricalcola e verifica i risultati prima del salvataggio."],

  [/riequilibrio commerciale|quadratura/, "Questa scelta è facoltativa. Se il cliente comprende perché un lotto piccolo costa di più per pezzo, conserva i prezzi analitici. Altrimenti seleziona prodotti omogenei e valuta i nuovi prezzi prima di premere Applica."],
  [/nascondi totale/, "Omette il totale del documento nel PDF cliente. Le singole righe e il preventivo salvato mantengono i loro valori."],
  [/inglese|lingua.*pdf/, "Usa le diciture inglesi nel PDF, compreso l’eventuale messaggio sul tempo dedicato. Controlla le descrizioni e le note libere inserite a mano."],
  [/esporta pdf|stampa|scarica pdf/, "Genera la copia destinata al cliente. Controlla lingua, prezzi, note e allegati inclusi prima di condividerla."],
  [/prepara email|prepara e-mail|invia.*email/, "Prepara il messaggio con il preventivo. Se il dispositivo scarica il PDF, allegalo manualmente prima di inviare l’email."],
  [/aggiungi prodotto|altro prodotto/, "Aggiunge una riga indipendente al preventivo. Inserisci la quantità e le caratteristiche del nuovo articolo."],
  [/copia prodotto|copia.*lotto|scala lotto/, "Copia i dati dell’articolo lasciando libera la nuova quantità. Puoi così confrontare due lotti dello stesso prodotto."],
  [/posizione prodotto|sposta su|sposta giù|sposta riga/, "Cambia la posizione della riga. I dati restano associati all’articolo. Puoi usare le frecce o indicare la posizione quando disponibile."],
  [/elimina prodotto|rimuovi prodotto|elimina riga|rimuovi riga/, "Toglie la riga dal documento. Ricontrolla i totali e la ripartizione dei costi comuni prima di salvare."],
  [/allega file|carica allegat|visualizza allegati|includi.*pdf/, "Gestisci disegni e documenti collegati al preventivo. Controlla quali file sono selezionati per il PDF prima dell’invio."],
  [/zoom|^100%$/, "Cambia l’ingrandimento dell’anteprima. Il documento originale mantiene le sue dimensioni."],
  [/copia per email|copia.*cliente|^copia$/, "Copia negli appunti il testo da incollare in un messaggio o documento. Verifica il contenuto prima dell’invio."],
  [/ricalcola|calcola prezzo/, "Aggiorna i risultati con i dati inseriti. Controlla il totale e le singole voci prima di utilizzare il prezzo."],
  [/opzioni avanzate/, "Mostra i campi facoltativi del percorso guidato, come riferimenti, costi e note. I dati inseriti restano disponibili anche se richiudi le opzioni."],
  [/wizard|visualizzazione cellulare|vista completa/, "Passa tra la compilazione guidata, un passaggio alla volta, e la pagina completa. I dati già inseriti rimangono nel documento."],
  [/converti.*modello|converti progettazione/, "Passa dal calcolo storico al modello con costi comuni. Confronta gli importi prima di salvare una nuova versione."],
  [/scarica.*dati|backup/, "Scarica una copia dei dati disponibili per l’archiviazione. Conservala in una posizione aziendale protetta."],
  [/cerca|filtra|ricerca/, "Restringi l’elenco ai risultati pertinenti. Prova con una parte del codice, della descrizione o del riferimento. Cancella il filtro per tornare all’elenco completo."],
  [/cancella.*(tkt|segnalazione)/, "Archivia la segnalazione che non richiede interventi. Dopo la conferma sparirà dal registro, dai conteggi e dai prossimi export."],
  [/crea.*segnalazione|segnala|feedback/, "Descrivi cosa stavi facendo, quale risultato ti aspettavi e cosa è successo. Aggiungi un’immagine se rende più chiaro il problema."],
  [/salva accesso|permessi|abilita.*collega/, "Definisce quali funzioni può utilizzare il collega. Controlla destinatario e permessi prima di confermare."],
  [/invia al commerciale|collega destinatario|condividi/, "Scegli il collega a cui rendere disponibile la proposta commerciale. Controlla il documento salvato e il destinatario prima di procedere."],
  [/acc(e|o)di|login|microsoft/, "Entra con l’account aziendale abilitato a DDCost per accedere ai documenti e alle funzioni disponibili per il tuo profilo."],
  [/logout|disconnetti|esci dall/, "Termina la sessione dell’account corrente. Salva prima i documenti su cui stai lavorando."],
  [/duplica/, "Crea una copia di partenza e conserva l’originale. Prima di salvarla verifica cliente, riferimenti, quantità e prezzi."],
  [/elimina revisione|recupera revisione/, "Gestisce la singola versione selezionata. Controlla il numero di revisione per evitare di intervenire sul documento sbagliato."],
  [/esporta|scarica/, "Prepara una copia dei dati selezionati sul dispositivo. Verifica i filtri e la selezione prima di condividerla."],
  [/^avanti|passo successivo|pagina successiva/, "Passa alla schermata successiva. Se la compilazione si ferma, controlla il campo segnalato."],
  [/indietro|pagina precedente|passo precedente/, "Torna al passaggio precedente per controllare i dati già inseriti."],
  [/^torna|archivio/, "Riapre l’elenco dei documenti. Se stai lavorando su modifiche importanti, salvale prima di uscire."],
  [/^annulla|^chiudi|^close$|^no$/, "Chiude l’operazione senza confermare nuove modifiche."],
  [/^modifica|^apri/, "Apre i dettagli della voce selezionata. Per conservare le variazioni usa il comando di salvataggio disponibile."],
];
const technical:Entry[]=[
  [/attrezzatur.*dedicat/, "Indica le attrezzature necessarie soltanto per questo articolo. Verifica su quanti pezzi ripartire il costo."],
  [/riduzione|risparmio|obiettivo di costo/, "Stima di quanto dovrebbero diminuire i costi per ottenere il margine richiesto al prezzo di mercato scelto."],
  [/prezzo.*mercato/, "Inserisci il prezzo che ritieni praticabile sul mercato. Il confronto con il costo completo mostra se resta il margine desiderato."],
  [/costo industriale|costo riga|costo della riga/, "Costo di produzione delle voci incluse nella simulazione per il lotto scelto. Tiene conto di materiali, fasi interne, lavorazioni esterne e quote fisse."],
  [/costi fissi|quota fissa/, "Costi sostenuti per predisporre il lotto. La quota per pezzo diminuisce al crescere della quantità.", "Un costo di 80 € equivale a 4 € su 20 pezzi e 0,80 € su 100."],
  [/simula|escludi.*calcolo|includi.*calcolo/, "Prova l’effetto dell’inclusione o esclusione della voce nel costo del ciclo. Verifica quali righe partecipano alla simulazione."],
  [/livello|sgancia|assieme|sottogruppo/, "Il livello indica a quale assieme appartiene una voce. Controlla le quantità del gruppo prima di spostare o sganciare un componente."],
  [/categoria|tipo voce|tipo di costo/, "Distingue materiali, componenti, fasi di lavoro e altri costi. La categoria determina quali dati servono per calcolare la voce."],
  [/pezzi.*min|pz\/min|produttivit|cadenza/, "Indica quanti pezzi si completano in un minuto. Serve per stimare il tempo richiesto dal lotto.", "A 5 pezzi al minuto, 100 pezzi richiedono 20 minuti di lavoro."],
  [/inefficienza/, "Tiene conto delle perdite di tempo rispetto alla produzione teorica, per esempio piccole fermate durante la lavorazione."],
  [/lotto|fascia quantità/, "È il numero di pezzi prodotti insieme. Confronta più lotti per vedere come cambiano il costo unitario e la fascia di prezzo."],
  [/mappatura|colonna|intestazion.*foglio/, "Associa una colonna del file Excel al dato corrispondente in DDCost. Verifica le unità nell’anteprima.", "La colonna con il codice articolo va collegata al codice, non alla descrizione."],
  [/template|modello di importazione|profilo.*import/, "Conserva le associazioni tra colonne e campi per altri file con la stessa struttura. Verifica il risultato prima di riutilizzare il modello."],
  [/excel|importa|foglio|carica file|file zip/, "Seleziona il file da leggere e controlla i dati riconosciuti. Confronta nell’anteprima almeno una riga con il file originale prima di confermare."],
  [/variazione percentuale|applica in anteprima|aumento|varia.*prezzi/, "Modifica in anteprima i prezzi selezionati indicando una variazione positiva o negativa. Controlla i risultati prima di salvare il listino.", "Un aumento del 5% porta un prezzo di 20 € a 21 €."],
  [/listino|prezzo base/, "Prezzo di riferimento per l’articolo e la fascia di quantità selezionati. Verifica gli eventuali supplementi e sconti che portano al netto."],
  [/spalla|punta|fori vite|numero.*fori/, "Conta i fori del tratto richiesto. Nelle bandelle snodate la spalla va dall’occhio allo snodo e la punta dallo snodo all’estremità."],
  [/collo|misura inserita/, "Inserisci la misura richiesta in millimetri. Controlla quale misura di listino è stata utilizzata per determinare il prezzo."],
  [/occhio|diametro|ø/, "Verifica sul disegno la misura o la posizione richiesta. Per una bandella controlla l’accoppiamento dell’occhio con il perno."],
  [/lunghezza|larghezza|spessore|altezza|dimensione|\bmm\b/, "Riporta la quota prevista dal disegno in millimetri. Verifica l’unità di misura prima del calcolo.", "Per una lunghezza di 25 cm inserisci 250 mm."],
  [/supplement|maggiorazione|rinforzo/, "Costo aggiuntivo per una caratteristica diversa dalla configurazione di base. Verifica se l’importo si applica al pezzo o all’intera fornitura."],
  [/tipologia|tipo di bandella|bandell/, "Scegli la variante che corrisponde al disegno. La scelta determina quali misure, lavorazioni e prezzi di listino utilizzare."],
  [/esito|accettat|rifiutat/, "Registra la risposta del cliente per distinguere le proposte aperte da quelle concluse e aggiornare le statistiche commerciali."],
  [/gravità|priorità/, "Indica l’impatto del problema sul lavoro. Una funzione che blocca il salvataggio richiede maggiore priorità di un difetto grafico."],
  [/trasporto|pagamento/, "Riporta le condizioni concordate con il cliente. Verifica che siano aggiornate prima di condividere il documento."],
];
// Keep field guidance for technical and pricing decisions, never for a generic control.
const fieldTopics = [
  /ore.*lavor|lavor.*ore|ore totali|ore attribuite|attrezzagg|setup|progettazione|trattament|confezionamento|produttivit|pezzi.*min|pz\/min|inefficienza/,
  /costo.*(ora|€\/h|lavoro)|tariffa|€\/min|spese gen|ricarico|margine|prezzo manuale|netto manuale|prezzo.*mercato|sconto|forfait/,
  /metodo di riequilibrio|incremento|prezzo fissato|totale diverso|totale personalizzato|attribuisci la differenza/,
  /peso|geometria|costo.*materiale|materia prima|numero componenti|^nr\.?$|tipo voce|tipo di costo|^categoria|^lotto (default|voce)|^lotto \(pezzi\)|^quantità( lotto.*)?$/,
  /tipo di bandella|posizione occhio|diametro|ø|sormonto|spalla|punta|fori vite|collo.*mm|lunghezza.*mm|larghezza.*mm|spessore.*mm/,
];
export function hasFieldHelp(title:string) {
  const key=title.toLocaleLowerCase("it");
  return fieldTopics.some(pattern=>pattern.test(key));
}

const modules:Record<string,string>={
  cicli:"i cicli di produzione",offerte:"le offerte commerciali",preventivi:"i preventivi una tantum",
  "bandelle-t":"le bandelle a T","bandelle-veneta":"le bandelle alla veneta",
  "importa-storico":"l’importazione dello storico",commerciale:"il passaggio al commerciale",
  segnalazioni:"il registro delle segnalazioni",login:"l’accesso a DDCost"
};

export function helpFor(title:string,path:string,kind:string,formula?:string,hint?:string,balance=false):HelpTopic{
  const name=title.trim(), key=name.toLocaleLowerCase("it");
  const section=path.split("/")[1];
  const result=(description:string,example?:string):HelpTopic=>({title:name,description,example,formula});
  if(section==="cicli"){
    if(/scarica modello excel/.test(key))return result("Scarica un file con 20 schede per simulare i costi senza connessione. Rinomina ogni scheda usata con il codice articolo e compila le celle azzurre. Lascia intatte quelle che non usi.", "Per due bandelle di lunghezze diverse usa BAND100 e BAND150. DDCost le riconoscerà come due cicli separati.");
    if(/importa excel|workbook excel/.test(key))return result("Scegli il modello compilato per confrontare i risultati e decidere quali cicli salvare. I file storici aprono il percorso guidato.");
    if(/seleziona solo i nuovi codici/.test(key))return result("Seleziona in blocco i fogli validi senza corrispondenze in archivio. Per ogni codice già presente puoi poi autorizzare una nuova revisione.");
    if(/autorizzo una nuova revisione/.test(key))return result("Aggiunge una revisione solo dopo la conferma finale. La revisione precedente resta in archivio e i preventivi collegati conservano i loro dati.");
    if(/salva cicli selezionati/.test(key))return result("Ricontrolla i codici e salva insieme le schede selezionate dopo la conferma. Se una scheda non supera i controlli, il salvataggio viene annullato per tutte.");
    if(/simulazioni e dati del foglio/.test(key))return result("Confronta i prezzi per i lotti alternativi e verifica ogni valore inserito attraverso il suo indirizzo Excel.");
  }
  if(balance){
    if(key==="applica")return result("Trasferisce i prezzi proposti al preventivo. Il salvataggio del documento resta separato. Per annullare il riequilibrio puoi ripristinare i prezzi originali.");
    if(key==="rimuovi gruppo")return result("Annulla la ripartizione di questo gruppo e libera i suoi prodotti. Il preventivo mantiene tutte le righe.");
    if(/sposta su|sposta giù/.test(key))return result("Sposta la riga nella scala dei prezzi, dal più basso al più alto. L’ordine delle righe nel preventivo rimane invariato.");
    if(/^\+|nome gruppo/.test(key))return result("Crea un gruppo di prodotti confrontabili. Puoi togliere singole righe. Il subtotale delle altre famiglie resta invariato.");
    if(kind==="checkbox"&&!/totale/.test(key))return result("Seleziona soltanto i prodotti da confrontare. Le righe di altre famiglie, quelle bloccate e quelle già assegnate restano escluse.");
    if(kind==="button" && !/annulla|ripristina|chiudi|close/.test(key))return result("Mostra i prodotti di questo gruppo e permette di regolare i prezzi senza modificare gli altri gruppi.");
  }
  if(/riequilibrio commerciale|quadratura|metodo di riequilibrio/.test(key)){
    const entry=[...actions,...entries].find(([re])=>re.test(key))!;
    return {...result(entry[1]),bandelle:true};
  }
  if(section==="preventivi" && /^(occhio|collo|lunghezza|spessore|zanca)$/.test(key) && kind==="checkbox")
    return result("Seleziona questa voce se la variante richiesta modifica "+(key==="occhio"?"l’occhio":"la geometria del prodotto rispetto allo standard")+". Puoi indicare più modifiche e descriverle nella riga.");
  if(section==="segnalazioni" && /stato|tipo|esportazione|nota tecnica/.test(key))
    return result("Individua le segnalazioni da esaminare per stato, categoria o esportazione. La nota tecnica conserva le informazioni utili a chi le elaborerà.");
  if(/salva bozza/.test(key) && section!=="preventivi")return result("Salva il lavoro in corso per poterlo riprendere e completare in un secondo momento.");
  if(section==="cicli" && /attrezzagg/.test(key))return result("Tempo necessario per preparare la macchina prima del lotto. Il costo di questa fase viene diviso per la quantità utilizzata nella simulazione.");
  if(kind==="link" && !/torna|nuovo|nuova|importa/.test(key)){
    if(key.includes("cicli standard"))return result("Definisci le fasi di produzione degli articoli standard e confronta i costi su quantità diverse.");
    if(key.includes("preventivi"))return result("Prepara preventivi su misura o riapri dall’archivio una bozza o una revisione esistente.");
    if(key.includes("offerte"))return result("Costruisci le offerte per i prodotti standard a partire dai cicli, scegliendo lotti, prezzi e sconti.");
    if(key.includes("segnalazioni"))return result("Consulta, filtra e gestisci le richieste di assistenza e miglioramento inviate dagli utenti di DDCost.");
  }
  const found=[...actions,...entries,...technical].find(([re])=>re.test(key));
  if(found)return result(found[1],found[2]);
  if(hint && hint!==name && hint.length>15)return result(hint);
  const scope=modules[section]??"la gestione di DDCost";
  if(/salva|conferma|applica/.test(key))return result("Conferma i dati selezionati per "+scope+". Controlla prima le modifiche e attendi il messaggio di esito.");
  if(/rimuovi|elimina|cancella/.test(key))return result("Rimuove la voce selezionata. Controlla di aver scelto l’elemento corretto prima di procedere.");
  if(/azzera|ripristina|pulisci/.test(key))return result("Riporta la selezione o i valori alla situazione iniziale. Controlla i dati che vuoi conservare prima di procedere.");
  if(kind==="value")return result("Questo valore riassume il dato «"+name+"» per "+scope+". Per verificarlo controlla la riga e la selezione corrente.");
  if(kind==="checkbox" || kind==="radio")return result("Seleziona «"+name+"» quando questa opzione corrisponde alla richiesta. Controlla i campi che diventano disponibili.");
  if(kind==="select")return result("Scegli dalla lista il valore di «"+name+"» adatto alla voce in esame. Le opzioni disponibili dipendono dalla configurazione corrente.");
  if(kind==="button" || kind==="link")return result("Usa «"+name+"» per "+scope+". L’azione riguarda la voce o la selezione corrente.");
  return result("Inserisci il dato «"+name+"» per "+scope+". Verifica il formato indicato e l’eventuale unità di misura.");
}
