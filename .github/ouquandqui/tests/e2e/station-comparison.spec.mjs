import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,watches,reply,road,meters} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';

const old=[5.003,45],step=[5.004,45.003],other=[5.001,44.9995],moved=[5.0005,45];
function station(id,p,price){
 return {id,adresse:'Station '+id,cp:'38000',ville:'Test',geom:[p[1],p[0]],e10_prix:price,
  e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui'};
}
async function comparison(page,{multi=false,point=start,outage=false,closing=false,range=null,strict=false,coincident=false,extra=false,junctions=false,bPrice=1.7,liters=40,cons=6.2}={}){
 const h=await fixture(page,{ign:multi});
 const records=[{...station('public',old,1.8),...(outage?{e10_rupture_type:'temporaire'}:{})},
  station('B',other,bPrice),station('alias',old,.8)];
 if(extra)records.push(station('C',[5.002,45],1.62));
 if(closing)for(const r of records){
  r.horaires_automate_24_24='Non';
  r.horaires={jour:[{'@id':'3','@ferme':'1'},{'@id':'4',horaire:{'@ouverture':'08.00','@fermeture':'12.01'}}]};
 }
 h.reads=0;
 await page.route('https://data.economie.gouv.fr/**',r=>{
  h.reads++;return r.fulfill({json:{total_count:records.length,results:records}});
 });
 const nodes=multi?[start,old,step,end]:[start,old,end];
 await page.evaluate(({route,nodes,point,multi})=>{
  if(multi)navTest.multi(route,nodes);
  else navTest.station(route,nodes[1],'Ancienne station');
  window.loc={gets:0,point};
  navigator.geolocation.getCurrentPosition=ok=>{
   const [longitude,latitude]=loc.point;loc.gets++;
   ok({coords:{longitude,latitude,accuracy:5,speed:0},timestamp:Date.now()});
  };
 },{route:road(nodes,multi?'ign':'osrm'),nodes,point,multi});
 await begin(page);await fix(page);await page.locator('#guidancePause').click();
 await page.locator('#guidanceFuelOpen').click();
 if(junctions)h.control.reply=r=>{
  const data=reply(r.request().url()),route=data.routes[0];
  if(route.legs.length===2){
   const planned=data.waypoints[1].location[0]===old[0];
   const [incoming,outgoing]=route.legs;
   const [depart,turn]=incoming.steps;
   if(planned){
    // Pass the entrance, then return to it. A zero-length turn at the
    // arrival would intentionally be suppressed by the guidance model.
    const junction=turn.geometry.coordinates[0];
    junction[0]+=.0007;
    depart.distance=meters(point,junction);turn.distance=meters(junction,old);
    incoming.distance=depart.distance+turn.distance;
    route.distance=incoming.distance+outgoing.distance;
    for(const segment of [depart,turn,incoming,route])segment.duration=segment.distance/10;
    turn.name='Chemin des Prés';turn.maneuver.modifier='uturn';
    outgoing.steps[0].name='Rue du Four';outgoing.steps[1].name='Pont du Lac';
   }else{
    Object.assign(turn,{name:'Rue des Pins',ref:'D907',exits:'12a',destinations:'Centre'});
    Object.assign(turn.maneuver,{type:'off ramp',modifier:'right',bearing_before:90,bearing_after:180});
    for(const s of [depart,turn])Object.assign(s,{driving_side:'right',mode:'driving'});
    depart.intersections=[{location:depart.geometry.coordinates[0]}];
    turn.intersections=[{location:turn.geometry.coordinates[0],in:3,out:2,bearings:[0,90,180,270],
     entry:[true,true,true,false],lanes:[{valid:false,indications:['straight']},{valid:true,indications:['right']}]}];
    outgoing.steps[0].name='Route du Sud';outgoing.steps[1].name='Avenue des Fleurs';
   }
  }
  return r.fulfill({json:data});
 };
 if(coincident)h.control.reply=r=>{
  const data=reply(r.request().url());
  if(data.routes[0].legs.length===2)data.routes=[road([point,[5.002,44.99975],end])];
  return r.fulfill({json:data});
 };
 await page.locator('#guidanceFuelSettings').evaluate(e=>e.open=true);
 await page.locator('#guidanceFuelType').selectOption('E10');
 await page.locator('#guidanceFuelLiters').fill(String(liters));
 await page.locator('#guidanceFuelCons').fill(String(cons));
 if(range!==null){
  await page.locator('#guidanceFuelFilters').evaluate(e=>e.open=true);
  await page.locator('#guidanceFuelRange').fill(String(range));
  await page.locator('#guidanceFuelReserve').fill('0.1');
  if(strict){
   await page.locator('#guidanceFuelOnlyRange').check();
   await page.locator('#guidanceFuelOpening').selectOption('compatible');
  }
 }
 await page.locator('#guidanceFuelSearch').click();
 await page.locator('[data-guidance-station=B]').click();
 h.n=h.calls.length;return h;
}
const toggle=p=>p.locator('#fuelCompareToggle').click();
const status=p=>p.locator('#fuelCompareStatus');
const review=p=>p.locator('#fuelCompareReview');
const decision=p=>p.locator('#fuelDecisionReview');
const back=p=>p.locator('#fuelDecisionReturn');
test('station prévue • deux pleins de 40 L, même départ, garder sans réveiller le GPS',async({page},info)=>{
 const h=await comparison(page);
 await toggle(page);
 await expect(status(page)).toHaveText('En changeant · +111 m · +11 s');
 const values=page.locator('#fuelCompareNumbers dd');
 await expect(values).toHaveText([/72,00 €/,/68,00 €/]);
 await expect(page.locator('#fuelCompareCost')).toHaveText('−4,00 € pour 40 L · E10');
 await expect(summary(page)).toContainText('3,99 € de moins');
 await expect(summary(page)).not.toHaveAttribute('data-reversal','');
 await summary(page).click();
 await expect(costs(page).first()).toContainText('Sans détour');
 await expect(costs(page).first()).toContainText('Sous-total · 72,00 €');
 await expect(costs(page).last()).toContainText('Sous-total · 68,01 €');
 await budgetShot(page,info,'economie');
 await summary(page).click();
 await expect(page.locator('#fuelCompareNote')).toContainText('Péages non chiffrés');
 await expect(page.locator('#fuelRouteWithout')).toBeVisible();
 expect(h.calls).toHaveLength(h.n);expect(await page.evaluate(()=>loc.gets)).toBe(1);
 await page.locator('#guidanceFuelChoice').evaluate(e=>e.scrollIntoView({block:'start'}));
 await page.screenshot({path:info.outputPath('comparison.png'),animations:'disabled'});
 await checkOverflow(page);await checkAccessibility(page,info,'comparaison');
 await page.locator('#fuelCompareKeep').click();
 await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Ancienne station');
 await expect(page.locator('#guidanceStart')).toBeVisible();
 expect(await watches(page)).toBe(1);
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
});
test('station prévue • recalcul IGN au départ déplacé, étapes et exclusions, réutilisation et confirmation',async({page})=>{
 const h=await comparison(page,{multi:true,point:moved});
 await toggle(page);await expect(status(page)).toContainText('En changeant');
 const p=new URL(h.calls.at(-1)).searchParams;
 expect(p.get('start')).toBe('5.0005,45');expect(p.get('end')).toBe(end.join(','));
 expect(p.get('intermediates')).toBe('5.003,45|5.004,45.003');
 expect(p.get('constraints')).toContain('autoroute');
 await openTraces(page);
 await expect(page.locator('#fuelTraceDescription')).toContainText('Point public 2');
 await openAccess(page);
 await phase(page,'after').click();
 await expect(cues(page).locator('h5')).toHaveText(['A · Prévue','B · Proposée']);
 await expect(cues(page)).not.toContainText(/Point public 2|Point public 3|Voie de droite/);
 await expect(page.locator('#fuelCompareCost')).toContainText('non comparable');
 await toggle(page);await toggle(page);await expect(status(page)).toContainText('En changeant');
 await review(page).click();
 await expect(page.locator('#fuelDecisionTitle')).toBeFocused();
 await expect(decision(page)).toContainText('Station B');
 await expect(decision(page)).toContainText('prix à vérifier');
 expect(await page.evaluate(()=>loc.gets)).toBe(1);
 expect(h.calls).toHaveLength(h.n+1);
 await page.locator('#guidanceFuelApply').click();
 await expect(page.locator('#guidanceTargetName')).toContainText('Station B');
 await expect(page.locator('#guidanceTargetUpcoming li')).toHaveText(['Station · Point public 2','Destination · Point public 3']);
 expect(await watches(page)).toBe(2);expect(h.errors).toEqual([]);
});
test('station prévue • aucun prix de substitution en rupture, route indisponible puis récupérée, nouvelle position',async({page})=>{
 const h=await comparison(page,{point:moved,outage:true});
 h.control.reply=r=>r.fulfill({status:400,json:{code:'NoRoute'}});
 await toggle(page);await expect(status(page)).toContainText('Aucun accès');
 await expect(page.locator('#fuelCompareNumbers')).toBeHidden();
 await expect(page.locator('#fuelComparePumps dd')).toHaveText([/Accès non calculé/,/Automate 24 h/]);
 await expect(page.locator('#fuelCompareCost')).toContainText('non comparable');
 await openTraces(page);
 await expect(traceMode(page,'A')).toBeDisabled();
 await expect(traceMode(page,'both')).toBeDisabled();
 await expect(page.locator('#fuelTraceSvg [data-access]')).toHaveText(['B']);
 await expect(page.locator('#fuelTraceNote')).toContainText('A indisponible');
 await expect(summary(page)).toContainText('trajet incomplet');
 await summary(page).click();
 await expect(costs(page).first()).toContainText('Détour inconnu');
 await expect(costs(page).first()).not.toContainText('€');
 await expect(costs(page).last()).toContainText('Sous-total');
 await openAccess(page);
 await expect(cues(page).locator('h5')).toHaveText(['B · Proposée']);
 await expect(cues(page)).not.toContainText('Ancienne station');
 await review(page).click();
 await expect(decision(page)).toContainText('trajet incomplet');
 await expect(decision(page)).not.toContainText(/de moins|de plus|0,00 €/);
 await back(page).click();
 h.control.reply=null;await page.locator('#fuelCompareRetry').click();
 await expect(decision(page)).toBeHidden();
 await expect(status(page)).toContainText('En changeant');
 await expect(page.locator('#fuelCompareNumbers')).not.toContainText('€');
 await expect(summary(page)).toContainText('prix à vérifier');
 await expect(budget(page)).not.toHaveAttribute('open','');
 await summary(page).click();
 await expect(costs(page).first()).toContainText('Prix non vérifié');
 await expect(costs(page).first()).not.toContainText('€');
 await openTraces(page);
 await expect(page.locator('#fuelTraceSvg [data-access]')).toHaveText(['A','B']);
 await openAccess(page);
 await expect(cues(page).locator('h5')).toHaveText(['A · Prévue','B · Proposée']);
 await expect(page.locator('#fuelComparePumps dd').first()).toContainText('Horaires à vérifier');
 await expect(page.locator('#fuelComparePumps dd').first()).not.toContainText('Automate');
 await page.evaluate(point=>loc.point=point,old);
 await page.locator('#guidanceFuelApply').click();
 await expect(page.locator('#fuelReviewStatus')).toContainText('déplacée');
 await expect(page.locator('#fuelCompare')).toBeHidden();
 await page.locator('#guidanceFuelClose').click();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Ancienne station');
 expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
});
test('station prévue • annulation et modification des critères pendant une réponse tardive',async({page})=>{
 const h=await comparison(page,{point:moved});
 for(const cancel of [true,false]){
  let release,waiting;
  const gate=new Promise(r=>release=r),entered=new Promise(r=>waiting=r);
  h.control.reply=async r=>{waiting();await gate;await r.fulfill({json:reply(r.request().url())}).catch(()=>{})};
  await toggle(page);await entered;
  await expect(status(page)).toContainText('Calcul');
 await expect(review(page)).toBeDisabled();
  if(cancel)await toggle(page);else await page.locator('#guidanceFuelLiters').fill('25');
  release();
  await expect(page.locator('#fuelComparePanel')).toBeHidden();
  await expect(status(page)).toBeEmpty();
 }
 await expect(page.locator('#guidanceFuelChoice')).toBeHidden();
 await page.locator('#guidanceFuelClose').click();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Ancienne station');
 expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
});
test('accès aux deux pompes • réserve et horaires distincts, fermeture pendant la pause, filtre strict',async({page},info)=>{
 const h=await comparison(page,{range:.3,closing:true,strict:true}),reads=h.reads;
 const stamp=seconds=>page.clock.setFixedTime(new Date(Date.parse('2026-09-17T10:00:00Z')+seconds*1000));
 const pumps=page.locator('#fuelComparePumps dd');
 await toggle(page);
 await expect(pumps.locator('.pump-trip')).toHaveText(['236 m · 24 s','134 m · 13 s']);
 await expect(pumps.nth(0)).toContainText('Réserve entamée d’environ 36 m');
 await expect(pumps.nth(1)).toContainText('Marge avant réserve ≈ 66 m');
 await expect(pumps.locator('.pump-hours')).toHaveCount(2);
 await expect(page.locator('#fuelCompareNumbers dd')).toHaveText([/949 m/,/1,06 km/]);
 const result=page.locator('[data-guidance-station=B]');
 await result.focus();
 await stamp(37);
 await expect(pumps.first()).toContainText('12:01 · Hors horaires déclarés');
 await expect(pumps.last()).toContainText('12:00 · Guichet dans les horaires déclarés');
 await expect(result).toBeFocused();
 await expect(page.locator('#guidanceFuelApply')).toBeEnabled();
 await page.locator('#fuelComparePanel').evaluate(e=>e.scrollIntoView({block:'center'}));
 await page.screenshot({path:info.outputPath('acces.png'),animations:'disabled'});
 await checkAccessibility(page,info,'acces-deux-stations');
 await review(page).click();
 await stamp(47);
 await expect(pumps.last()).toContainText('12:01 · Hors horaires déclarés');
 await expect(decision(page)).toContainText('Hors horaires déclarés');
 await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('Hors horaires déclarés');
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 await expect(page.locator('#fuelReviewRefresh')).toBeVisible();
 await expect(page.locator('#fuelReviewStatus')).toContainText('ne correspondent plus au filtre');
 await toggle(page);
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 await page.locator('#guidanceFuelClose').click();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Ancienne station');
 expect(h.calls).toHaveLength(h.n);expect(h.reads).toBe(reads);
 expect(await page.evaluate(()=>loc.gets)).toBe(1);expect(await watches(page)).toBe(1);
 expect(h.errors).toEqual([]);
});
test('accès aux deux pompes • demi-tour sur le seul trajet prévu, autonomie nulle et nouvelle recherche',async({page})=>{
 const h=await comparison(page,{point:moved,range:0});
 h.control.reply=r=>{
  const data=reply(r.request().url());
  data.routes[0].legs[0].steps[1].maneuver.modifier='uturn';
  return r.fulfill({json:data});
 };
 await toggle(page);
 const pumps=page.locator('#fuelComparePumps dd');
 await expect(pumps.first()).toContainText('Demi-tour indiqué avant la station');
 await expect(pumps.last()).not.toContainText('Demi-tour');
 await expect(pumps).toHaveText([/Autonomie insuffisante/,/Autonomie insuffisante/]);
 await expect(page.locator('#guidanceFuelApply')).toBeDisabled();
 await openTraces(page);await traceMode(page,'A').click();
 await openAccess(page);await phase(page,'after').click();
 await expect(cues(page).locator('h5')).toHaveText(['A · Prévue']);
 await expect(page.locator('#guidanceFuelRangeConsent')).not.toBeChecked();
 await expect(page.locator('#guidanceFuelApply')).toBeDisabled();
 await page.locator('#guidanceFuelRange').fill('10');
 await expect(page.locator('#fuelComparePanel')).toBeHidden();
 await expect(pumps).toHaveCount(0);
 await expect(page.locator('#fuelTraceSvg path')).toHaveCount(0);
 await expect(cues(page)).toBeEmpty();
 expect(h.calls).toHaveLength(h.n+1);expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
});

const traceMode=(p,key)=>p.locator('#fuelTraceModes [data-trace="'+key+'"]');
const openTraces=async p=>{
 await p.locator('#fuelTrace>summary').click();
 await expect(p.locator('#fuelTraceSvg [data-route]')).not.toHaveCount(0);
};
async function traceShot(page,info,name){
 await page.locator('#fuelTrace').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 await page.screenshot({path:info.outputPath(name+'.png'),animations:'disabled'});
}
test('tracés des stations • superposition, accès, zoom, lecture et retour sans relancer le GPS',async({page},info)=>{
 const h=await comparison(page),prices=h.reads;
 await toggle(page);
 const root=page.locator('#fuelTraceSvg'),reference=page.locator('#fuelRouteDrawing');
 const baseline=await reference.innerHTML();
 await openTraces(page);
 await expect(root.locator('[data-route]')).toHaveCount(2);
 await expect(root.locator('[data-access]')).toHaveText(['A','B']);
 await expect(root.locator('[data-common]')).toHaveCount(1);
 await expect(page.locator('#fuelTraceCommon')).toBeVisible();
 await traceShot(page,info,'ensemble');
 await checkOverflow(page);await checkAccessibility(page,info,'traces');
 const a=await root.locator('[data-route=A]').getAttribute('d');
 await page.locator('#fuelTraceZoom').click();
 await expect(root.locator('[data-route=A]')).not.toHaveAttribute('d',a);
 await traceShot(page,info,'acces-deux');
 await page.locator('#fuelTraceText>summary').click();
 await expect(page.locator('#fuelTraceDescription')).toContainText('Ancienne station');
 await expect(page.locator('#fuelTraceDescription')).toContainText('Station B');
 for(const key of ['A','B']){
  await traceMode(page,key).focus();await page.keyboard.press('Space');
  await expect(traceMode(page,key)).toHaveAttribute('aria-pressed','true');
  await expect(root.locator('[data-access]')).toHaveText([key]);
  await expect(root.locator('[data-route]')).toHaveCount(1);
  await expect(root.locator('[data-common]')).toHaveCount(0);
  await expect(page.locator('#fuelTraceDescription p')).toHaveCount(1);
 }
 await traceMode(page,'both').click();await page.locator('#fuelTraceZoom').click();
 await expect(root.locator('[data-route=A]')).toHaveAttribute('d',a);
 expect(await reference.innerHTML()).toBe(baseline);
 await toggle(page);
 await expect(root.locator('path')).toHaveCount(0);
 await expect(page.locator('#fuelTraceDescription')).toBeEmpty();
 await page.locator('#guidanceFuelClose').click();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Ancienne station');
 expect(h.calls).toHaveLength(h.n);expect(h.reads).toBe(prices);
 expect(await page.evaluate(()=>loc.gets)).toBe(1);expect(await watches(page)).toBe(1);
 expect(h.errors).toEqual([]);
});
test('tracés des stations • accès routier commun, deux sites distincts, position périmée',async({page},info)=>{
 const h=await comparison(page,{point:moved,coincident:true});
 await toggle(page);
 await expect(status(page)).toContainText('En changeant');
 const calls=h.calls.length,root=page.locator('#fuelTraceSvg');
 await openTraces(page);
 await expect(root.locator('[data-site]')).toHaveCount(2);
 await expect(root.locator('[data-access]')).toHaveText(['A','B']);
 const centers=await root.locator('[data-access]').evaluateAll(nodes=>nodes.map(n=>['x','y'].map(k=>Number(n.getAttribute(k)))));
 const [[ax,ay],[bx,by]]=centers;
 expect(Math.hypot(ax-bx,ay-by)).toBeGreaterThan(50);
 await expect(page.locator('#fuelTraceNote')).toContainText('très proches');
 await traceShot(page,info,'proches');
 await page.locator('#fuelTraceZoom').click();
 await traceShot(page,info,'proches-zoom');
 await summary(page).click();
 await openAccess(page);
 await expect(accessCard(page,'A')).toContainText('83 m à vol d’oiseau');
 await expect(accessCard(page,'B')).toContainText('83 m à vol d’oiseau');
 await review(page).click();
 await expect(decision(page)).toContainText('83 m de la station');
 await page.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));
 await expect(decision(page)).toBeHidden();
 await expect(page.locator('#fuelDecisionAlerts')).toBeEmpty();
 await expect(budget(page)).toBeHidden();
 await expect(costs(page)).toHaveCount(0);
 await expect(page.locator('#fuelTrace')).toBeHidden();
 await expect(cues(page)).toBeEmpty();
 await expect(root.locator('path')).toHaveCount(0);
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 expect(h.calls).toHaveLength(calls);expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
});
test('tracés des stations • changer la proposition efface le parcours précédent',async({page})=>{
 const h=await comparison(page,{extra:true});
 await toggle(page);await openTraces(page);
 const root=page.locator('#fuelTraceSvg'),description=page.locator('#fuelTraceDescription');
 const before=await root.locator('[data-route=B]').getAttribute('d');
 await openAccess(page);
 await phase(page,'after').click();
 await expect(accessCard(page,'B')).toContainText('Station B');
 await review(page).click();
 await page.locator('[data-guidance-station=C]').click();
 await expect(decision(page)).toBeHidden();
 await expect(page.locator('#fuelDecisionAddress')).toBeEmpty();
 await expect(page.locator('#fuelTrace')).toBeHidden();
 await expect(cues(page)).toBeEmpty();
 await expect(description).toBeEmpty();
 await expect(costs(page)).toHaveCount(0);
 await expect(root.locator('path')).toHaveCount(0);
 await toggle(page);await openTraces(page);
 await expect(description).toContainText('Station C');
 await openAccess(page);
 await expect(phase(page,'before')).toHaveAttribute('aria-pressed','true');
 await expect(accessCard(page,'B')).toContainText('Station C');
 await summary(page).click();
 await expect(costs(page).last()).toContainText('1,620 €/L');
 await expect(costs(page).last()).not.toContainText('1,700 €/L');
 await expect(cues(page)).not.toContainText('Station B');
 await expect(description).not.toContainText('Station B');
 await expect(root.locator('[data-route=B]')).not.toHaveAttribute('d',before);
 expect(h.calls).toHaveLength(h.n);expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
});

const cues=p=>p.locator('#fuelTraceCues');
const accessCard=(p,key)=>cues(p).locator('[data-stop='+key+']');
const phase=(p,key)=>p.locator('#fuelTracePhases [data-phase='+key+']');
async function openAccess(p){
 await p.locator('#fuelTraceAccess>summary').click();
 await expect(cues(p).locator('[data-stop]')).not.toHaveCount(0);
}
async function accessShot(page,info,name){
 await page.locator('#fuelTraceAccess').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 await page.screenshot({path:info.outputPath(name+'.png'),animations:'disabled'});
}
test('manœuvres comparées • demi-tour, sortie numérotée, voie et départ sans perdre le zoom',async({page},info)=>{
 const h=await comparison(page,{point:moved,junctions:true});
 await toggle(page);await expect(status(page)).toContainText('En changeant');
 const calls=h.calls.length,prices=h.reads;
 const quiet=()=>page.evaluate(()=>[gpsTest.spoken.length,gpsTest.wakes.length,loc.gets,JSON.stringify({...localStorage}),navTest.route()]);
 const previous=await quiet();
 await openTraces(page);
 await page.locator('#fuelTraceZoom').click();
 const map=page.locator('#fuelTraceSvg'),zoomed=await map.innerHTML();
 await openAccess(page);
 await expect(page.locator('#fuelAccess')).toBeHidden();
 const a=accessCard(page,'A'),b=accessCard(page,'B');
 await expect(a).toContainText('Ancienne station');
 await expect(a).toContainText('Faire demi-tour');
 await expect(a).not.toContainText(/Sortie 12|Voie de droite|Rue des Pins/);
 await expect(b).toContainText('Station B');
 await expect(b).toContainText('Sortie 12a · D 907 · Vers Centre');
 await expect(b.locator('.fuel-lane-detail')).toContainText('Voie de droite');
 await expect(b).not.toContainText('demi-tour');
 expect((await b.textContent()).split('Rue des Pins')).toHaveLength(2);
 await expect(cues(page)).not.toContainText(/Rue du Four|Route du Sud/);
 await accessShot(page,info,'approche');
 await checkOverflow(page);await checkAccessibility(page,info,'entrees');
 const after=phase(page,'after');
 await after.focus();await page.keyboard.press('Space');
 await expect(after).toBeFocused();await expect(after).toHaveAttribute('aria-pressed','true');
 await expect(a).toContainText('Rue du Four');await expect(a).toContainText('Pont du Lac');
 await expect(b).toContainText('Route du Sud');await expect(b).toContainText('Avenue des Fleurs');
 await expect(cues(page)).not.toContainText(/Sortie 12|Voie de droite|demi-tour/);
 expect(await map.innerHTML()).toBe(zoomed);
 await accessShot(page,info,'depart');
 for(const key of ['A','B']){
  await traceMode(page,key).click();
  await expect(cues(page).locator('[data-stop]')).toHaveCount(1);
  await expect(accessCard(page,key)).toContainText('Départ routier');
  await expect(map.locator('[data-access]')).toHaveText([key]);
  await expect(page.locator('#fuelTraceZoom')).toHaveText('Vue d’ensemble');
 }
 await traceMode(page,'both').click();await phase(page,'before').click();
 await expect(a).toContainText('Faire demi-tour');
 expect(await map.innerHTML()).toBe(zoomed);
 await page.locator('#fuelTrace>summary').click();
 await expect(cues(page)).toBeEmpty();
 await page.locator('#fuelAccess>summary').click();
 await expect(page.locator('#fuelAccessContent')).toContainText('Rue des Pins');
 await expect(page.locator('#fuelAccessContent')).not.toContainText('Chemin des Prés');
 expect(await quiet()).toEqual(previous);expect(h.calls).toHaveLength(calls);expect(h.reads).toBe(prices);
 expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
});

const budget=p=>p.locator('#fuelBudget');
const summary=p=>p.locator('#fuelBudgetResult');
const costs=p=>p.locator('#fuelBudgetValues dd');
async function budgetShot(p,info,name){
 await budget(p).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 await p.screenshot({path:info.outputPath(name+'.png'),animations:'disabled'});
}
test('budget des deux stations • le détour inverse le choix pour cinq litres, sans nouvelle demande',async({page},info)=>{
 const h=await comparison(page,{bPrice:1.798,liters:5,cons:10});
 await toggle(page);
 const count=h.calls.length,reads=h.reads;
 await expect(page.locator('#fuelCompareCost')).toHaveText('−0,01 € pour 5 L · E10');
 await expect(summary(page)).toContainText('0,01 € de plus');
 await expect(summary(page)).toHaveAttribute('data-reversal','');
 await summary(page).focus();await page.keyboard.press('Enter');
 await expect(summary(page)).toBeFocused();
 await expect(page.locator('#fuelBudgetBasis')).toContainText('5 L · E10 · 10 L/100 km');
 await expect(page.locator('#fuelBudgetBasis')).toContainText('Le détour coûte plus');
 const a=costs(page).first(),b=costs(page).last();
 await expect(a).toContainText('1,800 €/L');
 await expect(a).toContainText('Sous-total · 9,00 €');
 await expect(b).toContainText('Détour · 111 m · 11 s');
 await expect(b).toContainText('0,011 L · 0,02 €');
 await expect(b).toContainText('Sous-total · 9,01 €');
 await expect(page.locator('#fuelCompareNote')).toContainText('Péages non chiffrés');
 await budgetShot(page,info,'inversion');
 await review(page).click();
 await expect(decision(page)).toContainText('0,01 € de plus');
 await back(page).click();
 await checkOverflow(page);await checkAccessibility(page,info,'budget-stations');
 await summary(page).press('Space');
 await expect(b).toBeHidden();
 await summary(page).click();
 await page.locator('#guidanceFuelLiters').fill('40');
 await expect(budget(page)).toBeHidden();
 await expect(costs(page)).toHaveCount(0);
 await expect(summary(page)).toBeEmpty();
 await page.locator('#guidanceFuelClose').click();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Ancienne station');
 expect(h.calls).toHaveLength(count);expect(h.reads).toBe(reads);
 expect(await page.evaluate(()=>loc.gets)).toBe(1);expect(await watches(page)).toBe(1);
 expect(h.errors).toEqual([]);
});
test('budget des deux stations • une variante plus rapide ne devient pas un détour gratuit',async({page},info)=>{
 const h=await comparison(page,{point:moved});
 h.control.reply=r=>{
  const data=reply(r.request().url()),route=data.routes[0];
  for(const leg of route.legs){
   for(const step of leg.steps)step.duration/=2;
   leg.duration/=2;
  }
  route.duration/=2;
  return r.fulfill({json:data});
 };
 await toggle(page);
 await expect(status(page)).toContainText('En changeant');
 await expect(summary(page)).toContainText('itinéraire différent');
 await summary(page).click();
 await expect(costs(page).first()).toContainText('Autre trajet');
 await expect(costs(page).first()).toContainText('Détour non isolable');
 await expect(costs(page).first()).not.toContainText(/Sans détour|Sous-total/);
 await expect(costs(page).last()).toContainText('Sous-total');
 await expect(page.locator('#fuelCompareCost')).toContainText('−4,00 €');
 await budgetShot(page,info,'variante');
 await checkOverflow(page);
 await toggle(page);await expect(costs(page)).toHaveCount(0);
 await expect(page.locator('#guidanceFuelApply')).toBeEnabled();
 expect(h.calls).toHaveLength(h.n+1);expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
});

test('choix de la station • clavier, détail, zoom et retour exact sans consentement ni nouveau calcul',async({page},info)=>{
 const h=await comparison(page,{range:0});
 const reads=h.reads;
 if(page.viewportSize().width===360)await page.evaluate(()=>document.documentElement.style.fontSize='150%');
 await toggle(page);
 await openTraces(page);await openAccess(page);
 await phase(page,'after').click();await traceMode(page,'B').click();
 await page.locator('#fuelTraceZoom').click();await summary(page).click();
 const map=page.locator('#fuelTraceSvg'),before=await map.innerHTML();
 const consent=page.locator('#guidanceFuelRangeConsent'),apply=page.locator('#guidanceFuelApply');
 const y=()=>review(page).evaluate(e=>e.getBoundingClientRect().top);
 await review(page).evaluate(e=>{e.focus();e.scrollIntoView({block:'center',behavior:'instant'})});
 const top=await y();
 await page.screenshot({path:info.outputPath('options.png'),animations:'disabled'});
 await page.keyboard.press('Enter');
 await expect(page.locator('#fuelDecisionTitle')).toBeFocused();
 await expect(decision(page)).toContainText('+11 s');
 await expect(decision(page)).toContainText('3,99 € de moins');
 await expect(page.locator('#guidanceFuelRangeWarning')).toContainText('Autonomie insuffisante');
 await expect(decision(page)).not.toContainText('Autonomie insuffisante');
 await expect(consent).not.toBeChecked();await expect(apply).toBeDisabled();
 await page.screenshot({path:info.outputPath('choix.png'),animations:'disabled'});
 await checkOverflow(page);await checkAccessibility(page,info,'choix-station');
 await page.keyboard.press('Tab');await expect(back(page)).toBeFocused();
 await page.keyboard.press('Tab');await page.keyboard.press('Enter');
 await expect(page.locator('#fuelDecisionResume')).toBeFocused();
 await page.keyboard.press('Space');await expect(page.locator('#fuelDecisionTitle')).toBeFocused();
 await back(page).press('Enter');
 await expect(review(page)).toBeFocused();expect(Math.abs(await y()-top)).toBeLessThan(2);
 await expect(budget(page)).toHaveAttribute('open','');
 await expect(phase(page,'after')).toHaveAttribute('aria-pressed','true');
 await expect(traceMode(page,'B')).toHaveAttribute('aria-pressed','true');
 expect(await map.innerHTML()).toBe(before);
 await review(page).press('Enter');await expect(consent).not.toBeChecked();
 await consent.check();await expect(apply).toBeEnabled();
 await back(page).click();await page.locator('#fuelCompareKeep').click();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Ancienne station');
 expect(h.calls).toHaveLength(h.n);expect(h.reads).toBe(reads);
 expect(await page.evaluate(()=>loc.gets)).toBe(1);expect(await watches(page)).toBe(1);
 expect(h.errors).toEqual([]);
});
test('choix de la station • une révision retire les écarts et exige un nouvel accord avant le départ',async({page})=>{
 const h=await comparison(page,{range:0});
 await toggle(page);
 await review(page).click();
 const consent=page.locator('#guidanceFuelRangeConsent'),apply=page.locator('#guidanceFuelApply');
 await consent.check();
 h.control.reply=r=>{
  const data=reply(r.request().url()),via=data.routes[0];
  if(via.legs.length===2){
   via.duration+=120;via.legs[0].duration+=120;via.legs[0].steps[0].duration+=120;
  }
  return r.fulfill({json:data});
 };
 await apply.click();
 await expect(page.locator('#fuelReviewStatus')).toContainText('estimation a changé');
 await expect(page.locator('#fuelRouteRevised')).toBeFocused();
 await expect(decision(page)).toBeHidden();
 await expect(page.locator('#fuelDecisionCost')).toBeEmpty();
 await expect(consent).not.toBeChecked();
 await expect(apply).toBeDisabled();
 await expect(apply).toHaveText('Confirmer le remplacement révisé');
 expect(await watches(page)).toBe(1);
 await consent.check();await apply.click();
 await expect(page.locator('#guidanceTargetName')).toContainText('Station B');
 expect(await watches(page)).toBe(2);expect(await page.evaluate(()=>loc.gets)).toBe(3);
 expect(h.errors).toEqual([]);
});
