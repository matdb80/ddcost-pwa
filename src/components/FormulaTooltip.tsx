export default function FormulaTooltip({label,formula,className=""}:{label:string;formula:string;className?:string}) {
  return <button type="button" className={"dd-info dd-formula "+className} aria-haspopup="dialog"
    aria-label={"Spiegazione di "+label} title={"Spiegazione · "+label} data-label={label} data-formula={formula}/>;
}
