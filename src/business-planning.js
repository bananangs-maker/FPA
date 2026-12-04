// Integrated business planning. Pure, local calculations; no company inputs leave the browser.
const BP_DIMS={entity:'법인',plant:'공장',customer:'고객사',product:'품명',m:'월'};
const BP_METRICS={revenue:'매출액',quantity:'판매량',price:'판매단가',variableCost:'변동원가',manufacturingCost:'제조원가',unitCost:'단위 제조원가',grossProfit:'매출총이익',cm:'공헌이익',ebitda:'EBITDA',op:'영업이익',margin:'영업이익률',sga:'판매관리비'};
const BP_EFFECTS={volume:'물량',mix:'제품 믹스',price:'판가',cost:'변동원가',fx:'환율',fixed:'고정비·판관비',new:'신규',lost:'이탈',other:'미분해'};
function bpCopy(x){return JSON.parse(JSON.stringify(x));}
function bpSum(a){return a.reduce((s,x)=>s+x,0);}
function bpFinite(x){return typeof x==='number'&&Number.isFinite(x);}
function bpStrict(a){return a.every(bpFinite)?bpSum(a):null;}
function bpRate(b,a){return bpFinite(a)&&bpFinite(b)&&a!==0?(b-a)/Math.abs(a)*100:null;}
function bpKey(r){return JSON.stringify([r.m,r.entity,r.plant,r.customer,r.product,r.unit,r.intercompany===true]);}
function bpNumber(value){if(value===null||value===undefined||String(value).trim()==='')return null;const n=Number(String(value).replace(/,/g,''));if(!Number.isFinite(n)||Math.abs(n)>1e15)throw Error('숫자 범위를 확인하세요.');return n;}
function bpValidate(d){
 if(!d||!d.id||!Number.isInteger(d.year)||d.year<2000||d.year>2200||!['실적','전망','계획','목표'].includes(d.kind)||!Array.isArray(d.rows)||!Array.isArray(d.costs)||d.rows.length>10000)throw Error('데이터 형식을 확인하세요.');
 const seen=new Set(),plants=new Map(),units=new Map();
 for(const r of d.rows){
  if(!Number.isInteger(r.m)||r.m<1||r.m>12)throw Error('월은 1~12입니다.');
  for(const k of ['entity','plant','customer','product','unit','currency','costCurrency'])if(typeof r[k]!=='string'||!r[k].trim()||r[k].length>120)throw Error(k+' 코드·명칭을 확인하세요. 상위 집계는 미배정으로 입력하세요.');
  if(!['kg','ton','EA'].includes(r.unit))throw Error('판매단위는 kg, ton, EA입니다.');
  const pk=JSON.stringify([r.entity,r.plant]);if(plants.has(r.plant)&&plants.get(r.plant)!==r.entity)throw Error('공장 코드는 법인별로 고유해야 합니다.');plants.set(r.plant,r.entity);
  if(units.has(r.product)&&units.get(r.product)!==r.unit)throw Error('동일 품명의 판매단위가 다릅니다. 단위를 환산하거나 품명 코드를 구분하세요.');units.set(r.product,r.unit);
  for(const k of ['quantity','price','unitVariableCost','fx','costFx'])if(r[k]!==null&&(!bpFinite(r[k])||r[k]<0||(k.endsWith('Fx')||k==='fx')&&r[k]===0))throw Error(k+'에 음수·잘못된 수치가 있습니다.');
  if((r.currency==='KRW'&&r.fx!==1)||(r.costCurrency==='KRW'&&r.costFx!==1))throw Error('KRW 환율은 1입니다.');
  if(seen.has(bpKey(r)))throw Error('동일 월·법인·공장·고객사·품명 데이터가 중복입니다.');seen.add(bpKey(r));
 }
 const costs=new Set();for(const c of d.costs){if(!c.id||costs.has(c.id)||!Number.isInteger(c.m)||c.m<1||c.m>12||!c.entity||!c.plant)throw Error('비용 ID·월·귀속을 확인하세요.');costs.add(c.id);for(const k of ['fixed','sga','depreciation'])if(c[k]!==null&&(!bpFinite(c[k])||c[k]<0))throw Error('비용은 0 이상의 원화입니다.');if(bpFinite(c.depreciation)&&bpFinite(c.fixed)&&bpFinite(c.sga)&&c.depreciation>c.fixed+c.sga)throw Error('감가상각비는 고정비·판관비 합계의 부분집합입니다.');}
 return true;
}
function bpRows(d,scope={}){return d.rows.filter(r=>(!scope.external||!r.intercompany)&&Object.keys(BP_DIMS).every(k=>!scope[k]||String(r[k])===String(scope[k]))&&(!scope.months||scope.months.includes(r.m)));}
function bpRowValues(r){const revenue=[r.quantity,r.price,r.fx].every(bpFinite)?r.quantity*r.price*r.fx:null,variableCost=[r.quantity,r.unitVariableCost,r.costFx].every(bpFinite)?r.quantity*r.unitVariableCost*r.costFx:null;return {revenue,variableCost,cm:bpFinite(revenue)&&bpFinite(variableCost)?revenue-variableCost:null};}
function bpCostRows(d,scope={}){return d.costs.filter(c=>(!scope.external||!c.intercompany)&&(!scope.entity||c.entity===scope.entity)&&(!scope.plant||c.plant===scope.plant)&&(!scope.m||c.m===+scope.m)&&(!scope.months||scope.months.includes(c.m)));}
function bpAggregate(d,scope={}){
 const rows=bpRows(d,scope),v=rows.map(bpRowValues),units=[...new Set(rows.map(r=>r.unit))],complete=rows.length>0||bpCostRows(d,scope).length>0;
 const revenue=complete?bpStrict(v.map(r=>r.revenue)):null,variableCost=complete?bpStrict(v.map(r=>r.variableCost)):null;
 const quantity=complete&&units.length===1?bpStrict(rows.map(r=>r.quantity)):null,cm=bpFinite(revenue)&&bpFinite(variableCost)?revenue-variableCost:null;
 const detail=!!(scope.customer||scope.product),costs=bpCostRows(d,scope),allCosts=bpCostRows(d,{...scope,customer:'',product:''});
 const missingOverhead=rows.some(r=>!allCosts.some(c=>c.entity===r.entity&&c.plant===r.plant&&c.m===r.m));
 let fixed=missingOverhead?null:bpStrict(costs.map(c=>c.fixed)),sga=missingOverhead?null:bpStrict(costs.map(c=>c.sga)),depreciation=missingOverhead?null:bpStrict(costs.map(c=>c.depreciation)),allocated=false;
 if(detail){
  if(d.allocation==='revenue'&&!missingOverhead){
   const alloc=k=>bpStrict(allCosts.map(c=>{const group={...scope,customer:'',product:'',entity:c.entity,plant:c.plant,m:c.m,months:[c.m]},total=bpAggregateRevenue(d,group),part=bpAggregateRevenue(d,{...group,customer:scope.customer,product:scope.product});if(!bpFinite(c[k])||!bpFinite(total)||!bpFinite(part)||total<=0)return c[k]===0?0:null;return c[k]*part/total;}));
   fixed=alloc('fixed');sga=alloc('sga');depreciation=alloc('depreciation');allocated=true;
  }else fixed=sga=depreciation=null;
 }
 const manufacturingCost=bpFinite(variableCost)&&bpFinite(fixed)?variableCost+fixed:null,grossProfit=bpFinite(revenue)&&bpFinite(manufacturingCost)?revenue-manufacturingCost:null;
 const op=bpFinite(grossProfit)&&bpFinite(sga)?grossProfit-sga:null,ebitda=bpFinite(op)&&bpFinite(depreciation)?op+depreciation:null;
 return {revenue,variableCost,cm,quantity,price:quantity>0&&bpFinite(revenue)?revenue/quantity:null,fixed,sga,depreciation,manufacturingCost,grossProfit,unitCost:quantity>0&&bpFinite(manufacturingCost)?manufacturingCost/quantity:null,op,ebitda,margin:revenue!==0&&bpFinite(revenue)&&bpFinite(op)?op/revenue*100:null,units,rows:rows.length,allocated,missing:v.filter(x=>x.cm===null).length};
}
function bpAggregateRevenue(d,scope){const rows=bpRows(d,scope);return rows.length?bpStrict(rows.map(r=>bpRowValues(r).revenue)):0;}
function bpBridge(a,b,scope={},metric='op'){
 bpValidate(a);bpValidate(b);if(!['revenue','cm','op','ebitda'].includes(metric))throw Error('요인 분해는 매출액·공헌이익·영업이익·EBITDA를 지원합니다.');
 const start=bpAggregate(a,scope),end=bpAggregate(b,scope),effects=Object.fromEntries(Object.keys(BP_EFFECTS).map(k=>[k,0])),ar=new Map(bpRows(a,scope).map(r=>[bpKey(r),r])),br=new Map(bpRows(b,scope).map(r=>[bpKey(r),r])),common=[],issues=[];
 for(const k of new Set([...ar.keys(),...br.keys()])){
  const x=ar.get(k),y=br.get(k),xv=x&&bpRowValues(x),yv=y&&bpRowValues(y),cm=r=>metric==='revenue'?r.revenue:r.cm;
  if(!x){if(bpFinite(cm(yv)))effects.new+=cm(yv);else issues.push('신규 값 누락');continue;}
  if(!y){if(bpFinite(cm(xv)))effects.lost-=cm(xv);else issues.push('이탈 값 누락');continue;}
  if(!bpFinite(cm(xv))||!bpFinite(cm(yv))){issues.push('공통 거래 값 누락');continue;}
  if(x.currency!==y.currency||metric!=='revenue'&&x.costCurrency!==y.costCurrency){issues.push('거래통화 변경 · 미분해');continue;}
  if(x.quantity===0||y.quantity===0){effects.volume+=(y.quantity-x.quantity)*(x.price*x.fx-(metric==='revenue'?0:x.unitVariableCost*x.costFx));effects.price+=y.quantity*(y.price-x.price)*x.fx;if(metric!=='revenue')effects.cost+=y.quantity*(x.unitVariableCost-y.unitVariableCost)*x.costFx;effects.fx+=y.quantity*y.price*(y.fx-x.fx)-(metric==='revenue'?0:y.quantity*y.unitVariableCost*(y.costFx-x.costFx));continue;}
  common.push([x,y]);
 }
 const groups=new Map();for(const pair of common){const key=JSON.stringify([pair[0].m,pair[0].unit]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(pair);}
 for(const pairs of groups.values()){
  const q0=bpSum(pairs.map(([x])=>x.quantity)),q1=bpSum(pairs.map(([,y])=>y.quantity)),m0=bpSum(pairs.map(([x])=>x.quantity*(x.price*x.fx-(metric==='revenue'?0:x.unitVariableCost*x.costFx))));
  const volume=q0>0?(q1-q0)*m0/q0:0;effects.volume+=volume;
  const totalVolume=bpSum(pairs.map(([x,y])=>(y.quantity-x.quantity)*(x.price*x.fx-(metric==='revenue'?0:x.unitVariableCost*x.costFx))));effects.mix+=totalVolume-volume;
  for(const [x,y] of pairs){effects.price+=y.quantity*(y.price-x.price)*x.fx;if(metric!=='revenue')effects.cost+=y.quantity*(x.unitVariableCost-y.unitVariableCost)*x.costFx;effects.fx+=y.quantity*y.price*(y.fx-x.fx)-(metric==='revenue'?0:y.quantity*y.unitVariableCost*(y.costFx-x.costFx));}
 }
 if(['op','ebitda'].includes(metric)&&[start.fixed,start.sga,end.fixed,end.sga].every(bpFinite)){effects.fixed=start.fixed+start.sga-end.fixed-end.sga;if(metric==='ebitda'&&[start.depreciation,end.depreciation].every(bpFinite))effects.fixed+=end.depreciation-start.depreciation;}
 const delta=bpFinite(start[metric])&&bpFinite(end[metric])?end[metric]-start[metric]:null;
 effects.other=delta===null?null:delta-bpSum(Object.entries(effects).filter(([k])=>k!=='other').map(([,v])=>v));
 const residual=delta===null?null:delta-bpSum(Object.values(effects));return {metric,start,end,delta,effects,residual,issues};
}
function bpGroupCompare(a,b,dim,scope={},metric='op'){
 const keys=[...new Set([...bpRows(a,scope),...bpRows(b,scope)].map(r=>String(r[dim])))];
 if(['entity','plant','m'].includes(dim))for(const c of [...bpCostRows(a,scope),...bpCostRows(b,scope)])if(!keys.includes(String(c[dim])))keys.push(String(c[dim]));
 const totalA=bpAggregate(a,scope)[metric],totalB=bpAggregate(b,scope)[metric],total=bpFinite(totalA)&&bpFinite(totalB)?totalB-totalA:null;
 return keys.map(key=>{const s={...scope,[dim]:dim==='m'?+key:key},x=bpAggregate(a,s),y=bpAggregate(b,s);let av=x[metric],bv=y[metric];
  // An absent group is a true structural zero only if it has no rows or costs.
  if(!x.rows&&!bpCostRows(a,s).length)av=0;if(!y.rows&&!bpCostRows(b,s).length)bv=0;
  const delta=bpFinite(av)&&bpFinite(bv)?bv-av:null;return {key,a:av,b:bv,delta,rate:bpRate(bv,av),contribution:total&&bpFinite(delta)?delta/total*100:null};});
}
function bpDemo(){
 const make=(year,kind)=>{const d={id:'bp-demo-'+year,name:year+' '+kind+' · 가상 제조그룹',year,kind,version:'v1',source:'재무부서 목업',mock:true,validated:false,allocation:'none',rows:[],costs:[]};
  for(let lane=0;lane<48;lane++)for(let m=1;m<=12;m++){
   if(year===2026&&lane===47||year===2027&&lane===46)continue;
   const e=(lane+Math.floor(lane/24))%4,p=e+4*(Math.floor(lane/4)%2),product=lane%24,unit=product%6===0?'EA':'kg',usd=lane%5===0;
   const q=(14000+lane*460)*(1+.1*Math.sin(m))*(year===2027?(lane%4===0?1.24:lane%4===1?.8:1.1):1),price=(usd?4.2+product*.13:4800+product*110)*(year===2027?(lane%3===0?1.08:.99):1);
   d.rows.push({id:year+'-'+lane+'-'+m,m,entity:'가상 '+['알파','베타','감마','델타'][e]+'법인',plant:'가상 '+(p+1)+'공장',customer:lane===47?'신규 고객 17':lane===46?'중단 고객 18':'고객 '+String(lane%16+1).padStart(2,'0'),product:lane===47?'신규 제품 25':lane===46?'단종 제품 26':'제품 '+String(product+1).padStart(2,'0'),unit,quantity:q,price,unitVariableCost:(usd?2.9+product*.07:3000+product*75)*(year===2027?(lane%3===1?1.15:.97):1),currency:usd?'USD':'KRW',fx:usd?(year===2027?1380:1320):1,costCurrency:usd?'USD':'KRW',costFx:usd?(year===2027?1380:1320):1,intercompany:lane===45});
  }
  for(let p=0;p<8;p++)for(let m=1;m<=12;m++)d.costs.push({id:'cost-'+p+'-'+m,m,entity:'가상 '+['알파','베타','감마','델타'][p%4]+'법인',plant:'가상 '+(p+1)+'공장',fixed:(10000000+p*200000)*(year===2027?1.04:1),sga:4000000*(year===2027?.98:1),depreciation:2000000,intercompany:false});return d;};
 const a=make(2026,'실적'),b=make(2027,'전망'),actual=bpCopy(b);actual.id='bp-demo-2027-actual';actual.kind='실적';actual.name='2027 상반기 가상 실적';actual.rows=actual.rows.filter(r=>r.m<=6).map(r=>({...r,quantity:r.quantity*.96}));actual.costs=actual.costs.filter(r=>r.m<=6);return {schema:1,datasets:[a,b,actual],plans:[],causes:{}};
}
function bpStore(){if(!state.businessPlanning){state.businessPlanning=demoMode?bpDemo():{schema:1,datasets:[],plans:[],causes:{}};}const s=state.businessPlanning;if(s.schema!==1||!Array.isArray(s.datasets)||!Array.isArray(s.plans))throw Error('경영계획 저장 형식을 확인하세요. JSON 백업을 보관하세요.');return s;}
function bpSave(){if(!save())throw Error(document.getElementById('toast')?.textContent||'저장에 실패했습니다. JSON 백업을 저장하세요.');}
function bpFind(id){const d=bpStore().datasets.find(d=>d.id===id);if(!d)throw Error('데이터 버전을 선택하세요.');return d;}
function bpDatasetEditable(d){if(d.locked||bpStore().plans.some(p=>p.status==='확정'&&(p.baseId===d.id||p.forecastId===d.id)))throw Error('확정 계획에서 참조하는 데이터입니다. 복제해 수정하세요.');}
function bpNewPlan(a,b){return {id:uid(),name:b.year+' 경영계획',baseId:a.id,forecastId:b.id,status:'작성',target:null,allocations:{},tasks:[],kpis:[],createdAt:new Date().toISOString()};}
function bpTaskScope(t){return {entity:t.entity||'',plant:t.plant||'',customer:t.customer||'',product:t.product||'',months:t.month? [+t.month]:undefined,external:true};}
function bpSimulation(forecast,tasks,kpis=[],factor=1){
 const d=bpCopy(forecast),seen=new Set(),problems=[],effects=[];
 for(const task of tasks){if(seen.has(task.id))throw Error('개선 과제 ID가 중복입니다.');seen.add(task.id);if(!['확정','진행','완료'].includes(task.status))continue;
  const linked=kpis.filter(k=>k.taskId===task.id&&k.driver===true);if(linked.length>1)throw Error('한 과제의 재무 실행지표는 하나로 연결하세요.');
  const raw=linked.length?linked[0].target:task.value;if(!bpFinite(raw)){problems.push(task.name+': 목표값 미입력');continue;}
  const value=raw*factor,scope=bpTaskScope(task),rows=bpRows(d,scope),before=bpAggregate(d,{external:true}).op;
  if(task.driver==='manual'){problems.push(task.name+': 수동 추정액은 손익 미반영');continue;}
  if(!rows.length){problems.push(task.name+': 거래 대상 없음');continue;}
  if(['volume','price','cost'].includes(task.driver)){
   if(value< -100){problems.push(task.name+': -100% 미만');continue;}const field={volume:'quantity',price:'price',cost:'unitVariableCost'}[task.driver];
   if(rows.some(r=>!bpFinite(r[field]))){problems.push(task.name+': 입력 누락');continue;}
   for(const r of rows)r[field]*=1+value/100;
  }else if(task.driver==='fixed'){
   if(task.customer||task.product){problems.push(task.name+': 고정비 절감은 법인·공장 단위로 지정');continue;}
   const costs=bpCostRows(d,scope),total=bpStrict(costs.map(c=>c.fixed));if(!bpFinite(total)||value<0||value>total||costs.some(c=>c.fixed-c.depreciation<value*(c.fixed/total))){problems.push(task.name+': 감가상각비를 제외한 고정비 내 절감액 필요');continue;}for(const c of costs)c.fixed-=total?value*c.fixed/total:0;
  }else{problems.push(task.name+': 재무 환산식 미등록');continue;}
  const after=bpAggregate(d,{external:true}).op;effects.push({id:task.id,name:task.name,amount:bpFinite(before)&&bpFinite(after)?after-before:null});
 }
 return {dataset:d,summary:bpAggregate(d,{external:true}),effects,problems};
}
function bpPlanSummary(p){const a=bpFind(p.baseId),b=bpFind(p.forecastId),sim=bpSimulation(b,p.tasks,p.kpis),base=bpAggregate(a,{external:true}),forecast=bpAggregate(b,{external:true}),allocated=Object.keys(p.allocations).length?bpStrict(Object.values(p.allocations)):null,target=p.target;
 return {base,forecast,sim,target,improvement:bpFinite(sim.summary.op)&&bpFinite(forecast.op)?sim.summary.op-forecast.op:null,gap:bpFinite(target)&&bpFinite(sim.summary.op)?target-sim.summary.op:null,allocationGap:bpFinite(target)&&bpFinite(allocated)?target-allocated:null,attainment:target>0&&bpFinite(sim.summary.op)?sim.summary.op/target*100:null};}
function bpKpiAchievement(k){if(!bpFinite(k.actual)||!bpFinite(k.target))return null;if(k.direction==='down')return k.actual===0?(k.target>=0?100:null):k.target/k.actual*100;return k.target===0?null:k.actual/k.target*100;}
function bpClosePlan(p){
 if(p.status==='확정')throw Error('이미 확정된 경영계획입니다.');const a=bpFind(p.baseId),b=bpFind(p.forecastId);bpValidate(a);bpValidate(b);
 if(!a.validated||!b.validated)throw Error('기준·비교 데이터 검증을 먼저 확정하세요.');const s=bpPlanSummary(p),bridge=bpBridge(a,b,{external:true});
 if(!bpFinite(s.target)||!bpFinite(s.sim.summary.op)||s.sim.problems.length||bridge.delta===null||Math.abs(bridge.effects.other)>.01||Math.abs(bridge.residual)>.01)throw Error('누락·미분해·시뮬레이션 경고를 해결하세요.');
 if(Math.abs(s.gap)>.01||Math.abs(s.allocationGap)>.01)throw Error('잔여 GAP과 목표 배분 차액을 0으로 조정하세요.');
 if(p.tasks.some(t=>['확정','진행','완료'].includes(t.status)&&(!t.department||!t.evidence)))throw Error('확정 과제에 담당 부서와 근거를 입력하세요.');
 if(!p.kpis.length||p.kpis.some(k=>!k.name||!k.department||!bpFinite(k.target)))throw Error('KPI 이름·담당 부서·목표를 확인하세요.');
 const result=bpCopy(s);delete result.sim.dataset;
 const snapshot=bpCopy({plan:{...p,status:'확정'},base:bpPack(a),forecast:bpPack(b),result,bridge,final:bpPack(simFinal(s)),confirmedAt:new Date().toISOString()});p.snapshot=snapshot;p.status='확정';p.confirmedAt=snapshot.confirmedAt;a.locked=b.locked=true;return snapshot;
}
function simFinal(summary){return summary.sim.dataset;}
function bpReportData(p){if(p.status==='확정'){const r=bpCopy(p.snapshot);r.base=bpUnpack(r.base);r.forecast=bpUnpack(r.forecast);r.final=bpUnpack(r.final);return r;}const s=bpPlanSummary(p);return bpCopy({plan:p,base:bpFind(p.baseId),forecast:bpFind(p.forecastId),result:s,bridge:bpBridge(bpFind(p.baseId),bpFind(p.forecastId),{external:true}),final:s.sim.dataset});}
function bpFromCase(c){
 const model=calculate(c),d={id:uid(),name:c.scenario+' / '+c.name,year:c.year,kind:c.kind==='실적'?'실적':c.kind==='추정'?'전망':'계획',version:'CASE 복사',source:'기존 손익 엔진 · '+c.id,sourceCaseId:c.id,mock:!!c.isDemo,allocation:'revenue',validated:false,rows:[],costs:[]};
 // Preserve calculated allocated costs, but never invent entity or customer information.
 for(const r of model.rows){const p=c.products.find(p=>p.id===r.product);d.rows.push({id:uid(),m:r.m,entity:'법인 미배정',plant:r.site||p?.site||'공장 미배정',customer:'고객 미배정',product:p?.name||r.product,unit:'kg',quantity:r.qty,price:r.qty>0?r.revenue/r.qty:0,unitVariableCost:r.qty>0?r.material/r.qty:0,currency:'KRW',fx:1,costCurrency:'KRW',costFx:1,intercompany:false});}
 // Aggregated cost bridge uses the exact accounting output, without adding its fixed costs twice.
 for(const site of c.sites)for(let m=1;m<=12;m++){const r=model.rows.filter(r=>r.site===site.name&&r.m===m),s=aggregate(r);d.costs.push({id:uid(),m,entity:'법인 미배정',plant:site.name,fixed:s.cogs-s.material,sga:s.sg,depreciation:s.ebitda-s.op,intercompany:false});}
 bpValidate(d);return d;
}

function bpValidateStore(s){
 if(s.schema!==1||!Array.isArray(s.datasets)||!Array.isArray(s.plans)||!s.causes||typeof s.causes!=='object'||s.datasets.length>100||s.plans.length>100)throw Error('경영계획 백업 형식 오류');
 const ids=new Set();for(const d of s.datasets){bpValidate(d);if(ids.has(d.id))throw Error('데이터 ID 중복');ids.add(d.id);}
 const plans=new Set();for(const p of s.plans){if(!p.id||plans.has(p.id)||!ids.has(p.baseId)||!ids.has(p.forecastId)||!Array.isArray(p.tasks)||!Array.isArray(p.kpis)||!p.allocations||!['작성','확정'].includes(p.status))throw Error('계획 참조·구조 오류');plans.add(p.id);if(p.status==='확정'){if(!p.snapshot?.final||!p.snapshot?.plan||!p.snapshot?.result)throw Error('확정 스냅샷 누락');bpValidate(bpUnpack(p.snapshot.final));}}
 return true;
}

function bpPack(d){const x=bpCopy(d);for(const table of ['rows','costs']){const rows=x[table],columns=[...new Set(rows.flatMap(r=>Object.keys(r)))];x[table]={columns,data:columns.map(k=>{const v=rows.map(r=>r[k]??null),unique=[...new Set(v)];return v.every(x=>typeof x==='string')&&unique.length<v.length/2?{dictionary:unique,indices:v.map(x=>unique.indexOf(x))}:v;})};}x.packed=2;return x;}
function bpUnpack(d){if(!d?.packed)return bpCopy(d);const x=bpCopy(d);for(const table of ['rows','costs']){const t=x[table];if(x.packed===1)x[table]=t.values.map(values=>Object.fromEntries(t.columns.map((k,i)=>[k,values[i]])));else{const columns=t.data.map(c=>Array.isArray(c)?c:c.indices.map(i=>c.dictionary[i])),n=columns[0]?.length||0;x[table]=Array.from({length:n},(_,i)=>Object.fromEntries(t.columns.map((k,j)=>[k,columns[j][i]])));}}delete x.packed;return x;}
function bpSerializeState(s){if(!s.businessPlanning)return JSON.stringify(s);const ext={...s.businessPlanning,datasets:s.businessPlanning.datasets.map(bpPack),storageEncoding:1};return JSON.stringify({...s,businessPlanning:ext});}
function bpDecodeState(s){if(s?.businessPlanning?.storageEncoding){s.businessPlanning.datasets=s.businessPlanning.datasets.map(bpUnpack);delete s.businessPlanning.storageEncoding;}return s;}
