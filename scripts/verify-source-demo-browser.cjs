'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const origin=process.env.FPA_QA_ORIGIN||'http://127.0.0.1:18093';let server;
(async()=>{let browser;try{
 if(!process.env.FPA_QA_ORIGIN){server=spawn(process.execPath,['server.cjs','--port','18093'],{cwd:require('node:path').join(__dirname,'..'),stdio:'ignore'});for(let i=0;i<50;i++){try{if((await fetch(origin+'/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,150));}}
 browser=await chromium.launch({headless:true,executablePath:process.env.FPA_QA_CHROMIUM||undefined,args:['--no-sandbox']});const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin,{waitUntil:'domcontentloaded'});const before=await page.evaluate(()=>JSON.stringify(state.cases));await page.getByRole('button',{name:'데이터 정합성',exact:true}).click();
 assert.equal(await page.evaluate(()=>recLatest().size),864);assert.equal(await page.evaluate(()=>raCurrent.pair.rateCount),12);assert.equal(await page.evaluate(()=>JSON.stringify(state.cases.map(c=>{const x=clone(c);delete x.reconciliationDemoSources;delete x.reconciliationDataset;return x;}))),before);
 assert.equal(await page.locator('.ra-main .ra-series').count(),4);assert.ok(await page.evaluate(()=>raCurrent.pair.meanAbs>0));
 const ids=await page.evaluate(()=>state.cases.map(c=>c.id));for(const id of ids){await page.locator('#case-selector').selectOption(id);const count=await page.evaluate(()=>recLatest().size);assert.equal(count,864,'source count for '+id+'; '+await page.locator('#toast').textContent());}
 const total=await page.evaluate(()=>recData().records.length);assert.equal(total,2592);
 await page.reload({waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'데이터 정합성',exact:true}).click();assert.equal(await page.evaluate(()=>recData().records.length),total);
 await page.evaluate(()=>{const next=clone(state),d=next.reconciliation,record=[...recLatest().values()].find(r=>r.source==='erp'&&r.metric==='revenue');recWrite(d,[{...record,value:null}],'목업 수정 보존 검증');recCommit(next);});const edited=await page.evaluate(()=>JSON.stringify(recData().records));await page.reload({waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'데이터 정합성',exact:true}).click();assert.equal(await page.evaluate(()=>JSON.stringify(recData().records)),edited);
 await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.locator('#demo-toggle').click()]);await page.getByRole('button',{name:'데이터 정합성',exact:true}).click();assert.equal(await page.evaluate(()=>recData().records.length),0);assert.equal(await page.evaluate(()=>demoMode),false);
 assert.deepEqual(errors,[]);console.log('PASS automatic source demo: 5 CASEs / 3 years × 3 sources × 4 products × 12 months × 6 metrics; reload/edit preservation and work isolation');
 }finally{await browser?.close();server?.kill();}})().catch(e=>{server?.kill();console.error(e);process.exitCode=1});
