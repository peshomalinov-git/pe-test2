"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {webcrypto,pbkdf2Sync,createDecipheriv}=require("node:crypto");
const {createClient,normalizeCatalog,encryptPassword}=require("../static/provider");
const NOW=1700000000,CHALLENGE="mock-challenge-1234",GUEST="mock-guest-session",SESSION="mock-authorized-session";
const nowNext=[{startts:NOW-100,stopts:NOW+100,title:"Current",desc:"A"},{startts:NOW+100,stopts:NOW+500,title:"Next",long_desc:"B"}];
const raw=[{channel:"test-one",epg_name:"one",title:"One HD",genre:"ЕФИРНИ",radio:false,sources:"https://cdn-test.iptv.bulsat.com/live/test.m3u8?wmsAuthSign=MOCK",program:nowNext[0]},{channel:"test-radio",epg_name:"radio",title:"Radio",genre:"Радио",radio:true,sources:"https://cdn-test.iptv.bulsat.com/live/radio.m3u8?wmsAuthSign=MOCK"},{channel:"unsafe",epg_name:"bad",sources:"https://example.invalid/a.m3u8?wmsAuthSign=MOCK"}];
const epg={one:{num:1,placeholder:"https://api.iptv.bulsat.com/logos/one.png",programme:[nowNext[0]]}};
function decode(encrypted,challenge){
 const iv=Buffer.from(encrypted.slice(0,32),"hex"),salt=Buffer.from(encrypted.slice(32,544),"hex"),ct=Buffer.from(encrypted.slice(544),"base64");
 assert.equal(iv.length,16);assert.equal(salt.length,256);
 const key=pbkdf2Sync(Buffer.from(challenge),salt,999,32,"sha512");
 const dec=createDecipheriv("aes-256-cbc",key,iv);
 return Buffer.concat([dec.update(ct),dec.final()]).toString("utf8");
}
function fixture(){
 const values=new Map(),calls=[];let loginAllowed=true,sessionAllowed=true,networkDown=false,clock=NOW;
 const storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const fetch=async (url,opt)=>{
  const path=new URL(url).pathname,token=opt.headers.SSBULSATAPI;
  assert.equal(new URL(url).origin,"https://api.iptv.bulsat.com");assert.equal(opt.credentials,"omit");assert.equal(opt.redirect,"error");
  calls.push({path,method:opt.method,token,body:opt.body});
  if(networkDown)throw Error("offline");
  let headers={"SSBULSATAPI":SESSION,"Logged":"true"},data={},status=200;
  if(path==="/auth"&&opt.method==="GET"){
   if(token==="undefined"){headers={"SSBULSATAPI":GUEST,"Logged":"false","CHALLENGE":CHALLENGE};}
   else if(!sessionAllowed){headers={"SSBULSATAPI":GUEST,"Logged":"false","CHALLENGE":CHALLENGE};}
   else assert.equal(token,SESSION);
  }else if(path==="/auth"&&opt.body?.get("logout")==="1"){assert.equal(token,SESSION);headers={"SSBULSATAPI":GUEST,"Logged":"false"};}
  else if(path==="/auth"&&opt.method==="POST"){
   assert.equal(token,GUEST);assert.equal(opt.body.get("user"),"test@example.invalid");
   assert.equal(decode(opt.body.get("pass"),CHALLENGE),"Test pass!");for(const k of ["device_id","device_name","os_version","os_type"])assert.equal(opt.body.get(k),"pcweb");
   assert.equal(opt.body.get("app_version"),"1.0.3");assert.equal(opt.headers["Content-Type"],undefined);
   if(!loginAllowed)headers={"SSBULSATAPI":GUEST,"Logged":"false"};
  }else{
   assert.equal(token,SESSION);if(!sessionAllowed){status=401;headers={"Logged":"false"};}
   if(path==="/tv/pcweb/live")data=raw;
   else if(path==="/epg/short"){assert.equal(opt.headers["Content-Type"],"application/x-www-form-urlencoded");if(opt.body==="epg=now")data=epg;else{assert.equal(opt.body,"epg=nownext&channel=one");data={one:{programme:nowNext}};}}
   else throw Error("unexpected");
  }
  return {ok:status===200,status,headers:new Headers(headers),json:async()=>structuredClone(data)};
 };
 return {values,calls,make:()=>createClient({fetch,storage,crypto:webcrypto,now:()=>clock}),denyLogin:()=>loginAllowed=false,denySession:()=>sessionAllowed=false,offline:()=>networkDown=true,tick:()=>clock+=100};
}
test("Web Crypto encrypts precisely the confirmed PBKDF2/AES-CBC format",async()=>{
 const a=await encryptPassword("Тест !@m",CHALLENGE,webcrypto),b=await encryptPassword("Тест !@m",CHALLENGE,webcrypto);
 assert.notEqual(a,b);assert.equal(decode(a,CHALLENGE),"Тест !@m");
});
test("catalog restricts signed URLs to provider and maps categories, logos and EPG",()=>{
 const c=normalizeCatalog(raw,epg);assert.deepEqual(c.channels.map(x=>x.id),["test-one","test-radio"]);
 assert.deepEqual(c.categories.map(x=>x.name),["Ефирни","Радио"]);assert.equal(c.channels[0].icon,epg.one.placeholder);assert.equal(c.channels[1].radio,true);assert.equal(c.channels[0].archived_days,0);
});
test("explicit login, session restore, now/next, refreshed live and provider logout",async()=>{
 const f=fixture(),c=f.make();assert.equal(await c.restore(),false);assert.equal(f.calls.length,0);
 assert.equal((await c.login("test@example.invalid","Test pass!")).remembered,true);
 assert.deepEqual(f.calls.map(x=>x.path),["/auth","/auth","/tv/pcweb/live","/epg/short"]);
 const cat=await c.api("/api/channels");assert.equal(cat.channels.length,2);assert(!JSON.stringify(cat).includes("wmsAuthSign"));
 assert.deepEqual((await c.api("/api/guide/test-one?date=test")).programs.map(p=>p.title),["Current","Next"]);
 assert.equal((await c.api("/api/stream/test-one")).format,"hls");
 await assert.rejects(c.api("/api/stream/test-one?ts=1"),e=>e.httpStatus===403);
 f.tick();await c.api("/api/stream/test-one");assert.equal(f.calls.at(-2).path,"/tv/pcweb/live");
 assert.deepEqual([...f.values.values()],[SESSION]);const next=f.make();assert.equal(await next.restore(),true);assert.equal(f.calls.at(-3).method,"GET");assert.equal(f.calls.at(-3).token,SESSION);
 assert.equal(await next.logout(),true);assert.equal(f.calls.at(-1).body.get("logout"),"1");assert.equal(f.values.size,0);assert.equal(await f.make().restore(),false);
});
test("failed login is not remembered; expired session is forgotten; transient network failure retains it",async()=>{
 const bad=fixture();bad.denyLogin();await assert.rejects(bad.make().login("test@example.invalid","Test pass!"),e=>e.httpStatus===401);assert.equal(bad.values.size,0);
 const expired=fixture();await expired.make().login("test@example.invalid","Test pass!");expired.denySession();assert.equal(await expired.make().restore(),false);assert.equal(expired.values.size,0);
 const offline=fixture();await offline.make().login("test@example.invalid","Test pass!");offline.offline();await assert.rejects(offline.make().restore(),e=>e.message.includes("CORS"));assert.deepEqual([...offline.values.values()],[SESSION]);
});
