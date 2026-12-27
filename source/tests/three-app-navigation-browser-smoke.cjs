const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..', 'dist');
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.webmanifest':'application/manifest+json'};
const server = http.createServer((req,res)=>{
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url,'http://localhost').pathname); } catch { res.writeHead(400).end(); return; }
  const file = path.resolve(root,'.'+pathname);
  if (!file.startsWith(root + path.sep) && file !== root) { res.writeHead(403).end(); return; }
  let target = file;
  try { if (fs.statSync(target).isDirectory()) target = path.join(target,'index.html'); } catch {}
  fs.readFile(target,(err,body)=>{
    if(err){res.writeHead(404).end('Not found');return;}
    res.writeHead(200,{'content-type':mime[path.extname(target)]||'application/octet-stream','cache-control':'no-store'});res.end(body);
  });
});

(async()=>{
  assert.ok(fs.existsSync(root),'Run npm run build:pages before navigation browser tests.');
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  const failures=[];
  try{
    const apps=[
      {name:'Customer',path:'/customer/',app:'customer'},
      {name:'Driver',path:'/driver/',app:'driver'},
      {name:'Company Admin',path:'/company/',app:'company'}
    ];
    for(const app of apps){
      const page=await browser.newPage({viewport:{width:390,height:844}});
      page.on('pageerror',error=>failures.push(app.name+': '+error.message));
      await page.route('**/*',async route=>{
        const url=route.request().url();
        if(url.includes('supabase-js@')) return route.fulfill({
          status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},
          body:`export function createClient(){
            const auth={
              getSession:async()=>({data:{session:null},error:null}),
              onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),
              signOut:async()=>({error:null}),
              signInWithPassword:async()=>({data:{session:null},error:new Error('Mock auth only')}),
              signUp:async()=>({data:{session:null},error:new Error('Mock auth only')}),
              setSession:async()=>({data:{session:null},error:new Error('Mock auth only')}),
              resetPasswordForEmail:async()=>({error:null}),
              updateUser:async()=>({error:null})
            };
            return {auth,functions:{invoke:async()=>({data:null,error:null})}};
          }`
        });
        if(url.includes('openlocationcode/1.0.5/openlocationcode.min.js')) return route.fulfill({status:200,contentType:'application/javascript',body:'window.OpenLocationCode = window.OpenLocationCode || {};'});
        return route.continue();
      });
      await page.goto(base+app.path,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>document.body.dataset.authState!=='checking',null,{timeout:20000});
      if(await page.locator('.swift-tour-welcome [data-tour-skip]').isVisible().catch(()=>false)) await page.locator('.swift-tour-welcome [data-tour-skip]').click();
      await page.evaluate(()=>{
        const auth=document.querySelector('#auth-screen');
        const workspace=document.querySelector('#workspace');
        if(auth)auth.hidden=true;
        if(workspace)workspace.hidden=false;
      });
      assert.equal(await page.locator('body').getAttribute('data-app'),app.app,app.name+' identity');
      const mobileNav=page.locator(app.app==='customer'?'.customer-bottom-nav':'.courier-bottom-nav');
      const aiLauncher=page.locator('#swift-haul-ai-launcher');
      if(await aiLauncher.isVisible()){
        const launcherBox=await aiLauncher.boundingBox();
        const navBox=await mobileNav.boundingBox();
        assert.ok(launcherBox.y+launcherBox.height<=navBox.y,app.name+' AI launcher must not overlap or intercept mobile navigation.');
      }
      if(app.app==='customer'){
        assert.equal(await page.locator('.customer-bottom-nav:visible').count(),1,'Customer must show exactly one mobile navigation bar.');
        await page.locator('.customer-bottom-nav [data-nav-page="activity"]').click();
        await page.waitForFunction(()=>document.body.dataset.customerPage==='activity');
        assert.match(await page.locator('.page-heading h1').textContent(),/Your bookings/,'Customer Orders navigation should show the bookings page.');
        await page.locator('.customer-more-button').click();
        assert.equal(await page.locator('.customer-more-button').getAttribute('aria-expanded'),'true','Customer More button must expose its open state.');
        await page.locator('.customer-more-panel [data-more-page="inbox"]').click();
        await page.waitForFunction(()=>document.body.dataset.customerPage==='inbox');
        assert.equal(await page.locator('.customer-more-panel').isHidden(),true,'Customer More menu must close after choosing a page.');
        assert.match(await page.locator('.page-heading h1').textContent(),/delivery inbox/i,'Customer More menu should open Delivery inbox.');
      }else if(app.app==='driver'){
        assert.equal(await page.locator('.courier-bottom-nav:visible').count(),1,'Driver must show exactly one shared mobile navigation bar.');
        assert.equal(await page.locator('.driver-bottom-nav:visible').count(),0,'Driver legacy bottom navigation must not overlap the shared bar.');
        await page.locator('.courier-bottom-nav [data-courier-key="deliveries"]').click();
        await page.waitForFunction(()=>new URLSearchParams(location.search).get('page')==='deliveries');
        assert.match(await page.locator('.page-heading h1').textContent(),/Your deliveries/,'Driver Dispatch navigation should show deliveries.');
        assert.equal(await page.locator('.courier-bottom-nav [data-courier-key="deliveries"]').getAttribute('aria-current'),'page','Driver active navigation state must match the page.');
        await page.locator('.courier-more-button').click();
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.courier-more-panel').isHidden(),true,'Driver More menu must close with Escape.');
        await page.locator('.courier-more-button').click();
        await page.locator('.courier-more-panel [data-courier-key="learning"]').click();
        await page.waitForFunction(()=>new URLSearchParams(location.search).get('page')==='learning');
        assert.match(await page.locator('.page-heading h1').textContent(),/Driver Learning Centre/,'Driver More menu must include the Learning Centre.');
      }else{
        assert.equal(await page.locator('.courier-bottom-nav:visible').count(),1,'Company Admin must show exactly one shared mobile navigation bar.');
        const companyColumns=await page.locator('.courier-bottom-nav').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
        assert.equal(companyColumns,6,'Company Admin five destinations plus More must fit in one six-column row.');
        await page.locator('.courier-bottom-nav [data-courier-key="dispatch"]').click();
        await page.waitForFunction(()=>new URLSearchParams(location.search).get('page')==='dispatch');
        assert.match(await page.locator('.page-heading h1').textContent(),/Dispatch desk/,'Company primary navigation should open Dispatch.');
        await page.locator('.courier-more-button').click();
        await page.locator('.courier-more-panel [data-courier-key="customers"]').click();
        assert.equal(await page.locator('.courier-more-panel').isHidden(),true,'Company Admin More menu must close after choosing a page.');
        await page.waitForFunction(()=>new URLSearchParams(location.search).get('page')==='customers');
        assert.match(await page.locator('.page-heading h1').textContent(),/Customer Directory/,'Company More menu should open Customer Directory.');
      }
      await page.goBack();
      const backPage=app.app==='customer'?'activity':app.app==='driver'?'deliveries':'dispatch';
      await page.waitForFunction(expected=>new URLSearchParams(location.search).get('page')===expected,backPage);

      // Confirm the desktop workspace remains available and uses its intended navigation.
      await page.setViewportSize({width:1280,height:900});
      if(app.app==='customer'){
        assert.equal(await page.locator('.customer-bottom-nav:visible').count(),1,'Customer desktop navigation must remain available.');
        await page.locator('.customer-more-button').click();
        await page.locator('.customer-more-panel [data-more-page="wallet"]').click();
        await page.waitForFunction(()=>document.body.dataset.customerPage==='wallet');
        assert.match(await page.locator('.page-heading h1').textContent(),/wallet/i,'Customer desktop More menu should open Wallet.');
      }else if(app.app==='driver'){
        assert.equal(await page.locator('.courier-bottom-nav:visible').count(),0,'Driver shared bottom bar must not replace desktop navigation.');
        const desktopNav=page.locator('details.workspace-navigation');
        assert.equal(await desktopNav.isVisible(),true,'Driver desktop workspace navigation must remain visible.');
        if(!(await desktopNav.evaluate(el=>el.open))) await desktopNav.locator('summary').click();
        await desktopNav.locator('a[data-page="availability"]').click();
        await page.waitForFunction(()=>new URLSearchParams(location.search).get('page')==='availability');
        assert.match(await page.locator('.page-heading h1').textContent(),/Choose when to drive/,'Driver desktop navigation should open Availability.');
      }else{
        assert.equal(await page.locator('.courier-bottom-nav:visible').count(),0,'Company Admin shared bottom bar must not replace desktop navigation.');
        const desktopNav=page.locator('details.workspace-navigation');
        assert.equal(await desktopNav.isVisible(),true,'Company Admin desktop workspace navigation must remain visible.');
        if(!(await desktopNav.evaluate(el=>el.open))) await desktopNav.locator('summary').click();
        await desktopNav.locator('a[data-page="drivers"]').click();
        await page.waitForFunction(()=>new URLSearchParams(location.search).get('page')==='drivers');
        assert.match(await page.locator('.page-heading h1').textContent(),/Driver management/,'Company Admin desktop navigation should open Drivers.');
      }
      await page.close();
      console.log('PASS '+app.name+' mobile navigation and history flow');
    }
    assert.deepEqual(failures,[],'No uncaught JavaScript errors: '+failures.join('; '));
  }finally{
    await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
