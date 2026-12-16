import { expect, it } from "vitest";
import { QUOTE_LOGO_JPEG_BASE64 as jpeg, QUOTE_LOGO_WIDTH, QUOTE_LOGO_HEIGHT } from "./ddf-logo-asset";
import { cropArea, asPdfPicture, pictureKey } from "./quote-image-capture";
import { productImageKeys } from "./quote-product-image";
import { buildQuotePdfFile } from "./quote-pdf-file";
import { duplicateProductForNewLot, moveQuoteProductToIndex } from "./quote-calculation";

it("calcola il ritaglio sui pixel della sorgente in entrambi i versi e limita la selezione ai bordi",()=>{
  const a={x:0.75,y:0.8}, b={x:-0.1,y:0.25};
  expect(cropArea(a,b,2000,1000)).toEqual({left:0,top:250,width:1500,height:550});
  expect(cropArea(b,a,2000,1000)).toEqual(cropArea(a,b,2000,1000));
});

it("mantiene la foto sulla riga spostata e duplicata e scarta riferimenti malformati",async()=>{
  const key=await pictureKey(jpeg);
  const items=duplicateProductForNewLot([{immagine_prodotto:key},{}],0);
  const prodotti=moveQuoteProductToIndex(items,0,2);
  expect(prodotti.map(p=>p.immagine_prodotto)).toEqual([key,undefined,key]);
  expect(productImageKeys({prodotti})).toEqual([key]);
  expect(()=>productImageKeys({prodotti:[{immagine_prodotto:"https://example.org"}]})).toThrow();
});

it("riusa l’immagine su più pagine senza aggiungere pagine di allegati e blocca un PDF incompleto",async()=>{
  const key=await pictureKey(jpeg);
  const picture=asPdfPicture(jpeg);
  expect([picture.imageWidth,picture.imageHeight]).toEqual([QUOTE_LOGO_WIDTH,QUOTE_LOGO_HEIGHT]);
  const doc={prodotti:Array.from({length:9},(_,i)=>({descrizione:"Riga "+i,a_forfait:true,valore_forfait:20,immagine_prodotto:key})),totale_finale:180};
  expect(()=>buildQuotePdfFile(doc)).toThrow(/prodotto 1/);
  const pdf=Buffer.from(buildQuotePdfFile(doc,1,{productImages:{[key]:picture},attachmentPages:[{...picture,caption:"Scheda"}]}).bytes).toString("latin1");
  expect(pdf.match(/\/Subtype \/Image/g)).toHaveLength(3);
  expect(pdf.match(/\/Att0 Do/g)).toHaveLength(1);
  expect(pdf.match(/\/Att1 Do/g)).toHaveLength(9);
  expect(pdf.match(/\/Att1 7 0 R/g)!.length).toBeGreaterThan(1);
});
