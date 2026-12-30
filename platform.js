/* Runs the app outside Claude: daily content comes from data/*.json, personal items stay on this device,
   and optional questions go to Gemini with the reader's own key. */
{
const LS={get(k,d){try{return JSON.parse(localStorage.getItem('di:'+k))??d}catch{return d}},set(k,v){localStorage.setItem('di:'+k,JSON.stringify(v))}};
const mine=LS.get('docs',{}),remote={},subs=new Set;let live=false;
const all=()=>({...remote,...mine}),has=(o,p)=>Object.hasOwn(o,p);
const snap=(p,a=all())=>({id:p.split('/').pop(),exists:has(a,p)&&a[p]!==null,data:()=>a[p]??undefined,metadata:{fromCache:!live}});
const emit=()=>subs.forEach(f=>f());
const write=(p,v)=>{const old=mine[p],was=has(mine,p);mine[p]=v;if(v===null&&!has(remote,p))delete mine[p];try{LS.set('docs',mine)}catch(e){was?mine[p]=old:delete mine[p];throw{code:'quota_exceeded'}}emit()};
const listen=f=>{subs.add(f);setTimeout(f,0);return()=>subs.delete(f)};
const doc=p=>({get:async()=>snap(p),set:async d=>write(p,JSON.parse(JSON.stringify(d))),delete:async()=>write(p,null),onSnapshot:f=>listen(()=>f(snap(p)))});
const collection=c=>{let by=null,dir='asc',max=1e4;const q={orderBy(f,d='asc'){by=f;dir=d;return q},limit(n){max=n;return q},onSnapshot:f=>listen(()=>{const a=all(),v=Object.keys(a).filter(k=>k.startsWith(c+'/')&&a[k]!==null).map(k=>snap(k,a));if(by)v.sort((x,y)=>String(x.data()[by]??'').localeCompare(String(y.data()[by]??''))*(dir=='desc'?-1:1));f({docs:v.slice(0,max),metadata:{fromCache:!live}})})};return q};
async function sync(){
 const get=async u=>{const r=await fetch(u,{cache:'no-cache'});if(!r.ok)throw Error(u+' '+r.status);return r.json()};
 const before=Object.keys(remote).length,ix=await get('data/index.json');
 const got=await Promise.allSettled(ix.days.slice(-60).map(d=>get(`data/${d}.json`)));
 for(const g of got){if(g.status!='fulfilled')continue;const e=g.value;if(e.day?.date)remote['days/'+e.day.date]=e.day;for(const c of e.cards||[])remote['cards/'+c.id]=c;for(const b of e.books||[])remote['books/'+b.id]=b}
 live=true;emit();return Object.keys(remote).length-before}
const key=()=>LS.get('key','');
async function gem(input,{json,tier,signal}={}){
 if(!key())throw{code:'no_key'};
 const m=typeof input=='string'?[{role:'user',content:input}]:input;let r;
 for(const model of tier=='light'?['gemini-3.5-flash-lite']:['gemini-3.8-flash','gemini-3.5-flash-lite']){
  r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{method:'POST',signal,headers:{'content-type':'application/json','x-goog-api-key':key()},body:JSON.stringify({contents:m.map(x=>({role:x.role=='assistant'?'model':'user',parts:[{text:x.content}]})),generationConfig:json?{responseMimeType:'application/json'}:{}})});
  if(r.status!=429&&r.status!=404&&r.status<500)break}
 if(r.status==429)throw{code:'rate_limited'};if([400,401,403].includes(r.status))throw{code:'bad_key'};if(!r.ok)throw{code:'unavailable'};
 const t=((await r.json()).candidates?.[0]?.content?.parts||[]).filter(p=>!p.thought).map(p=>p.text||'').join('');if(!t)throw{code:'unavailable'};return t}
const sample=async(i,o={})=>{const text=await gem(i,{tier:'light',signal:o.signal});o.onText?.({text,delta:text});return{text,truncated:false}};
sample.json=async i=>JSON.parse((await gem(i,{json:true})).replace(/^```(json)?|```$/g,''));
sample.limits=async()=>({webSearch:false});
/* free reference material for Search: Wikipedia extracts and open research records */
async function look(q){
 const out=[],w='https://en.wikipedia.org/w/api.php?format=json&origin=*&action=query&generator=search&gsrlimit=4&prop=extracts%7Cinfo&inprop=url&exintro=1&explaintext=1&exlimit=4&gsrsearch='+encodeURIComponent(q);
 const o='https://api.openalex.org/works?per-page=4&select=display_name,publication_date,doi,abstract_inverted_index,authorships&search='+encodeURIComponent(q);
 const [a,b]=await Promise.allSettled([w,o].map(u=>fetch(u).then(r=>r.ok?r.json():{})));
 for(const p of Object.values(a.value?.query?.pages||{}))if(p.extract)out.push({title:p.title,pub:'Wikipedia',author:'',date:'',url:p.fullurl,text:p.extract.slice(0,2500)});
 for(const p of b.value?.results||[]){if(!p.doi)continue;const t=[];for(const[k,v]of Object.entries(p.abstract_inverted_index||{}))for(const i of v)t[i]=k;out.push({title:p.display_name,pub:'Research paper',author:(p.authorships||[]).slice(0,3).map(x=>x.author?.display_name).filter(Boolean).join(', '),date:p.publication_date||'',url:p.doi,text:t.join(' ').slice(0,1200)})}
 return out}
self.DI={sync,look,hasKey:()=>!!key(),setKey:k=>LS.set('key',k.trim()),export:()=>JSON.stringify(mine),import(t){const o=JSON.parse(t);if(!o||typeof o!='object'||Array.isArray(o))throw 0;for(const[k,v]of Object.entries(o))if(/^(saves|marks|later|settings|cards|books)\/[\w.-]+$/.test(k)&&(v===null||typeof v=='object'))mine[k]=v;LS.set('docs',mine);emit()}};
self.claude={use:async n=>n=='db'?{doc,collection}:n=='sample'?sample:null};
sync().catch(()=>{live=true;emit()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync().catch(()=>{})});
if('serviceWorker'in navigator&&location.protocol!='file:')navigator.serviceWorker.register('sw.js').catch(()=>{});
}
