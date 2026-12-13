import mysql from "mysql2/promise";
import type {RowDataPacket} from "mysql2";
import {MySqlDialect} from "drizzle-orm/mysql-core";
import {quoteSearchCandidates} from "../api/quote-search-index";
import {quoteSearchMatcher} from "../api/quote-search";
import {performance} from "node:perf_hooks";

interface QuoteRow extends RowDataPacket {
  id:number; client:string|null; reference:string|null; dataJson:string|null; createdAt:Date;
}
async function main(){
  const url=process.env.QUOTE_SEARCH_INDEX_DATABASE_URL;
  const terms=process.argv.slice(2).filter(s=>s.trim());
  if(!url||!terms.length)throw new Error("Set QUOTE_SEARCH_INDEX_DATABASE_URL (staging clone) and pass search terms");
  const db=await mysql.createConnection({uri:url,ssl:{rejectUnauthorized:true},supportBigNumbers:true,bigNumberStrings:false});
  const dialect=new MySqlDialect();
  async function run(term:string,enabled:boolean){
    process.env.DDCOST_QUOTE_SEARCH_INDEX=enabled?"1":"0";
    const condition=quoteSearchCandidates(term), predicate=condition?dialect.sqlToQuery(condition):undefined;
    const match=quoteSearchMatcher(term), ids:number[]=[];
    let cursor:QuoteRow|undefined, pages=0, rows=0, bytes=0;
    const t0=performance.now();
    while(ids.length<500){
      const filters:string[]=[],params:any[]=[];
      if(predicate){filters.push(predicate.sql);params.push(...predicate.params);}
      if(cursor){filters.push("(createdAt < ? OR (createdAt = ? AND id < ?))");params.push(cursor.createdAt,cursor.createdAt,cursor.id);}
      const [page]=await db.execute<QuoteRow[]>(`SELECT * FROM quotes ${filters.length?"WHERE "+filters.join(" AND "):""} ORDER BY createdAt DESC,id DESC LIMIT 100`,params);
      pages++; rows+=page.length; bytes+=page.reduce((n,q)=>n+Buffer.byteLength(q.dataJson??""),0);
      for(const q of page){if(match(q))ids.push(q.id);if(ids.length===500)break;}
      if(page.length<100)break;
      cursor=page.at(-1);
    }
    return {ids,pages,rows,bytes,ms:performance.now()-t0};
  }
  const percentile=(xs:number[],p:number)=>[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1];
  try{
    const [stats]=await db.query(`SELECT COUNT(*) AS archive_rows FROM quotes`);
    console.log(JSON.stringify({stats}));
    for(const term of terms){
      await run(term,false);await run(term,true); // warmup
      const legacy=[],indexed=[];
      for(let i=0;i<20;i++){
        const a=i%2===0?await run(term,false):await run(term,true);
        const b=i%2===0?await run(term,true):await run(term,false);
        const old=i%2===0?a:b, next=i%2===0?b:a;
        if(JSON.stringify(old.ids)!==JSON.stringify(next.ids))throw new Error("Result mismatch: use a quiescent staging copy");
        legacy.push(old);indexed.push(next);
      }
      const summarize=(xs:typeof legacy)=>({p50:percentile(xs.map(x=>x.ms),.5),p95:percentile(xs.map(x=>x.ms),.95),rows:xs[0].rows,pages:xs[0].pages,jsonBytes:xs[0].bytes,matches:xs[0].ids.length});
      console.log(JSON.stringify({term,legacy:summarize(legacy),indexed:summarize(indexed)}));
    }
  }finally{await db.end();}
}
main().catch(e=>{console.error(e instanceof Error?e.message:"Benchmark failed");process.exitCode=1;});
