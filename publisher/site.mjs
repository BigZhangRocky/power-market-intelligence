import {facets} from './discovery/sources.mjs';
import {readFileSync} from "node:fs";

const read = name => readFileSync(new URL("./web/" + name, import.meta.url), "utf8");
const template = read("page.html");
const assets = {
  icon: encodeURIComponent(read("favicon.svg")),
  finder: read("finder.html"),
  css: read("styles.css")+"\n"+read("finder.css"),
  sky: read("sky.js"),
  app: read("app.js")+"\n"+read("finder.js"),
};
const sourceNames = {
  "www.bidding.csg.cn":"南方电网供应链统一服务平台",
  "bidding.csg.cn":"南方电网供应链统一服务平台",
  "cxwt.sc.csg.cn":"南方电网供应链统一服务平台",
  "ecp.sgcc.com.cn":"国家电网电子商务平台",
  "sgccetp.com.cn":"电工交易专区",
  "www.sgccetp.com.cn":"电工交易专区",
  "gzb.nea.gov.cn":"贵州能源监管办",
  "hdj.nea.gov.cn":"华东能源监管局",
  "xbj.nea.gov.cn":"西北能源监管局",
  "sdb.nea.gov.cn":"山东能源监管办",
  "sxb.nea.gov.cn":"山西能源监管办",
  "hbj.nea.gov.cn":"华北能源监管局",
  "www.nea.gov.cn":"国家能源局",
  "henb.nea.gov.cn":"河南能源监管办",
  "hzj.nea.gov.cn":"华中能源监管局",
  "nyj.shandong.gov.cn":"山东省能源局",
  "zjb.nea.gov.cn":"浙江能源监管办",
  "www.ndrc.gov.cn":"国家发展改革委",
  "ynb.nea.gov.cn":"云南能源监管办",
  "dbj.nea.gov.cn":"东北能源监管局",
  "xjdrc.xinjiang.gov.cn":"新疆维吾尔自治区发展改革委",
  "zfxxgk.ndrc.gov.cn":"国家发展改革委",
  "nfj.nea.gov.cn":"南方能源监管局",
};
const full = {
  title:"电力市场情报中心", home:"情报总览", search:"情报检索",
  description:"检索电力市场公开政策、行业动态与电网采购公告。",
  intro:"电力政策、市场动态与电网采购",
  hint:"输入关键词、政策文号或采购项目名称", shortHint:"搜索关键词、文号或项目",
  groups:["全部情报","政策新闻","南网采购","国网采购"],
};
const policy = {
  title:"电力市场政策新闻", home:"政策新闻", search:"政策检索",
  description:"查找电力市场政策文件、市场规则与行业新闻，按发布日期回溯原文。",
  intro:"电力政策、市场规则与行业动态",
  hint:"输入关键词、政策文号或发布机构", shortHint:"搜索关键词、文号或机构",
  groups:["全部","政策","新闻"],
};

// Only pass deduplicated, publicRecord-approved rows. The embedded finder talks only to the shared public archive service.
export function renderSite(items, asOf, policyOnly) {
  const edition = policyOnly ? policy : full;
  const hosts = {};
  let latest = "";
  for (const x of items) {
    const host = new URL(x.url).hostname;
    if (Object.hasOwn(sourceNames,host)) hosts[host] = sourceNames[host];
    if (x.collected > latest) latest = x.collected;
  }
  const data = { ...edition, items, hosts, asOf, policyOnly, discoverySources:facets };
  const catalog = JSON.stringify(data).replace(/[<>&]/g, c => ({
    "<":"\\u003c", ">":"\\u003e", "&":"\\u0026",
  })[c]);
  const slots = {
    ...assets, ...edition, catalog, count:items.length,
    stamp:latest ? "最近收录 "+latest : "公开资料选录",
  };
  return template.replace(/\{\{(\w+)\}\}/g, (_,name) => {
    if (!Object.hasOwn(slots,name)) throw Error("未知页面字段 "+name);
    return slots[name];
  });
}
