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
