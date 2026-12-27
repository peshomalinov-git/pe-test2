/* Independent HTML5 adapter for the user's existing Bulsatcom web subscription.
   Only successful session headers are kept locally; no password or signed playlist is persisted. */
(function(root,factory){const result=factory();if(typeof module==="object"&&module.exports)module.exports=result;else root.FusionProvider=result;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const BASE="https://api.iptv.bulsat.com/";
const SESSION_KEY="peTest2FusionSession-v1";
const ID=/^[A-Za-z0-9_-]{1,120}$/;
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const err=(message,httpStatus=0)=>Object.assign(new Error(message),{httpStatus});
const tokenOK=v=>typeof v==="string"&&v.length>=8&&v.length<=512&&/^[A-Za-z0-9._~+\/=\-]+$/.test(v);
function safeWebURL(v,stream=false){
 if(typeof v!=="string"||v.length>16384||/[\u0000-\u0020\\]/.test(v))return "";
 try{const u=new URL(v,BASE);if(u.protocol!=="https:"||u.username||u.password||u.port&&u.port!=="443")return "";
  if(!u.hostname.endsWith(".iptv.bulsat.com")&&u.hostname!=="iptv.bulsat.com")return "";
  if(stream&&(!/\.m3u8$/i.test(u.pathname)||!u.searchParams.has("wmsAuthSign")))return "";
  return u.href;
 }catch{return "";}
}
function time(v){const n=Number(v);return Number.isFinite(n)&&n>0&&n<4102444800?n:null;}
function normalizeProgram(v){
 if(!obj(v))return null;const start=time(v.startts),end=time(v.stopts);
 if(start===null||end===null||end<=start)return null;
 return {start,end,title:String(v.title||"Предаване").slice(0,250),description:String(v.long_desc||v.desc||"").slice(0,4000),can_play_archive:false,archive_available:false};
}
function programs(v){return (Array.isArray(v)?v:[]).map(normalizeProgram).filter(Boolean).sort((a,b)=>a.start-b.start);}
function categoryName(s){const labels={"ефирни":"Ефирни","други":"Други","спортни":"Спортни","научни":"Научни","филмови":"Филмови","музикални":"Музикални","детски":"Детски","радио":"Радио"};const k=String(s||"Други").trim();return labels[k.toLocaleLowerCase("bg")]||k.slice(0,100);}
function normalizeCatalog(raw,epg={}){
 if(!Array.isArray(raw))throw err("Сървърът не върна списък с канали.");
 const channels=[],groups=new Map(),urls=new Map(),epgNames=new Map(),fallback=new Map(),seen=new Set();
 for(const row of raw){
  if(!obj(row)||!ID.test(String(row.channel||""))||seen.has(row.channel))continue;
  const url=safeWebURL(row.sources,true);if(!url)continue;
  const id=String(row.channel),alias=ID.test(String(row.epg_name||""))?String(row.epg_name):"",meta=alias&&obj(epg[alias])?epg[alias]:null;
  const name=String(row.title||meta?.fullname||meta?.name||id).slice(0,160);
  const number=Number(meta?.num);const num=Number.isInteger(number)&&number>0?number:channels.length+1;
  const genre=categoryName(row.radio?"Радио":row.genre||meta?.genre);
  const icon=safeWebURL(meta?.placeholder);
  channels.push({id,name,num,category:genre,hd:/\bHD\b/i.test(name),radio:row.radio===true,icon,icons:icon?[icon]:[],archived_days:0});
  seen.add(id);urls.set(id,url);epgNames.set(id,alias);
  const p=programs(meta?.programme);fallback.set(id,p.length?p:programs([row.program]));
  if(!groups.has(genre))groups.set(genre,[]);groups.get(genre).push(id);
 }
 if(!channels.length)throw err("Профилът не върна достъпни HLS канали.");
 return {channels,categories:[...groups].map(([name,ids],i)=>({id:"genre-"+i,name,channel_ids:ids,icons:[]})),urls,epgNames,fallback};
}
function hex(bytes){return Array.from(bytes,v=>v.toString(16).padStart(2,"0")).join("");}
function base64(bytes){const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";let result="";for(let i=0;i<bytes.length;i+=3){const a=bytes[i],b=bytes[i+1]||0,c=bytes[i+2]||0,v=(a<<16)|(b<<8)|c;result+=alphabet[(v>>>18)&63]+alphabet[(v>>>12)&63]+(i+1<bytes.length?alphabet[(v>>>6)&63]:"=")+(i+2<bytes.length?alphabet[v&63]:"=");}return result;}
async function encryptPassword(password,challenge,crypto){
 if(!crypto?.subtle||!crypto.getRandomValues)throw err("Този браузър не поддържа защитения вход. Отвори приложението през HTTPS.");
 const iv=crypto.getRandomValues(new Uint8Array(16)),salt=crypto.getRandomValues(new Uint8Array(256));
 const encoder=new TextEncoder();
 const material=await crypto.subtle.importKey("raw",encoder.encode(challenge),"PBKDF2",false,["deriveKey"]);
 const key=await crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:999,hash:"SHA-512"},material,{name:"AES-CBC",length:256},false,["encrypt"]);
 const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:"AES-CBC",iv},key,encoder.encode(password.trim())));
 return hex(iv)+hex(salt)+base64(ciphertext);
}
function createClient({fetch:fetcher,storage,crypto,now=()=>Date.now()/1000}){
 let session=null,epoch=0,generation=0,busy=false,refreshPromise=null,guideCache=new Map();
 const report=new Map();
 function saved(){try{const v=storage.getItem(SESSION_KEY);return tokenOK(v)?v:null;}catch{return null;}}
 function remember(token){try{storage.setItem(SESSION_KEY,token);return storage.getItem(SESSION_KEY)===token;}catch{return false;}}
 function forget(){try{storage.removeItem(SESSION_KEY);return !storage.getItem(SESSION_KEY);}catch{return false;}}
 function clear(){session=null;generation++;epoch++;guideCache.clear();refreshPromise=null;return forget();}
 function active(){if(!session)throw err("Сесията е приключила. Влез отново.",401);return session;}
 async function request(path,{token,body,form=false}={}){
  const u=new URL(path,BASE);if(u.origin!==new URL(BASE).origin||!["/auth","/tv/pcweb/live","/epg/short"].includes(u.pathname))throw err("Невалидна заявка.");
  const headers={Accept:"application/json","SSBULSATAPI":token||"undefined"};
  if(body!==undefined&&!form)headers["Content-Type"]="application/x-www-form-urlencoded";
  let res,controller,timer;try{
   if(typeof AbortController!=="undefined"){controller=new AbortController();timer=setTimeout(()=>controller.abort(),18000);}
   res=await fetcher(u.href,{method:body===undefined?"GET":"POST",headers,body,credentials:"omit",mode:"cors",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:controller?.signal});
   report.set(path,"HTTP "+res.status);
   if(!res.ok)throw err("Булсатком: "+path+" · HTTP "+res.status,res.status);
   const newToken=res.headers.get("SSBULSATAPI"),challenge=res.headers.get("CHALLENGE"),logged=res.headers.get("Logged");
   let data=null;try{data=await res.json();}catch(e){if(path!=="auth")throw err("Невалиден отговор от Булсатком.");}
   return {data,token:tokenOK(newToken)?newToken:null,challenge:tokenOK(challenge)?challenge:null,logged:logged?.toLowerCase()};
  }catch(e){if(e.httpStatus!==undefined)throw e;report.set(path,"Недостъпно / CORS");throw err("Връзката с Булсатком е недостъпна ("+path+"). Провери интернет и CORS.");}
  finally{clearTimeout(timer);}
 }
 function check(r,context){
  if(r.logged==="false"||r.data?.logged===false||r.data?.logged==="false")throw err("Сесията вече не е валидна. Влез отново.",401);
  if(r.token)context.token=r.token;
  return r.data;
 }
 async function catalog(context){
  const raw=check(await request("tv/pcweb/live",{token:context.token}),context);
  let epg={};try{const r=await request("epg/short",{token:context.token,body:"epg=now"});const data=check(r,context);if(obj(data))epg=data;}catch(e){if(e.httpStatus===401||e.httpStatus===403)throw e;}
  return normalizeCatalog(raw,epg);
 }
 function install(context,data){session={...context,...data,loadedAt:now()};epoch++;guideCache.clear();return remember(session.token);}
 async function restore(){
  if(busy||session)return !!session;
  const token=saved();if(!token)return false;
  busy=true;const gen=generation;
  try{
   const r=await request("auth",{token});
   if(r.logged==="false"){forget();return false;}
   if(r.logged!=="true"||!r.token)throw err("Не е потвърдена запомнената сесия.");
   const context={token:r.token};const data=await catalog(context);
   if(gen!==generation)return false;install(context,data);return true;
  }catch(e){if(gen===generation&&(e.httpStatus===401||e.httpStatus===403))forget();throw e;}finally{busy=false;}
 }
 async function login(name,password){
  if(busy)throw err("Входът вече се обработва.");
  name=String(name||"").trim();password=String(password||"").trim();
  if(!name||name.length>200||!password||password.length>200)throw err("Въведи имейл и парола.");
  busy=true;clear();const gen=generation;
  try{
   const init=await request("auth");
   if(!init.token||!init.challenge)throw err("Булсатком не върна необходимите параметри за вход.");
   const encrypted=await encryptPassword(password,init.challenge,crypto);password="";
   const form=new FormData();form.append("user",name);form.append("pass",encrypted);
   for(const k of ["device_id","device_name","os_version","os_type"])form.append(k,"pcweb");
   form.append("app_version","1.0.3");
   const r=await request("auth",{token:init.token,body:form,form:true});
   if(r.logged!=="true")throw err("Неуспешен вход. Провери имейла, паролата и активния абонамент.",401);
   const context={token:r.token||init.token};const data=await catalog(context);if(gen!==generation)throw err("Входът е прекъснат.");
   const remembered=install(context,data);return {count:data.channels.length,remembered};
  }finally{busy=false;password="";}
 }
 async function logout(){
  const token=session?.token||saved(),cleared=clear();
  if(!token)return cleared;
  const form=new FormData();form.append("logout","1");
  try{await request("auth",{token,body:form,form:true});}catch{/* Local logout already completed; the provider may retain the session. */}
  return cleared;
 }
 async function refresh(){
  const s=active();if(refreshPromise)return refreshPromise;
  const context={token:s.token};
  refreshPromise=(async()=>{try{const data=await catalog(context);if(session!==s)throw err("Сесията е променена.",401);Object.assign(s,data,context,{loadedAt:now()});guideCache.clear();remember(s.token);return data;}catch(e){if(session===s&&(e.httpStatus===401||e.httpStatus===403))clear();throw e;}})().finally(()=>{refreshPromise=null;});
  return refreshPromise;
 }
 async function guide(id,date){
  const s=active();if(!s.urls.has(id))throw err("Каналът не е в профила.",403);
  const cache=guideCache.get(id);if(cache&&now()-cache.at<60)return {date,programs:cache.programs,demo:false};
  const alias=s.epgNames.get(id);let list=s.fallback.get(id)||[];
  if(alias){
   const context={token:s.token};try{
    const r=await request("epg/short",{token:s.token,body:"epg=nownext&channel="+encodeURIComponent(alias)});
    const data=check(r,context);if(session!==s)throw err("Сесията е променена.",401);
    if(context.token!==s.token){s.token=context.token;remember(s.token);}
    const fresh=programs(data?.[alias]?.programme);if(fresh.length)list=fresh;
   }catch(e){if(e.httpStatus===401||e.httpStatus===403){if(session===s)clear();throw e;}if(!list.length)throw e;}
  }
  list=list.filter(p=>p.end>now()-60);guideCache.set(id,{at:now(),programs:list});return {date,programs:list,demo:false};
 }
 async function stream(id,ts){
  const s=active();if(ts!==null)throw err("Архивът не е потвърден за тази услуга.",403);
  if(!s.urls.has(id))throw err("Каналът не е в профила.",403);
  if(now()-s.loadedAt>90)await refresh();
  if(session!==s)throw err("Сесията е променена.",401);
  const url=s.urls.get(id);if(!url)throw err("Каналът вече не е достъпен.",403);return {url,format:"hls",archive:false};
 }
 async function api(path){
  if(path==="/api/status")return {paired:!!session,connected:!!session,epoch,hlsjs:true};
  if(path==="/api/channels"){const s=active();return {channels:s.channels,categories:s.categories,demo:false,epoch};}
  const u=new URL(path,"https://internal.invalid/"),m=u.pathname.match(/^\/api\/(guide|stream)\/([A-Za-z0-9_-]{1,120})$/);
  if(!m)throw err("Непозната вътрешна заявка.");
  return m[1]==="guide"?guide(m[2],u.searchParams.get("date")||""):stream(m[2],u.searchParams.get("ts"));
 }
 return {api,login,restore,logout,refresh,isConnected:()=>!!session,diagnostics:()=>[...report]};
}
return {createClient,normalizeCatalog,normalizeProgram,encryptPassword};
});
