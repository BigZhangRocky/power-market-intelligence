// Server-side only. Labels below are fixed public values, never free-form archive fields.
// A source must match both the article path and its attribution ("原文" vs "署名转载").
export const reportTypes = ["市场建设","市场运行","技术动态","行业资讯","深度解读","评论观点"];
const pages = [
  // Public originals: do not accept other sections, search pages or redirects.
  ["人民日报", /^paper\.people\.com\.cn\/rmrb\/pc\/content\/\d{6}\/\d{2}\/content_\d+\.html$/],
  ["中国能源报", /^paper\.people\.com\.cn\/zgnyb\/pc\/content\/\d{6}\/\d{2}\/content_\d+\.html$/],
  ["人民网", /^(?:energy|finance|politics|society)\.people\.com\.cn\/n2?\/\d{4}\/\d{4}\/c\d+-\d+\.html$/],
  ["新华网", /^www\.news\.cn\/(?:[a-z]+\/)?\d{8}\/[a-f0-9]{32}\/c\.html$/],
  ["央视网", /^news\.cctv\.com\/\d{4}\/\d{2}\/\d{2}\/ARTI[A-Za-z0-9]+\.shtml$/],
  ["中国经济网", /^www\.ce\.cn\/xwzx\/(?:[a-z]+\/){1,3}\d{6}\/t\d{8}_\d+\.shtml$/],
  ["21世纪经济报道", /^(?:m|www)\.21jingji\.com\/article\/\d{8}\/[0-9a-f]{32}\.html$/],
  ["广州电力交易中心", /^www\.gzpec\.cn\/(?:news\/(?:scyj|gsdt)|information\/zxtz)\/\d{6}\/t\d{8}_\d+\.html$/],
  ["国家电网华北分部", /^www\.nc\.sgcc\.com\.cn\/zxzx\/gsxw\/\d{4}\/\d{2}\/\d+\.shtml$/],
  ["中国能源新闻网", /^(?:www\.)?cpnn\.com\.cn\/news\/[a-z0-9]+\/\d{6}\/t\d{8}_\d+(?:_wap)?\.html$/,
   ["能源中国客户端","中国电力报","国家电网报","南方电网报","南方能源观察","电联新媒","电网头条","北京电力交易中心","南网50Hz"]],
  // Reprints must identify the actual authoring institution, not just a host.
  [null, /^www\.eesia\.cn\/contents\/34\/\d+\.html$/, ["南网50Hz"]],
  [null, /^www\.ccpitep\.org\.cn\/cnt_\d+\.html$/, ["南方电网报","国家电网报"]],
  [null, /^(?:www\.)?chinapower\.org\.cn\/(?:index\.php\/)?detail\/\d+\.html$/,
    ["中国电力企业联合会","国家电网报","南方电网报","北京电力交易中心","电网头条","南网50Hz"]],
  [null, /^www\.cpem\.org\.cn\/list2\/\d+\.html$/, ["电网头条"]],
  [null, /^(?:m|www)\.thepaper\.cn\/newsDetail_forward_\d+$/,
    ["广州电力交易中心","南网50Hz","南方电网报","国家电网报","中国电力报","央视新闻","新华社"]],
  [null, /^www\.nea\.gov\.cn\/\d{8}\/[0-9a-f]{32}\/c\.html$/, ["人民日报海外版","人民日报","新华社","中国能源报","中国电力报","国家电网报","南方电网报"]],
  [null, /^xbj\.nea\.gov\.cn\/dtyw\/hyxx\/\d{6}\/t\d{8}_\d+\.html$/, ["国家电网报"]],
];

export function reviewedNews(record, url) {
  const f = record.fields;
  if (record.stream !== "policy-news" || f["类型"] !== "新闻" || f["公开发布"] !== "是" ||
      !reportTypes.includes(f["报道属性"]) || !url || url !== f["原文链接"] ||
      !f["发布机构"] || /[?#%]/.test(url)) return null;
  const key = url.slice("https://".length);
  for (const [original, pattern, reprints = []] of pages) {
    if (!pattern.test(key)) continue;
    const reprint = f["核验方式"] === "署名转载";
    const source = reprint ? reprints.find(x=>x===f["来源标识"]) :
      f["核验方式"] === "原文" && original === f["来源标识"] && original;
    if (source) return {source, reprint, reportType:f["报道属性"]};
  }
  return null;
}
