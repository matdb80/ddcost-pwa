// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import ContextHelp from "./ContextHelp";
import FormulaTooltip from "./FormulaTooltip";

afterEach(cleanup);
it("explains a button without triggering it and includes the four quantities and both subtotals",()=>{
  const action=vi.fn();
  render(<><button onClick={action}>Riequilibrio commerciale dei prezzi</button><ContextHelp/></>);
  fireEvent.click(screen.getByRole("button",{name:"Spiegazione di Riequilibrio commerciale dei prezzi"}));
  expect(action).not.toHaveBeenCalled();
  expect(screen.getAllByText("518,00 €")).toHaveLength(2);
  expect(screen.getByText("25 cm")).toBeTruthy();
  fireEvent.click(screen.getByText("Chiudi"));
  expect(screen.queryByRole("dialog")).toBeNull();
});
it("covers dynamic inputs, disabled actions, table values and existing formulas without accumulating markers",async()=>{
  const view=(extra:boolean)=><><label>Quantità<input type="number"/></label><button disabled>Ricalcola</button>
    <table><thead><tr><th>Lotto</th></tr></thead><tbody><tr><td>50</td></tr></tbody></table>
    <FormulaTooltip label="Full cost" formula="Costi diretti più spese"/>
    {extra&&<input aria-label="Ore attrezzaggio"/>}<ContextHelp/></>;
  const r=render(view(false));
  expect(screen.getAllByRole("button",{name:"Spiegazione di Lotto"})).toHaveLength(2);
  fireEvent.click(screen.getByRole("button",{name:"Spiegazione di Full cost"}));
  expect(screen.getByText("Costi diretti più spese")).toBeTruthy();
  fireEvent.click(screen.getByText("Chiudi"));
  r.rerender(view(true));
  await screen.findByRole("button",{name:"Spiegazione di Ore attrezzaggio"});
  r.rerender(view(false));
  await waitFor(()=>expect(screen.queryByRole("button",{name:"Spiegazione di Ore attrezzaggio"})).toBeNull());
  expect(screen.getAllByRole("button",{name:"Spiegazione di Quantità"})).toHaveLength(1);
  fireEvent.click(screen.getByRole("button",{name:"Spiegazione di Ricalcola"}));
  expect(screen.getByText(/Aggiorna i risultati/)).toBeTruthy();
});
