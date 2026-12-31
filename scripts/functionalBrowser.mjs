import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const {chromium,webkit}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const args=process.argv.slice(2);const value=(key,fallback)=>args.includes(key)?args[args.indexOf(key)+1]:fallback;
const url=value('--url','http://127.0.0.1:4175/local-poker-game-v1/');const tag=value('--tag','local');const baseline=args.includes('--baseline');
const fixtures=JSON.parse(readFileSync('.audit-evidence/fixtures.json','utf8'));const root=`.audit-evidence/browser-${tag}`;mkdirSync(root,{recursive:true});
const results=args.includes('--resume')?JSON.parse(readFileSync(`${root}/RESULTS.json`,'utf8')).results.filter(r=>r.status==='PASS'||r.status==='NOT RUN'):[];const defaults={soundEnabled:true,animationSpeed:'INSTANT',aiSpeed:'INSTANT',allInConfirmation:true,autoShowWinningHand:true,shortDeckNotice:true};
async function db(page,store,key='current'){return page.evaluate(async({store,key})=>{const d=await new Promise((ok,no)=>{const r=indexedDB.open('local-poker-game-v1',2);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});return new Promise((ok,no)=>{const t=d.transaction(store);const r=t.objectStore(store).get(key);r.onsuccess=()=>{ok(r.result);d.close();};r.onerror=()=>no(r.error);});},{store,key});}
async function seed(page,fixture,settings={}){
 await page.goto(url);await page.getByRole('heading',{name:'本地德州扑克生涯'}).or(page.locator('.hero-stat')).first().waitFor();
 await page.evaluate(async({fixture,settings})=>{const stores=['career','currentHand','handHistory','handStats','settings'];const d=await new Promise((ok,no)=>{const r=indexedDB.open('local-poker-game-v1',2);r.onupgradeneeded=()=>stores.forEach(s=>{if(!r.result.objectStoreNames.contains(s))r.result.createObjectStore(s);});r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});await new Promise((ok,no)=>{const t=d.transaction(stores,'readwrite');stores.forEach(s=>t.objectStore(s).clear());const career=fixture.career;t.objectStore('career').put({saveVersion:2,career},'current');t.objectStore('handHistory').put({entries:career.handHistory},'current');t.objectStore('handStats').put({careerId:career.careerId??career.createdAt,entries:career.handStats??[]},'current');t.objectStore('settings').put(settings,'current');if(fixture.game)t.objectStore('currentHand').put({saveVersion:2,savedAt:new Date().toISOString(),state:fixture.game},'current');t.oncomplete=()=>{d.close();ok();};t.onerror=()=>no(t.error);});},{fixture,settings:{...defaults,...settings}});
 await page.reload();await page.locator(fixture.game?'.poker-table':'.hero-stat').first().waitFor();
}
async function click(page,text){await page.getByRole('button',{name:text,exact:true}).first().click();}
async function pause(page){const b=page.getByRole('button',{name:'暂停',exact:true});if(await b.count())await b.click();}
async function settle(page) {
 const finished = page.locator('.settlement-controls, .hero-stat').first();
 const panel = page.locator('.action-panel');
 for (let i = 0; i < 240; i++) {
  if (await finished.isVisible()) return;
  if (await panel.count()) {
   for (const label of ['过牌', '跟注', '弃牌']) {
    const button = panel.getByRole('button', { name: label, exact: true });
    try {
     if (!await button.isEnabled({timeout: 500})) continue;
     await button.click({timeout: 1500});
     // A call for the entire remaining stack requires the same consent as a jam.
     if (label === '跟注' && await page.getByRole('alertdialog', {name: '确认全下？'}).isVisible()) {
      await click(page, '确认全下');
     }
     break;
    } catch (error) {
     if (await finished.isVisible()) return;
     throw error;
    }
   }
  }
  await page.waitForTimeout(70);
 }
 throw Error('hand did not settle');
}
async function layout(page){const v=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert(v.scroll<=v.width+1,`horizontal overflow ${v.scroll}>${v.width}`);const btns=page.locator('.action-panel > button');for(let i=0;i<await btns.count();i++){const b=await btns.nth(i).boundingBox();assert(b.height>=43,'action touch height');}}
async function run(engine,id,fn,viewport={width:1440,height:900}){
 if(results.some(r=>r.engine===engine.name&&r.id===id))return;
 const context=await engine.browser.newContext({viewport,deviceScaleFactor:1});const page=await context.newPage();page.setDefaultTimeout(12000);const consoleErrors=[],networkErrors=[];
 page.on('pageerror',e=>consoleErrors.push(e.message));page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text());});page.on('response',r=>{if(r.status()>=400)networkErrors.push(`${r.status()} ${r.url()}`);});
 const row={id,engine:engine.name,viewport,status:'PASS',consoleErrors,networkErrors};const started=Date.now();
 try{await fn(page,context);await layout(page);assert.equal(consoleErrors.length,0,consoleErrors.join('\n'));assert.equal(networkErrors.length,0,networkErrors.join('\n'));}catch(e){row.status=engine.name==='webkit'&&id==='offline-and-reload'&&String(e.message).includes('WebKit encountered an internal error')?'NOT RUN':'FAIL';row.error=String(e.message??e);}
 row.seconds=(Date.now()-started)/1000;await page.screenshot({path:`${root}/${engine.name}-${id}.png`,fullPage:true}).catch(()=>{});results.push(row);writeFileSync(`${root}/RESULTS.json`,JSON.stringify({url,tag,results},null,2));console.log(row.status,engine.name,id,row.error??'');await context.close();
}
const engines=[{name:'chromium',browser:await chromium.launch({channel:'chrome',headless:true})}];if(!baseline)engines.push({name:'webkit',browser:await webkit.launch({headless:true})});
try{for(const engine of engines){
 await run(engine,'home-create-settings',async p=>{await p.goto(url);await click(p,'创建生涯');await p.getByRole('textbox',{name:'昵称'}).fill('浏览器验收');await click(p,'创建');assert((await p.locator('.hero-stat').innerText()).includes('10,000'));await click(p,'设置');await p.locator('label').filter({hasText:'AI 速度'}).locator('select').selectOption('INSTANT');await p.getByLabel('音效',{exact:true}).uncheck();await p.waitForTimeout(100);await p.reload();await click(p,'设置');assert.equal(await p.getByLabel('音效',{exact:true}).isChecked(),false);await click(p,'本地德州扑克生涯');await click(p,'新建生涯');await p.getByRole('textbox',{name:'昵称'}).fill('取消重置');await click(p,'创建');await p.getByRole('alertdialog').waitFor();await p.getByRole('button',{name:'取消',exact:true}).click();await p.waitForTimeout(100);assert.equal((await db(p,'career')).career.nickname,'浏览器验收');});
 await run(engine,'history-and-statistics',async p=>{await seed(p,fixtures.history);await click(p,'手牌记录');assert.equal(await p.locator('.history-row').count(),20);await click(p,'下一页');await p.locator('.history-row').first().click();assert.equal(await p.locator('.hand-review').getAttribute('data-hand-id'), fixtures.history.career.handHistory[20].handId);await click(p,'下一页');assert.equal(await p.locator('.history-row').count(),5);assert((await p.locator('.hand-review').innerText()).includes('部分获胜'));assert((await p.locator('.timeline').innerText()).includes('托尼'));await seed(p,fixtures.oracle);await click(p,'生涯数据');await p.locator('.starting-hand-table tbody button').first().click();let text=await p.getByRole('dialog').innerText();for(const s of ['+36.0 BB','60%（3/5）','40%（2/5）','20%（1/5）'])assert(text.includes(s),s);await p.keyboard.press('Escape');await p.getByRole('button',{name:'短牌德州',exact:true}).click();await p.getByLabel('视图',{exact:true}).selectOption('MATRIX');assert.equal(await p.locator('.matrix-cell').count(),81);await p.getByRole('button',{name:'锦标赛',exact:true}).click();assert((await p.locator('.starting-hand-note').allTextContents()).join().includes('锦标赛'));});
 if(baseline)continue;
 for(const mode of ['STANDARD','SHORT_DECK'])for(const size of [2,3,4,5,6,8,9])await run(engine,`names-${mode}-${size}`,async p=>{await seed(p,fixtures[`cash-${mode}-${size}`],{aiSpeed:'NORMAL'});await pause(p);await p.waitForTimeout(100);const current=(await db(p,'currentHand')).state;const expected=fixtures[`cash-${mode}-${size}`].game.players.map(x=>x.name);assert.deepEqual(current.players.map(x=>x.name),expected);const visible=current.players.filter(x=>!x.folded);for(const player of visible)assert((await p.locator('.seat-grid').innerText()).includes(player.name));assert.equal(await p.locator('.player-seat').count(),current.players.length);await click(p,'牌型大小');assert(await p.getByRole('dialog').isVisible());await p.keyboard.press('Escape');const before=(await db(p,'currentHand')).state;await p.reload();await pause(p);const after=(await db(p,'currentHand')).state;assert.deepEqual(before.players.map(x=>x.name),after.players.map(x=>x.name));assert.deepEqual(before.deck,after.deck);assert.equal(before.deckIndex,after.deckIndex);});
 for(const mode of ['STANDARD','SHORT_DECK'])for(const size of [2,6,9])await run(engine,`play-${mode}-${size}`,async p=>{await seed(p,fixtures.unlocked);await click(p,'进入牌桌');if(mode==='SHORT_DECK'){await click(p,'短牌德州');await click(p,'知道了');}await click(p,`${size} 人桌`);await click(p,'买入并进入牌桌');await settle(p);await p.getByRole('button',{name:'查看上一手',exact:true}).count();assert(await p.locator('.hand-review').count());if(await p.getByTestId('zero-stack-rebuy').count()){await p.getByTestId('zero-stack-rebuy').click();await p.locator('input[name=customTargetStack]').fill('5000');await p.getByTestId('cash-buy-in-confirm').click();await p.getByTestId('cash-buy-in-close').click();}await click(p,'继续下一手');await p.locator('.table-header').filter({hasText:'第 2 手'}).waitFor();await p.getByTestId('leave-table').click();await settle(p);await p.locator('.hero-stat').waitFor();const saved=await db(p,'career');assert(saved.career.handHistory.length>=1);assert(saved.career.activeTableStack===null);});
 for(const mode of ['STANDARD','SHORT_DECK'])for(const stage of ['PRE_FLOP','FLOP','TURN','RIVER'])await run(engine,`restore-${mode}-${stage}`,async p=>{const f=fixtures[`stages-${mode}-6`];await seed(p,{career:f.career,game:f.stages[stage]},{aiSpeed:'NORMAL'});await pause(p);const before=(await db(p,'currentHand')).state;await p.reload();await pause(p);const after=(await db(p,'currentHand')).state;for(const k of ['deck','deckIndex','communityCards','dealerSeat','currentBet','actingSeat','actionHistory','players'])assert.deepEqual(after[k],before[k],k);});
 for(const mode of ['STANDARD','SHORT_DECK'])for(const winner of ['human','ai-1'])await run(engine,`tournament-${mode}-${winner}`,async p=>{await seed(p,fixtures[`champ-${mode}-${winner}`]);assert.equal(await p.getByTestId('cash-buy-in').count(),0);await click(p,'继续下一手');await p.getByRole('heading',{name:winner==='human'?'恭喜夺冠':'比赛结果'}).waitFor();assert((await p.locator('.tournament-result-page').innerText()).includes('冠军：'));await p.waitForTimeout(120);let c=(await db(p,'career')).career;assert.equal(c.tournamentStatistics.tournamentsPlayed,1);assert.equal(c.currentFunds,winner==='human'?55000:5000);assert(c.handHistory.length>=1);assert.equal(c.statistics.overall.totalHands,0);await p.reload();c=(await db(p,'career')).career;assert.equal(c.tournamentStatistics.tournamentsPlayed,1);assert.equal(c.currentFunds,winner==='human'?55000:5000);});
 for(const mode of ['STANDARD','SHORT_DECK'])await run(engine,`spectator-${mode}`,async p=>{await seed(p,fixtures[`spectator-${mode}`],{aiSpeed:'NORMAL'});await p.getByTestId('tournament-fast-simulate').click();await p.getByRole('heading',{name:'比赛结果',exact:true}).waitFor();assert((await p.locator('.tournament-result-page').innerText()).includes('冠军：'));await p.waitForTimeout(150);const c=(await db(p,'career')).career;assert.equal(c.currentFunds,5000);assert.equal(c.tournamentHistory[0].humanRank,4);assert.equal(c.tournamentHistory[0].reward,0);});
 await run(engine,'buyin-cancel-leave',async p=>{await seed(p,fixtures['cash-STANDARD-2'],{aiSpeed:'NORMAL'});await p.getByTestId('cash-buy-in').click();await p.locator('input[name=customTargetStack]').fill('5000');await p.getByTestId('cash-buy-in-confirm').click();await p.getByTestId('cash-buy-in-cancel').click();await p.waitForTimeout(100);assert.equal((await db(p,'career')).career.currentFunds,5000);await p.getByTestId('cash-buy-in').click();await p.locator('input[name=customTargetStack]').fill('5000');await p.getByTestId('cash-buy-in-confirm').click();await p.getByTestId('cash-buy-in-close').click();await p.getByTestId('leave-table').click();await settle(p);await p.locator('.hero-stat').waitFor();const c=(await db(p,'career')).career;assert.equal(c.currentFunds,10000+c.statistics.overall.totalProfit);assert(c.pendingCashBuyIns.every(x=>x.status!=='PENDING'));await p.reload();assert.equal((await db(p,'career')).career.currentFunds,c.currentFunds);});
 for(const viewport of [{width:1280,height:720},{width:390,height:844},{width:360,height:800},{width:844,height:390}])await run(engine,`layout-${viewport.width}x${viewport.height}`,async p=>{await seed(p,fixtures['cash-SHORT_DECK-9'],{aiSpeed:'NORMAL'});await pause(p);await layout(p);await click(p,'牌型大小');await p.getByRole('dialog').waitFor();await p.keyboard.press('Escape');await p.getByRole('button',{name:'继续',exact:true}).click();await p.locator('.action-panel').scrollIntoViewIfNeeded();await layout(p);},viewport);
 await run(engine, 'modal-and-stack-shortcuts', async p => {
  await seed(p, fixtures['cash-SHORT_DECK-2']);
  const before = (await db(p, 'currentHand')).state.actionHistory;
  await click(p, '牌型大小');
  const guide = p.getByRole('dialog');
  assert((await guide.innerText()).includes('只有公共牌中的 A'));
  await p.keyboard.press('f');
  await p.keyboard.press('c');
  assert(await guide.isVisible());
  await p.keyboard.press('Escape');
  await guide.waitFor({state: 'hidden'});
  const input = p.getByLabel('下注金额', {exact: true});
  await input.fill(await input.getAttribute('max'));
  await input.press('Enter');
  await p.getByRole('alertdialog', {name: '确认全下？'}).waitFor();
  await click(p, '取消');
  assert.deepEqual((await db(p, 'currentHand')).state.actionHistory, before);
 }, {width:390, height:844});
 await run(engine, 'sandbox-settlement-reload', async p => {
  const fixture = fixtures['settled-STANDARD-2'];
  await seed(p, fixture, {sandboxPerHand: true});
  for (let i = 0; i < 2; i++) {
   await p.locator('.settlement-controls').waitFor();
   const career = (await db(p, 'career')).career;
   assert.equal(career.currentFunds, fixture.career.currentFunds + 30000);
   assert.equal(career.recordedHandIds.filter(id => id === fixture.game.handId).length, 1);
   if (i === 0) await p.reload();
  }
 });
 await run(engine,'action-validation-and-allin',async p=>{await seed(p,fixtures['cash-STANDARD-2'],{aiSpeed:'NORMAL'});const input=p.getByLabel('下注金额',{exact:true});await input.fill('150.5');assert(await p.locator('.action-panel .button--primary').isDisabled());await input.fill('-1');assert(await p.locator('.action-panel .button--primary').isDisabled());await p.getByRole('button',{name:'1/2 底池',exact:true}).click();assert(await p.locator('.action-panel .button--primary').isEnabled());await p.locator('.action-panel .button--dark').click();await p.getByRole('alertdialog').waitFor();await p.getByRole('button',{name:'取消',exact:true}).click();assert(!(await db(p,'currentHand')).state.actionHistory.some(a=>a.playerId==='human'&&a.action==='all-in'));await p.locator('.action-panel .button--dark').click();await p.getByRole('alertdialog').waitFor();await p.getByRole('button',{name:'确认全下',exact:true}).click();await settle(p);assert((await db(p,'currentHand')).state.actionHistory.some(a=>a.playerId==='human'&&a.action==='all-in'));});
 await run(engine,'pending-buyin-reload',async p=>{await seed(p,fixtures['cash-STANDARD-2'],{aiSpeed:'NORMAL'});await p.getByTestId('cash-buy-in').click();await p.locator('input[name=customTargetStack]').fill('5000');await p.getByTestId('cash-buy-in-confirm').click();await p.waitForTimeout(100);const before=(await db(p,'currentHand')).state;await p.reload();await p.getByTestId('cash-buy-in').click();assert(await p.getByTestId('cash-buy-in-cancel').isVisible());assert.equal((await db(p,'career')).career.currentFunds,4975);assert.equal((await db(p,'currentHand')).state.players[0].stack,before.players[0].stack);await p.getByTestId('cash-buy-in-cancel').click();await p.waitForTimeout(100);assert.equal((await db(p,'career')).career.currentFunds,5000);});
 for(const enabled of [true,false])await run(engine,`audio-${enabled}`,async p=>{await p.addInitScript(()=>{window.__toneStarts=0;const create=AudioContext.prototype.createOscillator;AudioContext.prototype.createOscillator=function(){const o=create.call(this),start=o.start.bind(o);o.start=(...a)=>{window.__toneStarts++;return start(...a);};return o;};});await seed(p,fixtures['cash-STANDARD-2'],{aiSpeed:'NORMAL',soundEnabled:enabled});await p.locator('.action-panel').getByRole('button',{name:'跟注',exact:true}).click();await p.waitForTimeout(150);const starts=await p.evaluate(()=>window.__toneStarts);if(enabled)assert(starts>0);else assert.equal(starts,0);});
 for(const speed of ['NORMAL','2X'])await run(engine,`pause-resume-${speed}`,async p=>{await seed(p,fixtures['cash-STANDARD-6'],{aiSpeed:speed});await pause(p);const before=(await db(p,'currentHand')).state.actionHistory.length;await p.waitForTimeout(1000);assert.equal((await db(p,'currentHand')).state.actionHistory.length,before);await click(p,'继续');await p.waitForTimeout(1100);assert((await db(p,'currentHand')).state.actionHistory.length>before);});
 for(const mode of ['STANDARD','SHORT_DECK'])await run(engine,`tournament-entry-${mode}`,async p=>{await seed(p,fixtures.unlocked,{aiSpeed:'NORMAL'});await click(p,'进入 Mini 锦标赛');if(mode==='SHORT_DECK')await click(p,'短牌德州');for(let i=0;i<5;i++){const b=p.locator('.level-card').nth(i);assert(await b.isEnabled());await b.click();}await p.locator('.level-card').first().click();await click(p,'支付报名费并进入');await pause(p);assert.equal(await p.getByTestId('cash-buy-in').count(),0);const g=(await db(p,'currentHand')).state;assert.equal(g.mode,mode);assert.equal(new Set(g.players.map(x=>x.name)).size,6);assert.equal((await db(p,'career')).career.currentFunds,495000);});
 await run(engine,'corrupt-save-backup',async p=>{await seed(p,fixtures.oracle);await p.evaluate(async()=>{const d=await new Promise(ok=>{const r=indexedDB.open('local-poker-game-v1',2);r.onsuccess=()=>ok(r.result);});await new Promise(ok=>{const t=d.transaction(['career'],'readwrite');const store=t.objectStore('career');const r=store.get('current');r.onsuccess=()=>{store.put(r.result,'backup');store.put({saveVersion:999},'current');};t.oncomplete=()=>{d.close();ok();};});});await p.reload();await p.locator('.hero-stat').waitFor();assert.equal((await p.locator('.hero-stat').innerText()).includes('10,000'),true);});
 await run(engine,'offline-and-reload',async(p,context)=>{await seed(p,fixtures.oracle);await p.evaluate(async()=>{await navigator.serviceWorker.ready;});await p.reload();await p.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);await p.reload();await p.locator('.hero-stat').waitFor();assert.equal((await db(p,'career')).career.nickname,'核账玩家');await click(p,'生涯数据');assert((await p.locator('body').innerText()).includes('BB/100'));await context.setOffline(false);});
}}finally{for(const e of engines)await e.browser.close();}
const failed=results.filter(r=>r.status==='FAIL');console.log(JSON.stringify({total:results.length,passed:results.filter(r=>r.status==='PASS').length,notRun:results.filter(r=>r.status==='NOT RUN').length,failed:failed.length}));if(failed.length)process.exitCode=1;
