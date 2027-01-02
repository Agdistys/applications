import {test,expect} from '@playwright/test';
import {fixture,begin,open,fix,reply,start,end,watches} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';

const phrases=p=>p.evaluate(()=>gpsTest.spoken.map(v=>v.text));
async function paired(page){
 const route=trace([[0,0],[100,0],[100,50],[250,50]]);
 const steps=route.legs[0].steps;
 steps[1].name='Rue des Lilas';
 steps[2].maneuver.modifier='right';
 steps[2].name='Rue du Port';
 const h=await fixture(page,{routeReply:url=>({...reply(url),routes:[route]})});
 await begin(page);
 await page.locator('#guidanceVoice').check();
 return h;
}

test('destination • nommée une seule fois sans annoncer une arrivée anticipée',async({page})=>{
 const h=await fixture(page);await begin(page);await page.locator('#guidanceVoice').check();
 await fix(page,[end[0],end[1]-.0008]);
 expect(await phrases(page)).toEqual(['Destination dans 90 mètres.']);
 await fix(page,end,{speed:0,seconds:10});
 expect(await phrases(page)).toEqual(['Destination dans 90 mètres.','Destination à proximité.']);
 await expect(page.locator('#guidanceDistance')).toBeEmpty();
 await expect(page.locator('#guidanceInstruction')).toHaveText('Destination à proximité');
 await fix(page,end,{speed:0,seconds:13});
 await expect(page.locator('#guidanceInstruction')).toHaveText('Arrivée');
 expect(await phrases(page)).toHaveLength(2);expect(h.errors).toEqual([]);
});

test('virages successifs • annonce liée, rappel bref puis deuxième voie au bon moment',async({page})=>{
 const h=await paired(page);
 await fix(page,start);
 expect(await phrases(page)).toEqual(['Dans 100 mètres, tournez à gauche, puis à droite 50 mètres plus loin.']);
 await expect(page.locator('#guidanceInstruction')).toHaveText('Tourner à gauche · Rue des Lilas');
 await fix(page,point(40,0),{seconds:4});
 expect(await phrases(page)).toHaveLength(1);
 await fix(page,point(90,0),{seconds:9});
 expect((await phrases(page)).at(-1)).toBe('Tournez à gauche.');
 await fix(page,point(100,12),{seconds:12});
 const spoken=await phrases(page);
 expect(spoken).toHaveLength(3);expect(spoken[2]).toBe('Dans 40 mètres, tournez à droite, rue du Port.');
 await expect(page.locator('#guidanceInstruction')).toContainText('Rue du Port');
 expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
});

test('seuils rapprochés • pas de répétition immédiate ni de file de consignes périmées',async({page})=>{
 await fixture(page);await begin(page);await page.locator('#guidanceVoice').check();
 await fix(page,point(263,0));
 expect(await phrases(page)).toEqual(['Dans 130 mètres, tournez à gauche, rue publique B.']);
 await fix(page,point(283,0),{seconds:2});
 expect(await phrases(page)).toHaveLength(1);
 await fix(page,point(300,0),{seconds:4});
 expect(await phrases(page)).toHaveLength(1);
 await fix(page,point(323,0),{seconds:6});
 expect((await phrases(page)).at(-1)).toBe('Dans 70 mètres, tournez à gauche.');
 await fix(page,point(383,0),{seconds:12});
 expect((await phrases(page)).at(-1)).toBe('Tournez à gauche.');
 await fix(page,point(385,0),{seconds:13});
 expect(await phrases(page)).toHaveLength(3);
});

test('perte de signal, pause et son coupé • pas de suite annoncée hors contexte',async({page})=>{
 await paired(page);await fix(page,start);
 const cancelled=()=>page.evaluate(()=>gpsTest.cancelled);
 const initial=await cancelled();
 await fix(page,point(20,0),{seconds:2,accuracy:85});
 expect(await cancelled()).toBeGreaterThan(initial);
 await expect(page.locator('#guidanceDistance')).toBeEmpty();
 await fix(page,point(30,0),{seconds:3});
 expect(await phrases(page)).toHaveLength(2);
 await page.locator('#guidanceVoice').uncheck();
 await fix(page,point(90,0),{seconds:10});
 await page.locator('#guidancePause').click();
 await fix(page,point(100,17),{seconds:12});
 expect(await phrases(page)).toHaveLength(2);
 await expect(page.locator('#guidanceInstruction')).toHaveText('Guidage en pause');
});

test('essais locaux • quatre exemples à l’arrêt, aucun départ ni demande GPS',async({page},info)=>{
 const h=await fixture(page);await open(page);
 const count=h.calls.length;
 const testVoice=page.locator('#guidanceVoiceTest'),sample=page.locator('#guidanceVoiceSample');
 await expect(sample).toBeVisible();
 await expect(page.locator('.guidance-map-wrap')).toBeHidden();
 for(const [key,expected] of [
  ['turn','Dans deux cents mètres, tournez à droite. Puis continuez tout droit.'],
  ['station','Station-service dans 90 mètres.'],
  ['destination','Destination à proximité.'],
  ['pair','Dans 100 mètres, tournez à gauche, puis à droite 50 mètres plus loin.']
 ]){
  const n=(await phrases(page)).length;
  await sample.selectOption(key);
  expect(await phrases(page)).toHaveLength(n);
  await testVoice.click();
  expect((await phrases(page)).at(-1)).toBe(expected);
 }
 await expect(page.locator('#guidanceVoice')).not.toBeChecked();
 expect(await watches(page)).toBe(0);
 expect(await page.evaluate(()=>gpsTest.spoken.every(s=>s.local))).toBe(true);
 expect(await page.evaluate(()=>JSON.stringify({...localStorage}))).toBe(h.before.storage);
 expect(h.calls).toHaveLength(count);expect(h.errors).toEqual([]);
 await checkOverflow(page);await checkAccessibility(page,info,'essai-voix');
 await page.screenshot({path:info.outputPath('exemples.png')});
});

test('exemples • sans voix locale, aucun envoi à une voix distante',async({page})=>{
 await fixture(page);
 await page.evaluate(()=>speechSynthesis.getVoices=()=>[{name:'En ligne',localService:false,lang:'fr-FR'}]);
 await open(page);
 await expect(page.locator('#guidanceVoiceSample')).toBeDisabled();
 await expect(page.locator('#guidanceVoiceTest')).toBeDisabled();
 await beginAfterSettings(page);
 await fix(page,start);
 await expect(page.locator('#guidanceInstruction')).toContainText('Rue publique B');
 expect(await phrases(page)).toEqual([]);
});

async function beginAfterSettings(page){
 await page.locator('#guidanceStart').click();
 await expect.poll(()=>watches(page)).toBe(1);
}
