import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {parseArchive,safeUrl,publicRecord,publicPage,renderMail} from "./render.mjs";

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
