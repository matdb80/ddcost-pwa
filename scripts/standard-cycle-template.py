"""Rigenerazione da radice repo: python scripts/standard-cycle-template.py (XlsxWriter 3.3.5)."""
import datetime
import xlsxwriter

book = xlsxwriter.Workbook("public/templates/DDCost_Cicli_Standard_v2.xlsx")
book.set_properties({"created": datetime.datetime(2026, 12, 16), "title": "DDCost | Cicli standard"})
navy, teal, blue = "#173451", "#087965", "#1450AA"

def style(bg, fg, bold=False, size=11, **opts):
    return book.add_format(dict(font_name="Calibri", font_size=size, font_color=fg, bg_color=bg,
        bold=bold, valign="vcenter", **opts))

title = style(navy, "white", True, 15, indent=1)
tag = style("#E9EEF4", "#436079", True, 10, indent=1)
label = style("#EDF3F7", navy, True, indent=1)
head = style(teal, "white", True, 10, align="center", text_wrap=True)
units = style("#FFF1D1", "#885014", True, 10, align="center", text_wrap=True)
note = style("#F5F8FB", navy, False, 11, indent=1, text_wrap=True)
hint = style("#FFFFFF", "#45617C", False, 10, indent=1)
def field(fmt, *, locked=False):
    return style("#E6F1FF", blue, False, 11, num_format=fmt, border=1, border_color="white", locked=locked)
txt, num, pct, money = [field(f) for f in ("@", "General", "0.00%", "0.000000")]
result = style("#DCFAF0", "#065546", True, 11, num_format="0.000000", border=1, border_color="white")
alert = style("#FCE4DA", "#9E3207", True)
cats = ["COMPONENTE", "COMPONENTE/ASSIEME", "MATERIA PRIMA DA TRASFORMARE", "LAVORAZIONE INTERNA",
        "LAVORAZIONE TERZISTA A PESO", "LAVORAZIONE A PESO", "LAVORAZIONE TERZISTA A PEZZO",
        "LAVORAZIONE A PEZZO", "SPESA ATTREZZATURA DEDICATA"]
materials = {"acciaio":7850,"inox304":7900,"inox316":8000,"alluminio":2700,"ottone":8500}

def sheet(name, kind):
    w = book.add_worksheet(name)
    # La protezione riguarda solo il foglio. La struttura rimane libera per rinomina e copia.
    w.protect()
    w.hide_gridlines(2)
    w.set_tab_color(teal if kind=="CICLO" else navy)
    w.set_zoom(85)
    w.set_default_row(22)
    w.write_row("A1", ["ddcost.standard.xlsx", 2, kind], tag)
    return w

g = sheet("Guida", "GUIDA")
g.set_column("A:A", 31)
g.set_column("B:F", 19)
g.merge_range("A2:F2", "DDCost    /    Cicli standard     •     Simulazione offline", title)
g.set_row(1, 38)
for n, (key, body) in enumerate([
    ("01    Un foglio per codice", "Rinomina ogni scheda usata con il codice esatto, ad esempio 000123, BAND100 o BAND150. Lascia intatte le altre. Puoi duplicare e riordinare i fogli. Il codice è il nome della scheda e mantiene gli zeri iniziali."),
    ("Limiti di Excel", "Massimo 31 caratteri. Vietati   :   /   \\   ?   *   [   ]   e l’apostrofo iniziale o finale. Evita spazi agli estremi, History e DA_RINOMINARE_nn. Se Excel non accetta il codice usa l’editor DDCost, senza abbreviare il codice."),
    ("02    Parametri", "Compila B3 e B6:B10. Cliente e note sono facoltativi. Inserisci 75% per le spese e 20% per il margine sul prezzo. Aggiungi fino a sei lotti diversi in D5:D10 per confrontarli con il lotto base."),
    ("03    Voci da 13 a 52", "Una riga per voce, anche se esclusa. Scegli categoria, descrizione, inclusione, quantità e unità. Codice voce, fornitore e note sono facoltativi. Scorri a destra per i dettagli. Lascia vuoti i campi non pertinenti."),
    ("Pezzi e trattamenti", "Componenti, assiemi a costo noto e lavorazioni a pezzo usano €/pz e tariffa G. Per lavorazioni a peso usa €/kg, tariffa G e peso per componente in N. Le voci con NO restano archiviate con costo zero."),
    ("Materia prima", "Usa €/kg oppure €/m e la tariffa G. Inserisci il peso manuale in N oppure materiale, forma e dimensioni in O:U per calcolarlo. Per €/m serve sempre la lunghezza in Q. Includi lo sfrido nelle misure o nel peso."),
    ("Geometrie in mm", "Piatto e nastro richiedono lunghezza, larghezza e spessore. Per il tondino inserisci lunghezza e diametro esterno. Per il tubo aggiungi il diametro interno. Il peso calcolato è in X."),
    ("Lavorazione interna", "Scegli pz/min e indica la produttività in I. Per il solo attrezzaggio inserisci 0 in I e i minuti in L. Per confezionare scegli min/conf, quantità E pari a 1, pezzi per confezione J e minuti K. La tariffa è B7."),
    ("Ripartizione setup", "L contiene i minuti, M il lotto voce facoltativo. MAX divide il costo di setup per il maggiore tra lotto simulato e lotto voce. VOCE usa il lotto voce se positivo, altrimenti il lotto simulato."),
    ("Attrezzatura dedicata", "Scegli €/lotto, inserisci 1 in E e il costo fisso in G. Si divide sempre per il lotto simulato. Il full cost comprende le spese generali. Il prezzo minimo è il full cost diviso per (1 − margine)."),
    ("04    Importa Excel", "Salva come .xlsx e apri Cicli standard → Importa Excel. Controlla l’anteprima e seleziona i cicli da salvare. Per un codice esistente occorre autorizzare la nuova revisione. Il file da solo non modifica l’archivio."),
    ("Integrità del modello", "Usa valori, senza formule negli input. Non spostare celle, aggiungere righe o cambiare intestazioni. Gli importi mostrano sei decimali. I calcoli usano la precisione completa. DDCost ricalcola ogni risultato."),
    ("Protezione dei fogli", "Compila solo le celle azzurre delle schede articolo. Per incollare dati usa Incolla speciale → Valori. Le formule e le intestazioni sono protette senza password. Puoi rinominare, duplicare e riordinare le schede.")
], 3):
    g.set_row(n-1, 42)
    g.write("A%d"%n, key, label)
    g.merge_range("B%d:F%d"%(n,n), body, note)
g.write("A16", "Dati da compilare", field("@", locked=True))
g.merge_range("B16:C16","Unità di misura", units)
g.merge_range("D16:F16","Risultati calcolati",result)
g.fit_to_pages(1,1)

def choices(w, cells, items):
    assert len(",".join(items)) < 255
    w.data_validation(cells, {"validate":"list","source":items,"error_title":"Valore non ammesso",
        "error_message":"Scegli una voce dall’elenco."})

for number in range(1,21):
    w = sheet("DA_RINOMINARE_%02d"%number, "CICLO")
    for j,width in enumerate([38,24,32,14,17,17,17,17,14,13,14,13,13,14,17,14,13,13,13,13,13,22,32,14]):
        w.set_column(j,j,width)
    w.set_column("Y:AG",14,None,{"hidden":True})
    w.freeze_panes(12,2)
    w.set_landscape()
    w.fit_to_pages(1,1)
    w.print_area("A1:H52")
    w.merge_range("A2:C2","Ciclo standard    /    Rinomina la scheda con il codice articolo",title)
    w.merge_range("D2:H2","Simulazioni    /    Euro per pezzo",title)
    w.set_row(1,31)
    for i,(name,fmt,helptext) in enumerate([
        ("Descrizione articolo",txt,"Obbligatoria"),
        ("Cliente",txt,"Facoltativo"),
        ("Note generali",txt,"Facoltative"),
        ("Lotto base",num,"pezzi"),
        ("Costo lavoro",money,"€/min"),
        ("Spese generali",pct,"es. 75%"),
        ("Margine sul prezzo",pct,"es. 20%"),
        ("Ripartizione setup",txt,"MAX oppure VOCE")],3):
        w.write("A%d"%i,name,label)
        w.write_blank("B%d"%i,None,fmt)
        w.write("C%d"%i,helptext,hint)
    choices(w,"B10",["MAX","VOCE"])
    w.write_row("D3",["Lotto (pz)","Industriale","Full cost","Prezzo minimo","Setup incluso"],head)
    w.write_formula("D4",'=IF(B6>0,B6,"")',label,'')
    for j,cc in enumerate(["H","AB","AC","AD","AE","AF","AG"],4):
        if j>4: w.write_blank("D%d"%j,None,num)
        for col,formula in [("E",f'SUM({cc}13:{cc}52)'),("F",f'E{j}*(1+B8)'),("G",f'F{j}/(1-B9)'),
            ("H",f'SUM({cc}13:{cc}52)-SUM(Y13:Y52)-SUM(AA13:AA52)/D{j}')]:
            w.write_formula(f'{col}{j}',f'=IF(OR(D{j}="",COUNT(B7:B9)<3,B10=""),"",{formula})',result,'')
    w.merge_range("A11:C11","VOCI    /    Inserisci valori nelle celle azzurre. Scorri a destra per i dettagli →",label)
    w.merge_range("D11:H11","Prima riga verde = lotto base    •    Azzurro = lotti alternativi",hint)
    w.set_row(11,34)
    for i,header in enumerate(["Categoria","Codice voce","Descrizione voce","Includi","Quantità","Unità","Tariffa €","Costo €/pz","Produttività\npz/min","Pezzi/conf","Min/conf","Setup\nmin","Lotto voce\npz","Peso manuale\nkg","Materiale","Forma","Lunghezza\nmm","Larghezza\nmm","Spessore\nmm","Ø esterno\nmm","Ø interno\nmm","Fornitore","Note voce","Peso usato\nkg"]):
        w.write(11,i,header,units if i in [5,8,9,10,11,12,13,16,17,18,19,20] else head)
    for col,items in [("A",cats),("D",["SI","NO"]),("F",["€/pz","€/kg","€/m","pz/min","min/conf","€/lotto"]),("O",list(materials)),("P",["piatto","nastro","tondino","tubo"])]:
        choices(w,col+"13:"+col+"52",items)
    for area,kind,op,val in [("B6","integer",">",0),("D5:D10","integer",">",0),("B7","decimal",">=",0),
            ("B8","decimal",">=",0),("B9","decimal","between",0),("E13:E52","decimal",">",0),
            ("G13:G52","decimal",">=",0),("I13:N52","decimal",">=",0),("Q13:U52","decimal",">",0)]:
        w.data_validation(area,dict(validate=kind,criteria=op,value=val,**({"maximum":0.999999999999999} if op=="between" else {})))
    w.conditional_format("A13:H52",dict(type="formula",criteria='=AND(COUNTA($A13:$G13)>0,OR($A13="",$C13="",$D13="",$E13="",$F13=""))',format=alert))
    for r in range(13,53):
        for c in "ABCDEFGIJKLMNOPQRSTUVW":
            w.write_blank(c+str(r),None,txt if c in "ABCDFOPVW" else money if c=="G" else num)
        def formula(c,s):
            w.write_formula(c+str(r),"="+s,result,"")
        density = "+".join(f'(O{r}="{mat}")*{d}' for mat,d in materials.items())
        volume = f'Q{r}*IF(OR(P{r}="piatto",P{r}="nastro"),R{r}*S{r},PI()*(T{r}^2-IF(P{r}="tubo",U{r}^2,0))/4)'
        formula("X",f'IF(A{r}="","",IF(N{r}<>"",N{r},{volume}*({density})/10^9))')
        formula("Y",f'IF(D{r}<>"SI",0,IF(F{r}="pz/min",IF(I{r}>0,$B$7/I{r}*E{r},0),IF(F{r}="min/conf",K{r}/J{r}*$B$7,IF(F{r}="€/lotto",0,IF(F{r}="€/kg",X{r},IF(F{r}="€/m",Q{r}/1000,1))*E{r}*G{r}))))')
        formula("Z",f'IF(AND(D{r}="SI",A{r}="LAVORAZIONE INTERNA"),L{r}*$B$7,0)')
        formula("AA",f'IF(AND(D{r}="SI",F{r}="€/lotto"),G{r},0)')
        for j,c in enumerate(["H","AB","AC","AD","AE","AF","AG"],4):
            lot=f'$D${j}'
            formula(c,f'IF(OR(A{r}="",{lot}=""),"",Y{r}+Z{r}/IF(AND($B$10="VOCE",M{r}>0),M{r},MAX({lot},M{r}))+AA{r}/{lot})')
book.close()
