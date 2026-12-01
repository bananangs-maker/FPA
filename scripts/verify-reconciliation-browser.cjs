'use strict';
// Local/deployed UI QA uses fictional inputs in an isolated browser context.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const origin=process.env.FPA_QA_ORIGIN||'http://127.0.0.1:18089',out=path.resolve(__dirname,'../artifacts/reconciliation');fs.mkdirSync(out,{recursive:true});
const {spawn}=require('node:child_process');
let localServer;
async function start(){if(!process.env.FPA_QA_ORIGIN){localServer=spawn(process.execPath,['server.cjs','--port','18089'],{cwd:path.join(__dirname,'..'),stdio:'ignore'});for(let i=0;i<40;i++){try{if((await fetch(origin+'/health')).ok)return;}catch{}await new Promise(r=>setTimeout(r,250));}throw Error('Local QA server failed');}}
(async()=>{await start();const browser=await chromium.launch({headless:true,executablePath:process.env.FPA_QA_CHROMIUM||undefined,args:['--no-sandbox']});try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true}),page=await context.newPage(),errors=[],writes=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!['GET','HEAD'].includes(r.method()))writes.push(r.method()+' '+r.url());});
 await page.goto(origin,{waitUntil:'domcontentloaded',timeout:90000});await page.getByRole('button',{name:'데이터 정합성',exact:true}).click();
 await page.getByRole('button',{name:'가상 데이터 체험',exact:true}).click();await page.getByRole('button',{name:'가상 데이터 생성',exact:true}).click();
 const stats=await page.evaluate(()=>recSummary(recReconcile(recData(),recFilterOptions())));assert.ok(stats.match>0&&stats.mismatch>0&&stats.missing>0&&stats.incomparable>0&&stats.tolerance>0);
 assert.equal(await page.locator('#context').isVisible(),false,'Shared financial filters must not duplicate source filters');
 assert.equal(await page.locator('#section-tabs').isVisible(),false,'A single redundant section tab must not precede source tabs');
 assert.equal(await page.locator('.rec-filters select').count(),7,'Factory and product filters remain available alongside source criteria');
 const layoutResults=[];
 for(const width of [1440,1024,768,390]){
  await page.setViewportSize({width,height:1000});
  const boxes=await page.evaluate(()=>{
   const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};};
   const cards=[...document.querySelectorAll('.rec-kpi')].map(rect),body=document.querySelector('.rec-panel-body');
   return {overflow:document.documentElement.scrollWidth>innerWidth+2,cards,inset:parseFloat(getComputedStyle(body).paddingLeft),firstKpi:cards[0].y};
  });
  if(boxes.overflow){console.error('Overflow elements',await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.right>innerWidth+2;}).slice(0,24).map(e=>({tag:e.tagName,class:e.className,width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right}))));await page.screenshot({path:path.join(out,'overflow-'+width+'.png'),fullPage:true});}
  assert.equal(boxes.overflow,false,'Source dashboard page overflow at '+width);
  const columns=boxes.cards.filter(c=>Math.abs(c.y-boxes.cards[0].y)<2).length;
  assert.equal(columns,width>1100?6:width>600?3:2,'Balanced complete KPI rows at '+width);
  assert.ok(Math.max(...boxes.cards.map(c=>c.w))-Math.min(...boxes.cards.map(c=>c.w))<2,'Equal KPI widths at '+width);
  assert.ok(boxes.inset>=16,'Panel body must keep content away from its border');
  if(width===1440)assert.ok(boxes.firstKpi<600,'Repeated headers must not push the dashboard below the fold');
  layoutResults.push({width,columns,inset:boxes.inset});
  if(width===1440||width===1024)await page.screenshot({path:path.join(out,'layout-'+width+'.png'),fullPage:true});
 }
 await page.setViewportSize({width:1440,height:1000});
 await page.getByRole('tab',{name:'데이터 소스',exact:true}).click();
 assert.ok((await page.locator('.rec-source-list').innerText()).includes('목업 예시'));
 const originalFinancial=await page.evaluate(()=>JSON.stringify(active().rows));
 await page.getByLabel('재무부서 소스명',{exact:true}).fill('가상 사용자 집계');
 await page.locator('.rec-source-list tr').filter({has:page.getByLabel('재무부서 소스명',{exact:true})}).getByRole('button',{name:'이름 저장',exact:true}).click();
 assert.equal(await page.getByLabel('가상 사용자 집계 소스명',{exact:true}).inputValue(),'가상 사용자 집계');
 const erpRow=page.locator('.rec-source-list tbody tr').filter({has:page.getByLabel('ERP 담당부서 소스명',{exact:true})});
 await erpRow.getByRole('button',{name:'데이터 입력·수정',exact:true}).click();
 await page.getByLabel('입력 항목',{exact:true}).selectOption('revenue');
 const sourceValue=page.locator('.rec-source-values input[type=number]').first();
 const oldValue=Number(await sourceValue.inputValue());
 await sourceValue.fill(String(oldValue+250));
 await page.locator('.rec-source-values tbody tr').first().getByRole('button',{name:'수치 저장',exact:true}).click();
 await page.getByRole('textbox',{name:'등록·수정 사유',exact:true}).fill('가상 표 직접 수정');
 await page.getByRole('button',{name:'새 버전 저장',exact:true}).click();
 assert.equal(Number(await page.locator('.rec-source-values input[type=number]').first().inputValue()),oldValue+250);
 assert.equal(await page.evaluate(()=>JSON.stringify(active().rows)),originalFinancial);
 const savedSource=await page.evaluate(()=>[...recLatest().values()].find(r=>r.source==='erp'&&r.metric==='revenue'&&r.m===1&&r.product===active().products[0].id));
 assert.equal(savedSource.version,2);assert.equal(savedSource.reason,'가상 표 직접 수정');
 await page.screenshot({path:path.join(out,'editable-sources.png'),fullPage:true});
 await page.getByRole('button',{name:'소스 추가',exact:true}).click();
 await page.getByRole('textbox',{name:'소스명',exact:true}).fill('가상 사용자 추가 소스');
 await page.getByRole('button',{name:'소스 저장',exact:true}).click();
 assert.ok(await page.getByLabel('가상 사용자 추가 소스 소스명',{exact:true}).isVisible());
 // Restore the comparison selection to the three example sources for subsequent tests.
 await page.evaluate(()=>{recUI.sources=['finance','erp','production'];recUI.tab='dashboard';render();});
 await page.locator('.rec-workspace').screenshot({path:path.join(out,'dashboard-light.png')});
 await page.getByRole('tab',{name:'소스별 비교',exact:true}).click();await page.getByLabel('정합성 월',{exact:true}).selectOption('2');
 const offset=await page.evaluate(()=>{const rows=recReconcile(recData(),recFilterOptions());return {counts:recSummary(rows),totals:recUI.sources.map((s,i)=>sum(rows.map(r=>r.values[i])))};});assert.ok(offset.counts.mismatch>=2);assert.ok(Math.abs(offset.totals[0]-offset.totals[1])<.01);
 await page.locator('.rec-workspace').screenshot({path:path.join(out,'product-offsets.png')});
 const pending=page.waitForEvent('download');await page.getByRole('button',{name:'비교 결과 CSV',exact:true}).click();assert.ok((await pending).suggestedFilename().endsWith('.csv'));
 await page.evaluate(()=>openCsvImport());await page.getByRole('button',{name:'부서 소스에 원천 데이터 등록',exact:true}).click();await page.getByLabel('CSV 데이터 소스',{exact:true}).selectOption('finance');
 await page.getByRole('textbox',{name:'등록·수정 사유',exact:true}).fill('가상 브라우저 검증');
 const product=await page.evaluate(()=>active().products[0].name);
 await page.getByRole('textbox',{name:'CSV 또는 엑셀 표',exact:true}).fill('제품,월,항목,수치,단위,집계 기준\n'+product+',1,판매량,123,kg,월 판매');
 await page.getByRole('button',{name:'열 이름 확인',exact:true}).click();await page.getByRole('button',{name:'소스 등록 미리보기',exact:true}).click();await page.getByRole('button',{name:'원천 버전 저장',exact:true}).click();
 assert.ok(await page.evaluate(()=>[...recLatest().values()].some(r=>r.metric==='qty'&&r.source==='finance'&&r.value===123&&r.version===2)));
 await page.getByLabel('정합성 월',{exact:true}).selectOption('2');await page.getByRole('button',{name:'미확인',exact:true}).first().click();await page.getByLabel('확인 내용',{exact:true}).fill('가상 집계 기준 점검');await page.getByRole('button',{name:'처리 기록 저장',exact:true}).click();
 assert.ok(await page.evaluate(()=>Object.values(recData().issues).some(x=>x.note==='가상 집계 기준 점검')));
 await page.getByRole('tab',{name:'기준 데이터',exact:true}).click();
 const sourceInputInset=await page.locator('#rec-select-revenue').evaluate(el=>{const panel=el.closest('.panel').getBoundingClientRect(),r=el.getBoundingClientRect();return r.left-panel.left;});assert.ok(sourceInputInset>=16,'Source selector must have a panel inset');
 await page.screenshot({path:path.join(out,'selection-layout.png'),fullPage:true});
 await page.locator('#rec-selection-month').selectOption('2');await page.locator('#rec-select-revenue').selectOption('erp');
 await page.getByRole('button',{name:'제품·월 예외 추가',exact:true}).click();await page.getByRole('button',{name:'취소',exact:true}).click();assert.equal(await page.locator('#rec-select-revenue').inputValue(),'erp');
 await page.getByRole('button',{name:'변경 영향 미리보기',exact:true}).click();await page.locator('#rec-selection-preview table').waitFor();
 const baseline=await page.evaluate(()=>({id:active().id,json:JSON.stringify(active()),count:state.cases.length}));await page.getByRole('button',{name:'기준 확정 · 새 CASE 생성',exact:true}).click();
 const applied=await page.evaluate(id=>({count:state.cases.length,original:JSON.stringify(state.cases.find(c=>c.id===id)),snapshot:active().sourceSnapshot}),baseline.id);
 assert.equal(applied.count,baseline.count+1);assert.equal(applied.original,baseline.json);assert.ok(applied.snapshot.records.every(r=>r.source==='erp'&&r.m===2));await page.locator('.rec-provenance').waitFor();
 for(const v of ['pnl','sales','drivers','materials','checks','scenario','analysis']){await page.evaluate(v=>navigate(v),v);assert.ok(!(await page.locator('#content').innerText()).includes('화면 계산 중 오류'));}
 await page.evaluate(()=>navigate('reconciliation'));await page.getByRole('tab',{name:'기준 데이터',exact:true}).click();await page.getByRole('button',{name:'소스별 손익 비교',exact:true}).click();assert.ok((await page.locator('#rec-source-simulation').innerText()).includes('비교'));
 await page.evaluate(()=>applyTheme('dark',true));await page.getByRole('tab',{name:'검증 대시보드',exact:true}).click();await page.locator('.rec-workspace').screenshot({path:path.join(out,'dashboard-dark.png')});
 const background=await page.locator('.rec-kpi').first().evaluate(el=>getComputedStyle(el).backgroundColor);assert.notEqual(background,'rgb(255, 255, 255)');
 await page.setViewportSize({width:390,height:844});await page.locator('.rec-workspace').screenshot({path:path.join(out,'dashboard-mobile.png')});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2),false,'mobile overflow');
 await page.reload({waitUntil:'domcontentloaded'});assert.ok(await page.evaluate(()=>!!active().sourceSnapshot));assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
 fs.writeFileSync(path.join(out,'browser-results.json'),JSON.stringify({origin,stats,offset,layoutResults,errors,writes,status:'passed'},null,2));console.log(JSON.stringify({origin,stats,offset,layoutResults,errors,writes,status:'passed'},null,2));
}finally{await browser.close();localServer?.kill();}})().catch(e=>{localServer?.kill();console.error(e);process.exitCode=1;});
