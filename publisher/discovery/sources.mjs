import reviewed from './selected.json' with {type:'json'};

import references from './references.json' with {type:'json'};
import {matchReports,normalize,canonical} from './match.mjs';
export const library=[...reviewed,...references];
const verified=new Map(library.map(x=>[x.url,x]));
const listed=new Set(library.filter(x=>x.eventUrl||x.inLibrary).map(x=>canonical(x.url)));
// Only fixed public section pages are fetched. User input is handled as literal text.
export const sections = [
 'https://www.nea.gov.cn/sjzz/jgs/index.htm',
 'https://www.ndrc.gov.cn/xwdt/tzgg/',
 'https://www.ndrc.gov.cn/xxgk/zcfb/tz/',
 'https://nfj.nea.gov.cn/xwzx/tzgg/',
 'https://nfj.nea.gov.cn/xwzx/jgdt/',
 'https://www.gzpec.cn/news/scyj/index.html',
 'https://www.gzpec.cn/information/zxtz/',
 'https://hdj.nea.gov.cn/dtyw/tzgg/',
 'https://hzj.nea.gov.cn/dtyw/jgdt/',
 'https://dbj.nea.gov.cn/dtyw/jgdt/',
 'https://xbj.nea.gov.cn/dtyw/jgdt/',
 'https://ynb.nea.gov.cn/dtyw/gzdt/',
 'https://www.cpnn.com.cn/news/dianli2023/',
 'https://www.cpnn.com.cn/news/dfny/',
 'https://www.cpnn.com.cn/news/kj/',
 'https://www.cpnn.com.cn/news/baogao2023/',
 'https://www.cpnn.com.cn/news/zngc/',
 'https://www.news.cn/energy/',
 'https://finance.people.com.cn/GB/70846/index.html',
 'https://wap.sasac.gov.cn/n2588025/n2588124/index.html',
 'https://sxb.nea.gov.cn/dtyw/jgdt/',
 'https://sdb.nea.gov.cn/dtyw/jgdt/',
 'https://hbj.nea.gov.cn/dtyw/jgdt/',
 'https://sdb.nea.gov.cn/dtyw/tzgg/',
 'https://hdj.nea.gov.cn/dtyw/jgdt/',
 'https://gzb.nea.gov.cn/dtyw/jgdt/',
 'https://zjb.nea.gov.cn/dtyw/jgdt/',
 'https://scb.nea.gov.cn/dtyw/jgdt/',
 'https://jsb.nea.gov.cn/dtyw/jgdt/',
 'https://www.ndrc.gov.cn/xxgk/jd/jd/',
 'https://henb.nea.gov.cn/dtyw/jgdt/',
 'https://www.ndrc.gov.cn/xxgk/zcfb/ghxwj/'
];
export function sectionPage(base,page=0){
 if(!sections.includes(base)||!Number.isInteger(page)||page<0||page>15)return null;
 if(page===0)return base;
 const u=new URL(base);
 if(u.hostname==='www.news.cn')return null;
 if(u.hostname==='www.nea.gov.cn')return page<=13?new URL('zjgx_'+(page+1)+'.htm',base).href:null;
 if(u.hostname==='finance.people.com.cn')return new URL('index'+(page+1)+'.html',base).href;
 if(u.hostname==='wap.sasac.gov.cn')return null;
 return new URL('index_'+page+'.html',base).href;
}
const names={
 "sxb.nea.gov.cn":"山西能源监管办","sdb.nea.gov.cn":"山东能源监管办","hbj.nea.gov.cn":"华北能源监管局",
 "gzb.nea.gov.cn":"贵州能源监管办","zjb.nea.gov.cn":"浙江能源监管办","scb.nea.gov.cn":"四川能源监管办","jsb.nea.gov.cn":"江苏能源监管办",
 "henb.nea.gov.cn":"河南能源监管办","zfxxgk.nea.gov.cn":"国家能源局","finance.people.com.cn":"人民网","www.news.cn":"新华网","www.sasac.gov.cn":"国务院国资委","wap.sasac.gov.cn":"国务院国资委","news.cctv.com":"央视网",

 "www.nea.gov.cn":"国家能源局", "www.ndrc.gov.cn":"国家发展改革委",
 "nfj.nea.gov.cn":"南方能源监管局", "hdj.nea.gov.cn":"华东能源监管局",
 "dbj.nea.gov.cn":"东北能源监管局", "hzj.nea.gov.cn":"华中能源监管局",
 "xbj.nea.gov.cn":"西北能源监管局", "ynb.nea.gov.cn":"云南能源监管办",
 "www.gzpec.cn":"广州电力交易中心","www.cpnn.com.cn":"中国能源新闻网"
};
export function sourceOf(url){
 try {
  const u=new URL(url),p=u.pathname,h=u.hostname;
  if(u.protocol!=='https:'||u.host!==h||u.href!==url||u.username||u.password||/[#%]/.test(url)||url.length>290) return '';
  const checked=verified.get(url);
  if(checked?.source)return checked.source; // Exact, reviewed article only, no new host-wide permissions.
  if(u.search)return '';
  if(h==='finance.people.com.cn')return /^\/n2?\/\d{4}\/\d{4}\/c\d+-\d+\.html$/.test(p)?names[h]:'';
  if(h==='www.sasac.gov.cn'||h==='wap.sasac.gov.cn')return /^\/n2588025\/n2588124\/c\d+\/content\.html$/.test(p)?names[h]:'';
  if(h==='news.cctv.com')return /^\/\d{4}\/\d\d\/\d\d\/ARTI[A-Za-z0-9]+\.shtml$/.test(p)?names[h]:'';
  if(h==='www.news.cn'&&/^\/energy\/\d{8}\/[a-f0-9]{32}\/c\.html$/.test(p))return names[h];
  if(h==='www.news.cn')return /^\/\d{8}\/[a-f0-9]{32}\/c\.html$/.test(p)&&reviewed.some(x=>x.url===url&&x.kind==='新闻')?'新华网':'';
  if(h==='paper.people.com.cn' && /^\/(?:rmrb|zgnyb)\/(?:pc|pad)\/content\/\d{6}\/\d\d\/content_\d+\.html$/.test(p))
    return p.startsWith('/rmrb/')?'人民日报':'中国能源报';
  if(!Object.hasOwn(names,h))return '';
  if(h==='www.nea.gov.cn'||h==='zfxxgk.nea.gov.cn')return /^\/(?:\d{8}\/[0-9a-f]{32}\/c\.html|\d{4}-\d\d\/\d\d\/c_\d+\.htm)$/.test(p)?names[h]:'';
  if(h==='www.gzpec.cn'&&!/^\/(?:news\/(?:scyj|gsdt)|information\/zxtz)\//.test(p))return '';
  if(h==='www.cpnn.com.cn'&&!/^\/news\/(?:dianli2023|dfny|kj|baogao2023|zngc)\//.test(p))return '';
  return /^\/(?:[a-z0-9_]+\/){1,5}\d{6}\/t\d{8}_\d+(?:_ext)?\.html$/.test(p)?names[h]:'';
 }catch{return ''}
}
export const linkedReport=url=>listed.has(canonical(url));
export const today=()=>new Date(Date.now()+28800000).toISOString().slice(0,10);
const dayPattern=/(20\d\d)[年.\/-](\d{1,2})[月.\/-](\d{1,2})日?/;
const market=/电力市场|电力现货|现货市场|电力交易|交易电量|电能量|市场化交易|售电|出清|电改|绿电|绿证|绿色电力|调频|电力辅助|辅助服务|电价|电力中长期|新能源|储能|虚拟电厂|源网荷储|省间互济|电力互济|电力体制改革|需求响应|需求侧|电网调度|交易平台|区域电力|电力系统/;
const denied=/未核实|待核|未确认|截图|非公开|内部|涉密|密码|账号|口令|凭据|招标|采购|中标|招聘|承装|[<>@\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]|https?:|登录|令牌|secret|token|password/i;
export function eligible(x) {
 return typeof x?.title==='string'&&x.title.length>=6&&x.title.length<=150&&!denied.test(x.title)&&
  (market.test(x.title)||verified.get(x.url)?.title===x.title)&&typeof x.date==='string'&&
  /^20\d\d-\d\d-\d\d$/.test(x.date)&&x.date>='2015-01-01'&&x.date<=today()&&
  Number.isFinite(Date.parse(x.date))&&new Date(x.date).toISOString().startsWith(x.date)&&
  typeof x.url==='string'&&!!sourceOf(x.url)&&x.source===sourceOf(x.url)&&
  (x.kind==='新闻'||(x.kind==='政策'&&(new URL(x.url).hostname.endsWith('.gov.cn')||verified.get(x.url)?.kind==='政策')));
}
const clean=s=>s.replace(/<[^>]{0,2000}>/g,' ').replace(/&(?:nbsp|#160);/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
export function extract(html,base){
 const out=[];
 const body=html.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<!--[\s\S]*?-->/g,'');
 const matches=[...body.matchAll(/<a\b([^>]{1,1800})>([\s\S]{0,1400}?)<\/a\s*>/gi)];
 for(const [i,m] of matches.entries()){
  const href=/\bhref\s*=\s*["']([^"']{1,350})["']/i.exec(m[1])?.[1];
  if(!href)continue;
  let url;try{url=new URL(href,base);if(url.hostname!==new URL(base).hostname&&!(url.hostname==='zfxxgk.nea.gov.cn'&&new URL(base).hostname==='www.nea.gov.cn'))continue;url.protocol='https:'}catch{continue}
  const source=sourceOf(url.href);
  if(!source)continue;
  const label=clean(m[2]),full=clean(/\btitle\s*=\s*["']([^"']{5,210})["']/i.exec(m[1])?.[1]||'');
  const title=(full.length>=label.replace(dayPattern,'').trim().length?full:label).replace(/(?:^20\d\d[-\/.]\d\d[-\/.]\d\d\s*|\s*20\d\d[-\/.]\d\d[-\/.]\d\d$)/g,'').trim();
  if(!market.test(title)||/(?:…|\.{3})$|&(?:lt|gt);|新能源汽车|储能新品|事故隐患|涉网安全|充电设施|招商|安全检查/.test(title))continue;
  if(/新能源|储能/.test(title)&&!/入市|现货|市场|交易|电价|消纳|调度|出清|电力系统|辅助服务|虚拟电厂|绿证|绿电|需求响应|报量报价/.test(title))continue;
  const after=body.slice(m.index+m[0].length,Math.min(matches[i+1]?.index??Infinity,m.index+m[0].length+300)).split(/<\/li>|<li\b/i)[0];
  const before=body.slice(Math.max(0,m.index-220),m.index).split(/<li\b[^>]*>/i);
  const d=(label+' '+clean(after)).match(dayPattern)||(before.length>1&&clean(before.at(-1)).match(dayPattern));
  if(!d)continue;
  const date=d[1]+'-'+d[2].padStart(2,'0')+'-'+d[3].padStart(2,'0');
  const kind=url.hostname.endsWith('.gov.cn')&&/关于|印发|征求.*意见/.test(title)&&/公告|通知|函|意见|办法|细则|规则/.test(title)&&!/解读|答记者问|访谈|座谈|会议|召开|发布会|报道/.test(title)?'政策':'新闻';
  const row={title,date,url:url.href,source,kind};
  if(eligible(row))out.push(row);
 }
 return out;
}
export async function readSection(url,fetcher,timeout) {
 const ctl=new AbortController();
 const timer=setTimeout(()=>ctl.abort(),timeout);
 try {
  const r=await fetcher(url,{signal:ctl.signal,redirect:'manual',headers:{accept:'text/html'}});
  if(!r.ok||!r.body||Number(r.headers.get('content-length'))>1200000)throw Error('HTTP '+r.status);
  const reader=r.body.getReader(),decoder=new TextDecoder(/gbk|gb2312/i.test(r.headers.get('content-type')||'')?'gb18030':'utf-8');
  let html='',count=0;
  while(true){
    const part=await reader.read();if(part.done)break;
    if((count+=part.value.byteLength)>1200000){await reader.cancel();throw Error('too large')}
    html+=decoder.decode(part.value,{stream:true});
  }
  html+=decoder.decode();
  if(!/<a\b/i.test(html)||!/电力|能源|人民网|国资委/.test(html))throw Error('not a section');
  return extract(html,url);
 }finally{clearTimeout(timer)}
}
export const usable = row=>eligible({...row,source:sourceOf(row.url)});
// Some worker runtimes use an epoch clock while evaluating modules.
// Validate publication dates with the request clock and renew on the next Beijing day.
let indexedOn,checkedLibrary;
function forToday(){
 const day=today();
 if(indexedOn!==day){checkedLibrary=library.filter(usable);indexedOn=day}
 return checkedLibrary;
}
export const facets=[...new Set([...library.map(x=>sourceOf(x.url)),...sections.map(x=>names[new URL(x).hostname])].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
export function lookup(rows,q,opts={}){
 return matchReports(rows.filter(usable),q,opts,sourceOf,linkedReport);
}
const ttl=600000,historyTTL=86400000;
const validPages=new Map();
for(let d=0;d<=15;d++)for(const url of sections){
 const key=sectionPage(url,d);if(key)validPages.set(key,d);
}
async function recent(db,now,depth){
 const entries=new Map(),older=[];
 if(db)try{
  // Column snapshots have a fixed number of possible keys. Reading older pages never exposes raw HTML.
  const {results}=await db.prepare('SELECT url,fetched,rows_json FROM public_sections WHERE fetched>? AND fetched<=?').bind(now-historyTTL,now).all();
  for(const x of results){
   const d=validPages.get(x.url);
   if(d===undefined||(!d&&now-x.fetched>=ttl))continue;
   try{
    const rows=JSON.parse(x.rows_json);
    const host=new URL(x.url).host;
    if(!Array.isArray(rows)||!rows.every(r=>eligible(r)&&(new URL(r.url).host===host||(host==='www.nea.gov.cn'&&new URL(r.url).host==='zfxxgk.nea.gov.cn'))))continue;
    if(d===depth)entries.set(x.url,rows);
    else if(d>0)older.push(...rows);
   }catch{}
  }
 }catch{console.warn('section_cache_read_failed')}
 return {entries,older};
}
async function remember(db,now,states,cache,urls){
 if(!db)return;
 const sql='INSERT INTO public_sections(url,fetched,rows_json) VALUES (?,?,?) ON CONFLICT(url) DO UPDATE SET fetched=excluded.fetched,rows_json=excluded.rows_json WHERE excluded.fetched>public_sections.fetched';
 try{
  const changes=[];
  for(const [index,state] of states.entries()){
   const url=urls[index];
   if(state.status!=='fulfilled'||cache.has(url))continue;
   const data=JSON.stringify(state.value);
   if(data.length<80000)changes.push(db.prepare(sql).bind(url,now,data));
  }
  if(changes.length)await db.batch(changes);
 }catch{console.warn('section_cache_write_failed')}
}
export function options(params){
 const from=params.get('from')||'',to=params.get('to')||'',scope=params.get('scope')||'all',source=params.get('source')||'';
 const offset=Number(params.get('offset')||0),depth=Number(params.get('depth')||0);
 for(const date of [from,to])if(date&&(!/^20\d\d-\d\d-\d\d$/.test(date)||date<'2015-01-01'||date>today()||!Number.isFinite(Date.parse(date))||!new Date(date).toISOString().startsWith(date)))throw Error('日期范围应在 2015 年至今天之间。');
 if(from&&to&&from>to)throw Error('开始日期不能晚于结束日期。');
 if(!['all','history','live'].includes(scope)||source&&!facets.includes(source))throw Error('请重新选择检索范围或来源。');
 if(!Number.isInteger(depth)||depth<0||depth>15||(scope==='live'&&depth)||!Number.isInteger(offset)||offset<0||offset>50000)throw Error('页码无效。');
 return {from,to,source,scope,depth,offset,related:params.get('related')!=='0'};
}
export async function discover(q,fetcher=(url,options)=>globalThis.fetch(url,options),db,opts={}){
 const {depth=0,scope='all',offset=0}=opts;
 const now=Date.now(),{entries:cache,older}=await recent(db,now,depth);
 const urls=scope==='history'&&!depth?[]:sections.map(u=>sectionPage(u,depth)).filter(Boolean);
 const timeout=cache.size>=10?3300:8200;
 const states=await Promise.allSettled(urls.map(u=>cache.get(u)??readSection(u,fetcher,timeout)));
 await remember(db,now,states,cache,urls);
 const ok=states.filter(s=>s.status==='fulfilled');
 const live=ok.flatMap(s=>s.value);
 const catalog=forToday();
 const pool=scope==='live'?live:[...catalog,...older,...live];
 const matches=matchReports(pool,q,opts,sourceOf,linkedReport);
 const limit=80,items=matches.slice(offset,offset+limit);
 const count=matches.length;
 const loaded=ok.length,total=urls.length;
 if(db&&total)console.log('section_reads',JSON.stringify({depth,loaded,total,cached:cache.size}));
 return {items,count,offset,loaded,total,cached:urls.filter(u=>cache.has(u)).length,depth,
  indexed:catalog.length,more:scope!=='live'&&depth<15,next:offset+limit<count?offset+limit:null,facets};
}
