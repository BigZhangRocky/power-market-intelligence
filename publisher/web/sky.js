// Draw a transmission corridor in a shared, responsive coordinate system.
(()=>{
const scene=document.getElementById('terrain');
let seed=28033;
const rand=()=>((seed=seed*16807%2147483647)/2147483647);
const p=(x,y)=>x.toFixed(1)+' '+y.toFixed(1);
const path=(d,ink='currentColor',w=1,o=1)=>'<path d="'+d+'" stroke="'+ink+'" stroke-width="'+w+'" opacity="'+o+'" fill="none"/>';
const pin=(x,y,r,color,o=1)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+color+'" opacity="'+o+'"/>';
const line=(x,y,a,b,w=1,o=1)=>path('M'+p(x,y)+'L'+p(a,b),'currentColor',w,o);
let svg=`<defs>
<pattern id="matrix" width="34" height="34" patternUnits="userSpaceOnUse"><path d="M34 0H0V34" fill="none" stroke="#78ccff" stroke-width=".7" opacity=".2"/><path d="M0 3V0H3" stroke="#7ebae3" opacity=".6" fill="none"/></pattern>
<radialGradient id="aura"><stop stop-color="#1eb9d2" stop-opacity=".64"/><stop offset=".58" stop-color="#0e75b0" stop-opacity=".39"/><stop offset="1" stop-color="#0c5686" stop-opacity="0"/></radialGradient>
<radialGradient id="lit"><stop stop-color="#ffffff"/><stop offset=".14" stop-color="#acfff2"/><stop offset=".26" stop-color="#4cfff0" stop-opacity=".7"/><stop offset="1" stop-color="#059ceb" stop-opacity="0"/></radialGradient>
<linearGradient id="grad"><stop stop-color="#29a8ff" stop-opacity="0"/><stop offset=".42" stop-color="#3fb5ff"/><stop offset=".73" stop-color="#4bfbe1"/><stop offset="1" stop-color="#33b2ff"/></linearGradient>
</defs><ellipse cx="646" cy="190" rx="480" ry="241" fill="url(#aura)"/><rect width="1100" height="226" fill="url(#matrix)"/>`;
function star(x,y,r){return pin(x,y,r*5,'url(#lit)')+pin(x,y,r*.73,'#eeffff')}
for(let n=0;n<142;n++)svg+=pin(rand()*980,rand()*206,rand()*.88+.21,'#affbff',.26+.62*rand());
function ridge(layer){
 let y=0,pts=[];
 for(let x=-20;x<=1120;x+=3){
  y=.87*y+rand()*5-2.5;
  const v=153+layer*20+13*Math.sin(x/51-1.6*layer)+6*Math.sin(x/19+layer)+5*Math.cos(x/10+layer)+y;
  pts.push(p(x,v))
 }
 return '<path d="M'+pts.join('L')+'V250H-20Z" fill="'+['#1971a3','#115486','#0b3965','#092c52'][layer]+'" stroke="#50cbfa" stroke-width=".6" stroke-opacity=".48" opacity=".65"/>';
}
for(let i=0;i<4;i++)svg+=ridge(i);
function wind(x,y,s,ang){
 return '<g transform="translate('+x+' '+y+') scale('+s+')" fill="#87e7fa" opacity=".69"><path d="M-1 0L-2 70H2L1 0Z"/>'+[0,120,240].map(a=>'<path transform="rotate('+(a+ang)+')" d="M0 0L2 -10Q2 -14 0 -34L-1 -12Z"/>').join('')+pin(0,0,2.2,'#cefaff')+'</g>'
}
svg+=wind(288,120,.92,17)+wind(353,134,.63,-26)+wind(235,138,.63,-16)+wind(758,146,.55,18)+wind(807,126,.85,23);

// Four cross-arms and braced lattice trusses, receding toward the horizon.
const arms=[[9,28,3],[38,40,7],[71,47,9],[103,39,11]];
const towers=[[74,153,.24],[170,137,.31],[262,118,.39],[396,88,.6],[614,34,.92],[998,-103,1.72]];
function tower(x,y,s,n){
 let result='<g transform="translate('+x+' '+y+') scale('+s+')" color="'+(n===4?'#9beaff':'#79cbff')+'" opacity="'+(.46+n*.105)+'">';
 let legs=[[0,1],[10,3],[22,4.6],[38,6.2],[53,7.6],[71,9],[87,9.8],[103,11],[119,12.8],[136,15.8],[155,20.6],[177,26],[200,34]];
 for(let i=1;i<legs.length;i++){
  const [a,r]=legs[i-1],[b,t]=legs[i],mid=(a+b)/2;
  result+=line(-t,b,t,b,.8);
  for(const k of [-1,1]){
   result+=line(k*r,a,k*t,b,1.35)+line(k*r*.78,a,k*t*.78,b,.57,.8)+line(k*r,a,-k*t,b,.88);
   if(i>4)result+=line(k*r,a,0,mid+3,.57,.85)+line(k*t,b,k*.49*(r+t),mid,.57)+line(k*(r+t)/2,mid,0,b,.65)+line(k*(r+t)/2,mid,0,a,.65);
  }
 }
 for(const [h,l,w] of arms)for(const m of [-1,1]){
   const z=h===9?7:10;
   result+=path('M'+p(m*w,h-z)+'L'+p(m*l,h-1)+'v2L'+p(m*w,h+1)+'L'+p(m*(w+1),h+7)+'L'+p(m*(l-6),h+1),'currentColor',1.23);
   for(let i=0;i<6;i++){
     const at=j=>m*(w+(l-w)*j/6);
     result+=line(at(i),h,at(i+.5),h-1-(z-1)*(5.5-i)/6,.72)+line(at(i+.5),h-1-(z-1)*(5.5-i)/6,at(i+1),h,.72)
   }
   if(h>10){
     result+=line(m*(l-2),h,m*(l-2),h+11,1.5)
     for(let k=2;k<11;k+=2)result+=line(m*(l-4),h+k,m*l,h+k,.9);
   }
 }
 return result+'</g>'
}
for(let i=0;i<towers.length-1;i++){
 const [x,y,s]=towers[i],[u,v,z]=towers[i+1];
 for(const [h,l] of arms)for(const k of [-1,1]){
   const j=h+(h>10?11:0),a=x+(l-2)*k*s,b=y+j*s,c=u+(l-2)*k*z,d=v+j*z;
   const bow=(c-a)*.24;
   svg+=path('M'+p(a,b)+'Q'+p((a+c)/2,(b+d)*.5+bow)+' '+p(c,d),k===1?'#a4edff':'#54b7ff',i>2?.93:.65,i>2?.74:.52);
   if(i>=2&&k===1&&h===38)svg+=star(a,b,1.8*s)
 }
}
towers.forEach(([x,y,s],i)=>{svg+=tower(x,y,s,i)+star(x,y,s*1.6)});
for(let i=0;i<32;i++){
 const a=i*2.3;
 svg+=path('M-40 '+(195-a)+' C190 '+(272-a*2.5)+' 262 '+(98+a*1.8)+' 515 '+(174+a*.81)+' S774 '+(68+a*2.9)+' 1114 '+(148+a),'url(#grad)',i%7===0?1:.58,.64-i*.014);
}
svg+=path('M-40 191C190 262 262 105 515 177 S774 83 1114 153','url(#grad)',1.6,.95)+star(515,177,2.7)+star(675,171,1.6)+star(396,153,1.7)+star(616,69,1.4)+star(291,172,2);
scene.innerHTML=svg;
})();
