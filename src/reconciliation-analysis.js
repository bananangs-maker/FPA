// Read-only monthly analytics. null denotes unavailable data, never an imputed zero.
function raMonth(key){if(!/^\d{4}-\d{2}$/.test(key))return null;const [y,m]=key.split('-').map(Number);return y>=2000&&y<=2200&&m>=1&&m<=12?y*12+m-1:null;}
function raPeriod(n){return Math.floor(n/12)+'-'+String(n%12+1).padStart(2,'0');}
function raPeriods(start,end){const a=raMonth(start),b=raMonth(end);if(a===null||b===null||a>b||b-a>119)throw Error('분석 기간은 시작월부터 종료월까지 최대 120개월입니다.');return Array.from({length:b-a+1},(_,i)=>raPeriod(a+i));}
function raRate(value,base){return Number.isFinite(value)&&Number.isFinite(base)&&base!==0?(value-base)/Math.abs(base)*100:null;}
function raMean(xs){return xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;}
function raStd(xs){const m=raMean(xs);return m===null?null:Math.sqrt(raMean(xs.map(x=>(x-m)**2)));}
function raCorrelation(pairs){
 if(pairs.length<2)return null;const a=raMean(pairs.map(p=>p[0])),b=raMean(pairs.map(p=>p[1]));let xx=0,yy=0,xy=0;
 for(const [x,y] of pairs){xx+=(x-a)**2;yy+=(y-b)**2;xy+=(x-a)*(y-b);}return xx===0||yy===0?null:Math.max(-1,Math.min(1,xy/Math.sqrt(xx*yy)));
}
function raPair(base,compare,periods,tolerance){
 const rows=periods.map((period,i)=>{const a=base[i],b=compare[i],valid=Number.isFinite(a)&&Number.isFinite(b);return {period,base:a,compare:b,delta:valid?b-a:null,rate:raRate(b,a)};});
 const valid=rows.filter(r=>r.delta!==null),rates=rows.filter(r=>r.rate!==null),latest=rates.at(-1)||null;
 const maxAmount=valid.reduce((a,b)=>!a||Math.abs(b.delta)>Math.abs(a.delta)?b:a,null),maxRate=rates.reduce((a,b)=>!a||Math.abs(b.rate)>Math.abs(a.rate)?b:a,null);
 const prev=latest?rows[rows.indexOf(latest)-1]:null;
 for(let i=0;i<rows.length;i++){const r=rows[i],p=rows[i-1];r.change=p?.delta!==null&&p?.delta!==undefined&&r.delta!==null?Math.abs(r.delta)-Math.abs(p.delta):null;}
 return {rows,valid:valid.length,rateCount:rates.length,meanAbs:raMean(rates.map(r=>Math.abs(r.rate))),maxRate,maxAmount,latest,rateChange:latest&&prev?.rate!==null&&prev?.rate!==undefined?latest.rate-prev.rate:null,exceeded:rates.filter(r=>Math.abs(r.rate)>tolerance).length,correlation:raCorrelation(valid.map(r=>[r.base,r.compare])),volatility:raStd(rates.map(r=>r.rate))};
}
function raSeriesStats(series,periods,lookup){const xs=series.filter(Number.isFinite),i=series.findIndex(Number.isFinite),j=series.findLastIndex(Number.isFinite),last=j>=0?series[j]:null,n=j>=0?raMonth(periods[j]):null;return {count:xs.length,mean:raMean(xs),max:xs.length?Math.max(...xs):null,min:xs.length?Math.min(...xs):null,growth:i>=0?raRate(last,series[i]):null,first:i>=0?periods[i]:null,last:j>=0?periods[j]:null,mom:n===null?null:raRate(last,lookup(raPeriod(n-1))),yoy:n===null?null:raRate(last,lookup(raPeriod(n-12)))};}
function raBuild(d,c,opts){
 const metric=REC_METRICS[opts.metric];if(!metric)throw Error('지원하는 분석 지표를 선택하세요.');
 const periods=raPeriods(opts.start,opts.end),products=c.products.filter(p=>(!opts.site||p.site===opts.site)&&(!opts.product||p.id===opts.product));
 if(metric.kind==='price'&&products.length>1)throw Error('판매단가는 제품 하나를 선택하세요. 서로 다른 제품의 단가를 합산하지 않습니다.');
 const sources=d.sources.filter(s=>s.active&&opts.sources.includes(s.id)&&(!opts.mockOff||!recIsMockSource(s))),latest=recLatest(d,opts.dataset),index=new Map();
 for(const r of latest.values())if(r.metric===opts.metric)index.set(JSON.stringify([r.source,r.year,r.m,r.product]),r);
 const issues={missing:0,incompatible:0},series={},lookups={};
 for(const s of sources){const lookup=period=>{
   const [year,m]=period.split('-').map(Number);let total=0,missing=0,incompatible=0;
   for(const p of products){const r=index.get(JSON.stringify([s.id,year,m,p.id]));if(!r||r.value===null){missing++;continue;}const v=recCanonical(r);if(!Number.isFinite(v)||r.basis.trim()!==metric.basis){incompatible++;continue;}total+=v;}
   return {value:products.length&&!missing&&!incompatible?total:null,missing,incompatible};
  };lookups[s.id]=lookup;series[s.id]=periods.map(period=>{const cell=lookup(period);issues.missing+=cell.missing;issues.incompatible+=cell.incompatible;return cell.value;});
 }
 const base=series[opts.base]||periods.map(()=>null),pair=raPair(base,series[opts.compare]||periods.map(()=>null),periods,opts.tolerance),pairs={};
 for(const s of sources)pairs[s.id]=raPair(base,series[s.id],periods,opts.tolerance);
 return {periods,products,sources,series,lookups,issues,pair,pairs,metric,opts};
}
// Linear interpolation is used only to split the fill where two valid segments cross.
// Missing monthly observations are never connected or filled.
function raAreas(base,compare,x,y){
 const out=[];for(let i=1;i<base.length;i++){
  if(![base[i-1],base[i],compare[i-1],compare[i]].every(Number.isFinite))continue;
  const a={x:x(i-1),a:y(base[i-1]),b:y(compare[i-1])},b={x:x(i),a:y(base[i]),b:y(compare[i])},d0=compare[i-1]-base[i-1],d1=compare[i]-base[i];
  const push=(p,q,sign)=>out.push({sign,points:[[p.x,p.a],[q.x,q.a],[q.x,q.b],[p.x,p.b]]});
  if(d0*d1<0){const t=d0/(d0-d1),cross={x:a.x+(b.x-a.x)*t,a:a.a+(b.a-a.a)*t,b:a.a+(b.a-a.a)*t};push(a,cross,Math.sign(d0));push(cross,b,Math.sign(d1));}else if(d0||d1)push(a,b,Math.sign(d0||d1));
 }return out;
}
function raSeverity(rate,tolerance){return rate===null?'na':Math.abs(rate)>tolerance||tolerance>0&&Math.abs(rate)===tolerance?'bad':Math.abs(rate)>=tolerance*.6&&tolerance>0?'warn':'ok';}
function raPath(values,x,y){let path='',open=false;for(let i=0;i<values.length;i++){if(!Number.isFinite(values[i])){open=false;continue;}path+=(open?'L':'M')+x(i).toFixed(3)+','+y(values[i]).toFixed(3);open=true;}return path;}
