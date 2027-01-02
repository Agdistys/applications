import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const s=fs.readFileSync('../../ouquandqui/app.js','utf8');
const c=vm.createContext({URL,fmt:(n,d)=>n.toFixed(d)});
for(const k of ['STATION HOURS','PRICE FRESHNESS','STATION FUELS','STOP VERIFICATION','MULTI STOP'])
 vm.runInContext(s.split('// BEGIN '+k+' MODEL\n')[1].split('// END '+k+' MODEL')[0],c);
vm.runInContext('function geomPoint'+s.split('function geomPoint')[1].split('function stationFrom')[0],c);
vm.runInContext('function stopProblem'+s.split('function stopProblem')[1].split('function renderStopVerification')[0].split('function updateStopPriceControls')[0],c);
const row=(id,patch={})=>({id:String(id),adresse:'Station '+id,ville:'Commune',cp:'38000',
 geom:[45+(id-100)*.001,5+(id-100)*.001],e10_prix:1.75,e10_maj:'2026-09-17T08:30:00Z',
 horaires_automate_24_24:'Oui',services_service:['Eau','Toilettes'],...patch});
const fresh=(id,patch={})=>row(id,{e10_prix:id===101?1.693:1.81,e10_maj:'2026-09-17T09:30:00Z',...patch});
const replyFor=(...rows)=>({results:rows,total_count:rows.length});
const time='2026-09-17T10:00:00.000Z',now=Date.parse(time);
function plan(count=2){
 const nodes=[{id:'start',kind:'start',name:'A',point:[45,5]}];
 for(let i=101;i<101+count;i++){
  const r=row(i);nodes.push({id:'station:'+i,kind:'station',name:r.adresse,point:r.geom,price:r.e10_prix,
   liters:10,pause:5,updated:r.e10_maj,receivedAt:'2026-09-17T09:00:00Z'});
 }
 nodes.push({id:'end',kind:'end',name:'B',point:[45.005,5.005]});
 const n=nodes.length-1;
 return c.multiValidatePlan({version:1,id:'test',name:'Essai',calculatedAt:'2026-09-17T09:00:00Z',savedAt:null,fuel:'E10',nodes,
  inputs:{cons:6.2,initial:20,capacity:60,reserve:30,referencePrice:1.55},routing:{provider:'osrm',vehicle:{type:'car'},optimization:'fastest',avoid:[]},
  reference:{distance:800,duration:80},meeting:null,route:{distance:n*320,duration:n*32,
   legs:Array.from({length:n},()=>({distance:320,duration:32})),geometry:{type:'LineString',coordinates:nodes.map(n=>[...n.point].reverse())},resourceVersion:null}});
}
function propose(p=plan(),patches=[],required=[]){
 const rows=p.nodes.slice(1,-1).map((n,i)=>{
  const raw=patches[i]===null?null:fresh(101+i,patches[i]);
  const r=raw?c.multiOpeningRecord(replyFor(raw),n,time):{id:n.id,checkedAt:time,status:'unavailable',details:null,reason:'Inconnu'};
  return c.multiPumpRecord(p,n,r,raw,patches[i]===null&&i===1);
 });
 return c.multiOpeningProposal(p,rows,time,required);
}
const view=(p,t=now,history=false)=>c.multiPumpSummary(p,t,history);
test('ARR-06 • deux prix comparés à la référence sans remplacer les montants du plan',()=>{
 const p=plan(),original=JSON.stringify(p),q=propose(p);
 assert.equal(JSON.stringify(p),original);assert.equal(view(q).items[0].delta,-57);assert.equal(view(q).items[1].delta,60);
 assert.equal(view(q).total.toFixed(2),'35.03');assert.equal(c.multiReview(q).subtotal,35);
 assert.equal(q.inputs.referencePrice,1.55);assert.equal(q.nodes[1].price,1.75);
});
test('ARR-06 • trois stations, toutes les étapes comptent',()=>{
 const q=propose(plan(3));assert.equal(view(q).items.length,3);assert.equal(view(q).total.toFixed(2),'53.13');
});
test('CAL-06 • achat manquant distinct d’un achat explicitement nul',()=>{
 const p=plan();p.nodes[1].liters=null;assert.equal(view(propose(p)).total,null);
 p.nodes[1].liters=0;assert.equal(view(propose(p,[{e10_prix:null}])).total,18.1);
});
test('FIC-03 • horaires seuls toujours lisibles',()=>{
 const p=plan(),rows=p.nodes.slice(1,-1).map((n,i)=>c.multiOpeningRecord(replyFor(fresh(101+i)),n,time));
 const old=c.multiOpeningProposal(p,rows,time);assert.equal(old.stationChecks.version,1);assert.equal(view(old),null);
 assert.equal(propose(old).stationChecks.version,2);assert.equal(old.stationChecks.version,1);
});
test('STA-09 • une rupture annule le total et impose un réexamen du départ',()=>{
 const p=propose(plan(),[{e10_rupture_type:'temporaire'}]);assert.equal(view(p).total,null);
 assert.equal(view(p).blocked[0].node.id,'station:101');assert.equal(view(p).items[0].quote.price,null);
});
test('STA-09 • panne et donnée manquante après une rupture',()=>{
 let p=propose(plan(),[{carburants_indisponibles:['E10']}]);
 for(const x of [null,{e10_prix:null},{e10_maj:'2025-01-01T10:00:00Z'}]){
  p=propose(p,[x]);assert.equal(view(p).blocked.length,1);
 }
 assert.equal(view(propose(p)).blocked.length,0);
});
test('STA-10 • services exigés indépendants du prix',()=>{
 const v=view(propose(plan(),[{services_service:[]}],['Eau']));
 assert.equal(v.total,null);assert.equal(v.blocked.length,1);assert.match(v.blocked[0].issue,/Eau/);assert.ok(v.items[1].eligible);
});
test('STA-09 • échec partiel sans contamination des autres arrêts',()=>{
 const v=view(propose(plan(3),[null,null]));assert.equal(v.total,null);assert.equal(v.blocked.length,1);
 assert.equal(v.blocked[0].node.id,'station:102');assert.ok(v.items[2].eligible);
});
test('FIC-07 • déclaration reculée ou modifiée au même instant',()=>{
 const q=propose();
 for(const patch of [{e10_prix:1.21},{e10_maj:'2026-09-17T09:01:00Z'}]){
  const v=view(propose(q,[patch]));assert.equal(v.total,null);assert.equal(v.items[0].eligible,false);
 }
});
test('FIC-08 • montant non vérifiable ou incohérent',()=>{
 for(const patch of [{e10_prix:0},{e10_maj:null},{e10_maj:'2026-09-17T10:01:00Z'},{e10_prix:'illisible'}]){
  const v=view(propose(plan(),[patch]));assert.equal(v.total,null);assert.equal(v.blocked.length,0);
 }
});
test('FIC-09 • consultation de 24 heures et copie historique',()=>{
 const p=propose(plan(),[],['Eau']);
 assert.ok(view(p,now+86400000-1).total);assert.equal(view(p,now+86400000).total,null);
 assert.equal(view(p,now+86400000).blocked.length,2);
 assert.equal(view(p,now,true).total,null);assert.equal(view(p,now-1).total,null);
});
test('ARR-06 • lecture des versions anciennes et refus des relevés altérés',()=>{
 const current=propose();assert.equal(c.multiValidateStore({version:5,entries:[current]}).entries[0].stationChecks.version,2);
 for(const edit of [v=>v.version=3,v=>v.required=['Eau','Eau'],v=>v.rows.reverse(),v=>v.rows[0].report.quote.price=0,
  v=>v.rows[0].report.quote.fuel='E85',v=>v.rows[1].report.moved=true,v=>v.rows[0].report.quote.outage='permanent',
  v=>v.rows[1].report.latest=now+1,v=>v.rows[0].report.quote.bad=true]){
  const p=structuredClone(current);edit(p.stationChecks);assert.throws(()=>c.multiValidatePlan(p));
 }
});
