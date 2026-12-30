import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,watches,reply,road} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {readingSizes,enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';

const old=[5.003,45],next=[5.004,45.003],other=[5.001,45];
const stamp=(page,t)=>page.clock.setFixedTime(new Date(Date.parse('2026-09-17T10:00:00Z')+t*1000));
function station(id,p){
 const date='2026-09-17T09:00:00Z';
 return {id,adresse:'Station '+id,cp:'38000',ville:'Test',geom:[p[1],p[0]],e10_prix:1.75,e10_maj:date,e85_prix:.88,e85_maj:date,services_service:['Toilettes'],horaires_automate_24_24:'Oui'};
}
const fuel=page=>page.locator('#guidanceFuelOpen').click();
const search=page=>page.locator('#guidanceFuelSearch').click();
const choose=page=>page.locator('[data-guidance-station=B]').click();
const apply=page=>page.locator('#guidanceFuelApply').click();
const close=page=>page.locator('#guidanceFuelClose').click();
const name=page=>page.locator('#guidanceTargetName');
async function setup(page,{ign=false,multi=false,temporary=false,leaflet=false}={}){
 const h=await fixture(page,{ign,leaflet});
 h.records=[station('public',old),station('B',other),station('doublon',old)];h.lookups=0;
 await page.route('https://data.economie.gouv.fr/**',r=>{h.lookups++;return r.fulfill({json:{total_count:h.records.length,results:h.records}})});
 const points=multi?[start,old,next,end]:[start,old,end];
 await page.evaluate(({route,points,temporary,multi})=>{
  if(multi)navTest.multi(route,points);
  else if(!temporary)navTest.station(route,points[1],'Ancienne station');
  window.loc={gets:0,point:points[0]};
  navigator.geolocation.getCurrentPosition=(ok,fail)=>{
   const [longitude,latitude]=loc.point;loc.gets++;
   if(loc.deny)return fail({code:1});
   ok({coords:{longitude,latitude,accuracy:loc.accuracy??5,speed:0},timestamp:Date.now()-(loc.age||0)});
  };
 },{route:road(points,ign?'ign':'osrm'),points,multi,temporary});
 await begin(page);await page.locator('#guidanceVoice').check();await fix(page,start);
 if(!temporary)await page.locator('#guidancePause').click();
 h.count=h.calls.length;return h;
}
async function intact(page,h){
 await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await expect(name(page)).toHaveText('Ancienne station');
 await expect(page.locator('#guidanceStart')).toBeVisible();
 expect(await watches(page)).toBe(1);
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}
test('remplacement GPS • comparer sans l’ancienne station, reprendre et garder la préparation',async({page},info)=>{
 const h=await setup(page,{leaflet:true});
 await fuel(page);
 await expect(page.locator('#fuelReplaceMode')).toHaveAttribute('aria-pressed','true');
 expect(h.calls.length).toBe(h.count);expect(await page.evaluate(()=>loc.gets)).toBe(0);
 await info.attach('remplacement',{body:await page.screenshot(),contentType:'image/png'});
 await checkAccessibility(page,info,'remplacement');await checkOverflow(page,info,'remplacement');
 await search(page);await choose(page);
 await expect(page.locator('#guidanceFuelApply')).toContainText('Remplacer');
 await expect(page.locator('#guidanceFuelChoiceTitle')).toContainText('Ancienne station');
 await expect(page.locator('[data-guidance-station]')).toHaveCount(1);
 expect(await watches(page)).toBe(1);
 await apply(page);
 await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 expect(await watches(page)).toBe(2);expect(await page.evaluate(()=>loc.gets)).toBe(2);
 const paths=h.calls.slice(h.count).map(url=>new URL(url).pathname.split('/').at(-1));
 expect(paths).toEqual(['5,45;5.005,45.005','5,45;5.001,45;5.005,45.005','5,45;5.005,45.005','5,45;5.001,45;5.005,45.005']);
 await expect(name(page)).toContainText('Station B');
 await expect(page.locator('#guidanceSourceChange')).toHaveText('Station remplacée');
 await expect(page.locator('#guidanceTargetUpcoming li')).toHaveCount(1);
 const n=await page.evaluate(()=>gpsTest.spoken.length);
 await fix(page,start,{watch:0,seconds:4});
 expect(await page.evaluate(()=>gpsTest.spoken.length)).toBe(n);
 await fix(page,start,{seconds:5});
 await expect(page.locator('#guidanceInstruction')).toHaveText('Accès à la station');
 expect(await page.evaluate(()=>gpsTest.spoken.at(-1).text)).toContain('80 mètres');
 await page.locator('#guidanceClose').click();await page.locator('#guidanceOpen').click();
 await expect(page.locator('#previewPlaces')).toContainText('Ancienne station');
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
});
test('remplacement GPS • conserver carburant, réserve, services et filtre strict sans recopier l’autonomie',async({page},info)=>{
 const h=await setup(page,{temporary:true});
 const a=station('A',old);
 a.horaires_automate_24_24='Non';a.horaires={jour:[{'@id':'3','@ferme':'1'},{'@id':'4',horaire:{'@ouverture':'08.00','@fermeture':'12.01'}}]};
 h.records=[a];
 await fuel(page);await page.locator('#guidanceFuelSettings summary').click();
 await page.locator('#guidanceFuelType').selectOption('E85');
 await page.locator('#guidanceFuelLiters').fill('37');
 await page.locator('#guidanceFuelMode').selectOption('near');await page.locator('#guidanceFuelNear').fill('12');
 await page.locator('#guidanceFuelFilters summary').click();
 await page.locator('#guidanceFuelOnlyRange').check();
 await page.locator('#guidanceFuelRange').fill('63');await page.locator('#guidanceFuelReserve').fill('18');
 await page.locator('#guidanceFuelMaxKm').fill('3');
 await page.locator('#guidanceFuelOpening').selectOption('compatible');
 await search(page);await expect(page.locator('[data-guidance-station=A]')).toBeVisible();
 await page.locator('[data-guidance-service]').check();await search(page);
 await page.locator('[data-guidance-station=A]').click();await apply(page);
 await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await fix(page,start,{seconds:1});await page.locator('#guidancePause').click();await stamp(page,61);
 await page.locator('#guidanceStart').click();await fix(page,start,{seconds:62});
 await expect(page.locator('#guidanceStationOpening')).toHaveAttribute('data-state','blocked');
 h.records=[a,station('B',other),{...station('C',[5.002,45]),horaires_automate_24_24:'Non'},{...station('D',[5.004,45]),services_service:[]}];
 await fuel(page);
 for(const [suffix,v] of Object.entries({Type:'E85',Liters:'37',Mode:'near',Near:'12',Range:'',Reserve:'18',MaxKm:'3',Opening:'compatible'}))await expect(page.locator('#guidanceFuel'+suffix)).toHaveValue(v);
 await expect(page.locator('#guidanceFuelOnlyRange')).toBeChecked();
 await expect(page.locator('[data-guidance-service]')).toBeChecked();
 const reads=await page.evaluate(()=>loc.gets);
 await search(page);expect(await page.evaluate(()=>loc.gets)).toBe(reads);
 await page.locator('#guidanceFuelRange').fill('50');await search(page);await choose(page);
 await expect(page.locator('[data-guidance-station]')).toHaveCount(1);
 await info.attach('autre-station',{body:await page.screenshot(),contentType:'image/png'});
 await apply(page);await expect(name(page)).toContainText('Station B');
 await fix(page,start,{seconds:64});await expect(page.locator('#guidanceStationOpening')).toHaveAttribute('data-state','compatible');
 expect(h.errors).toEqual([]);
});
test('remplacement GPS • respecter la prochaine étape et les exclusions IGN',async({page})=>{
 const h=await setup(page,{multi:true,ign:true});
 h.records.push(station('apres',[5.005,45.004]),station('suivante',next));
 await fuel(page);await search(page);await choose(page);
 await expect(page.locator('[data-guidance-station]')).toHaveCount(1);
 await apply(page);
 await expect(name(page)).toContainText('Station B');
 await expect(page.locator('#guidanceTargetUpcoming li')).toHaveText(['Station · Point public 2','Destination · Point public 3']);
 const params=h.calls.slice(h.count).map(url=>new URL(url).searchParams);
 expect(params.map(p=>p.get('intermediates'))).toEqual(['5.004,45.003','5.001,45|5.004,45.003','5.004,45.003','5.001,45|5.004,45.003']);
 for(const p of params)expect(p.get('constraints')).toContain('autoroute');
 expect(h.errors).toEqual([]);
});
test('remplacement GPS • ajouter garde l’arrêt, basculer efface les propositions périmées, annuler ne relance rien',async({page},info)=>{
 const h=await setup(page);
 await fuel(page);await search(page);await choose(page);
 await page.locator('#fuelAddMode').click();
 await expect(page.locator('#fuelAddMode')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#guidanceFuelChoice')).toBeHidden();
 await expect(page.locator('[data-guidance-station]')).toHaveCount(0);
 await search(page);await choose(page);
 await expect(page.locator('#guidanceFuelApply')).toContainText('Ajouter');
 expect(h.calls.at(-1)).toContain('5.001,45;5.003,45;5.005,45.005');
 await page.setViewportSize(readingSizes[info.project.name]);await enlargeText(page);
 await reachable(page.locator('#fuelReplaceMode'));await page.keyboard.press('Enter');
 await expect(page.locator('#fuelReplaceMode')).toHaveAttribute('aria-pressed','true');
 await readingOverflow(page);await page.keyboard.press('Escape');
 await intact(page,h);
});
test('remplacement GPS • ne pas adopter après refus, imprécision, déplacement ou échec du suivi',async({page})=>{
 const h=await setup(page);
 await fuel(page);
 for(const patch of [{deny:true},{accuracy:80},{age:500}]){
  await page.evaluate(p=>Object.assign(loc,{deny:false,age:0,accuracy:5},p),patch);
  await search(page);await expect(page.locator('#guidanceFuelStatus')).toContainText('conservés');
  await expect(page.locator('[data-guidance-station]')).toHaveCount(0);
 }
 expect(h.lookups).toBe(0);
 await page.evaluate(()=>loc.age=0);await search(page);await choose(page);
 await page.evaluate(point=>loc.point=point,old);
 await apply(page);await expect(page.locator('#fuelReviewStatus')).toContainText('déplacée');
 await page.evaluate(point=>loc.point=point,start);
 await page.locator('#fuelReviewRefresh').click();await choose(page);
 await page.evaluate(()=>navigator.geolocation.watchPosition=()=>{throw Error('refus simulé')});
 await apply(page);await expect(page.locator('#fuelReviewStatus')).toContainText('indisponible');
 await close(page);await intact(page,h);
});
test('remplacement GPS • recalcul hors délai ou indisponible, une nouvelle recherche reste possible',async({page})=>{
 const h=await setup(page);
 await fuel(page);await search(page);await choose(page);
 h.control.reply=r=>r.fulfill({status:503,body:''});
 await apply(page);await expect(page.locator('#fuelReviewStatus')).toContainText('pause');
 h.control.reply=async r=>{await stamp(page,16);await r.fulfill({json:reply(r.request().url())})};
 await apply(page);await expect(page.locator('#fuelReviewRefresh')).toBeVisible();
 h.control.reply=null;await page.locator('#fuelReviewRefresh').click();await choose(page);
 await close(page);await intact(page,h);
});
test('remplacement GPS • ignorer le calcul après fermeture, changement d’intention ou arrière-plan',async({page})=>{
 const h=await setup(page);
 for(const cause of ['cancel','mode','hidden']){
  h.control.reply=null;await fuel(page);await search(page);await choose(page);
  let done,waiting;
  const started=new Promise(resolve=>waiting=resolve),gate=new Promise(resolve=>done=resolve);
  h.control.reply=async r=>{waiting();await gate;await r.fulfill({json:reply(r.request().url())}).catch(()=>{})};
  await apply(page);await started;
  if(cause==='cancel')await close(page);
  if(cause==='mode'){
   await page.locator('#fuelAddMode').click();
   await expect(page.locator('#guidanceFuelChoice')).toBeHidden();await close(page);
  }
  if(cause==='hidden')await page.evaluate(()=>{
   for(const value of [true,false]){
    Object.defineProperty(document,'hidden',{value,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
   }
  });
  done();await intact(page,h);
 }
});
test('remplacement GPS • aucun résultat compatible, conserver le filtre et l’arrêt initial',async({page})=>{
 const h=await setup(page);
 h.records=[station('public',old),{...station('B',other),horaires_automate_24_24:'Non'}];
 await fuel(page);await page.locator('#guidanceFuelFilters summary').click();
 await page.locator('#guidanceFuelOpening').selectOption('compatible');await search(page);
 await expect(page.locator('#guidanceFuelStatus')).toContainText('Aucune station comparable');
 await expect(page.locator('[data-guidance-station]')).toHaveCount(0);
 await expect(page.locator('#guidanceFuelOpening')).toHaveValue('compatible');
 await close(page);await intact(page,h);
});
