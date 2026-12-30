import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {start,end,road} from './helpers/navigation.mjs';
import {point} from './helpers/close-roads.mjs';
const engine={structuredClone};
vm.createContext(engine);
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],engine);
const first=point(120,130),second=point(250,220),now=1800000000000;
function plan(provider='osrm',kind='station'){
 const pts=[start,first,second,end];
 const nodes=pts.map(([x,y],i)=>({kind:['start',kind,'station','end'][i],point:[y,x],name:['Départ','Halte A','Halte B','Centre'][i]}));
 return engine.guidanceModel(road(pts,provider),provider,nodes);
}
function tick(m,s,[longitude,latitude],delta){
 const timestamp=now+delta;
 return engine.guidanceTrack(m,s,{coords:{longitude,latitude,accuracy:4},timestamp},timestamp);
}
for(const provider of ['ign','osrm']){
 test(provider+' • seule la prochaine halte est mise en avant avec la destination',()=>{
  const model=plan(provider);
  assert.deepEqual(Array.from(engine.guidanceTargets(model,0),x=>x.name),['Halte A','Centre']);
  assert.deepEqual(Array.from(engine.guidanceTargets(model,1),x=>x.name),['Halte B','Centre']);
  assert.deepEqual(Array.from(engine.guidanceTargets(model,2),x=>x.name),['Centre']);
  assert.deepEqual(Array.from(model.steps.filter(s=>s.type==='arrive'),s=>s.text),['Station à proximité','Station à proximité','Destination à proximité']);
 });
 test(provider+' • une position reçue en retard ne valide pas le départ après la pause',()=>{
  const m=plan(provider);
  const approach=tick(m,null,first,0),stopped=tick(m,approach,first,3000);
  assert.equal(stopped.status,'stop');
  const restart=engine.guidanceNextLeg(m,stopped);
  for(const time of [1500,3000]){
   const [longitude,latitude]=second;
   const late=engine.guidanceTrack(m,restart,{coords:{longitude,latitude,accuracy:5},timestamp:now+time},now+4000);
   assert.equal(late.ignored,true);assert.equal(late.progress,m.ends[0].at);
  }
  const poor=tick(m,restart,point(-300,-100),5000);
  assert.equal(poor.status,'uncertain');
  const valid=tick(m,poor,first,8000);
  assert.equal(valid.status,'active');
  assert.equal(valid.progress,m.ends[0].at);
  assert.equal(valid.leg,1);
  assert.equal(valid.entry,null);
 });
}
test('les rendez-vous et les accès routiers restent distincts des pompes',()=>{
 const m=plan('osrm','pickup');
 const access=m.ends[0].point;
 m.ends[0].node.point=point(120,195).reverse();
 const t=engine.guidanceTarget(m,0);
 assert.equal(t.kind,'stop');assert.equal(t.label,'Prise en charge');
 assert.equal(Math.round(t.offset),65);
 assert.deepEqual(t.point,access);
 assert.equal(m.steps.find(s=>s.type==='arrive').text,'Prise en charge à proximité');
 assert.equal(engine.guidanceMeetingCue(m.ends[0].node,access),'Accès au point de prise en charge');
 assert.equal(engine.guidanceTargets(m,80).length,0);
});
test('le relevé ponctuel du plein ne peut confirmer la même seconde qu’au point atteint',()=>{
 const m=plan(),stop=tick(m,tick(m,null,first,0),first,3000);
 const resume=engine.guidanceNextLeg(m,stop);
 function snapshot([longitude,latitude],delta){
  return engine.guidanceTrack(m,resume,{coords:{longitude,latitude,accuracy:4},timestamp:now+delta},now+3100,true);
 }
 assert.equal(snapshot(first,3000).status,'active');
 assert.equal(snapshot(second,3000).ignored,true);
 assert.equal(snapshot(first,2999).ignored,true);
});
for(const provider of ['ign','osrm'])test(provider+' • un virage de longueur nulle à la station ne remplace jamais l’arrivée',()=>{
 const stop=point(240,0),pts=[start,stop,end];
 const nodes=pts.map(([x,y],i)=>({kind:['start','station','end'][i],point:[y,x]}));
 const m=engine.guidanceModel(road(pts,provider),provider,nodes);
 const approach=tick(m,null,point(140,0),0);
 assert.equal(approach.next.text,'Station à proximité');
 assert.equal(Math.round(approach.next.distance),100);
 const near=tick(m,approach,stop,10000);
 assert.equal(near.next.text,'Station à proximité');
 assert.equal(tick(m,near,stop,13000).status,'stop');
 const visible=m.steps.filter(step=>engine.guidanceStepVisible(m,step));
 assert.deepEqual(Array.from(visible,x=>x.type),['depart','arrive','depart','turn','arrive']);
});

test('reprise • seules les durées restant sur la portion de la station comptent',()=>{
 const m=plan(),end=m.ends[0].at;
 const state=tick(m,null,start,0),seconds=engine.guidanceStationSeconds(m,state);
 const through=m.steps.filter(x=>x.leg===0).reduce((sum,x)=>sum+x.duration,0);
 assert.ok(Math.abs(seconds-through)<.001);assert.ok(seconds<m.seconds);
 const mid={...state,projectedAt:end/2,progress:end*.7};
 assert.ok(Math.abs(engine.guidanceStationSeconds(m,mid)-seconds/2)<.01);
 const flat=structuredClone(m);flat.steps.find(s=>s.leg===0&&s.type==='arrive').duration=9;
 assert.ok(Math.abs(engine.guidanceStationSeconds(flat,mid)-seconds/2-9)<.01);
 // Changing travel speeds need a weighted sum rather than an overall distance ratio.
 const steps=[{at:0,end:90,leg:0,duration:20},{at:90,end:100,leg:0,duration:120},{at:100,end:160,leg:1,duration:60}];
 const model={steps,ends:[{at:100,node:{kind:'station'}},{at:160,node:{kind:'end'}}]};
 assert.equal(engine.guidanceStationSeconds(model,{...state,projectedAt:45}),130);
 assert.equal(engine.guidanceStationSeconds(model,{...state,projectedAt:95}),60);
 assert.equal(engine.guidanceStationSeconds(model,{...state,projectedAt:100}),0);
});
test('reprise • une étape intermédiaire, une position douteuse ou un horaire manquant restent inconnus',()=>{
 const m=plan(),s=tick(m,null,start,0);
 for(const partial of [{status:'paused'},{status:'uncertain'},{fork:{}},{projectedAt:NaN},{projectedAt:-1},{projectedAt:m.meters},{leg:2}]){
  assert.equal(engine.guidanceStationSeconds(m,{...s,...partial}),null);
 }
 const other=plan('osrm','pickup');
 assert.equal(engine.guidanceStationSeconds(other,s),null);
 assert.ok(engine.guidanceStationSeconds(other,{...s,leg:1,projectedAt:other.ends[0].at})>0);
 m.steps[0].duration=null;assert.equal(engine.guidanceStationSeconds(m,s),null);
});
test('reprise • l’identité de la station résiste à la renumérotation des étapes sans confondre deux lieux',()=>{
 const key=engine.guidanceStationKey,one={kind:'station',stationId:'42',point:[45,5]};
 assert.equal(key(one),key({kind:'station',id:'station:42',point:[45,5]}));
 assert.notEqual(key(one),key({...one,point:[45,5.1]}));
 assert.notEqual(key(one),key({...one,stationId:'43'}));
 assert.equal(key({...one,kind:'pickup'}),null);
});
test('reprise • seul le mode informatif permet de garder un arrêt devenu incertain',()=>{
 const decide=engine.guidanceStationDecision;
 for(const state of ['outside','unknown']){
  assert.equal(decide('compatible',state,true,state),'hold');
  assert.equal(decide('compatible',state,false,null),'review');
  assert.equal(decide('compatible',state,false,state),'continue');
  assert.equal(decide(state,'compatible',true,null),'continue');
 }
 assert.equal(decide('outside','unknown',false,'outside'),'review');
});

test('retrait • omettre seulement la station courante et les points déjà atteints',()=>{
 const nodes=[{kind:'start'},{kind:'pickup'},{kind:'station',id:'A',point:[45,5]},
  {kind:'dropoff',point:[46,4]},{kind:'station',id:'A',point:[45,5]},{kind:'end',point:[47,6]}];
 const before=structuredClone(nodes),after=engine.remainingWithoutStation(nodes,1,[4.81,45.72]);
 assert.deepEqual(Array.from(after,n=>n.kind),['start','dropoff','station','end']);
 assert.deepEqual(Array.from(after[0].point),[45.72,4.81]);
 after[1].point[0]=0;
 assert.deepEqual(nodes,before);
 for(const leg of [-1,0,2,4,null,1.5])assert.throws(()=>engine.remainingWithoutStation(nodes,leg,start));
 assert.throws(()=>engine.remainingWithoutStation(nodes.slice(0,3),1,start));
 assert.throws(()=>engine.remainingWithoutStation(nodes,1,[null,45]));
});

test('retrait • position de la demande, limite de 15 secondes et déplacement à la confirmation',()=>{
 const p={at:now,accuracy:5,point:start};
 const valid=(patch={},t=now,e=0)=>engine.skipPositionValid({...p,...patch},now,t,e,p);
 assert.ok(valid());assert.ok(valid({point:point(19,0)},now+15000,15000));
 for(const patch of [{accuracy:51},{at:now-1},{at:now+1},{accuracy:NaN},{point:point(30,0)}])assert.ok(!valid(patch));
 assert.ok(!valid({},now+15001));assert.ok(!valid({},now,15001));assert.ok(!valid({},now,-1));
});

// In-session recovery only operates on the current, already collected sample.
const recoveryModel=vm.createContext({});
const recoverySource=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const section of ['STATION SAMPLING MODEL','STATION WINDOW MODEL','GUIDANCE FUEL MODEL']){
 vm.runInContext(recoverySource.split('// BEGIN '+section+'\n')[1].split('// END '+section)[0],recoveryModel);
}
function emptyComparison(overrides={}){
 const baseline={route:{distance:100000},model:{ends:[{at:30000,roadMeters:30000},{at:100000,roadMeters:70000}],meters:100000}};
 const f={baseline,found:{stations:[],issues:[],plan:{}},options:{fuel:'E10',mode:'near',near:10},queue:[],cursor:0,...overrides};
 f.window=recoveryModel.guidanceFuelWindow(f.options,baseline,f.replacing);
 return f;
}
const recovery=(f,excluded={})=>recoveryModel.guidanceFuelRecoveryPlan(f,{rows:[],excluded},false);
test('zone • élargir explicitement sans modifier le modèle ni dépasser la prochaine étape',()=>{
 const f=emptyComparison({replacing:true,options:{mode:'near',near:20,fuel:'E10'}}),before=structuredClone(f);
 assert.equal(recovery(f).reason,'empty');
 assert.deepEqual(structuredClone(recovery(f).wider),{key:'near',value:40,min:0,max:30});
 assert.deepEqual(structuredClone(f),before);
 const full=emptyComparison({...f,options:{...f.options,near:30}});
 assert.equal(recovery(full).wider,null);
});
test('zone • tolérance bornée et absence de suggestion si le trajet est déjà couvert',()=>{
 const options={mode:'around',fuel:'E10',target:95,tolerance:10};
 const proposal=recovery(emptyComparison({options})).wider;
 assert.deepEqual(structuredClone(proposal),{key:'tolerance',value:30,min:65,max:100});
 for(const mode of ['soon','around','near']){
  const f=emptyComparison({options:{...options,mode,near:100,tolerance:100}});
  assert.equal(recovery(f).wider,null);
 }
});
test('zone • priorité aux accès en attente, puis aux réponses partielles',()=>{
 const f=emptyComparison({queue:[{},{}],cursor:1});f.found.partial=true;
 assert.equal(recovery(f).reason,'pending');assert.match(recovery(f).title,/1 station reste/);
 f.cursor=2;assert.equal(recovery(f).reason,'partial');
 f.found.partial=false;f.found.plan.capped=true;assert.equal(recovery(f).reason,'partial');
 f.found.plan.capped=false;f.found.limited=1;assert.equal(recovery(f).reason,'partial');
});
test('zone • filtres distincts et aucune baisse implicite des exigences',()=>{
 const f=emptyComparison({found:{stations:[{}],plan:{}},queue:[{}],cursor:1});
 const criteria=Object.freeze({range:1,services:1,opening:1,detour:1});
 const r=recovery(f,criteria);
 assert.equal(r.reason,'excluded');
 assert.deepEqual(Array.from(r.actions).slice(0,4),['range','opening','services','detour']);
 assert.equal(recovery(emptyComparison({zoneError:true,problem:'cible'})).reason,'zone');
});
test('zone • ne pas conclure sur un calcul incomplet, un filtre local ou une ancienne position',()=>{
 const f=emptyComparison();
 for(const props of [{busy:true},{problem:'annulé'},{found:null}])assert.equal(recovery({...f,...props}),null);
 for(const filtered of [{rows:[{}]},{rows:[],expired:true}])assert.equal(recoveryModel.guidanceFuelRecoveryPlan(f,filtered,false),null);
 assert.equal(recoveryModel.guidanceFuelRecoveryPlan(f,{rows:[]},true),null);
});

const sampleDefaults={radius:12,spacing:30,maxPoints:24,group:20};
const planGrid=(settings,window={valid:true,length:200,min:50,max:150})=>{
 const section=recoveryModel.stationCollectionSection([[45,5],[47,5]],window,'window');
 return {...recoveryModel.stationSampling(section.coords,settings.spacing,settings.maxPoints),section};
};
test('couverture • limites des requêtes, des groupes et des portions à péage',()=>{
 const read=(raw,toll=false,limit=24)=>recoveryModel.guidanceSampling({...sampleDefaults,...raw},toll,limit);
 for(const raw of [{radius:0},{spacing:101},{maxPoints:25},{group:0},{group:21},{group:1.5},{group:'NaN'}])assert.throws(()=>read(raw));
 assert.throws(()=>read({},false,12));assert.equal(read({group:20},true).group,1);
 assert.equal(read({scope:'route'}).scope,'window');assert.equal(read({group:'3'}).group,3);
});
test('couverture • deux points plafonnés, positions extrêmes et trou central',()=>{
 const settings={...sampleDefaults,maxPoints:2},plan=planGrid(settings);
 assert.equal(plan.capped,true);assert.equal(plan.requested,5);
 assert.equal(plan.points[0][0],45.5);assert.equal(plan.points[1][0],46.5);
 const {gaps}=recoveryModel.guidanceFuelFootprint({plan,settings,answered:[0,1]});
 assert.equal(gaps.length,1);assert.ok(gaps[0][0]>60&&gaps[0][0]<61);assert.ok(gaps[0][1]>139&&gaps[0][1]<140);
});
test('couverture • repérer le côté sans réponse, y compris au-delà du dernier point demandé',()=>{
 const settings={...sampleDefaults,spacing:20},plan=planGrid(settings);
 const {gaps}=recoveryModel.guidanceFuelFootprint({plan,settings,answered:[1,2,4]});
 assert.equal(gaps.length,3);assert.equal(gaps[0][0],50);assert.equal(gaps.at(-1)[1],150);
 const f=emptyComparison({footprint:{gaps}});assert.equal(recovery(f).reason,'partial');
});
test('couverture • maillage resserré sans trou, réponse unique et longueur inconnue',()=>{
 const settings={...sampleDefaults,spacing:20},plan=planGrid(settings);
 assert.equal(recoveryModel.guidanceFuelFootprint({plan,settings,answered:plan.points.map((_,i)=>i)}).gaps.length,0);
 const short=planGrid(settings,{valid:true,length:200,min:0,max:10});
 assert.equal(recoveryModel.guidanceFuelFootprint({plan:short,settings,answered:[0]}).gaps.length,0);
 assert.equal(recoveryModel.guidanceFuelFootprint({plan:{...short,length:0},settings,answered:[0]}).unknown,true);
});
test('couverture • remplacement borné à la première étape et espacement configurable',()=>{
 const f=emptyComparison({replacing:true,options:{mode:'near',near:60,fuel:'E10'}});
 const tight=planGrid({...sampleDefaults,spacing:5},f.window),wide=planGrid(sampleDefaults,f.window);
 assert.equal(tight.section.to,30);assert.ok(tight.points.length>wide.points.length);
 assert.equal(tight.points.at(-1)[0],wide.points.at(-1)[0]);assert.ok(tight.points.at(-1)[0]<46);
});

const accessModel=vm.createContext({structuredClone});
for(const section of ['GUIDANCE MODEL','GUIDANCE FUEL MODEL']){
 vm.runInContext(recoverySource.split('// BEGIN '+section+'\n')[1].split('// END '+section)[0],accessModel);
}
function way(coords,leg=0){
 let at=0;const segments=coords.slice(1).map((b,i)=>{
  const a=coords[i],length=accessModel.guidanceMeters(a,b),segment={at,a,b,leg,length};at+=length;return segment;
 });
 return {segments,meters:at,steps:[{leg,type:'depart'},{leg,type:'arrive'}]};
}
const straight=way([start,point(600,0)]);
test('accès • une station proche de deux passages dans la même étape est ambiguë',()=>{
 const loop=way([start,point(500,0),point(500,10),point(0,10)]);
 assert.equal(accessModel.guidanceFuelLocation(point(120,4),loop).reason,'ambiguous');
 assert.equal(accessModel.guidanceFuelLocation(point(-60,0),straight).reason,'behind');
});
test('accès • discrétisation dense et courbe simple ne créent pas un deuxième passage',()=>{
 const dense=way(Array.from({length:301},(_,i)=>point(i*2,0)));
 assert.ok(accessModel.guidanceFuelLocation(point(300,200),dense).best);
 assert.equal(accessModel.guidanceFuelApproach(dense,straight,1),'');
 assert.equal(accessModel.guidanceFuelApproach(way([start,point(80,0),point(100,50),point(70,80)]),straight,1),'');
});
test('accès • virage de retour subdivisé, sur la seule portion d’accès',()=>{
 const coords=[start,point(90,0),point(95,0),point(100,0),point(95,0),point(82,0),point(15,0)];
 const via=way(coords);
 assert.equal(accessModel.guidanceFuelApproach(via,straight,1),'reverse');
 assert.equal(accessModel.guidanceFuelApproach(way(coords,1),way([start,end],1),2),'reverse');
});
test('accès • sens de circulation comparé à la portion sans station',()=>{
 const other=way([start,point(-200,0),point(-200,80)]);
 assert.equal(accessModel.guidanceFuelApproach(other,straight,1),'opposite');
 assert.equal(accessModel.guidanceFuelApproach(other,other,1),'');
 assert.equal(accessModel.guidanceFuelApproach(way([start,point(-20,0)]),straight,1),'');
});
test('accès • instruction de demi-tour distincte des approximations du tracé',()=>{
 const via=structuredClone(straight),turn={leg:0,type:'turn',modifier:'uturn'};
 via.steps.splice(1,0,turn);assert.equal(accessModel.guidanceFuelApproach(via,straight,1),'uturn');
 turn.leg=1;assert.equal(accessModel.guidanceFuelApproach(via,straight,1),'');
});
test('accès • sans tronçon ou sans arrivée, la comparaison doit rester impossible',()=>{
 assert.equal(accessModel.guidanceFuelApproach({...straight,segments:[]},straight,1),null);
 assert.equal(accessModel.guidanceFuelApproach({...straight,steps:[]},straight,1),null);
 assert.equal(accessModel.guidanceFuelApproach(straight,straight,2),null);
});
test('accès • un changement de sens impose la révision même si le montant reste identique',()=>{
 const row={real:10,extraKm:1,extraMin:2,distanceFromStart:2,accessSeconds:90};
 const revised=approach=>accessModel.guidanceFuelRevision(row,{...row,approach},{},{});
 assert.equal(revised(''),'');assert.match(revised('reverse'),/Sens d’accès/);
});

// Proximity is confirmed independently of the monotone route progress.
function arrivalTick(model,previous,t,{east=0,north=0,speed=null,accuracy=4,age=0}={}){
 const [x,y]=model.ends[previous?.leg??0].point;
 const coords={longitude:x+east/78627,latitude:y+north/111195,speed,accuracy};
 return engine.guidanceTrack(model,previous,{timestamp:now+t,coords},now+t+age);
}
for(const provider of ['ign','osrm']){
 test(provider+' • un passage rapide sur l’accès ne termine ni la station ni la destination',()=>{
  const model=plan(provider);
  for(const leg of [0,2]){
   let s={leg,progress:leg?model.ends[leg-1].at:0};
   for(const [t,north] of [[0,-11],[1000,0],[2100,10]]){
    s=arrivalTick(model,s,t,{north,speed:10});
    assert.equal(s.status,'active');assert.equal(s.nearSince,null);
   }
   s=arrivalTick(model,s,3000,{speed:0});assert.equal(s.nearSince,now+3000);
   s=arrivalTick(model,s,4999,{east:2,speed:0});assert.equal(s.status,'active');
   s=arrivalTick(model,s,5000,{north:2,speed:0});
   assert.equal(s.status,leg?'arrived':'stop');assert.equal(s.next,null);
  }
 });
 test(provider+' • une vitesse élevée contredit deux coordonnées identiques',()=>{
  const model=plan(provider);
  let s=arrivalTick(model,null,0);
  s=arrivalTick(model,s,2100,{speed:12});
  assert.equal(s.status,'active');assert.equal(s.nearSince,null);
  s=arrivalTick(model,s,3000,{speed:0});
  assert.equal(s.status,'active');
  assert.equal(arrivalTick(model,s,5000,{speed:0}).status,'stop');
 });
 test(provider+' • sans vitesse, comparer au point initial et non au seul relevé précédent',()=>{
  const model=plan(provider);
  let s=arrivalTick(model,null,0,{north:-10});
  for(let i=1;i<=5;i++){
   s=arrivalTick(model,s,500*i,{north:-10+4*i});
   assert.equal(s.status,'active');
  }
  assert.equal(s.nearSince,now+2000);
  assert.equal(arrivalTick(model,s,4000,{north:7}).status,'stop');
 });
}
test('aucune confirmation si les deux positions sont décalées, anciennes ou trop imprécises',()=>{
 const model=plan();
 for(const problem of [{east:19,accuracy:19},{accuracy:21},{age:2001},{age:-2001},{north:16,accuracy:20}]){
  let s=arrivalTick(model,null,0,problem);
  s=arrivalTick(model,s,2500,problem);assert.equal(s.status,'active');assert.equal(s.nearSince,null);
  s=arrivalTick(model,s,5200);assert.equal(s.status,'active');assert.equal(s.nearSince,now+5200);
  assert.equal(arrivalTick(model,s,7200).status,'stop');
 }
});
test('un écart ou une coupure invalide la série, un doublon ne la complète jamais',()=>{
 const model=plan();
 for(const issue of [{accuracy:80},{north:120},{speed:8},{east:30},{age:4000}]){
  let s=arrivalTick(model,null,0);
  s=arrivalTick(model,s,1200,issue);assert.equal(s.nearSince,null);
  s=arrivalTick(model,s,5500);assert.equal(s.status,'active');
  assert.equal(arrivalTick(model,s,5500).ignored,true);
  assert.equal(arrivalTick(model,s,5400).ignored,true);
  assert.equal(arrivalTick(model,s,7500).status,'stop');
 }
 let s=arrivalTick(model,null,0);
 assert.equal(arrivalTick(model,s,15000).status,'stop');
 s=arrivalTick(model,s,15001);assert.equal(s.status,'active');
 assert.equal(arrivalTick(model,s,17001).status,'stop');
});
test('la stabilité se mesure sur la position et sur le tracé, indépendamment de la progression mémorisée',()=>{
 const model=plan(),end=model.ends[0],s=arrivalTick(model,null,0);
 for(const offset of [7,21]){
  const check=engine.guidanceArrivalEvidence(s,{...s.last,at:now+2500},end,end.at-offset,now+2500);
  assert.equal(check.reached,false);
  assert.equal(check.nearSince,offset>20?null:now+2500);
 }
});
test('ni une ancienne arrivée ni un changement d’étape ne confirment la suivante',()=>{
 const m=plan(),s=arrivalTick(m,arrivalTick(m,null,0),2000);
 const next=engine.guidanceNextLeg(m,s);
 assert.equal(next.leg,1);assert.equal(next.nearSince,null);assert.equal(next.arrivalAnchor,null);
 // A jump over 120 m after resuming needs a separate branch check.
 const jump=arrivalTick(m,next,10000);
 assert.equal(jump.status,'uncertain');assert.equal(jump.nearSince,null);
 const confirmed=arrivalTick(m,jump,12000);
 assert.equal(confirmed.status,'active');assert.equal(confirmed.nearSince,now+12000);
 assert.equal(arrivalTick(m,confirmed,14000).status,'stop');
});

// Parked at the listed station, beyond the router's access point.
function recessed(provider='osrm',gap=90,kind='station'){
 const points=[start,first,second,end];
 const stops=points.map(([lon,lat],i)=>({kind:['start',kind,'station','end'][i],point:[lat,lon]}));
 stops[1].point=point(120-gap,130).reverse();
 return engine.guidanceModel(road(points,provider),provider,stops);
}
function visitSample(m,s,t,west,{north=0,speed=5,accuracy=4,age=0}={}){
 const [longitude,latitude]=point(120-west,130+north),timestamp=now+t*1000;
 return engine.guidanceTrack(m,s,{coords:{longitude,latitude,speed,accuracy},timestamp},timestamp+age);
}
function enter(m){
 let s=visitSample(m,null,0,0);
 for(const [t,x] of [[4,22],[8,45],[12,67]])s=visitSample(m,s,t,x);
 return s;
}
for(const provider of ['ign','osrm']){
 test(provider+' • approche progressive, arrêt stable hors tracé puis retour sans sauter la deuxième station',()=>{
  const m=recessed(provider),copy=JSON.stringify(m);
  let s=enter(m);
  assert.equal(s.status,'uncertain');assert.equal(s.stationVisit?.phase,'approach');
  assert.equal(s.offCount,0);assert.equal(s.snapped,null);assert.equal(s.next,null);
  s=visitSample(m,s,16,90,{speed:0});assert.equal(s.stationVisit.phase,'checking');
  assert.equal(visitSample(m,s,17.999,89,{speed:0}).status,'uncertain');
  s=visitSample(m,s,18,89,{speed:0});assert.equal(s.status,'stop');assert.equal(s.leg,0);
  assert.equal(s.snapped,null);assert.equal(s.remaining,null);
  s=engine.guidanceNextLeg(m,s);
  assert.equal(visitSample(m,s,18,86).ignored,true);
  for(const [t,x] of [[500,90],[504,68],[508,45],[512,21]]){
   s=visitSample(m,s,t,x);assert.equal(s.status,'uncertain');assert.equal(s.stationVisit.phase,'leaving');
   assert.equal(s.offCount,0);assert.equal(s.next,null);assert.equal(s.leg,1);
  }
  s=visitSample(m,s,516,0);assert.equal(s.status,'active');assert.equal(s.leg,1);
  assert.equal(s.stationVisit,null);assert.equal(s.entry,null);assert.ok(s.next);
  assert.equal(JSON.stringify(m),copy);
 });
 test(provider+' • l’approche du lieu ne déclenche pas de recalcul tant que les relevés convergent',()=>{
  const m=recessed(provider);
  let s=enter(m);
  for(const [t,x] of [[15,78],[17,87],[19,94]]){
   s=visitSample(m,s,t,x);
   assert.equal(s.stationVisit?.phase,'approach');
   assert.equal(engine.guidanceAutoRouteDue({state:s,auto:true,lastRecalculate:0},65000),false);
  }
  for(const [t,x] of [[21,112],[24,131],[27,151]])s=visitSample(m,s,t,x,{speed:10});
  assert.equal(s.status,'offroute');assert.equal(s.stationVisit,null);
  assert.equal(engine.guidanceAutoRouteDue({state:s,auto:true,lastRecalculate:0},65000),true);
 });
 test(provider+' • les mêmes coordonnées sans approche routière ne valent pas un arrêt',()=>{
  const m=recessed(provider);
  const a=visitSample(m,null,0,90,{speed:0});
  assert.equal(visitSample(m,a,3,90,{speed:0}).status,'uncertain');
  assert.equal(visitSample(m,visitSample(m,a,3,90,{speed:0}),6,90,{speed:0}).status,'offroute');
  const ab=visitSample(m,null,0,0);
  const leap=visitSample(m,ab,2,90,{speed:0});
  assert.equal(leap.stationVisit,null);
  assert.notEqual(visitSample(m,leap,5,90,{speed:0}).status,'stop');
 });
}
test('arrêt en retrait • les deux secondes et les six mètres restent requis sans vitesse',()=>{
 const m=recessed();let s=enter(m);
 for(const [t,x] of [[16,78],[17,83],[18,87],[19,92],[20,97]]){
  s=visitSample(m,s,t,x,{speed:null});assert.equal(s.status,'uncertain');
 }
 assert.equal(visitSample(m,s,22,97,{speed:null}).status,'stop');
});
test('arrêt en retrait • doublon, retour tardif, signal dégradé et pause ne complètent aucune série',()=>{
 const m=recessed();const s=visitSample(m,enter(m),16,90,{speed:0});
 assert.equal(s.stationVisit?.phase,'checking');
 assert.equal(visitSample(m,s,16,90,{speed:0}).ignored,true);
 assert.equal(visitSample(m,s,15,90,{speed:0}).ignored,true);
 for(const alt of [visitSample(m,s,17,90,{accuracy:22}),visitSample(m,s,17,90,{age:2100}),visitSample(m,s,17,90,{speed:12}),engine.guidanceUncertain(s,'GPS'),{...s,status:'paused'}]){
  assert.notEqual(visitSample(m,alt,20,90,{speed:0}).status,'stop');
 }
 assert.notEqual(visitSample(m,s,37,90,{speed:0}).status,'stop');
});
test('arrêt en retrait • fin de la tolérance en cas de stagnation, d’éloignement ou de retour en arrière',()=>{
 const m=recessed(),s=enter(m);
 for(const variant of [{x:52,n:0},{x:58,n:48},{x:70,n:0,speed:13}]){
  const next=visitSample(m,s,16,variant.x,{north:variant.n,speed:variant.speed});
  assert.equal(next.stationVisit,null);assert.equal(next.offCount,1);
 }
 let stuck=s;
 for(let t=16;t<=36;t+=4)stuck=visitSample(m,stuck,t,67,{speed:0});
 assert.equal(stuck.status,'offroute');
});
test('arrêt en retrait • ni rendez-vous ni destination, ni station proche, ni mauvaise branche',()=>{
 for(const m of [recessed('ign',90,'pickup'),recessed('osrm',90,'dropoff'),recessed('osrm',22)]){
  assert.equal(enter(m).stationVisit,null);
 }
 const m=recessed();const s=visitSample(m,null,0,0);
 for(const blocked of [{fork:{observedAt:now}},{reacquiring:true},{status:'uncertain'},{status:'offroute'},{status:'paused'},{projectedAt:s.progress-25}]){
  assert.equal(visitSample(m,{...s,...blocked},4,22).stationVisit,null);
 }
});
test('arrêt en retrait • un petit écart admis reste distinct de l’arrivée routière',()=>{
 const m=recessed('osrm',33);
 const road=visitSample(m,null,0,0,{speed:0});
 const inside=visitSample(m,road,3,29,{speed:0});
 assert.equal(inside.status,'uncertain');assert.equal(inside.stationVisit?.phase,'checking');
 assert.equal(visitSample(m,inside,5,31,{speed:0}).status,'stop');
});
test('arrêt en retrait • abandon réel après le plein, aucune tolérance sans limite au départ',()=>{
 const m=recessed(),s=visitSample(m,enter(m),16,90,{speed:0});
 const stopped=visitSample(m,s,18,90,{speed:0});assert.equal(stopped.status,'stop');
 let state=engine.guidanceNextLeg(m,stopped);
 for(const [t,x] of [[33,89],[36,116],[39,140],[42,165]])state=visitSample(m,state,t,x);
 assert.equal(state.status,'offroute');assert.equal(state.leg,1);assert.equal(state.stationVisit,null);
});
test('arrêt en retrait • une approche datée avec retard ne peut pas amorcer la séquence',()=>{
 const m=recessed(),late=visitSample(m,null,0,0,{age:2500});
 assert.equal(late.arrivalPhase,'precision');
 const moved=visitSample(m,late,5,25);
 assert.equal(moved.stationVisit,null);
});
test('arrêt en retrait • la fenêtre totale reste bornée même avec une lente progression régulière',()=>{
 const m=recessed();
 let s=visitSample(m,null,0,0);
 for(let t=4;t<=48;t+=4){
  s=visitSample(m,s,t,18+t,{speed:1});
  assert.equal(s.stationVisit?.phase,'approach');
 }
 s=visitSample(m,s,52,70,{speed:1});
 assert.equal(s.stationVisit,null);assert.equal(s.offCount,1);
});
test('arrêt en retrait • une destination seule ne bénéficie jamais de la tolérance de la station',()=>{
 const target=point(120,130);
 const m=engine.guidanceModel(road([start,target]),'osrm',[{point:start.slice().reverse()},{point:point(30,130).reverse(),kind:'station'}]);
 assert.equal(enter(m).stationVisit,null);
});

// A note made off the road has neither a measured origin nor a remaining range.
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE RANGE MODEL\n')[1].split('// END GUIDANCE RANGE MODEL')[0],engine);
const pumpStop={leg:0,status:'stop',stationVisit:{leg:0,phase:'stopped'}};
const roadFix={point:second,speed:0,at:now+60000,accuracy:4};
const roadState={leg:1,status:'active',progress:500,last:roadFix,snapped:second,confirmedAt:roadFix.at};
function pumpNote(amount='5'){
 const entry=engine.guidanceRangeInput({mode:'liters',amount,cons:5,reserve:30});
 return engine.guidancePumpNote(entry,pumpStop,1,now);
}
test('pompe • seule une halte confirmée hors tracé permet la note sans GPS',()=>{
 assert.ok(engine.guidanceAtPump(pumpStop));
 for(const state of [null,{}, {...pumpStop,status:'waiting'}, {...pumpStop,leg:1},{...pumpStop,stationVisit:null},
  {...pumpStop,stationVisit:{leg:0,phase:'checking'}}]){
  assert.ok(!engine.guidanceAtPump(state));
  assert.throws(()=>engine.guidancePumpNote({},state,1,now));
 }
});
test('pompe • ni portée ni débit avant confirmation personnelle, même après retour',()=>{
 const r=pumpNote();
 assert.equal(r.amount,5);assert.equal(r.status,'pending');assert.equal(r.declaredAt,now);
 for(const key of ['remaining','km','anchor','consumedKm','updatedAt'])assert.ok(!(key in r));
 assert.equal(engine.guidanceRangeStale(r,'Pause'),r);
 for(const status of ['waiting','uncertain','paused','active','offroute']){
  assert.equal(engine.guidanceRangeAdvance(r,{...roadState,status},1,now+60000),r);
 }
});
test('pompe • zéro et réserve nulle admis, champ vide refusé',()=>{
 assert.equal(pumpNote('0').amount,0);assert.throws(()=>pumpNote(''));
 const r=engine.guidancePumpNote(engine.guidanceRangeInput({mode:'km',amount:0,cons:6.2,reserve:0}),pumpStop,1,now);
 assert.equal(r.reserve,0);assert.equal(r.mode,'km');
});
test('pompe • fin à la prochaine halte, destination ou nouvelle portion',()=>{
 const r=pumpNote();
 for(const s of [{...roadState,status:'arrived'},{...roadState,status:'stop'},{...roadState,leg:2}]){
  assert.equal(engine.guidanceRangeAdvance(r,s,1,now+60000),null);
 }
 assert.equal(engine.guidanceRangeAdvance(r,roadState,2,now+60000),null);
});
test('pompe • le retour exige une projection confirmée, sans ambiguïté',()=>{
 const r=pumpNote();
 assert.ok(engine.guidancePumpReady(r,roadState,1));
 assert.ok(engine.guidancePumpReady(r,{...roadState,status:'paused'},1));
 for(const patch of [{leg:0},{entry:{}},{stationVisit:{}},{status:'uncertain'},{snapped:null},{last:null},
  {confirmedAt:now},{last:{...roadFix,point:first}},{last:{...roadFix,accuracy:35}}]){
  assert.ok(!engine.guidancePumpReady(r,{...roadState,...patch},1));
 }
 assert.ok(!engine.guidancePumpReady(r,roadState,2));
});
test('pompe • nouvelle origine datée, arrêt et position ponctuelle obligatoires',()=>{
 const r=pumpNote(),t=roadFix.at;
 const check=(patch={},at=t)=>engine.guidancePumpCheck(r,{...roadState,last:{...roadFix,...patch}},1,at);
 check();check({speed:null});check({speed:2,accuracy:20},t+2000);
 for(const patch of [{accuracy:21},{speed:2.1},{at:t-1},{at:t+1},{point:first}])assert.throws(()=>check(patch));
 assert.throws(()=>check({},t+2001));
 assert.throws(()=>engine.guidancePumpCheck({...r,declaredAt:t},roadState,1,t));
 const input=engine.guidanceRangeInput({...r,amount:'4.5'});
 const current=engine.guidanceRangeDeclare(input,roadState,1,t);
 assert.equal(current.remaining,90);assert.equal(current.declaredAt,t);
 const after=engine.guidanceRangeAdvance(current,{...roadState,progress:600,last:{...roadFix,at:t+10000}},1,t+10000);
 assert.equal(after.remaining,89.9);assert.equal(after.consumedKm,.1);
});

// The banner compares a confirmed estimate with the road to the next
// station, not the straight-line gap or the distance to the final town.
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE FUEL MODEL\n')[1].split('// END GUIDANCE FUEL MODEL')[0],engine);
function forecastCase({provider='osrm',direct=false,offset=0,kind='station'}={}){
 const via=point(120,130);
 const coords=direct?[start,end]:[start,via,end];
 const nodes=coords.map(([x,y],i)=>({point:[y,x],kind:i===0?'start':i===coords.length-1?'end':kind}));
 nodes[1].point[0]+=offset/111195;
 const route=road(coords,provider),model=engine.guidanceModel(route,provider,nodes);
 const state=tick(model,null,start,0);
 const estimate=engine.guidanceRangeDeclare({mode:'km',amount:31,km:31,reserve:30,cons:5},state,0,now);
 return {model,state,estimate,route};
}
function forecast({model,state,estimate},range=estimate.remaining,reserve=estimate.reserve,at=now){
 return engine.guidanceRangeOutlook(model,state,{...estimate,remaining:range,reserve},0,at);
}
for(const provider of ['ign','osrm']){
 test(provider+' • la station sur la première portion prime sur la destination',()=>{
  const h=forecastCase({provider});
  const t=forecast(h,30.2);
  assert.equal(t.kind,'station');assert.equal(t.state,'reserve');
  assert.ok(Math.abs(t.access*1000-h.route.legs[0].distance)<.001);
  assert.ok(t.access>.249&&t.access<.251);assert.ok(t.remaining>29.94&&t.remaining<29.96);
  assert.equal(forecast(h,30.3).state,'margin');
  const end=forecast(forecastCase({provider,direct:true}),.3,0);
  assert.equal(end.kind,'end');assert.equal(end.state,'short');assert.ok(end.access>.94);
 });
}
test('seuils au mètre • le classement précède l’arrondi',()=>{
 const h=forecastCase();
 const leg=h.model.ends[0],step=h.model.steps[0];
 step.roadMeters+=250-leg.roadMeters;leg.roadMeters=250;
 for(const [km,reserve,state] of [[.249,0,'short'],[.25,0,'empty'],[.251,0,'margin'],[30.249,30,'reserve'],
   [30.25,30,'limit'],[30.251,30,'margin'],[1,30,'low'],[0,0,'short']]){
  assert.equal(forecast(h,km,reserve).state,state);
 }
});
test('distances routières • fraction courante et instructions suivantes sans double débit',()=>{
 const h=forecastCase(),step=h.model.steps[0];
 step.roadMeters=126;h.model.steps[1].roadMeters=130;h.model.ends[0].roadMeters=256;
 h.state.projectedAt=h.state.progress=step.end/2;
 h.estimate.anchor.progress=h.state.progress;
 assert.ok(Math.abs(forecast(h).access-.193)<1e-10);
 h.state.projectedAt=h.state.progress=step.end;
 h.estimate.anchor.progress=step.end;
 assert.ok(Math.abs(forecast(h).access-.130)<1e-10);
});
test('aucune prévision avec une portée périmée ou une position non qualifiée',()=>{
 const h=forecastCase();
 assert.ok(forecast(h,31,30,now+15000));
 for(const t of [now-1,now+15001,NaN])assert.equal(forecast(h,31,30,t),null);
 for(const patch of [{status:'paused'},{status:'uncertain'},{status:'offroute'},{status:'stop'},
  {status:'arrived'},{entry:{}},{fork:{}},{stationVisit:{}},{last:null},{confirmedAt:now-1}]){
  assert.equal(forecast({...h,state:{...h.state,...patch}}),null);
 }
 const anchor=h.estimate.anchor;
 for(const patch of [{status:'pending'},{status:'stale'},{anchor:null},{anchor:{...anchor,leg:1}},
  {anchor:{...anchor,revision:1}},{updatedAt:now-1},{remaining:null},{reserve:NaN}]){
  assert.equal(forecast({...h,estimate:{...h.estimate,...patch}}),null);
 }
});
test('accès incomplet • aucune marge sur une station en retrait, une destination décalée ou une rencontre',()=>{
 for(const options of [{offset:90},{direct:true,offset:90},{kind:'pickup'},{kind:'dropoff'}]){
  const t=forecast(forecastCase(options));
  assert.equal(t.state,'unknown');assert.ok(!('margin' in t));assert.ok(!('access' in t));
 }
});
test('portions incomplètes ou incohérentes • ne pas supposer une distance nulle',()=>{
 for(const damage of [
  h=>h.model.steps.shift(),h=>h.model.steps.splice(1,1),h=>h.model.steps[0].roadMeters=null,
  h=>h.model.steps[0].end=NaN,h=>h.model.steps[1].at+=20,h=>h.model.ends[0].roadMeters+=50,
  h=>h.state.projectedAt=-1,h=>h.model.ends[0].roadMeters=0
 ]){
  const h=forecastCase();damage(h);assert.equal(forecast(h).state,'unknown');
 }
});
test('raccourci • deux relevés stables, vitesse absente possible, fin au mouvement',()=>{
 const f=(seconds,speed=0,offset=0,accuracy=4)=>({at:now+seconds*1000,speed,point:point(offset,0),accuracy});
 const first=engine.guidanceRangeRest(null,f(0),now);
 assert.ok(!first.stopped);
 assert.ok(!engine.guidanceRangeRest(first,f(1),now+1000).stopped);
 const still=engine.guidanceRangeRest(first,f(2,null),now+2000);
 assert.ok(still.stopped);
 for(const last of [f(3,3),f(3,0,8),f(3,0,0,35),f(13)]){
  assert.ok(!engine.guidanceRangeRest(still,last,last.at)?.stopped);
 }
 assert.equal(engine.guidanceRangeRest(still,f(3),now+8000),null);
});

// Short fuel notices share the voice with manoeuvres. A timer or a speech
// completion alone must never trigger one.
function rangeSpeech({via=false,risk='reserve',distance=810,age=0,previous=null,heard=new Map(),speed=10,change=()=>{}}={}){
 const h=forecastCase({direct:!via});
 const r=h.estimate;
 r.remaining={reserve:30.1,limit:30,low:20,short:.1,margin:55}[risk];
 const s=h.state;
 s.next={...s.next,distance};s.last={...s.last,speed};
 change(h);
 return engine.guidanceRangeCue(h.model,s,r,0,previous,heard,now+age);
}
test('voix autonomie • cible immédiate et gravité exprimées sans adresse',()=>{
 const a=rangeSpeech(),b=rangeSpeech({via:true,risk:'short'});
 assert.equal(a.text,'Carburant. Risque d’entamer la réserve avant la destination.');
 assert.equal(a.level,1);
 assert.equal(b.text,'Carburant. Autonomie estimée insuffisante pour atteindre la station.');
 assert.equal(b.level,2);
 assert.notEqual(a.key,b.key);
 assert.equal(rangeSpeech({risk:'low'}).text,'Carburant. Réserve déjà entamée selon l’estimation.');
 assert.equal(rangeSpeech({risk:'margin'}),null);
});
test('voix autonomie • ne pas annoncer un résultat incertain ou périmé',()=>{
 for(const change of [
  h=>h.estimate.status='pending',h=>h.estimate.status='stale',
  h=>h.estimate.anchor.revision++,h=>h.state.fork={},h=>h.state.ignored=true,
  h=>h.state.status='stop',h=>h.state.reacquiring=true,
  h=>h.state.last.accuracy=23,h=>h.model.ends[0].node.point[0]+=.01,
  h=>h.state.progress=h.model.steps[h.state.next.index].at+2
 ])assert.equal(rangeSpeech({change}),null,String(change));
 for(const age of [-1,2001,15001])assert.equal(rangeSpeech({age}),null);
 assert.ok(rangeSpeech({age:2000}));
 assert.equal(rangeSpeech({via:true,change:h=>h.model.ends[0].node.kind='pickup'}),null);
});
test('voix autonomie • une alerte par niveau et par objectif, sans rétrograder',()=>{
 const a=rangeSpeech(),heard=new Map([[a.key,1]]);
 assert.equal(rangeSpeech({heard}),null);
 assert.ok(rangeSpeech({heard,via:true}));
 const b=rangeSpeech({risk:'short',heard});
 assert.equal(b.key,a.key);assert.equal(b.level,2);
 heard.set(b.key,2);
 assert.equal(rangeSpeech({risk:'short',heard}),null);
 assert.equal(rangeSpeech({risk:'reserve',heard}),null);
});
test('voix autonomie • dégager la prochaine annonce et le prochain rappel',()=>{
 assert.equal(rangeSpeech({distance:570}),null);
 assert.equal(rangeSpeech({distance:650,speed:null}),null);
 assert.equal(rangeSpeech({distance:900,speed:30}),null);
 assert.ok(rangeSpeech({distance:1000,speed:30}));
 const previous={index:1,band:'far',at:now-6000};
 assert.ok(rangeSpeech({distance:320,previous}));
 assert.equal(rangeSpeech({distance:320,previous:{...previous,at:now-5999}}),null);
 assert.equal(rangeSpeech({distance:320,previous:{...previous,band:'near'}}),null);
 assert.equal(rangeSpeech({distance:320,previous:{...previous,index:2}}),null);
 assert.equal(rangeSpeech({distance:202,previous}),null);
 assert.equal(rangeSpeech({distance:320,previous,speed:10,change:h=>h.state.pace={speed:24}}),null);
});
test('voix autonomie • la vitesse mesurée peut manquer, sans relâcher la priorité',()=>{
 assert.ok(rangeSpeech({distance:1150,speed:null}));
 assert.equal(rangeSpeech({distance:1150,speed:51}),null);
 assert.equal(rangeSpeech({distance:NaN}),null);
});
