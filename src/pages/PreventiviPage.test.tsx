// @vitest-environment jsdom
import {afterEach,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor,within} from "@testing-library/react";
import {MemoryRouter} from "react-router";
import type {ReactNode} from "react";
import {quoteArchiveRows,quoteReferences} from "@/lib/quote-archive";
import PreventiviPage from "./PreventiviPage";

const mocks=vi.hoisted(()=>({list:vi.fn(),mutate:vi.fn()}));
vi.mock("@/components/Layout",()=>({default:({children}:{children:ReactNode})=><main>{children}</main>}));
vi.mock("@/components/FormulaTooltip",()=>({default:()=>null}));
vi.mock("@/providers/trpc",()=>({trpc:{
  useUtils:()=>({}),quote:{
    list:{useQuery:mocks.list},
    outcomeSummary:{useQuery:()=>({data:{latest:[{id:2,outcome:"vinto"}]}})},
    setOutcome:{useMutation:()=>({mutate:mocks.mutate})},
  },
}}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
const number="DDC90018/2026";
function record(id:number,title:string,draft=false){
  return {id,rootId:1,rev:id,client:"Test",reference:"INT-"+id,totalFinal:"100",createdAt:null,
    dataJson:JSON.stringify({numero_preventivo:number,titolo_preventivo:title,stato_preventivo:draft?"bozza":"completo"})};
}
const first=record(1,"Cantiere Nord"),last=record(2,"Cantiere Sud");
function mount(){render(<MemoryRouter><PreventiviPage/></MemoryRouter>);}

it.each(["desktop","mobile"])("opens the right revision and preserves outcome and duplicate targets on %s",mode=>{
  mocks.list.mockReturnValue({data:[first,last]});
  mount();
  const view=within(mode==="desktop"?screen.getByRole("table"):screen.getByLabelText("Elenco preventivi"));
  const button=view.getByRole("button",{name:"Mostra le 2 versioni di "+number});
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(view.getByText(/Cantiere Sud/)).toBeTruthy();
  expect(view.getByText(/INT-2/)).toBeTruthy();
  expect(view.queryByText(/Cantiere Nord/)).toBeNull();
  fireEvent.click(button);
  for(const id of [1,2]){
    expect(view.getByText(number+"_0"+id)).toBeTruthy();
    expect(view.getAllByRole("link").some(a=>a.getAttribute("href")==="/preventivi/"+id)).toBe(true);
    expect(view.getAllByRole("link").some(a=>a.getAttribute("href")==="/preventivi/new?duplica="+id)).toBe(true);
  }
  expect(view.getAllByRole("combobox")).toHaveLength(1);
  fireEvent.change(view.getByRole("combobox"),{target:{value:"perso"}});
  expect(mocks.mutate).toHaveBeenCalledWith({quoteId:2,outcome:"perso"});
  fireEvent.click(view.getByRole("button",{name:/Chiudi le 2/}));
  expect(view.queryByText(number+"_01")).toBeNull();
});

it("keeps a historical match visible and shows its draft sibling on expansion",async()=>{
  mocks.list.mockImplementation(({search})=>({data:search?[first,{...record(2,"Sud",true),historyOnly:true}]:[last]}));
  mount();
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"  Nord "}});
  await waitFor(()=>expect(mocks.list).toHaveBeenCalledWith({search:"Nord",includeRevisions:true,limit:500}));
  const view=within(screen.getByRole("table"));
  expect(view.getByText("Cantiere Nord")).toBeTruthy();
  fireEvent.click(view.getByRole("button",{name:/Mostra le 2/}));
  expect(view.getByText("Corrispondenza").closest("tr")?.textContent).toContain("Cantiere Nord");
  expect(view.getByText("Riprendi bozza").getAttribute("href")).toBe("/preventivi/2");
  expect(view.queryByRole("combobox")).toBeNull();
});

it("handles missing titles, placeholder text and old customer references",()=>{
  expect(quoteReferences('{"titolo_preventivo":"Preventivo unatantum","riferimento_cliente":" Rif 88 ","riferimento_preventivo":"ABC"}'))
    .toEqual({internal:"ABC",customer:"Rif 88"});
  expect(quoteReferences("{").customer).toBe("");
  expect(quoteReferences(null).customer).toBe("");
});
it("keeps imported repeated revisions, distinct roots and standalone historical rows",()=>{
  const records=[first,last,{...last,id:4},{...first,id:8,rootId:8},{...first,id:9,rootId:null,dataJson:"{"}];
  const rows=quoteArchiveRows(records,new Set([1]));
  expect(rows.filter(r=>!r.child).map(r=>r.root)).toEqual([1,8,9]);
  expect(rows.filter(r=>r.child).map(r=>r.q.id)).toEqual([4,2,1]);
  expect(rows.at(-1)?.label).toBe("9");
});
