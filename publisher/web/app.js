'use strict';
const $=s=>document.getElementById(s), all=s=>Array.from(document.querySelectorAll(s));
const paths={
 person:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4.5 21v-1a7.5 6 0 1 1 15 0v1',
 download:'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
 moon:'M21 14a9.5 9.5 0 0 1-11-11A9.2 9.2 0 1 0 21 14Z',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0 M12 2V4 M12 20v2 M2 12h2 M20 12h2 M5 5l1.4 1.4 M17.6 17.6 19 19 M5 19l1.4-1.4 M17.6 6.4 19 5',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M9 9a3 3 0 1 1 4 2.8q-1 .4-1 2 M12 17h.01',
 search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0 M16 16l5 5',
 standard:'M3 4h18v6H3zM3 14h18v6H3z',compact:'M3 5h2M9 5h12M3 12h2M9 12h12M3 19h2M9 19h12',
 down:'M5 9l7 7 7-7',left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',x:'M6 6l12 12M6 18 18 6',
 calendar:'M7 2v4M17 2v4M3 9h18M5 4h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2V6q0-2 2-2Z M7.5 13h.1M12 13h.1M16.5 13h.1 M7.5 17h.1M12 17h.1',
 clock:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0 M12 6.8V12l3.5 2',
 building:'M2 21h20M4 21V8H2l10-6 10 6h-2v13M3 8h18M8 11v7M12 11v7M16 11v7',
 filter:'M3 5h2M10 5h11M3 12h10M18 12h3M3 19h5M13 19h8M10 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M13 19a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
 desc:'M3 5h12M3 11h9M3 17h6M18 5v15m-4-4 4 4 4-4',asc:'M3 5h6M3 11h9M3 17h12M18 20V5m-4 4 4-4 4 4',
 bookmark:'M5 21V5q0-2 2-2h10q2 0 2 2v16l-7-4.7Z',
 layers:'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
 network:'M9 2h6v5H9zM2 17h6v5H2zM16 17h6v5h-6zM12 7v5m-7 5v-5h14v5',
 bolt:'M13 2 4 14h7l-1 8 10-13h-8Z',
 leaf:'M3 21l12-12M6 18C-1 3 15 7 21 2c0 10 0 21-15 16Z',
 activity:'M2 12h4l4-9 4 18 4-9h4',globe:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0 M2.5 12h19 M12 2.5Q3 12 12 21.5Q21 12 12 2.5Z',
 file:'M13 2H5v20h14V8ZM13 2v6h6M9 12h6M9 16h6',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'
};
const icon=n=>'<svg width="20" height="20" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[n]+'"/></svg>';
all('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const {items, groups, hosts, hint, shortHint, title, home, policyOnly, asOf} =
 JSON.parse($('catalog').textContent);
const topics=[
 ['全国统一电力市场','network',/全国统一电力市场|电力市场体系|电力市场建设|电力体制改革|电力市场运行基本规则/],
 ['南方区域电力市场','globe',/南方区域|南方电力市场/],
 ['省间与跨区交易','activity',/省间|跨省|跨区|跨经营区/],
 ['新能源入市','leaf',/新能源.*(?:入市|市场|报价)|新能源上网电价/],
 ['电力辅助服务','bolt',/辅助服务|调频|备用|爬坡/],
 ['省级电力市场','grid',/^(?=.*(?:省|河南|山东|贵州|广东|广西|海南|云南|浙江|上海|新疆|江西|山西|四川|重庆|江苏|吉林|黑龙江))(?=.*(?:电力市场|现货|电力交易|中长期|绿电|辅助服务|调频|售电|新能源)).*/],
 ['中长期交易','file',/中长期/],
 ['绿电与绿证','leaf',/绿电|绿色电力|绿证/]
];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=t=>t.normalize('NFKC').toLowerCase().replace(/[“”‘’*"\s、，（）()《》〔〕\[\]—·]/g,'');
const pad=n=>String(n).padStart(2,'0');
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
const lastDay=asOf>today?asOf:today;
const addDays=(date,n)=>new Date(Date.parse(date+'T12:00:00Z')+864e5*n).toISOString().slice(0,10);
const get=(k,f)=>{try{return JSON.parse(localStorage.getItem('pmi.'+k))??f}catch{return f}};
const save=(k,v)=>{try{localStorage.setItem('pmi.'+k,JSON.stringify(v));return true}catch{return false}};
// Favorites use one key per original URL. Only consult this edition's catalog.
// An edit in one tab cannot overwrite unrelated entries in a different tab.
const stars=new Map();
const starKey=url=>'favorite.'+url;
const pendingLocal=new Map();
let nickname='';
function readStars(){
 stars.clear();
 for(const {url} of records){
   const saved=pendingLocal.has(url)?pendingLocal.get(url):get(starKey(url),0);
   if(Number.isSafeInteger(saved)&&saved>0&&saved<=8640000000000000)stars.set(url,saved);
 }
}
function toggleStar(url,add){
 const value=add?Date.now():0;
 if(add)stars.set(url,value);else stars.delete(url);
 try{
   const key='pmi.'+starKey(url);
   if(add)localStorage.setItem(key,String(value));else localStorage.removeItem(key);
   pendingLocal.delete(url);
 }catch{pendingLocal.set(url,value)}
 render(false);
 toast((add?'已加入我的收藏':'已取消收藏')+(pendingLocal.has(url)?' · 仅本次有效':''));
}
function paintProfile(){
 $('myNick').textContent=nickname||'本地设置';
 $('profile').title=(nickname?nickname+' · ':'')+'本地设置';
 $('profile').setAttribute('aria-label',$('profile').title);
 const avatar=$('profile').querySelector('.avatar');
 if(nickname)avatar.textContent=Array.from(nickname)[0];else avatar.innerHTML=icon('person');
 $('personalBar').hidden=tab!=='saved';
 $('privateInfo').textContent=(pendingLocal.size?'部分更改仅本次有效':'仅存于此浏览器')+' · '+stars.size+' 条';
 $('exportOpen').disabled=!stars.size;
 $('favCount').textContent=stars.size||'';
 $('exportCount').textContent='导出本版全部 '+stars.size+' 条收藏，按发布日期从新到旧。';
 if(!stars.size&&$('export').open)$('export').close();
}
function readNickname(){
 const n=get('nickname','');
 return typeof n==='string'?[...n].slice(0,16).join(''):'';
}
function setupProfile(){
 nickname=readNickname();
 $('profile').onclick=()=>{
   $('nick').value=nickname;
   $('nickError').hidden=true;
   $('account').showModal();
   $('nick').focus();
 };
 $('clearNick').onclick=()=>{$('nick').value='';$('rename').requestSubmit()};
 $('rename').onsubmit=e=>{
   e.preventDefault();
   const n=$('nick').value.trim().normalize('NFC');
   if([...n].length>16||/[\p{Cc}\p{Cf}<>]/u.test(n)){
     $('nickError').textContent='昵称最多 16 个字，请去掉特殊符号。';
     $('nickError').hidden=false;
     return;
   }
   nickname=n;
   const persisted=save('nickname',n);
   $('account').close();
   paintProfile();
   toast(persisted?(n?'昵称已保存':'昵称已清除'):'浏览器未允许保存，昵称仅本次有效');
 };
 $('exportOpen').onclick=()=>{if(stars.size)$('export').showModal()};
 all('[data-dismiss]').forEach(el=>el.onclick=()=>$(el.dataset.dismiss).close());
 all('[data-format]').forEach(el=>el.onclick=()=>download(el.dataset.format));
 function refresh(){
   readStars();nickname=readNickname();render(false);
 }
 window.addEventListener('storage',e=>{
   if(e.key===null||e.key==='pmi.nickname'||e.key.startsWith('pmi.favorite.'))refresh();
 });
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
}
function exportRows(){
 return records.filter(x=>stars.has(x.url)).map(x=>({...x,added:stars.get(x.url)}))
   .sort((a,b)=>b.date.localeCompare(a.date)||a.title.localeCompare(b.title,'zh-CN'));
}
function download(format){
 const rows=exportRows();
 if(!rows.length||!['md','csv'].includes(format))return;
 const type=(format==='csv'?'text/csv':'text/markdown')+';charset=utf-8';
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([formatFile(rows,format)],{type}));
 a.download=title+'-我的收藏-'+when(Date.now())+'.'+format;
 document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 $('export').close();
}
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
const when=ms=>fmt.format(new Date(ms));
function cell(s){
 const v=String(s??'');
 const text=/^[\s\u200b-\u200f\ufeff]*[=+@\-\t\r\n＝＋－＠]/u.test(v)?"'"+v:v;
 return '"'+text.replaceAll('"','""')+'"';
}
const md=s=>String(s).replace(/([\\\[\]*_~|<>])/g,'\\$1').replace(/[\r\n]+/g,' ');
function formatFile(rows,format){
 const today=when(Date.now());
 if(format==='csv'){
   const table=[['标题','分类','发布日期','文号','来源网站','原文链接','收录日期','收藏日期','日期说明','来源','报道属性','转载标记']];
   for(const r of rows)table.push([r.title,categoryOf(r),r.date,r.number,new URL(r.url).hostname,r.url,r.collected,when(r.added),r.dateNote||(r.reprint?'转载页日期':''),r.source,r.reportType,r.reprint?'转载':'']);
   return '\uFEFF'+table.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
 }
 const lines=['# '+title+' · 我的收藏','','导出于 '+today+' · 共 '+rows.length+' 条',''];
 let year='';
 for(const r of rows){
   if(year!==r.date.slice(0,4)){year=r.date.slice(0,4);lines.push('## '+year+' 年','')}
   lines.push('- ['+md(r.title)+'](<'+r.url+'>)',
     '  - '+[categoryOf(r),r.reportType,(r.reprint?'转载页日期 ':'发布 ')+r.date,r.number,r.source,r.source!==r.host?r.host:''].filter(Boolean).map(md).join(' · '),
     '  - '+[r.collected&&'收录 '+r.collected,'收藏 '+when(r.added)].filter(Boolean).join(' · '));
   if(r.dateNote)lines.push('  - '+md(r.dateNote));
   lines.push('');
 }
 return lines.join('\n');
}

let records=[],page=1,size=10,desc=true,mode=get('mode','standard'),tab='feed',cal=asOf.slice(0,7),timer;
const defaults=()=>({q:'',cat:0,source:'',reportType:'',from:'',to:'',basis:'date',year:'',origin:'',topic:-1,shortcut:''});
let filter=defaults();
const categoryOf=x=>policyOnly?x.kind:x.category;
const byTopic=(x,i)=>x.category==='政策新闻'&&topics[i][2].test(x.title+' '+x.aliases);
const equivalents={
 '新能源入市':/新能源(?:全量|全面)?入市|新能源上网电价市场化/,
 '省间现货':/省间(?:电力)?现货/,
 '南方区域现货':/南方区域(?:电力市场|电力)?现货/,
 '全国统一市场':/全国统一电力市场/
};
const fromSource=(x,source)=>x.source===source||x.linked?.some(a=>a.source===source);
const matches=(x,keys)=>keys.every(k=>x.index.includes(k)||(Object.hasOwn(equivalents,k)&&equivalents[k].test(x.index)));
function toast(s){clearTimeout(timer);$('toast').textContent=s;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,2100)}
function listing(){
 const f=filter,words=f.q.trim().split(/\s+/).map(norm).filter(Boolean);
 return records.filter(x=>(tab!=='saved'||stars.has(x.url))&&(f.topic<0||byTopic(x,f.topic))&&(!f.source||fromSource(x,f.source))&&(!f.reportType||f.reportType===x.reportType)&&(!f.year||x.date.startsWith(f.year))&&(!f.origin||f.origin===(x.manual?'manual':x.history?'history':'daily'))&&matches(x,words));
}
function byDate(x){
 const f=filter,day=x[f.basis];
 return (!f.from&&!f.to)||!!day&&(!f.from||day>=f.from)&&(!f.to||day<=f.to);
}
function channel(x){return !filter.cat||categoryOf(x)===groups[filter.cat]}
function ranked(list){
 return list.slice().sort((a,b)=>(desc?-1:1)*a.date.localeCompare(b.date)||a.title.localeCompare(b.title,'zh-CN'));
}

function article(x){
 const on=stars.has(x.url),category=categoryOf(x)===groups[2]?'south':'';
 let title=esc(x.title);
 const exact=filter.q.trim();if(exact)title=x.title.split(exact).map(esc).join('<mark>'+esc(exact)+'</mark>');
 return `<article>
 <div class="info"><h3 class="headline"><span class="tag ${category}">${esc(categoryOf(x))}</span><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" title="打开原文 · ${esc(x.host)}">${title}</a></h3>
 <div class="meta"><time datetime="${x.date}" title="${x.reprint?'转载页日期':'发布日期'} · 收录日期${x.collected?' '+x.collected:'未知'}">${icon('clock')}${x.date}</time><i></i><span class="source" title="${esc(x.host)}">${esc(x.source)}${x.reprint?' · 转载':''}</span>
 ${x.reportType?'<em>'+esc(x.reportType)+'</em>':''}
 ${x.number?'<i class="sepNo"></i><span class="serial">'+esc(x.number)+'</span>':''}${x.manual?'<em>手动归档</em>':''}${x.history?'<em>历史补录</em>':''}
 ${filter.basis==='collected'?'<span>收录 '+(x.collected||'日期未知')+'</span>':''}</div>
 ${(x.linked||[]).map(a=>`<a class="linkedNews" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${esc(a.source)} · ${esc(a.title)} ↗</a>`).join('')}
 ${x.dateNote?'<div class="note">'+esc(x.dateNote)+'</div>':''}</div>
 <button data-star="${x.id}" class="icon save${on?' on':''}" aria-pressed="${on}" aria-label="${on?'取消收藏':'收藏'} · ${esc(x.title)}" title="${on?'取消收藏':'收藏'}">${icon('bookmark')}</button>
 </article>`
}
function topicsPanel(){
 const stats=topics.map((t,i)=>records.filter(x=>byTopic(x,i)).length);
 const symbol=i=>'<span class="th t'+i+'">'+icon(topics[i][1])+'</span>';
 $('topTopics').innerHTML=topics.slice(0,5).map(([name],i)=>`<button data-topic="${i}" class="${filter.topic===i?'active':''}">${symbol(i)}${name}<small>${stats[i]} 条</small></button>`).join('');
 $('topicView').hidden=tab!=='topics';
 if(tab==='topics')$('topicView').innerHTML='<h2>专题追踪</h2><div class="topicgrid">'+topics.map(([name],i)=>`<button data-topic="${i}" class="panel ${filter.topic===i?'active':''}" aria-pressed="${filter.topic===i}">${symbol(i)}<div><b>${name}</b><small>${stats[i]} 条政策新闻</small></div></button>`).join('')+'</div>';
 document.querySelector('.topicPanel').hidden=tab==='topics';
}
function calendar(base){
 let [y,m]=cal.split('-').map(Number);$('cy').value=y;$('cm').value=m;
 $('prevM').disabled=cal<='2015-01';$('nextM').disabled=cal>=lastDay.slice(0,7);
 const day1=cal+'-01',offset=(new Date(day1).getUTCDay()+6)%7,len=new Date(Date.UTC(y,m,0)).getUTCDate(),days=7*Math.ceil((len+offset)/7),counts={};
 for(const x of base)if(x.date.startsWith(cal))counts[x.date]=(counts[x.date]||0)+1;
 const sum=Object.values(counts).reduce((a,b)=>a+b,0);
 $('monthCount').innerHTML='本月 <b>'+sum+'</b> 条';
 $('monthgrid').innerHTML=Array.from({length:days},(_,i)=>{
   const key=addDays(day1,i-offset),num=Number(key.slice(-2)),outside=!key.startsWith(cal);
   const now=key===today?' now':'',selected=filter.from===key&&filter.to===key&&filter.basis==='date';
   return !outside&&counts[key]?`<button class="has${now}${selected?' selected':''}" data-day="${key}" aria-pressed="${selected}" aria-label="${key} 发布 ${counts[key]} 条" title="${key} · ${counts[key]} 条">${num}</button>`:`<span class="${outside?'other':now}">${num}</span>`
 }).join('');
}
function pagination(n){
 const max=Math.max(1,Math.ceil(n/size)),nums=[];
 for(let i=1;i<=max;i++)if(i===1||i===max||Math.abs(i-page)<=1||(page<3&&i===3)||(page>max-2&&i===max-2))nums.push(i);
 $('pager').hidden=!n;
 $('pager').innerHTML=`<span>共 ${n} 条</span><div class="pageNav"><button aria-label="上一页" data-page="${page-1}" ${page===1?'disabled':''}>${icon('left')}</button>`+nums.map((i,j)=>(j&&i>nums[j-1]+1?'<span>…</span>':'')+`<button data-page="${i}" ${i===page?'class="active" aria-current="page"':''}>${i}</button>`).join('')+`<button aria-label="下一页" data-page="${page+1}" ${page===max?'disabled':''}>${icon('right')}</button></div><select aria-label="每页条数" id="size" class="pageSize">${[10,20,50,100].map(n=>'<option '+(size===n?'selected':'')+' value="'+n+'">'+n+' 条 / 页</option>').join('')}</select>`;
 $('size').onchange=e=>{size=+e.target.value;render();up()};
}
function chips(count){
 const f=filter,raw=f.from||f.to,range=f.from===f.to?f.to:(f.from||'不限')+' 至 '+(f.to||'不限');
 const opts={q:f.q?'“'+f.q+'”':'',topic:f.topic>=0?topics[f.topic][0]:'',source:f.source,reportType:f.reportType,year:f.year?f.year+' 年发布':'',range:raw?(f.basis==='date'?'发布':'收录')+' · '+range:'',basis:!raw&&f.basis==='collected'?'按收录日期筛选':'',origin:!f.origin?'':f.origin==='manual'?'手动归档':f.origin==='daily'?'每日归档':'历史补录'};
 const html=Object.entries(opts).filter(([,v])=>v).map(([k,v])=>`<button class="chip" data-clear="${k}" aria-label="移除筛选条件 ${esc(v)}"><span>${esc(v)}</span>${icon('x')}</button>`).join('');
 $('filters').hidden=!html;
 $('filters').innerHTML=html+'<span>'+count+' 条</span>'+(html?'<button class="link" data-clear="all">清空筛选</button>':'');
 $('dateLabel').textContent=f.shortcut||(raw?(f.from===f.to?f.from:'自定义时间'):'全部时间');$('dateBtn').classList.toggle('used',!!raw);
 $('sourceLabel').textContent=f.source||'全部来源';$('sourceBtn').classList.toggle('used',!!f.source);
 const n=[f.reportType,f.year,f.origin,f.basis==='collected'].filter(Boolean).length;
 $('filterCount').textContent=n||'';$('moreBtn').classList.toggle('used',!!n);
}

function render(reset=true){
 if(reset)page=1;
 const f=filter,base=listing(),range=base.filter(byDate),found=ranked(range.filter(channel));
 const n=found.length;page=Math.min(page,Math.max(1,Math.ceil(n/size)));
 $('summary').textContent='找到 '+n+' 条情报';
 $('channels').innerHTML=groups.map((label,i)=>`<button data-cat="${i}" class="${i===f.cat?'active':''}" aria-pressed="${i===f.cat}">${label}<small>${i===0?range.length:range.filter(x=>categoryOf(x)===label).length}</small></button>`).join('');

 all('nav [data-nav]').forEach(el=>{el.classList.toggle('active',el.dataset.nav===tab);el.setAttribute('aria-pressed',el.dataset.nav===tab)});
 all('[data-mode]').forEach(el=>{el.classList.toggle('active',el.dataset.mode===mode);el.setAttribute('aria-pressed',el.dataset.mode===mode)});
 $('order').innerHTML=icon(desc?'desc':'asc')+'发布日期'+(desc?'降序':'升序');
 paintProfile();chips(n);topicsPanel();calendar(base.filter(channel));pagination(n);
 $('feed').classList.toggle('compact',mode==='compact');
 if(n){$('feed').innerHTML=found.slice((page-1)*size,page*size).map(article).join('');return}
 const noFav=tab==='saved'&&!stars.size,empty=f.cat>0&&!records.some(x=>categoryOf(x)===groups[f.cat]);
 $('feed').innerHTML=`<div class="empty">${icon(noFav?'bookmark':'search')}<h3>${noFav?'还没有收藏':empty?'暂无'+groups[f.cat]+'公开选录':'没有匹配的情报'}</h3><p>${noFav?'点击标题右侧的书签，即可在这里查看。':empty?'当前没有符合公开条件的记录。':'试试调整关键词、来源或时间范围。'}</p><button class="go" ${noFav||empty?'data-nav="feed"':'data-clear="all"'}>${noFav||empty?'返回'+home:'清空筛选'}</button></div>`;
}
function up(){if($('columns').getBoundingClientRect().top<0)$('columns').scrollIntoView({block:'start'})}
function reset(){filter=defaults();$('query').value=''}
function clear(k){
 if(k==='all'){reset();if(tab==='topics')tab='feed'}
 else if(k==='range')filter.from=filter.to=filter.shortcut='';
 else{filter[k]=defaults()[k];if(k==='q')$('query').value=''}
 relevantMonth();render();
}
function closeMenus(){
 all('.float').forEach(x=>x.hidden=true);all('[aria-expanded=true]').forEach(x=>x.setAttribute('aria-expanded','false'))
}
function fillMore(f){for(const k of ['basis','year','origin','reportType'])$(k).value=f[k]}
function menu(btn){
 const name=btn.getAttribute('aria-controls'),panel=$(name),start=panel.hidden;
 closeMenus();if(!start)return;
 panel.hidden=false;btn.setAttribute('aria-expanded','true');
 if(name==='morePanel')fillMore(filter);
 if(name==='datePanel'){
   $('from').value=filter.from;$('until').value=filter.to;
   $('rangeTip').textContent='按'+(filter.basis==='date'?'发布日期':'收录日期')+'筛选，包含起止当天';$('rangeTip').className='';
   $('shortcuts').innerHTML=['全部时间','今天','近7天','近30天'].map((s,i)=>`<button data-range="${[0,1,7,30][i]}" class="${filter.shortcut===s||(!i&&!filter.from&&!filter.to)?'active':''}">${s}</button>`).join('');
 }
 if(name==='sourcePanel'){
   const map=new Map();
   const scope=records.filter(x=>channel(x)&&(tab!=='saved'||stars.has(x.url)));
   for(const x of scope)for(const s of new Set([x.source,...(x.linked||[]).map(a=>a.source)]))map.set(s,(map.get(s)||0)+1);
   panel.innerHTML=[['',scope.length],...Array.from(map).sort((a,b)=>b[1]-a[1])].map(([s,n])=>`<button data-source="${esc(s)}" class="${filter.source===s?'active':''}">${esc(s||'全部来源')}<small>${n}</small></button>`).join('');
 }
}
function setRange(a,b,shortcut=''){
 filter.from=a;filter.to=b;filter.shortcut=shortcut;if(a||b)cal=(b||a).slice(0,7);closeMenus();render()
}
function relevantMonth(){
 const first=listing().find(x=>channel(x)&&byDate(x));
 if(first)cal=first.date.slice(0,7);
}
function lookup(q){$('query').value=q;filter.q=q.trim();closeMenus();relevantMonth();render()}
function applyMode(dark){document.body.classList.toggle('dark',dark);$('theme').innerHTML=icon(dark?'sun':'moon');$('theme').setAttribute('aria-label',$('theme').title=dark?'切换浅色模式':'切换深色模式')}
function changeCal(n){const date=new Date(cal+'-01T00:00:00Z');date.setUTCMonth(date.getUTCMonth()+n);cal=date.toISOString().slice(0,7);calendar(listing().filter(channel))}
function selectMonth(){cal=$('cy').value+'-'+pad($('cm').value);if(cal>lastDay.slice(0,7))cal=lastDay.slice(0,7);changeCal(0)}
function start(){
 $('reportType').innerHTML='<option value="">全部类型</option>'+[...new Set(records.map(x=>x.reportType).filter(Boolean))].map(v=>'<option>'+esc(v)+'</option>').join('');
 const smallScreen=matchMedia('(max-width: 510px)');
 const updateHint=()=>{$('query').placeholder=smallScreen.matches?shortHint:hint};
 updateHint();smallScreen.addEventListener('change',updateHint);
 $('total').textContent=records.length;
 $('year').innerHTML='<option value="">全部年份</option>'+[...new Set(records.map(x=>x.date.slice(0,4)))].sort().reverse().map(y=>'<option value="'+y+'">'+y+' 年</option>').join('');
 $('cy').innerHTML=Array.from({length:+lastDay.slice(0,4)-2014},(_,n)=>'<option value="'+(2015+n)+'">'+(2015+n)+' 年</option>').join('');
 $('cm').innerHTML=Array.from({length:12},(_,n)=>'<option value="'+(n+1)+'">'+(n+1)+' 月</option>').join('');
 $('week').innerHTML=[...'一二三四五六日'].map(d=>'<span>'+d+'</span>').join('');
 $('from').max=$('until').max=lastDay;
 $('search').onsubmit=e=>{e.preventDefault();lookup($('query').value);$('query').blur();up()};
 $('query').oninput=e=>{if(!e.target.value)lookup('')};
 $('order').onclick=()=>{desc=!desc;render()};
 $('resetMore').onclick=()=>fillMore(defaults());
 $('morePanel').onsubmit=e=>{e.preventDefault();for(const k of ['basis','year','origin','reportType'])filter[k]=$(k).value;closeMenus();relevantMonth();render()};
 $('rangeForm').onsubmit=e=>{e.preventDefault();const a=$('from').value,b=$('until').value;if(a&&b&&a>b){$('rangeTip').textContent='开始日期不能晚于结束日期';$('rangeTip').className='invalid';return}setRange(a,b)};
 $('cy').onchange=$('cm').onchange=selectMonth;
 $('prevM').onclick=()=>changeCal(-1);$('nextM').onclick=()=>changeCal(1);$('today').onclick=()=>{cal=today.slice(0,7);changeCal(0)};

 document.addEventListener('click',e=>{
   const b=e.target.closest('button');
   if(!e.target.closest('.tool'))closeMenus();
   if(!b)return;
   const d=b.dataset;
   if(b.hasAttribute('aria-controls')){menu(b);return}
   if(d.nav){
     tab=d.nav;reset();if(tab==='topics'&&!policyOnly)filter.cat=1;desc=true;cal=asOf.slice(0,7);relevantMonth();render();
     if(b.closest('nav'))window.scrollTo(0,0);else if(tab==='topics')$('topicView').scrollIntoView();else up();
   }else if(b.closest('#hot')){reset();tab='feed';lookup(b.textContent)}
   else if('star' in d){
     const x=records[+d.star],add=!stars.has(x.url);
     toggleStar(x.url,add);
     if(e.detail===0)document.querySelector('[data-star="'+d.star+'"]')?.focus({preventScroll:true})
   }else if('cat' in d){filter.cat=+d.cat;if(filter.source&&!records.some(x=>channel(x)&&fromSource(x,filter.source)))filter.source='';if(filter.reportType&&!records.some(x=>channel(x)&&x.reportType===filter.reportType))filter.reportType='';if(filter.topic>=0&&!policyOnly&&filter.cat!==1){filter.topic=-1;tab='feed'}relevantMonth();render()}
   else if('topic' in d){
     const selected=filter.topic===+d.topic;reset();tab='topics';filter.topic=selected?-1:+d.topic;filter.cat=policyOnly?0:1;relevantMonth();render();
     if(window.innerWidth<741)$('columns').scrollIntoView();else if(!b.closest('#topicView'))$('topicView').scrollIntoView();
   }else if('mode' in d){mode=d.mode;save('mode',mode);render(false)}
   else if('clear' in d){clear(d.clear);up()}
   else if('page' in d){page=+d.page;render(false);up()}
   else if('source' in d){filter.source=d.source;closeMenus();relevantMonth();render()}
   else if('range' in d){const n=+d.range;setRange(n?addDays(today,1-n):'',n?today:'',n?b.textContent:'')}
   else if(d.day){
     const v=filter.basis==='date'&&filter.from===d.day&&filter.to===d.day?'':d.day;
     filter.basis='date';setRange(v,v);up()
   }
 });
 document.addEventListener('keydown',e=>{
   if(document.querySelector('dialog[open]'))return;
   if(e.key==='Escape'){const old=document.querySelector('[aria-expanded=true]');closeMenus();old?.focus()}
   if(e.key==='/'&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.target.closest('input,select,textarea')){e.preventDefault();closeMenus();$('query').focus();$('query').select()}
 });
 render()
}
$('theme').onclick=()=>{const dark=!document.body.classList.contains('dark');applyMode(dark);save('theme',dark)};
applyMode(get('theme',false));
$('about').onclick=$('notes').onclick=()=>$('dialog').showModal();
$('close').onclick=()=>$('dialog').close();

function publicItem(x,id){
 const host=new URL(x.url).hostname,source=x.source||hosts[host]||host;
 return {...x,id,host,source,index:norm([x.title,x.aliases,x.number,x.category,x.kind,x.date,x.collected,host,source,x.reportType,x.reprint?'转载':'',source==='中国电力企业联合会'?'中电联':'',source==='南方能源观察'?'解市':''].join(' '))}
}
records=items.map(publicItem);
readStars();
setupProfile();
start();
