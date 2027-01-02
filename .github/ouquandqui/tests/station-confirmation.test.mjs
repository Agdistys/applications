import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const model=vm.createContext({});
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE FUEL MODEL\n')[1].split('// END GUIDANCE FUEL MODEL')[0],model);
const validate=model.guidanceConfirmationTime;
test('la position ponctuelle expire après quinze secondes, borne comprise',()=>{
 assert.equal(validate(0,2000,3000,17000,14000),null);
 assert.equal(validate(0,2000,3000,17001,14001),'position');
});
test('une position fraîche ne prolonge pas les cinq minutes de la comparaison',()=>{
 assert.equal(validate(0,299000,299000,300000,1000),null);
 assert.equal(validate(0,299000,299000,300001,1001),'comparison');
});
test('durée réelle excessive malgré une horloge figée',()=>{
 assert.equal(validate(0,900,1000,1000,15001),'position');
});
test('horloge en recul, position future ou durée impossible',()=>{
 assert.equal(validate(0,100,500,450,350),'clock');
 assert.equal(validate(0,101,100,100,0),'clock');
 assert.equal(validate(0,100,100,100,-1),'clock');
});
test('aucune date manquante ou non finie ne valide un départ',()=>{
 for(const bad of [NaN,Infinity,null,undefined])for(let i=0;i<5;i++){
  const args=[0,0,0,0,0];args[i]=bad;
  assert.ok(validate(...args));
 }
});
const station={accessSeconds:30,distanceFromStart:1,extraKm:0,extraMin:0,real:20};
const known={state:'compatible',kind:'counter'};
test('temps d’accès distinct du détour, seuil strict d’une minute dans les deux sens',()=>{
 for(const delta of [-61,-60,60,61]){
  const msg=model.guidanceFuelRevision({...station,accessSeconds:120},{...station,accessSeconds:120+delta},known,known);
  assert.equal(!!msg,Math.abs(delta)>60);
 }
});
test('le passage à des horaires inconnus ou incompatibles demande une relecture',()=>{
 assert.match(model.guidanceFuelRevision(station,station,known,{state:'unknown',kind:'unknown'}),/incertains/);
 assert.match(model.guidanceFuelRevision(station,station,known,{state:'outside',kind:'counter'}),/hors horaires/);
 assert.equal(model.guidanceFuelRevision(station,station,known,known),'');
});
test('une pause non quantifiée ne fournit ni heure ni compatibilité',()=>{
 const result=model.guidanceFuelArrival({pausesUnknown:true},Date.now());
 assert.equal(result.arrival,null);
 assert.equal(result.state,'unknown');
});

test('remplacement • même identifiant ou même point, sans confondre deux stations distantes',()=>{
 const node={kind:'station',id:'station:72',point:[45,5]};
 assert.equal(model.sameFuelStop({id:'72',lat:46,lon:6},node),true);
 assert.equal(model.sameFuelStop({id:'B',lat:45.000001,lon:5},node),true);
 assert.equal(model.sameFuelStop({id:'B',lat:45,lon:5.004},node),false);
 assert.equal(model.sameFuelStop({id:'B',lat:45,lon:5},null),false);
});
test('remplacement • limiter la recherche à la portion avant la prochaine étape conservée',()=>{
 const c=vm.createContext({});
 const src=fs.readFileSync('../../ouquandqui/app.js','utf8');
 vm.runInContext(src.slice(src.indexOf('function stationDistance('),src.indexOf('function widerStationWindow(')),c);
 vm.runInContext(src.split('// BEGIN GUIDANCE FUEL MODEL\n')[1].split('// END GUIDANCE FUEL MODEL')[0],c);
 const b={route:{distance:100000},model:{meters:80000,ends:[{at:24000,roadMeters:30000},{at:80000,roadMeters:70000}]}};
 const w=(mode,replacing=true)=>c.guidanceFuelWindow({mode,target:50,tolerance:10,near:12},b,replacing);
 assert.equal(w('soon').max,30);assert.equal(w('near').max,12);
 assert.equal(w('around').valid,false);assert.equal(w('around',false).valid,true);
 assert.equal(w('soon',false).max,100);
});

// STA-12 · presentation order is independent of route scoring.
const orderRows=[
 {number:1,price:1.602,real:41.001,extraMin:6,distanceFromStart:2},
 {number:2,price:1.530,real:41.003,extraMin:9,distanceFromStart:3},
 {number:3,price:1.640,real:40.45,extraMin:3,distanceFromStart:4}
].map(Object.freeze);
const ordered=(key,descending=false,rows=orderRows)=>Array.from(model.guidanceFuelOrder(rows,{key,descending}),s=>s.number);
test('ordre initial lié au besoin et inversion sans changement des rangs recommandés',()=>{
 assert.equal(model.guidanceFuelRecommended('soon'),'distanceFromStart');
 for(const mode of ['near','around'])assert.equal(model.guidanceFuelRecommended(mode),'real');
 for(const [key,expected] of [['distanceFromStart',[1,2,3]],['price',[2,1,3]],['extraMin',[3,1,2]]]){
  assert.deepEqual(ordered(key),expected);
  assert.deepEqual(ordered(key,true),[...expected].reverse());
 }
 assert.deepEqual(orderRows.map(s=>s.number),[1,2,3]);
});
test('les égalités au centime et au millième d’euro par litre conservent le départage conseillé',()=>{
 assert.deepEqual(ordered('real'),[3,1,2]);
 assert.deepEqual(ordered('real',true),[1,2,3]);
 const eq=[{price:1.5242,number:8},{price:1.5241,number:4}];
 for(const d of [true,false])assert.deepEqual(ordered('price',d,eq),[8,4]);
});
test('une valeur manquante ne devient jamais un zéro même en ordre décroissant',()=>{
 const rows=[{number:8,extraMin:null},{number:9,extraMin:0},{number:7,extraMin:4},{number:1,extraMin:NaN}];
 assert.deepEqual(ordered('extraMin',false,rows),[9,7,8,1]);
 assert.deepEqual(ordered('extraMin',true,rows),[7,9,8,1]);
 assert.deepEqual(ordered('unknown',true,rows),[8,9,7,1]);
});
test('à égalité de distance, accès le plus rapide, à égalité de temps, détour le plus court',()=>{
 const rows=[{number:1,extraMin:2,extraKm:1,distanceFromStart:5,accessSeconds:210},
  {number:2,extraMin:2,extraKm:.8,distanceFromStart:5,accessSeconds:200}];
 for(const d of [true,false]){
  assert.deepEqual(ordered('extraMin',d,rows),[2,1]);
  assert.deepEqual(ordered('distanceFromStart',d,rows),[2,1]);
 }
});

const pathData=(points,dist=1000,dur=100)=>({
 route:{distance:dist,duration:dur,legs:[{distance:dist,duration:dur}]},
 model:{points,ends:[{point:points.at(-1),node:{kind:'end',name:'Arrivée'}}]}
});
const pathShape=(points,...values)=>model.guidanceFuelPath(pathData(points,...values));
const pathPoints=[[5,45],[5.005,45],[5.005,45.005]];
test('aperçu • coordonnées indépendantes, retrait des doublons et route sans durée refusée',()=>{
 const pts=structuredClone(pathPoints);pts.push([...pts[2]]);
 const shape=pathShape(pts);
 pts[0][1]=48;pts.at(-1)[0]=6;
 assert.deepEqual([...shape.line],[5000000,45000000,5005000,45000000,5005000,45005000]);
 assert.equal(shape.ends[0].point[0],5.005);
 assert.throws(()=>pathShape(pathPoints,135,null));
 assert.throws(()=>pathShape([pts[1],pts[1]]));
});
test('aperçu • même distance, même durée et chemin différent entre les étapes',()=>{
 const original=pathShape(pathPoints),revised=pathShape([[5,45],[5,45.005],[5.005,45.005]]);
 assert.match(model.guidanceFuelPathChange(original,revised),/Tracé/);
 assert.equal(model.guidanceFuelPathChange(original,pathShape([[5.0001,45],...pathPoints.slice(1)])),'');
 assert.match(model.guidanceFuelPathChange(original,pathShape(pathPoints,1000,335)),/durée restante/);
 const snapped=pathShape(pathPoints);
 snapped.ends[0].point=[5.005,45.0048];
 assert.match(model.guidanceFuelPathChange(original,snapped),/Accès/);
});
test('aperçu • projection commune et zoom sur le point routier, y compris pour un trajet vertical',()=>{
 const via=pathShape(pathPoints),base=pathShape([[5,45],[5,45.005]]);
 for(const [a,b] of [[base,via],[base,base]]){
  const graph=model.guidanceFuelSketch(a,b,1,false);
  for(const p of [graph.start,...graph.stops])assert.ok(p[0]>=25&&p[0]<575&&p[1]>=25&&p[1]<245);
  assert.deepEqual([...model.guidanceFuelSketch(a,b,1,true).stops[0]],[300,135]);
  assert.ok(!/NaN|Infinity/.test(graph.withStop+graph.without));
 }
});
test('aperçu • contrôle de tous les sommets sur un tracé long sans instructions dupliquées',()=>{
 const points=Array.from({length:150000},(_,i)=>[1+i/300000,45]);
 const a=pathShape(points);
 assert.equal(a.line.byteLength,1200000);
 points[124007][1]=45.002;
 assert.match(model.guidanceFuelPathChange(a,pathShape(points)),/Tracé/);
});

const margin=(km,range,reserve=30)=>model.guidanceFuelMargin(km,{range,reserve});
test('autonomie • données manquantes ou invalides distinctes de zéro',()=>{
 for(const bad of [null,undefined,NaN,Infinity,-1,'']){
  for(const item of [margin(bad,30),margin(1,bad),model.guidanceFuelMargin(1,{range:30,reserve:bad})]){
   assert.equal(item.state,'unknown');assert.equal(item.inside,false);
  }
 }
 assert.equal(margin(.01,0).state,'short');
 assert.equal(margin(0,0).state,'empty');
});
test('autonomie • limite décimale incluse, aucune tolérance des arrondis affichés',()=>{
 for(const [range,d] of [[30.2,.2],[30.1,.1],[35,5]]){
  assert.equal(margin(d,range).state,'limit');assert.equal(margin(d,range).inside,true);
  assert.equal(margin(d-.000001,range).state,'margin');
  assert.equal(margin(d+.000001,range).state,'reserve');assert.equal(margin(d+.000001,range).inside,false);
 }
});
test('autonomie • sur la réserve, réserve déjà entamée, épuisement et manque',()=>{
 assert.equal(margin(12,40).remaining,28);assert.equal(margin(12,40).margin,-2);
 assert.equal(margin(12,40).state,'reserve');
 assert.equal(margin(12,20).state,'low');assert.equal(margin(12,20).useful,0);
 assert.equal(margin(20,20).state,'empty');assert.equal(margin(20,20).inside,false);
 assert.equal(margin(22,20).remaining,-2);assert.equal(margin(22,20).state,'short');
});
test('autonomie • réserve choisie à zéro',()=>{
 assert.equal(margin(3,5,0).margin,2);assert.equal(margin(5,5,0).inside,true);
 assert.equal(margin(5,5,0).state,'empty');assert.equal(margin(5.00001,5,0).state,'short');
});
test('autonomie • accès routier cumulatif sans plein supposé à une étape antérieure',()=>{
 const via={distance:190000,duration:9000,legs:[65000,45000,80000].map(distance=>({distance,duration:3000}))};
 const s=model.guidanceFuelScore({progress:90000,insertion:2,price:1.75},via,{distance:188000,duration:8900},{liters:40,cons:7});
 assert.equal(s.distanceFromStart,110);
 assert.equal(margin(s.distanceFromStart,130).state,'reserve');assert.equal(margin(s.distanceFromStart,130).inside,false);
 assert.equal(margin(s.distanceFromStart,105).state,'short');
});
test('autonomie • accès incomplet ou invalide même si les autres étapes sont renseignées',()=>{
 for(const bad of [null,undefined,NaN,-1,'0']){
  const via={distance:2400,duration:200,legs:[{distance:1200,duration:60},{distance:bad,duration:30}]};
  assert.throws(()=>model.guidanceFuelScore({insertion:2},via,{distance:2300,duration:190},{}),/non vérifiable/);
 }
});

vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN PRICE FRESHNESS MODEL\n')[1].split('// END PRICE FRESHNESS MODEL')[0],model);
test('remplacement • deux chemins complets avec le même nombre de tronçons',()=>{
 const leg={distance:240,duration:32},route={distance:480,duration:64,legs:[leg,leg]};
 assert.equal(model.replacementTotals(route,2).distance,480);
 assert.equal(model.replacementTotals({...route,legs:null,ends:route.legs},2).duration,64);
 for(const count of [1,3,NaN])assert.equal(model.replacementTotals(route,count),null);
 for(const patch of [{legs:[leg,null]},{duration:61},{distance:500},{duration:null},{distance:NaN}])
  assert.equal(model.replacementTotals({...route,...patch},2),null);
});
test('remplacement • identité publique et coordonnées exactes, conflit et rupture exclus',()=>{
 const row={id:'107',lat:45,lon:5},node={kind:'station',stationId:'107',point:[45,5]};
 const get=(entry,unavailable=[])=>model.replacementQuote({stations:[entry],unavailable},node);
 assert.equal(get(row),row);
 assert.equal(get({...row,id:'106'}),null);
 assert.equal(get({...row,lat:44.9999}),null);
 assert.equal(get(row,['107']),null);
 assert.equal(model.replacementQuote(null,node),null);
});
test('remplacement • même carburant, prix daté éligible, arrondi de chaque achat au centime',()=>{
 const now=Date.parse('2026-09-17T10:00:00Z'),options={liters:35,fuel:'E10'};
 const q={price:1.757,updated:'2026-09-16T10:00:00Z',fuel:'E10'},s={...q,quotes:[q],receivedAt:new Date(now).toISOString()};
 assert.equal(model.replacementPurchase(s,options,now),6150);
 for(const patch of [{fuel:'E85'},{liters:0},{liters:null},{liters:NaN}])
  assert.equal(model.replacementPurchase(s,{...options,...patch},now),null);
 for(const patch of [{quotes:[]},{quotes:[{...q,outage:'temporary'}]},{quotes:[{...q,price:1.2}]},{price:0},{receivedAt:null},{receivedAt:now+1},{receivedAt:new Date(now+1).toISOString()}])
  assert.equal(model.replacementPurchase({...s,...patch},options,now),null);
 assert.equal(model.replacementPurchase(s,options,now+144*3600000+1),null);
});
test('remplacement • données de guidage compatibles et encore récentes',()=>{
 const source={provider:'IGN',criterion:'Plus court',avoid:'Autoroutes',stamp:100};
 assert.equal(model.replacementSource(source,source,300100),true);
 for(const patch of [{provider:'OSRM'},{criterion:'Plus rapide'},{avoid:''},{stamp:99},{stamp:300101},{stamp:null}]){
  assert.equal(model.replacementSource({...source,...patch},source,300100),false);
  assert.equal(model.replacementSource(source,{...source,...patch},300100),false);
 }
});

vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN STATION HOURS MODEL\n')[1].split('// END STATION HOURS MODEL')[0],model);
const atPump=Date.parse('2026-09-17T10:00:00Z');
const datedPump={postalCode:'38000',lat:45,lon:5,fuel:'E10',automate:'Oui',receivedAt:new Date(atPump).toISOString()};
test('accès comparé • seul le premier tronçon conduit à la pompe, sans arrondi avant la réserve',()=>{
 const trip={distance:1900,duration:210,legs:[{distance:200.1,duration:30},{distance:499.9,duration:40},{distance:1200,duration:140}]};
 const {pump}=model.replacementTotals(trip,3);
 assert.equal(pump.distance,200.1);assert.equal(pump.duration,30);
 assert.equal(model.guidanceFuelMargin(pump.distance/1000,{range:.3,reserve:.1}).state,'reserve');
 assert.equal(model.guidanceFuelMargin(.2,{range:.3,reserve:.1}).state,'limit');
 assert.equal(model.guidanceFuelMargin(.2,{range:null,reserve:0}).state,'unknown');
 assert.equal(model.replacementTotals({...trip,legs:trip.legs.slice(1)},3),null);
});
test('accès comparé • mêmes horaires et même carburant, date de réception contrôlée indépendamment de la position',()=>{
 const read=(station,when=atPump,seconds=12)=>model.replacementOpening(station,{duration:seconds},{fuel:'E10'},when);
 assert.equal(read(datedPump).arrival,atPump+12000);
 assert.equal(read(datedPump,atPump+300000).state,'compatible');
 assert.equal(read(datedPump,atPump+300001).state,'unknown');
 assert.equal(read(datedPump,atPump-1).state,'unknown');
 assert.equal(read(null).state,'unknown');
 for(const patch of [{fuel:'E85'},{receivedAt:null},{automate:null},{postalCode:'97100'},{hours:{'@automate-24-24':''}}])
  assert.equal(read({...datedPump,...patch}).state,'unknown');
 assert.equal(read({...datedPump,fuel:'GPLc'}).state,'unknown');
 assert.equal(model.replacementOpening({...datedPump,fuel:'GPLc'},{duration:8},{fuel:'GPLc'},atPump).state,'unknown');
});
test('accès comparé • les deux heures de passage évoluent séparément et respectent la fermeture exacte',()=>{
 const station={...datedPump,automate:'Non',hours:{jour:[{'@id':'3','@ferme':'1'},{'@id':'4',horaire:{'@ouverture':'08.00','@fermeture':'12.01'}}]}};
 const f={replacing:{},selected:{...station,path:{ends:[{duration:15}]}},options:{fuel:'E10',opening:'compatible'},
  priorQuote:station,comparison:{totals:{pump:{duration:30}}}};
 const key=seconds=>JSON.stringify(model.replacementClockKey(f,atPump+seconds*1000));
 assert.equal(key(0),key(29));assert.notEqual(key(29),key(30));assert.notEqual(key(44),key(45));
 assert.equal(model.replacementHoursMismatch(f,atPump+44999),false);
 assert.equal(model.replacementHoursMismatch(f,atPump+45000),true);
 assert.equal(model.replacementHoursMismatch({...f,options:{...f.options,opening:'all'}},atPump+45000),false);
});
test('accès comparé • alerte de sens, sortie, point distant, péage signalé et accès inconnu',()=>{
 const alerts=model.replacementAccessWarnings('opposite',{offset:42,before:{paid:true},after:{turns:[{uturn:true}]}});
 assert.equal(alerts.length,4);
 for(const part of ['sens opposé','en sortie','42 m','payante'])assert.ok(alerts.some(s=>s.includes(part)));
 assert.deepEqual([...model.replacementAccessWarnings('',{offset:25,before:{},after:{turns:[]}})],[]);
 assert.deepEqual([...model.replacementAccessWarnings(null,null)],['Accès à vérifier']);
});

const overlap=(a,b)=>[...model.replacementOverlap(Int32Array.from(a),Int32Array.from(b))];
test('tracés • sens et superpositions partielles avec échantillonnage différent',()=>{
 assert.deepEqual(overlap([0,0,10,0],[2,0,7,0,9,0]),[2,0,7,0,7,0,9,0]);
 assert.deepEqual(overlap([7,9,7,-4],[7,4,7,-9]),[7,4,7,-4]);
 assert.deepEqual(overlap([10,5,0,0],[12,6,6,3]),[10,5,6,3]);
 assert.deepEqual(overlap([-2,0,2,4],[-1,1,1,3]),[-1,1,1,3]);
});
test('tracés • aucune portion commune à un croisement, un contact ponctuel ou sur deux voies inverses ou parallèles',()=>{
 for(const b of [[0,2,2,0],[2,2,3,3],[2,2,0,0],[1,0,3,2],[5,5,5,5],[4,4,5,5]])
  assert.deepEqual(overlap([0,0,2,2],b),[]);
});
test('tracés • sur un retour, détecter les deux intervalles sans raccorder les passages séparés',()=>{
 assert.deepEqual(overlap([0,0,4,0,4,1,7,1,7,0,9,0],[1,0,10,0]),[1,0,4,0,7,0,9,0]);
 const d=model.projectFuelLine([50,55,50,500,450,500,450,55],(x,y)=>[x,y],348);
 assert.equal(d,'M50,55L50,500M450,500L450,55');
});
test('tracés • distinguer deux accès au même point, conserver la station déclarée dans le zoom',()=>{
 const make=(key,x)=>({key,line:Int32Array.from([0,0,1000,0,1000000,0]),ends:[{point:[.001,0]},{point:[1,0]}],site:[x,.0004]});
 const a=make('A',.001),b=make('B',.0014);
 const full=model.replacementDrawing([a,b],null,false),near=model.replacementDrawing([a,b],null,true);
 assert.ok(full.together&&near.together&&near.zoomed);
 for(const d of [full,near])for(const t of d.traces){
  assert.ok(t.site[0]>=70&&t.site[0]<=530&&t.site[1]>=70&&t.site[1]<=278);
  assert.ok(!/NaN|Infinity/.test(t.d));
 }
 assert.notEqual(full.traces[0].d,near.traces[0].d);
 const pins=[[100,100,10],[60,66,18]];
 const [x,y]=model.replacementLabel([100,100],-1,pins);
 assert.ok(Math.hypot(x-60,y-66)>42);
 const [u,v]=model.replacementLabel([100,100],1,[...pins,[x,y,25]]);
 assert.ok(Math.hypot(x-u,y-v)>50);
});

const budgetClock=Date.parse('2026-09-17T10:00:00Z');
const budgetBase={distance:100000,duration:4500};
const budgetOptions={liters:40,cons:6.2,fuel:'E10'};
function budgetRow(price=1.8){
 const q={price,updated:'2026-09-17T09:00:00Z',fuel:'E10'};
 return {...q,quotes:[q],receivedAt:new Date(budgetClock).toISOString()};
}
function estimate(station=budgetRow(),meters=6000,seconds=480,settings={},now=budgetClock){
 const path={distance:budgetBase.distance+meters,duration:budgetBase.duration+seconds};
 return model.replacementBudget(station,path,budgetBase,{...budgetOptions,...settings},now);
}
test('budget en pause • exemple CAL-01 à 03, deux prix de référence et 372 mL de détour',()=>{
 const a=estimate(),b=estimate(budgetRow(1.78),0,0);
 assert.equal(a.purchase,7200);assert.ok(Math.abs(a.volume-.372)<1e-12);assert.equal(a.fuel,67);assert.equal(a.subtotal,7267);
 assert.equal(b.purchase,7120);assert.equal(b.volume,0);assert.equal(b.fuel,0);assert.equal(b.subtotal,7120);
 assert.equal(model.replacementDifference(a,b).change,-147);
 assert.equal(model.replacementDifference(a,b).reversed,false);
});
test('budget en pause • CAL-07, arrondi du sous-total après addition et égalité au centime',()=>{
 const a=estimate(budgetRow(1),500,20,{liters:1.005,cons:1});
 assert.equal(a.purchase,101);assert.equal(a.fuel,1);assert.equal(a.subtotal,101);
 const b=estimate(budgetRow(1),599,30,{liters:1.005,cons:1});
 assert.equal(model.replacementDifference(a,b).change,0);
 assert.equal(model.replacementDifference(a,b).reversed,false);
});
test('budget en pause • le prix à la pompe et la dépense avec détour peuvent se départager en sens inverse',()=>{
 const opts={liters:5,cons:10};
 const a=estimate(budgetRow(1.8),0,0,opts),b=estimate(budgetRow(1.798),111,11,opts);
 assert.equal(a.purchase,900);assert.equal(b.purchase,899);
 assert.equal(model.replacementDifference(a,b).change,1);
 assert.equal(model.replacementDifference(a,b).reversed,true);
 assert.equal(model.replacementDifference(b,a).change,-1);
 assert.equal(model.replacementDifference(b,a).reversed,true);
});
test('budget en pause • CAL-04, variante en distance ou en durée, tolérance de 2 m et 2 s',()=>{
 const a=estimate();
 for(const [d,t] of [[-2.1,100],[5000,-2.1],[-3000,-300]]){
  const b=estimate(budgetRow(),d,t);
  assert(b.delta.variant);assert.equal(b.purchase,7200);
  assert.equal(b.fuel,null);assert.equal(b.subtotal,null);assert.equal(b.volume,null);
  assert.equal(model.replacementDifference(a,b),null);
 }
 const edge=estimate(budgetRow(),-2,-2);
 assert.equal(edge.subtotal,7200);assert.equal(edge.delta.variant,false);
});
test('budget en pause • prix absent, rupture ou prix périmé, les litres restent calculables',()=>{
 const s=budgetRow(),a=estimate(s);
 const outage={...s,quotes:[{...s.quotes[0],outage:true}]};
 for(const b of [estimate(null),estimate(outage),estimate({...s,price:1}),estimate(s,6000,480,{},budgetClock+167*3600000+1)]){
  assert.equal(b.purchase,null);assert.equal(b.price,null);assert.equal(b.fuel,null);
  assert.ok(Math.abs(b.volume-.372)<1e-12);assert.equal(b.subtotal,null);
  assert.equal(model.replacementDifference(a,b),null);
 }
 assert.equal(estimate(s,6000,480,{},budgetClock+167*3600000).subtotal,7267);
});
test('budget en pause • aucune estimation implicite quand la référence ou la consommation manque',()=>{
 for(const patch of [null,{distance:null,duration:32},{distance:1,duration:NaN},{distance:12,duration:-1}]){
  const x=model.replacementBudget(budgetRow(),budgetBase,patch,budgetOptions,budgetClock);
  assert.equal(x.delta,null);assert.equal(x.volume,null);assert.equal(x.subtotal,null);assert.equal(x.purchase,7200);
 }
 for(const cons of [null,NaN,0,101,Infinity,'6.2']){
  const b=estimate(budgetRow(),1000,25,{cons});
  assert.equal(b.delta.meters,1000);assert.equal(b.volume,null);assert.equal(b.subtotal,null);
 }
 const one={...budgetBase,ends:[budgetBase]};
 assert.equal(model.replacementLegs(one,1).length,1);
 assert.equal(model.replacementLegs(one,2),null);assert.equal(model.replacementTotals(one,1),null);
 assert.equal(model.replacementLegs({...one,duration:4000},1),null);
});
test('budget en pause • erreur géométrique négligeable, vrai détour positif et prix ancien',()=>{
 const same=estimate(budgetRow(),1e-7,1e-8);
 assert.equal(same.volume,0);assert.equal(same.delta.seconds,0);
 const tiny=estimate(budgetRow(),.1,.05,{},budgetClock+48*3600000);
 assert(tiny.volume>0&&tiny.delta.seconds>0&&tiny.fuel===0);
 assert(tiny.warning);assert(!same.warning);
});
test('duo • accès cumulé jusqu’à la pompe exacte après un premier arrêt',()=>{
 const stop=(stationId,distance,duration)=>({kind:'station',stationId,name:stationId,distance,duration,point:[5,45]});
 const ends=[stop('premier',150,15),stop('proposé',200,20),{kind:'end',distance:100,duration:12}];
 const access=model.stationTracePump({ends},1,'proposé');
 assert.equal(access.name,'proposé');
 assert.equal(access.distance,350);assert.equal(access.duration,35);
 assert.equal(model.stationTracePump({ends},0,'proposé'),null);
 assert.equal(model.stationTracePump({ends},2),null);
 assert.equal(model.stationTracePump({ends},-1),null);
 assert.equal(model.stationTracePump({ends},.5),null);
 for(const duration of [null,NaN,-1,Infinity]){
  assert.equal(model.stationTracePump({ends:[{...ends[0],duration},...ends.slice(1)]},1,'proposé'),null);
 }
});
test('duo • cadrage fondé sur la pompe de chaque tracé malgré des rangs distincts',()=>{
 const pump={point:[5.5,45]},prior={point:[5.1,45]},end={point:[6,45]};
 const line=Int32Array.from([5000000,45000000,5100000,45000000,5500000,45000000,6000000,45000000]);
 const paths=[{key:'A',line,ends:[pump,end],pumpIndex:0},{key:'B',line,ends:[prior,pump,end],pumpIndex:1}];
 for(const near of [true,false]){
  const view=model.replacementDrawing(paths,null,near),[a,b]=view.traces;
  assert.equal(view.together,true);assert.equal(view.zoomed,near);
  assert.deepEqual([...a.stops[a.pumpIndex]],[300,174]);
  assert.deepEqual([...b.stops[b.pumpIndex]],[300,174]);
  assert.ok(b.stops[0][0]<300);
 }
});
