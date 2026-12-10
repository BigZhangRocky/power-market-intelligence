import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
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

function safeUrl(v, official=false){
 try {
  const u=new URL(v.trim());
  if(u.protocol!=="https:"||u.username||u.password||u.port||/[\s<>"'\\]/.test(v)||v.length>700)return "";
  if(official){
   const h=u.hostname;
   const gov=h.endsWith(".gov.cn")&&(/^\w[\w.-]*\.gov\.cn$/.test(h));
   const csg=["www.bidding.csg.cn","bidding.csg.cn","cxwt.sc.csg.cn"].includes(h)&&/^\/(?:zbgg|fzbgg|zbhxrgs|zjjgg|ggxx|xggg|lbgg|sygg)\/\d+\.jhtml$/.test(u.pathname);
   const sgcc=["ecp.sgcc.com.cn","sgccetp.com.cn","www.sgccetp.com.cn"].includes(h)&&!u.search&&!u.hash&&/\/[^/]+\/[^/]+/.test(u.pathname);
   if(!(gov||csg||sgcc)||u.search||u.hash||/token|password|secret|login|private|download/i.test(u.pathname))return "";
   if(gov&&!/\.(?:html?|shtml|jsp)$/i.test(u.pathname))return "";
  }
  return u.href;
 }catch{return "";}
}

function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

function publicRecord(r){
 const f=r.fields, url=safeUrl(f["原文链接"]||"",true);
 const title=r.title, rawDate=f["发布日期"]||"", date=rawDate.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
 const uncertain=/待核|未核实|未取得|未确认|截图|第三方|非公开|内部|涉密|保密|密码[:：]|凭据|密钥|账号|令牌|token|password|secret|github\.com|https?:\/\/|@/i;
 if(!url||!date||!title||!["政策","新闻","采购"].includes(f["类型"])||title.length>180||uncertain.test(title)||uncertain.test(rawDate)||uncertain.test(f["阶段"]||"")||uncertain.test(f["发布机构"]||"")||f["公开发布"]==="否"||/[\x00-\x1f<>]/.test(title))return null;
 // Only these public metadata fields ever leave the private repo; no original body, analysis or free-text log.
 return {title,date,url,collected:r.collected,category:{"policy-news":"政策新闻","procurement":"南网采购","sgcc-procurement":"国网采购"}[r.stream]};
}

function publicPage(records,date){
 const seen=new Set(), items=records.map(publicRecord).filter(Boolean).sort((a,b)=>b.collected.localeCompare(a.collected)||b.date.localeCompare(a.date)||a.title.localeCompare(b.title,"zh-CN")).filter(x=>{if(seen.has(x.url))return false;seen.add(x.url);return true;});
 const cards=items.map(x=>'<article data-category="'+esc(x.category)+'"><div class="meta">'+esc(x.category)+'　发布 '+esc(x.date)+'　收录 '+esc(x.collected)+'</div><h2><a rel="noopener noreferrer" target="_blank" href="'+esc(x.url)+'">'+esc(x.title)+'</a></h2><span class="source">'+esc(new URL(x.url).hostname)+'</span></article>').join("");
 return {count:items.length,html:'<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>电力市场情报中心</title><style>body{margin:0;background:#f2f5f8;color:#243547;font:15px/1.7 system-ui,-apple-system,sans-serif}header{background:#14334e;color:white;padding:38px 20px}main,.wrap{max-width:1000px;margin:auto}main{padding:24px 18px 48px}h1{font-size:30px;margin:0 0 8px}.note{color:#596b7d;font-size:13px}.controls{display:flex;gap:12px;flex-wrap:wrap;margin:18px 0}input,select{padding:12px;border:1px solid #bacbd8;border-radius:7px;background:white;font:inherit;color:inherit}input{flex:1;min-width:200px}article{background:white;border:1px solid #dfe7ee;border-radius:10px;padding:18px;margin:0 0 12px}h2{font-size:18px;margin:6px 0}a{color:#174a73;text-decoration:none}a:hover{text-decoration:underline}.meta,.source{font-size:12px;color:#596b7d}.source{word-break:break-all}footer{border-top:1px solid #d7e0e8;padding-top:16px}.empty{padding:20px}[hidden]{display:none!important}</style></head><body><header><div class="wrap"><h1>电力市场情报中心</h1><div>公开政策 · 市场动态 · 电网采购</div></div></header><main><p class="note">归档截至 '+esc(date)+'（北京时间）。本网站仅选录经规则筛选的公开官方来源标题及原文链接；不代表完整市场或采购覆盖。</p><div class="controls"><input id="q" type="search" aria-label="搜索标题" placeholder="搜索标题、来源或日期"><select id="cat" aria-label="分类"><option value="">全部分类</option><option>政策新闻</option><option>南网采购</option><option>国网采购</option></select></div><p id="count" class="note">'+items.length+' 条选录</p><section id="items">'+cards+'</section><p id="empty" class="empty" hidden>没有匹配记录</p><footer class="note">以原发布机构公告为准。收录日不等于公告发布日；中标候选人不等于最终中标人。</footer></main><script>const q=document.querySelector("#q"),cat=document.querySelector("#cat"),rows=[...document.querySelectorAll("article")];function filter(){let n=0;for(const r of rows){r.hidden=!(r.textContent.toLowerCase().includes(q.value.trim().toLowerCase())&&(!cat.value||r.dataset.category===cat.value));if(!r.hidden)n++;}document.querySelector("#count").textContent=n+" 条选录";document.querySelector("#empty").hidden=n!==0;}q.addEventListener("input",filter);cat.addEventListener("change",filter);filter();</script></body></html>'};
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
const all=[];
for(let i=0;i<90;i++){for(const s of streams){const a=load(shift(date,-i),s);if(a.countOK&&a.status!=="failed")all.push(...a.records);}}
const pub=publicPage(all,date);
const out=path.join(root,"publisher-build");
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(path.join(out,"site"),{recursive:true});fs.mkdirSync(path.join(out,"mail"),{recursive:true});
fs.writeFileSync(path.join(out,"site","index.html"),pub.html);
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
console.log(JSON.stringify({date,public_records:pub.count,email_messages:messages.length,streams:archives.map(a=>({stream:a.stream,status:a.status,count:a.records.length}))}));
if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,"public_count="+pub.count+"\n");
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)main();
export {parseArchive,safeUrl,esc,publicRecord,publicPage,renderMail};
