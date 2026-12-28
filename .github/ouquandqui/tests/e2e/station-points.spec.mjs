import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,watches} from '../helpers/navigation.mjs';
import {mockDragonRoute} from '../helpers/dragonroute.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44} from '../helpers/reading-layout.mjs';

const group=page=>page.locator('#guidanceFuelMap .fuel-pin-group:not(.fuel-pin-hidden)');
const pins=page=>page.locator('#guidanceFuelMap .station-marker:not(.fuel-pin-hidden)');
const chooser=page=>page.locator('#fuelGroupDialog');
const row=(page,i)=>page.locator('[data-fuel-point="S'+i+'"]');
const pressed=async(page,button)=>{
 await button.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 if(await page.evaluate(()=>navigator.maxTouchPoints>0))await button.tap();else await button.click();
};
async function setup(page,{count=2,spread=.00001}={}){
 const h=await fixture(page,{leaflet:true});
 const rows=Array.from({length:count},(_,i)=>({
  id:'S'+i,adresse:'Aire '+i+' · '+(i===6?'École <b>Nord</b>':'Place publique'),ville:'Test',cp:'38000',
  geom:[45,5.003+i*spread],e10_prix:1.55+i*.01,e10_maj:'2026-09-17T09:00:00Z',e10_rupture_type:null,
  horaires_automate_24_24:'Oui',services_service:['Toilettes']
 }));
 h.fuelCalls=0;
 await page.route('https://data.economie.gouv.fr/**',r=>{h.fuelCalls++;return r.fulfill({json:{total_count:rows.length,results:rows}})});
 await page.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;ok({coords:{longitude,latitude,accuracy:5},timestamp:Date.now()})};
 },start);
 await begin(page);await fix(page,start);
 await page.locator('#guidanceFuelOpen').click();
 await page.locator('#guidanceFuelSearch').click();
 await expect(page.locator('#guidanceFuelCards article')).toHaveCount(count,{timeout:24000});
 await expect(page.locator('#guidanceFuelSearch')).toBeEnabled();
 await expect(page.locator('#fuelMapNotice')).toHaveAttribute('data-state','missing');
 h.count=h.calls.length;h.beforeFuel=h.fuelCalls;
 return h;
}
async function intact(page,h){
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.calls).toHaveLength(h.count);expect(h.fuelCalls).toBe(h.beforeFuel);
 expect(await page.evaluate(()=>gpsTest.gets)).toBe(1);expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
}
test('repères en pause • toucher chaque station du groupe, examiner, revenir puis fermer',async({page},info)=>{
 const h=await setup(page);
 await expect(pins(page)).toHaveCount(1);await expect(group(page)).toHaveText('×2');
 await expect(group(page)).toHaveAccessibleName(/2 stations proches/);
 await target44(group(page));await pressed(page,group(page));
 await expect(chooser(page)).toBeVisible();
 await expect(page.locator('#fuelGroupTitle')).toBeFocused();
 await expect(row(page,0)).toContainText('1,550 €/L');await expect(row(page,1)).toContainText('1,560 €/L');
 await expect(row(page,0)).toContainText('Compromis');await expect(row(page,0)).toContainText('Pompe');
 await expect(page.locator('#guidanceFuelChoice')).toBeHidden();
 await target44(row(page,0));await target44(page.locator('#fuelGroupClose'));
 await checkOverflow(page);await checkAccessibility(page,info,'stations-groupe');
 await page.screenshot({path:info.outputPath('groupe.png')});
 for(const i of [1,0]){
  await pressed(page,row(page,i));
  await expect(chooser(page)).toBeHidden();
  await expect(page.locator('#guidanceFuelChoiceTitle')).toBeFocused();
  await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('Aire '+i);
  await expect(page.locator('#guidanceFuelApply')).toBeEnabled();
  await page.locator('#guidanceFuelBack').click();
  await expect(row(page,i)).toBeFocused();
 }
 await page.keyboard.press('Escape');
 await expect(chooser(page)).toBeHidden();await expect(group(page)).toBeFocused();
 await group(page).press('Space');await expect(chooser(page)).toBeVisible();
 await page.locator('#fuelGroupClose').click();await expect(group(page)).toBeFocused();
 await page.locator('#guidanceFuelClose').click();
 await expect(page.locator('#guidanceStart')).toContainText('Reprendre');await intact(page,h);
});
test('un zoom sépare les repères puis les regroupe sans changer les résultats',async({page})=>{
 const h=await setup(page,{spread:.0012});
 await expect(group(page)).toHaveCount(1);
 const zoom=async dir=>{
  await page.locator('#guidanceFuelMap .leaflet-control-zoom-'+dir).click();
  await expect(page.locator('#guidanceFuelMap .leaflet-zoom-anim')).toHaveCount(0);
 };
 await zoom('in');
 await expect(pins(page)).toHaveCount(2);
 await expect(group(page)).toHaveCount(0);
 await pins(page).last().press('Enter');
 await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('Aire 1');
 await page.locator('#guidanceFuelBack').click();await expect(pins(page).last()).toBeFocused();
 await zoom('out');await expect(group(page)).toHaveCount(1);
 await group(page).press('Enter');await expect(row(page,0)).toBeVisible();
 await intact(page,h);
});
test('groupe dense • filtre local accentué, texte agrandi, entrée clavier et retour à la bonne ligne',async({page})=>{
 const h=await setup(page,{count:8,spread:0});await expect(group(page)).toHaveText('×8');
 await enlargeText(page);
 await group(page).press('Enter');
 await expect(page.locator('#fuelGroupRows button')).toHaveCount(8);
 const find=page.locator('#fuelGroupFind');
 await find.fill('aucune ville');
 await expect(page.locator('#fuelGroupCount')).toHaveText('Aucune correspondance');
 await find.fill('ecole');
 await expect(page.locator('#fuelGroupRows button')).toHaveCount(1);
 await expect(row(page,6)).toContainText('École <b>Nord</b>');await expect(row(page,6).locator('b')).toHaveCount(0);
 await readingOverflow(page);
 await row(page,6).press('Enter');
 await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('École');
 await page.locator('#guidanceFuelBack').click();await expect(row(page,6)).toBeFocused();
 await page.keyboard.press('Escape');await intact(page,h);
});
test('groupe ouvert • expiration de la position invalide le menu et ses commandes',async({page})=>{
 const h=await setup(page);await group(page).press('Enter');
 await expect(chooser(page)).toBeVisible();
 await page.clock.setFixedTime(new Date('2026-09-17T10:06:00Z'));
 await expect(chooser(page)).toBeHidden();
 await expect(page.locator('#fuelGroupRows')).toBeEmpty();
 await expect(page.locator('#guidanceFuelMap')).toBeHidden();
 await expect(page.locator('#guidanceFuelStatus')).toContainText('cinq minutes');
 await expect(page.locator('#guidanceFuelChoice')).toBeHidden();await intact(page,h);
});
for(const library of [true,false])test('préparation • trajets et stations sans chevauchement sur '+(library?'la carte':'le schéma'),async({page},info)=>{
 await mockDragonRoute(page);
 if(library)for(const [file,contentType] of [['leaflet.js','application/javascript'],['leaflet.css','text/css']]){
  await page.route('https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/'+file,r=>r.fulfill({path:'node_modules/leaflet/dist/'+file,contentType}));
 }
 await page.goto('/applications/ouquandqui/');
 await page.locator('#goBtn').click();await expect(page.locator('#status')).toContainText('Trajet prêt');
 await page.locator('#stationsBtn').click();await expect(page.locator('#fuelStatus')).toContainText('stations comparées');
 await page.locator('#mapArea').evaluate(e=>e.scrollIntoView({block:'start'}));
 const labels=page.locator(library?'#map .route-variant-marker':'#map .svg-route-variant');
 await expect(labels).toHaveCount(2);
 const overlaps=()=>labels.evaluateAll(els=>{
  const others=[...document.querySelectorAll('#map [data-station-point]:not(.station-cluster-member)')];
  return els.some((el,i)=>{
   const a=el.getBoundingClientRect();
   return [...others,...els.slice(i+1)].some(p=>{
    const b=p.getBoundingClientRect();return b.width&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
   });
  });
 });
 await expect.poll(overlaps).toBe(false);await target44(labels.last());
 await page.screenshot({path:info.outputPath('trajets-stations.png')});
 await pressed(page,labels.last());await expect(page.locator('#routeChoiceDialog')).toBeVisible();
 await expect(page.locator('#routeChoiceMetrics')).toContainText('Proposition T2');
 await page.locator('#routeChoiceCancel').click();await expect(labels.last()).toBeFocused();
 await expect(page.locator('#mapStationCount')).toHaveText('2');
 await expect.poll(overlaps).toBe(false);
});
test('la confirmation seule relance le suivi, la préparation reste intacte',async({page})=>{
 const h=await setup(page);
 await group(page).press('Enter');
 await row(page,1).press('Space');
 await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('Aire 1');
 await intact(page,h);
 await page.locator('#guidanceFuelApply').click();
 await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await expect(chooser(page)).toBeHidden();expect(await watches(page)).toBe(2);
 await fix(page,start);
 await expect(page.locator('#guidanceSummary')).toContainText('station ajoutée');
 await expect(page.locator('#guidanceStatus')).toContainText('Position suivie');
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
});
test('les anciens points disparaissent au changement de filtre sans relancer de recherche',async({page})=>{
 const h=await setup(page);
 await group(page).press('Enter');await page.keyboard.press('Escape');
 await page.locator('#guidanceFuelFilters > summary').click();
 await page.locator('#guidanceFuelMaxKm').fill('2');
 await expect(page.locator('#guidanceFuelMap')).toBeHidden();
 await expect(page.locator('#guidanceFuelMap [data-fuel-pin]')).toHaveCount(0);
 await expect(page.locator('#guidanceFuelCards article')).toHaveCount(0);
 await expect(page.locator('#guidanceFuelStatus')).toContainText('Critères modifiés');
 await expect(page.locator('#fuelGroupRows')).toBeEmpty();await intact(page,h);
});
