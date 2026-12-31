import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const ui=(p,key)=>p.locator('#guidance'+key);
const current=p=>ui(p,'Steps').locator('li[aria-current=step]');
const sign=p=>ui(p,'Sign');
const more=p=>sign(p).locator('summary');
const spoken=p=>p.evaluate(()=>gpsTest.spoken.map(s=>s.text));
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('panneau-'+n,{body,contentType:'image/png'}));
const long='Autres directions, Hoche, Gares, Grenette-Téléphérique, Victor Hugo, Caserne de Bonne';
const board={name:'Boulevard Maréchal Joffre',ref:'D 1090',destinations:long};
const follow=(p,seconds,x,y,speed=10)=>fix(p,point(x,y),{seconds,speed});
async function drive(p,{ign=false,leaflet=false,sound=true,first=board,type='turn',extra={},second={ref:'D 5B',destinations:'Gare'}}={}){
 const route=trace([[0,0],[100,0],[100,50],[270,50]],ign?'ign':'osrm');
 const [a,b]=route.legs[0].steps.slice(1,3);
 const maneuver=s=>ign?s.instruction:s.maneuver;
 Object.assign(a,first);Object.assign(b,{name:'Rue du Port',...second});
 if(ign)Object.assign(a.attributes,first);
 Object.assign(maneuver(a),{type,...extra});maneuver(b).modifier='right';
 const h=await fixture(p,{ign,leaflet,routeReply:url=>ign?
  {...reply(url),...route,portions:route.legs}:{...reply(url),routes:[route]}});
 await begin(p);
 if(sound)await ui(p,'Voice').check();
 await fix(p,start);
 return {...h,initial:h.calls.length};
}
async function intact(p,h){
 expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
async function blank(p){
 await expect(sign(p)).toBeHidden();await expect(sign(p)).toBeEmpty();
}
test('sortie numérotée, route et direction restent trois indications distinctes',async({page:p},t)=>{
 const h=await drive(p,{leaflet:true,type:'off ramp',extra:{modifier:'right'},first:{name:'',exits:'12a',ref:'A 7',destinations:'Valence'}});
 await expect(sign(p)).toHaveCount(1,{timeout:1000});
 await expect(ui(p,'Instruction')).toHaveText('Prendre la sortie à droite');
 await expect(sign(p)).toBeVisible();await expect(sign(p)).toHaveText('Sortie 12a A 7 Vers Valence');
 await expect(ui(p,'Roundabout')).toBeHidden();await expect(more(p)).toHaveCount(0);
 await expect(current(p)).toContainText('Sortie 12a · A 7 · Vers Valence');
 await shot(p,t,'sortie');await intact(p,h);
});

test('liste longue, ouverture au clavier et conservation au fil des positions',async({page:p},t)=>{
 const h=await drive(p);
 await expect(sign(p)).toContainText('D 1090');await expect(more(p)).toHaveText(/Autres directions …/);
 await expect(sign(p).locator('.sign-direction')).toBeHidden();
 await expect(ui(p,'Then')).toBeVisible();await expect(current(p)).toContainText(long);
 await shot(p,t,'compact');await more(p).focus();await p.keyboard.press('Enter');
 await expect(sign(p).locator('.sign-direction')).toBeVisible();await expect(sign(p).locator('.sign-direction')).toHaveText(long);
 await follow(p,5,40,0);await expect(more(p)).toBeFocused();
 await expect(sign(p).locator('details')).toHaveAttribute('open','');
 await shot(p,t,'detail');await checkOverflow(p);await checkAccessibility(p,t,'directions');
 await follow(p,10,100,5);await blank(p);await expect(ui(p,'Instruction')).toBeFocused();
 await follow(p,12,100,15);await expect(sign(p)).toHaveText('D 5B Vers Gare');
 await intact(p,h);
});

for(const leaflet of [true,false]){
 const mode=leaflet?'carte':'schéma';
 test(mode+' • virages rapprochés, une seule direction active malgré le recul du GPS',async({page:p})=>{
  const h=await drive(p,{leaflet});
  await expect(ui(p,'Then')).toBeVisible();await expect(sign(p)).not.toContainText('D 5B');
  await follow(p,8,90,0);await expect(sign(p)).toContainText('D 1090');
  await follow(p,10,100,6);await blank(p);await expect(current(p)).toHaveCount(0);
  await follow(p,11,98,0);await blank(p);
  await follow(p,13,100,15);await expect(sign(p)).toHaveText('D 5B Vers Gare');
  await expect(current(p)).toContainText('D 5B · Vers Gare');
  await follow(p,18,106,50);await blank(p);
  await follow(p,20,115,50);await blank(p);await intact(p,h);
 });
 test(mode+' • IGN, pas de déduction à partir du nom ou de champs OSRM',async({page:p})=>{
  const h=await drive(p,{leaflet,ign:true});
  await expect(ui(p,'Instruction')).toContainText(board.name);await blank(p);
  await expect(ui(p,'Steps').locator('.sign-full')).toHaveCount(0);
  await follow(p,12,100,15);await blank(p);await intact(p,h);
 });
}
test('bifurcation, références multiples et nom de route déjà composé',async({page:p},t)=>{
 const h=await drive(p,{type:'fork',first:{name:'A7 · Autoroute du Soleil',ref:'A 7; E15; E 15',exits:'9',destinations:'Montpellier'}});
 await expect(ui(p,'Instruction')).toHaveText('À la bifurcation, rester à gauche · A7 · Autoroute du Soleil');
 await expect(sign(p)).toHaveText('E 15 Vers Montpellier');
 await expect(ui(p,'Roundabout')).toBeHidden();await shot(p,t,'bifurcation');await intact(p,h);
});
test('rond-point, le numéro du cercle reste celui de la manœuvre',async({page:p})=>{
 const h=await drive(p,{type:'roundabout',extra:{exit:3},first:{name:'',ref:'N 87',exits:'21',destinations:'Chambéry'}});
 await expect(ui(p,'ExitNumber')).toHaveText('3');await expect(sign(p)).toHaveText('N 87 Vers Chambéry');
 await follow(p,10,100,4);await blank(p);await intact(p,h);
});
test('valeurs invalides et balises, aucune fabrication de panneau',async({page:p})=>{
 const h=await drive(p,{type:'off ramp',first:{name:'Boulevard',ref:'12',exits:'?',destinations:'<img src=x onerror=alert(1)>'},
  second:{ref:{name:'A 7'},destinations:['Paris']}});
 await blank(p);await expect(ui(p,'Steps').locator('img,.sign-full')).toHaveCount(0);
 await follow(p,12,100,14);await blank(p);await intact(p,h);
});
test('lecture de la liste complète sans modifier le bandeau ni le focus',async({page:p},t)=>{
 const h=await drive(p);
 await ui(p,'MoreButton').click();const info=ui(p,'Info').locator('summary').first();await info.click();
 await expect(current(p)).toBeVisible();await expect(current(p).locator('.sign-full')).toHaveText('D 1090 · '+long);
 await expect(sign(p).locator('.sign-direction')).toBeHidden();
 await current(p).scrollIntoViewIfNeeded();await shot(p,t,'liste');
 await follow(p,10,100,5);await expect(ui(p,'Steps').locator('li:visible')).toHaveCount(3);
 await expect(ui(p,'Steps').locator('.sign-full:visible')).toHaveText('D 5B · Vers Gare');
 await follow(p,12,100,15);await expect(info).toBeFocused();await intact(p,h);
});
test('la pause, une mauvaise précision et la fermeture neutralisent le détail',async({page:p})=>{
 const h=await drive(p);await more(p).click();
 await fix(p,point(40,0),{seconds:4,accuracy:90});await blank(p);
 await follow(p,6,45,0);await expect(more(p)).toBeVisible();
 await expect(sign(p).locator('.sign-direction')).toBeHidden();await more(p).click();
 await ui(p,'Pause').click();await blank(p);await ui(p,'Start').click();
 await expect.poll(()=>watches(p)).toBe(2);await follow(p,8,60,0);
 await expect(sign(p).locator('.sign-direction')).toBeHidden();await expect(more(p)).toBeVisible();
 await ui(p,'Close').click();await blank(p);expect(h.errors).toEqual([]);
});
test('nouvelle consigne sans transition intermédiaire, le détail se replie',async({page:p})=>{
 const h=await drive(p,{second:{ref:'D 5B',destinations:'Vienne, Saint-Étienne, Lyon, Valence'}});await more(p).click();
 await follow(p,12,100,15);
 await expect(sign(p)).not.toContainText('Hoche');await expect(more(p)).toHaveText(/Vers Vienne …/);
 await expect(sign(p).locator('.sign-direction')).toBeHidden();await intact(p,h);
});
test('station et redémarrage, aucune direction empruntée à une autre étape',async({page:p})=>{
 const stop=point(100,65),h=await fixture(p,{routeReply:url=>{
  const res=reply(url);
  res.routes[0].legs.forEach((leg,i)=>{
   for(const step of leg.steps)Object.assign(step,{ref:i?'N 7':'D 8',destinations:i?'Orange':'Pont'});
  });return res;
 }});
 await p.evaluate(({path,stop})=>navTest.station(path,stop),{path:road([start,stop,end]),stop});
 await begin(p);await fix(p,start);
 await expect(sign(p)).toHaveText('D 8 Vers Pont');await expect(ui(p,'Steps').locator('.sign-full')).toHaveCount(2);
 await follow(p,12,100,15);await expect(ui(p,'Instruction')).toHaveText('Accès à la station');await blank(p);
 await fix(p,stop,{seconds:18,speed:0});await fix(p,stop,{seconds:21,speed:0});
 await expect(ui(p,'Continue')).toBeVisible();await blank(p);
 await ui(p,'Continue').click();await fix(p,stop,{seconds:23,speed:0});
 await expect(sign(p)).toHaveText('N 7 Vers Orange');expect(h.errors).toEqual([]);
});
test('recalcul, un même index sur le nouveau trajet ne restaure pas le panneau précédent',async({page:p})=>{
 const h=await drive(p);await more(p).click();
 let release;const pending=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{await pending;await r.fulfill({json:reply(r.request().url())})};
 try{
  for(const seconds of [11,14,17])await fix(p,[5.02,45.02],{seconds});
  await expect(ui(p,'Instruction')).toHaveText('Recalcul en cours…');await blank(p);
 }finally{release()}
 await expect(ui(p,'Summary')).toContainText('recalculé');await blank(p);
 await expect(ui(p,'Steps')).not.toContainText('Hoche');expect(h.errors).toEqual([]);
});
test('voix et carte, le détail ne déclenche ni lecture ni requête',async({page:p})=>{
 const h=await drive(p,{leaflet:true});
 const speech=await spoken(p);expect(speech.length).toBeGreaterThan(0);
 expect(speech.join(' ')).not.toMatch(/Hoche|Gares|1090/);
 await more(p).click();await ui(p,'Sketch').click();await expect(ui(p,'Fallback')).toBeVisible();
 await expect(sign(p).locator('.sign-direction')).toBeVisible();
 await ui(p,'RetryMap').click();await expect(ui(p,'Map')).toBeVisible();
 await more(p).click();expect(await spoken(p)).toEqual(speech);await intact(p,h);
});
test('nom long insécable, rotation, zoom texte et cibles tactiles',async({page:p},t)=>{
 const name='Saint-'+('Martin-sur-'.repeat(7))+'Isère';
 const h=await drive(p,{first:{ref:'A 480',destinations:name},leaflet:true,sound:false});
 await expect(more(p)).toHaveText(/Voir les directions/);await target44(more(p));await reachable(more(p));
 await more(p).press('Space');await expect(sign(p).locator('.sign-direction')).toHaveText('Vers '+name);
 await checkAccessibility(p,t,'direction-longue');await checkOverflow(p);
 await p.setViewportSize({width:844,height:390});await readingOverflow(p);await shot(p,t,'paysage');
 await enlargeText(p);await readingOverflow(p);await reachable(more(p));await target44(more(p));
 await more(p).press('Enter');await expect(sign(p).locator('.sign-direction')).toBeHidden();
 await reachable(ui(p,'Pause'));await reachable(ui(p,'Close'));await intact(p,h);
});

test('affichage nuit et retour au jour, les panneaux restent lisibles',async({page:p},t)=>{
 const h=await drive(p,{leaflet:true});
 await ui(p,'MoreButton').click();
 for(const mode of ['night','day']){
  await ui(p,'Theme').locator('input[value="'+mode+'"]').check();
  await expect(ui(p,'ThemeNow')).toHaveText(mode==='night'?'Nuit':'Jour');
  await sign(p).scrollIntoViewIfNeeded();await expect(sign(p)).toContainText('D 1090');
  await checkAccessibility(p,t,mode);
 }
 await intact(p,h);
});
test('sans nom de rue et sans destination, le numéro de route seul reste lisible',async({page:p})=>{
 const h=await drive(p,{first:{ref:'N87',name:''},sound:false});
 await expect(sign(p)).toHaveText('N 87');await expect(ui(p,'Instruction')).toHaveText('Tourner à gauche');
 await expect(current(p)).toContainText('N 87');await expect(more(p)).toHaveCount(0);await intact(p,h);
});
test('l’ouverture du détail ne modifie pas la réécoute à l’arrêt',async({page:p})=>{
 await p.clock.install({time:new Date('2026-09-17T09:59:00Z')});
 const h=await fixture(p,{freeze:false,routeReply:url=>{
  const data=reply(url);Object.assign(data.routes[0].legs[0].steps[1],board);return data;
 }});
 await p.evaluate(()=>{
  const speak=speechSynthesis.speak;
  speechSynthesis.speak=u=>{speak(u);u.onstart();queueMicrotask(()=>u.onend())};
 });
 await p.clock.pauseAt(new Date('2026-09-17T10:00:00Z'));await begin(p);await ui(p,'Voice').check();
 await fix(p,start,{speed:0});await p.clock.fastForward(2500);await fix(p,start,{speed:0});
 await more(p).click();await ui(p,'Replay').click();
 const list=await spoken(p);expect(list).toHaveLength(2);expect(list[0]).toBe(list[1]);
 expect(list[1]).not.toMatch(/Hoche|Gares|1090/);
 await expect(sign(p).locator('.sign-direction')).toBeVisible();expect(h.errors).toEqual([]);
});
test('départ et arrivée, aucune direction héritée des extrémités',async({page:p})=>{
 const h=await fixture(p,{routeReply:url=>{
  const data=reply(url),steps=data.routes[0].legs[0].steps;
  Object.assign(steps[0],board);Object.assign(steps.at(-1),board);return data;
 }});
 await begin(p);await fix(p,start);await blank(p);await expect(ui(p,'Steps')).not.toContainText('Hoche');
 await fix(p,[5.0046,45],{seconds:8});await fix(p,[5.005,45.00015],{seconds:15});await expect(ui(p,'Instruction')).toHaveText('Destination');
 await blank(p);expect(h.errors).toEqual([]);
});
