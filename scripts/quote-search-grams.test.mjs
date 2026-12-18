import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fieldGrams,queryGrams} from '../api/quote-search-grams.ts';

test('literal UTF16 substrings, unicode and bounded query keys',()=>{
  const fields=['abc%_','caffè','😀','i\u0307','ral 9010','fca00504hbio9010','a\u0000b'];
  const keys=fieldGrams(fields);
  for(const field of fields)for(let i=0;i<field.length;i++)for(let n=1;n<=field.length-i;n++){
    const term=field.slice(i,i+n);
    // A boundary trim can only shorten the contained substring. RAL alias is
    // tested separately because normalized queries need normalized fields.
    assert(queryGrams(term).every(g=>keys.has(g)),JSON.stringify(term));
  }
  for(const q of ['RAL9010','RAL:9010','ral-9010','ral 9010'])assert(queryGrams(q).every(g=>keys.has(g)));
  assert.deepEqual(queryGrams('x%_'),['00780025005f']);
  assert.deepEqual(queryGrams('%_'),[]);
  assert.throws(()=>fieldGrams(['abcde'],2));
  assert(queryGrams('abcdefghijklmnopqrstuvwxyz').length<=8);
});
test('sparse and negative searches reduce full document reads on synthetic archive',()=>{
  const size=50000, index=new Map(), rows=[];
  const t0=performance.now();
  for(let id=size;id>=1;id--){
    const fields=[`cliente ${id%200}`,`articolo std${id%300}`,id===1?'zzrare99':'normale'];
    rows.push({id,fields});
    for(const key of fieldGrams(fields)){
      let postings=index.get(key);if(!postings){postings=new Set();index.set(key,postings);}postings.add(id);
    }
  }
  const buildMs=performance.now()-t0;
  for(const q of ['rare99','missing777','std12','a']){
    const t1=performance.now(), expected=rows.filter(r=>r.fields.some(s=>s.includes(q))).slice(0,500).map(r=>r.id), baselineMs=performance.now()-t1;
    const t2=performance.now(), sets=queryGrams(q).map(g=>index.get(g)||new Set()).sort((a,b)=>a.size-b.size);
    const candidates=sets.length?[...sets[0]].filter(id=>sets.every(s=>s.has(id))).sort((a,b)=>b-a):rows.map(r=>r.id);
    let checked=0;const actual=[];
    for(const id of candidates){checked++;if(rows[size-id].fields.some(s=>s.includes(q)))actual.push(id);if(actual.length===500)break;}
    assert.deepEqual(actual,expected);
    const oldReads=expected.length===500?size-expected.at(-1)+1:size;
    console.log(JSON.stringify({size,q,legacyChecked:oldReads,indexChecked:checked,candidates:candidates.length,baselineMs:+baselineMs.toFixed(2),indexMs:+(performance.now()-t2).toFixed(2),buildMs:+buildMs.toFixed(2)}));
    if(q==='rare99')assert.equal(checked,1);
    if(q==='missing777')assert.equal(checked,0);
  }
});

test('SQL model: stale, missing, old-version and deleted rows are handled correctly',async()=>{
  const {DatabaseSync}=await import('node:sqlite');
  const {createHash}=await import('node:crypto');
  const db=new DatabaseSync(':memory:');
  try{
    db.function('SHA2',(raw,bits)=>{assert.equal(bits,256);return createHash('sha256').update(raw).digest('hex')});
    db.exec(`CREATE TABLE quotes(id INTEGER PRIMARY KEY, client TEXT, reference TEXT, dataJson TEXT, createdAt INTEGER);
      CREATE TABLE ddcost_quote_search_state(quote_id INTEGER PRIMARY KEY, version INTEGER, fingerprint TEXT);
      CREATE TABLE ddcost_quote_search_gram(gram TEXT, quote_id INTEGER, PRIMARY KEY(gram,quote_id));`);
    const ins=db.prepare('INSERT INTO quotes VALUES(?,?,?,?,?)'),
      state=db.prepare('INSERT INTO ddcost_quote_search_state SELECT id,?,SHA2(JSON_ARRAY(client,reference,dataJson),256) FROM quotes WHERE id=?'),
      gram=db.prepare('INSERT INTO ddcost_quote_search_gram VALUES(?,?)');
    db.exec('BEGIN');
    for(let id=1;id<=1100;id++){
      const value=id===1?'rare99':'standard';ins.run(id,null,null,value,1);
      if(id===2)continue;
      state.run(id===3?0:1,id);for(const g of fieldGrams([value]))gram.run(g,id);
    }
    db.exec('COMMIT');
    db.exec("UPDATE quotes SET dataJson='rare99' WHERE id IN (2,3,4); DELETE FROM quotes WHERE id=5;");
    const keys=queryGrams('rare99');
    const q=`SELECT id,dataJson FROM quotes WHERE (
      NOT EXISTS (SELECT 1 FROM ddcost_quote_search_state s WHERE s.quote_id=quotes.id AND s.version=? AND s.fingerprint=SHA2(JSON_ARRAY(quotes.client,quotes.reference,quotes.dataJson),256))
      OR quotes.id IN (SELECT g.quote_id FROM ddcost_quote_search_gram g WHERE g.gram IN (${keys.map(()=>'?').join(',')}) GROUP BY g.quote_id HAVING COUNT(*)=?)) ORDER BY createdAt DESC,id DESC`;
    const rows=db.prepare(q).all(1,...keys,keys.length);
    assert.deepEqual(rows.map(r=>r.id),[4,3,2,1]);
    const old=db.prepare('SELECT id,dataJson FROM quotes ORDER BY createdAt DESC,id DESC').all().filter(r=>r.dataJson.includes('rare99'));
    assert.deepEqual(rows.filter(r=>r.dataJson.includes('rare99')),old);
    // Update client only, preserving createdAt and dataJson. Stale guard still works.
    db.exec("UPDATE quotes SET client='rare99' WHERE id=6");
    assert.deepEqual(db.prepare(q).all(1,...keys,keys.length).map(r=>r.id),[6,4,3,2,1]);
  }finally{db.close();}
});
