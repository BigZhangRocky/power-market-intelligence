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
  assert.ok(page.html.includes('id="from"')&&page.html.includes('id="to"')&&page.html.includes('id="basis"')&&page.html.includes('value="2015"'));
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
test("generated filter script operates on public cards",()=>{
  const page=publicPage([
    ...parseHistory(fs.readFileSync("history/policy-news/2015.md","utf8"),2015,"policy-news","2026-12-11"),
    ...parseHistory(fs.readFileSync("history/procurement/2024.md","utf8"),2024,"procurement","2026-12-11"),
    ...policy().records,...procurement().records],"2026-12-11");
  const ids=["q","cat","basis","from","to","year","sort","size","items","error","count","empty","pager","pageinfo","prev","next","all","reset"];
  const elements=Object.fromEntries(ids.map(id=>[id,{value:"",hidden:false,events:{},addEventListener(type,fn){this.events[type]=fn;}}]));
  elements.basis.value="published";elements.sort.value="desc";elements.size.value="50";
  const cards=page.items.map(x=>({dataset:{category:x.category,published:x.date,collected:x.collected},textContent:x.title+" "+x.date,hidden:false}));
  elements.items.querySelectorAll=()=>cards;elements.items.appendChild=()=>{};
  const script=page.html.match(/<script>([\s\S]+)<\/script>/)[1];
  runInNewContext(script,{document:{getElementById:id=>elements[id],querySelectorAll:()=>[]}});
  const project=cards.find(x=>x.textContent.includes("适应结算运行功能加装"));
  assert.ok(project);
  elements.from.value="2024-10-18";elements.to.value="2024-10-18";
  elements.from.events.change();
  assert.equal(project.hidden,false);
  assert.ok(cards.filter(x=>!x.hidden).every(x=>x.dataset.published==="2024-10-18"));
  elements.basis.value="collected";elements.basis.events.change();
  assert.equal(project.hidden,true);
  elements.from.value="2026-12-09";elements.to.value="2026-12-09";elements.from.events.change();
  assert.equal(project.hidden,false);
  elements.q.value="适应结算";elements.q.events.input();
  assert.equal(project.hidden,false);
  elements.from.value="2026-12-11";elements.to.value="2026-12-09";elements.from.events.change();
  assert.equal(elements.error.hidden,false);assert.ok(cards.every(x=>x.hidden));
  elements.reset.events.click();assert.equal(elements.error.hidden,true);assert.equal(elements.basis.value,"published");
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
  const ids=["q","cat","basis","from","to","year","sort","size","items","error","count","empty","pager","pageinfo","prev","next","all","reset"];
  const els=Object.fromEntries(ids.map(id=>[id,{value:"",hidden:false,events:{},addEventListener(type,fn){this.events[type]=fn;}}]));
  els.basis.value="published";els.sort.value="desc";els.size.value="50";
  const cards=page.items.map(x=>({dataset:{category:x.category,published:x.date,collected:x.collected},textContent:[x.title,x.number,x.aliases,x.dateNote,x.date].join(" "),hidden:false,number:x.number}));
  els.items.querySelectorAll=()=>cards;els.items.appendChild=()=>{};
  runInNewContext(page.html.match(/<script>([\s\S]+)<\/script>/)[1],{document:{getElementById:id=>els[id],querySelectorAll:()=>[]}});
  for(const [q,n] of [["电改9号文原文","中发〔2015〕9号"],["全国统一电力市场建设","发改体改〔2022〕118号"],["新能源全量入市","发改价格〔2025〕136号"],["136号文","发改价格〔2025〕136号"],["南方监能市场〔2025〕65号","南方监能市场〔2025〕65号"]]){
    els.q.value=q;els.q.events.input();assert.equal(cards.find(x=>x.number===n).hidden,false,q);
  }
  els.year.value="2024";els.year.events.change();assert.equal(cards.find(x=>x.number==="南方监能市场〔2025〕65号").hidden,true);
  els.reset.events.click();assert.equal(cards.find(x=>x.number==="南方监能市场〔2025〕65号").hidden,false);
});
