import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow} from '../helpers/reading-layout.mjs';

const day='2026-09-17T09:00:00Z';
const stamp=(page,t)=>page.clock.setFixedTime(new Date(Date.parse('2026-09-17T10:00:00Z')+t*1000));
function station(id='101',lon=5.001){
 return {id,adresse:'Aire '+id,cp:'38000',ville:'Test',geom:[45,lon],e10_prix:1.75,e10_maj:day,
  e85_prix:.876,e85_maj:'2026-09-17T08:30:00Z',gazole_prix:1.653,gazole_maj:'2026-09-13T23:00:00Z',
  sp98_prix:1.943,sp98_maj:'2026-08-03T08:00:00Z',gplc_prix:.922,gplc_maj:null,
  sp95_prix:1.789,sp95_rupture_type:'temporaire',sp95_rupture_debut:'2026-09-17T08:05:00Z',
  horaires_automate_24_24:'Oui',services_service:['Toilettes','Station de gonflage'],
  horaires:JSON.stringify({'@automate-24-24':'1',jour:[{'@nom':'Jeudi','@id':'4',horaire:{'@ouverture':'08:00','@fermeture':'18:00'}}]})};
}
const card=(p,id='101')=>p.locator('#guidanceFuelCards [data-guidance-info="'+id+'"]');
const select=(p,id='101')=>p.locator('[data-guidance-station="'+id+'"]').click();
const review=p=>p.locator('#guidanceFuelChoiceBody');
const line=(root,fuel)=>root.locator('[data-fuel-line="'+fuel+'"]');
const open=root=>root.locator('summary').click();
const search=p=>p.locator('#guidanceFuelSearch').click();
const apply=p=>p.locator('#guidanceFuelApply').click();
async function setup(p,rows=[station()],fuel='E10'){
 const h=await fixture(p,{leaflet:true});h.rows=rows;h.queries=[];
 await p.route('https://data.economie.gouv.fr/**',r=>{
  h.queries.push(new URL(r.request().url()).searchParams);
  return r.fulfill({json:{total_count:h.rows.length,results:h.rows}});
 });
 await p.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;ok({coords:{longitude,latitude,accuracy:5},timestamp:Date.now()})};
 },start);
 await begin(p);await fix(p,start);
 await p.locator('#guidanceFuelOpen').click();
 if(fuel!=='E10'){
  await p.locator('#guidanceFuelSettings summary').click();await p.locator('#guidanceFuelType').selectOption(fuel);
 }
 await search(p);
 await expect(p.locator('#guidanceFuelSearch')).toBeEnabled({timeout:18000});
 await expect(p.locator('[data-guidance-station]').first()).toBeEnabled();
 h.reads=async()=>[h.queries.length,h.calls.length,await p.evaluate(()=>gpsTest.gets),await watches(p)];
 h.initial=await h.reads();
 return h;
}
async function shot(page,info,loc,name){
 await loc.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 await info.attach(name,{body:await page.screenshot(),contentType:'image/png'});
}
test('prix • six carburants datés et ruptures, sans requête à l’ouverture',async({page},info)=>{
 const h=await setup(page);
 expect(h.queries.length).toBeGreaterThan(0);
 for(const q of h.queries){
  expect(q.get('where')).toContain('e10_prix is not null');
  expect(q.get('where')).not.toContain('e85_prix');
  for(const name of ['e10_prix','gazole_maj','sp95_rupture_type','sp95_rupture_debut','e85_prix','sp98_prix','gplc_maj','carburants_indisponibles'])
   expect(q.get('select').split(',')).toContain(name);
 }
 const c=card(page);
 await expect(c.locator('.station-quotes')).toBeHidden();await open(c);
 await expect(line(c,'E10')).toContainText('choisi');
 await expect(line(c,'E85')).toContainText('0,876 €/L');
 await expect(line(c,'E85')).toContainText('17/09/2026 10:30');
 await expect(line(c,'Gazole')).toContainText('plus de 48 h');
 await expect(line(c,'SP98')).toContainText('plus de 7 jours');
 await expect(line(c,'GPLc')).toContainText('Date absente');
 await expect(line(c,'SP95')).toContainText('Rupture temporaire déclarée depuis le 17/09/2026 10:05');
 await expect(line(c,'SP95')).not.toContainText('1,789');
 await expect(c).toContainText('Données reçues le 17/09/2026 12:00');
 await shot(page,info,c.locator('.station-quotes'),'prix');
 await checkAccessibility(page,info,'prix-releves');await checkOverflow(page);
 await select(page);await open(review(page));await expect(line(review(page),'E85')).toContainText('0,876 €/L');
 await enlargeText(page);await readingOverflow(page);
 await shot(page,info,line(review(page),'Gazole'),'lecture');
 expect(await h.reads()).toEqual(h.initial);expect(h.errors).toEqual([]);
});
test('prix • automate, boutique et guichet distincts, horaires contradictoires signalés',async({page},info)=>{
 const h=await setup(page,[station(),{...station('202',5.002),horaires_automate_24_24:'Non'}]);
 const c=card(page);await open(c);
 await expect(c).toContainText('Jeudi : 08:00 – 18:00');
 await expect(c).toContainText('Automate 24 h/24 · Oui');
 await expect(c).toContainText('Boutique · horaires non renseignés');
 await expect(c).toContainText('Toilettes');
 await shot(page,info,c.getByText('Horaires déclarés du guichet',{exact:true}),'horaires');
 const other=card(page,'202');await open(other);
 await expect(other).toContainText('Indications contradictoires');
 expect(await h.reads()).toEqual(h.initial);
});
test('prix • seul le carburant choisi détermine prix, badges, tri et accès',async({page})=>{
 const h=await setup(page,[station(),{...station('202',5.002),e10_prix:1.62,e85_prix:1.2},
  {...station('303',5.003),carburants_indisponibles:['E10']},{...station('404',5.004),e10_prix:null}]);
 const ids=()=>page.locator('[data-guidance-station]').evaluateAll(els=>els.map(e=>e.dataset.guidanceStation));
 expect(await ids()).toEqual(['101','202']);
 await open(card(page));await page.locator('#fuelOrderKey').selectOption('price');
 expect(await ids()).toEqual(['202','101']);await expect(line(card(page),'E85')).toBeVisible();
 const best=page.locator('#guidanceFuelCards article').first();
 await expect(best.locator('.badges')).toContainText('Pompe');
 await expect(best.locator('.guidance-station-prices')).toContainText('1,620');
 await expect(best.locator('.guidance-station-prices')).toContainText('64,80 €');
 expect(await h.reads()).toEqual(h.initial);
});
test('prix • données partielles, valeurs illisibles et rupture définitive',async({page})=>{
 const h=await setup(page,[{...station(),e85_maj:null,e85_prix:null,sp95_rupture_type:'definitive',gazole_prix:'<i>1</i>',sp98_maj:'2030-01-01T00:00:00Z',
  horaires:null,horaires_automate_24_24:null,services_service:['<img src=absent>']}]);
 const c=card(page);await open(c);
 await expect(c).toContainText('Prix non renseigné · E85');
 await expect(line(c,'Gazole')).toContainText('Prix non vérifiable');
 await expect(line(c,'SP98')).toContainText('Date absente ou non vérifiable');
 await expect(line(c,'SP95')).toContainText('Rupture définitive déclarée');
 await expect(c).toContainText('Automate 24 h/24 · Non renseigné');
 await expect(c.locator('i,img')).toHaveCount(0);await expect(c).not.toContainText('0,000 €/L');
 expect(h.errors).toEqual([]);
});
test('prix • date secondaire vieillissante sans perdre la sélection ni le détail ouvert',async({page})=>{
 const h=await setup(page,[{...station(),e85_maj:'2026-09-10T10:00:05Z'}]);
 await select(page);const r=review(page);await open(r);
 await expect(line(r,'E85')).toHaveAttribute('data-quote','warning');
 await stamp(page,6);await expect(line(r,'E85')).toHaveAttribute('data-quote','old');
 await expect(line(r,'E85')).toBeVisible();await expect(page.locator('#guidanceFuelApply')).toBeEnabled();
 await stamp(page,301);await expect(r.locator('.station-quotes')).toContainText('Comparaison à actualiser');
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 expect(await h.reads()).toEqual(h.initial);
});
test('prix • remplacement au E85 et modification des prix sans mélange entre les deux stations',async({page})=>{
 const h=await setup(page,[station(),{...station('202',5.002),e85_prix:.917}],'E85');
 await select(page);await open(review(page));await expect(line(review(page),'E85')).toContainText('choisi');
 await apply(page);await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await fix(page,start,{seconds:2});await page.locator('#guidancePause').click();
 await page.locator('#guidanceFuelOpen').click();await expect(page.locator('#fuelReplaceMode')).toHaveAttribute('aria-pressed','true');
 h.rows[1].e10_prix=1.899;await search(page);await select(page,'202');await open(review(page));
 await expect(line(review(page),'E10')).toContainText('1,899 €/L');
 await expect(line(review(page),'E85')).toContainText('0,917 €/L');
 expect(h.queries.every(q=>q.get('where').includes('e85_prix is not null'))).toBe(true);
 await apply(page);await expect(page.locator('#guidanceTargetName')).toContainText('Aire 202');
 expect(h.errors).toEqual([]);
});
test('prix • sauvegarde sans tarifs et actualisation des autres carburants du favori',async({page},info)=>{
 const h=await setup(page);await select(page);await page.locator('#fuelFavorite').click();
 await expect(page.locator('#fuelFavorite')).toHaveAttribute('aria-pressed','true');
 const all=await page.evaluate(()=>JSON.stringify({...localStorage}));
 for(const val of ['0.876','e85_maj','quotes','1.943'])expect(all).not.toContain(val);
 await page.reload();await page.locator('#profileBtn').click();
 h.rows[0].e85_prix=.925;h.rows[0].e10_rupture_type='temporaire';
 await page.locator('[data-favorite-open="101"]').click();
 const saved=page.locator('#stationDetails');
 await expect(line(saved,'E85')).toContainText('0,925 €/L');
 await expect(line(saved,'E10')).toContainText('Rupture temporaire déclarée');
 await expect(saved).not.toContainText('0,876');
 await shot(page,info,saved.locator('.station-quotes'),'favori');
 await checkOverflow(page);expect(h.errors).toEqual([]);
});
test('prix • recherche interrompue, la réponse tardive ne remplace pas le nouveau relevé',async({page})=>{
 const h=await setup(page);
 let release,seen,finished;
 const gate=new Promise(r=>release=r),pending=new Promise(r=>seen=r),done=new Promise(r=>finished=r);
 await page.route('https://data.economie.gouv.fr/**',async r=>{
  seen();await gate;await r.fulfill({json:{total_count:1,results:[{...station(),e85_prix:.355}]}}).catch(()=>{});finished();
 },{times:1});
 await search(page);await pending;await page.locator('#guidanceFuelCancel').click();
 await expect(page.locator('#guidanceFuelSearch')).toBeEnabled();
 await page.locator('#guidanceFuelPreviousTitle').click();
 await expect(page.locator('#guidanceFuelPreviousCards')).toContainText('Aire 101');
 await expect(page.locator('#guidanceFuelPreviousCards [data-guidance-station]')).toHaveCount(0);
 h.rows[0].e85_prix=.926;await search(page);await select(page);
 release();await done;await open(review(page));await expect(line(review(page),'E85')).toContainText('0,926 €/L');
 await expect(review(page)).not.toContainText('0,355');
 expect(h.errors).toEqual([]);
});
