import {createContext, useContext} from "react";

export const FormulaHelpContext = createContext<((label:string, formula:string, opener:HTMLElement)=>void) | null>(null);

export default function FormulaTooltip({label,formula,className=""}:{label:string;formula:string;className?:string}) {
  const show=useContext(FormulaHelpContext);
  if(!show)return null;
  return <button type="button" className={"dd-info dd-formula "+className} aria-haspopup="dialog"
    aria-label={"Spiegazione di "+label} title={"Spiegazione · "+label} onClick={event=>{
      event.preventDefault();
      event.stopPropagation();
      show(label,formula,event.currentTarget);
    }}/>;
}
