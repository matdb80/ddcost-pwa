import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { saveImportDraft } from "../lib/excel-import-draft-storage";
import { parseExcelInWorker } from "../lib/excel-import-worker-client";
import { importStandardCycleModels, standardCycleTemplateUrl } from "../lib/standard-cycle-xlsx";

const price = (value: number) => value.toLocaleString("it-IT", { maximumFractionDigits: 6 });

export default function StandardCycleExcelImport({canSave}: {canSave:boolean}) {
  const [results, setResults] = useState<ReturnType<typeof importStandardCycleModels>>([]);
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const navigate = useNavigate();
  const current = results[selected]?.model;
  useEffect(() => () => active.current?.abort(), []);
  async function load(file?: File) {
    if (!file) return;
    active.current?.abort();
    const ctl = new AbortController();
    active.current = ctl;
    setResults([]); setSelected(0); setError(""); setBusy(true);
    try {
      const book = await parseExcelInWorker(file, ctl.signal);
      if (!ctl.signal.aborted) setResults(importStandardCycleModels(book));
    } catch (e) {
      if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : "Impossibile leggere il modello.");
    } finally {
      if (active.current === ctl && !ctl.signal.aborted) setBusy(false);
    }
  }
  function openDraft() {
    if (!current || !canSave) return;
    try {
      const key = saveImportDraft(current);
      navigate(`/cicli/new?importDraft=${encodeURIComponent(key)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossibile aprire la bozza.");
    }
  }
  return <section className="space-y-3 rounded-lg border p-4">
    <h2 className="font-semibold">Modello Excel DDCost · Cicli standard</h2>
    <p className="text-sm">Scarica il modello, sostituisci i dati dimostrativi e ricarica il file. Le colonne del modello si riconoscono da sole.</p>
    <a className="inline-block rounded border px-3 py-2 text-sm" href={standardCycleTemplateUrl} download>Scarica modello Excel</a>
    <label className="block text-sm">Importa modello DDCost
      <input className="mt-1 block" type="file" accept=".xlsx" disabled={busy} onChange={event => {
        const file=event.target.files?.[0]; event.target.value=""; void load(file);
      }} />
    </label>
    {busy && <p role="status">Lettura del modello…</p>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {current && <div className="space-y-2">
      <label className="block text-sm">Ciclo da aprire
        <select className="ml-2 max-w-full rounded border p-1" value={selected} onChange={event => setSelected(Number(event.target.value))}>
          {results.map(({id,model},i)=><option key={id} value={i}>{model.codice} · {model.descrizione} ({id})</option>)}
        </select>
      </label>
      <p className="text-sm">Lotto {current.lotto} · {current.righe.length} voci · Costo standard {price(current.costo_standard)} €/pz · Prezzo minimo {price(current.prezzo_minimo)} €/pz</p>
      <ul className="max-h-44 overflow-auto text-sm">
        {current.righe.map((r,i)=><li key={i}>{r.descrizione} · {r.categoria}{r.considera === false ? " · esclusa" : ""}</li>)}
      </ul>
      <p className="text-sm">Apri il ciclo per rivedere tutti i campi e salvarlo dall’editor. Il caricamento non modifica l’archivio.</p>
      <button type="button" className="rounded border px-3 py-2 text-sm disabled:opacity-50" onClick={openDraft} disabled={!canSave}>Apri come nuovo ciclo</button>
    </div>}
  </section>;
}
