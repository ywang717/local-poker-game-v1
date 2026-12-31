import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import assert from 'node:assert/strict';
const {webkit,chromium}=await import(process.env.PLAYWRIGHT_MODULE);
for (const engine of [webkit,chromium]){
 const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname.replace(/^\/local-poker-game-v1\//,'');
 try{
 if (path.includes('..')) throw Error();
 const file=path||'index.html',data=await readFile('dist/'+file);
 res.writeHead(200,{'Content-Type':{'.js':'application/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.webmanifest':'application/manifest+json'}[extname(file)]||'text/plain','Cache-Control':'no-cache'});res.end(data)
 }catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port+'/local-poker-game-v1/';
 const browser=await engine.launch(engine===chromium?{channel:'chrome'}:{});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(8000);
 const click=name=>page.getByRole('button',{name,exact:true}).first().click();
 await page.goto(url);await click('创建生涯');await page.getByRole('textbox',{name:'昵称'}).fill('无网回归');await click('创建');
 await page.locator('.hero-stat').waitFor();
 await page.evaluate(async()=>{await navigator.serviceWorker.ready});await page.reload();
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 console.log(engine.name(),'SW controls page',await page.evaluate(async()=>await caches.keys()));
 server.close();server.closeAllConnections();
 await assert.rejects(fetch(url));
 await page.reload();await page.locator('.hero-stat').waitFor();
 assert.match(await page.locator('body').innerText(),/无网回归/);
 await click('生涯数据');assert.match(await page.locator('body').innerText(),/起手牌实战统计/);
 await page.screenshot({path:'.audit-evidence/'+engine.name()+'-stopped.png'});
 console.log(engine.name(),'server offline PASS');
 }catch(e){console.error(engine.name(),e);process.exitCode=1}finally{server.close();await browser.close();}
}
