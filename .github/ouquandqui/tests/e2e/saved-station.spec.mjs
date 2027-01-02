import {test,expect} from '@playwright/test';
import {mockDragonRoute} from '../helpers/dragonroute.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable,readingSizes} from '../helpers/reading-layout.mjs';

const key='dragonroute.profile.v4.public';
const priceAt='2026-09-17T09:00:00Z';
const A={id:'101',address:'Adresse mémorisée',city:'Ville Test',lat:45.40,lon:4.87};
const B={id:'202',address:'Autre adresse',city:'Sud',lat:45.51,lon:4.90};
const book=()=>({version:4,activeVehicleId:null,vehicles:[],stations:[A,B],folders:[{id:'p',name:'Dossier personnel'}],
 addresses:[{id:'l',name:'Mon lieu privé',value:'Point du carnet',folderId:'p',stationId:'101',
  place:{label:'Point du carnet',lat:45.39,lon:4.87,source:'dgccrf',resolvedAt:'2026-09-16T08:30:00Z'}}]});
const entry=(s=A,patch={})=>({id:Number(s.id),geom:{lat:s.lat,lon:s.lon},adresse:'Aire '+s.id,ville:'Commune',
 cp:'26000',e10_prix:1.689,e10_maj:priceAt,e85_prix:.912,e85_maj:priceAt,services_service:['Toilettes'],
 horaires_automate_24_24:'Oui',...patch});
const reply=(...rows)=>({results:rows,total_count:rows.length});
const card=p=>p.locator('#stationDialog'),info=p=>p.locator('#stationDetails'),status=p=>p.locator('#stationMessage');
const action=p=>p.locator('#savedStationRefresh'),back=p=>p.locator('#savedStationReturn');
const fav=(p,id='101')=>p.locator('[data-favorite-open="'+id+'"]');
const address=p=>p.locator('[data-address-entry="l"]');
const quote=(p,fuel)=>info(p).locator('[data-fuel-line="'+fuel+'"]');
const stored=p=>p.evaluate(k=>localStorage.getItem(k),key);
const ok=p=>expect(status(p)).toHaveText('Fiche actualisée.');
async function shot(p,t,n){
 await card(p).evaluate(el=>el.scrollTop=0);
 await t.attach('fiche-sauvee-'+n,{body:await p.screenshot(),contentType:'image/png'});
}
async function start(p,opts={}){
 const h={queries:[],errors:[],body:reply(entry()),...opts};
 await p.addInitScript(({key,profile})=>{
  localStorage.setItem(key,JSON.stringify(profile));window.gpsReads=0;
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(){gpsReads++},watchPosition(){gpsReads++}}});
 },{key,profile:opts.profile||book()});
 await mockDragonRoute(p);
 p.on('pageerror',err=>h.errors.push(err.message));
 await p.route('https://data.economie.gouv.fr/**',async r=>{
  const params=new URL(r.request().url()).searchParams;
  if(params.get('where')?.includes('within_distance'))return r.fulfill({json:reply(entry(A,{e10_prix:1.59,geom:[A.lat,A.lon]}))});
  h.queries.push(params);
  if(h.handle)return h.handle(r,params);
  if(h.body===null)return r.abort();
  return r.fulfill({json:h.body});
 });
 await p.goto('/applications/ouquandqui/');
 h.original=await stored(p);expect(h.original).toBeTruthy();
 if(!opts.trip)await p.locator('#profileBtn').click();
 return h;
}
async function intact(p,h){
 expect(await stored(p)).toEqual(h.original);
 expect(await p.evaluate(()=>gpsReads)).toBe(0);
 expect(h.errors).toEqual([]);
}
test('FIC-06 • favori, actualisation sur place et prix du nouveau relevé',async({page:p},t)=>{
 const h=await start(p);await fav(p).click();await ok(p);
 await expect(info(p)).toContainText('Adresse mémorisée');
 await expect(info(p)).toContainText('DGCCRF · Fiche 101');
 await expect(info(p)).toContainText('Données reçues le 17/09/2026 12:00');
 await expect(quote(p,'E10')).toContainText('1,689 €/L');await expect(quote(p,'E10')).toContainText('11:00');
 h.body=reply(entry(A,{e10_prix:1.72}));await action(p).click();await ok(p);
 await expect(quote(p,'E10')).toContainText('1,720 €/L');await expect(info(p)).not.toContainText('1,689');
 await expect(p.locator('#detailChooseBtn')).toBeHidden();await expect(action(p)).toBeFocused();
 expect(h.queries).toHaveLength(2);for(const q of h.queries){
  expect(q.get('where')).toBe('id=101');expect(q.get('limit')).toBe('1');
  expect([...q.keys()].sort()).toEqual(['limit','select','where']);expect(q.get('select')).toContain('e10_rupture_type');
  expect(decodeURIComponent(q.toString())).not.toMatch(/privé|mémorisée|45\.4|4\.87|Dossier/);
 }
 await shot(p,t,'actualisee');await checkOverflow(p);await intact(p,h);
});
test('FIC-05 • un point déplacé garde son adresse, aucune fusion avec la réponse',async({page:p},t)=>{
 const h=await start(p,{body:reply(entry(A,{geom:[45.41,4.87]}))});
 await fav(p).click();await expect(status(p)).toContainText('position officielle diffère');
 await expect(info(p)).toContainText(A.address);await expect(info(p)).not.toContainText('Aire 101');
 await expect(info(p)).not.toContainText('€/L');await expect(info(p)).not.toContainText('Toilettes');
 await shot(p,t,'deplacee');await checkAccessibility(p,t,'favori-deplace');await intact(p,h);
});
test('FIC-05 • carnet et favori distincts même avec une référence identique',async({page:p})=>{
 const h=await start(p);await address(p).click();await expect(status(p)).toContainText('diffère');
 await expect(info(p)).toContainText('Point du carnet');await expect(info(p)).not.toContainText(A.address);
 await expect(p.locator('#stationAddressBtn')).toBeHidden();
 h.body=reply(entry(A,{geom:{coordinates:[4.87,45.39]}}));await action(p).click();await ok(p);
 await expect(quote(p,'E10')).toContainText('1,689');await back(p).click();await expect(address(p)).toBeFocused();
 await fav(p).click();await expect(status(p)).toContainText('diffère');await intact(p,h);
});
test('T23 • échec après une lecture réussie puis rétablissement sans rouvrir le profil',async({page:p},t)=>{
 const h=await start(p);await fav(p).click();await ok(p);
 h.body=null;await action(p).click();await expect(status(p)).toContainText('indisponibles');
 await expect(info(p)).toContainText(A.address);await expect(info(p)).not.toContainText('€/L');
 await expect(info(p)).not.toContainText('Toilettes');await expect(action(p)).toContainText('Réessayer');
 await shot(p,t,'indisponible');h.body=reply(entry(A,{e10_prix:1.62}));await action(p).click();await ok(p);
 await expect(quote(p,'E10')).toContainText('1,620');expect(h.queries).toHaveLength(3);await intact(p,h);
});
test('FIC-08 • une réponse ambiguë, multiple ou mal identifiée ne remplit pas la fiche',async({page:p})=>{
 const h=await start(p,{body:reply(entry(B))});await fav(p).click();
 for(const body of [reply(entry(),entry()),{total_count:2,results:[entry()]},{}]){
  await expect(status(p)).toContainText('incohérente');await expect(info(p)).not.toContainText('€/L');
  h.body=body;await action(p).click();
 }
 await expect(status(p)).toContainText('incohérente');await intact(p,h);
});
test('FIC-06 • position incomplète et station absente sont distinctes',async({page:p})=>{
 const h=await start(p,{body:reply(entry(A,{geom:[null,4.87]}))});await fav(p).click();
 await expect(status(p)).toContainText('non vérifiable');await expect(info(p)).not.toContainText('€/L');
 h.body=reply();await action(p).click();await expect(status(p)).toContainText('Station absente');await intact(p,h);
});
test('FIC-06 • ancien enregistrement sans position et identifiant libre restent locaux',async({page:p})=>{
 const profile=book();delete profile.addresses[0].place;profile.stations[0]={...A,id:'Texte local'};
 const h=await start(p,{profile});await fav(p,'Texte local').click();await expect(status(p)).toContainText('Aucune demande');
 await expect(action(p)).toBeHidden();await back(p).click();await address(p).click();
 await expect(info(p)).toContainText('Point du carnet');await expect(status(p)).toContainText('Aucune demande');
 await expect(p.locator('#favoriteBtn')).toBeDisabled();expect(h.queries).toHaveLength(0);await intact(p,h);
});
test('T14 • une rupture du carburant choisi garde les autres prix sans afficher son ancien prix',async({page:p})=>{
 const h=await start(p,{body:reply(entry(A,{e10_rupture_type:'temporaire',e10_rupture_debut:priceAt}))});await fav(p).click();await ok(p);
 await expect(quote(p,'E10')).toContainText('Rupture temporaire');await expect(quote(p,'E10')).not.toContainText('€/L');
 await expect(quote(p,'E85')).toContainText('0,912');await expect(info(p)).not.toContainText('1,689');await intact(p,h);
});
test('FIC-07 • consultation récente, prix ancien ou date inconnue',async({page:p})=>{
 const h=await start(p,{body:reply(entry(A,{e10_maj:'2026-09-08T09:00:00Z',e85_maj:null}))});await fav(p).click();await ok(p);
 await expect(quote(p,'E10')).toHaveAttribute('data-quote','old');await expect(quote(p,'E85')).toHaveAttribute('data-quote','undated');
 await expect(info(p)).toContainText('Données reçues le 17/09/2026');await intact(p,h);
});
test('FIC-07 • passage des sept jours avec la fiche ouverte, aucun appel en arrière-plan',async({page:p})=>{
 const h=await start(p);await fav(p).click();await ok(p);
 await p.clock.setFixedTime(new Date('2026-09-24T11:00:00Z'));await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(quote(p,'E10')).toHaveAttribute('data-quote','old');expect(h.queries).toHaveLength(1);await intact(p,h);
});
test('FIC-01 • le dossier reste consultable lorsque seul le prix choisi manque',async({page:p})=>{
 const h=await start(p,{body:reply(entry(A,{e10_prix:null,services_service:null}))});await fav(p).click();await ok(p);
 await expect(info(p)).toContainText('E10 · Prix non renseigné');await expect(info(p)).toContainText('Services non renseignés');
 await expect(info(p)).toContainText('Automate 24 h/24');await expect(quote(p,'E85')).toContainText('0,912');await intact(p,h);
});
function pending(){
 let release;const wait=new Promise(resolve=>release=resolve);
 return {release,async handle(r,q){
  if(q.get('where')==='id=101'){await wait;return r.fulfill({json:reply(entry())})}
  return r.fulfill({json:reply(entry(B,{e10_prix:1.802}))});
 }};
}
test('T21 • ouvrir A puis B, réponse retardée de A',async({page:p})=>{
 const gate=pending(),h=await start(p,gate);await fav(p).click();
 await expect.poll(()=>h.queries.length).toBe(1);await expect(info(p)).toHaveAttribute('aria-busy','true');
 await back(p).click();await fav(p,'202').click();await ok(p);gate.release();
 await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 await expect(info(p)).toContainText(B.address);await expect(info(p)).toContainText('1,802');
 await expect(info(p)).not.toContainText('1,689');await intact(p,h);
});
test('FIC-08 • pas de doublon pendant un chargement, fermeture au clavier',async({page:p})=>{
 const gate=pending(),h=await start(p,gate);await fav(p).click();await expect.poll(()=>h.queries.length).toBe(1);
 await expect(action(p)).toHaveAttribute('aria-disabled','true');await action(p).evaluate(el=>el.click());
 await p.keyboard.press('Escape');await expect(card(p)).toBeHidden();gate.release();
 await p.locator('#profileBtn').click();await fav(p,'202').click();await ok(p);
 await expect(info(p)).toContainText(B.address);expect(h.queries).toHaveLength(2);await intact(p,h);
});
test('FIC-09 • un autre carburant invalide la consultation en cours',async({page:p})=>{
 const gate=pending(),h=await start(p,gate);await fav(p).click();await expect.poll(()=>h.queries.length).toBe(1);
 await p.locator('#fuel').evaluate(el=>{el.value='E85';el.dispatchEvent(new Event('change',{bubbles:true}))});
 await expect(card(p)).toBeHidden();gate.release();await p.locator('#profileBtn').click();await fav(p,'202').click();
 await expect(quote(p,'E85')).toContainText('choisi');await expect(quote(p,'E10')).not.toContainText('choisi');await intact(p,h);
});
test('FIC-05 • le bouton favori ne copie ni les tarifs ni une nouvelle adresse',async({page:p})=>{
 const h=await start(p);await fav(p).click();await ok(p);
 const star=p.locator('#favoriteBtn');await star.click();await expect(star).toHaveAttribute('aria-pressed','false');
 await star.click();await expect(star).toHaveAttribute('aria-pressed','true');
 const data=JSON.parse(await stored(p));expect(data.stations.find(s=>s.id==='101')).toEqual(A);
 expect(data.addresses).toEqual(JSON.parse(h.original).addresses);expect(h.queries).toHaveLength(1);expect(h.errors).toEqual([]);
});
test('STA-11 • une fiche personnelle ne remplace jamais la comparaison en cours',async({page:p})=>{
 const h=await start(p,{trip:true});await p.locator('#goBtn').click();await expect(p.locator('#status')).toContainText('Trajet prêt');
 await p.locator('#stationsBtn').click();const compared=p.locator('.result-card[data-station="101"]');
 await expect(compared).toContainText('1,590');const before=await compared.innerText(),budget=await p.locator('#budgetPrice').inputValue();
 await p.locator('#profileBtn').click();await fav(p).click();await ok(p);await expect(info(p)).toContainText('1,689');
 await expect(p.locator('#detailChooseBtn')).toBeHidden();await expect(p.locator('#stationListReveal')).toBeHidden();
 await p.keyboard.press('Escape');expect(await compared.innerText()).toBe(before);await expect(p.locator('#budgetPrice')).toHaveValue(budget);
 await compared.locator('[data-details]').click();await expect(info(p)).toContainText('1,590');
 await expect(action(p)).toBeHidden();await expect(p.locator('#detailChooseBtn')).toBeVisible();await intact(p,h);
});
test('FIC-01 • libellés, services et adresses restent du texte',async({page:p})=>{
 const h=await start(p,{body:reply(entry(A,{adresse:'<img src=x>',services_service:['<button>Test</button>']}))});await fav(p).click();await ok(p);
 await expect(info(p)).toContainText('<img src=x>');await expect(info(p)).toContainText('<button>Test</button>');
 await expect(info(p).locator('img,button')).toHaveCount(0);await intact(p,h);
});
test('FIC-06 • retour au bon favori, grands caractères et orientation',async({page:p},t)=>{
 await p.setViewportSize(readingSizes[t.project.name]);const h=await start(p);
 await fav(p,'101').click();await ok(p);await enlargeText(p);
 for(const button of [action(p),back(p)]){await target44(button);await reachable(button)}
 await readingOverflow(p);await back(p).click();await expect(fav(p)).toBeFocused();await intact(p,h);
});
test('FIC-06 • limite de la source, pas de requête répétée ni de perte de l’adresse',async({page:p})=>{
 const h=await start(p,{handle:r=>r.fulfill({status:429,headers:{'Retry-After':'60'},json:{}})});
 await fav(p).click();await expect(status(p)).toContainText('Limite du service carburants');
 await action(p).click();await expect(status(p)).toContainText('Limite du service carburants');
 await back(p).click();await fav(p,'202').click();await expect(info(p)).toContainText(B.address);
 await expect(status(p)).toContainText('Limite du service carburants');expect(h.queries).toHaveLength(1);
 await intact(p,h);
});
test('FIC-05 • un aller-retour sur une fiche conserve le brouillon du profil',async({page:p})=>{
 const h=await start(p);const draft=p.locator('#addressName');await draft.fill('Halte du soir');
 await fav(p).click();await ok(p);await back(p).click();await expect(draft).toHaveValue('Halte du soir');
 await expect(fav(p)).toBeFocused();await intact(p,h);
});
