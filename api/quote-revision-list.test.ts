import {DatabaseSync} from "node:sqlite";
import {getTableColumns} from "drizzle-orm";
import {drizzle} from "drizzle-orm/mysql-proxy";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {quotes} from "@db/schema";
import type {TrpcContext} from "./context";
import {quoteRouter} from "./quote-router";

const connection=vi.hoisted(()=>({getDb:vi.fn()}));
vi.mock("./queries/connection",()=>connection);

let sqlite:DatabaseSync;
const caller=()=>quoteRouter.createCaller({
  req:new Request("https://test.local"),resHeaders:new Headers(),
  user:{id:1,role:"admin"} as TrpcContext["user"]
});
beforeEach(()=>{
  vi.stubEnv("DDCOST_QUOTE_SEARCH_INDEX","0");
  sqlite=new DatabaseSync(":memory:");
  const fields=Object.values(getTableColumns(quotes)).map(c=>"`"+c.name+"`");
  sqlite.exec("CREATE TABLE quotes ("+fields.join(",")+")");
  const add=sqlite.prepare("INSERT INTO quotes(id,rootId,rev,createdAt,dataJson) VALUES(?,?,?,'2026-12-01 08:00:00',?)");
  add.run(1,null,1,JSON.stringify({titolo_preventivo:"Cantiere Nord"}));
  add.run(2,2,1,JSON.stringify({titolo_preventivo:"Altro"}));
  add.run(3,1,2,JSON.stringify({riferimento_cliente:"OC-77"}));
  // Run the router's generated SELECT statements against an isolated fixture.
  connection.getDb.mockReturnValue(drizzle(async(sql,params)=>({
    rows:sqlite.prepare(sql).all(...params).map(row=>Object.values(row))
  })));
});
afterEach(()=>{sqlite.close();vi.unstubAllEnvs();});

it("returns only matches by default, then completes just the selected revision family on request",async()=>{
  const api=caller();
  expect((await api.list({search:"nord"})).map(q=>q.id)).toEqual([1]);
  const result=await api.list({search:"nord",includeRevisions:true});
  expect(result.map(q=>q.id)).toEqual([1,3]);
  expect(result[1].historyOnly).toBe(true);
  expect((await api.list({search:"oc-77",includeRevisions:true})).map(q=>q.id)).toEqual([3,1]);
  expect(await api.list({search:"assente",includeRevisions:true})).toEqual([]);
});
it("keeps all revisions when a group crosses the initial list limit",async()=>{
  const api=caller();
  expect((await api.list({limit:1})).map(q=>q.id)).toEqual([3]);
  expect((await api.list({limit:1,includeRevisions:true})).map(q=>q.id)).toEqual([3,1]);
  const insert=sqlite.prepare("INSERT INTO quotes(id,rootId,rev,createdAt,dataJson) VALUES(?,?,1,'2026-12-02 08:00:00','{}')");
  for(let id=4;id<=502;id++)insert.run(id,id);
  const page=await api.list({limit:500,includeRevisions:true});
  expect(page).toHaveLength(501);
  expect(page.slice(-2).map(q=>q.id)).toEqual([3,1]);
});
