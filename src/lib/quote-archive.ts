import {quoteDocumentNumber} from "./commercial-offer-number";

type ArchiveRecord = {
  id:number;
  rootId:number|null;
  rev:number|null;
  dataJson:string|null;
  historyOnly?:boolean;
};

function reference(value:unknown){
  return typeof value==="string" || typeof value==="number" ? String(value).trim() : "";
}

export function quoteReferences(raw:string|null){
  let doc;
  try { doc=JSON.parse(raw??"{}"); } catch { doc=null; }
  // The current editor writes "Riferimento Cliente" to titolo_preventivo.
  const title=reference(doc?.titolo_preventivo);
  const legacy=reference(doc?.riferimento_cliente);
  return {
    customer: title && !/^preventivo una\s*tantum$/i.test(title) ? title : legacy,
    internal: reference(doc?.riferimento_preventivo),
  };
}

export function quoteArchiveRows<T extends ArchiveRecord>(records:T[],expanded:ReadonlySet<number>){
  const groups=new Map<number,T[]>();
  for(const record of records){
    const root=record.rootId??record.id;
    const group=groups.get(root);
    if(group) group.push(record);
    else groups.set(root,[record]);
  }
  return Array.from(groups,([root,versions])=>{
    // Imported revisions may share a revision index. Retain each distinct DB row.
    versions.sort((a,b)=>(b.rev??1)-(a.rev??1)||b.id-a.id);
    const head=versions.find(q=>!q.historyOnly)??versions[0];
    const number=versions.map(q=>quoteDocumentNumber(q.dataJson)).find(Boolean)??String(root);
    const open=versions.length>1&&expanded.has(root);
    const parent={root,number,count:versions.length,open,q:head,child:false,label:number};
    if(!open)return [parent];
    return [parent,...versions.map(q=>({
      ...parent,q,child:true,label:number+"_"+String(q.rev??1).padStart(2,"0"),
    }))];
  }).flat();
}
