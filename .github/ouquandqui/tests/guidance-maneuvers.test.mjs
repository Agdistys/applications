import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {start,end,road} from './helpers/navigation.mjs';
const m=vm.createContext({structuredClone});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
vm.runInContext(source.split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],m);
import {trace,point} from './helpers/close-roads.mjs';
const now=1800000000000;
const nodes=coords=>coords.map(([x,y],i)=>({point:[y,x],kind:i===0?'start':i===coords.length-1?'end':'station'}));
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<.00001,a+' / '+b);
function route(provider='osrm'){
 const r=trace([[0,0],[100,0],[100,50],[250,50]],provider),s=r.legs[0].steps;
 // Equal totals on the map and road, different per-instruction distances.
 s[0].distance+=7;s[1].distance+=7;s[2].distance-=7;s[3].distance-=7;
 (s[2].maneuver||s[2].instruction).modifier='right';
 if(provider==='ors-selected')Object.assign(r,{provider:'openrouteservice',qualification:'INSTRUCTIONS_JOINED_NOT_PHYSICAL_VALIDATION'});
 return m.guidanceModel(r,provider,nodes([start,end]));
}
function tick(model,prior,x,y,t=0,accuracy=4){
 const [longitude,latitude]=point(x,y),timestamp=now+t*1000;
 return m.guidanceTrack(model,prior,{timestamp,coords:{longitude,latitude,accuracy,speed:10}},timestamp);
}
for(const provider of ['osrm','ign','ors-selected']){
 test(provider+' • la distance vocale et les deux virages utilisent la route',()=>{
  const model=route(provider),s=tick(model,null,0,0);
  close(s.next.distance,model.steps[0].roadMeters);
  close(s.remaining,model.ends[0].roadMeters);
  assert.equal(m.guidanceTurnPair(model,s).meters,60);
  assert.equal(m.guidanceCue(model,s,null).text,'Dans 110 mètres, tournez à gauche, puis à droite 60 mètres plus loin.');
 });
 test(provider+' • fractions d’instructions entre deux points intérieurs',()=>{
  const model=route(provider),[a,b,c]=model.steps;
  const mid=s=>(s.at+s.end)/2;
  const v=m.guidanceLegMeasure(model,0,mid(a),mid(c));
  close(v.turnMeters,a.roadMeters/2+b.roadMeters+c.roadMeters/2);
  close(v.legMeters,model.ends[0].roadMeters-a.roadMeters/2);
  close(m.guidanceLegMeasure(model,0,mid(a),mid(a)).turnMeters,0);
  close(m.guidanceLegMeasure(model,0,mid(c),mid(a)).turnMeters,0);
 });
 test(provider+' • progression, faible recul du GPS et franchissement sans répétition',()=>{
  const model=route(provider),[a,b]=model.steps;
  const x=tick(model,null,50,0),y=tick(model,x,47,0,1);
  close(x.next.distance,a.roadMeters/2);close(y.progress,x.progress);
  close(y.next.distance,a.roadMeters*.53);
  const passed=tick(model,y,100,4,7);
  assert.equal(passed.next.distance,0);
  assert.equal(m.guidanceCue(model,passed,null),null);
  assert.equal(m.guidanceTurnPair(model,passed),null);
  const next=tick(model,passed,100,14,8);
  assert.equal(next.next.index,2);close(next.next.distance,b.roadMeters*.72);
 });
 test(provider+' • fin d’instruction et fin de parcours concordent avec le total arrondi',()=>{
  const model=route(provider),leg=model.ends[0],scale=(leg.roadMeters+1.5)/leg.roadMeters;
  leg.roadMeters+=1.5;
  const f=m.guidanceForecast(model,0,0,model.steps[1].at);
  close(f.turnMeters,model.steps[0].roadMeters*scale);close(f.legMeters,leg.roadMeters);
  const z=m.guidanceForecast(model,0,leg.at,leg.at);
  close(z.turnMeters,0);close(z.remaining,0);
 });
}
test('les distances non vérifiées ne donnent ni zéro ni annonce',()=>{
 for(const patch of [r=>delete r.steps[0].roadMeters,r=>r.steps[2].at++,r=>r.steps[0].roadMeters=-1,r=>r.ends[0].roadMeters+=3]){
  const model=route();patch(model);
  const s=tick(model,null,0,0);
  assert.equal(s.next.distance,null);assert.equal(s.remaining,null);
  assert.equal(m.guidanceTurnPair(model,s),null);assert.equal(m.guidanceCue(model,s,null),null);
 }
});
test('les intervalles restent dans leur étape même après la station',()=>{
 const points=[start,point(100,50),end],model=m.guidanceModel(road(points),'osrm',nodes(points));
 const [a,b]=model.ends;
 for(const d of [NaN,Infinity,-1,a.at-.1,b.at+.1])assert.equal(m.guidanceLegMeasure(model,1,a.at,d),null);
 assert.equal(m.guidanceLegMeasure(model,0,0,a.at+.1),null);
 close(m.guidanceLegMeasure(model,1,a.at,b.at).turnMeters,b.roadMeters);
 close(m.guidanceLegMeasure(model,1,a.at,model.steps[4].at).turnMeters,model.steps[3].roadMeters);
});
test('aucune prévision jumelée hors intervalle ou à un raccord discontinu',()=>{
 for(const d of [14.9,80.1,NaN,null]){
  const model=route(),s=tick(model,null,0,0);model.steps[1].roadMeters=d;
  assert.equal(m.guidanceTurnPair(model,s),null);
 }
 const model=route(),s=tick(model,null,0,0);model.steps[1].end-=.1;
 assert.equal(m.guidanceTurnPair(model,s),null);
});
test('un virage sans longueur au bout de la route laisse la place à l’arrivée',()=>{
 const points=[start,[5.003,45],end],model=m.guidanceModel(road(points),'osrm',nodes(points));
 assert.equal(m.guidanceStepVisible(model,model.steps[1]),false);
 const s=tick(model,null,0,0);
 assert.equal(s.next.index,2);close(s.next.distance,model.ends[0].roadMeters);
});
test('une position trop imprécise suspend les indications',()=>{
 const model=route(),s=tick(model,null,0,0),bad=tick(model,s,55,0,5,90);
 assert.equal(bad.next,null);assert.equal(m.guidanceCue(model,bad,null),null);
});

for(const provider of ['osrm','ign'])test('feuille avant départ • '+provider+' • cumul routier dans l’ordre du trajet',()=>{
 const model=route(provider),before=JSON.stringify(model),rows=m.guidanceItinerary(model);
 assert.equal(rows.length,5);
 assert.equal(rows[0].meters,0);assert.match(rows[0].text,/Départ · Repère 0/);
 assert.equal(rows[1].symbol,'↰');assert.equal(rows[2].symbol,'↱');
 assert.equal(Math.round(rows[1].meters),107);
 assert.equal(Math.round(rows[2].meters),164);
 for(const [i,row] of rows.entries())close(row.meters,m.guidanceLegMeasure(model,0,0,model.steps[i].at).turnMeters);
 close(rows.at(-1).meters,model.ends[0].roadMeters);
 assert.equal(JSON.stringify(model),before);
});
test('feuille • des arrondis répartis sans modifier l’ordre des carrefours',()=>{
 const model=route();model.ends[0].roadMeters-=1.4;
 const rows=m.guidanceItinerary(model);
 for(const [i,row] of rows.entries())close(row.meters,m.guidanceLegMeasure(model,0,0,model.steps[i].at).turnMeters);
 assert.ok(rows[1].meters<model.steps[0].roadMeters);
});
test('feuille • boucle, une même coordonnée donne deux distances cumulées distinctes',()=>{
 const model=m.guidanceModel(trace([[0,0],[100,0],[100,100],[0,100],[0,0],[0,-40]]),'osrm',nodes([start,end]));
 const rows=m.guidanceItinerary(model);
 assert.equal(rows[0].meters,0);assert.equal(Math.round(rows[4].meters),400);
 assert.match(rows[4].text,/Repère 4/);
});
test('feuille • le sens de la bifurcation et les mentions du panneau sont conservés',()=>{
 const r=road(),step=r.legs[0].steps[1];step.maneuver.type='off ramp';
 Object.assign(step,{ref:'D1090',exits:'12a',destinations:'Grenoble'});
 const rows=m.guidanceItinerary(m.guidanceModel(r,'osrm',nodes([start,end])));
 assert.equal(rows[1].sign.number,'12a');assert.equal(rows[1].sign.directions,'Grenoble');
 assert.equal(rows[1].sign.refs[0],'D 1090');assert.match(rows[1].text,/Prendre la sortie à gauche/);
});
test('feuille • une destination en retrait est distinguée de son accès routier',()=>{
 const model=m.guidanceModel(road(),'osrm',nodes([start,[end[0],end[1]+.0005]]));
 assert.equal(m.guidanceItinerary(model).at(-1).text,'Accès routier à la destination');
});
test('feuille • les étapes et stations ne peuvent pas hériter du trajet direct',()=>{
 const coords=[start,point(100,100),end];
 assert.equal(m.guidanceItinerary(m.guidanceModel(road(coords),'osrm',nodes(coords))),null);
});
test('feuille • mesures manquantes ou divergentes, aucun affichage partiel',()=>{
 for(const bad of [NaN,Infinity,-5,null,0,1000]){
  const model=route();model.steps[1].roadMeters=bad;
  assert.equal(m.guidanceItinerary(model),null);
 }
});
test('feuille • le libellé de départ est facultatif et la voie reste inchangée',()=>{
 const model=route();model.steps[0].road='  ';model.steps[1].text='Tourner à gauche · R GABRIEL DIDIER';
 const rows=m.guidanceItinerary(model);
 assert.equal(rows[0].text,'Départ');assert.equal(rows[1].text,model.steps[1].text);
});
test('feuille • la seule arrivée ne suffit pas à créer un virage',()=>{
 const model=route();
 model.steps.splice(1,model.steps.length-2);
 assert.equal(m.guidanceItinerary(model),null);
});
test('feuille et guidage • une manœuvre tout droit reste une continuation',()=>{
 const r=road();r.legs[0].steps[1].maneuver.modifier='straight';
 const model=m.guidanceModel(r,'osrm',nodes([start,end]));
 assert.equal(model.steps[1].text,'Continuer tout droit · Rue publique B');
 assert.equal(m.guidanceItinerary(model)[1].text,model.steps[1].text);
 assert.equal(m.guidanceSpokenAction(model.steps[1]),'continuez tout droit');
});

const sheet=()=>m.guidanceItinerary(route());
function compareSheets(left,right,kind,index){
 const snapshot=JSON.stringify([left,right]),result=m.itineraryDifference(left,right);
 assert.equal(JSON.stringify(result),JSON.stringify({kind,index}));
 assert.equal(JSON.stringify([left,right]),snapshot);
}
test('comparaison • deux premières consignes communes puis une autre rue',()=>{
 const a=sheet(),b=sheet();b[2].text='Continuer tout droit · Boulevard Maréchal Foch';
 compareSheets(a,b,'instruction',2);compareSheets(b,a,'instruction',2);
});
test('comparaison • une rue différente au départ reste une indication distincte',()=>{
 const a=sheet(),b=sheet();b[0].text='Départ · Avenue de la Gare';
 compareSheets(a,b,'instruction',0);
});
test('comparaison • une instruction supplémentaire reste comparée à l’arrivée correspondante',()=>{
 const a=sheet(),b=sheet();b.splice(-2,1);
 compareSheets(a,b,'instruction',3);compareSheets(b,a,'instruction',3);
});
test('comparaison • les arrondis au mètre, espaces et variantes de casse ne créent pas un écart',()=>{
 const a=sheet(),b=sheet();b[1].meters+=.02;b[1].text=b[1].text.toUpperCase().replaceAll(' ','  ').normalize('NFD');
 compareSheets(a,b,'same',-1);
});
test('comparaison • le tracé peut varier à indications égales',()=>{
 const a=sheet(),b=sheet();b[2].meters+=20;
 compareSheets(a,b,'distance',2);
});
test('comparaison • une mention de panneau isolée ne prouve aucune bifurcation',()=>{
 const a=sheet(),b=sheet();b[2].sign={number:'12a',refs:['A 41'],directions:'Grenoble'};
 compareSheets(a,b,'panel',2);
});
test('comparaison • la consigne passe avant les différences de distance et de panneau',()=>{
 const a=sheet(),b=sheet();b[1].meters-=5;b[1].sign={number:'',refs:['D 1090'],directions:''};
 b[3].symbol='↱';b[3].text='Tourner à droite · Rue des Alpes';
 compareSheets(a,b,'instruction',3);
});
test('comparaison • un changement de sens reste visible, même nom de rue',()=>{
 const a=sheet(),b=sheet();b[1].symbol='↱';b[1].text=a[1].text.replace('gauche','droite');
 compareSheets(a,b,'instruction',1);
});
test('comparaison • jamais de rapprochement à partir de distances absentes ou décroissantes',()=>{
 for(const bad of [NaN,Infinity,-5,null,0,3]){
  const a=sheet(),b=sheet();b[2].meters=bad;
  assert.equal(m.itineraryDifference(a,b),null);assert.equal(m.itineraryDifference(b,a),null);
 }
});
test('comparaison • deux feuilles complètes sont nécessaires',()=>{
 const a=sheet();
 for(const b of [null,undefined,[],a.slice(0,2),a.map(r=>({...r,text:' '}))])assert.equal(m.itineraryDifference(a,b),null);
});
