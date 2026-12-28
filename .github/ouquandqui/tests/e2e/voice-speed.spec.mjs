import {test,expect} from '@playwright/test';
import {fixture,begin,open,reply,watches} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';

const said=p=>p.evaluate(()=>gpsTest.spoken.map(item=>item.text));
const voice=p=>p.locator('#guidanceVoice');
const line=p=>p.locator('#guidanceInstruction');
const remaining=p=>p.locator('#guidanceDistance');
const instant=s=>Date.parse('2026-09-17T10:00:00Z')+s*1000;
const shot=async(p,info,name)=>info.attach(name,{body:await p.screenshot(),contentType:'image/png'});
async function move(p,x,t,{speed=28,y=0,accuracy=4,age=0}={}){
 await p.clock.setFixedTime(new Date(instant(t)));
 await p.evaluate(({position:[longitude,latitude],speed,accuracy,age})=>{
  gpsTest.callbacks.at(-1).ok({coords:{longitude,latitude,speed,accuracy},timestamp:Date.now()-age});
 },{position:point(x,y),speed,accuracy,age});
}
async function setup(p,ign=false){
 const route=trace([[0,0],[1100,0],[1100,-250],[0,-250]],ign?'ign':'osrm');
 const first=route.legs[0].steps[1];
 Object.assign(ign?first.instruction:first.maneuver,{type:'off ramp',modifier:'right'});
 (ign?first.attributes:first).name='A7';
 const h=await fixture(p,{ign,routeReply:url=>ign?{...reply(url),...route,portions:route.legs}:{...reply(url),routes:[route]}});
 await begin(p);await voice(p).check();
 h.count=h.calls.length;
 return h;
}
async function verify(p,h){
 expect(await watches(p)).toBe(1);
 expect(await p.evaluate(()=>gpsTest.spoken.every(s=>s.local))).toBe(true);
 expect(await p.evaluate(()=>JSON.stringify({...localStorage}))).toBe(h.before.storage);
 expect(h.calls).toHaveLength(h.count);expect(h.errors).toEqual([]);
}
for(const ign of [false,true])test('voie rapide '+(ign?'IGN':'OSRM')+' • distance calculée puis rappels brefs sur la même sortie',async({page},info)=>{
 const h=await setup(page,ign);
 for(const t of [0,5,10,15])await move(page,28*t,t);
 expect(await said(page)).toEqual([]);
 await move(page,448,16);
 await expect(line(page)).toContainText('Prendre la sortie à droite');
 await expect(remaining(page)).toContainText('650 m');
 expect(await said(page)).toEqual(['Dans 650 mètres, prenez la sortie à droite, A 7.']);
 await shot(page,info,ign?'voix-ign':'voix-osrm');
 for(const t of [17,20,25,29,30,31,34,35,36,37,38,39])await move(page,28*t,t);
 expect(await said(page)).toEqual(['Dans 650 mètres, prenez la sortie à droite, A 7.',
  'Dans 260 mètres, prenez la sortie à droite.','Dans 90 mètres, prenez la sortie à droite.']);
 await checkOverflow(page);await verify(page,h);
});
test('freinage • vitesse perdue ou variable, aucun retour au rappel lointain',async({page})=>{
 const h=await setup(page);
 await move(page,700,0);await move(page,840,5);
 expect(await said(page)).toHaveLength(2);
 await move(page,862,6,{speed:15});await move(page,900,9,{speed:null});
 await move(page,925,11,{speed:10});await move(page,980,16,{speed:10});
 expect(await said(page)).toHaveLength(2);
 await move(page,1085,27,{speed:10});
 expect(await said(page)).toEqual(['Dans 400 mètres, prenez la sortie à droite, A 7.',
  'Dans 260 mètres, prenez la sortie à droite.','Prenez la sortie à droite.']);
 await verify(page,h);
});
test('vitesse absente ou incohérente • attendre le seuil ordinaire',async({page})=>{
 const h=await setup(page);
 await move(page,430,0);await move(page,430,2);await move(page,440,4,{speed:95});
 await move(page,500,6,{speed:null});await move(page,575,9);
 expect(await said(page)).toEqual([]);
 await move(page,602,10,{speed:null});
 expect(await said(page)).toEqual(['Dans 500 mètres, prenez la sortie à droite, A 7.']);
 await verify(page,h);
});
test('interruption • attendre la reprise puis deux nouvelles vitesses concordantes',async({page})=>{
 const h=await setup(page);
 await move(page,320,0);await move(page,376,2);
 await move(page,432,4,{accuracy:75});
 await expect(line(page)).toHaveText('Recherche GPS…');
 await expect(remaining(page)).toBeEmpty();
 await expect(page.locator('#guidanceStatus')).toContainText('trop imprécise');
 expect(await said(page)).toEqual([]);
 await move(page,460,5);expect(await said(page)).toEqual([]);
 await move(page,516,7);expect(await said(page)).toHaveLength(1);
 await voice(page).uncheck();await move(page,656,12);await move(page,796,17);await move(page,936,22);
 expect(await said(page)).toHaveLength(1);await verify(page,h);
});
test('voix • une position reçue en retard ne lance pas une consigne périmée',async({page})=>{
 const h=await setup(page);
 await move(page,960,4,{age:3000});expect(await said(page)).toEqual([]);
 await move(page,1020,5);expect(await said(page)).toEqual(['Dans 80 mètres, prenez la sortie à droite, A 7.']);
 await move(page,1100,8,{y:-4});
 expect(await said(page)).toHaveLength(1);
 await move(page,1100,9,{y:-30});
 await expect(line(page)).toContainText('Repère 2');
 expect((await said(page)).at(-1)).toContain('Dans 220 mètres, tournez à gauche');
 await verify(page,h);
});
test('sortie puis virage • la consigne suivante remplace la sortie sans les fusionner',async({page},info)=>{
 const h=await setup(page);
 for(const t of [0,4,8,11,15,19,23,27,31,35,38,39])await move(page,28*t,t);
 await move(page,1100,40,{y:-20});
 expect((await said(page)).at(-1)).toContain('Dans 230 mètres, tournez à gauche');
 expect((await said(page)).every(t=>!t.includes('puis'))).toBe(true);
 await expect(line(page)).toContainText('Repère 2');
 await shot(page,info,'voix-virage');await verify(page,h);
});
test('essai à l’arrêt • sortie, voix locale et débit choisi, sans GPS',async({page},info)=>{
 const h=await fixture(page);await open(page);
 await page.evaluate(()=>{const original=speechSynthesis.speak;speechSynthesis.speak=u=>{gpsTest.rate=u.rate;original(u)}});
 const n=h.calls.length;
 await page.locator('#guidanceVoiceRate').selectOption('0.9');
 await page.locator('#guidanceVoiceSample').selectOption('exit');
 expect(await said(page)).toEqual([]);
 const button=page.locator('#guidanceVoiceTest');await button.click();
 expect(await said(page)).toEqual(['Dans 670 mètres, prenez la sortie à droite.']);
 expect(await page.evaluate(()=>[gpsTest.rate,gpsTest.spoken[0].local])).toEqual([.9,true]);
 await expect(voice(page)).not.toBeChecked();
 await shot(page,info,'voix-essai');
 await checkAccessibility(page,info,'essai-sortie');await checkOverflow(page);
 await page.setViewportSize({width:844,height:390});await enlargeText(page);
 await button.focus();await reachable(button);await readingOverflow(page);
 await shot(page,info,'voix-lecture');
 expect(await watches(page)).toBe(0);
 expect(h.calls).toHaveLength(n);expect(h.errors).toEqual([]);
});
test('pause • aucune annonce en attente ni réutilisation de la vitesse au redémarrage',async({page})=>{
 const h=await setup(page);await move(page,325,0);await move(page,381,2);
 await page.locator('#guidancePause').click();await move(page,437,4);
 await page.locator('#guidanceStart').click();await move(page,465,5);
 expect(await said(page)).toEqual([]);
 await move(page,521,7);expect(await said(page)).toEqual(['Dans 580 mètres, prenez la sortie à droite, A 7.']);
 expect(await watches(page)).toBe(2);expect(h.calls).toHaveLength(h.count);expect(h.errors).toEqual([]);
});
test('retour court après interruption • ne pas annoncer un virage 36 mètres trop tôt',async({page},info)=>{
 const h=await setup(page);
 await move(page,1087,0,{speed:0});
 await expect(remaining(page)).toHaveText('À proximité');
 const n=(await said(page)).length;
 await move(page,1089,2,{accuracy:85});
 await move(page,1051,5,{speed:0});
 expect(await said(page)).toHaveLength(n);
 await expect(remaining(page)).toBeEmpty();
 await expect(page.locator('#guidanceTripStats')).toBeHidden();
 await expect(page.locator('#guidanceStatus')).toContainText('arrière');
 await shot(page,info,'voix-retrait');
 await move(page,1050,7,{speed:0});
 expect(await said(page)).toHaveLength(n);
 await move(page,1088,9,{speed:0});
 await expect(line(page)).toContainText('Prendre la sortie à droite');
 expect(await said(page)).toHaveLength(n+1);
 await verify(page,h);
});
