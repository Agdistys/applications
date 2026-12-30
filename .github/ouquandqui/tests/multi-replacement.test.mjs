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

for(const name of ['multiStation','stationInfo','stationFrom','savedStationPoint','stopSheetIdentifier']){
 const a=s.indexOf('function '+name+'(');
 vm.runInContext(s.slice(a,name==='multiStation'?s.indexOf('\n',a):s.indexOf('\n}',a)+2),c);
}
const choices=(p,rows,index=1)=>c.multiSwapChoices(p,index,p.nodes[index].point,rows,now);
function replacement(p=plan(),index=1){
 const nodes=c.multiSwapNodes(p,index,choices(p,[row(104)],index)[0].station,now);
 const route={...p.route,distance:p.route.distance+200,duration:p.route.duration+20,
  legs:p.route.legs.map((l,i)=>i?l:{distance:l.distance+200,duration:l.duration+20}),
  geometry:{type:'LineString',coordinates:nodes.map(n=>[...n.point].reverse())}};
 return c.multiSwapRoute(p,nodes,route,'nouveau',time);
}
function review(p,patches={},required=[],index=1){
 const rows=p.nodes.filter(n=>n.kind==='station').map(n=>{
  const id=Number(n.id.slice(8)),raw=fresh(id,patches[id]);
  return c.multiPumpRecord(p,n,c.multiOpeningRecord(replyFor(raw),n,time),raw);
 });
 return c.multiSwapReviewed(p,rows,required,index,now);
}
test('ARR-06 • points publics, aucune répétition et tri géographique',()=>{
 const p=plan(3),items=choices(p,[row(106),row(101),row(104),row(103),row(107),row(107)]);
 assert.equal(items.length,2);assert.equal(items[0].station.id,'104');assert.ok(items[1].distance>items[0].distance);
});
test('ARR-06 • coordonnées déplacées ou incohérentes, borne des 100 fiches',()=>{
 const p=plan();assert.throws(()=>c.multiSwapChoices(p,1,[46,5],[],now));
 assert.throws(()=>choices(p,Array(101).fill(row(104))));
 assert.equal(choices(p,[row(110,{geom:[47,5]}),row(111,{geom:null}),row(112,{geom:row(101).geom}),row(113,{id:'maison'})]).length,0);
});
test('STA-10 • services et carburant de toutes les étapes',()=>{
 const p=propose(plan(),[],['Eau']);
 assert.equal(choices(p,[row(110,{services_service:[]}),row(111,{services_service:null}),row(112,{e10_prix:null}),row(113)]).length,1);
});
test('STA-09 • prix absent, futur, trop ancien, invalide ou en rupture',()=>{
 const patches=[{e10_maj:null},{e10_maj:'2026-09-18T10:00:00Z'},{e10_maj:'2020-04-04T10:00:00Z'},{e10_prix:4},{e10_rupture_type:'temporaire'}];
 assert.equal(choices(plan(),patches.map((x,i)=>row(110+i,x))).length,0);
});
test('ARR-06 • préservation des quantités, des pauses et des points restants',()=>{
 const p=plan(3);p.nodes[2].pause=17;p.nodes[2].liters=null;const before=JSON.stringify(p);
 const draft=replacement(p,2);assert.equal(draft.nodes[2].pause,17);assert.equal(draft.nodes[2].liters,null);
 assert.equal(draft.nodes[2].id,'station:104');assert.deepEqual(draft.nodes[3],p.nodes[3]);assert.equal(JSON.stringify(p),before);
});
test('ARR-06 • un rendez-vous ne peut pas être remplacé',()=>{
 const p=plan();p.nodes.splice(1,0,{id:'prise',kind:'pickup',name:'Prise',point:[45,5]});
 p.nodes.splice(3,0,{id:'depose',kind:'dropoff',name:'Dépose',point:[45.002,5.002]});
 const station=choices(p,[row(104)],2)[0].station;assert.throws(()=>c.multiSwapNodes(p,1,station,now));
 const nodes=c.multiSwapNodes(p,2,station,now);assert.equal(nodes[1].kind,'pickup');assert.equal(nodes[3].kind,'dropoff');
});
test('ARR-06 • portions manquantes, tracé hors zone, horloge antérieure',()=>{
 const p=plan(),draft=replacement(p);
 for(const patch of [{legs:[]},{geometry:{type:'LineString',coordinates:[[5,45],[8,48]]}}])
  assert.throws(()=>c.multiSwapRoute(p,draft.nodes,{...draft.route,...patch},'r',time));
 assert.throws(()=>c.multiSwapRoute(p,draft.nodes,draft.route,'r','2026-09-16T08:00:00Z'));
});
test('CAL-06 • nouvelle base budgétaire, achats et coût du carburant distincts',()=>{
 const p=plan();p.budget={};p.sharing={};const draft=review(replacement(p));const delta=c.multiSwapSummary(p,draft,1);
 assert.equal(draft.budget,null);assert.equal(draft.sharing,null);assert.equal(draft.savedAt,null);
 assert.equal(delta.meters,200);assert.equal(delta.seconds,20);assert.equal(delta.subtotal,36.2);
 assert.ok(delta.fuelCost>delta.previousFuelCost);assert.ok(delta.fuelCost<delta.subtotal);assert.equal(draft.nodes[1].price,1.81);
});
test('STA-10 • nouvelle station non conforme lors de la relecture',()=>{
 for(const patch of [{services_service:[]},{e10_prix:null},{e10_rupture_type:'temporaire'},{e10_maj:'2026-09-17T07:00:00Z'}])
  assert.throws(()=>review(replacement(),{104:patch},['Eau']),/Remplacement non confirmé/);
});
test('STA-09 • rupture de l’autre arrêt, total et guidage réservés',()=>{
 const p=plan(),draft=review(replacement(p),{102:{carburants_indisponibles:['E10']}});
 assert.equal(draft.nodes[2].price,null);assert.equal(view(draft).blocked.length,1);assert.equal(c.multiSwapSummary(p,draft,1).subtotal,null);
});
test('AUT-01 • réserve insuffisante, débordement et achat inconnu',()=>{
 const p=plan();p.inputs.initial=1;assert.ok(c.multiSwapSummary(p,replacement(p),1).reserve);
 p.inputs.initial=59;assert.ok(c.multiSwapSummary(p,replacement(p),1).overflow);
 p.inputs.initial=20;p.nodes[1].liters=null;assert.ok(c.multiSwapSummary(p,replacement(p),1).uncertain);
});
test('ARR-06 • station réutilisée, mauvais carburant ou choix périmé',()=>{
 const p=plan(),station=choices(p,[row(104)])[0].station;
 for(const patch of [{id:'102'},{fuel:'Gazole'},{updated:null},{lat:47}])assert.throws(()=>c.multiSwapNodes(p,1,{...station,...patch},now));
});
