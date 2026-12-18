'use strict';
// Preserve ordinary local search even if the network or archive service is unavailable.
const finderEndpoint='https://power-market-finder-zr17.endearingpuppy.chatgpt.site/v1/';
function validResult(x) {
 if(!x||!['政策','新闻'].includes(x.kind)||typeof x.title!=='string'||x.title.length<6||x.title.length>150||
    /[<>\u0000-\u001f]/.test(x.title)||typeof x.source!=='string'||!x.source||x.source.length>32||
    !/^20\d\d-\d\d-\d\d$/.test(x.date)||x.date<'2015-01-01'||x.date>lastDay||!Number.isFinite(Date.parse(x.date))||
    !new Date(x.date).toISOString().startsWith(x.date))return false;
 try {
   const u=new URL(x.url);
   if(u.protocol!=='https:'||u.username||u.password||u.port||u.href!==x.url||/[#%]/.test(x.url))return false;
   if(records.some(r=>r.category==='政策新闻'&&r.url===x.url))return true;
   if(u.search||!/^\/[a-zA-Z0-9/_.-]+\.s?html?$/.test(u.pathname))return false;
   if(/^www\.(?:sx\.)?news\.cn$/.test(u.hostname))return x.kind==='新闻'&&x.source==='新华网'&&
     /^\/(?:(?:energy|fortune|politics)\/)?(?:\d{8}\/[a-f0-9]{32}\/c\.html|\d{4}-\d\d\/\d\d\/c_\d+\.htm)$/.test(u.pathname);
   return /^(?:(?:www|zfxxgk|dbj|nfj|hzj|hdj|xbj|ynb|sxb|sdb|hbj|gzb|zjb|scb|jsb|henb)\.nea\.gov\.cn|www\.ndrc\.gov\.cn|(?:www|wap)\.sasac\.gov\.cn|(?:paper|energy|finance)\.people\.com\.cn|news\.cctv\.(?:com|cn)|www\.(?:gzpec\.cn|cpnn\.com\.cn))$/.test(u.hostname)&&
     (x.kind==='新闻'||u.hostname.endsWith('.gov.cn'));
 }catch{return false}
}
function articleKey(url){return url.replace('://cpnn.com.cn/', '://www.cpnn.com.cn/').replace('/zgnyb/pad/','/zgnyb/pc/').replace(/_ext\.html$/,'.html')}
function knownNews() {
 const links=new Set(),titles=new Set();
 for(const x of records)if(x.category==='政策新闻'){
   for(const other of x.linked||[])links.add(articleKey(other.url));
   links.add(articleKey(x.url));titles.add(x.date+'|'+norm(x.title));
 }
 return x=>x.archived===true||links.has(articleKey(x.url))||titles.has(x.date+'|'+norm(x.title));
}
function mergeManual(rows) {
 const known=knownNews(),seen=new Set(),extra=[];
 for(const x of rows){
   if(!validResult(x)||!/^(?:20\d\d)-\d\d-\d\d$/.test(x.collected)||x.collected>lastDay||x.collected<x.date||known(x)||seen.has(articleKey(x.url)))continue;
   seen.add(articleKey(x.url));
   extra.push({title:x.title,url:x.url,source:x.source,date:x.date,kind:x.kind,collected:x.collected,
     category:'政策新闻',manual:true,number:'',dateNote:'',aliases:'',history:false});
 }
 if(!extra.length)return;
 items.push(...extra);
 items.sort((a,b)=>b.date.localeCompare(a.date)||a.title.localeCompare(b.title,'zh-CN'));
 records=items.map(publicItem);
 $('total').textContent=records.length;
 $('stamp').innerHTML='<i></i>最近收录 '+records.reduce((s,x)=>s>x.collected?s:x.collected,'');
 const current=$('year').value;
 $('year').innerHTML='<option value="">全部年份</option>'+[...new Set(records.map(x=>x.date.slice(0,4)))].sort().reverse().map(y=>'<option value="'+y+'">'+y+' 年</option>').join('');
 $('year').value=current;
 readStars();render(false)
}
async function findRequest(path,options={}){
 const {signal,...init}=options;
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),15700);
 if(signal)signal.addEventListener('abort',()=>ctl.abort(),{once:true});
 try{
   const response=await fetch(finderEndpoint+path,{...init,signal:ctl.signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
   const result=await response.json();
   if(!response.ok)throw Object.assign(new Error(),{notice:result.error});
   if(!Array.isArray(result.items))throw Error();
   return result
 }catch(e){throw new Error(e.notice||'暂时无法连接检索与归档服务，请稍后重试。')}
 finally{clearTimeout(timer)}
}
async function refreshArchive(){
 let path='archive';
 for(let i=0;i<200;i++){
   const data=await findRequest(path);mergeManual(data.items);
   if(!Number.isInteger(data.next)||data.next!==(i+1)*500)break;
   path='archive?offset='+data.next;
 }
}
function connectFinder(){
 const modal=$('finder'),choices=new Map(),list=$('findRows'),input=$('terms'),password=$('archiveKey');
 let result=[],attempt,reviewing=false,pending=false,caption='',hasArchive=true,autoReveal=false;
 const scope=$('seekScope'),source=$('seekSource'),start=$('seekStart'),end=$('seekEnd'),events=$('withEvents');
 const nav=$('seekNav'),older=$('seekOlder'),back=$('seekBack'),forward=$('seekForward'),onlyNew=$('onlyNew');
 const pageSize=10;
 let page=0,depth=0,next=null,more=false,busy=false,explicit=false;
 source.innerHTML='<option value="">全部来源</option>'+JSON.parse($('catalog').textContent).discoverySources.map(s=>'<option>'+esc(s)+'</option>').join('');
 start.max=end.max=lastDay;
 function defaults(){
   scope.value='all';source.value=start.value=end.value='';events.checked=onlyNew.checked=true;
   explicit=autoReveal=false;
 }
 defaults();
 const blank=t=>{list.innerHTML='<div class="findBlank">'+esc(t)+'</div>'};
 const error=t=>{$('commitError').textContent=t;$('commitError').hidden=!t};
 const summary=()=>{
   $('chosen').textContent='已选 '+choices.size+' 条';
   $('review').disabled=busy||!choices.size;
   $('commitRows').textContent='确认归档 '+choices.size+' 条';
 };
 function showRows(){
   const known=knownNews();
   for(const [url,x] of choices)if(known(x))choices.delete(url);
   const visible=result.filter(x=>!onlyNew.checked||!known(x));
   const pages=Math.max(1,Math.ceil(visible.length/pageSize));
   page=Math.max(0,Math.min(page,pages-1));
   const rows=reviewing?[...choices.values()]:visible.slice(page*pageSize,(page+1)*pageSize);
   nav.hidden=reviewing||(!more&&pages===1&&next===null);
   older.hidden=!more;back.disabled=!page;forward.disabled=page+1>=pages&&next===null;
   $('seekNumber').textContent=visible.length?'第 '+(page+1)+' / '+pages+' 页'+(next===null?'':' · 还有更多'):'';
   back.hidden=forward.hidden=pages===1&&next===null;
   if(page+1>=pages&&next!==null)forward.textContent='加载更多';
   else forward.textContent='下一页';
   list.innerHTML=rows.map(x=>{
     const saved=known(x),title=esc(x.title);
     const tag=x.event?'<span class="eventTag">'+(x.related?'关联报道':'同一事件')+' · '+esc(x.event)+'</span>':'';
     return '<div class="row">'+(reviewing?'':'<input type="checkbox" aria-label="选择 '+title+'" data-pick="'+result.indexOf(x)+'" '+(saved?'disabled':choices.has(x.url)?'checked':'')+'>')+
       '<div><a target="_blank" rel="noopener noreferrer" href="'+esc(x.url)+'">'+title+'</a><small>'+esc(x.date)+' · '+esc(x.source)+(x.reprint?'（署名转载）':'')+' · '+esc(x.kind)+tag+'</small></div>'+
       (saved?'<span class="was">已归档</span>':'')+'</div>';
   }).join('');
   if(!rows.length)blank(result.length?'当前结果均已归档，可取消“仅看未归档”查看。':'当前范围暂无匹配结果，可缩短关键词或调整筛选条件。');
   $('findStatus').textContent=caption+(hasArchive?'':' · 未能同步最新归档');
   list.scrollTop=0;summary()
 }
 function step(finish){
   reviewing=finish;nav.hidden=true;
   $('findHeading').innerHTML=icon(finish?'file':'globe')+(finish?'核对归档条目':'站外检索');
   $('commitForm').hidden=!finish;$('findFooter').hidden=$('findSearch').hidden=finish;
   password.value='';$('confirmed').checked=false;error('');
 }
 function loading(on){
   busy=on;$('findGo').disabled=onlyNew.disabled=on;
   if(on)nav.hidden=true;
   summary();
 }
 function invalidate(){
   attempt?.abort();attempt=undefined;nav.hidden=true;
   choices.clear();result=[];page=depth=0;next=null;more=false;loading(false);
   $('findStatus').textContent='按发布日期从新到旧排列';
   blank('设置好关键词和筛选条件后，点击检索。');
 }
 async function search(batch=0,offset=0){
   const q=input.value.trim();
   if(!q){invalidate();input.focus();return}
   if(start.value&&end.value&&start.value>end.value){invalidate();blank('开始日期不能晚于结束日期。');return}
   if(!batch&&!offset)invalidate();
   attempt?.abort();const req=attempt=new AbortController();
   const params={q,scope:scope.value==='all'?'':scope.value,source:source.value,from:start.value,to:end.value,
     related:events.checked?'':'0',depth:batch,offset};
   const path='search?'+Object.entries(params).filter(([,v])=>v).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
   loading(true);
   $('findStatus').textContent=batch?'正在读取历史栏目…':'正在检索公开资料…';
   blank(offset?'正在加载更多结果…':batch?'正在查阅更早的栏目…':'正在查询公开资料…');
   try{
     const [data]=await Promise.all([findRequest(path,{signal:req.signal}),
       refreshArchive().then(()=>{hasArchive=true},()=>{hasArchive=false})]);
     if(req!==attempt)return;
     const prior=offset?result:[],unique=new Set(prior.map(x=>articleKey(x.url)));
     const rows=data.items.filter(x=>{
       if(!validResult(x)||!Number.isInteger(x.expires)||!/^[a-f0-9]{64}$/.test(x.proof)||unique.has(articleKey(x.url)))return false;
       unique.add(articleKey(x.url));return true
     });
     result=prior.concat(rows);
     for(const x of rows)if(choices.has(x.url))choices.set(x.url,x);
     depth=batch;more=!!data.more;next=Number.isInteger(data.next)&&data.next>offset?data.next:null;
     page=offset?page+1:0;
     const known=knownNews(),n=result.filter(x=>!known(x)).length;
     if(!offset&&autoReveal){onlyNew.checked=true;autoReveal=false}
     if(!explicit&&onlyNew.checked&&result.length&&(!n||result.some(x=>known(x)&&(norm(x.title)===norm(q)||(x.event&&result.length<=pageSize))))){
       onlyNew.checked=false;autoReveal=true;
     }
     const label=batch?'历史栏目第 '+batch+' 批 · ':scope.value==='history'?'历史索引 · ':'';
     const status=data.total?' · 已读取 '+data.loaded+'/'+data.total+' 个栏目':'';
     caption=label+'匹配 '+(data.count??result.length)+' 条 · 已加载未归档 '+n+' 条'+status;
     if(!data.loaded&&scope.value==='live')caption='最新栏目暂不可用，请改查历史索引';
     showRows();
   } catch(e) {
     if(req!==attempt)return;
     if(result.length||more)showRows();else blank(e.message);
     $('findStatus').textContent='检索未完成 · '+e.message;
   } finally{if(req===attempt)loading(false)}
 }
 $('discover').onclick=()=>{
   closeMenus();step(false);input.value=$('query').value.trim().slice(0,80);defaults();invalidate();
   modal.showModal();
   if(input.value)search();else{blank('可搜索“省间现货转正”“南方区域”或“辅助服务”等关键词。');input.focus()}
 };
 $('findClose').onclick=()=>{if(!pending)modal.close()};
 modal.oncancel=e=>{if(pending)e.preventDefault()};
 modal.onclose=()=>{invalidate();password.value='';list.innerHTML=''};
 $('findForm').onsubmit=e=>{e.preventDefault();return search()};
 input.oninput=start.oninput=end.oninput=invalidate;
 for(const field of [scope,source,events])field.onchange=()=>{invalidate();if(input.value.trim())return search()};
 $('seekReset').onclick=()=>{defaults();invalidate();input.focus()};
 onlyNew.onchange=()=>{explicit=true;autoReveal=false;page=0;if(result.length)showRows()};
 back.onclick=()=>{if(!busy&&page){page--;showRows()}};
 forward.onclick=()=>{
   if(busy)return;
   const known=knownNews();
   if((page+1)*pageSize<result.filter(x=>!onlyNew.checked||!known(x)).length){page++;showRows()}
   else if(next!==null)return search(depth,next);
 };
 older.onclick=()=>{if(!busy&&more)return search(depth+1)};
 list.onchange=e=>{
   const box=e.target,x=result[Number(box.dataset.pick)];
   if(!x||reviewing||knownNews()(x)){box.checked=false;return}
   if(box.checked&&choices.size>=20){box.checked=false;$('chosen').textContent='每次最多选择 20 条';return}
   if(box.checked)choices.set(x.url,x);else choices.delete(x.url);summary()
 };
 $('review').onclick=()=>{if(!busy&&choices.size){step(true);showRows();if(!choices.size){step(false);showRows()}}};
 $('changeSelection').onclick=()=>{if(!pending){step(false);showRows()}};
 $('commitForm').onsubmit=async e=>{
   e.preventDefault();if(pending||!reviewing||!choices.size||!$('confirmed').checked||!password.value)return;
   const disable=on=>{pending=on;for(const id of ['findClose','commitRows','changeSelection','archiveKey','confirmed'])$(id).disabled=on};
   const body=JSON.stringify({items:[...choices.values()],password:password.value,confirm:true});
   password.value='';disable(true);error('');$('commitRows').textContent='正在归档…';
   try{
     const data=await findRequest('archive',{method:'POST',body,headers:{'Content-Type':'text/plain;charset=UTF-8'}});
     if(![...choices.keys()].every(url=>data.items.some(x=>x.url===url&&validResult(x))))throw Error('请刷新核对归档结果。');
     mergeManual(data.items);modal.close();
     tab='feed';reset();filter.origin='manual';desc=true;relevantMonth();render();up();
     toast('成功归档 '+data.added+' 条'+(data.existing?' · 已存在 '+data.existing+' 条':''))
   }catch(e){error(e.message);password.focus()}
   finally{disable(false);summary()}
 };
 if(typeof fetch==='function'){
   refreshArchive().catch(()=>{hasArchive=false});
   window.addEventListener('pageshow',e=>{if(e.persisted)refreshArchive().catch(()=>{hasArchive=false})})
 }
}
connectFinder();
