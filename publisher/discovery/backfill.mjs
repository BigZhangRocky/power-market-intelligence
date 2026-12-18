// Optional refresh of the candidate index. Output is filtered public metadata only.
import {sections,sectionPage,readSection,eligible} from './sources.mjs';
import {setTimeout as pause} from 'node:timers/promises';
export async function collect(){
 const groups=new Map(),rows=new Map(),coverage={};
 for(const base of sections){
  const host=new URL(base).host;
  if(!groups.has(host))groups.set(host,[]);
  groups.get(host).push(base);
 }
 const queue=[...groups.values()];
 async function worker(){
  while(queue.length){
   const bases=queue.shift();
   for(const base of bases){
    const ix=sections.indexOf(base);
    let failed=0;
    for(let page=0;page<=(ix===0?13:ix<=2||ix===3||ix===4?7:ix===5||ix===12||ix===15||ix===16?4:2);page++){
     const url=sectionPage(base,page);if(!url||failed>=2)break;
     try{
      const result=await readSection(url,fetch,6500);
      for(const x of result)if(eligible(x)&&!rows.has(x.url))rows.set(x.url,[x.date,x.title,x.url,x.kind]);
      (coverage[ix]??=[]).push(result.length);
      failed=0;
     }catch{failed++;(coverage[ix]??=[]).push(null)}
     await pause(400);
    }
   }
  }
 }
 await Promise.all(Array.from({length:6},worker));
 return {coverage,rows:[...rows.values()]};
}
