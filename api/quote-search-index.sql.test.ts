import {createHash} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {MySqlDialect} from "drizzle-orm/mysql-core";
import {expect,it} from "vitest";
import {quoteSearchCandidates} from "./quote-search-index";
import {quoteSearchProjection,quoteSearchMatcher} from "./quote-search";
import {fieldGrams,SEARCH_INDEX_VERSION} from "./quote-search-grams";

// Runs the actual Drizzle predicate against SQLite with SHA2 emulation.
// This checks SQL logic, not the TiDB optimizer or its JSON serialization.
it("filters indexed misses and includes missing, stale and old-version snapshots",()=>{
  const previous=process.env.DDCOST_QUOTE_SEARCH_INDEX;
  const db=new DatabaseSync(":memory:");
  try{
    db.function("SHA2",(raw:unknown,bits:unknown)=>{
      if(bits!==256)throw new Error("unexpected digest");
      return createHash("sha256").update(String(raw)).digest("hex");
    });
    db.exec(`CREATE TABLE quotes(id INTEGER PRIMARY KEY, client TEXT, reference TEXT, dataJson TEXT, createdAt INTEGER);
      CREATE TABLE ddcost_quote_search_state(quote_id INTEGER PRIMARY KEY, version INTEGER, fingerprint TEXT);
      CREATE TABLE ddcost_quote_search_gram(gram TEXT, quote_id INTEGER, PRIMARY KEY(gram,quote_id));`);
    const insert=db.prepare("INSERT INTO quotes VALUES(?,?,?,?,?)");
    const state=db.prepare("INSERT INTO ddcost_quote_search_state SELECT id,?,SHA2(JSON_ARRAY(client,reference,dataJson),256) FROM quotes WHERE id=?");
    const gram=db.prepare("INSERT INTO ddcost_quote_search_gram VALUES(?,?)");
    const data=(code:string)=>JSON.stringify({prodotti:[{codice:code}]});
    for(let id=1;id<=1100;id++){
      const quote={id,client:null,reference:null,dataJson:data(id===1?"RARE99":"STANDARD")};
      insert.run(id,null,null,quote.dataJson,1);
      if(id===2)continue; // missing
      state.run(id===3?0:SEARCH_INDEX_VERSION,id); // old version
      for(const g of fieldGrams(quoteSearchProjection(quote))) gram.run(g,id);
    }
    db.prepare("UPDATE quotes SET dataJson=? WHERE id IN (2,3,4)").run(data("RARE99")); // same timestamp
    db.exec("DELETE FROM quotes WHERE id=5");
    process.env.DDCOST_QUOTE_SEARCH_INDEX="0";
    expect(quoteSearchCandidates("rare99")).toBeUndefined();
    process.env.DDCOST_QUOTE_SEARCH_INDEX="1";
    expect(quoteSearchCandidates("a")).toBeUndefined();
    expect(quoteSearchCandidates("%_")).toBeUndefined();
    const predicate=quoteSearchCandidates("rare99")!;
    const query=new MySqlDialect().sqlToQuery(predicate);
    const candidates=db.prepare(`SELECT id,client,reference,dataJson FROM quotes WHERE ${query.sql} ORDER BY createdAt DESC,id DESC`).all(...query.params as (string|number|null)[]);
    expect(candidates.map((q:any)=>q.id)).toEqual([4,3,2,1]);
    const matcher=quoteSearchMatcher("rare99");
    const legacy=db.prepare("SELECT id,client,reference,dataJson FROM quotes ORDER BY createdAt DESC,id DESC").all().filter(q=>matcher(q as any));
    expect(candidates.filter(q=>matcher(q as any))).toEqual(legacy);
    expect(candidates.length).toBe(4);
  }finally{
    if(previous===undefined)delete process.env.DDCOST_QUOTE_SEARCH_INDEX;else process.env.DDCOST_QUOTE_SEARCH_INDEX=previous;
    db.close();
  }
});
