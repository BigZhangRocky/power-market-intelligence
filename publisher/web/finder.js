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
   if(u.hostname==='www.news.cn'&&!(x.kind==='新闻'&&x.source==='新华网'&&/^\/\d{8}\/[a-f0-9]{32}\/c\.html$/.test(u.pathname)))return false;
   return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.href===x.url&&!/[?#%]/.test(x.url)&&
     /^(?:(?:www|dbj|nfj|hzj|hdj|xbj|ynb)\.nea\.gov\.cn|www\.ndrc\.gov\.cn|www\.news\.cn|paper\.people\.com\.cn|www\.(?:gzpec\.cn|cpnn\.com\.cn))$/.test(u.hostname)&&
     /^\/[a-zA-Z0-9/_-]+\.html?$/.test(u.pathname)&&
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
 return x=>links.has(articleKey(x.url))||titles.has(x.date+'|'+norm(x.title));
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
 const blank=t=>{list.innerHTML='<div class="findBlank">'+esc(t)+'</div>'};
 const error=t=>{$('commitError').textContent=t;$('commitError').hidden=!t};
 const summary=()=>{
   $('chosen').textContent='已选 '+choices.size+' 条';
   $('review').disabled=!choices.size;
   $('commitRows').textContent='确认归档 '+choices.size+' 条';
 };
 function showRows(){
   const known=knownNews();
   for(const [url,x] of choices)if(known(x))choices.delete(url);
   const rows=reviewing?[...choices.values()]:result.filter(x=>!$('onlyNew').checked||!known(x));
   list.innerHTML=rows.map(x=>{
     const saved=known(x),title=esc(x.title);
     return '<div class="row">'+(reviewing?'':'<input type="checkbox" aria-label="选择 '+title+'" data-pick="'+result.indexOf(x)+'" '+(saved?'disabled':choices.has(x.url)?'checked':'')+'>')+
       '<div><a target="_blank" rel="noopener noreferrer" href="'+esc(x.url)+'">'+title+'</a><small>'+esc(x.date)+' · '+esc(x.source)+' · '+esc(x.kind)+'</small></div>'+
       (saved?'<span class="was">已归档</span>':'')+'</div>';
   }).join('');
   if(!rows.length)blank(result.length?'匹配结果均已归档，可取消“仅看未归档”查看。':'暂无匹配结果，可缩短关键词或改用其他词。');
   $('findStatus').textContent=caption+(hasArchive?'':' · 未能同步最新归档');
   list.scrollTop=0;summary()
 }
 function step(finish){
   reviewing=finish;
   $('findHeading').innerHTML=icon(finish?'file':'globe')+(finish?'核对归档条目':'站外检索');
   $('commitForm').hidden=!finish;$('findFooter').hidden=$('findSearch').hidden=finish;
   password.value='';$('confirmed').checked=false;error('');
 }
 async function search(){
   const q=input.value.trim();if(!q){input.focus();blank('输入关键词后点击检索。');return}
   attempt?.abort();const req=attempt=new AbortController();
   choices.clear();result=[];summary();$('findGo').disabled=true;
   $('findStatus').textContent='正在检索公开资料…';blank('正在查询公开栏目和历史资料…');
   try{
     const [data]=await Promise.all([findRequest('search?q='+encodeURIComponent(q),{signal:req.signal}),
       refreshArchive().then(()=>{hasArchive=true},()=>{hasArchive=false})]);
     if(req!==attempt)return;
     const unique=new Set();
     result=data.items.filter(x=>{
       if(!validResult(x)||!Number.isInteger(x.expires)||!/^[a-f0-9]{64}$/.test(x.proof)||unique.has(articleKey(x.url)))return false;
       unique.add(articleKey(x.url));return true
     });
     const known=knownNews(),n=result.filter(x=>!known(x)).length;
     // Keep explicit choices. Reveal archived hits if the filter would hide the exact headline or all results.
     if(autoReveal){$('onlyNew').checked=true;autoReveal=false}
     if($('onlyNew').checked&&result.length&&(!n||result.some(x=>known(x)&&norm(x.title)===norm(q)))){
       $('onlyNew').checked=false;autoReveal=true;
     }
     caption='匹配 '+result.length+' 条 · 新资料 '+n+' 条 · '+(data.loaded?'已读取 '+data.loaded+'/'+data.total+' 个栏目':'栏目暂不可用，仅历史资料');
     showRows()
   } catch(e) {
     if(req!==attempt)return;
     blank(e.message);$('findStatus').textContent='检索未完成';
   } finally{if(req===attempt)$('findGo').disabled=false}
 }
 $('discover').onclick=()=>{
   closeMenus();step(false);input.value=$('query').value.trim().slice(0,80);choices.clear();result=[];summary();
   modal.showModal();
   if(input.value)search();else{blank('可搜索“电力现货”“南方区域”或“辅助服务”等关键词。');$('findStatus').textContent='检索公开栏目和历史资料';input.focus()}
 };
 $('findClose').onclick=()=>{if(!pending)modal.close()};
 modal.oncancel=e=>{if(pending)e.preventDefault()};
 modal.onclose=()=>{attempt?.abort();attempt=undefined;password.value='';choices.clear();result=[];list.innerHTML='';$('findGo').disabled=false};
 $('findForm').onsubmit=e=>{e.preventDefault();search()};
 $('onlyNew').onchange=()=>{autoReveal=false;if(result.length)showRows()};
 list.onchange=e=>{
   const box=e.target,x=result[Number(box.dataset.pick)];
   if(!x||reviewing||knownNews()(x)){box.checked=false;return}
   if(box.checked&&choices.size>=20){box.checked=false;$('chosen').textContent='每次最多选择 20 条';return}
   if(box.checked)choices.set(x.url,x);else choices.delete(x.url);summary()
 };
 $('review').onclick=()=>{if(choices.size){step(true);showRows();if(!choices.size){step(false);showRows()}}};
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
