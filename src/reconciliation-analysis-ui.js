// Analysis preferences are transient: previewing a reference never applies it to a CASE.
let raUI={dataset:'',metric:'revenue',start:'',end:'',base:'finance',compare:'erp',tolerance:5,mode:'overview',focus:'',hover:'',hidden:[],excluded:[],mockOff:false,site:'',product:'',detailPage:0};
let raCurrent=null;
const RA_COLORS=['#2457ed','#d6538e','#129b92','#a26bd5','#df8b18','#548eb8','#b95c45','#70863d'];
function raColor(id){const i=recData().sources.findIndex(s=>s.id===id);return RA_COLORS[(i<0?0:i)%RA_COLORS.length];}
function raNumber(v,d=2){return Number.isFinite(v)?fmt(v,d):'N/A';}
function raPercent(v){return Number.isFinite(v)?(v>0?'+':'')+fmt(v,2)+'%':'N/A';}
function raArg(v){return esc(JSON.stringify(v));}
function raSync(){
 const dataset=recDataset();if(raUI.dataset!==dataset){Object.assign(raUI,{dataset,start:active().year+'-01',end:active().year+'-12',hidden:[],excluded:[],focus:'',hover:'',mode:'overview',detailPage:0,site:'',product:''});}
 const sources=recData().sources.filter(s=>s.active&&(!raUI.mockOff||!recIsMockSource(s))&&!raUI.excluded.includes(s.id));
 if(!sources.some(s=>s.id===raUI.base))raUI.base=sources[0]?.id||'';
 if(!sources.some(s=>s.id===raUI.compare)||raUI.compare===raUI.base)raUI.compare=sources.find(s=>s.id!==raUI.base)?.id||'';
 if(!sources.some(s=>s.id===raUI.focus)||raUI.hidden.includes(raUI.focus))raUI.focus='';
 if(raUI.site&&!active().sites.some(s=>s.name===raUI.site))raUI.site='';
 if(raUI.product&&!active().products.some(p=>p.id===raUI.product&&(!raUI.site||p.site===raUI.site)))raUI.product='';
 return sources;
}
function raSet(key,value){
 if(key==='tolerance'){value=Number(value);if(!Number.isFinite(value)||value<0||value>1000000){toast('허용 괴리율은 0~1,000,000%로 입력하세요.');render();return;}}
 if(['start','end'].includes(key)){try{raPeriods(key==='start'?value:raUI.start,key==='end'?value:raUI.end);}catch(e){toast(e.message);render();return;}}
 raUI[key]=value;raUI.detailPage=0;raUI.hover='';if(key==='site')raUI.product='';if(key==='mode'&&value==='overview')raUI.focus='';render();
}
function raToggleSource(id,on){raUI.excluded=on?raUI.excluded.filter(x=>x!==id):[...new Set([...raUI.excluded,id])];raUI.hidden=raUI.hidden.filter(x=>x!==id);raUI.detailPage=0;render();}
function raToggleVisible(id){raUI.hidden=raUI.hidden.includes(id)?raUI.hidden.filter(x=>x!==id):[...raUI.hidden,id];if(raUI.focus===id)raUI.focus='';raUI.hover='';render();}
function raFocus(id){if(raUI.hidden.includes(id))raUI.hidden=raUI.hidden.filter(x=>x!==id);raUI.focus=raUI.focus===id?'':id;raUI.hover='';if(raUI.focus)raUI.mode='focus';else raUI.mode='overview';render();}
function raReset(){raUI.focus='';raUI.hover='';raUI.mode='overview';render();}
function raHighlight(id){raUI.hover=id;const focus=id||raUI.focus||(raUI.mode==='focus'?raUI.compare:'');document.querySelectorAll('[data-ra-series]').forEach(el=>{const selected=focus&&el.dataset.raSeries===focus;if(!el.classList.contains('ra-line'))el.style.opacity=focus&&!selected?'.18':'1';if(el.classList.contains('ra-line'))el.style.strokeWidth=selected?'3.6':'2';});}
function raAnalysisScreen(){
 const sources=raSync(),u=raUI,opts={...u,sources:sources.map(s=>s.id)},select=(label,key,body)=>'<label>'+label+'<select aria-label="'+label+'" onchange="raSet('+raArg(key)+',this.value)">'+body+'</select></label>',sourceOpts=id=>sources.map(s=>option(s.id,s.name,s.id===id)).join('');
 const filters='<section class="rec-filter-panel ra-settings" aria-label="추이 분석 설정"><div class="ra-filters">'+select('분석 지표','metric',recMetricOptions(u.metric))+ '<label>시작월<input type="month" min="2000-01" max="2200-12" aria-label="분석 시작월" value="'+u.start+'" onchange="raSet(\'start\',this.value)"></label><label>종료월<input type="month" min="2000-01" max="2200-12" aria-label="분석 종료월" value="'+u.end+'" onchange="raSet(\'end\',this.value)"></label>'+select('분석 기준 소스','base',sourceOpts(u.base))+select('비교 소스','compare',option('','선택하세요',!u.compare)+sources.filter(s=>s.id!==u.base).map(s=>option(s.id,s.name,s.id===u.compare)).join(''))+'<label>허용 괴리율 ±%<input type="number" aria-label="분석 허용 괴리율" min="0" max="1000000" step="any" value="'+u.tolerance+'" onchange="raSet(\'tolerance\',this.value)"></label>'+select('분석 공장','site',option('','전체 공장',!u.site)+active().sites.map(s=>option(s.name,s.name,u.site===s.name)).join(''))+select('분석 제품','product',option('','전체 제품',!u.product)+active().products.filter(p=>!u.site||p.site===u.site).map(p=>option(p.id,p.name,u.product===p.id)).join(''))+'</div><div class="rec-sources"><span class="rec-source-label">분석 대상</span>'+recData().sources.filter(s=>s.active).map(s=>'<label><input type="checkbox" '+(!u.excluded.includes(s.id)?'checked':'')+' '+(u.mockOff&&recIsMockSource(s)?'disabled':'')+' onchange="raToggleSource('+raArg(s.id)+',this.checked)">'+esc(s.name)+(recIsMockSource(s)?'<span class="rec-mock-badge">목업</span>':'')+'</label>').join('')+'<label class="ra-mock-toggle"><input type="checkbox" '+(!u.mockOff?'checked':'')+' onchange="raSet(\'mockOff\',!this.checked)">목업 소스 포함</label></div><p class="hint">분석 기준은 조회용입니다. 손익 반영은 ‘기준 데이터’에서 미리보기 후 새 CASE로 확정하세요.</p></section>';
 let a;try{a=raBuild(recData(),active(),opts);}catch(e){raCurrent=null;return filters+'<div class="note" role="status">'+esc(e.message)+'</div>';}
 raCurrent=a;const p=a.pair,period=p.latest?.period||'',amount=p.maxAmount;
 const cards=[['평균 절대 괴리율',p.meanAbs===null?'N/A':fmt(p.meanAbs,2)+'%','유효 '+p.rateCount+' / '+a.periods.length+'개월'],['최대 절대 괴리율',p.maxRate?fmt(Math.abs(p.maxRate.rate),2)+'%':'N/A',p.maxRate?.period||'산출 불가'],['최대 괴리액·량',amount?raNumber(Math.abs(amount.delta)):'N/A',a.metric.unit+' · '+(amount?.period||'산출 불가')],['최근 괴리율',raPercent(p.latest?.rate),period||'유효 괴리율 없음'],['허용 기준 초과',p.rateCount?p.exceeded+'회':'N/A','|괴리율| > '+fmt(u.tolerance,2)+'%']];
 let html=filters+'<div class="ra-kpis">'+cards.map(([title,value,note])=>'<div class="ra-kpi"><span>'+title+'</span><strong>'+value+'</strong><small>'+esc(note)+'</small></div>').join('')+'</div>';
 if(a.issues.missing||a.issues.incompatible)html+='<p class="hint ra-data-note">원천 누락 '+a.issues.missing+'건 · 단위·집계 기준 확인 '+a.issues.incompatible+'건. 선택 제품 중 하나라도 누락·비교 불가이면 월 합계를 표시하지 않습니다.</p>';
 const modes='<div class="ra-mode" role="group" aria-label="그래프 분석 모드">'+[['overview','전체 비교'],['focus','집중 분석'],['divergence','괴리 분석']].map(([key,label])=>'<button aria-pressed="'+(u.mode===key)+'" class="'+(u.mode===key?'active':'')+'" onclick="raSet(\'mode\','+raArg(key)+')">'+label+'</button>').join('')+'</div>';
 const focusControl='<label class="ra-focus-picker">강조 고정<select aria-label="강조할 소스" onchange="raUI.focus=this.value;raUI.mode=this.value?\'focus\':\'overview\';render()">'+option('','전체 비교',!u.focus)+sourceOpts(u.focus)+'</select></label>';
 html+=recPanel('데이터 소스별 시계열 · '+a.metric.label,'<div class="ra-chart-tools">'+modes+focusControl+'<button onclick="raReset()">강조 초기화</button><button onclick="raUI.hidden=[];render()">전체 표시</button></div><p class="hint">선에 올리기: 강조 · 선 클릭: 강조 고정/해제 · 범례 클릭: 표시/숨김</p>'+raLegend(a)+raChart(a,false)+(u.mode==='divergence'?'<p class="ra-area-key"><i class="ra-positive"></i>비교 > 기준 <i class="ra-negative"></i>비교 < 기준 · 음영은 두 소스의 유효 관측 구간만 연결합니다.</p>':'')+raFocusStats(a));
 html+='<details class="ra-details" open><summary>보조 분석 · 괴리율 추이와 월별 히트맵</summary>'+recPanel('기준 대비 괴리율 · %',raChart(a,true)+'<p class="hint">음영: 허용 범위 ±'+fmt(u.tolerance,2)+'% · 기준값 0은 N/A · 점 표시: 허용 범위 초과</p>')+recPanel('월별 괴리율',raHeatmap(a))+'</details>';
 html+='<details class="ra-details"><summary>상세 통계 · '+esc(sources.find(s=>s.id===u.compare)?.name||'비교 소스 미선택')+' / '+esc(sources.find(s=>s.id===u.base)?.name||'기준 미선택')+'</summary><div class="ra-stat-grid">'+[['상관계수 (Pearson)',raNumber(p.correlation,4)],['괴리율 변동성 (모집단 표준편차)',p.volatility===null?'N/A':fmt(p.volatility,2)+'%p'],['최근 괴리율 변화',p.rateChange===null?'N/A':fmt(p.rateChange,2)+'%p'],['최대 괴리 발생 시점',amount?.period||'N/A']].map(([k,v])=>'<div><span>'+k+'</span><strong>'+v+'</strong></div>').join('')+'</div><p class="hint">상관계수는 함께 유효한 '+p.valid+'개월로 계산합니다. 높은 상관계수는 수치의 일치를 의미하지 않습니다. 괴리율 변화는 최근 유효 괴리율과 바로 전 달의 차이입니다.</p></details>';
 html+=recPanel('기간별 원본·괴리 내역',raTable(a),'<div class="tools"><button onclick="raExport()">분석 CSV</button><button onclick="recSet(\'tab\',\'sources\')">소스 관리·입력</button><button onclick="recSet(\'tab\',\'selection\')">손익 기준 확정</button></div>');
 return '<div class="ra-workspace">'+html+'</div>';
}
function raLegend(a){return '<div class="ra-legend" aria-label="소스 표시 제어">'+a.sources.map(s=>'<button data-ra-series="'+esc(s.id)+'" aria-pressed="'+!raUI.hidden.includes(s.id)+'" onpointerenter="raHighlight('+raArg(s.id)+')" onpointerleave="raHighlight(\'\')" onfocus="raHighlight('+raArg(s.id)+')" onblur="raHighlight(\'\')" onclick="raToggleVisible('+raArg(s.id)+')" title="클릭: 표시/숨김"><i style="background:'+raColor(s.id)+'"></i>'+esc(s.name)+(raUI.hidden.includes(s.id)?' · 숨김':'')+'</button>').join('')+'</div>';}
function raFocusStats(a){
 const id=raUI.focus||(raUI.mode==='focus'?raUI.compare:''),s=a.sources.find(s=>s.id===id);if(!s)return raUI.mode==='focus'?'<p class="hint">선이나 ‘강조 고정’에서 분석할 소스를 선택하세요.</p>':'';
 const t=raSeriesStats(a.series[id],a.periods,p=>a.lookups[id](p).value);
 return '<div class="ra-focus-stats"><strong style="color:'+raColor(id)+'">'+esc(s.name)+'</strong>'+[['기간 평균',raNumber(t.mean)],['최댓값',raNumber(t.max)],['최솟값',raNumber(t.min)],['기간 증감률',raPercent(t.growth)],['전월 대비',raPercent(t.mom)],['전년 동월 대비',raPercent(t.yoy)]].map(([k,v])=>'<span>'+k+' <b>'+v+'</b></span>').join('')+'</div><p class="hint">수치 단위: '+a.metric.unit+' · 최초/최근 유효월 '+(t.first||'N/A')+' / '+(t.last||'N/A')+' · 유효 '+t.count+'개월. 전월·전년 비교에는 조회 기간 밖의 원천도 사용합니다.</p>';
}
function raGeometry(values,periods,ratio=false,tolerance=5){
 const xs=values.flat().filter(Number.isFinite),W=1100,H=ratio?245:355,L=82,R=24,T=24,B=42;
 if(ratio)xs.push(0,-tolerance,tolerance);let min=xs.length?Math.min(...xs):0,max=xs.length?Math.max(...xs):1;
 if(min===max){const pad=Math.max(1,Math.abs(min)*.08);min-=pad;max+=pad;}else{const pad=(max-min)*.1;min-=pad;max+=pad;}
 return {W,H,L,R,T,B,min,max,x:i=>L+(W-L-R)*(periods.length===1?.5:i/(periods.length-1)),y:v=>T+(max-v)/(max-min)*(H-T-B)};
}
function raChart(a,ratio){
 const visible=a.sources.filter(s=>!raUI.hidden.includes(s.id)&&(ratio?s.id!==raUI.base:raUI.mode!=='divergence'||s.id===raUI.base||s.id===raUI.compare)),values=Object.fromEntries(visible.map(s=>[s.id,ratio?a.pairs[s.id].rows.map(r=>r.rate):a.series[s.id]])),g=raGeometry(Object.values(values),a.periods,ratio,raUI.tolerance),{W,H,L,R,T,B,x,y,min,max}=g;
 const scale=!ratio&&a.metric.kind==='money'&&Math.max(Math.abs(min),Math.abs(max))>=1e8?1e8:!ratio&&Math.max(Math.abs(min),Math.abs(max))>=1e6?1e6:1,unit=ratio?'%':scale===1e8?'억원':scale===1e6?'백만 '+a.metric.unit:a.metric.unit;
 let svg='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+(ratio?'기준 대비 괴리율':'소스별 시계열')+' 그래프" onpointermove="raPointer(event,'+ratio+')" onclick="raChartClick(event,'+ratio+')" onpointerleave="raHideTooltip();raHighlight(\'\')">';
 if(ratio)svg+='<rect class="ra-band" x="'+L+'" y="'+y(raUI.tolerance)+'" width="'+(W-L-R)+'" height="'+(y(-raUI.tolerance)-y(raUI.tolerance))+'"/>';
 for(let i=0;i<5;i++){const v=min+(max-min)*i/4;svg+='<line class="ra-grid" x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v)+'" y2="'+y(v)+'"/><text x="'+(L-10)+'" y="'+(y(v)+4)+'" text-anchor="end">'+esc(fmt(v/scale,ratio?1:2))+'</text>';}
 if(min<=0&&max>=0)svg+='<line class="ra-zero" x1="'+L+'" x2="'+(W-R)+'" y1="'+y(0)+'" y2="'+y(0)+'"/>';
 if(ratio)for(const v of [-raUI.tolerance,raUI.tolerance])svg+='<line class="ra-threshold" x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v)+'" y2="'+y(v)+'"/>';
 svg+='<text x="'+L+'" y="14">'+esc(unit)+'</text>';
 const stride=Math.max(1,Math.ceil(a.periods.length/10));a.periods.forEach((period,i)=>{if(i%stride===0||i===a.periods.length-1)svg+='<text x="'+x(i)+'" y="'+(H-12)+'" text-anchor="middle">'+period+'</text>';});
 if(!ratio&&raUI.mode==='divergence'&&visible.some(s=>s.id===raUI.base)&&visible.some(s=>s.id===raUI.compare)){
  svg+=raAreas(a.series[raUI.base],a.series[raUI.compare],x,y).map(area=>'<polygon class="ra-area '+(area.sign>0?'ra-positive':'ra-negative')+'" points="'+area.points.map(p=>p.join(',')).join(' ')+'"/>').join('');
  const peak=a.pair.maxAmount;if(peak){const i=a.periods.indexOf(peak.period);svg+='<line class="ra-peak" x1="'+x(i)+'" x2="'+x(i)+'" y1="'+T+'" y2="'+(H-B)+'"/><text x="'+Math.min(W-R-125,Math.max(L,x(i)+6))+'" y="'+(T+12)+'">최대 괴리 '+peak.period+'</text>';}
 }
 for(const s of visible){const focus=raUI.focus||(raUI.mode==='focus'?raUI.compare:''),opacity=focus&&focus!==s.id?.18:1,path=raPath(values[s.id],x,y);svg+='<g class="ra-series" data-ra-series="'+esc(s.id)+'" style="opacity:'+opacity+'"><path class="ra-line" data-ra-series="'+esc(s.id)+'" d="'+path+'" stroke="'+raColor(s.id)+'" style="stroke-width:'+(focus===s.id?3.6:2)+'"/>';
  values[s.id].forEach((v,i)=>{if(Number.isFinite(v))svg+='<circle cx="'+x(i)+'" cy="'+y(v)+'" r="'+(ratio&&Math.abs(v)>raUI.tolerance?4.5:2.6)+'" fill="'+raColor(s.id)+'" class="'+(ratio&&Math.abs(v)>raUI.tolerance?'ra-exceed':'')+'"/>';});svg+='</g>';
 }
 // Hit targets are separate from animated visual lines and stay 18px wide.
 for(const s of visible){const attrs=' data-ra-hit="'+esc(s.id)+'"';svg+='<path class="ra-hit" d="'+raPath(values[s.id],x,y)+'"'+attrs+'/>';values[s.id].forEach((v,i)=>{if(Number.isFinite(v))svg+='<circle class="ra-dot-hit" cx="'+x(i)+'" cy="'+y(v)+'" r="9"'+attrs+'/>';});}
 if(!visible.length||!Object.values(values).flat().some(Number.isFinite))svg+='<text x="'+W/2+'" y="'+H/2+'" text-anchor="middle">표시할 유효 데이터가 없습니다.</text>';
 svg+='</svg>';return '<div class="ra-chart '+(ratio?'ra-ratio':'ra-main')+'" data-ra-ratio="'+ratio+'">'+svg+'<div class="ra-tooltip" hidden role="status"></div></div>';
}
function raHideTooltip(){document.querySelectorAll('.ra-tooltip').forEach(el=>{el.hidden=true;});}
function raTooltip(event,ratio){
 if(event.pointerType==='touch')return;const a=raCurrent;if(!a)return;const svg=event.currentTarget,box=svg.getBoundingClientRect(),g=raGeometry([],a.periods,ratio),px=(event.clientX-box.left)/box.width*g.W;if(px<g.L||px>g.W-g.R){raHideTooltip();return;}
 const i=a.periods.length===1?0:Math.max(0,Math.min(a.periods.length-1,Math.round((px-g.L)/(g.W-g.L-g.R)*(a.periods.length-1)))),period=a.periods[i],n=raMonth(period),visible=a.sources.filter(s=>!raUI.hidden.includes(s.id)),vs=visible.map(s=>a.series[s.id][i]).filter(Number.isFinite),tooltip=svg.parentElement.querySelector('.ra-tooltip');
 tooltip.innerHTML='<strong>'+period+' · '+a.metric.label+'</strong><table><thead><tr><th>소스</th><th>'+a.metric.unit+'</th><th>괴리 '+a.metric.unit+'</th><th>괴리율</th><th>전월 대비</th></tr></thead><tbody>'+visible.map(s=>{const r=a.pairs[s.id].rows[i];return '<tr><td style="color:'+raColor(s.id)+'">'+esc(s.name)+(s.id===raUI.base?' (기준)':'')+'</td><td>'+raNumber(a.series[s.id][i])+'</td><td>'+raNumber(r.delta)+'</td><td>'+raPercent(r.rate)+'</td><td>'+raPercent(raRate(a.series[s.id][i],a.lookups[s.id](raPeriod(n-1)).value))+'</td></tr>';}).join('')+'</tbody></table><small>표시 소스 간 최대 괴리: '+(vs.length>=2?raNumber(Math.max(...vs)-Math.min(...vs))+' '+a.metric.unit:'N/A')+'</small>';
 tooltip.hidden=false;const parent=svg.parentElement.getBoundingClientRect();tooltip.style.left=Math.max(0,Math.min(parent.width-tooltip.offsetWidth,event.clientX-parent.left+16))+'px';tooltip.style.top=Math.max(0,Math.min(parent.height-tooltip.offsetHeight,event.clientY-parent.top+16))+'px';
}
function raHeatmap(a){
 const sources=a.sources.filter(s=>s.id!==raUI.base&&!raUI.hidden.includes(s.id));
 return '<div class="gridwrap ra-heatmap"><table><thead><tr><th>소스 / 월</th>'+a.periods.map(p=>'<th>'+p+'</th>').join('')+'</tr></thead><tbody>'+sources.map(s=>'<tr><th>'+esc(s.name)+'</th>'+a.pairs[s.id].rows.map((r,i)=>'<td><button class="ra-heat ra-'+raSeverity(r.rate,raUI.tolerance)+'" onclick="raMonthDetail('+i+','+raArg(s.id)+')" aria-label="'+esc(s.name)+' '+r.period+' 괴리율 '+raPercent(r.rate)+'">'+raPercent(r.rate)+'</button></td>').join('')+'</tr>').join('')+'</tbody></table></div><div class="ra-heat-key"><span class="ra-ok">정상: |괴리율| < '+fmt(raUI.tolerance*.6,2)+'%</span><span class="ra-warn">주의: '+fmt(raUI.tolerance*.6,2)+'% 이상</span><span class="ra-bad">기준 도달·초과: '+fmt(raUI.tolerance,2)+'% 이상</span><span class="ra-na">N/A: 누락·기준 0·비교 불가</span></div><p class="hint">셀 클릭: 기간 상세 · 주의 기준은 허용치의 60% · 허용치 0%에서는 0%가 정상입니다. 표와 통계는 개별 제품의 상쇄 여부를 대신 판단하지 않습니다.</p>';
}
function raTable(a){
 const all=a.periods.flatMap((period,i)=>a.sources.map(s=>({period,i,s}))),size=48,pages=Math.max(1,Math.ceil(all.length/size));raUI.detailPage=Math.min(raUI.detailPage,pages-1);
 return '<div class="gridwrap ra-data-table"><table><thead><tr><th>기간</th><th>소스</th><th>원본 환산 합계 ('+a.metric.unit+')</th><th>괴리액·량</th><th>괴리율</th><th>괴리 변화</th><th>허용 기준</th><th>원천</th></tr></thead><tbody>'+all.slice(raUI.detailPage*size,(raUI.detailPage+1)*size).map(({period,i,s})=>{const r=a.pairs[s.id].rows[i];return '<tr><td>'+period+'</td><td>'+esc(s.name)+(s.id===raUI.base?' · 기준':'')+'</td><td>'+raNumber(a.series[s.id][i])+'</td><td>'+raNumber(r.delta)+'</td><td>'+raPercent(r.rate)+'</td><td>'+(r.change===null?'N/A':r.change>0?'확대':r.change<0?'축소':'유지')+'</td><td>'+(r.rate===null?'N/A':Math.abs(r.rate)>raUI.tolerance?'초과':'이내')+'</td><td><button onclick="raMonthDetail('+i+','+raArg(s.id)+')">상세·수정</button></td></tr>';}).join('')+'</tbody></table></div><div class="rec-pagination"><span>'+all.length+'건 · '+(raUI.detailPage+1)+' / '+pages+'쪽</span><button '+(!raUI.detailPage?'disabled':'')+' onclick="raUI.detailPage--;render()">이전</button><button '+(raUI.detailPage>=pages-1?'disabled':'')+' onclick="raUI.detailPage++;render()">다음</button></div>';
}
function raMonthDetail(index,source){
 const a=raCurrent;if(!a||!a.periods[index])return;const period=a.periods[index],[year,m]=period.split('-').map(Number),latest=recLatest(),base=a.opts.base,sourceName=id=>a.sources.find(s=>s.id===id)?.name||id;
 const rows=a.products.map(p=>{const key=id=>({dataset:recDataset(),year,m,source:id,product:p.id,metric:a.opts.metric}),r=latest.get(recKey(key(source))),b=latest.get(recKey(key(base))),valid=r&&b&&r.basis.trim()===b.basis.trim()&&r.basis.trim()===a.metric.basis,cv=valid?recCanonical(r):null,bv=valid?recCanonical(b):null;return '<tr><td>'+esc(p.name)+'</td><td>'+(b&&b.value!==null?raNumber(b.value)+' '+esc(b.unit):'미입력')+'</td><td>'+(r&&r.value!==null?raNumber(r.value)+' '+esc(r.unit):'미입력')+'</td><td>'+raPercent(raRate(cv,bv))+'</td><td>'+esc(r?.basis||'—')+'</td><td><button type="button" onclick="recRecordDialog('+raArg(r?.id||'')+','+raArg(key(source))+')">입력·수정</button></td></tr>';}).join('');
 modal(period+' · '+sourceName(source)+' / '+sourceName(base),'<p class="hint">원본 단위·집계 기준을 표시합니다. 저장 시 새 원천 버전이 생기며 분석은 즉시 갱신됩니다.</p><div class="gridwrap"><table><thead><tr><th>제품</th><th>기준 원본</th><th>비교 원본</th><th>괴리율</th><th>비교 집계 기준</th><th>수정</th></tr></thead><tbody>'+rows+'</tbody></table></div>',()=>closeModal(),'닫기');
}
function raExport(){const a=raCurrent;if(!a)return;download('FPA_Source_Trend_Analysis.csv',csv([['기간','지표','단위','기준 소스','비교 소스','기준값','비교값','괴리액·량','괴리율 %','허용 괴리율 %','초과 여부'],...a.periods.flatMap((p,i)=>a.sources.map(s=>{const r=a.pairs[s.id].rows[i];return [p,a.metric.label,a.metric.unit,a.sources.find(s=>s.id===a.opts.base)?.name||'',s.name,r.base??'',r.compare??'',r.delta??'',r.rate??'',a.opts.tolerance,r.rate===null?'N/A':Math.abs(r.rate)>a.opts.tolerance?'초과':'이내'];}))]),'text/csv;charset=utf-8');}

function raRetireSource(id){modal('데이터 소스 삭제','<p>분석 대상에서 제외하고 원천 수정 이력과 확정 CASE 출처를 보존합니다. 소스 설정에서 다시 활성화할 수 있습니다.</p>',()=>recGuard(()=>{recSaveSource(id,{active:false});closeModal();render();}),'삭제·이력 보존');}

// Resolve the nearest visible segment in screen pixels; DOM stacking must not steal
// pointer events from an adjacent or crossing source. The 18px hit strokes remain.
function raNearest(event,ratio){
 const a=raCurrent;if(!a)return '';const sources=a.sources.filter(s=>!raUI.hidden.includes(s.id)&&(ratio?s.id!==raUI.base:raUI.mode!=='divergence'||s.id===raUI.base||s.id===raUI.compare));
 const values=Object.fromEntries(sources.map(s=>[s.id,ratio?a.pairs[s.id].rows.map(r=>r.rate):a.series[s.id]])),g=raGeometry(Object.values(values),a.periods,ratio,raUI.tolerance),rect=event.currentTarget.getBoundingClientRect(),px=event.clientX-rect.left,py=event.clientY-rect.top;
 const point=(i,v)=>[g.x(i)*rect.width/g.W,g.y(v)*rect.height/g.H];let best='',distance=13;
 for(const source of sources){const vs=values[source.id];for(let i=0;i<vs.length;i++){if(!Number.isFinite(vs[i]))continue;const [ax,ay]=point(i,vs[i]);let d=Math.hypot(px-ax,py-ay);
  if(i>0&&Number.isFinite(vs[i-1])){const [bx,by]=point(i-1,vs[i-1]),dx=ax-bx,dy=ay-by,t=Math.max(0,Math.min(1,((px-bx)*dx+(py-by)*dy)/(dx*dx+dy*dy||1)));d=Math.min(d,Math.hypot(px-bx-t*dx,py-by-t*dy));}
  if(d<distance){distance=d;best=source.id;}
 }}return best;
}
function raPointer(event,ratio){if(event.pointerType!=='touch')raHighlight(raNearest(event,ratio));raTooltip(event,ratio);}
function raChartClick(event,ratio){const id=raNearest(event,ratio);if(id)raFocus(id);}
