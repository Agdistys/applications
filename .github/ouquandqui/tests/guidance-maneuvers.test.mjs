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

// Instruction coordinates are carried separately from the text of each sheet.
function passage(model,index=2,side=0){
 const rows=m.guidanceItinerary(model);
 const mark=m.itineraryMarkers(model,rows)[index];
 return {mark,side,number:side+1,points:model.points};
}
for(const provider of ['ign','osrm'])test('plan • '+provider+' • sommets validés indépendants des distances routières',()=>{
 const model=route(provider),before=JSON.stringify(model),rows=m.guidanceItinerary(model);
 const marks=m.itineraryMarkers(model,rows);
 assert.equal(marks.length,rows.length);
 assert.equal(Math.round(rows[2].meters),164);
 assert.equal(marks[2].vertex,2);
 assert.equal(marks[2].point,model.steps[2].point);
 assert.equal(JSON.stringify(marks[2].point),JSON.stringify(point(100,50)));
 assert.equal(JSON.stringify(model),before);
 assert(!JSON.stringify(rows).includes('point'));
});
test('plan • les doublons de géométrie ne déplacent pas la manœuvre',()=>{
 const r=trace([[0,0],[100,0],[100,50],[150,50]]);
 r.geometry.coordinates.splice(1,0,start,start);
 const model=m.guidanceModel(r,'osrm',nodes([start,end]));
 assert.equal(passage(model).mark.vertex,4);
});
test('plan • boucle, même sommet et sorties différentes selon le passage',()=>{
 const model=m.guidanceModel(trace([[0,0],[100,0],[100,100],[0,100],[0,0],[0,-80]]),'osrm',nodes([start,end]));
 const pair=[passage(model,0),passage(model,4,1)],saved=JSON.stringify(pair);
 assert.equal(pair[1].mark.vertex,4);assert(m.itineraryPlan(pair,'both').same);
 close(m.itineraryPlan(pair,0).plots[0].arrow[2],0);
 close(m.itineraryPlan(pair,1).plots[0].arrow[2],90);
 assert.equal(JSON.stringify(pair),saved);
});
test('plan • absence de lien ou de correspondance exacte, seule la feuille reste disponible',()=>{
 const model=route(),rows=m.guidanceItinerary(model);
 assert.equal(m.itineraryMarkers(model,null),null);
 assert.equal(m.itineraryMarkers(model,rows.slice(1)),null);
 model.traceOffsets[2]+=1;assert.equal(m.itineraryMarkers(model,rows),null);
 model.traceOffsets=null;assert.equal(m.itineraryMarkers(model,rows),null);
 assert.equal(m.guidanceItinerary(model).length,5);
});
test('plan • ne pas raccrocher un point déplacé à un autre virage',()=>{
 const a=route(),b=route(),pair=[passage(a),passage(b,2,1)];
 pair[1].mark.point=point(120,50);
 assert.equal(m.itineraryPlan(pair,'both'),null);
 b.steps[2].point=point(115,50);assert.equal(m.itineraryMarkers(b,m.guidanceItinerary(b)),null);
});
test('plan • deux positions très proches restent distinctes et les étiquettes sont lisibles',()=>{
 const pair=[passage(route()),passage(route(),2,1)];
 pair[1].mark.point=point(101,50);
 const grid=m.itineraryPlan(pair,'both'),[a,b]=grid.plots;
 assert(!grid.same);assert(grid.colocated);assert(a.pin[0]<b.pin[0]);
 assert(b.label[0]-a.label[0]>38);
});
test('plan • des repères éloignés, des légendes dans le cadre et le nord en haut',()=>{
 for(const delta of [[20000,13000],[0,-50000],[-80000,0],[-1000,80000]]){
  const distant=m.guidanceModel(trace([[0,0],[300,100],delta]),'osrm',nodes([start,end]));
  const pair=[passage(route()),passage(distant,2,1)];
  for(const view of ['both','all']){
   const {plots,meters,bar}=m.itineraryPlan(pair,view);
   assert(bar>15&&bar<=80&&meters>=1000);
   for(const {pin,label:[x,y]} of plots){
    assert(x>=19&&x<=341&&y>=14&&y<=196);
    const tolerance=1e-7; // subpixel error when subtracting longitudes near the frame boundary
    assert(Math.abs(pin[0]-180)<=114+tolerance&&Math.abs(pin[1]-105)<=53+tolerance,JSON.stringify(pin));
   }
   assert.equal(plots[1].pin[1]<plots[0].pin[1],delta[1]>50);
   assert.equal(plots[1].pin[0]<plots[0].pin[0],delta[0]<100);
  }
 }
});
test('plan • accès routier final sans flèche au-delà de l’arrivée',()=>{
 const line=passage(route(),4);
 const plot=m.itineraryPlan([line,passage(route(),1,1)],0).plots[0];
 assert.equal(plot.arrow,null);close(plot.path.at(-1)[0],180);close(plot.path.at(-1)[1],105);
});
test('plan • la vue complète inclut les extrémités des deux traces',()=>{
 const pair=[passage(route()),passage(route(),1,1)];
 const data=m.itineraryPlan(pair,'all');
 for(const {path} of data.plots)for(const [x,y] of path)assert(x>60&&x<300&&y>50&&y<160);
 assert.equal(data.plots[0].path.length,5);
});
test('plan • extrait local sans tronçon étranger après le retour d’une grande boucle',()=>{
 const model=m.guidanceModel(trace([[0,0],[600,0],[600,600],[0,600],[0,0],[0,-600]]),'osrm',nodes([start,end]));
 const pair=[passage(model,0),passage(model,4,1)];
 assert.equal(m.itineraryPlan(pair,0).plots[0].path.length,2);
 assert.equal(m.itineraryPlan(pair,1).plots[0].path.length,3);
 assert.equal(m.itineraryPlan(pair,'all').plots[0].path.length,7);
});
test('plan • mode, points ou paire manquants',()=>{
 const a=passage(route()),b=passage(route(),3,1);
 for(const x of [undefined,null,2,'0','instruction'])assert.equal(m.itineraryPlan([a,b],x),null);
 for(const pair of [null,[],[a],[a,b,b],[a,{points:[]}],[a,{points:a.points,mark:{vertex:2,point:[0,NaN]}}]])assert.equal(m.itineraryPlan(pair,'both'),null);
});

// A paused sheet belongs to the loaded route. Its distances never depend
// on a last known position, even when a historical bookmark is available.
for(const provider of ['osrm','ign','ors-selected'])test('pause • repère et distances depuis le départ · '+provider,()=>{
 const model=route(provider),before=JSON.stringify(model),state=tick(model,null,0,0);
 const raw={timestamp:now,coords:{longitude:start[0],latitude:start[1],accuracy:4}};
 const list=m.pausedItinerary(model,state,raw,now,null);
 assert.equal(list.mark,1);assert.equal(list.leg,0);assert.equal(list.legs,1);
 assert.equal(Math.round(list.rows[1].meters),107);
 assert.equal(Math.round(list.rows[2].meters),164);
 assert(list.rows.every(r=>!r.paid));
 const stale=m.pausedItinerary(model,state,raw,now+30000,null);
 assert.equal(stale.mark,-1);assert.deepEqual(list.rows,stale.rows);
 assert.equal(JSON.stringify(model),before);
});
test('pause • un passage en boucle garde son ordre et ses distances',()=>{
 const model=m.guidanceModel(trace([[0,0],[100,0],[100,100],[0,100],[0,0],[0,-40]]),'osrm',nodes([start,end]));
 const view=m.pausedItinerary(model,{leg:0,status:'uncertain'},null,now);
 assert.equal(view.mark,-1);assert.equal(view.rows[0].meters,0);assert.equal(Math.round(view.rows[4].meters),400);
 assert.match(view.rows[4].text,/Repère 4/);
});
test('pause • station puis départ de la deuxième étape à zéro',()=>{
 const coords=[start,point(100,50),end],places=nodes(coords);
 places[1].name='Station de la place';
 const model=m.guidanceModel(road(coords),'osrm',places);
 const a=m.pausedItinerary(model,{leg:0,status:'waiting'},null,now);
 assert.equal(a.legs,2);assert.equal(a.rows.length,6);
 assert.match(a.rows[2].text,/Station · Station de la place/);
 assert.equal(Math.round(a.rows[2].meters),150);assert.equal(a.rows[3].meters,0);
 assert.match(a.rows[3].text,/Repartir de la station/);
 const b=m.pausedItinerary(model,{leg:1,status:'waiting'},null,now);
 assert.equal(b.leg,1);assert.deepEqual(b.rows,a.rows.slice(3));
 close(b.rows.at(-1).meters,model.ends[1].roadMeters);
 assert.equal(m.guidanceItinerary(model),null);
});
for(const [kind,label] of [['pickup','Prise en charge'],['dropoff','Dépose']])test('pause • '+kind+' • distinguer rencontre et accès routier',()=>{
 const coords=[start,point(100,50),end],places=nodes(coords);
 Object.assign(places[1],{kind,name:'Relais public'});
 const model=m.guidanceModel(road(coords),'osrm',places);
 const sheet=()=>m.pausedItinerary(model,{leg:0,status:'waiting'},null,now);
 assert.equal(sheet().rows[2].text,label+' · Relais public');
 model.ends[0].node.point[0]+=.0004;
 assert.match(sheet().rows[2].text,/^Accès au .*Relais public$/);
});
test('pause • une portion payante reste liée à la géométrie de l’étape',()=>{
 const model=route('ors-selected'),s=model.steps;
 const paid={from:s[1].at,to:s[2].end};
 const view=m.pausedItinerary(model,{leg:0,status:'active'},null,now,paid);
 assert.deepEqual(Array.from(view.rows,r=>r.paid),[false,true,true,false,false]);
 assert.notEqual(view.rows[1].meters,paid.from);
});
test('pause • position incertaine, dépassée ou incohérente sans repère',()=>{
 const model=route(),state=tick(model,null,0,0);
 const raw={timestamp:now,coords:{longitude:start[0],latitude:start[1],accuracy:4}};
 for(const change of [{fork:{}},{offUnstable:true},{status:'uncertain'},{status:'offroute'},{next:null},{next:{index:56}},{progress:101},{progress:NaN}]){
  const view=m.pausedItinerary(model,{...state,...change},raw,now);
  assert.equal(view.mark,-1);
 }
 assert.equal(m.pausedItinerary(model,state,null,now).mark,-1);
});
test('pause • fin, halte, étape inconnue ou distance incohérente',()=>{
 const model=route();
 for(const state of [null,{leg:0,status:'stop'},{leg:0,status:'arrived'},{leg:3},{leg:-1},{leg:0.5}])
  assert.equal(m.pausedItinerary(model,state,null,now),null);
 model.ends[0].roadMeters+=9;
 assert.equal(m.pausedItinerary(model,{leg:0,status:'waiting'},null,now),null);
});
test('pause • aucune feuille partielle si le dernier tronçon est invalide',()=>{
 const coords=[start,point(100,50),end],model=m.guidanceModel(road(coords),'osrm',nodes(coords));
 model.steps.at(-1).roadMeters=3;
 assert.equal(m.pausedItinerary(model,{leg:0,status:'waiting'},null,now),null);
});
test('pause • le panneau et le nom du lieu sont conservés sans instruction de position',()=>{
 const r=road(),step=r.legs[0].steps[1];step.maneuver.type='off ramp';
 Object.assign(step,{ref:'D1090',exits:'12a',destinations:'Grenoble'});
 const points=nodes([start,end]);points[0].name='Position actuelle';points[1].name='Place publique';
 const model=m.guidanceModel(r,'osrm',points),view=m.pausedItinerary(model,{leg:0,status:'waiting'},null,now);
 assert.equal(view.rows[1].sign.number,'12a');assert.equal(view.rows[1].sign.refs[0],'D 1090');
 assert.match(view.rows[2].text,/Arrivée prévue · Place publique/);
 assert(!JSON.stringify(view).includes('Position actuelle'));
});

// An automatic halt keeps state.leg on the completed leg. Reading the
// remaining instructions must never advance the visit or consume a fix.
function halted(provider='osrm'){
 const coords=[start,point(120,130),point(220,230),point(270,320),end],places=nodes(coords);
 Object.assign(places[1],{kind:'pickup',name:'Place A'});
 Object.assign(places[2],{name:'Station publique'});
 Object.assign(places[3],{kind:'dropoff',name:'Place B'});
 const r=road(coords,provider);
 if(provider==='ors-selected')Object.assign(r,{provider:'openrouteservice',qualification:'INSTRUCTIONS_JOINED_NOT_PHYSICAL_VALIDATION'});
 return m.guidanceModel(r,provider,places);
}
const halt=leg=>({status:'stop',leg});
for(const provider of ['osrm','ign','ors-selected'])test('halte • seules les étapes à venir, sans avancer le départ · '+provider,()=>{
 const model=halted(provider),state=halt(0),saved=JSON.stringify({model,state});
 const view=m.afterStopItinerary(model,state);
 assert.equal(view.leg,0);assert.equal(view.legs,4);assert.equal(view.mark,-1);
 assert.equal(view.rows.length,9);assert.equal(view.afterStop,true);
 assert.match(view.rows[0].text,/Repartir du point de prise en charge/);
 assert.equal(view.rows[2].text,'Station · Station publique');
 assert.equal(view.rows[5].text,'Dépose · Place B');
 assert.equal(view.rows[8].text,'Arrivée prévue');
 assert(!JSON.stringify(view).includes('Place A'));
 for(const leg of [1,2,3]){
  const rows=view.rows.filter(r=>r.leg===leg);
  assert.equal(rows[0].meters,0);close(rows[2].meters,model.ends[leg].roadMeters);
  close(rows[1].meters,model.steps[3*leg].roadMeters);
 }
 assert.equal(JSON.stringify({model,state}),saved);
});
test('halte • prise en charge, station et dépose successives',()=>{
 const model=halted(),initial=m.afterStopItinerary(model,halt(0));
 const s={...halt(1),stationVisit:{leg:1,phase:'stopped'}},before=JSON.stringify(s);
 const pump=m.afterStopItinerary(model,s),last=m.afterStopItinerary(model,halt(2));
 assert.deepEqual(pump.rows,initial.rows.slice(3));assert.deepEqual(last.rows,pump.rows.slice(3));
 assert.equal(before,JSON.stringify(s));
 assert.match(pump.rows[0].text,/Repartir de la station/);assert.match(last.rows[0].text,/Repartir du point de dépose/);
});
test('halte • aucune lecture anticipée, après arrivée ou hors limites',()=>{
 const model=halted();
 for(const status of ['active','paused','uncertain','arrived','waiting','offroute'])
  assert.equal(m.afterStopItinerary(model,{status,leg:0}),null);
 for(const leg of [-1,1.1,null,3,4,NaN])assert.equal(m.afterStopItinerary(model,halt(leg)),null);
 assert.equal(m.afterStopItinerary(null,halt(0)),null);
 assert.equal(m.afterStopItinerary(model,null),null);
});
for(const [leg,label] of [[0,'du point de prise en charge'],[1,'de la station'],[2,'du point de dépose']])
 test('halte • départ de l’accès routier '+label,()=>{
  const model=halted();
  model.ends[leg].node.point[0]+=.00045;
  const first=m.afterStopItinerary(model,halt(leg)).rows[0];
  assert.equal(first.text,'Départ routier à environ 50 m '+label+' · Rue publique A');
  assert.equal(first.meters,0);
 });
test('halte • panneau et péage du prochain tronçon sans report des anciens',()=>{
 const model=halted('ors-selected'),step=model.steps[4];
 step.sign={refs:['D 1090'],number:'12a'};
 const view=m.afterStopItinerary(model,halt(0),{from:step.at,to:step.end});
 assert.equal(view.rows[1].sign.number,'12a');
 assert.deepEqual(Array.from(view.rows.filter(x=>x.paid),x=>x.index),[4]);
 assert(!m.afterStopItinerary(model,halt(1),{from:step.at,to:step.end}).rows.some(x=>x.paid));
});
test('halte • toutes les distances sont vérifiées avant affichage',()=>{
 const model=halted();
 model.ends[3].roadMeters+=6;
 assert.equal(m.afterStopItinerary(model,halt(0)),null);
 model.ends[3].roadMeters-=6;
 model.steps[5].roadMeters=1;
 assert.equal(m.afterStopItinerary(model,halt(0)),null);
});
test('halte • correction d’arrondi par étape, aucun cumul entre les arrêts',()=>{
 const model=halted();
 model.ends[1].roadMeters+=1;
 const r=m.afterStopItinerary(model,halt(0)).rows;
 close(r[1].meters,model.steps[3].roadMeters*(model.ends[1].roadMeters/(model.ends[1].roadMeters-1)));
 close(r[2].meters,model.ends[1].roadMeters);close(r[3].meters,0);close(r[4].meters,model.steps[6].roadMeters);
});
test('halte • une arrivée en retrait conserve son libellé et son adresse',()=>{
 const model=halted();
 model.ends[3].node.point[0]+=.00045;model.ends[3].node.name='Place publique';
 assert.equal(m.afterStopItinerary(model,halt(2)).rows.at(-1).text,'Accès routier à la destination · Place publique');
});

// Station and rendezvous previews keep the validated route, cumulative
// split and order, even when two legs visit the same place.
for(const provider of ['osrm','ign','ors-selected'])test('aperçu des étapes • feuille intégrale sans départ GPS · '+provider,()=>{
 const model=halted(provider),before=JSON.stringify(model),rows=m.stagedItinerary(model,0);
 assert.equal(rows.length,12);assert.equal(rows[0].text,'Départ · Rue publique A');
 assert.match(rows[2].text,/Prise en charge · Place A/);
 assert.equal(rows[5].text,'Station · Station publique');assert.equal(rows[8].text,'Dépose · Place B');
 assert.equal(rows[11].text,'Arrivée prévue');
 assert.deepEqual(rows.slice(3),m.afterStopItinerary(model,halt(0)).rows);
 assert.equal(JSON.stringify(model),before);
});
test('aperçu des étapes • la distance depuis la route repart à zéro à chaque arrêt',()=>{
 const model=halted();model.ends[1].node.point[0]+=.00045;
 const rows=m.stagedItinerary(model,0);
 for(let i=0;i<4;i++){
  close(rows[3*i].meters,0);close(rows[3*i+2].meters,model.ends[i].roadMeters);
  assert.equal(rows[3*i].leg,i);
 }
 assert.match(rows[5].text,/Accès à la station/);assert.match(rows[6].text,/environ 50 m de la station/);
});
test('aperçu des étapes • portion payante et panneau limités à leurs instructions',()=>{
 const model=halted('ors-selected'),step=model.steps[4];
 step.sign={refs:['D 10'],number:'5'};
 const rows=m.stagedItinerary(model,0,{from:step.at,to:step.end});
 assert.equal(rows[4].sign.number,'5');assert.deepEqual(Array.from(rows.filter(r=>r.paid),r=>r.index),[4]);
});
test('aperçu des étapes • jamais de feuille partielle ou de substitution du trajet direct',()=>{
 const model=halted();model.steps.at(-1).roadMeters=3;
 assert.equal(m.stagedItinerary(model,0),null);
 assert.equal(m.stagedItinerary(route(),0),null);
 for(const first of [-1,0.2,4,NaN])assert.equal(m.stagedItinerary(halted(),first),null);
});
const stops=[start,point(120,130),point(220,230),point(270,320),end];
test('aperçu des étapes • manœuvres absentes sur la référence, tracé complet vérifié',()=>{
 const r=road(stops),initial=structuredClone(r);
 for(const l of initial.legs)delete l.steps;
 assert(m.itineraryMatchesStops(initial,r,nodes(stops)));
 assert(!m.itineraryMatchesStops(initial,r,nodes(stops.slice(0,4))));
 assert(!m.itineraryMatchesStops(initial,road(),nodes(stops)));
});
for(const key of ['distance','duration'])test('aperçu des étapes • changement de répartition à total égal · '+key,()=>{
 const r=road(stops),base=structuredClone(r);
 r.legs[0][key]+=4;r.legs[1][key]-=4;
 assert(!m.itineraryMatchesStops(base,r,nodes(stops)));
});
test('aperçu des étapes • plusieurs écarts minimes ne décalent pas le rendez-vous',()=>{
 const r=road(stops),base=structuredClone(r);
 [1.5,1.5,-1.5,-1.5].forEach((value,i)=>r.legs[i].distance+=value);
 assert(!m.itineraryMatchesStops(base,r,nodes(stops)));
 [1.5,-1.5,1,-1].forEach((value,i)=>r.legs[i].distance=base.legs[i].distance+value);
 assert(m.itineraryMatchesStops(base,r,nodes(stops)));
});
test('aperçu des étapes • total incohérent, étape absente et géométrie différente',()=>{
 const base=road(stops);
 for(const edit of [r=>r.legs.pop(),r=>r.legs[0].duration=NaN,r=>r.legs[1].distance=null,r=>r.legs[1].duration=-1,
  r=>r.geometry.coordinates.reverse(),r=>r.geometry=null,r=>r.legs[2].distance+=5]){
  const other=structuredClone(base);edit(other);
  assert(!m.itineraryMatchesStops(other,base,nodes(stops)));
  assert(!m.itineraryMatchesStops(base,other,nodes(stops)));
 }
});
test('aperçu des étapes • sur une boucle, deux passages identiques gardent leurs numéros',()=>{
 const coords=[start,point(100,50),point(200,150),point(100,50),end];
 const r=road(coords),model=m.guidanceModel(r,'osrm',nodes(coords));
 assert(m.itineraryMatchesStops(structuredClone(r),r,nodes(coords)));
 const rows=m.stagedItinerary(model,0);assert.equal(rows[2].leg,0);assert.equal(rows[8].leg,2);
 assert.notEqual(rows[2].index,rows[8].index);
});

// The diagram follows the rows, including successive visits to a junction.
for(const provider of ['ign','osrm']){
 test('repère de feuille • '+provider+' • trajet direct, tout le tracé et seule manœuvre',()=>{
  const model=route(provider),rows=m.guidanceItinerary(model),before=JSON.stringify([model,rows]);
  const index=m.sheetDiagramIndex(model,rows);
  assert.equal(index.entries.length,rows.length);
  assert.equal(index.entries[0].endpoint.kind,'start');
  const turn=m.sheetDiagram(index,1),all=m.sheetDiagram(index,1,true);
  assert.equal(turn.plots[0].path.length,3);assert.equal(turn.plots[0].number,2);
  assert.equal(all.plots[0].path.length,model.points.length);
  assert(turn.meters<all.meters);assert.equal(all.plots[0].arrow,null);
  assert.equal(JSON.stringify([model,rows]),before);
  assert.equal(m.sheetDiagram(index,-1),null);assert.equal(m.sheetDiagram(index,1.3),null);
 });
 test('repère de feuille • '+provider+' • même arrêt mais tracés séparés à l’arrivée et au départ',()=>{
  const points=[start,point(100,50),point(240,260),end];
  const model=m.guidanceModel(road(points,provider),provider,nodes(points));
  const rows=m.stagedItinerary(model,0),index=m.sheetDiagramIndex(model,rows);
  const a=index.entries[2],b=index.entries[3];
  assert.equal(a.mark.vertex,b.mark.vertex);assert.equal(a.group.leg,0);assert.equal(b.group.leg,1);
  assert(a.endpoint.arrival);assert(!b.endpoint.arrival);
  assert.equal(a.endpoint.kind,'station');assert.equal(b.endpoint.kind,'station');
  for(const i of [2,3,5,6]){
   const detail=m.sheetDiagram(index,i),whole=m.sheetDiagram(index,i,true);
   const p=detail.plots[0];assert(p.arrow.every(Number.isFinite));
   assert.equal(p.path.length,2);assert.equal(whole.plots[0].path.length,3);
   const arrival=index.entries[i].endpoint.arrival;
   close(p.path[arrival?1:0][0],p.pin[0]);close(p.path[arrival?1:0][1],p.pin[1]);
   const heading=Math.atan2(p.path[1][1]-p.path[0][1],p.path[1][0]-p.path[0][0]);
   close(Math.cos(p.arrow[2]*Math.PI/180),Math.cos(heading));
   close(Math.sin(p.arrow[2]*Math.PI/180),Math.sin(heading));
  }
 });
 test('repère de feuille • '+provider+' • accès distinct de la pompe sans liaison inventée',()=>{
  const station=point(100,50),pts=[start,station,end],ns=nodes(pts);
  ns[1].point=point(100,98).reverse();
  const model=m.guidanceModel(road(pts,provider),provider,ns);
  const rows=m.stagedItinerary(model,0),data=m.sheetDiagramIndex(model,rows);
  for(const i of [2,3]){
   assert.equal(Math.round(data.entries[i].endpoint.offset),48);
   assert.equal(JSON.stringify(data.entries[i].mark.point),JSON.stringify(station));
  }
  assert(!data.points.some(p=>p[1]===ns[1].point[0]));
 });
}
test('repère de feuille • retour au même croisement, orientation propre à chaque passage',()=>{
 const path=trace([[0,0],[100,0],[100,100],[0,100],[0,0],[0,-80]]);
 const model=m.guidanceModel(path,'osrm',nodes([start,end]));
 const data=m.sheetDiagramIndex(model,m.guidanceItinerary(model));
 const one=m.sheetDiagram(data,0).plots[0],two=m.sheetDiagram(data,4).plots[0];
 close(one.arrow[2],0);close(two.arrow[2],90);assert.equal(two.path.length,3);
 assert.equal(one.number,1);assert.equal(two.number,5);
});
test('repère de feuille • un tracé sans correspondance garde seulement son texte',()=>{
 const model=route(),rows=m.guidanceItinerary(model);
 model.traceOffsets=null;
 assert.equal(m.sheetDiagramIndex(model,rows),null);assert.equal(m.indexSheet(model,rows),null);
 assert(rows[1].text.length>0);
});
test('repère de feuille • repère déplacé et point hors projection',()=>{
 const model=route(),rows=m.guidanceItinerary(model);
 const marks=m.itineraryMarkers(model,rows);
 model.points[marks[1].vertex]=point(160,0);
 assert.equal(m.sheetDiagramIndex(model,rows,marks),null);
 model.points[0]=[5,86];assert.equal(m.sheetDiagramIndex(model,rows),null);
});
test('repère de feuille • les étapes incomplètes ou inversées ne se dessinent pas',()=>{
 const points=[start,point(100,50),end],model=m.guidanceModel(road(points),'osrm',nodes(points));
 const rows=m.stagedItinerary(model,0);
 assert.equal(m.sheetDiagramIndex(model,rows.slice(0,-1)),null);
 assert.equal(m.sheetDiagramIndex(model,rows.reverse()),null);
});
test('repère de feuille • géométrie avec sommets répétés et routes très proches',()=>{
 const path=trace(),pts=path.geometry.coordinates;pts.splice(1,0,start,start);
 const model=m.guidanceModel(path,'osrm',nodes([start,end]));
 const data=m.sheetDiagramIndex(model,m.guidanceItinerary(model));
 assert.equal(data.entries[1].mark.vertex,3);assert.equal(data.entries[2].mark.vertex,4);
 assert.equal(m.sheetDiagram(data,1).plots[0].arrow,null);
});
test('repère de feuille • la vue à un tracé ne se confond pas avec la comparaison',()=>{
 const line=passage(route());
 assert.equal(m.itineraryPlan([line],'both'),null);assert.equal(m.itineraryPlan([line],'all'),null);
 assert.equal(m.itineraryPlan([line,line],'leg'),null);assert.equal(m.itineraryPlan([line,line],'turn'),null);
});

// A stopped reader sees the current or next leg on the loaded geometry.
// Distances here refer to the road leg, never to the last GPS fix.
for(const provider of ['osrm','ign']){
 const pts=[start,point(100,50),point(240,260),end];
 const staged=()=>m.guidanceModel(road(pts,provider),provider,nodes(pts));
 test('lecture au repos • '+provider+' • pause après la première étape, mêmes sommets dans les deux feuilles',()=>{
  const model=staged(),snapshot=JSON.stringify(model);
  const a=m.afterStopItinerary(model,{status:'stop',leg:0});
  const b=m.pausedItinerary(model,{status:'paused',leg:1});
  assert.equal(a.mark,-1);assert.equal(b.mark,-1);
  assert.equal(a.rows.length,6);assert.equal(b.rows.length,6);
  for(const rows of [a.rows,b.rows]){
   const marks=m.indexSheet(model,rows,1);
   const data=m.sheetDiagramIndex(model,rows,marks,1);
   assert.equal(data.entries[0].group.leg,1);
   assert.equal(data.entries[0].mark.vertex,2);
   assert.equal(data.entries.at(-1).group.leg,2);
   assert.equal(rows[0].meters,0);assert.equal(rows[3].meters,0);
   assert.equal(m.sheetDiagram(data,0,true).plots[0].path.length,3);
  }
  assert.equal(JSON.stringify(model),snapshot);
 });
 test('lecture au repos • '+provider+' • dernière étape, aucune indication des étapes passées',()=>{
  const model=staged(),rows=m.afterStopItinerary(model,{status:'stop',leg:1}).rows;
  const marks=m.indexSheet(model,rows,2),data=m.sheetDiagramIndex(model,rows,marks,2);
  assert.equal(data.entries.length,3);assert.equal(marks[0].vertex,4);
  assert.equal(data.entries[0].endpoint.kind,'station');
  assert.equal(data.entries.at(-1).endpoint.kind,'end');
  assert.equal(m.sheetDiagram(data,3),null);
  for(const i of [0,1,-1,2.1,3])assert.equal(m.indexSheet(model,rows,i),null);
 });
 test('lecture au repos • '+provider+' • station en retrait, départ routier et lieu distincts',()=>{
  const ns=nodes(pts);ns[1].point=point(100,98).reverse();
  const model=m.guidanceModel(road(pts,provider),provider,ns);
  const {rows}=m.afterStopItinerary(model,{status:'stop',leg:0});
  const first=m.sheetDiagramIndex(model,rows,m.indexSheet(model,rows,1),1).entries[0];
  assert.equal(Math.round(first.endpoint.offset),48);assert(!first.endpoint.arrival);
  assert.match(rows[0].text,/48 m de la station/);
  assert.equal(JSON.stringify(first.mark.point),JSON.stringify(pts[1]));
 });
 test('lecture au repos • '+provider+' • seconde visite du même carrefour au départ de la troisième étape',()=>{
  const loop=[start,pts[1],start,point(0,-95)];
  const model=m.guidanceModel(road(loop,provider),provider,nodes(loop));
  const rows=m.afterStopItinerary(model,{status:'stop',leg:1}).rows;
  const marks=m.indexSheet(model,rows,2),data=m.sheetDiagramIndex(model,rows,marks,2);
  assert.equal(marks[0].vertex,4);
  const departure=m.sheetDiagram(data,0).plots[0];
  close(departure.arrow[2],90);assert.equal(departure.path.length,2);
 });
 test('lecture au repos • '+provider+' • aucune carte partielle si le tracé ou les étapes divergent',()=>{
  const model=staged(),{rows}=m.afterStopItinerary(model,{status:'stop',leg:0});
  assert(m.indexSheet(model,rows,1));
  assert.equal(m.indexSheet(model,rows.slice(1),1),null);
  const marks=m.itineraryMarkers(model,rows,1);
  const broken=structuredClone(rows);broken[0].index=0;
  assert.equal(m.sheetDiagramIndex(model,broken,marks,1),null);
  broken[0]=rows[0];broken.at(-1).leg=0;
  assert.equal(m.sheetDiagramIndex(model,broken,marks,1),null);
  model.traceOffsets=null;assert.equal(m.indexSheet(model,rows,1),null);
  assert.equal(rows.length,6);
 });
}

// Only the access to this candidate and the departure immediately after it.
function accessFixture(provider='osrm',offset=0,insertion=1){
 const pts=[start,point(100,50),point(240,260),end],ns=nodes(pts);
 const [x,y]=insertion===1?[100,50]:[240,260];
 const [lon,lat]=point(x,y+offset);
 Object.assign(ns[insertion],{stationId:'42',point:[lat,lon]});
 const station={id:'42',lat,lon,insertion},data=road(pts,provider);
 for(const [i,leg] of data.legs.entries()){
  const [a,b]=leg.steps;
  for(const s of [a,b])(provider==='ign'?s.attributes:s).name='Rue '+(i+1)+(s===a?'A':'B');
 }
 const model=m.guidanceModel(data,provider,ns);
 return {station,model,route:data};
}
for(const provider of ['ign','osrm']){
 test('accès proposé • '+provider+' • distances par rapport à l’accès et au départ routier',()=>{
  const data=accessFixture(provider),snap=JSON.stringify(data);
  const a=m.fuelAccessCues(data,data.station);
  assert.equal(a.offset,0);assert.equal(a.before.road,'Rue 1B');assert.equal(a.after.road,'Rue 2A');
  assert.equal(Math.round(a.before.turns[0].distance),50);
  assert.equal(Math.round(a.after.turns[0].distance),140);
  assert.match(a.before.turns[0].text,/Rue 1B/);assert.match(a.after.turns[0].text,/Rue 2B/);
  assert.equal(JSON.stringify(data),snap);
  assert(!JSON.stringify(a).includes('point'));assert(!JSON.stringify(a).includes('Rue 3'));
 });
 test('accès proposé • '+provider+' • deuxième étape après rendez-vous, pompe décalée de 48 m',()=>{
  const d=accessFixture(provider,48,2);d.model.ends[0].node.kind='pickup';
  const a=m.fuelAccessCues(d,d.station);
  assert.equal(a.offset,48);assert.equal(a.before.road,'Rue 2B');assert.equal(a.after.road,'Rue 3A');
  assert.equal(Math.round(a.before.turns[0].distance),210);
  assert(!JSON.stringify(a).includes('Rue 1'));assert(!JSON.stringify(a).includes('Prise en charge'));
 });
 test('accès proposé • '+provider+' • identité, coordonnées et ordre non interchangeables',()=>{
  const d=accessFixture(provider);
  for(const change of [{id:'24'},{insertion:2},{insertion:0},{insertion:1.2},{lat:45},{lon:NaN}]){
   assert.equal(m.fuelAccessCues(d,{...d.station,...change}),null);
  }
  d.model.ends[0].node.kind='dropoff';assert.equal(m.fuelAccessCues(d,d.station),null);
 });
 test('accès proposé • '+provider+' • lecture refusée si les indications ne se rejoignent pas',()=>{
  const d=accessFixture(provider);
  const stored=d.model.steps[3].point;
  d.model.steps[3].point=point(100,80);assert.equal(m.fuelAccessCues(d,d.station),null);
  d.model.steps[3].point=stored;d.model.steps.splice(5,1);
  assert.equal(m.fuelAccessCues(d,d.station),null);
 });
}
test('accès proposé • la portion payante reste sur la bonne branche',()=>{
 const d=accessFixture(),s=d.model.steps[1];d.tollSections={paid:{from:s.at,to:s.end}};
 const a=m.fuelAccessCues(d,d.station);
 assert(a.before.paid&&a.before.turns[0].paid);assert(!a.after.paid&&!a.after.turns[0].paid);
 assert(!JSON.stringify(a).includes('€'));
});
test('accès proposé • les trois dernières manœuvres locales dans leur ordre, sans perte d’un demi-tour',()=>{
 const d=accessFixture(),a=d.model.steps[0];
 const parts=Array.from({length:6},(_,i)=>({...a,type:i?'turn':'depart',at:a.end*i/6,
  end:i===5?a.end:a.end*(i+1)/6,roadMeters:a.roadMeters/6,text:'Passage '+i,modifier:i===1?'uturn':'left'}));
 d.model.steps.splice(0,1,...parts);
 const {before,after}=m.fuelAccessCues(d,d.station);
 assert.equal(before.turns.length,3);assert.equal(before.omitted,3);assert(before.otherUTurn);
 assert.equal(before.turns[0].text,'Passage 4');assert.equal(before.turns[1].text,'Passage 5');
 assert(before.turns[0].distance>before.turns[1].distance);assert.equal(after.omitted,0);
});
test('accès proposé • les virages éloignés restent hors de l’extrait',()=>{
 const pts=[start,point(200,1400),point(2000,1500)],ns=nodes(pts);
 ns[1].stationId='42';const model=m.guidanceModel(road(pts),'osrm',ns);
 const a=m.fuelAccessCues({model},{id:'42',lon:pts[1][0],lat:pts[1][1],insertion:1});
 assert.equal(a.before.turns.length,0);assert.equal(a.after.turns.length,0);
 assert.equal(a.before.road,'Rue publique B');assert.equal(a.after.road,'Rue publique A');
});
test('accès proposé • une consigne, un panneau, un péage ou un accès modifié impose une nouvelle lecture',()=>{
 const d=accessFixture(),a=m.fuelAccessCues(d,d.station);
 assert(!m.fuelAccessChanged(a,structuredClone(a)));assert(!m.fuelAccessChanged(null,null));assert(m.fuelAccessChanged(a,null));
 for(const field of [{text:'Tourner à droite'},{sign:{number:'7'}},{distance:56},{paid:true},{uturn:true}]){
  const b=structuredClone(a);Object.assign(b.before.turns[0],field);assert(m.fuelAccessChanged(a,b));
 }
 const c=structuredClone(a);c.after.turns[0].distance+=1;assert(!m.fuelAccessChanged(a,c));
 c.offset=30;assert(m.fuelAccessChanged(a,c));
});

function previewAccess(provider='osrm',place=1,meeting=false){
 const coords=meeting?[start,point(80,40),point(160,115),point(230,235),end]:[start,point(120,50),end];
 const ns=nodes(coords),[lon,lat]=coords[place],station={id:'s',lat,lon};
 if(meeting){
  const kinds=['pickup','dropoff'];ns.slice(1,-1).forEach((n,i)=>n.kind=i+1===place?'station':kinds.shift());
 }
 const service={vehicle:{type:'car'},provider},ref=road(coords,provider);
 const plan=()=>m.stationDirectionsPlan(ref,ns,station,service);
 const read=(r=ref,p=plan())=>m.stationDirectionsCues(ref,p,{route:r,model:m.guidanceModel(r,provider,p.nodes)});
 return {plan,read,ref,service,ns,station};
}
for(const provider of ['osrm','ign']){
 test('avant le départ • '+provider+' • aucune modification du trajet ou des étapes',()=>{
  const f=previewAccess(provider),prior=JSON.stringify(f);
  assert.equal(f.plan().mode,'local');assert.equal(f.read().offset,0);
  assert.equal(JSON.stringify(f),prior);
  const x=f.plan();x.nodes[1].point[0]=10;x.station.id='autre';
  assert.equal(JSON.stringify(f),prior);
 });
 test('avant le départ • '+provider+' • lecture à la demande et mêmes deux tronçons',()=>{
  const f=previewAccess(provider),roadCopy=structuredClone(f.ref);
  delete f.ref.legs[0].steps;assert.equal(f.plan().mode,'request');
  assert.ok(f.read(roadCopy).before.turns.length);
  for(const field of ['distance','duration']){
   const other=structuredClone(roadCopy);
   other.legs[0][field]+=4;other.legs[1][field]-=4;
   assert.equal(m.stationDirectionsCues(f.ref,f.plan(),{route:other,model:m.guidanceModel(roadCopy,provider,f.plan().nodes)}),null);
  }
  roadCopy.geometry.coordinates[1][0]+=.001;
  assert.equal(m.stationDirectionsCues(f.ref,f.plan(),{route:roadCopy}),null);
 });
 test('avant le départ • '+provider+' • données manquantes ou mauvais point',()=>{
  const f=previewAccess(provider);f.station.lat+=0.0001;assert.equal(f.plan(),null);
  f.station.lat=f.ns[1].point[0];f.ref.legs[0].duration=null;assert.equal(f.plan(),null);
  const g=previewAccess(provider);g.ns[1].point=[NaN,5];assert.equal(g.plan(),null);
  const h=previewAccess(provider);h.ns[0].kind='pickup';assert.equal(h.plan(),null);
 });
 for(const place of [1,2,3])test('avant le départ • '+provider+' • rendez-vous et station en position '+place,()=>{
  const f=previewAccess(provider,place,true);
  assert.equal(f.plan().station.insertion,place);assert.equal(f.plan().nodes[place].stationId,'s');
  assert.ok(f.read().after.turns[0]);
  f.ns.find(n=>n.kind==='pickup').kind='dropoff';assert.equal(f.plan(),null);
 });
}
test('avant le départ • aucun transfert vers un véhicule ou un moteur différent',()=>{
 const f=previewAccess();f.service.vehicle.type='truck';assert.equal(f.plan(),null);
 f.service.vehicle.type='car';f.service.provider='ors';assert.equal(f.plan(),null);
});
test('avant le départ • section payante choisie, même accès et indications locales nécessaires',()=>{
 const f=previewAccess(),{ref,service,station}=f;
 service.provider='ors-selected';service.selectedTollKey='section';
 assert.equal(f.plan(),null);
 Object.assign(ref,{selectedTollKey:'section',selectedTollStop:{point:[station.lon,station.lat]}});
 assert.equal(f.plan().mode,'toll');
 ref.selectedTollKey='autre';assert.equal(f.plan(),null);ref.selectedTollKey='section';
 ref.selectedTollStop.point.reverse();assert.equal(f.plan(),null);ref.selectedTollStop.point.reverse();
 ref.legs[1].steps=[];assert.equal(f.plan(),null);
});

function departureCheckFixture(provider='osrm',place=1,meeting=false){
 const f=previewAccess(provider,place,meeting),{station,nodes}=f.plan();
 const initial=f.read(),terms={id:'s',directions:{station,initial}};
 const read=(access=null,route=f.ref)=>m.departureCueCheck(terms,nodes,
  {model:m.guidanceModel(route,provider,nodes),route},access);
 return {f,terms,initial,nodes,read};
}
for(const provider of ['osrm','ign']){
 test('vérification avant GPS • '+provider+' • mêmes indications et écarts d’arrondi',()=>{
  const {initial,read}=departureCheckFixture(provider);
  initial.after.turns[0].distance+=2;
  assert.equal(read(),null);
  initial.after.turns[0].distance+=.01;
  const r=read();assert.equal(r.kind,'review');assert.equal(r.directions.sides.join(','),'after');
 });
 test('vérification avant GPS • '+provider+' • aucun extrait, réserve inchangée',()=>{
  const prior={kind:'blocked',reasons:['km']};
  assert.equal(m.departureCueCheck(null,null,null,null),null);
  assert.equal(m.departureCueCheck({id:'s'},[],null,prior),prior);
  const {read}=departureCheckFixture(provider);assert.equal(read(prior),prior);
 });
 for(const place of [1,2,3])test('vérification avant GPS • '+provider+' • accès parmi les rencontres '+place,()=>{
  const {initial,read,terms}=departureCheckFixture(provider,place,true);
  initial.before.turns[0].uturn=true;
  const before=JSON.stringify(terms),r=read();
  assert.equal(r.directions.sides.join('/'),'before');assert.equal(r.kind,'review');assert.equal(JSON.stringify(terms),before);
  const prior={kind:'blocked',reasons:['window']};assert.equal(read(prior).kind,'blocked');
  assert.equal(read(prior).access,prior);
 });
 test('vérification avant GPS • '+provider+' • identité et position de la station non interchangeables',()=>{
  for(const change of [{lat:45},{id:'other'},{lon:NaN},{insertion:2}]){
   const {terms,read}=departureCheckFixture(provider);Object.assign(terms.directions.station,change);
   assert.equal(read().kind,'blocked');assert.equal(read().unverified,true);
  }
  const {terms,nodes}=departureCheckFixture(provider);assert.equal(m.departureCueCheck(terms,nodes,{},null).kind,'blocked');
 });
}
test('vérification avant GPS • portion payante, direction et virage hors extrait',()=>{
 for(const patch of [a=>a.paid=true,a=>a.turns[0].paid=true,a=>a.otherUTurn=true,
  a=>a.omitted++,a=>a.turns[0].sign={number:'17',refs:[],directions:'Centre'},a=>a.turns.pop()]){
  const {read,initial}=departureCheckFixture();patch(initial.after);
  assert.equal(read().directions.sides.join(','),'after');
 }
});
test('vérification avant GPS • écart routier à signaler au-delà de 25 mètres',()=>{
 const {read,initial}=departureCheckFixture();initial.offset=25;assert.equal(read(),null);
 initial.offset=26;const result=read();assert.equal(result.directions.offset,true);
 assert.equal(result.directions.sides.length,0);assert.equal(result.kind,'review');
});

function approachFixture(provider='osrm',place=1,meeting=false){
 const f=previewAccess(provider,place,meeting),ns=f.plan().nodes;
 const data=(r=f.ref,n=ns)=>({model:m.guidanceModel(r,provider,n),state:{leg:0,progress:0}});
 const changed=(name,modifier='left')=>{
  const r=structuredClone(f.ref),t=r.legs[place-1].steps[1];
  (t.maneuver||t.instruction).modifier=modifier;
  t.name=name;if(t.attributes)t.attributes.name=name;
  return data(r);
 };
 const compare=(a,b)=>m.recalculatedApproach(a,b,b.state);
 return {f,ns,data,changed,compare};
}
for(const provider of ['osrm','ign']){
 for(const place of [1,2,3])test(provider+' • changement d’accès et demi-tour après recalcul, station en position '+place,()=>{
  const {data,changed,compare}=approachFixture(provider,place,true);
  const a=data(),b=changed('Route des Pins','uturn');
  const before=JSON.stringify([a,b]);
  const d=compare(a,b);
  assert.equal(d.fields.join(','),'road,uturn');
  assert.equal(d.latest.road,'Route des Pins');
  assert.ok(d.latest.uturn.distance>0);
  assert.equal(JSON.stringify([a,b]),before);
  assert.equal(compare(a,changed('  RUE PUBLIQUE B ')),null);
  assert.equal(compare(a,changed('Rue publique B','right')).fields.join(','),'turn');
 });
 test(provider+' • changement de départ ou de sortie et manœuvre passée',()=>{
  const {f,ns,data,changed,compare}=approachFixture(provider);
  const a=data(),coords=ns.map(n=>[n.point[1],n.point[0]]);
  coords[0]=point(50,-180);
  const r=road(coords,provider);
  r.legs[1].steps[1].name='Autre sortie';
  const n=structuredClone(ns);n[0].point=coords[0].slice().reverse();
  assert.equal(compare(a,data(r,n)),null);
  const u=changed('Rue publique B','uturn');
  u.state.progress=u.model.steps[1].at+3;
  assert.equal(compare(u,a),null);
  u.state.status='stop';assert.equal(compare(u,changed('Rue B')),null);
  u.state.leg=1;assert.equal(compare(u,changed('Rue B')),null);
 });
 test(provider+' • portion payante bornée au tronçon d’accès encore à venir',()=>{
  const {data,compare}=approachFixture(provider);
  const a=data(),b=data(),at=b.model.ends[0].at;
  b.tollSections={paid:{from:at-12,to:at+22}};
  assert.equal(compare(a,b).fields.join(','),'toll');
  assert.equal(compare(a,b).latest.toll,0);
  b.tollSections.paid.from=at;
  assert.equal(compare(a,b),null);
  b.tollSections.paid={from:1,to:10};b.state.progress=20;
  assert.equal(compare(a,b),null);
  b.tollSections.paid={from:NaN,to:15};assert.equal(compare(a,b),null);
 });
 test(provider+' • recalculs successifs, maintien, retour à l’origine et lecture',()=>{
  const {data,changed,compare}=approachFixture(provider);
  const a=data(),b=changed('Rue B'),c=changed('Rue C');
  b.approachChange=compare(a,b);
  assert.equal(compare(b,changed('Rue B')).initial.road,'Rue publique B');
  assert.equal(compare(b,a),null);
  assert.equal(compare(b,c).latest.road,'Rue C');
  b.approachChange.read=true;
  assert.equal(compare(b,c).initial.road,'Rue B');
  assert.equal(compare(b,changed('Rue B')),null);
 });
 test(provider+' • rendez-vous dépassé, puis refus de comparer une autre station',()=>{
  const {data,changed,compare,ns}=approachFixture(provider,2,true);
  const a=data();a.state={leg:1,progress:a.model.ends[0].at};
  const rest=structuredClone(ns.slice(1));rest[0].kind='start';
  const r=road(rest.map(n=>[n.point[1],n.point[0]]),provider);
  const t=r.legs[0].steps[1];t.name='Accès nord';if(t.attributes)t.attributes.name=t.name;
  assert.equal(compare(a,data(r,rest)).latest.leg,0);
  rest[1].stationId='replaced';assert.equal(compare(a,data(r,rest)),null);
  delete rest[1].stationId;assert.equal(compare(a,data(r,rest)),null);
  assert.equal(compare({model:null},changed('Accès nord')),null);
 });
}
test('après recalcul, retrait des repères dépassés et de la station atteinte',()=>{
 const {data,changed,compare}=approachFixture();
 const a=data(),b=changed('Rue B','uturn');
 b.tollSections={paid:{from:5,to:10}};
 const change=compare(a,b),ahead=(progress,status='active',leg=0)=>m.approachFieldsAhead(change,{leg,progress,status}).join(',');
 assert.equal(ahead(0),'road,uturn,toll');
 assert.equal(ahead(11),'road,uturn');
 assert.equal(ahead(change.latest.uturn.at+1),'road');
 assert.equal(ahead(0,'stop'),'');
 assert.equal(ahead(0,'active',1),'');
});

function recalculatedSheet(provider,place=1,change='uturn'){
 const {data,changed,compare}=approachFixture(provider,place,true);
 const current=changed('Rue des Granges',change),approach=compare(data(),current);
 const {model}=current;
 return {model,leg:0,mark:1,rows:m.itineraryFromLeg(model,0),approach};
}
for(const provider of ['ign','osrm']){
 for(const place of [1,2,3])test(provider+' • situer une manœuvre parmi les rendez-vous, étape '+place,()=>{
  const sheet=recalculatedSheet(provider,place);
  const old=JSON.stringify(sheet),spot=m.approachSheetSpot(sheet);
  assert.equal(spot.kind,'uturn');
  const row=sheet.rows[spot.index];
  assert.equal(row.leg,place-1);assert.equal(row.index,sheet.approach.latest.uturn.index);
  assert.equal(JSON.stringify(sheet),old);
  sheet.leg=place-1;
  sheet.rows=m.itineraryFromLeg(sheet.model,sheet.leg);
  assert.equal(m.approachSheetSpot(sheet).index,1);
  sheet.leg++;assert.equal(m.approachSheetSpot(sheet),null);
 });
 test(provider+' • nouvelle direction, arrivée et refus des anciens indices',()=>{
  const s=recalculatedSheet(provider,2,'right');
  assert.equal(m.approachSheetSpot(s).kind,'turn');
  s.approach.latest.turn.index=1;
  const arrival=m.approachSheetSpot(s);
  assert.equal(arrival.kind,'arrival');
  assert.equal(s.rows[arrival.index].leg,1);
  assert.equal(s.model.steps[s.rows[arrival.index].index].type,'arrive');
  s.afterStop=true;assert.equal(m.approachSheetSpot(s),null);
  s.afterStop=false;s.rows.splice(arrival.index,1);assert.equal(m.approachSheetSpot(s),null);
 });
 test(provider+' • une portion connue ne localise pas une barrière',()=>{
  const s=recalculatedSheet(provider,1,'left');
  s.approach.fields=['toll'];
  assert.equal(m.approachSheetSpot(s).kind,'arrival');
  s.approach.latest.key='autre';assert.equal(m.approachSheetSpot(s),null);
 });
 test(provider+' • un modèle différent invalide la feuille même à coordonnées égales',()=>{
  const s=recalculatedSheet(provider);
  s.model=structuredClone(s.model);assert.equal(m.approachSheetSpot(s),null);
 });
}

test('manœuvres à la pompe • seule la voie du carrefour vérifié accompagne la consigne',()=>{
 const d=accessFixture();
 d.model.steps[1].lanes={label:'Voie de droite',from:80,first:1,count:1,total:2};
 d.model.steps[4].lanes={label:'Voie centrale'};
 const a=m.fuelAccessCues(d,d.station);
 assert.equal(a.before.turns[0].lane,'Voie de droite');
 assert.equal(a.after.turns[0].lane,'Voie centrale');
 assert.ok(!JSON.stringify(a).includes('"from"'));
 delete d.model.steps[1].lanes;
 const b=m.fuelAccessCues(d,d.station);
 assert.equal(b.before.turns[0].lane,null);
 assert(m.fuelAccessChanged(a,b));
 assert.equal(b.after.turns[0].lane,'Voie centrale');
});
test('manœuvres à la pompe • une voie d’une étape ultérieure ne modifie pas la lecture',()=>{
 const d=accessFixture(),original=m.fuelAccessCues(d,d.station);
 d.model.steps.at(-2).lanes={label:'Voie de gauche'};
 const after=m.fuelAccessCues(d,d.station);
 assert(!m.fuelAccessChanged(original,after));
 assert(!JSON.stringify(after).includes('Voie de gauche'));
});
