// Expand search vocabulary without changing original dates, titles or links.
export const normalize=t=>String(t||'').normalize('NFKC').toLowerCase().replace(/[\s“”《》、，,。：:·*"‘’—()〔〕【】\[\]-]/g,'');
export const canonical=u=>String(u||'').replace('://cpnn.com.cn/', '://www.cpnn.com.cn/').replace('/zgnyb/pad/','/zgnyb/pc/').replace(/_ext\.html$/,'.html');
const fold=s=>normalize(s)
 .replace(/南网50hz/g,'南方电网50hz').replace(/南网(?!储能)/g,'南方电网').replace(/国家电网公司|国网(?!公司)/g,'国家电网')
 .replace(/新华社/g,'新华网').replace(/中央电视台|央视新闻/g,'央视网')
 .replace(/发改委/g,'发展改革委').replace(/电改九号文|中发20159号/g,'电改9号文')
 .replace(/绿色电力证书|绿色电力交易证书/g,'绿证').replace(/绿色电力/g,'绿电')
 .replace(/全国统一电力市场体系|全国统一市场/g,'全国统一电力市场')
 .replace(/南方(?:区域)?(?:电力市场|电力)?现货/g,'南方区域电力现货')
 .replace(/省间(?:电力)?现货/g,'省间电力现货')
 .replace(/新能源(?:全量|全面)入市|新能源上网电价市场化改革/g,'新能源入市')
 .replace(/由试运行转正式运行|转入正式运行|转正式运行|顺利转正|转正/g,'正式运行');
const simplify=t=>fold(t).replace(/^(?:快讯|消息|权威发布|新闻发布|一图读懂)/,'');
function indexed(x){
 const text=[x.title,x.tags,x.event,x.source,x.kind,x.date,x.reprint?'署名转载':''].filter(Boolean);
 return {raw:text.map(normalize).join('|'),expanded:text.map(fold).join('|')};
}
export function matchReports(rows,q,opts,sourceOf,linked){
 const smart=opts.related!==false;
 const words=q.trim().split(/\s+/).map(normalize).filter(Boolean);
 if(!words.length&&q.trim())return [];
 const unique=new Map(),clusters=new Map(),near=new Map();
 for(const row of rows){
  const key=canonical(row.url);
  if(!unique.has(key))unique.set(key,row);
 }
 // A distinctive headline fragment takes precedence over an approximate synonym.
 const precise=words.length===1&&words[0].length>=9&&[...unique.values()].some(row=>normalize(row.title).includes(words[0]));
 for(const row of unique.values()){
  const {title,date,url,kind}=row,source=sourceOf(url);
  if(!source)continue;
  let id=smart&&row.event?'known:'+row.event:url;
  // Uncurated reports must agree on full normalized title, phase and kind, across outlets within 72 hours.
  if(smart&&!row.event&&kind==='新闻'){
   const tag=simplify(title);
   if(tag.length>=10&&!/行情|周报|月报|日报|交易简况|月度|年度|季度|每周|工作动态|征求意见|结算公告|数据发布/.test(tag)){
    const day=Date.parse(date)/86400000;
    const group=near.get(tag);
    if(group&&group.source!==source&&Math.abs(day-group.day)<=3)id=group.id;
    else if(!group)near.set(tag,{day,id,source});
   }
  }
  if(!clusters.has(id))clusters.set(id,[]);
  const {raw,expanded}=indexed(smart?{...row,source}:{title,source,date,kind});
  const direct=words.every(w=>raw.includes(w)||(smart&&!precise&&expanded.includes(fold(w))));
  const article={url,title,date,source,kind,...(row.reprint?{reprint:true}:{}),...(linked(url)?{archived:true}:{})};
  clusters.get(id).push({article,direct,label:row.event,exact:normalize(q)===normalize(title)});
 }
 const matched=[];
 for(const group of clusters.values()){
  if(!group.some(x=>x.direct))continue;
  for(const {article:a,direct,label,exact} of group){
   if((opts.from&&a.date<opts.from)||(opts.to&&a.date>opts.to)||(opts.source&&a.source!==opts.source))continue;
   if(group.length>1){
    a.event=label||group[0].article.title;
    a.related=!direct;
   }
   matched.push({a,exact});
  }
 }
 return matched.sort((a,b)=>b.a.date.localeCompare(a.a.date)||Number(b.exact)-Number(a.exact)||Number(!!a.a.related)-Number(!!b.a.related)||a.a.url.localeCompare(b.a.url)).map(x=>x.a);
}
