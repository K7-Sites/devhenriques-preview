import {chromium} from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=path.dirname(fileURLToPath(import.meta.url));
const output=process.argv.includes('--private')?'private-review':'public';
const evidence=path.join(root,'evidence');
fs.mkdirSync(evidence,{recursive:true});
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.txt':'text/plain'};
const server=http.createServer((req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.resolve(root,output,'.'+(pathname==='/'?'/index.html':pathname));
  if(!file.startsWith(path.join(root,output)+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const preview='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({channel:'msedge',headless:true});
const results=[];
try {
 for(const width of [320,375,390,768,1024,1280,1440,1920]){
  const viewport={width,height:width<768?844:900};
  const measured={};
  for(const [site,url] of [['wordpress','http://devhenriques.test'],['preview',preview]]){
   const page=await browser.newPage({viewport});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
   page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
   if(site==='preview') await page.route('**/*',r=>{
    if(new URL(r.request().url()).origin===preview)return r.continue();
    errors.push('Recurso externo: '+r.request().url());return r.abort();
   });
   await page.addInitScript(()=>{window.metrics={lcp:0,cls:0};new PerformanceObserver(list=>{for(const e of list.getEntries())window.metrics.lcp=e.startTime;}).observe({type:'largest-contentful-paint',buffered:true});new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.metrics.cls+=e.value;}).observe({type:'layout-shift',buffered:true});});
   await page.goto(url,{waitUntil:'networkidle'});
   await page.evaluate(()=>document.fonts.ready);
   const metrics=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth,font:document.fonts.check('16px Archivo'),sections:[...document.querySelectorAll('main section')].map(s=>({id:s.classList[0],width:Math.round(s.getBoundingClientRect().width),height:Math.round(s.getBoundingClientRect().height)})),...window.metrics}));
   if([390,1440].includes(width))await page.screenshot({path:path.join(evidence,site+'-'+width+'.png')});
   await page.evaluate(async()=>{await Promise.all([...document.images].map(i=>{i.loading='eager';return i.decode();}));});
   for(let y=0;y<await page.evaluate(()=>document.documentElement.scrollHeight);y+=Math.floor(viewport.height*.7)){
     await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),y);
     await page.waitForTimeout(65);
   }
   await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
   await page.waitForTimeout(2100);
   await page.screenshot({fullPage:true,path:path.join(evidence,site+'-'+output+'-full-'+width+'.png')});
   if(site==='preview' && output==='private-review'){
     const nums=page.locator('[data-counter]');
     assert.equal(await nums.count(),5);
     assert(await nums.evaluateAll(nodes=>nodes.every(n=>Number(n.textContent.replace(/\./g,''))===Number(n.dataset.counter))));
   }
   if(site==='preview'){
    const blog=page.locator('.k7-blog');
    assert.equal(await blog.locator('article').count(),3);
    assert.equal(await blog.locator('article img').count(),2);
    assert.equal(await blog.getByText('Ilustrativo',{exact:true}).count(),3);
    assert.equal(await blog.locator('.k7-card__title a[data-preview-unavailable]').count(),3);
    for(const item of await blog.locator('.k7-blog__item[data-reveal]').all()){
      await item.scrollIntoViewIfNeeded();
      await item.locator('xpath=self::*[contains(@class,"is-visible")]').waitFor();
    }
    await blog.locator('.k7-card__title a').first().click();
    assert(await page.locator('#preview-note').isVisible());
    if([390,1440].includes(width)) await blog.screenshot({path:path.join(evidence,'blog-'+width+'.png')});
    await blog.getByRole('link',{name:'Ver todos os artigos'}).click();
    assert(await page.locator('#preview-note').isVisible());
    assert.equal(await page.locator('.k7-indicators__item').count(),4);
    assert.equal(await page.locator('.k7-projects__logo,.k7-safety__refs-grid li').count(),8);
    assert.equal(await page.locator('.k7-projects img,.k7-safety__refs img,[data-local-preview]').count(),0);
    const hero=page.locator('[data-hero-next]');await hero.hover();
    const active=await page.locator('[data-hero-dot].is-active').getAttribute('data-hero-dot');
    await hero.click();
    assert.notEqual(await page.locator('[data-hero-dot].is-active').getAttribute('data-hero-dot'),active);
    const mobile=page.locator('[data-mobile-nav-open]').first();
    if(await mobile.isVisible()){await mobile.click();await page.locator('[data-mobile-nav-close]').click();}
    for(const section of await page.locator('main section').all()){await section.scrollIntoViewIfNeeded();}
    await page.evaluate(async()=>{await Promise.all([...document.images].map(i=>{i.loading='eager';return i.decode();}));});
    const dead=await page.locator('a[data-preview-unavailable]').first();await dead.evaluate(e=>e.click());
    assert(await page.locator('#preview-note').isVisible());
    assert.equal(metrics.overflow,0);assert(metrics.font);assert.deepEqual(errors,[]);
   }
   measured[site]={...metrics,errors};await page.close();
  }
  const deltas=measured.preview.sections.map(s=>({id:s.id,delta:s.height-(measured.wordpress.sections.find(o=>o.id===s.id)?.height||0)}));
  assert.deepEqual(measured.preview.sections.map(s=>s.id),measured.wordpress.sections.map(s=>s.id));
  const row={width,lcp:measured.preview.lcp,cls:measured.preview.cls,deltas,overflow:measured.preview.overflow};
  results.push(row);console.log(width,row.lcp,row.cls);
 }
 fs.writeFileSync(path.join(evidence,'results-'+output+'.json'),JSON.stringify(results,null,2));
} finally {await browser.close();server.close();}
