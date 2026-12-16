// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import ContextHelp from "./ContextHelp";
import FormulaTooltip from "./FormulaTooltip";

afterEach(cleanup);
const formula=<FormulaTooltip label="Full cost" formula="Costi diretti più spese"/>;
it("keeps archives, navigation, actions, filters and static values free of help icons",()=>{
  const save=vi.fn();
  const content=<>
    <aside><a href="/cicli">Cicli</a><input aria-label="Costo lavoro"/></aside>
    <main>
      <nav><input aria-label="Cliente"/></nav>
      <button onClick={save}>Salva preventivo</button><button disabled>Ricalcola</button>
      <a href="/pdf">Esporta PDF</a><details><summary>Importa Excel</summary></details>
      <input type="search" aria-label="Descrizione"/><input type="file" aria-label="Carica file"/>
      <input type="button" aria-label="Quantità"/><input aria-label="Margine" disabled/>
      <div role="toolbar"><input aria-label="Quantità"/></div>
      <input readOnly aria-label="Prezzo unitario"/><input aria-label="Campo generico"/><input aria-label="Cliente"/><input aria-label="Codice"/><textarea aria-label="Descrizione"/><input aria-label="Lotto simulato 2"/><input type="checkbox" aria-label="Nascondi totale documento nel PDF"/>
      <table><thead><tr><th>Lotto</th></tr></thead><tbody><tr><td>50</td></tr></tbody></table>
      <strong>15,00 €</strong><output>1 kg</output>{formula}
    </main>
  </>;
  const r=render(content);
  expect(document.querySelectorAll(".dd-info")).toHaveLength(0);
  r.rerender(<ContextHelp>{content}</ContextHelp>);
  expect(document.querySelectorAll(".dd-peer,[data-dd-anchor]")).toHaveLength(0);
  expect(document.querySelectorAll(".dd-formula")).toHaveLength(1);
  fireEvent.click(screen.getByText("Salva preventivo"));
  expect(save).toHaveBeenCalledOnce();
});
it("keeps the worked example on the method field in the balance dialog",()=>{
  render(<ContextHelp><main><button>Riequilibrio commerciale dei prezzi</button></main>
    <div role="dialog" data-balance-help=""><select aria-label="Metodo di riequilibrio"/></div></ContextHelp>);
  expect(document.querySelectorAll(".dd-info")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button",{name:"Spiegazione di Metodo di riequilibrio"}));
  expect(screen.getAllByText("518,00 €")).toHaveLength(2);
  expect(screen.getByText("25 cm")).toBeTruthy();
  fireEvent.click(screen.getByText("Chiudi"));
  expect(screen.queryByText("25 cm")).toBeNull();
});
it("updates fields, preserves formulas and removes help when leaving an editor",async()=>{
  const view=(extra:boolean)=><ContextHelp><main>
    <label>Quantità<input type="number"/></label>{formula}
    {extra&&<input aria-label="Ore attrezzaggio"/>}
  </main></ContextHelp>;
  const r=render(view(false));
  fireEvent.click(screen.getByRole("button",{name:"Spiegazione di Full cost"}));
  expect(screen.getByText("Costi diretti più spese")).toBeTruthy();
  fireEvent.click(screen.getByText("Chiudi"));
  r.rerender(view(true));
  await screen.findByRole("button",{name:"Spiegazione di Ore attrezzaggio"});
  r.rerender(view(false));
  await waitFor(()=>expect(screen.queryByRole("button",{name:"Spiegazione di Ore attrezzaggio"})).toBeNull());
  expect(screen.getAllByRole("button",{name:"Spiegazione di Quantità"})).toHaveLength(1);
  r.rerender(<main><input aria-label="Quantità"/>{formula}</main>);
  expect(document.querySelectorAll(".dd-info,[data-dd-anchor]")).toHaveLength(0);
});
