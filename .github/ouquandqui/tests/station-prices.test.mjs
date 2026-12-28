import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const model=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const name of ['PRICE FRESHNESS MODEL','STATION FUELS MODEL']){
 vm.runInContext(source.split('// BEGIN '+name+'\n')[1].split('// END '+name)[0],model);
}
const info=(record={},fuel='E85')=>model.stationQuotes(record).find(x=>x.fuel===fuel);
const now=Date.parse('2026-09-17T10:00:00Z');
const at=h=>new Date(now-h*3600000).toISOString();
const status=fields=>model.stationQuoteStatus(info(fields),at(0),now);
test('fiche prix • six carburants, date et rupture dans la même projection',()=>{
 const fields=vm.runInContext('stationFields',model).split(',');
 assert.equal(fields.length,new Set(fields).size);
 for(const fuel of ['gazole','sp95','sp98','e85','e10','gplc']){
  for(const key of ['prix','maj','rupture_type','rupture_debut'])assert.ok(fields.includes(fuel+'_'+key));
 }
 assert.ok(fields.includes('carburants_indisponibles'));
 assert.equal(model.stationQuotes({}).length,6);
});
test('fiche prix • un prix invalide ou absent ne devient pas un plein gratuit',()=>{
 for(const bad of [false,true,0,-1,'',null,undefined,NaN,Infinity,'0,88',[.89],'1x','0x1','1<script>']){
  assert.equal(info({e85_prix:bad}).price,null);
 }
 assert.equal(status({}),'missing');
 assert.equal(status({e85_prix:'1x'}),'invalid');
 assert.equal(info({e85_prix:'0.887'}).price,.887);
});
test('fiche prix • la rupture masque le prix résiduel pour ce seul carburant',()=>{
 for(const [type,expected] of [['temporaire','temporary'],[' DÉFINITIVE ','permanent'],['autre','reported']]){
  const row={e10_prix:1.55,e85_prix:.876,e85_rupture_type:type,e85_rupture_debut:at(2)};
  assert.equal(status(row),expected);assert.equal(info(row).price,null);
  assert.equal(info(row).since,at(2));assert.equal(info(row,'E10').price,1.55);
 }
 assert.equal(info({e85_rupture_type:'null',e85_prix:.876}).price,.876);
});
test('fiche prix • déclaration partielle ou contradictoire de rupture',()=>{
 for(const fields of [{carburants_indisponibles:['SP95','e85']},{carburants_indisponibles:'E10, E85'},{e85_rupture_debut:at(2)}]){
  const row={...fields,e85_prix:.91,e85_maj:at(1)};
  assert.equal(info(row).price,null);assert.equal(status(row),'reported');
 }
});
test('fiche prix • seuils 48 heures et sept jours propres à chaque carburant',()=>{
 for(const [hours,state] of [[48,'recent'],[48.1,'warning'],[168,'warning'],[168.1,'old']]){
  assert.equal(status({e85_prix:.859,e85_maj:at(hours),e10_maj:at(.5)}),state);
 }
});
test('fiche prix • la réception ne date jamais un prix incomplet ou futur',()=>{
 for(const date of [null,undefined,'2026-02-31T12:00:00Z','2026-09-12 12:00',at(-1)]){
  assert.equal(status({e85_prix:.877,e85_maj:date}),'undated');
 }
});

vm.runInContext(source.split('// BEGIN PAUSED STATION MODEL\n')[1].split('// END PAUSED STATION MODEL')[0],model);
test('station prévue • seul un numéro de station explicite permet une requête',()=>{
 const lookup=node=>model.stopSheetIdentifier({kind:'station',...node});
 assert.equal(lookup({stationId:25115001}),'25115001');
 assert.equal(lookup({id:'station:124127'}),'124127');
 for(const id of ['','gare','0','null','undefined','27 01','1 or true','1&where=1','-1','19.5','9999999999999999',[123],{}]){
  assert.equal(lookup({stationId:id}),null);
 }
 assert.equal(lookup({id:'1234'}),null);
 assert.equal(lookup({id:'station:126',kind:'pickup'}),null);
});
test('station prévue • résultat unique et de même identité',()=>{
 const r={id:123},read=o=>model.stopSheetRecord(o,'123');
 assert.equal(read({results:[r],total_count:1}),r);
 for(const bad of [{},{results:[null]},{results:[]},{results:[r,r]},{results:[{id:124}]},{results:[r],total_count:2},
  {results:[{id:[123]}]},{results:[r],total_count:true}]){
  assert.throws(()=>read(bad),/non identifiée/);
 }
});
test('station prévue • une rupture sur un autre carburant ne bloque pas la sélection',()=>{
 const s={quotes:model.stationQuotes({e10_prix:1.75,e85_rupture_type:'temporaire'}),fuel:'E10',services:[]};
 assert.equal(model.stopSheetStatus(null,s).warning,'');
 assert.match(model.stopSheetStatus(null,{...s,fuel:'E85'}).warning,/E85 signalé indisponible/);
});
test('station prévue • horaires et services modifiés, service absent ou incomplet',()=>{
 const s={fuel:'E10',quotes:[],services:['Toilettes'],hours:'{}',automate:'Non'};
 const before={...s,automate:'Oui'};
 const changed=model.stopSheetStatus(before,s,['Toilettes','Aire de lavage']);
 assert.equal(changed.servicesMissing,true);
 assert.match(changed.warning,/Horaires ou automate modifiés/);
 assert.equal(model.stopSheetStatus(s,s,['Toilettes']).servicesMissing,false);
});
const node={kind:'station',stationId:'123',name:'Libellé du trajet',point:[45,5]};
const place={id:123,address:'Rue des tests',city:'Test',lat:45,lon:5};
test('lieu de la fiche • conserver le point et la source sans prix, état ou détail du trajet',()=>{
 const s={...place,price:1.75,services:['Eau'],updated:'hier',path:[0,1],fuel:'E10'};
 const saved=model.stopSheetPlace(node,s);
 assert.deepEqual({...saved},{...place,id:'123'});
 s.lon=6;assert.equal(saved.lon,5);
});
test('lieu de la fiche • identité vérifiée même sur plusieurs étapes',()=>{
 const multi={kind:'station',id:'station:123',point:[45,5]};
 assert.equal(model.stopSheetPlace(multi,place).id,'123');
 for(const n of [{...node,stationId:124},{...multi,id:'123'},{...node,kind:'pickup'},{...node,point:null},{...node,point:[5,45]}])
  assert.equal(model.stopSheetPlace(n,place),null);
});
test('lieu de la fiche • ne jamais compléter avec un libellé de guidage ou une position manquante',()=>{
 for(const part of [{address:''},{address:1},{address:' '.repeat(2)},{id:'null'},{id:[123]},{lon:NaN},{lat:null},{lat:45.1}]){
  assert.equal(model.stopSheetPlace(node,{...place,...part}),null);
 }
 assert.equal(model.stopSheetPlace({...node,point:[92,5]},{...place,lat:92}),null);
});
