// Depreciation is a component of manufacturing/administrative expense, never an extra deduction when included.
function bpDepConfigured(c){return c.mfgDepreciation!=null||c.sgaDepreciation!=null||c.mfgDepMode!=null||c.sgaDepMode!=null;}
function bpDepParts(c){
 if(!bpDepConfigured(c))return {configured:false,mfg:null,admin:null,total:c.depreciation,fixed:c.fixed,sga:c.sga,nonDepFixed:bpFinite(c.fixed)&&bpFinite(c.depreciation)?c.fixed-c.depreciation:null,nonDepSga:null};
 const mfg=c.mfgDepreciation,admin=c.sgaDepreciation,valid=[mfg,admin].every(bpFinite),fixed=valid&&bpFinite(c.fixed)?c.fixed+(c.mfgDepMode==='separate'?mfg:0):null,sga=valid&&bpFinite(c.sga)?c.sga+(c.sgaDepMode==='separate'?admin:0):null;
 return {configured:true,mfg,admin,total:valid?mfg+admin:null,fixed,sga,nonDepFixed:bpFinite(fixed)&&bpFinite(mfg)?fixed-mfg:null,nonDepSga:bpFinite(sga)&&bpFinite(admin)?sga-admin:null};
}
function bpDepValidate(d){
 const configured=d.costs.some(bpDepConfigured),pools=d.depreciationPools||[];
 if(!Array.isArray(pools)||pools.length>20000)throw Error('감가상각 배부 항목 형식을 확인하세요.');
 for(const r of d.rows)for(const k of ['production','hours','allocationWeight'])if(Object.hasOwn(r,k)&&r[k]!==null&&(!bpFinite(r[k])||r[k]<0))throw Error('생산량·설비 사용시간·배부 가중치는 0 이상입니다.');
 for(const c of d.costs)if(bpDepConfigured(c)){
  for(const k of ['mfgDepreciation','sgaDepreciation'])if(!bpFinite(c[k])||c[k]<0)throw Error('제조·관리 감가상각비를 각각 입력하세요. 금액이 없으면 0을 입력하세요.');
  if(!['included','separate'].includes(c.mfgDepMode)||!['included','separate'].includes(c.sgaDepMode))throw Error('감가상각비 포함 여부를 확인하세요.');
  if(!bpFinite(c.depreciation)||Math.abs(c.depreciation-c.mfgDepreciation-c.sgaDepreciation)>.001)throw Error('제조·관리 감가상각비 합계가 총액과 다릅니다.');
  if(c.mfgDepMode==='included'&&bpFinite(c.fixed)&&c.mfgDepreciation>c.fixed+.001)throw Error('제조 감가상각비가 포함 제조 고정비를 초과합니다.');
  if(c.sgaDepMode==='included'&&bpFinite(c.sga)&&c.sgaDepreciation>c.sga+.001)throw Error('관리 감가상각비가 포함 판관비를 초과합니다.');
 }
 if(configured||pools.length){const ids=new Set();for(const r of d.rows){if(!r.id||ids.has(r.id))throw Error('감가상각 배부용 판매 행 ID가 없거나 중복입니다.');ids.add(r.id);}}
 const ids=new Set(),costMap=new Map(d.costs.map(c=>[c.id,c]));
 for(const p of pools){
  if(!p.id||ids.has(p.id)||!costMap.has(p.costId))throw Error('감가상각 배부 ID·비용 연결을 확인하세요.');ids.add(p.id);
  if(!bpDepConfigured(costMap.get(p.costId)))throw Error('연결 비용의 제조·관리 감가상각비를 먼저 구분하세요.');
  if(!['mfg','admin'].includes(p.kind)||!['common','direct'].includes(p.scope)||!['none','revenue','quantity','production','hours','manual'].includes(p.basis))throw Error('감가상각 구분·귀속·배부 기준을 확인하세요.');
  if(!bpFinite(p.amount)||p.amount<0)throw Error('감가상각 배부 금액은 0 이상입니다.');
  if(p.scope==='direct'&&!p.product&&!p.customer)throw Error('직접 귀속 대상 제품 또는 고객사를 지정하세요.');
  if(p.scope==='common'&&(p.product||p.customer))throw Error('공통비는 직접 귀속 대상을 비워 두세요.');
  for(const k of ['product','customer','name'])if(p[k]!==undefined&&(typeof p[k]!=='string'||p[k].length>120))throw Error('감가상각 배부 명칭을 확인하세요.');
 }
 for(const c of d.costs)if(bpDepConfigured(c))for(const [kind,total] of [['mfg',c.mfgDepreciation],['admin',c.sgaDepreciation]])if(bpSum(pools.filter(p=>p.costId===c.id&&p.kind===kind).map(p=>p.amount))>total+.001)throw Error('감가상각 배부 항목 합계가 입력 총액을 초과합니다.');
 return true;
}
function bpDepUniverse(d,c,p){return d.rows.filter(r=>r.m===c.m&&r.entity===c.entity&&r.plant===c.plant&&!!r.intercompany===!!c.intercompany&&(!p.product||r.product===p.product)&&(!p.customer||r.customer===p.customer));}
function bpDepPoolResult(d,c,p){
 const rows=bpDepUniverse(d,c,p),shares=new Map();let reason='';
 if(p.amount===0)return {pool:p,cost:c,rows,shares,allocated:0,unallocated:0,reason};
 if(!rows.length)reason='귀속 대상 거래 없음';
 else if(rows.length===1&&p.scope==='direct'){shares.set(rows[0].id,p.amount);return {pool:p,cost:c,rows,shares,denominator:1,allocated:p.amount,unallocated:0,reason:''};}
 else if(p.basis==='none')reason='배부 기준 미설정';
 else if(['quantity','production'].includes(p.basis)&&new Set(rows.map(r=>r.unit)).size>1)reason='판매단위 혼재 · 시간·매출·가중치 기준을 사용하세요';
 const values=rows.map(r=>p.basis==='revenue'?bpRowValues(r).revenue:p.basis==='manual'?r.allocationWeight:r[p.basis]);
 if(!reason&&values.some(v=>!bpFinite(v)||v<0))reason='배부 기준값 미입력';
 const denominator=reason?null:bpSum(values);
 if(!reason&&!(denominator>0))reason='배부 분모 0';
 if(!reason){let rest=p.amount;rows.forEach((r,i)=>{const amount=i===rows.length-1?rest:p.amount*values[i]/denominator;shares.set(r.id,amount);rest-=amount;});}
 const allocated=bpSum([...shares.values()]);return {pool:p,cost:c,rows,shares,denominator,allocated,unallocated:p.amount-allocated,reason};
}
function bpDepAudit(d,selectedKind=''){
 const results=[],issues=[],pools=d.depreciationPools||[],costs=d.costs.filter(bpDepConfigured);let input=0,registered=0,allocated=0,unallocated=0;
 for(const c of costs)for(const [kind,total] of [['mfg',c.mfgDepreciation],['admin',c.sgaDepreciation]]){
  if(selectedKind&&kind!==selectedKind)continue;
  input+=total;const group=pools.filter(p=>p.costId===c.id&&p.kind===kind),sum=bpSum(group.map(p=>p.amount));registered+=sum;unallocated+=total-sum;
  if(Math.abs(total-sum)>.001)issues.push(c.plant+' '+c.m+'월 '+(kind==='mfg'?'제조':'관리')+' 배부 항목 미등록 '+fmt(total-sum)+'원');
  for(const p of group){const r=bpDepPoolResult(d,c,p);results.push(r);allocated+=r.allocated;unallocated+=r.unallocated;if(r.reason)issues.push((p.name||c.plant)+' '+c.m+'월: '+r.reason);}
 }
 const legacy=d.costs.filter(c=>!bpDepConfigured(c)&&c.depreciation>0);
 return {results,issues,input,registered,allocated,unallocated,unclassified:bpSum(legacy.map(c=>c.depreciation)),unclassifiedCount:legacy.length,reconciliation:input-allocated-unallocated,complete:issues.length===0&&legacy.length===0};
}
function bpDepSignature(d,kind=''){
 // Approval covers the cost classification and attribution rules; driver value edits recalculate using the same approved rule.
 const raw=JSON.stringify([d.costs.map(c=>[c.id,c.m,c.entity,c.plant,c.intercompany,...(kind?[c[kind==='mfg'?'mfgDepreciation':'sgaDepreciation'],c[kind==='mfg'?'mfgDepMode':'sgaDepMode']]:[c.mfgDepreciation,c.sgaDepreciation,c.mfgDepMode,c.sgaDepMode])]),(d.depreciationPools||[]).filter(p=>!kind||p.kind===kind).map(p=>[p.id,p.costId,p.kind,p.amount,p.scope,p.basis,p.product||'',p.customer||'']),d.rows.map(r=>[r.id,r.m,r.entity,r.plant,r.customer,r.product,r.unit,r.intercompany])]);let a=2166136261,b=5381;for(let i=0;i<raw.length;i++){a=Math.imul(a^raw.charCodeAt(i),16777619);b=Math.imul(b,33)^raw.charCodeAt(i);}return (a>>>0).toString(16)+'-'+(b>>>0).toString(16);
}
function bpDepApproved(d,kind=''){
 if(d.depreciationApproval&&d.depreciationApproval===bpDepSignature(d))return true;
 if(kind)return !!d.depreciationApprovals?.[kind]&&d.depreciationApprovals[kind].signature===bpDepSignature(d,kind);
 return ['mfg','admin'].every(k=>bpDepApproved(d,k));
}
function bpDepPreserveApprovals(d){
 if(!d.depreciationApproval||d.depreciationApproval!==bpDepSignature(d))return;
 d.depreciationApprovals=Object.fromEntries(['mfg','admin'].map(kind=>[kind,{signature:bpDepSignature(d,kind),at:d.depreciationApprovedAt||''}]));
}
function bpDepApprove(d,kind=''){
 if(kind&&!['mfg','admin'].includes(kind))throw Error('감가상각 구분을 확인하세요.');
 bpDepValidate(d);const a=bpDepAudit(d,kind);if(!a.complete||Math.abs(a.unallocated)>.001)throw Error(a.issues[0]||'합산 감가상각비를 제조·관리로 구분하세요.');
 const at=new Date().toISOString();
 if(kind){d.depreciationApprovals=d.depreciationApprovals||{};d.depreciationApprovals[kind]={signature:bpDepSignature(d,kind),at};}
 else {d.depreciationApproval=bpDepSignature(d);d.depreciationApprovedAt=at;}
 return a;
}
function bpDepExpense(d,scope,kind,approved=null){
 if(approved===null)approved=bpDepApproved(d);const costs=bpCostRows(d,scope),detail=!!(scope.customer||scope.product),selectedIds=new Set(bpRows(d,scope).map(r=>r.id));
 if(!detail)return bpStrict(costs.map(c=>bpDepParts(c)[kind==='mfg'?'fixed':'sga']));
 const pieces=[];
 for(const c of costs){
  if(!bpDepConfigured(c)){
   if(d.allocation!=='revenue')return null;
   const s={...scope,customer:'',product:'',entity:c.entity,plant:c.plant,m:c.m,months:[c.m]},total=bpAggregateRevenue(d,s),part=bpAggregateRevenue(d,{...s,customer:scope.customer,product:scope.product}),amount=c[kind==='mfg'?'fixed':'sga'];
   pieces.push(bpFinite(amount)&&bpFinite(part)&&total>0?amount*part/total:amount===0?0:null);continue;
  }
  const parts=bpDepParts(c),nonDep=parts[kind==='mfg'?'nonDepFixed':'nonDepSga'],dep=parts[kind==='mfg'?'mfg':'admin'];
  let residual=0;
  if(!bpFinite(nonDep))return null;
  if(nonDep>0){if(d.allocation!=='revenue')return null;const universe=bpDepUniverse(d,c,{}),vals=universe.map(r=>bpRowValues(r).revenue),den=bpStrict(vals),part=bpStrict(universe.filter(r=>selectedIds.has(r.id)).map(r=>bpRowValues(r).revenue));if(!(den>0)||!bpFinite(part))return null;residual=nonDep*part/den;}
  if(dep>0){if(!approved)return null;const pools=(d.depreciationPools||[]).filter(p=>p.costId===c.id&&p.kind===kind);if(Math.abs(bpSum(pools.map(p=>p.amount))-dep)>.001)return null;for(const p of pools){const r=bpDepPoolResult(d,c,p);if(r.reason)return null;residual+=bpSum([...r.shares.entries()].filter(([id])=>selectedIds.has(id)).map(([,v])=>v));}}
  pieces.push(residual);
 }
 return bpStrict(pieces);
}
function bpDepAmount(d,scope={},approved=null){
 if(approved===null)approved=bpDepApproved(d);const costs=bpCostRows(d,scope);if(!scope.customer&&!scope.product)return bpStrict(costs.map(c=>bpDepParts(c).total));
 const ids=new Set(bpRows(d,scope).map(r=>r.id)),pieces=[];
 for(const c of costs){if(!bpDepConfigured(c)){if(d.allocation!=='revenue')return null;const s={...scope,customer:'',product:'',entity:c.entity,plant:c.plant,m:c.m,months:[c.m]},den=bpAggregateRevenue(d,s),part=bpAggregateRevenue(d,{...s,customer:scope.customer,product:scope.product});pieces.push(den>0&&bpFinite(part)&&bpFinite(c.depreciation)?c.depreciation*part/den:c.depreciation===0?0:null);continue;}
  if(c.depreciation===0){pieces.push(0);continue;}if(!approved)return null;const pools=(d.depreciationPools||[]).filter(p=>p.costId===c.id);if(Math.abs(bpSum(pools.map(p=>p.amount))-c.depreciation)>.001)return null;
  for(const p of pools){const r=bpDepPoolResult(d,c,p);if(r.reason)return null;pieces.push(bpSum([...r.shares].filter(([id])=>ids.has(id)).map(([,v])=>v)));}
 }
 return bpStrict(pieces);
}
function bpDepConfirmRequired(d){return d.costs.some(bpDepConfigured)&&(d.costs.some(c=>c.depreciation>0)||d.depreciationPools?.length);}
function bpDepSetCost(d,id,values){
 const c=d.costs.find(c=>c.id===id);if(!c)throw Error('비용 행을 선택하세요.');Object.assign(c,values);c.depreciation=c.mfgDepreciation+c.sgaDepreciation;delete d.depreciationApproval;d.validated=false;bpValidate(d);return c;
}
function bpDepAddCommon(d,c,kind,amount,basis){if(!amount)return;d.depreciationPools=d.depreciationPools||[];d.depreciationPools.push({id:uid(),costId:c.id,kind,amount,scope:'common',basis,product:'',customer:'',name:(kind==='mfg'?'제조':'관리')+' 공통 감가상각'});}
