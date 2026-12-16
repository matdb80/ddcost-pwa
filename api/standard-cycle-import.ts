import { z } from "zod";
import { and, eq, inArray, sql, or } from "drizzle-orm";
import { cycles, cycleCreateReceipts } from "@db/schema";
import { authedQuery } from "./middleware";
import { getDb } from "./queries/connection";
import {
  createCycleInTransaction,
  lockCycleOwner,
  stablePayloadHash,
  type CycleTx,
} from "./cycle-idempotency";
import { requireImportCapability } from "./cycle-import-db-capabilities";
import { cycleMaterialDataJson } from "./cycle-material-input";
import { keyFor, mapSheet, version } from "../src/lib/standard-cycle-input";
import { serializeCycleDataJson } from "../src/types/cycle";

const code = z.string().min(1).max(31);
const saveInput = z.object({
  version: z.literal(version),
  confirmed: z.literal(true),
  source: z.object({
    fileName: z.string().min(1).max(500),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  sheets: z
    .array(
      z.object({
        name: code,
        values: z.record(
          z.string().regex(/^[A-W]\d{1,2}$/),
          z.union([z.number(), z.string().max(4000)])
        ),
        revision: z
          .object({
            id: z.number().int().positive(),
            token: z.string().length(64),
            approved: z.literal(true),
          })
          .nullable(),
      })
    )
    .min(1)
    .max(100),
});
type Row = typeof cycles.$inferSelect;
type Match = {
  name: string;
  problem?: string;
  current?: {
    id: number;
    rev: number;
    root: number;
    code: string;
    description: string | null;
    token: string;
  };
};
type Database = ReturnType<typeof getDb>;

// Recheck the whole revision chain, even if a past revision used a different code.
async function lookup(
  db: Database | CycleTx,
  userId: number,
  names: string[],
  lock = false
) {
  const keys = names.map(keyFor);
  const query = db
    .select({ id: cycles.id, rootId: cycles.rootId, code: cycles.code })
    .from(cycles)
    .where(
      and(
        eq(cycles.userId, userId),
        inArray(sql`UPPER(TRIM(${cycles.code}))`, keys)
      )
    );
  const matches = await (lock ? query.for("update") : query);
  const roots = [...new Set(matches.map(r => r.rootId ?? r.id))];
  const history: Row[] = [];
  if (roots.length) {
    const chain = db
      .select()
      .from(cycles)
      .where(
        and(
          eq(cycles.userId, userId),
          or(inArray(cycles.rootId, roots), inArray(cycles.id, roots))
        )
      );
    history.push(...(await (lock ? chain.for("update") : chain)));
  }
  const reserved = db
    .select({ code: cycleCreateReceipts.normalizedCode })
    .from(cycleCreateReceipts)
    .where(
      and(
        eq(cycleCreateReceipts.userId, userId),
        inArray(cycleCreateReceipts.normalizedCode, keys)
      )
    );
  const receipts = await (lock ? reserved.for("update") : reserved);
  const result: Match[] = names.map((name, i) => {
    const candidates = matches.filter(r => keyFor(r.code ?? "") === keys[i]);
    if (!candidates.length) {
      if (receipts.some(r => keyFor(r.code ?? "") === keys[i]))
        return { name, problem: "Codice già riservato. Controlla l’archivio." };
      return { name };
    }
    const root = candidates[0].rootId ?? candidates[0].id;
    const chain = history
      .filter(r => (r.rootId ?? r.id) === root)
      .sort((a, b) => (b.rev ?? 1) - (a.rev ?? 1) || b.id - a.id);
    const last = chain[0];
    if (
      candidates.some(r => (r.rootId ?? r.id) !== root) ||
      !last ||
      last.deleted ||
      keyFor(last.code ?? "") !== keys[i] ||
      (chain.length > 1 && chain[1].rev === last.rev)
    )
      return {
        name,
        problem:
          "Codice ambiguo, rinominato o nel cestino. Verifica le revisioni in archivio.",
      };
    let data;
    try {
      data = JSON.parse(last.dataJson || "{}");
    } catch {
      return {
        name,
        problem: "Revisione illeggibile. Controlla il ciclo in archivio.",
      };
    }
    if (
      !data ||
      (data.tipo && data.tipo !== "ciclo_standard") ||
      data.righe?.some?.((r: { assembly_auto?: boolean }) => r?.assembly_auto)
    )
      return {
        name,
        problem:
          "Questo ciclo richiede l’editor dedicato. Verifica tipo e assiemi.",
      };
    return {
      name,
      current: {
        id: last.id,
        rev: last.rev ?? 1,
        root,
        code: last.code!,
        description: last.description,
        token: stablePayloadHash(last),
      },
    };
  });
  return { result, history };
}

export const standardCycleProcedures = {
  standardMatches: authedQuery
    .input(z.array(code).min(1).max(100))
    .query(
      async ({ ctx, input }) =>
        (await lookup(getDb(), ctx.user.id, input)).result
    ),
  saveStandardBatch: authedQuery
    .input(saveInput)
    .mutation(async ({ ctx, input }) => {
      const db = getDb(),
        userId = ctx.user.id;
      const names = input.sheets.map(s => s.name);
      const prepared = input.sheets.map((sheet, i) => {
        const { model, errors } = mapSheet(sheet, input.source);
        if (!model) throw Error(errors[0]);
        if (names.some((n, j) => i !== j && keyFor(n) === keyFor(sheet.name)))
          throw Error(
            sheet.name + " · Scheda · Codice duplicato. Rinomina il foglio."
          );
        const data = serializeCycleDataJson(model);
        cycleMaterialDataJson.parse(JSON.stringify(data));
        return {
          sheet,
          data,
          fields: {
            code: sheet.name,
            description: model.descrizione,
            client: model.cliente,
            lot: model.lotto,
            standardCost: model.costo_standard.toFixed(18),
            minimumPrice: model.prezzo_minimo.toFixed(18),
          },
        };
      });
      await requireImportCapability(db, "receipts");
      return db.transaction(async tx => {
        await lockCycleOwner(tx, userId);
        const { result, history } = await lookup(tx, userId, names, true);
        const plan = prepared.map(({ sheet, data, fields }, i) => {
          const { current, problem } = result[i],
            approval = sheet.revision;
          if (
            problem ||
            current?.id !== approval?.id ||
            current?.token !== approval?.token
          )
            throw Error(
              sheet.name +
                " · Scheda · " +
                (problem ??
                  "Archivio cambiato o revisione da autorizzare. Ricarica il file e verifica la corrispondenza.")
            );
          const rev = current ? current.rev + 1 : 1;
          if (current) {
            const previous = JSON.parse(
              history.find(r => r.id === current.id)!.dataJson || "{}"
            );
            const economic = (d: Record<string, unknown>) =>
              stablePayloadHash(
                [
                  "descrizione",
                  "cliente",
                  "lotto",
                  "costo_lavoro_min",
                  "ricarico_spese",
                  "margine_minimo",
                  "note_generali",
                  "lotti_personalizzati",
                  "setup_lot_mode",
                  "righe",
                ].map(k => d[k])
              );
            if (economic(previous) === economic(data))
              throw Error(
                sheet.name +
                  " · Nessuna modifica rispetto all’ultima revisione. Deseleziona il ciclo."
              );
          }
          const dataJson = JSON.stringify(
            current
              ? { ...data, root_id: current.root, rootId: current.root, rev }
              : data
          );
          return { current, rev, payload: { ...fields, dataJson } };
        });
        const saved = [];
        for (const { current, rev, payload } of plan) {
          const key = stablePayloadHash({
            file: input.source.sha256,
            code: payload.code,
          });
          const id = current
            ? Number(
                (
                  await tx
                    .insert(cycles)
                    .values({ ...payload, userId, rootId: current.root, rev })
                )[0].insertId
              )
            : (await createCycleInTransaction(tx, userId, key, payload)).id;
          if (!Number.isSafeInteger(id) || id <= 0)
            throw Error("Salvataggio annullato. Identificativo non valido.");
          saved.push({ code: payload.code, id, rev });
        }
        return saved;
      });
    }),
};
