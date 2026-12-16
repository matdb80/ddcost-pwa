// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import StandardCycleExcelImport from "./StandardCycleExcelImport";
import { emptyCicloEditorModel } from "../types/cycle";

const f = vi.hoisted(() => ({parse:vi.fn(), importModels:vi.fn(), save:vi.fn(), nav:vi.fn()}));
vi.mock("react-router", () => ({useNavigate:()=>f.nav}));
vi.mock("../lib/excel-import-worker-client", () => ({parseExcelInWorker:f.parse}));
vi.mock("../lib/excel-import-draft-storage", () => ({saveImportDraft:f.save}));
vi.mock("../lib/standard-cycle-xlsx", () => ({
  importStandardCycleModels:f.importModels,
  standardCycleTemplateUrl:"/templates/DDCost_Template_Cicli_Standard.xlsx"
}));

it("dà accesso al file e apre in editor soltanto dopo la scelta esplicita",async()=>{
  const model={...emptyCicloEditorModel(),codice:"000123",descrizione:"Gambo campione",lotto:"500",costo_standard:0.75};
  const book={};
  f.parse.mockResolvedValue(book);
  f.importModels.mockReturnValue([{id:"a",model}]);
  f.save.mockReturnValue("local-copy");
  render(<StandardCycleExcelImport canSave />);
  expect(screen.getByRole("link",{name:"Scarica modello Excel"}).getAttribute("download")).not.toBeNull();
  const file=new File(["data"],"ciclo.xlsx");
  fireEvent.change(screen.getByLabelText("Importa modello DDCost"), {target:{files:[file]}});
  const open=await screen.findByRole("button",{name:"Apri come nuovo ciclo"});
  expect(f.importModels).toHaveBeenCalledWith(book);
  expect(f.save).not.toHaveBeenCalled();
  fireEvent.click(open);
  expect(f.save).toHaveBeenCalledWith(model);
  expect(f.nav).toHaveBeenCalledWith("/cicli/new?importDraft=local-copy");
});
