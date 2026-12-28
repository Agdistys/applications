import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';
import {trace,point,crossing} from '../helpers/close-roads.mjs';

const station=[5.002,45.002],far=[5.004,45],near=[5.0002,45];
const stamp=s=>Date.parse('2026-09-17T10:00:00Z')+s*1000;
const clock=(p,s)=>p.clock.setFixedTime(new Date(stamp(s)));
const line=p=>p.locator('#guidanceInstruction');
const note=p=>p.locator('#guidanceStatus');
const stats=p=>p.locator('#guidanceTripStats');
const marker=p=>p.locator('#guidanceDialog .guidance-location');
const run=p=>p.locator('#guidanceStart');
const audio=p=>p.evaluate(()=>gpsTest.spoken.length);
const shot=async(p,info,name)=>info.attach(name,{body:await p.screenshot(),contentType:'image/png'});
async function drive(p,{stop=false,...options}={}){
 const h=await fixture(p,options);
 if(stop)await p.evaluate(({via,station})=>navTest.station(via,station),{via:road([start,station,end]),station});
 await begin(p);await p.locator('#guidanceVoice').check();await fix(p,start);
 await expect(stats(p)).toBeVisible();
 h.sound=await audio(p);h.initial=h.calls.length;return h;
}
async function resume(p,s=20){
 await p.locator('#guidancePause').click();await clock(p,s);await run(p).click();
 await expect(stats(p)).toBeHidden();
}
async function waiting(p,h){
 await expect(line(p)).toHaveText('Position à confirmer');
 await expect(stats(p)).toBeHidden();await expect(marker(p)).toHaveCount(0);
 await expect(p.locator('#guidanceArrival')).toBeEmpty();
 await expect(p.locator('#guidanceDistance')).toBeEmpty();
 await expect(p.locator('#guidanceArrow')).toHaveText('⌖');
 await expect(p.locator('#guidanceRecalculate')).toBeHidden();
 await expect(p.locator('#guidanceContinue')).toBeHidden();
 expect(await audio(p)).toBe(h.sound);expect(h.calls).toHaveLength(h.initial);
}
async function stable(p,h){
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}
test('reprise • saut isolé après une pause et retour immédiat au bon endroit',async({page},info)=>{
 const h=await drive(page,{leaflet:true});await resume(page);
 await fix(page,end);await waiting(page,h);
 await expect(note(page)).toContainText('Vérification GPS');
 await shot(page,info,'saut-pause');await checkOverflow(page);await checkAccessibility(page,info,'saut-pause');
 await fix(page,end,{watch:0,seconds:21});await waiting(page,h);
 await fix(page,near,{seconds:22});await expect(marker(page)).toHaveCount(1);
 await expect(line(page)).toContainText('Tourner à gauche');
 await expect(page.locator('#guidanceDistance')).toHaveText('Dans 380 m');
 expect(await watches(page)).toBe(2);expect(h.calls).toHaveLength(h.initial);await stable(page,h);
});
for(const ign of [false,true])test('reprise • tunnel '+(ign?'IGN':'OSRM')+' et deux positions concordantes',async({page},info)=>{
 const h=await drive(page,{ign});await fix(page,[5.003,45],{seconds:21});await waiting(page,h);
 await fix(page,[5.003,45],{timestamp:stamp(21)});await waiting(page,h);
 await fix(page,[5.003,45],{timestamp:stamp(20)});await waiting(page,h);
 await fix(page,[5.0031,45],{seconds:21.5});await waiting(page,h);
 await fix(page,[5.0033,45],{seconds:22.5});
 await expect(stats(page)).toBeVisible();await expect(line(page)).toContainText('Tourner à gauche');
 await expect(page.locator('#guidanceDistance')).toHaveText('Dans 130 m');
 expect(await audio(page)).toBe(h.sound+1);expect(await watches(page)).toBe(1);
 await shot(page,info,ign?'saut-ign':'saut-osrm');await stable(page,h);
});
test('reprise • position imprécise et perte du GPS interrompent une confirmation',async({page})=>{
 const h=await drive(page);await fix(page,far,{seconds:25});await waiting(page,h);
 await fix(page,far,{seconds:26,accuracy:85});await expect(stats(page)).toBeHidden();
 await fix(page,far,{seconds:28});await waiting(page,h);
 await page.evaluate(()=>gpsTest.callbacks[0].fail({code:2}));await expect(stats(page)).toBeHidden();
 await fix(page,far,{seconds:30});await waiting(page,h);
 await fix(page,far,{seconds:32});await expect(stats(page)).toBeVisible();await stable(page,h);
});
test('reprise • aucun passage en station sur le premier relevé, confirmation puis arrêt distinct',async({page},info)=>{
 const h=await drive(page,{stop:true});await resume(page);
 await fix(page,station);await waiting(page,h);
 await expect(page.locator('#guidanceTargetName')).toHaveText('Station publique');
 await expect(page.locator('#guidanceTargetDistance')).toBeEmpty();
 await shot(page,info,'saut-station');
 await fix(page,station,{speed:0,seconds:22});await expect(line(page)).toHaveText('Accès à la station');
 await expect(page.locator('#guidanceContinue')).toBeHidden();
 await fix(page,station,{speed:0,seconds:24});await expect(page.locator('#guidanceContinue')).toBeVisible();
 await page.locator('#guidanceContinue').click();await fix(page,station,{seconds:25});
 await expect(page.locator('#guidanceTargetTitle')).toContainText('Destination');
 await expect(stats(page)).toBeVisible();await stable(page,h);
});
test('reprise • écart confirmé pendant la vérification, seul le recalcul utile est demandé',async({page})=>{
 const h=await drive(page,{stop:true});await fix(page,station,{seconds:18});await waiting(page,h);
 for(const seconds of [19,22])await fix(page,[5.02,45.02],{seconds});
 expect(h.calls).toHaveLength(h.initial);await expect(stats(page)).toBeHidden();
 await fix(page,[5.02,45.02],{seconds:25});
 await expect(page.locator('#guidanceSummary')).toContainText('recalculé');
 expect(h.calls).toHaveLength(h.initial+1);expect(h.calls.at(-1)).toContain(';5.002,45.002;');
 await expect(page.locator('#guidanceTargetName')).toContainText('Station publique');await stable(page,h);
});
test('reprise • un croisement garde ses propres contraintes après une position éloignée',async({page})=>{
 const h=await drive(page,{routeReply:url=>({...reply(url),routes:[trace(crossing)]})});
 await fix(page,point(115,100),{seconds:20});await waiting(page,h);
 await fix(page,point(65,0),{seconds:22});await waiting(page,h);await expect(note(page)).toContainText('Routes proches');
 await fix(page,point(85,0),{seconds:24});await waiting(page,h);
 await fix(page,point(93,0),{seconds:25});await expect(line(page)).toContainText('Repère 1');
 await stable(page,h);
});
test('reprise • réseau coupé, nouvelle pause au milieu de la paire, aucun recyclage',async({page},info)=>{
 const h=await drive(page);await page.context().setOffline(true);
 await fix(page,far,{seconds:20});await waiting(page,h);
 await resume(page,22);await fix(page,far);await waiting(page,h);
 await page.context().setOffline(false);await expect(page.locator('#guidanceNetwork')).toBeHidden();
 await waiting(page,h);await page.setViewportSize({width:844,height:390});
 await readingOverflow(page);await shot(page,info,'saut-paysage');
 await fix(page,far,{seconds:24});await expect(stats(page)).toBeVisible();
 expect(h.calls).toHaveLength(h.initial);await stable(page,h);
});
test('reprise • déclaration d’autonomie à partir d’un relevé isolé trop loin',async({page})=>{
 const h=await drive(page);await clock(page,25);
 await page.evaluate(([longitude,latitude])=>{
  navigator.geolocation.getCurrentPosition=ok=>ok({coords:{longitude,latitude,accuracy:4},timestamp:Date.now()});
 },far);
 await page.locator('#guidanceMoreButton').click();await page.locator('#guidanceRangeOpen').click();
 await page.locator('#guidanceRangeAmount').fill('350');await page.locator('#guidanceRangeSave').click();
 await expect(page.locator('#guidanceRangeNote')).toContainText('Position éloignée');
 expect(await watches(page)).toBe(1);
 await page.locator('#guidanceRangeClose').click();await run(page).click();await fix(page,far);await waiting(page,h);
 await fix(page,far,{seconds:27});await expect(stats(page)).toBeVisible();await stable(page,h);
});
test('reprise • confirmation lisible à texte doublé et interruption du suivi à la fermeture',async({page},info)=>{
 const h=await drive(page);await resume(page);await fix(page,far);await waiting(page,h);
 await enlargeText(page);await readingOverflow(page);await shot(page,info,'saut-lecture');
 await reachable(page.locator('#guidanceClose'));await page.locator('#guidanceClose').click();
 await fix(page,far,{seconds:22});expect(await audio(page)).toBe(h.sound);
 expect(await page.evaluate(()=>gpsTest.cleared)).toEqual([0,1]);await stable(page,h);
});
test('reprise • écarts contradictoires, recalcul seulement après trois positions compatibles',async({page},info)=>{
 const h=await drive(page,{leaflet:true});
 const a=[5.02,45.02],b=[4.98,44.98];
 for(const [seconds,p] of [[1,a],[4,b],[7,a]])await fix(page,p,{seconds});
 await waiting(page,h);await expect(note(page)).toContainText('incohérentes');
 await shot(page,info,'saut-ecarts');
 await fix(page,a,{seconds:10});await waiting(page,h);
 await fix(page,a,{seconds:12});await expect(page.locator('#guidanceSummary')).toContainText('recalculé');
 expect(h.calls).toHaveLength(h.initial+1);await stable(page,h);
});
test('reprise • abandon du recalcul en vol si la position saute de plusieurs kilomètres',async({page})=>{
 const h=await drive(page);
 let unlock,complete;
 const wait=new Promise(ok=>unlock=ok),done=new Promise(ok=>complete=ok);
 h.control.reply=async r=>{await wait;await r.fulfill({json:reply(r.request().url())}).catch(()=>{});complete()};
 for(const seconds of [1,4,7])await fix(page,[5.02,45.02],{seconds});
 await expect.poll(()=>h.calls.length).toBe(h.initial+1);
 await fix(page,[4.98,44.98],{seconds:8});unlock();await done;
 await expect(note(page)).toContainText('incohérentes');
 await expect(page.locator('#guidanceSummary')).not.toContainText('recalculé');
 await expect(page.locator('#guidanceRecalculate')).toBeHidden();
 await fix(page,near,{seconds:9});await expect(stats(page)).toBeVisible();
 expect(h.calls).toHaveLength(h.initial+1);await stable(page,h);
});
