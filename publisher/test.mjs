import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {runInNewContext} from "node:vm";
import {parseArchive,parseHistory,validDate,dateMatches,safeUrl,publicRecord,publicPage,renderMail} from "./render.mjs";

const date="2026-12-10";
const policy=()=>parseArchive(fs.readFileSync("daily/policy-news/2026/12/2026-12-10.md","utf8"),date,"policy-news");
const procurement=()=>parseArchive(fs.readFileSync("daily/procurement/2026/12/2026-12-10.md","utf8"),date,"procurement");
test("actual archives: parsed record counts and coverage",()=>{
  const p=policy(),c=procurement();
  assert.equal(p.countOK,true);assert.equal(c.countOK,true);
  assert.ok(p.records.length>=5);assert.ok(c.records.length>=1);
  assert.equal(p.status,"partial");assert.equal(c.status,"partial");
});
test("official link safety",()=>{
  assert.ok(safeUrl("https://www.nea.gov.cn/20261204/422b8eecefb5469aaa6b6f00ee060364/c.html",true));
  assert.ok(safeUrl("https://www.bidding.csg.cn/zbhxrgs/1200453863.jhtml",true));
  for(const u of ["javascript:alert(1)","https://github.com/example/private","https://www.nea.gov.cn.evil.com/a.html","https://user@www.nea.gov.cn/a.html","https://www.nea.gov.cn/a.html?token=x","https://dianli.mysteel.com/a/a.html"])assert.equal(safeUrl(u,true),"");
});
test("public projection never includes internal analysis or nonofficial sources",()=>{
  const p=policy(),c=procurement();
  const page=publicPage([...p.records,...c.records,...c.records],date);
  assert.ok(page.count>=2);
  assert.ok(page.html.includes("1200453863.jhtml"));
  assert.ok(page.html.includes("422b8eecefb5469aaa6b6f00ee060364"));
  assert.ok(!/github\.com|mysteel\.com|技术影响|候选报价合计|检索覆盖与限制/.test(page.html));
  assert.equal((page.html.match(/1200453863\.jhtml/g)||[]).length,1);
  const bad={...c.records[0],title:"<script>alert(1)</script>",fields:{...c.records[0].fields}};
  assert.equal(publicRecord(bad),null);
});
test("mail distinguishes missing data and retains private analytical fields",()=>{
  const m=renderMail([policy(),procurement(),{stream:"sgcc-procurement",status:"not_enabled",records:[]}],date);
  assert.ok(m.html.includes("部分覆盖"));assert.ok(m.html.includes("尚未接入"));assert.ok(m.html.includes("技术影响"));
  assert.ok(m.html.includes("mysteel.com"));assert.ok(!m.html.includes("检索覆盖与限制"));
  assert.equal(m.key,"daily-"+date);
});

test("historical publication dates, known project and public-only projection",()=>{
  const p=parseHistory(fs.readFileSync("history/policy-news/2015.md","utf8"),2015,"policy-news","2026-12-11");
  const c=parseHistory(fs.readFileSync("history/procurement/2024.md","utf8"),2024,"procurement","2026-12-11");
  assert.ok(p.length>=5);assert.ok(c.length>=3);
  const page=publicPage([...p,...c,...policy().records,...procurement().records],"2026-12-11");
  const oldPolicy=page.items.find(x=>x.url.includes("t20150323_987669.html"));
  assert.equal(oldPolicy.date,"2015-03-23");
  assert.equal(oldPolicy.collected,"2026-12-10");
  const project=page.items.find(x=>x.url.includes("1200374728.jhtml"));
  assert.equal(project.date,"2024-10-18");
  assert.equal(project.history,true);
  assert.equal(project.collected,"2026-12-09");
  assert.ok(page.html.includes('id="from"')&&page.html.includes('id="until"')&&page.html.includes('id="basis"'));
  assert.ok(!/github\.com|技术影响|机器证据|候选报价合计|mysteel\.com/.test(page.html));
  const withDuplicate=publicPage([...c,...c],"2026-12-11");
  assert.equal(withDuplicate.items.filter(x=>x.url.includes("1200374728.jhtml")).length,1);
});
test("inclusive date boundaries, unknown collection date, invalid dates",()=>{
  assert.equal(dateMatches("2024-10-18","2024-10-18","2024-10-18"),true);
  assert.equal(dateMatches("2024-10-18","2024-10-19",""),false);
  assert.equal(dateMatches("2015-03-23","","2015-12-31"),true);
  assert.equal(dateMatches("","2015-01-01",""),false);
  assert.equal(dateMatches("","",""),true);
  assert.equal(validDate("2024-02-29"),true);
  assert.equal(validDate("2023-02-29"),false);
});
function catalog(html) {
  return JSON.parse(html.match(/<script type="application\/json" id="catalog">([\s\S]*?)<\/script>/)[1]);
}

// Exercise the actual embedded client, including its event handlers, without external packages.
function browser(html, storage=new Map(),runtime={}) {
  const nodes = new Map(), handlers = {};
  function node(id) {
    if (!nodes.has(id)) nodes.set(id,{
      value:"", hidden:false, textContent:"", innerHTML:"",
      classList:{toggle(){},contains(){return false}},
      setAttribute(){},querySelector:node,focus(){},blur(){},
      getBoundingClientRect(){return {top:0}},
      showModal(){this.open=true},close(){this.open=false},
    });
    return nodes.get(id);
  }
  node("catalog").textContent=JSON.stringify(catalog(html));
  const env = {
    document:{
      getElementById:node, querySelectorAll:()=>[], querySelector:node, body:node("body"),
      addEventListener:(key,fn)=>{handlers[key]=fn},
    },
    localStorage:{
      getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v), removeItem:k=>storage.delete(k),
    },
    window:{addEventListener(){},scrollTo(){}},
    matchMedia:()=>({matches:false,addEventListener(){}}), URL, setTimeout(){}, clearTimeout(){}, ...runtime,
  };
  const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length,2);
  runInNewContext(scripts[0][1],env);
  runInNewContext(scripts[1][1],env);
  const submit=id=>node(id).onsubmit({preventDefault(){}});
  return {
    node,submit,env,
    click(dataset){
      const b={dataset,hasAttribute:()=>false,closest:s=>s==="button"||s==="nav"?b:null};
      handlers.click({target:b,detail:1});
    },
    search(q){node("query").value=q;submit("search")},
    range(from,to){node("from").value=from;node("until").value=to;submit("rangeForm")},
    more(basis="date",year=""){
      node("basis").value=basis;node("year").value=year;submit("morePanel");
    },
    feed:()=>node("feed").innerHTML,
    export:fmt=>env.formatFile(env.exportRows(),fmt),
  };
}

test("generated filter script operates on public cards",()=>{
  const page=publicPage([
    ...parseHistory(fs.readFileSync("history/policy-news/2015.md","utf8"),2015,"policy-news","2026-12-11"),
    ...parseHistory(fs.readFileSync("history/procurement/2024.md","utf8"),2024,"procurement","2026-12-11"),
    ...policy().records,...procurement().records],"2026-12-11");
  const b=browser(page.html);
  assert.match(b.node("year").innerHTML,/value="2015"/);
  b.range("2024-10-18","2024-10-18");
  assert.match(b.feed(),/适应结算运行功能加装/);
  assert.ok([...b.feed().matchAll(/datetime="([^"]+)"/g)].every(m=>m[1]==="2024-10-18"));
  b.more("collected");
  assert.doesNotMatch(b.feed(),/适应结算运行功能加装/);
  b.range("2026-12-09","2026-12-09");
  assert.match(b.feed(),/适应结算运行功能加装/);
  b.search("适应结算");
  assert.match(b.feed(),/<mark>适应结算<\/mark>/);
  b.range("2026-12-11","2026-12-09");
  assert.equal(b.node("rangeTip").className,"invalid");
  assert.match(b.feed(),/适应结算/); // Invalid form did not replace the active range.
  b.click({clear:"all"});b.range("2024-10-18","2024-10-18");
  assert.match(b.feed(),/适应结算运行功能加装/);
});

test("mandatory policy originals and aliases are published with date caveats",()=>{
  const asOf="2026-12-12";
  const years=[2015,2017,2019,2020,2021,2022,2023,2024,2025];
  const records=years.flatMap(y=>parseHistory(fs.readFileSync("history/policy-news/"+y+".md","utf8"),y,"policy-news",asOf));
  const page=publicPage(records,asOf);
  const nine=page.items.find(x=>x.number==="中发〔2015〕9号");
  assert.equal(nine.url,"https://www.yjx.gov.cn/contentImg/uploadfile/document_20140902/20150401090452829.pdf");
  assert.equal(nine.date,"2015-04-09");assert.ok(nine.dateNote.includes("2015-03-15"));
  assert.ok(nine.aliases.includes("电改9号文原文"));
  assert.ok(page.items.find(x=>x.number==="发改体改〔2022〕118号").aliases.includes("全国统一电力市场建设"));
  assert.ok(page.items.find(x=>x.number==="发改价格〔2025〕136号").aliases.includes("新能源全量入市"));
  assert.ok(page.items.find(x=>x.number==="南方监能市场〔2025〕65号").aliases.includes("连续结算试运行"));
  for(const n of ["发改办能源〔2017〕1453号","发改办能源规〔2019〕828号","发改能源规〔2020〕889号","发改价格〔2021〕1439号","发改办体改〔2023〕813号"])assert.ok(page.items.some(x=>x.number===n),n);
  assert.ok(page.items.some(x=>x.url.includes("t20240913_269509.html")));
  assert.ok(page.items.some(x=>x.url.includes("c_1310787424.htm")));
  assert.ok(page.items.some(x=>x.url.includes("t20250624_34712.html")&&x.aliases.includes("现货电能量交易实施细则")));
  assert.ok(!/github\.com|机器证据|技术影响|检索覆盖与限制/.test(page.html));
  const r=records.find(r=>r.fields["文号或项目编号"]==="中发〔2015〕9号");
  assert.equal(publicRecord({...r,fields:{...r.fields,"公开发布":"否"}}),null);
  assert.equal(publicRecord({...r,title:"内部资料"}),null);
});
test("narrow official URL exceptions do not expose arbitrary PDFs or query parameters",()=>{
  assert.ok(safeUrl("https://zfxxgk.ndrc.gov.cn/web/iteminfo.jsp?id=20379",true));
  assert.ok(safeUrl("https://www.yjx.gov.cn/contentImg/uploadfile/document_20140902/20150401090452829.pdf",true));
  assert.ok(safeUrl("https://www.gzpec.cn/law/jygz/202506/t20250624_34712.html",true));
  for(const u of ["https://www.yjx.gov.cn/unknown.pdf","https://zfxxgk.ndrc.gov.cn/web/iteminfo.jsp?id=20379&token=x","https://www.nea.gov.cn/a.html?id=1","https://www.gzpec.cn/private.html","https://www.yjx.gov.cn/contentImg/uploadfile/document_20140902/20150401090452829.pdf?x=1"])assert.equal(safeUrl(u,true),"");
});
test("generated browser keyword filter finds the core policies by common names",()=>{
  const asOf="2026-12-12";
  const records=[2015,2022,2025].flatMap(y=>parseHistory(fs.readFileSync("history/policy-news/"+y+".md","utf8"),y,"policy-news",asOf));
  const page=publicPage(records,asOf);
  for (const html of [page.html,page.policyHtml]) {
    const b=browser(html);
    for(const [q,n] of [["电改9号文原文","中发〔2015〕9号"],["全国统一电力市场建设","发改体改〔2022〕118号"],["新能源全量入市","发改价格〔2025〕136号"],["136号文","发改价格〔2025〕136号"],["南方监能市场〔2025〕65号","南方监能市场〔2025〕65号"]]){
      b.search(q);assert.ok(b.feed().includes(n),q);
    }
    b.more("date","2024");assert.doesNotMatch(b.feed(),/南方监能市场〔2025〕65号/);
    b.click({clear:"all"});b.search("连续结算试运行");assert.match(b.feed(),/南方监能市场〔2025〕65号/);
  }
});

test("policy HTML has an independent catalog, controls and calendar, with no purchase payload",()=>{
  const p=policy().records,c=procurement().records;
  const misplaced={...c[0],stream:"policy-news"};
  const page=publicPage([...p,...c,misplaced],date);
  const visible=catalog(page.policyHtml);
  assert.ok(visible.items.length>0);
  assert.deepEqual(visible.groups,["全部","政策","新闻"]);
  assert.equal(visible.items.length,page.policyCount);
  assert.deepEqual(visible.items,publicPage(p,date).items);
  assert.doesNotMatch(page.policyHtml,/采购|bidding\.csg|sgccetp|ecp\.sgcc|技术影响|机器证据|mysteel|检索覆盖与限制/);
  for (const html of [page.html,page.policyHtml]) {
    assert.deepEqual(html.match(/\bfetch\([^,]+/g),["fetch(finderEndpoint+path"]);
    assert.ok(html.includes("credentials:'omit'")&&html.includes("redirect:'error'"));
    assert.doesNotMatch(html,/登录|ChatGPT|\/api\/|<script src|静态预览|github\.com/);
  }
  const b=browser(page.policyHtml);
  b.click({cat:"1"});
  assert.ok(b.feed().includes("政策"));
  b.click({cat:"2"});
  assert.doesNotMatch(b.feed(),/class="tag ">政策/);
  b.click({cat:"0"});
  b.click({day:visible.items[0].date});
  assert.ok(b.feed().includes(visible.items[0].date));
  assert.equal(publicPage(c,date).policyCount,0);
  assert.match(browser(publicPage(c,date).policyHtml).feed(),/没有匹配/);
});

test("collection-date filtering never changes the publication sort key",()=>{
  const r=policy().records.find(x=>publicRecord(x));
  const rows=["2018-05-10","2020-05-10","2019-05-10"].map((d,i)=>({
    ...r,title:"测试公告 "+i,collected:["2026-12-10","2026-12-08","2026-12-09"][i],
    fields:{...r.fields,"发布日期":d,"原文链接":"https://www.nea.gov.cn/"+i+".html"},
  }));
  const b=browser(publicPage(rows,date).policyHtml);
  b.more("collected");b.range("2026-12-08","2026-12-10");
  const dates=()=>[...b.feed().matchAll(/datetime="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(dates(),["2020-05-10","2019-05-10","2018-05-10"]);
  b.node("order").onclick();
  assert.deepEqual(dates(),["2018-05-10","2019-05-10","2020-05-10"]);
});

test("browser-local favorites and exports respect edition, persist across tabs and ignore list filters",()=>{
  const p=publicPage([...policy().records,...procurement().records],date);
  const storage=new Map();
  const full=browser(p.html,storage);
  const buy=p.items.findIndex(x=>x.category==="南网采购");
  const news=p.items.findIndex(x=>x.category==="政策新闻");
  assert.ok(buy>=0&&news>=0);
  full.click({star:String(buy)});full.click({star:String(news)});
  full.node("nick").value="用户甲";full.submit("rename");
  full.click({nav:"saved"});full.search("不存在的筛选");
  assert.match(full.feed(),/没有匹配/);
  const csv=full.export("csv");
  assert.ok(csv.startsWith("\uFEFF"));assert.equal(csv.trim().split("\r\n").length,3);
  assert.ok(csv.includes(p.items[buy].url)&&csv.includes(p.items[news].url));
  assert.doesNotMatch(csv,/用户甲/);
  const policyTab=browser(p.policyHtml,storage);
  policyTab.click({nav:"saved"});
  assert.equal(policyTab.node("favCount").textContent,1);
  for(const fmt of ["md","csv"]) {
    const file=policyTab.export(fmt);
    assert.ok(file.includes(p.items[news].url));
    assert.doesNotMatch(file,/采购|bidding\.csg|用户甲/);
  }
  const ix=catalog(p.policyHtml).items.findIndex(x=>x.url===p.items[news].url);
  policyTab.click({star:String(ix)});
  assert.equal(policyTab.node("exportOpen").disabled,true);
  const back=browser(p.html,storage);
  assert.equal(back.env.exportRows().length,1);
  assert.equal(back.env.exportRows()[0].url,p.items[buy].url);
  assert.match(back.env.cell(' =1,"a"'),/^"' =1,""a"""$/);
  assert.equal(browser(p.html).env.exportRows().length,0);
});

const paper = (fields={},title="市场运行观察")=>({
  title,stream:"policy-news",collected:"2026-12-16",
  fields:{"类型":"新闻","发布机构":"人民日报","原文链接":"https://paper.people.com.cn/rmrb/pc/content/202611/25/content_30192958.html",
    "发布日期":"2026-11-25","公开发布":"是","来源标识":"人民日报","报道属性":"市场运行","核验方式":"原文",
    "核心内容":"private-body","技术影响":"private-note",...fields},
});
const attributed = ()=>paper({"发布机构":"南网50Hz","来源标识":"南网50Hz","核验方式":"署名转载",
  "原文链接":"https://www.eesia.cn/contents/34/8549.html","发布日期":"2025-06-30（转载页日期）","报道属性":"深度解读"},"南方电改回访");
test("reviewed news requires opt-in, attribution, a known article route and a matching stream",()=>{
  const good=paper(), link=good.fields["原文链接"];
  assert.equal(publicRecord(good).source,"人民日报");
  assert.equal(publicRecord(attributed()).reprint,true);
  assert.equal(publicRecord({...good,stream:"procurement"}),null);
  for(const f of [{"类型":"政策"},{"公开发布":"否"},{"公开发布":""},{"来源标识":"中国能源报"},{"核验方式":"署名转载"},
    {"报道属性":"私有分类"},{"发布机构":"待核实"},{"发布日期":"2026-11-25（待核）"}])
    assert.equal(publicRecord(paper(f)),null);
  delete good.fields["公开发布"];
  assert.equal(publicRecord(good),null);
  for(const address of [link+"?to=foo",link+"#x",link.replace("https:","http:"),link.replace("cn/","cn.evil.example/"),
    link.replace("rmrb","zgnyb"),link.replace("rmrb","x/../rmrb"),"https://mp.weixin.qq.com/s/abc",
    "https://radar.e2note.com/daily/archive","https://www.nea.gov.cn/news.html","https://www.bidding.csg.cn/zbgg/123.jhtml"])
    assert.equal(publicRecord(paper({"原文链接":address})),null,address);
  assert.equal(publicRecord(paper({"原文链接":link.replace("rmrb","zgnyb"),"来源标识":"中国能源报","发布机构":"中国能源报"})).source,"中国能源报");
  const site=publicPage([paper(),attributed()],"2026-12-16");
  assert.equal(site.policyCount,2);
  for(const html of [site.html,site.policyHtml])assert.ok(!/private-body|private-note|核验方式|公开发布：/.test(html));
});
test("duplicate URLs and attributed republications collapse without hiding follow-up stories",()=>{
  const story=attributed(), other="https://www.cpnn.com.cn/news/dianli2023/202506/t20250630_123456.html";
  const copy=(url,title=story.title,date=story.fields["发布日期"])=>paper({...story.fields,"原文链接":url,"发布日期":date},title);
  assert.equal(publicPage([story,copy(other),copy(other.replace("www.","")),story],"2026-12-16").count,1);
  assert.equal(publicPage([story,copy(other,"独立专访"),copy(other.replace("www.",""),"独立专访")],"2026-12-16").count,2);
  assert.equal(publicPage([story,copy(other,story.title,"2025-07-01")],"2026-12-16").count,2);
});
test("both editions filter, search and export attributed news with its public host and date",()=>{
  const site=publicPage([paper(),attributed()],"2026-12-16");
  for(const html of [site.html,site.policyHtml]){
    assert.ok(html.includes('id="reportType"'));
    const b=browser(html);
    b.search("南网50hz");assert.match(b.feed(),/南网50Hz · 转载/);assert.doesNotMatch(b.feed(),/市场运行观察/);
    b.click({clear:"all"});b.click({source:"人民日报"});assert.match(b.feed(),/市场运行观察/);
    assert.doesNotMatch(b.feed(),/南方电改回访/);
    b.click({clear:"all"});b.node("reportType").value="深度解读";b.more();
    assert.match(b.feed(),/南方电改回访/);assert.doesNotMatch(b.feed(),/市场运行观察/);
    b.click({star:"1"});
    for(const fmt of ["md","csv"])for(const field of ["南网50Hz","转载页日期","深度解读","2025-06-30","www.eesia.cn"])assert.ok(b.export(fmt).includes(field),fmt+" "+field);
  }
});
test("the signed East China rule exception is bound to the specific document",()=>{
  const fields={"类型":"政策","发布机构":"国家能源局华东监管局","文号或项目编号":"华东监能市场〔2026〕96号",
    "阶段":"正式发布","公开发布":"是","发布日期":"2026-11-11",
    "原文链接":"https://hdj.nea.gov.cn/dtyw/tzgg/202611/P020261111312655248161.pdf"};
  const row={stream:"policy-news",title:"关于印发《长三角电力市场短期互济交易实施细则（试行）》的通知",fields};
  assert.equal(publicRecord(row).number,fields["文号或项目编号"]);
  for(const k of Object.keys(fields))assert.equal(publicRecord({...row,fields:{...fields,[k]:fields[k]+"改"}}),null,k);
});

test("manual lookup on both editions keeps link and date, deduplicates, reviews and archives only the chosen row",async()=>{
 const p=publicPage([paper(),...procurement().records],"2026-12-17");
 const candidate={title:"关于加快推进虚拟电厂发展的指导意见",date:"2025-04-11",url:"https://www.ndrc.gov.cn/xxgk/zcfb/tz/202504/t20250411_1397162.html",kind:"政策",source:"国家发展改革委",proof:"a".repeat(64),expires:Date.now()+600000};
 for(const html of [p.html,p.policyHtml]){
   const storage=new Map(),payloads=[],paths=[];
   const endpoint="https://power-market-finder-zr17.endearingpuppy.chatgpt.site/v1/";
   const fetch=async(url,opts)=>{
     paths.push(url);
     if(opts.method==="POST"){
       const data=JSON.parse(opts.body);payloads.push(data);
       if(data.password==="wrong")return {ok:false,json:async()=>({error:"归档口令不正确。"})};
       return {ok:true,json:async()=>({added:1,items:[{...candidate,collected:"2026-12-17",unexpected:"不应显示"}]})};
     }
     return {ok:true,json:async()=>url===endpoint+"archive"?{items:[],next:null}:
       {loaded:5,total:14,items:[candidate,candidate,{...candidate,url:"javascript:alert(1)"},
        {...candidate,url:"https://www.nea.gov.cn.bad.invalid/news.html"},{...candidate,...publicRecord(paper())}]}};
   };
   const b=browser(html,storage,{fetch,AbortController});
   const flush=()=>new Promise(resolve=>setImmediate(resolve));
   await flush();
   b.node("query").value="虚拟电厂";b.node("onlyNew").checked=true;b.node("discover").onclick();
   await flush();
   assert.ok(paths.includes(endpoint+"search?q="+encodeURIComponent("虚拟电厂")));
   const list=b.node("findRows");
   assert.equal((list.innerHTML.match(/data-pick=/g)||[]).length,1);
   assert.ok(list.innerHTML.includes(candidate.url));assert.ok(list.innerHTML.includes('target="_blank"'));
   assert.ok(!/bad\.invalid|javascript:|市场运行观察/.test(list.innerHTML));
   b.node("onlyNew").checked=false;b.node("onlyNew").onchange();
   assert.ok(list.innerHTML.includes("已归档"));
   list.onchange({target:{dataset:{pick:"0"},checked:true}});
   b.node("review").onclick();assert.equal(b.node("commitForm").hidden,false);
   b.node("archiveKey").value="wrong";b.submit("commitForm");await flush();assert.equal(payloads.length,0);
   b.node("confirmed").checked=true;b.submit("commitForm");await flush();assert.equal(b.node("archiveKey").value,"");
   assert.equal(b.node("commitError").textContent,"归档口令不正确。");
   b.node("archiveKey").value="test-only";b.submit("commitForm");await flush();
   assert.deepEqual(payloads[1].items,[candidate]);
   assert.ok(paths.every(x=>x.startsWith(endpoint)&&!x.includes("test-only")));
   assert.ok(!JSON.stringify([...storage]).includes("test-only"));
   assert.ok(b.feed().includes(candidate.title)&&b.feed().includes("手动归档"));
   assert.ok(!b.feed().includes("不应显示"));
   b.env.mergeManual([{...candidate,collected:"2026-12-17"}]);b.click({clear:"all"});
   b.search("虚拟电厂");
   assert.equal((b.feed().match(/<article>/g)||[]).length,1);
 }
});

test("public discovery source and date validation, with a read-only channel check on pull requests",async()=>{
 const {lookup,extract,sections,discover}=await import("./discovery/sources.mjs");
 const base="https://hzj.nea.gov.cn/dtyw/jgdt/";
 const sample='<li><a href="./202611/t20261115_312022.html">电力市场建设工作进展</a><span>2026-11-10</span></li>';
 const batch=extract(sample,base);
 assert.equal(batch.length,1);assert.equal(batch[0].date,"2026-11-10");
 assert.equal(lookup(batch,"电力市场 监管局").length,1);
 assert.equal(extract(sample.replace("2026-11-10",""),base).length,0);
 assert.equal(extract(sample.replace("./202611","https://other.invalid/202611"),base).length,0);
 const read=await discover("电力市场",async(url,opts)=>{
    assert.equal(opts.redirect,"manual");
    if(url===base)return new Response(sample);
    return new Response(null,{status:302,headers:{Location:"https://external.invalid/"}});
 });
 assert.equal(read.loaded,1);
 assert.ok(read.items.some(x=>x.url===batch[0].url));
 const hist=await discover("省间现货",async()=>new Response("offline",{status:503}));
 assert.equal(hist.loaded,0);assert.ok(hist.items.length>=2);
 // No archive writes, keywords or credentials are sent to the public sites.
 if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_EVENT_NAME!=="pull_request")return;
 const counts={};
 const scan=await discover('电力',async(url,opts)=>{
    const host=new URL(url).hostname;
    assert.ok(sections.includes(url));
    try{
     const res=await fetch(url,opts);
     const size=res.ok?extract(await res.clone().text(),url).length:0;
     counts[host]=(counts[host]||0)+size;
     return res
    }catch(err){counts[host]??=0;throw err}
 });
 console.log("live_sources",JSON.stringify({sections_ok:scan.loaded,total:scan.total,candidates:counts}));
});

// Deployment probe. Uses only public data and submits an empty request with no credentials.
test("anonymous Pages clients can read the service, while unauthenticated archives are rejected",async t=>{
 const origin="https://bigzhangrocky.github.io";
 const base="https://power-market-finder-zr17.endearingpuppy.chatgpt.site/v1/";
 assert.ok(fs.readFileSync("publisher/web/finder.js","utf8").includes("const finderEndpoint='"+base+"'"));
 if(process.env.CHECK_FINDER!=="1"&&!(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_EVENT_NAME==="pull_request"))return;
 const probe=async(path,post=false)=>{
   const response=await fetch(base+path,{method:post?"POST":"GET",headers:{Origin:origin},redirect:"manual",
     body:post?"{}":undefined,signal:AbortSignal.timeout(20000)});
   const json=/application\/json/.test(response.headers.get("content-type")||"");
   const data=json?await response.json():{};
   const cors=response.headers.get("access-control-allow-origin");
   console.log("finder_check",JSON.stringify({path:path.split("?")[0],post,status:response.status,json,cors,
     loaded:data.loaded,total:data.total,indexed:data.indexed,rows:data.items?.length,requiresPassword:data.error==="请输入归档口令。"}));
   return {status:response.status,validCors:cors===origin||cors==="*",data};
 };
 let rows;
 try{rows=await Promise.all([probe("archive"),probe("archive",true),probe("search?q="+encodeURIComponent("现货")),
   probe("search?q="+encodeURIComponent("我国首个区域电力市场正式运行")+"&scope=history")])}
 catch(e){if(process.env.CHECK_FINDER==="1")throw e;t.skip("finder_check network unavailable: "+e.name);return}
 const [list,denied,search,history]=rows;
 assert.ok(denied.status>=400,"an anonymous request must not be accepted");
 if(rows.some(r=>r.status>=500)&&process.env.CHECK_FINDER!=="1"){t.skip("finder_check upstream unavailable");return}
 assert.ok(rows.every(r=>r.validCors));
 assert.equal(list.status,200);assert.ok(Array.isArray(list.data.items));
 assert.equal(denied.status,400);assert.equal(denied.data.error,"请输入归档口令。");
 assert.equal(search.status,200);assert.ok(search.data.items?.length);
 assert.equal(history.status,200);assert.ok(history.data.indexed>=346);
 assert.equal(history.data.total,0);
 assert.ok(history.data.items.some(x=>x.source==="新华网"&&x.archived));
 assert.ok(history.data.items.some(x=>x.source==="央视网"&&x.related));
 if(process.env.CHECK_FINDER==="1")assert.ok(search.data.loaded>0,"no live source responded");
 assert.ok(search.data.items.every(x=>x.url.startsWith("https://")&&/^[a-f0-9]{64}$/.test(x.proof)));
});

test("linked public headlines stay searchable in both versions without duplicating an archived event",async()=>{
 const asOf="2026-12-18",headline="我国首个区域电力市场正式运行";
 const archive=parseHistory(fs.readFileSync("history/policy-news/2026.md","utf8"),2026,"policy-news",asOf);
 const original=archive.find(x=>x.title==="南方区域电力市场转入正式运行");
 assert.ok(original);
 const p=publicPage([original],asOf);
 assert.equal(p.count,1);assert.equal(p.policyCount,1);
 const story=p.items[0].linked[0];
 assert.equal(story.source,"新华网");assert.equal(story.title,headline);
 assert.equal(story.url,"https://www.news.cn/20261024/c5e04816df524b2ebc1f8e53f32ac4c9/c.html");
 assert.equal(publicRecord({...original,fields:{...original.fields,"公开发布":"否"}}),null);
 assert.ok(!publicRecord({...original,fields:{...original.fields,"发布日期":"2026-10-25"}}).linked);
 const {discover}=await import("./discovery/sources.mjs");
 const result=await discover("“**"+headline+"**”",async()=>{throw Error("offline")});
 assert.equal(result.items.length,5);assert.ok(result.items.some(x=>x.url===story.url));
 assert.equal(new Set(result.items.map(x=>x.event)).size,1);
 for(const html of [p.html,p.policyHtml]){
  const fetch=async url=>({ok:true,json:async()=>url.endsWith("archive")?{items:[]}:
   {...result,items:result.items.map(x=>({...x,proof:"e".repeat(64),expires:Date.now()+60000}))}});
  const b=browser(html,new Map(),{fetch,AbortController});
  for(const q of [headline,"“**"+headline+"**”","首个区域电力市场","新华社 正式运行","国家能源局 南方区域电力市场正式运行","南方区域电力市场转入正式运行暨高质量发展推进会在广州召开"]){
   b.search(q);
   assert.equal((b.feed().match(/<article>/g)||[]).length,1,q);
   assert.ok(b.feed().includes(story.url)&&b.feed().includes(original.fields["原文链接"]));
  }
  b.click({source:'新华网'});assert.ok(b.feed().includes(story.url));
  b.range('2026-10-25','2026-10-25');assert.ok(!b.feed().includes(story.url));
  b.range('2026-10-24','2026-10-24');assert.ok(b.feed().includes(story.url));
  b.node("query").value=headline;b.node("onlyNew").checked=true;b.node("discover").onclick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(b.node("onlyNew").checked,false);
  assert.ok(b.node("findRows").innerHTML.includes(story.url));
  assert.equal((b.node("findRows").innerHTML.match(/data-pick=/g)||[]).length,5);
  assert.match(b.node("findRows").innerHTML,/关联报道.*央视网|央视网.*关联报道/);
  assert.match(b.node("findRows").innerHTML,/disabled.*已归档/);
  assert.ok(b.node("review").disabled);
 }
});
test("both discovery dialogs filter linked headlines, paginate large histories and retain explicit selections",async()=>{
 const {library,lookup,discover,options,sections,sectionPage,facets}=await import("./discovery/sources.mjs");
 const p=publicPage([paper()],"2026-12-18");
 assert.ok(sections.length>=32);
 assert.equal(sectionPage(sections[0],16),null);
 assert.throws(()=>options(new URLSearchParams("from=2021-02-29")));
 assert.throws(()=>options(new URLSearchParams("depth=1&scope=live")));
 assert.throws(()=>options(new URLSearchParams("source=unlisted")));
 assert.equal(lookup(library,"南网50Hz",{source:"南网50Hz"})[0].reprint,true);
 const related=lookup(library,"省间现货转正");
 assert.equal(related.length,3);
 assert.ok(related.every(x=>x.date.startsWith('2024')&&!x.title.includes('试运行')));
 const headline="我国首个区域电力市场正式运行";
 const day=lookup(library,headline,{from:'2026-10-24',to:'2026-10-24'});
 assert.ok(day.length>1&&day.every(x=>x.date==='2026-10-24'));
 assert.ok(lookup(library,headline).every(x=>!/试运行/.test(x.title)));
 for(const html of [p.html,p.policyHtml]){
   const seen=[],read=[];
   const fetch=async url=>{
     if(url.endsWith('archive'))return {ok:true,json:async()=>({items:[]})};
     const u=new URL(url),opts=options(u.searchParams);seen.push(opts);
     const data=await discover(u.searchParams.get("q"),async target=>{read.push(target);throw Error("offline")},null,opts);
     return {ok:true,json:async()=>({...data,items:data.items.map(x=>({...x,proof:"1".repeat(64),expires:Date.now()+60000}))})};
   };
   const b=browser(html,new Map(),{fetch,AbortController}),n=b.node,rows=n("findRows");
   n("discover").onclick();
   for(const name of facets)assert.ok(n("seekSource").innerHTML.includes(name));
   for(const x of lookup(library,'').filter(x=>!x.archived))assert.ok(b.env.validResult(x),x.url);
   n("seekScope").value="history";n("terms").value=headline;
   await n("seekScope").onchange();
   assert.match(rows.innerHTML,/人民日报/);assert.match(rows.innerHTML,/关联报道/);
   n("withEvents").checked=false;await n("withEvents").onchange();
   assert.doesNotMatch(rows.innerHTML,/人民日报|关联报道/);
   n("seekSource").value="新华网";await n("seekSource").onchange();
   assert.equal((rows.innerHTML.match(/data-pick=/g)||[]).length,1);assert.match(rows.innerHTML,/已归档/);
   n("seekReset").onclick();n("seekScope").value="history";n("terms").value="电力";
   n("seekStart").value="2021-01-01";n("seekEnd").value="2021-12-31";
   await b.submit("findForm");
   assert.match(rows.innerHTML,/2021-/);assert.doesNotMatch(rows.innerHTML,/2026-/);
   n("seekStart").value="2022-01-01";await b.submit("findForm");
   assert.match(rows.innerHTML,/开始日期不能晚于/);
   n("seekStart").value=n("seekEnd").value="";n("onlyNew").checked=false;n("onlyNew").onchange();
   await b.submit("findForm");
   assert.equal(read.length,0);
   assert.equal((rows.innerHTML.match(/data-pick=/g)||[]).length,10);
   const item=rows.innerHTML.match(/data-pick="(\d+)" >/)?.[1];assert.ok(item);
   rows.onchange({target:{dataset:{pick:item},checked:true}});
   for(let i=0;i<8;i++)await n("seekForward").onclick();
   assert.equal(seen.at(-1).offset,80);assert.match(n("seekNumber").textContent,/第 9 /);
   assert.equal(n("chosen").textContent,"已选 1 条");
   await n("seekOlder").onclick();
   assert.equal(seen.at(-1).depth,1);assert.ok(read.length>10);
   assert.ok(read.every(url=>sections.some(base=>sectionPage(base,1)===url)));
   n("review").onclick();assert.equal(n("commitForm").hidden,false);
   assert.equal(n("seekNav").hidden,true);assert.equal((rows.innerHTML.match(/<a /g)||[]).length,1);
 }
});

test('worker startup without a request clock cannot empty the historical index',async()=>{
 const originalNow=Date.now;
 let service;
 try{
  Date.now=()=>0;
  service=await import('./discovery/sources.mjs?startup');
 }finally{Date.now=originalNow}
 const history=await service.discover('我国首个区域电力市场正式运行',undefined,null,{scope:'history'});
 assert.equal(history.indexed,service.library.length);
 assert.equal(history.items.length,5);
 assert.ok(service.facets.includes('央视网'));
});
