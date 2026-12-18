import { useRef, useState } from "react";
import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { inputs, version } from "@/lib/standard-cycle-input";
import type { StandardWorkbook } from "@/lib/standard-cycle-xlsx";

const euro = (x: number) =>
  x.toLocaleString("it-IT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 8,
  }) + " €";
const button =
  "rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-50";
export default function StandardCycleExcelImport({
  book,
  onReset,
}: {
  book: StandardWorkbook;
  onReset: () => void;
}) {
  const names = book.items.filter(i => i.model).map(i => i.input.name);
  const archive = trpc.cycle.standardMatches.useQuery(names, {
    enabled: names.length > 0 && !book.errors.length,
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 0,
  });
  const utils = trpc.useUtils();
  const save = trpc.cycle.saveStandardBatch.useMutation();
  const [chosen, setChosen] = useState(new Map<string, string>());
  const [error, setError] = useState("");
  const lock = useRef(false);
  const lookup = (name: string) => archive.data?.find(m => m.name === name);
  const ready =
    !archive.isFetching &&
    !archive.isError &&
    !book.errors.length &&
    !save.isPending;
  const selected = book.items.filter(i => {
    const match = lookup(i.input.name);
    return (
      i.model &&
      match &&
      !match.problem &&
      chosen.get(i.input.name) === (match.current?.token ?? "new")
    );
  });
  const disabled =
    !ready || !selected.length || selected.length !== chosen.size;
  function toggle(name: string, token?: string) {
    setError("");
    setChosen(prev => {
      const next = new Map(prev);
      if (next.get(name) === (token ?? "new")) next.delete(name);
      else next.set(name, token ?? "new");
      return next;
    });
  }
  async function confirmSave() {
    if (lock.current || disabled) return;
    const sheets = selected.map(({ input }) => {
      const current = lookup(input.name)?.current;
      return {
        ...input,
        revision: current
          ? { id: current.id, token: current.token, approved: true as const }
          : null,
      };
    });
    const revisions = sheets.filter(s => s.revision).length;
    if (
      !window.confirm(
        "Confermi il salvataggio di " +
          (sheets.length - revisions) +
          " nuovi cicli e " +
          revisions +
          " nuove revisioni?\n" +
          sheets.map(s => s.name).join(", ") +
          "\nLe revisioni precedenti e i preventivi collegati resteranno invariati."
      )
    )
      return;
    lock.current = true;
    setError("");
    try {
      await save.mutateAsync({
        version,
        source: book.source,
        sheets,
        confirmed: true,
      });
      void utils.cycle.invalidate();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Verifica l’archivio prima di riprovare."
      );
      lock.current = false;
    }
  }
  return (
    <main className="mx-auto max-w-6xl p-4 pb-20 space-y-4 text-slate-800">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link className="text-sm text-emerald-700 underline" to="/cicli">
            Cicli standard
          </Link>
          <h1 className="text-2xl font-semibold">
            {save.data ? "Salvataggio completato" : "Anteprima dei cicli"}
          </h1>
          <p className="text-sm break-all">
            {book.source.fileName} · Modello DDCost v2
          </p>
        </div>
        <button className={button} onClick={onReset} disabled={save.isPending}>
          Carica un altro file
        </button>
      </header>
      {save.data ? (
        <section className="rounded-xl border bg-white p-4">
          <p role="status">Cicli salvati · {save.data.length}</p>
          {save.data.map(r => (
            <Link
              className="block p-2 text-emerald-700 underline"
              key={r.id}
              to={"/cicli/" + r.id}
            >
              Apri {r.code} · Rev. {r.rev}
            </Link>
          ))}
        </section>
      ) : (
        <>
          <p className="text-sm">
            Nessun dato è stato salvato. Controlla le voci e seleziona i fogli
            approvati. Gli importi sono ricalcolati da DDCost per pezzo. Il
            confronto con Excel usa una tolleranza di 0,00000001 €.
          </p>
          {book.errors.map((e, i) => (
            <p key={i} role="alert" className="text-red-800">
              {e}
            </p>
          ))}
          {archive.isFetching && (
            <p role="status">Controllo dei codici in archivio…</p>
          )}
          {archive.isError && (
            <p role="alert">
              Archivio non disponibile.{" "}
              <button className={button} onClick={() => void archive.refetch()}>
                Riprova
              </button>
            </p>
          )}
          {ready && names.length > 1 && (
            <div className="flex flex-wrap gap-2">
              <button
                className={button}
                onClick={() =>
                  setChosen(
                    new Map(
                      names
                        .filter(n => {
                          const m = lookup(n);
                          return m && !m.current && !m.problem;
                        })
                        .map(n => [n, "new"])
                    )
                  )
                }
              >
                Seleziona solo i nuovi codici
              </button>
              <button className={button} onClick={() => setChosen(new Map())}>
                Deseleziona tutti
              </button>
            </div>
          )}
          {book.items.map((item, idx) => {
            const { input, model: m } = item,
              name = input.name,
              match = lookup(name),
              existing = match?.current;
            return (
              <article
                key={idx}
                className="rounded-xl border bg-white p-4 space-y-3"
              >
                <h2 className="font-semibold break-words">
                  {name}
                  {m && " · " + m.descrizione}
                </h2>
                {item.errors.map((e, i) => (
                  <p key={i} role="alert" className="text-sm text-red-800">
                    {e}
                  </p>
                ))}
                {m && (
                  <>
                    <dl className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 text-sm">
                      {Object.entries({
                        "Lotto base": m.lotto,
                        Voci: m.righe.length,
                        Industriale: euro(m.costo_standard),
                        "Full cost": euro(m.full_cost),
                        "Prezzo minimo": euro(m.prezzo_minimo),
                        Setup: input.values.B10,
                      }).map(([k, v]) => (
                        <div key={k}>
                          <dt className="text-slate-500">{k}</dt>
                          <dd className="font-semibold tabular-nums">{v}</dd>
                        </div>
                      ))}
                    </dl>
                    {item.warnings.length > 0 ? (
                      <details className="text-sm bg-amber-50 rounded p-2">
                        <summary className="cursor-pointer">
                          Verifica il confronto con Excel ·{" "}
                          {item.warnings.length} avvisi
                        </summary>
                        {item.warnings.map((w, j) => (
                          <p key={j}>{w}</p>
                        ))}
                      </details>
                    ) : (
                      <p className="text-xs text-emerald-700">
                        {item.compared} valori confrontati con Excel entro la
                        tolleranza.
                      </p>
                    )}
                    <details>
                      <summary className="text-emerald-800 cursor-pointer font-medium">
                        Simulazioni e dati del foglio
                      </summary>
                      <div className="overflow-auto mt-2">
                        <table className="w-full text-right text-sm tabular-nums whitespace-nowrap">
                          <caption className="text-left">
                            {m.lotti_personalizzati?.length
                              ? "Lotti alternativi"
                              : "Lotti predefiniti di DDCost"}
                          </caption>
                          <thead>
                            <tr>
                              {[
                                "Lotto",
                                "Industriale",
                                "Full cost",
                                "Prezzo minimo",
                                "Setup incluso",
                              ].map(t => (
                                <th key={t} className="p-2">
                                  {t}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {m.simulazioni.map(s => (
                              <tr key={s.lotto} className="border-t">
                                {[
                                  s.lotto,
                                  euro(s.costo_standard),
                                  euro(s.full_cost),
                                  euro(s.prezzo_minimo),
                                  euro(s.attrezzaggio_pz),
                                ].map((t, i) => (
                                  <td key={i} className="p-2">
                                    {t}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <dl className="mt-4 max-h-80 overflow-auto text-sm">
                        {Object.entries(input.values).map(([a, v]) => (
                          <div
                            key={a}
                            className="grid grid-cols-[3rem_1fr_1fr] gap-1 border-t py-1"
                          >
                            <dt>{a}</dt>
                            <dd>{inputs.get(a)}</dd>
                            <dd className="break-words">
                              {a === "B8" || a === "B9"
                                ? Number(v).toLocaleString("it-IT", {
                                    style: "percent",
                                    maximumFractionDigits: 8,
                                  })
                                : typeof v === "number"
                                  ? v.toLocaleString("it-IT", {
                                      maximumSignificantDigits: 15,
                                    })
                                  : v}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                    {match?.problem ? (
                      <p role="alert" className="text-red-800">
                        {name} · Codice articolo · {match.problem}
                      </p>
                    ) : (
                      match && (
                        <>
                          {existing && (
                            <p className="rounded bg-sky-50 p-2 text-sm">
                              Già in archivio ·{" "}
                              <Link
                                to={"/cicli/" + existing.id}
                                target="_blank"
                                rel="noopener"
                                className="underline"
                              >
                                {existing.code} · {existing.description} · Rev.{" "}
                                {existing.rev}
                              </Link>
                            </p>
                          )}
                          <label className="inline-flex items-center gap-2 text-sm font-medium">
                            <input
                              type="checkbox"
                              disabled={!ready}
                              checked={selected.includes(item)}
                              onChange={() => toggle(name, existing?.token)}
                            />
                            {existing
                              ? "Autorizzo una nuova revisione di " +
                                name +
                                " (rev. " +
                                (existing.rev + 1) +
                                ")"
                              : "Crea il ciclo " + name}
                          </label>
                        </>
                      )
                    )}
                  </>
                )}
              </article>
            );
          })}
          <footer className="sticky bottom-2 bg-white shadow-lg rounded-xl border p-3 flex flex-wrap gap-3 items-center justify-between">
            {error && (
              <p role="alert" className="text-red-800 w-full">
                {error}
              </p>
            )}
            <span>
              {selected.length} di {book.items.length} selezionati
            </span>
            <button
              className={button + " bg-emerald-700 text-white"}
              disabled={disabled}
              onClick={() => void confirmSave()}
            >
              {save.isPending ? "Salvataggio…" : "Salva cicli selezionati"}
            </button>
          </footer>
        </>
      )}
    </main>
  );
}
