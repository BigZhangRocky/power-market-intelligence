import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {reviewedNews,reportTypes} from "./news-sources.mjs";
import {renderSite} from "./site.mjs";
import reviewedArticles from "./discovery/selected.json" with {type:"json"};
import {eligible,sourceOf} from "./discovery/sources.mjs";

function parseArchive(raw, date, stream) {
 const m=raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
 if(!m) throw Error("缺少归档元数据");
 const meta=Object.fromEntries(m[1].split(/\r?\n/).map(s=>s.match(/^([a-z_]+):\s*(.*)$/)).filter(Boolean).map(x=>[x[1],x[2].trim()]));
 if(meta.collected_date!==date||meta.stream!==stream||meta.schema_version!=="1"||!/^(complete|partial|failed|no_update)$/.test(meta.status)||!/^\d+$/.test(meta.records_count||""))throw Error("归档日期、数据流或格式不匹配");
 const records=[];let r=null, last=null;
 for(const line of raw.slice(m[0].length).split(/\r?\n/)){
  const h=line.match(/^### \[([^\]]+)\]\s+(.+)$/);
  if(h){r={title:h[2].trim(),fields:{},stream,collected:date};records.push(r);last=null;continue;}
  if(/^#{1,3}\s/.test(line)){r=null;last=null;continue;}
  if(!r)continue;
  const f=line.match(/^-\s+([^：:]{1,35})[：:]\s*(.*)$/);
  if(f){last=f[1].trim();if(!Object.hasOwn(r.fields,last))r.fields[last]=f[2].trim();else last=null;continue;}
  if(last&&/^\s{2,}[-*]\s/.test(line))r.fields[last]+="\n"+line.trim();
 }
 const countOK=Number(meta.records_count)===records.length&&!(meta.status==="no_update"&&records.length!==0);
 return {stream,date,status:countOK?meta.status:"partial",countOK,records};
}

// Curated public search vocabulary: only exact verified document numbers/URLs.
// No private summaries, analyses, raw tags or archival metadata are exported.
const NINE_PDF="https://www.yjx.gov.cn/contentImg/uploadfile/document_20140902/20150401090452829.pdf";
const REGIONAL_DETAILS="https://www.gzpec.cn/law/jygz/202506/t20250624_34712.html";
const POLICY_ALIASES=Object.freeze({
 "中发〔2015〕9号":"电改9号文 电改9号文原文 电改九号文 新一轮电力体制改革 2015年电改",
 "发改经体〔2015〕2752号":"电改配套文件 六个配套文件 推进电力市场建设 电力交易机构组建 售电侧改革",
 "发改体改〔2022〕118号":"118号文 全国统一电力市场建设 全国统一电力市场体系",
 "发改价格〔2025〕136号":"136号文 新能源全量入市 新能源全面入市 新能源上网电量全部入市 新能源电价市场化 机制电价",
 "发改办能源〔2017〕1453号":"第一批现货试点 首批电力现货市场建设试点",
 "发改办能源规〔2019〕828号":"现货市场试点 深化现货市场建设",
 "发改能源规〔2020〕889号":"889号文 中长期交易基本规则",
 "发改价格〔2021〕1439号":"1439号文 煤电全量入市 工商业用户入市",
 "发改能源规〔2023〕1217号":"1217号文 现货市场基本规则",
 "发改办体改〔2023〕813号":"813号文 现货市场建设 结算试运行 转正式运行",
 "南方监能市场〔2025〕65号":"65号文 南方区域现货市场运行规则 南方区域电力现货市场结算试运行规则（连续运行阶段） 连续结算试运行 2025年V1.0"
});

function safeUrl(v, official=false){
 try {
  const u=new URL(v.trim());
  if(u.protocol!=="https:"||u.username||u.password||u.port||/[\s<>"'\\]/.test(v)||v.length>700)return "";
  if(official){
   const h=u.hostname;
   const gov=h.endsWith(".gov.cn")&&(/^\w[\w.-]*\.gov\.cn$/.test(h));
   const csg=["www.bidding.csg.cn","bidding.csg.cn","cxwt.sc.csg.cn"].includes(h)&&/^\/(?:zbgg|fzbgg|zbhxrgs|zjjgg|ggxx|xggg|lbgg|sygg)\/\d+\.jhtml$/.test(u.pathname);
   const sgcc=["ecp.sgcc.com.cn","sgccetp.com.cn","www.sgccetp.com.cn"].includes(h)&&!u.search&&!u.hash&&/\/[^/]+\/[^/]+/.test(u.pathname);
   const approved=u.href===NINE_PDF||u.href===REGIONAL_DETAILS;
   const regulationDb=h==="zfxxgk.ndrc.gov.cn"&&/^\/(?:web|wap)\/iteminfo\.jsp$/.test(u.pathname)&&/^\?id=\d{1,9}$/.test(u.search);
   if(!(gov||csg||sgcc||approved)||(u.search&&!regulationDb)||u.hash||/token|password|secret|login|private|download/i.test(u.pathname))return "";
   if(gov&&!/\.(?:html?|shtml|jsp)$/i.test(u.pathname)&&!approved)return "";
  }
  return u.href;
 }catch{return "";}
}

function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

// Link only explicitly verified reports to their event, never publish raw "other sources".
const linkedArticles=new Map();
for(const row of reviewedArticles){
 if(!row.eventUrl)continue;
 const {url,title,kind,date}=row,source=sourceOf(url);
 if(kind!=="新闻"||!eligible({title,url,kind,date,source})||!safeUrl(row.eventUrl,true))
   throw Error("Invalid verified event link");
 if(!linkedArticles.has(row.eventUrl))linkedArticles.set(row.eventUrl,[]);
 linkedArticles.get(row.eventUrl).push({title,url,source,date,tags:row.tags||""});
}

function publicRecord(r){
 const f=r.fields, link=f["原文链接"]||"";
 const approved=reviewedNews(r,safeUrl(link));
 const publicLink=safeUrl(link,true);
 const news=r.stream==="policy-news"&&f["类型"]==="新闻";
 // Legacy government records need no new metadata. An explicit but invalid
 // attribution never falls through to that legacy path.
 if((Object.hasOwn(f,"来源标识")||Object.hasOwn(f,"核验方式"))&&!approved)return null;
 const triangle="https://hdj.nea.gov.cn/dtyw/tzgg/202611/P020261111312655248161.pdf";
 const officialPdf=link===triangle&&r.stream==="policy-news"&&f["类型"]==="政策"&&
   f["公开发布"]==="是"&&f["文号或项目编号"]==="华东监能市场〔2026〕96号"&&
   f["发布日期"]==="2026-11-11"&&f["发布机构"]==="国家能源局华东监管局"&&f["阶段"]==="正式发布";
 const url=approved||officialPdf?link:publicLink;
 const title=r.title, rawDate=f["发布日期"]||"", date=rawDate.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
 const uncertain=/待核|未核实|未取得|未确认|截图|第三方|非公开|内部|涉密|保密|密码[:：]|凭据|密钥|账号|令牌|token|password|secret|github\.com|https?:\/\/|@/i;
 const rawNo=f["文号或项目编号"]||"";
 const number=f["类型"]==="政策"&&!uncertain.test(rawNo)&&(/^[\u4e00-\u9fff]{1,22}〔20\d{2}〕\d{1,6}号$/.test(rawNo)||/^20\d{2}年第\d{1,6}号令$/.test(rawNo))?rawNo:"";
 // The original 2015 document scan is verified; its earliest public release date is not.
 const nine=url===NINE_PDF&&number==="中发〔2015〕9号"&&title==="关于进一步深化电力体制改革的若干意见"&&date==="2015-04-09"&&f["阶段"]==="正式发布"&&f["发布机构"]==="中共中央、国务院";
 if(url===NINE_PDF&&!nine)return null;
 if(!url||!date||!title||!["政策","新闻","采购"].includes(f["类型"])||title.length>180||uncertain.test(title)||(uncertain.test(rawDate)&&!nine)||uncertain.test(f["阶段"]||"")||uncertain.test(f["发布机构"]||"")||(Object.hasOwn(f,"公开发布")&&f["公开发布"]!=="是")||/[\x00-\x1f<>]/.test(title))return null;
 let aliases=number&&Object.hasOwn(POLICY_ALIASES,number)?POLICY_ALIASES[number]:url===REGIONAL_DETAILS?"南方区域电力市场现货电能量交易实施细则 南方区域电力市场现货结算实施细则 信息披露实施细则 注册实施细则 2025年V1.0版 连续结算试运行":"";
 const dateNote=nine?"公开印发消息日期；文件落款2015-03-15，最早公开日未确定":"";

 // Only these public metadata fields ever leave the private repo; no original body, analysis or free-text log.
 const attributes=approved||(news&&reportTypes.includes(f["报道属性"])?{reportType:f["报道属性"]}:{});
 if(news&&linkedArticles.has(url)){
  const reports=linkedArticles.get(url).filter(a=>a.date===date);
  aliases=reports.flatMap(a=>[a.title,a.source,a.tags]).join(" ");
  const linked=reports.filter(a=>a.url!==url).map(({title,url,source})=>({title,url,source}));
  if(linked.length)attributes.linked=linked;
 }
 // The NEA portal also publishes dispatches from its regional offices.
 if(news&&!approved&&new URL(url).hostname==="www.nea.gov.cn"&&
    ["东北能源监管局","华北能源监管局","山西能源监管办","江苏能源监管办","西北能源监管局"].includes(f["发布机构"]))
    attributes.source=f["发布机构"];
 return {...attributes,title,date,url,number,aliases,dateNote,kind:f["类型"],collected:validDate(r.collected)?r.collected:"",history:!!r.history,category:{"policy-news":"政策新闻","procurement":"南网采购","sgcc-procurement":"国网采购"}[r.stream]};
}

function validDate(v){if(!/^\d{4}-\d{2}-\d{2}$/.test(v||""))return false;const d=new Date(v+"T00:00:00Z");return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===v;}

function dateMatches(value,from,to){if(!from&&!to)return true;if(!value||!validDate(value))return false;return (!from||value>=from)&&(!to||value<=to);}

function parseHistory(raw,year,stream,asOf){
 const m=raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
 if(!m)throw Error("历史归档缺少元数据");
 const meta=Object.fromEntries(m[1].split(/\r?\n/).map(s=>s.match(/^([a-z_]+):\s*(.*)$/)).filter(Boolean).map(x=>[x[1],x[2].trim()]));
 if(meta.archive_type!=="historical_backfill"||meta.publication_year!==String(year)||!validDate(meta.collected_date))throw Error("历史年度或归档类型不匹配");
 const a=parseArchive(raw,meta.collected_date,stream);
 if(!a.countOK||a.status==="failed")return [];
 if(meta.collected_date>asOf)return [];
 return a.records.map(r=>{
  const f=r.fields;
  const explicit=(f["补录日期"]||f["实际整理日期"]||f["收录日期"]||"").match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  const evidence=(f["机器证据"]||"").match(/实际整理日期[：:]\s*(\d{4}-\d{2}-\d{2})/)?.[1];
  const d=explicit||evidence||"";
  return {...r,collected:validDate(d)?d:"",history:true};
 }).filter(r=>{const d=(r.fields["发布日期"]||"").match(/^\d{4}-\d{2}-\d{2}/)?.[0];return validDate(d)&&d.startsWith(String(year)+"-")&&d<=asOf&&(!r.collected||r.collected<=asOf);});
}

function publicPage(records,date){
 if(!validDate(date))throw Error("无效的发布日期");
 const seen=new Set(), publishedTitles=new Set();
 const items=records.map(publicRecord).filter(Boolean).filter(x=>validDate(x.date)&&x.date>="2015-01-01"&&x.date<=date)
 .sort((a,b)=>Number(a.history)-Number(b.history)||b.collected.localeCompare(a.collected)||b.date.localeCompare(a.date))
 .filter(x=>{
   const u=new URL(x.url);
   const host=["www.bidding.csg.cn","bidding.csg.cn"].includes(u.hostname)?"bidding.csg.cn":
     u.hostname.replace(/^www\.(cpnn\.com\.cn|chinapower\.org\.cn)$/,"$1");
   const key=host+u.pathname+u.search;
   const titleKey=x.kind==="新闻"&&x.source?x.source+"|"+x.date+"|"+x.title.normalize("NFKC").replace(/\s/g,""):"";
   if(seen.has(key)||(titleKey&&publishedTitles.has(titleKey)))return false;
   seen.add(key);
   if(titleKey)publishedTitles.add(titleKey);
   return true;
 })
 .sort((a,b)=>b.date.localeCompare(a.date)||a.title.localeCompare(b.title,"zh-CN"));
 const policyItems=items.filter(x=>x.category==="政策新闻"&&["政策","新闻"].includes(x.kind)
   &&(x.source||!/(^|\.)(?:csg\.cn|sgcc\.com\.cn|sgccetp\.com\.cn)$/.test(new URL(x.url).hostname)));
 return {items,count:items.length,html:renderSite(items,date,false),
   policyCount:policyItems.length,policyHtml:renderSite(policyItems,date,true)};
}

function renderMail(archives,date){
 const names={"policy-news":"政策新闻","procurement":"南网采购","sgcc-procurement":"国网采购"};
 const status={complete:"已覆盖计划范围",no_update:"已检索，无新增",partial:"部分覆盖",failed:"采集失败",missing:"缺档或未完成",not_scheduled:"非计划执行日",not_enabled:"尚未接入"};
 const intro="电力市场情报｜"+date+" 每日简报（北京时间收录日）";
 let text=intro+"\n按收录日期整理，包含此前发布的补录。缺档不等于无新增。\n\n",body="";
 for(const a of archives){
 const label=names[a.stream]+" · "+status[a.status]+" · "+(a.records.length?`${a.records.length} 条归档记录`:"未列出记录");
 text+=label+"\n";body+='<h2 style="color:#174a73;font-size:19px">'+esc(label)+'</h2>';
 for(const r of a.records){
  text+="\n"+r.title+"\n";body+='<section style="border-bottom:1px solid #dce4ea;padding:12px 0"><h3 style="font-size:16px;margin:0 0 8px">'+esc(r.title)+'</h3>';
  for(const k of ["发布日期","地区","发布机构","阶段","文号或项目编号","核心内容","技术影响","标包","预算/限价","投标截止","中标信息","中标人及金额"]){
   if(!r.fields[k])continue;const v=r.fields[k].slice(0,12000);
   text+=k+"："+v+"\n";body+='<p style="margin:5px 0;white-space:pre-wrap"><b>'+esc(k)+'：</b>'+esc(v)+'</p>';
  }
  const link=safeUrl(r.fields["原文链接"]||"");
  if(link){text+="来源："+link+"\n";body+='<p><a href="'+esc(link)+'">原文/来源</a></p>';}
  body+="</section>";
 }
 text+="\n";
 }
 const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body style="font:15px/1.7 system-ui,sans-serif;color:#243547;max-width:760px;margin:auto;padding:20px"><header style="background:#14334e;color:white;padding:20px"><h1 style="font-size:23px">'+esc(intro)+'</h1></header><p>按收录日期整理；含历史补录。缺档不等于无新增，媒体转载与技术影响研判请核实原文。</p>'+body+'<p style="font-size:12px;color:#586b7a">金额以公告类型为准；中标候选人不是最终中标人。此为个人邮件，不用于公开网站。</p></body></html>';
 return {key:"daily-"+date,subject:"【电力市场情报】"+date+" 每日简报",text,html};
}
function main(){
const root=process.cwd();
const args=process.argv.slice(2);
const date=args.find(x=>/^\d{4}-\d{2}-\d{2}$/.test(x))||new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const late=args.includes("--allow-missing");
const streams=["policy-news","procurement","sgcc-procurement"];
function shift(d,n){let t=new Date(d+"T00:00:00Z");t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10)}
function load(d,s){
 const p=path.join(root,"daily",s,d.slice(0,4),d.slice(5,7),d+".md");
 if(!fs.existsSync(p))return {stream:s,date:d,status:s==="sgcc-procurement"&&!fs.existsSync(path.join(root,"daily",s))?"not_enabled":s==="procurement"&&[0,6].includes(new Date(d+"T00:00:00Z").getUTCDay())?"not_scheduled":"missing",records:[]};
 if(fs.lstatSync(p).isSymbolicLink())throw Error("不读取符号链接");
 return parseArchive(fs.readFileSync(p,"utf8"),d,s);
}
const archives=streams.map(s=>load(date,s));
const all=[];let historyFiles=0,dailyFiles=0,skippedFiles=0;
// Enumerate only known archive paths; never copy or publish any raw repository file.
function safeDir(p){return fs.existsSync(p)&&fs.lstatSync(p).isDirectory()&&!fs.lstatSync(p).isSymbolicLink();}
function safeFile(p){return fs.existsSync(p)&&fs.lstatSync(p).isFile()&&!fs.lstatSync(p).isSymbolicLink();}
for(const s of streams){
 const dp=path.join(root,"daily",s), hp=path.join(root,"history",s);
 if(safeDir(dp)){
  for(const y of fs.readdirSync(dp).filter(y=>/^\d{4}$/.test(y)&&Number(y)>=2015&&Number(y)<=Number(date.slice(0,4)))){
   const yd=path.join(dp,y);if(!safeDir(yd))continue;
   for(const m of fs.readdirSync(yd).filter(m=>/^(0[1-9]|1[0-2])$/.test(m))){
    const md=path.join(yd,m);if(!safeDir(md))continue;
    for(const name of fs.readdirSync(md)){
     const d=name.slice(0,-3);if(!name.endsWith(".md")||!validDate(d)||!d.startsWith(y+"-"+m+"-")||d>date)continue;
     const p=path.join(md,name);if(!safeFile(p))continue;
     try{const a=parseArchive(fs.readFileSync(p,"utf8"),d,s);if(a.countOK&&a.status!=="failed"){all.push(...a.records);dailyFiles++;}else skippedFiles++;}catch{skippedFiles++;}
    }
   }
  }
 }
 if(safeDir(hp)){
  for(const name of fs.readdirSync(hp)){
   const y=name.slice(0,-3);if(!/^\d{4}\.md$/.test(name)||Number(y)<2015||Number(y)>Number(date.slice(0,4)))continue;
   const p=path.join(hp,name);if(!safeFile(p))continue;
   try{const list=parseHistory(fs.readFileSync(p,"utf8"),y,s,date);all.push(...list);historyFiles++;}catch{skippedFiles++;}
  }
 }
}
const pub=publicPage(all,date);
const out=path.join(root,"publisher-build");
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(path.join(out,"site"),{recursive:true});fs.mkdirSync(path.join(out,"mail"),{recursive:true});
fs.writeFileSync(path.join(out,"site","index.html"),pub.html);
fs.mkdirSync(path.join(out,"site","policy"));
fs.writeFileSync(path.join(out,"site","policy","index.html"),pub.policyHtml);
const messages=[];
if(archives[0].status!=="missing"&&archives[0].status!=="failed"&&(late||archives.every(a=>!["missing","failed"].includes(a.status))))messages.push(renderMail(archives,date));
// Send due reports as separate private emails; recent 7-day catch-up, never mail old historical reports in bulk.
const reportKeys=new Set();
for(let i=0;i<7;i++){
 const d=shift(date,-i),t=new Date(d+"T00:00:00Z");
 const candidates=[];
 if(t.getUTCDay()===1){const th=new Date(shift(d,-4)+"T00:00:00Z"),y=th.getUTCFullYear(),w=Math.ceil(((th-Date.UTC(y,0,1))/86400000+1)/7);candidates.push(["weekly",y+"-W"+String(w).padStart(2,"0"),"周报"]);}
 if(t.getUTCDate()===1)candidates.push(["monthly",shift(d,-1).slice(0,7),"月报"]);
 if(d.endsWith("-01-01"))candidates.push(["yearly",String(t.getUTCFullYear()-1),"年报"]);
 for(const [kind,id,label] of candidates){
  const key=kind+"-"+id,p=path.join(root,"reports",kind,id+".md");
  if(reportKeys.has(key)||!fs.existsSync(p)||fs.lstatSync(p).isSymbolicLink())continue;
  reportKeys.add(key);
  const content=fs.readFileSync(p,"utf8");if(!content.trim()||content.length>250000)throw Error("周期报告为空或超出安全发送上限");
  messages.push({key,subject:"【电力市场情报】"+id+" "+label,text:content,html:'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body style="font:15px/1.7 sans-serif;color:#243547"><h1>'+esc(id+" "+label)+'</h1><div style="white-space:pre-wrap">'+esc(content)+'</div></body></html>'});
 }
}
fs.writeFileSync(path.join(out,"mail","messages.json"),JSON.stringify(messages));
console.log(JSON.stringify({date,public_records:pub.count,policy_records:pub.policyCount,history_files:historyFiles,daily_files:dailyFiles,skipped_files:skippedFiles,email_messages:messages.length,streams:archives.map(a=>({stream:a.stream,status:a.status,count:a.records.length}))}));
if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,"public_count="+pub.count+"\n");
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)main();
export {parseArchive,parseHistory,validDate,dateMatches,safeUrl,esc,publicRecord,publicPage,renderMail};
