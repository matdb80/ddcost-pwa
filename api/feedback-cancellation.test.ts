import { DatabaseSync } from "node:sqlite";
import { getTableColumns, getTableName } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql-proxy";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { feedbackTickets, feedbackSettings, feedbackAttachments, feedbackExports } from "@db/schema";
import type { TrpcContext } from "./context";
import { feedbackRouter } from "./feedback-router";

const connection = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("./queries/connection", () => connection);
let db: DatabaseSync;
const caller = (role = "admin") => feedbackRouter.createCaller({
  req: new Request("https://test.local"), resHeaders: new Headers(),
  user: { id: 1, role } as TrpcContext["user"],
});
const target = { id: 1, ticketNumber: "TKT-1" };

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  for (const table of [feedbackTickets, feedbackSettings, feedbackAttachments, feedbackExports]) {
    const columns = Object.values(getTableColumns(table)).map(c => c.name);
    db.exec("CREATE TABLE " + getTableName(table) + " (" + columns.join(",") + ")");
  }
  db.exec(`
    INSERT INTO feedback_tickets (id,ticketNumber,title,status,severity,includeInReleaseCount)
      VALUES (1,'TKT-1','Uno','nuova','bloccante',1),(2,'TKT-2','Due','nuova','normale',1);
    INSERT INTO feedback_attachments (id,ticketId,fileName) VALUES (10,1,'prova.png');
    INSERT INTO feedback_settings (id,releaseThreshold) VALUES (1,2);
  `);
  connection.getDb.mockReturnValue(drizzle(async (sql, params, method) => {
    const statement = db.prepare(sql);
    if (method === "execute") return { rows: [{ affectedRows: statement.run(...params).changes }] };
    return { rows: statement.all(...params).map(row => Object.values(row)) };
  }));
});
afterEach(() => db.close());

it("restricts cancellation to administrators and checks both identifiers", async () => {
  await expect(caller("user").cancel(target)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(caller().cancel({ ...target, id: 2 })).rejects.toThrow("non trovata");
  expect((await caller().getStats()).total).toBe(2);
});

it("removes a cancelled ticket from searches, counts, attachments and both export modes", async () => {
  const api = caller();
  expect(await api.getStats()).toMatchObject({ thresholdReached: true, blocking: 1, neverExported: 2 });
  expect((await api.getAttachment({ id: 10 }))?.fileName).toBe("prova.png");
  await api.cancel(target);
  await expect(api.cancel(target)).rejects.toThrow("già cancellata");
  expect((await api.listAdmin({})).items.map(item => item.id)).toEqual([2]);
  expect((await api.listAdmin({ search: "Uno" })).total).toBe(0);
  expect(await api.getStats()).toMatchObject({
    total: 1, pendingForRelease: 1, thresholdReached: false, blocking: 0, neverExported: 1,
  });
  expect(await api.getById({ id: 1 })).toEqual({ ticket: null, attachments: [] });
  expect(await api.getAttachment({ id: 10 })).toBeNull();
  expect((await api.export({ format: "json" })).ids).toEqual([2]);
  expect((await api.export({ format: "markdown", ids: [1, 2] })).ids).toEqual([2]);
});

it("preserves previously issued export receipts and underlying history", async () => {
  db.exec("INSERT INTO feedback_exports(id,ticketId) VALUES (1,1)");
  await caller().cancel(target);
  expect((await caller().listAdmin({ exported: "yes" })).total).toBe(0);
  expect(db.prepare("SELECT COUNT(*) AS n FROM feedback_exports e JOIN feedback_tickets t ON t.id=e.ticketId WHERE t.deletedAt IS NOT NULL").get()?.n).toBe(1);
});
