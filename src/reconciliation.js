// Data Reconciliation v1. Local workspace only; immutable source revisions and pinned CASEs.
const REC_METRICS={
 revenue:{label:'매출액',unit:'원',basis:'월 매출',kind:'money'},
 qty:{label:'판매량',unit:'kg',basis:'월 판매',kind:'quantity'},
 production:{label:'생산량',unit:'kg',basis:'월 생산',kind:'quantity'},
 price:{label:'판매단가',unit:'원/kg',basis:'월 매출',kind:'price'},
 material:{label:'원재료비',unit:'원',basis:'월 발생',kind:'money'},
 mfgCost:{label:'제조원가',unit:'원',basis:'월 발생',kind:'money'}
};
const REC_STATUS={match:'일치',tolerance:'허용 오차 이내',mismatch:'불일치',missing:'데이터 누락',incomparable:'비교 불가'};
const REC_REASONS=['매출 인식 시점 차이','출하 및 판매 기준 차이','회계 마감 시점 차이','제품 분류 기준 차이','내부거래 포함 여부','단위 및 환율 차이','데이터 입력 오류','데이터 누락','정상 집계 기준 차이','기타'];
const REC_PROGRESS=['미확인','확인 중','원인 확인 완료','조정 완료'];
function recEmpty(){return {version:1,sources:[{id:'finance',name:'재무부서',active:true,mock:true},{id:'erp',name:'ERP 담당부서',active:true,mock:true},{id:'production',name:'생산부서',active:true,mock:true},{id:'legacy',name:'기존 FPA 입력',active:true}],records:[],events:[],tolerances:{},datasetTolerances:{},issues:{}};}
function recData(){return state.reconciliation||recEmpty();}
function recDataset(c=active()){return c.sourceSnapshot?.dataset||c.reconciliationDataset||c.id;}
function recKey(r){return JSON.stringify([r.dataset,r.source,r.year,r.m,r.product,r.metric]);}
function recGroupKey(r){return JSON.stringify([r.dataset,r.year,r.m,r.product,r.metric]);}
function recLatest(d=recData(),dataset=recDataset()){
 const out=new Map();for(const r of d.records)if(r.dataset===dataset)out.set(recKey(r),r);return out;
}
function recUnits(metric,unit){
 const kind=REC_METRICS[metric]?.kind,u=String(unit).trim();
 const units=kind==='money'?{'원':1,'KRW':1,'천원':1000,'백만원':1e6,'억원':1e8}:kind==='quantity'?{'kg':1,'KG':1,'t':1000,'ton':1000,'톤':1000}:kind==='price'?{'원/kg':1,'KRW/kg':1,'천원/kg':1000,'원/t':.001}:{};
 return Object.hasOwn(units,u)?units[u]:null;
}
function recCanonical(r){const f=recUnits(r.metric,r.unit);return r.value===null||f===null?null:r.value*f;}
function recValidate(d){
 if(!d||d.version!==1||!Array.isArray(d.sources)||!Array.isArray(d.records)||!Array.isArray(d.events)||!d.tolerances||!d.issues)throw Error('원천 데이터 저장 형식을 확인하세요.');
 if(d.sources.length>100||d.records.length>100000||d.events.length>100000)throw Error('원천 데이터 보관 한도를 초과했습니다. JSON 백업 후 작업공간을 분리하세요.');
 for(const [key,issue] of Object.entries(d.issues)){let tuple;try{tuple=JSON.parse(key)}catch{throw Error('불일치 원인 키가 유효하지 않습니다.');}if(!Array.isArray(tuple)||tuple.length!==5||!REC_PROGRESS.includes(issue?.progress)||!REC_REASONS.includes(issue?.reason)||typeof issue?.note!=='string')throw Error('불일치 처리 기록을 확인하세요.');}
 const ids=new Set(),names=new Set();for(const s of d.sources){if(!s||typeof s.id!=='string'||ids.has(s.id)||typeof s.name!=='string'||!s.name.trim()||s.name.length>80||names.has(s.name)||typeof s.active!=='boolean'||s.mock!==undefined&&typeof s.mock!=='boolean')throw Error('데이터 소스가 유효하지 않습니다.');ids.add(s.id);names.add(s.name);}
 const versions=new Map(),revisionIds=new Set();for(const r of d.records){
  if(!r||!ids.has(r.source)||!REC_METRICS[r.metric]||typeof r.dataset!=='string'||!r.dataset||typeof r.productName!=='string'||typeof r.site!=='string'||typeof r.reason!=='string'||!r.reason.trim()||typeof r.actor!=='string'||typeof r.product!=='string'||!r.product||!Number.isInteger(r.year)||r.year<2000||r.year>2200||!Number.isInteger(r.m)||r.m<1||r.m>12||r.value!==null&&(!Number.isFinite(r.value)||Math.abs(r.value)>1e15)||typeof r.unit!=='string'||!r.unit.trim()||r.unit.length>40||typeof r.basis!=='string'||!r.basis.trim()||r.basis.length>160||!r.id||revisionIds.has(r.id)||!Number.isFinite(Date.parse(r.extractedAt))||!Number.isFinite(Date.parse(r.at)))throw Error('원천 데이터 값·기간·단위·기준을 확인하세요.');
  const key=recKey(r),last=versions.get(key)||0;if(r.version!==last+1)throw Error('원천 데이터 버전 순서가 올바르지 않습니다.');versions.set(key,r.version);revisionIds.add(r.id);
 }
 for(const [metric,t] of [d.tolerances,...Object.values(d.datasetTolerances||{})].flatMap(x=>Object.entries(x)))if(!REC_METRICS[metric]||!['exact','absolute','relative'].includes(t.mode)||!Number.isFinite(t.value)||t.value<0)throw Error('허용 오차를 확인하세요.');
 return true;
}
function recCommit(next){
 if(saveBlocked)throw Error('저장이 중단되어 있습니다. 백업 복구 후 다시 시도하세요.');
 recValidate(next.reconciliation);const datasets=new Set(next.reconciliation.records.map(r=>r.dataset));for(const c of next.cases)if(datasets.has(c.id)&&!c.sourceSnapshot)c.reconciliationDataset=c.id;if(!validateState(next))throw Error('기존 CASE 검증에 실패했습니다.');
 qualityCheckConflict();qualitySafeBeforeReplacement();next.updated=new Date().toISOString();
 const serialized=bpSerializeState(next);try{localStorage.setItem(workspaceStorageKey(),serialized);}catch(e){if(e?.name==='QuotaExceededError'||/quota/i.test(e?.message||''))throw Error('브라우저 저장 용량이 부족해 반영하지 않았습니다. 기존 데이터는 보존됐습니다. 파일 메뉴에서 JSON 백업을 저장하고 저장 공간을 확인하세요.');throw Error('원천 데이터를 저장하지 못해 반영하지 않았습니다. 기존 데이터는 보존됐습니다. '+e.message);}state=next;cache=null;qualityAfterSave(serialized);
}
function recEvent(d,type,detail){d.events.push({id:uid(),at:new Date().toISOString(),type,...detail});}
function recWrite(d,entries,reason,actor='미인증 사용자'){
 if(!String(reason||'').trim())throw Error('등록·수정 사유를 입력하세요.');
 const latest=new Map();for(const r of d.records)latest.set(recKey(r),r);
 const batch=new Set(),pending=[];for(const entry of entries){
  if(!d.sources.some(s=>s.id===entry.source&&s.active))throw Error('활성 데이터 소스를 선택하세요.');
  const key=recKey(entry);if(batch.has(key))throw Error('CSV에 같은 제품·기간·항목이 중복됩니다.');batch.add(key);
  const before=latest.get(key),at=new Date().toISOString();
  pending.push({...entry,id:uid(),at,createdAt:before?.createdAt||at,version:(before?.version||0)+1,previousId:before?.id||null,before:before?.value??null,reason:String(reason).trim().slice(0,800),actor:String(actor).slice(0,80),note:String(entry.note||'').slice(0,800)});
 }
 const candidate={...d,records:[...d.records,...pending]};recValidate(candidate);d.records.push(...pending);return pending;
}
function recCaseEntries(c,source='legacy'){
 const result=calculate(c),computed=new Map(result.rows.map(r=>[r.product+':'+r.m,r]));const entries=[];
 for(const r of c.rows){const p=c.products.find(x=>x.id===r.product),x=computed.get(r.product+':'+r.m),price=r.currency==='USD'?(r.usd===null||r.fx===null?null:r.usd*r.fx):r.krw;
  const values={qty:r.qty,production:r.production,price,revenue:r.qty===null||price===null?null:r.qty*price,material:r.production===null||!r.yield?null:x.material,mfgCost:r.production===null?null:x.mfgCost};
  for(const [metric,value] of Object.entries(values))entries.push({dataset:recDataset(c),source,year:c.year,m:r.m,product:r.product,productName:p.name,site:p.site,metric,value,unit:REC_METRICS[metric].unit,basis:REC_METRICS[metric].basis,extractedAt:new Date().toISOString(),note:'기존 계산 엔진에서 명시적으로 복사한 스냅샷'});
 }return entries;
}
function recMigrate(){
 const next=clone(state);next.reconciliation=clone(recData());const dataset=recDataset();
 if(next.reconciliation.events.some(e=>e.type==='migration'&&e.dataset===dataset))throw Error('현재 데이터 묶음의 기존 입력은 이미 보관했습니다. 재등록은 소스 등록을 사용하세요.');
 recWrite(next.reconciliation,recCaseEntries(active()),'기존 입력 보존 · 최초 마이그레이션');recEvent(next.reconciliation,'migration',{dataset,caseId:active().id,reason:'기존 CASE는 변경하지 않고 복사'});recCommit(next);
}
function recCompareCell(entries,sourceIds,metric,tolerance={mode:'exact',value:0}){
 const bySource=new Map(entries.map(r=>[r.source,r])),cells=sourceIds.map(id=>bySource.get(id)||null),values=cells.map(r=>r?recCanonical(r):null);
 const missing=sourceIds.filter((id,i)=>!cells[i]||cells[i].value===null);
 let status='match',delta=null,relative=null,reason='';
 if(sourceIds.length<2){status='incomparable';reason='2개 이상의 소스를 선택하세요.';}
 else if(missing.length){status='missing';reason='누락값은 0으로 대체하지 않습니다.';}
 else if(values.some(v=>v===null)||new Set(cells.map(r=>r.basis.trim())).size!==1){status='incomparable';reason='단위·통화 또는 집계 기준 확인 필요';}
 else {delta=Math.max(...values)-Math.min(...values);const den=Math.min(...values.map(Math.abs));relative=den>0?delta/den:delta===0?0:null;
  const epsilon=Number.EPSILON*Math.max(1,...values.map(Math.abs))*8;
  if(delta<=epsilon)status='match';else if(tolerance.mode==='absolute'&&delta<=tolerance.value||tolerance.mode==='relative'&&relative!==null&&relative<=tolerance.value/100)status='tolerance';else status='mismatch';
 }
 return {status,cells,values,missing,delta,relative,reason,metric};
}
function recReconcile(d,opts){
 const sourceIds=opts.sources,latest=recLatest(d,opts.dataset),groups=new Map(),products=opts.products||[];
 // Build expected rows from products AND the union of sources, so all-source absence is visible.
 for(const p of products)for(const m of opts.months)for(const metric of opts.metrics){const r={dataset:opts.dataset,year:opts.year,m,product:p.id,productName:p.name,site:p.site,metric};groups.set(recGroupKey(r),{...r,entries:[]});}
 for(const r of latest.values())if(r.year===opts.year&&opts.months.includes(r.m)&&opts.metrics.includes(r.metric)&&sourceIds.includes(r.source)){
  const key=recGroupKey(r);if(!groups.has(key))groups.set(key,{dataset:r.dataset,year:r.year,m:r.m,product:r.product,productName:r.productName,site:r.site,metric:r.metric,entries:[]});groups.get(key).entries.push(r);
 }
 return [...groups.values()].filter(r=>(!opts.site||r.site===opts.site)&&(!opts.product||r.product===opts.product)).map(r=>({...r,key:recGroupKey(r),...recCompareCell(r.entries,sourceIds,r.metric,(d.datasetTolerances?.[opts.dataset]||d.tolerances)[r.metric])}));
}
function recSummary(rows){const counts=Object.fromEntries(Object.keys(REC_STATUS).map(k=>[k,0]));for(const r of rows)counts[r.status]++;return {...counts,total:rows.length,rate:rows.length?counts.match/rows.length:null,passRate:rows.length?(counts.match+counts.tolerance)/rows.length:null};}
function recPick(rules,row,metric){const matches=rules.filter(x=>x.metric===metric&&(!x.product||x.product===row.product)&&(!x.m||x.m===row.m));matches.sort((a,b)=>(!!b.product+!!b.m)-(!!a.product+!!a.m));if(matches.length>1&&(!!matches[0].product+!!matches[0].m)===(!!matches[1].product+!!matches[1].m))throw Error('동일 우선순위의 기준 데이터 예외가 중복됩니다.');return matches[0]?.source;}
function recBuildSelection(base,d,rules,months){
 recValidate(d);if(!rules.length)throw Error('기준 데이터 항목과 소스를 선택하세요.');if(!months.length||months.some(m=>!Number.isInteger(m)||m<1||m>12))throw Error('적용할 월을 확인하세요.');
 for(const rule of rules)if(!REC_METRICS[rule.metric]||!d.sources.some(s=>s.id===rule.source&&s.active)||rule.product&&!base.products.some(p=>p.id===rule.product))throw Error('기준 소스·제품을 확인하세요.');
 const c=clone(base),latest=recLatest(d,recDataset(base)),selected=[],targets=new Map(),issues=[];
 for(const r of c.rows.filter(r=>months.includes(r.m))){const target={};for(const metric of Object.keys(REC_METRICS)){
   const source=recPick(rules,r,metric);if(!source)continue;
   const entry=latest.get(recKey({dataset:recDataset(base),source,year:base.year,m:r.m,product:r.product,metric}));
   if(!entry||entry.value===null)throw Error(base.products.find(p=>p.id===r.product).name+' '+r.m+'월 '+REC_METRICS[metric].label+' 기준 데이터 누락 · 자동 대체하지 않습니다.');
   if(recCanonical(entry)===null||entry.basis!==REC_METRICS[metric].basis)throw Error('기준 데이터의 단위·집계 기준 확인 필요: '+REC_METRICS[metric].label);
   if(recCanonical(entry)<0)throw Error('음수 원천은 비교분석에 사용할 수 있으나 현재 손익 입력에는 적용할 수 없습니다.');
   target[metric]=recCanonical(entry);selected.push(clone(entry));
  }if(!Object.keys(target).length)continue;
  if(Object.hasOwn(target,'qty'))r.qty=target.qty;
  if(Object.hasOwn(target,'production'))r.production=target.production;
  let price=r.currency==='USD'?(r.usd===null||r.fx===null?null:r.usd*r.fx):r.krw;
  if(Object.hasOwn(target,'price')){price=target.price;r.currency='KRW';r.krw=price;}
  if(Object.hasOwn(target,'revenue')){
   if(r.qty===null)throw Error('매출액 적용에는 판매량과 단가 기준이 필요합니다.');
   if(Object.hasOwn(target,'price')){if(Math.abs(r.qty*price-target.revenue)>.01)throw Error('판매량 × 판매단가 ≠ 매출액 · 산식 충돌을 해결하세요.');}
   else {if(r.qty===0&&target.revenue!==0)throw Error('판매량 0인 행에 양수 매출액을 적용할 수 없습니다.');price=r.qty?target.revenue/r.qty:price??0;r.currency='KRW';r.krw=price;}
  }
  if(Object.hasOwn(target,'material')){
   if(!(r.production>0)&&target.material>0)throw Error('생산량 0인 행에 원재료비를 변환할 수 없습니다. 생산량을 확인하세요.');
   if(r.production>0&&!(r.yield>0))throw Error('원재료비 변환에 수율이 필요합니다.');
   c.bom=c.bom.filter(b=>b.product!==r.product||b.m!==r.m);
   c.bom.push({id:uid(),product:r.product,m:r.m,material:'확정 원천 원재료비 · 환산 BOM',currency:'KRW',ratio:1,usd:null,fx:null,krw:r.production>0?target.material*r.yield/r.production:0});
  }targets.set(r.product+':'+r.m,target);
 }
 // Aggregate manufacturing cost -> explicit product fixed-cost residual. Preserve other components and depreciation.
 if([...targets.values()].some(t=>Object.hasOwn(t,'mfgCost'))){
  const result=calculate(c),costMonths=[...new Set(c.rows.filter(r=>Object.hasOwn(targets.get(r.product+':'+r.m)||{},'mfgCost')).map(r=>r.m))];
  c.mfgPools=c.mfgPools.filter(p=>!costMonths.includes(p.m));
  for(const r of result.rows.filter(r=>costMonths.includes(r.m))){const t=targets.get(r.product+':'+r.m),fixed=t&&Object.hasOwn(t,'mfgCost')?t.mfgCost-r.material-r.laborCost-r.utility-r.repairCost:r.mfgFixed;
   if(fixed+0.01<r.mfgDA)throw Error(r.name+' '+r.m+'월 제조원가가 원재료비·노무비·유틸리티·수선비·감가 합계보다 작습니다. 원가 구성을 확인하세요.');
   for(const [account,amount] of [['감가상각비',r.mfgDA],['확정 원천 제조경비',Math.max(0,fixed-r.mfgDA)]])c.mfgPools.push({id:uid(),m:r.m,account,scope:'product',target:r.product,amount,basisSite:'production',basisProduct:'equal'});
  }
 }
 const computed=calculate(c);for(const r of computed.rows){const t=targets.get(r.product+':'+r.m);if(t)for(const [metric,value] of Object.entries(t))if(Math.abs(r[metric]-value)>.02)throw Error('계산 엔진 연결 검증 실패: '+REC_METRICS[metric].label);}
 c.id=uid();c.name=(base.name+' 기준 '+new Date().toISOString().slice(11,19)).slice(0,80);c.referenceId=base.id;c.isLocked=false;delete c.lockedAt;delete c.variableSettings;
 c.sourceSnapshot={version:1,id:uid(),dataset:recDataset(base),baseCaseId:base.id,at:new Date().toISOString(),rules:clone(rules),months:[...months],sources:clone(d.sources),records:selected};
 c.inputProvenance={source:'Data Reconciliation · '+[...new Set(selected.map(r=>d.sources.find(s=>s.id===r.source)?.name))].join(' / '),asof:new Date().toISOString().slice(0,10),assumptions:'확정 시점의 원천 버전 고정. 선택하지 않은 항목은 기반 CASE 입력 유지. 매출은 원화 단가로 변환. 제조원가는 제품 직접경비 잔액으로 연결.',updated:c.sourceSnapshot.at};
 ensureClosedMonthsUnchanged(base,c);
 return {data:c,baseId:base.id,fingerprint:JSON.stringify(base),sourceFingerprint:JSON.stringify(d),before:aggregate(calculate(base).rows),after:aggregate(computed.rows),issues,selected:selected.length};
}
function recApplySelection(p,name){
 if(!p||p.fingerprint!==JSON.stringify(active())||p.sourceFingerprint!==JSON.stringify(recData()))throw Error('미리보기 후 CASE 또는 원천 데이터가 변경됐습니다. 다시 계산하세요.');
 const next=clone(state);if(next.cases.length>=100)throw Error('CASE는 최대 100개입니다.');
 const c=clone(p.data);c.name=String(name||c.name).trim();if(!c.name||c.name.length>80)throw Error('새 CASE명은 1~80자로 입력하세요.');
 if(next.cases.some(x=>x.year===c.year&&x.scenario===c.scenario&&x.kind===c.kind&&x.name===c.name))throw Error('같은 CASE명이 있습니다. 이름을 바꿔주세요.');
 next.reconciliation=clone(recData());next.cases.push(c);next.active=c.id;recEvent(next.reconciliation,'selection',{dataset:recDataset(c),caseId:c.id,snapshotId:c.sourceSnapshot.id,reason:'기준 데이터 명시적 확정',rules:c.sourceSnapshot.rules});recCommit(next);return c;
}
const REC_CSV_FIELDS={year:['연도','year'],m:['월','month'],product:['제품','product'],site:['SITE','사업부','공장','site'],metric:['항목','데이터 항목','metric'],value:['수치','값','value'],unit:['단위','unit'],basis:['집계 기준','basis'],extractedAt:['추출 시점','extractedAt'],note:['비고','note']};
function recCsvMapping(headers){return Object.fromEntries(Object.entries(REC_CSV_FIELDS).map(([key,names])=>[key,headers.findIndex(h=>names.some(n=>n.toLowerCase()===h.trim().toLowerCase()))]));}
function recPrepareCsv(c,d,parsed,source,mapping,defaults){
 for(const k of ['m','product','metric','value','unit','basis'])if(!(mapping[k]>=0))throw Error(REC_CSV_FIELDS[k][0]+' 열을 연결하세요.');
 const used=Object.values(mapping).filter(x=>x>=0);if(new Set(used).size!==used.length)throw Error('CSV 열을 중복 매핑할 수 없습니다.');
 const get=(row,key)=>mapping[key]>=0?String(row[mapping[key]]??'').trim():'',entries=[];
 for(const [i,row] of parsed.rows.entries())try{
  const year=get(row,'year')?Number(get(row,'year')):defaults.year,m=csvMonth(get(row,'m'),year),site=get(row,'site'),name=get(row,'product');
  const matches=c.products.filter(p=>p.name===name&&(!site||p.site===site));if(matches.length!==1)throw Error('제품을 유일하게 식별할 수 없습니다. 공장·제품을 먼저 등록하세요.');
  const product=matches[0],label=get(row,'metric'),metric=Object.keys(REC_METRICS).find(k=>k===label||REC_METRICS[k].label===label);if(!metric)throw Error('지원 항목: '+Object.values(REC_METRICS).map(x=>x.label).join(', '));
  const text=get(row,'value'),value=text===''?null:recSignedNumber(text),extractedAt=get(row,'extractedAt')||defaults.extractedAt;
  entries.push({dataset:recDataset(c),source,year,m,product:product.id,productName:product.name,site:product.site,metric,value,unit:get(row,'unit'),basis:get(row,'basis'),extractedAt,note:get(row,'note')});
 }catch(e){throw Error((i+2)+'행: '+e.message);}
 const draft=clone(d);recWrite(draft,entries,defaults.reason);return {entries,draft,fingerprint:JSON.stringify(d),caseFingerprint:JSON.stringify(c)};
}
function recCommitCsv(p){if(p.fingerprint!==JSON.stringify(recData())||p.caseFingerprint!==JSON.stringify(active()))throw Error('미리보기 후 데이터가 변경됐습니다. 다시 확인하세요.');const next=clone(state);next.reconciliation=p.draft;recCommit(next);}
function recPrepareWideCsv(c,d,parsed,source,mapping,defaults,type){
 const p=prepareCsvImport(c,parsed,{type,mapping,mode:'new',name:'소스 검증',create:false,clear:true});
 if(p.errors.length)throw Error(p.errors.map(x=>x.line+'행: '+x.message).slice(0,5).join(' / '));
 const get=(r,k)=>mapping[k]>=0?String(r[mapping[k]]??'').trim():'',entries=[];
 for(const row of parsed.rows){const m=csvMonth(get(row,'m'),c.year),matches=p.data.products.filter(x=>x.name===get(row,'product')&&(!get(row,'site')||x.site===get(row,'site')));if(matches.length!==1)throw Error('공장·제품을 유일하게 지정하세요.');const product=matches[0],r=p.data.rows.find(x=>x.product===product.id&&x.m===m),values={};
  if(mapping.qty>=0)values.qty=r.qty;if(mapping.production>=0)values.production=r.production;
  if(type==='sales'){
   if(!(mapping.currency>=0)&&mapping.krw>=0&&(mapping.usd>=0||mapping.fx>=0))throw Error('원화·달러 단가가 함께 있으면 통화 열을 연결하세요.');
   const currency=mapping.currency>=0?get(row,'currency'):(mapping.usd>=0||mapping.fx>=0?'USD':'KRW');
   if(currency==='USD'&&(mapping.usd>=0||mapping.fx>=0)){if(!(mapping.usd>=0&&mapping.fx>=0))throw Error('USD 단가는 USD/kg와 적용환율 열을 함께 연결하세요.');values.price=r.usd===null||r.fx===null?null:r.usd*r.fx;}
   else if(mapping.krw>=0)values.price=r.krw;
   if(Object.hasOwn(values,'qty')&&Object.hasOwn(values,'price'))values.revenue=values.qty===null||values.price===null?null:values.qty*values.price;
  }
  for(const [metric,value] of Object.entries(values))entries.push({dataset:recDataset(c),source,year:c.year,m,product:product.id,productName:product.name,site:product.site,metric,value,unit:REC_METRICS[metric].unit,basis:REC_METRICS[metric].basis,extractedAt:defaults.extractedAt,note:'기존 '+CSV_SCHEMAS[type].name+' CSV 열 매핑 · 매출액은 명시된 판매량×단가'});
 }
 if(!entries.length)throw Error('판매량·판매단가 또는 생산량 열을 연결하세요.');
 const draft=clone(d);recWrite(draft,entries,defaults.reason);return {entries,draft,fingerprint:JSON.stringify(d),caseFingerprint:JSON.stringify(c)};
}
recValidate.ready=true;
function recInit(){try{if(state.reconciliation)recValidate(state.reconciliation);if(!state.cases.every(recCaseValid))throw Error('기준 데이터 스냅샷 형식이 올바르지 않습니다.');}catch(e){loadIssue='원천 데이터 검증 실패: '+e.message+' 기존 저장값은 보존됩니다.';saveBlocked=true;}}
function recSimulateSources(c,d,sources,months,metrics=Object.keys(REC_METRICS)){
 const cases=[],blocked=[];for(const source of sources)try{const p=recBuildSelection(c,d,metrics.map(metric=>({metric,source})),months);p.data.name=d.sources.find(s=>s.id===source)?.name||source;cases.push(p.data);}catch(e){blocked.push({source,reason:e.message});}
 const result=cases.length?buildScenarioComparison([c,...cases].slice(0,8),{site:'',product:'',months},c):null;
 return {result,blocked};
}
function recCaseValid(c){try{const s=c.sourceSnapshot;if(!s)return true;if(s.version!==1||!s.id||typeof s.dataset!=='string'||!Number.isFinite(Date.parse(s.at))||!Array.isArray(s.records)||!Array.isArray(s.rules)||!Array.isArray(s.months)||s.records.length>100000)return false;const sources=s.sources||[...new Set(s.records.map(r=>r.source))].map(id=>({id,name:id,active:true}));recValidate({...recEmpty(),sources,records:s.records.map(r=>({...r,version:1}))});return true;}catch{return false;}}

// Department names are editable example sources, never authoritative department bindings.
const REC_MOCK_SOURCES=[{id:'finance',name:'재무부서'},{id:'erp',name:'ERP 담당부서'},{id:'production',name:'생산부서'}];
function recIsMockSource(source){return !!source&&(source.mock===true||source.mock===undefined&&REC_MOCK_SOURCES.some(p=>p.id===source.id&&p.name===source.name));}
function recSaveSource(id,changes){
 const next=clone(state),d=next.reconciliation=clone(recData()),before=id?d.sources.find(s=>s.id===id):null;
 if(id&&!before)throw Error('소스를 찾을 수 없습니다.');
 const name=String(changes.name??before?.name??'').trim();if(!name||name.length>80)throw Error('소스명은 1~80자로 입력하세요.');
 if(d.sources.some(s=>s.id!==id&&s.name===name))throw Error('같은 이름의 소스가 있습니다.');
 const after={...(before||{}),id:id||uid(),name,active:changes.active??before?.active??true,mock:changes.mock??(before?recIsMockSource(before):false)};
 if(before)d.sources[d.sources.findIndex(s=>s.id===id)]=after;else d.sources.push(after);
 recEvent(d,'source',{source:after.id,before,after,reason:before?'소스명·설정 수정':'사용자 정의 소스 등록'});recCommit(next);return after;
}
function recEnsureMockSources(d){
 const roles={};for(const preset of REC_MOCK_SOURCES){
  let source=d.sources.find(s=>s.name===preset.name&&s.active&&recIsMockSource(s));
  if(!source){let name=preset.name;for(let i=1;d.sources.some(s=>s.name===name);i++)name=preset.name+' (목업 '+i+')';source={id:d.sources.some(s=>s.id===preset.id)?uid():preset.id,name,active:true,mock:true};d.sources.push(source);}
  roles[preset.id]=source.id;
 }return roles;
}

function recSignedNumber(text){const s=String(text).trim();if(!/^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$|^[+-]?\.\d+$/.test(s))throw Error('원천 숫자 형식을 확인하세요.');const n=Number(s.replace(/,/g,''));if(!Number.isFinite(n)||Math.abs(n)>1e15)throw Error('원천 수치 범위를 확인하세요.');return n;}

// Fill the standard demo workspace from the public template, never from user inputs.
// One migration per dataset; existing source revisions (including explicit nulls) win.
function recSeedDemoSources(){
 if(!demoMode||saveBlocked)return false;
 const c=active(),currentDataset=recDataset(c);
 if(!c.isDemo||c.demoSetId!=='chemical-v1'||c.sourceSnapshot)return false;
 const templates=JSON.parse(demoTemplateText||'null')?.cases||[];
 const shared=!c.reconciliationDataset&&!recData().records.some(r=>r.dataset===currentDataset);
 const dataset=shared?'template-source-'+c.year:currentDataset;
 if(recData().events.some(e=>e.type==='source-demo-seed'&&e.dataset===dataset))return false;
 const template=templates.find(t=>shared?t.year===c.year:t.demoTemplateId===c.demoTemplateId);
 if(!template)return false;
 const next=clone(state),d=next.reconciliation=clone(recData()),roles=recEnsureMockSources(d),latest=recLatest(d,dataset),entries=[];
 const qtyFactors={finance:Array(12).fill(1),erp:[.98,1.02,1.06,1.08,1.03,.97,.94,.99,1.04,1.09,1.06,1.02],production:[1.03,1.01,.97,.95,1.02,1.06,1.10,1.05,.99,.96,1.01,1.04]};
 const products=new Map(c.products.map(p=>[p.id,p]));
 if(shared)for(const item of next.cases){if(item.isDemo&&item.demoSetId==='chemical-v1'&&item.year===c.year&&!item.sourceSnapshot&&!item.reconciliationDataset&&templates.some(t=>t.demoTemplateId===item.demoTemplateId)&&!d.records.some(r=>r.dataset===item.id)){item.reconciliationDataset=dataset;item.reconciliationDemoSources=roles;}}
 for(const role of ['finance','erp','production']){
  const draft=clone(template);draft.id=c.id;draft.year=c.year;draft.reconciliationDataset=dataset;
  for(const row of draft.rows){const factor=qtyFactors[role][row.m-1],priceFactor=role==='finance'?1:1+.008*Math.sin(row.m*(role==='erp'?.7:1.1));
   if(row.qty!==null)row.qty*=factor;
   if(row.production!==null)row.production*=role==='finance'?1:1+(factor-1)*.7;
   if(row.krw!==null)row.krw*=priceFactor;if(row.usd!==null)row.usd*=priceFactor;
  }
  for(const record of recCaseEntries(draft,roles[role])){
   const product=products.get(record.product);if(!product||latest.has(recKey(record)))continue;
   entries.push({...record,productName:product.name,site:product.site,note:'가상'});
  }
 }
 if(entries.length){
  const seeded=recWrite(d,entries,'목업 자동 채움','목업');
  // Initial revisions have no predecessor; omit redundant optional metadata so
  // all five demo CASEs plus existing recovery/history copies fit localStorage.
  for(const r of seeded){delete r.previousId;delete r.before;delete r.createdAt;}
 }
 next.cases.find(x=>x.id===c.id).reconciliationDemoSources=roles;
 recEvent(d,'source-demo-seed',{dataset,caseId:c.id,reason:'공개 가상 템플릿으로 부서별 월별 목업 채우기',count:entries.length});
 try{recCommit(next);return true;}catch(e){toast('목업 소스를 채우지 못했습니다. '+e.message);return false;}
}
