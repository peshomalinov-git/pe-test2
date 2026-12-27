/* Offline interaction test: mocked DOM and media, no provider credentials or browser engine. */
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const policy=require("../static/remote-policy.js");
let document,scrollEvents=0,streamCalls=0,mediaLoads=0;const streams=[];
class Element{
 constructor(tag="div",id=""){this.tagName=tag.toUpperCase();this.id=id;this.dataset={};this.children=[];this.handlers={};this.hidden=false;this.disabled=false;this.scrollTop=0;this.clientHeight=100;this.scrollHeight=300;this.offsetWidth=120;this.offsetHeight=40;this.className="";this.isConnected=true;this.value="";this.style={};this.textContent="";
  this.classList={contains:c=>this.className.split(" ").includes(c),toggle:(c,on)=>{let parts=new Set(this.className.split(" ").filter(Boolean));if(on??!parts.has(c))parts.add(c);else parts.delete(c);this.className=[...parts].join(" ");},add:c=>this.classList.toggle(c,true),remove:c=>this.classList.toggle(c,false)};
 }
 addEventListener(type,fn){(this.handlers[type]??=[]).push(fn);}
 append(...children){for(const c of children){c.parent=this;c.parentElement=this;this.children.push(c);c.isConnected=true;}}
 replaceChildren(...children){for(const c of this.children){c.isConnected=false;}this.children=[];this.append(...children);}
 contains(n){return n===this||this.children.some(c=>c.contains(n));}
 setAttribute(k,v){this[k]=v;}
 removeAttribute(k){delete this[k];}
 querySelectorAll(selector){
  const found=[];const selectors=selector.split(",");
  function visit(el){for(const c of el.children){if(selectors.some(s=>s.startsWith(".")?c.classList.contains(s.slice(1)):s==="button:not(:disabled)"?c.tagName==="BUTTON"&&!c.disabled:c.tagName===s.toUpperCase()))found.push(c);visit(c);}}
  visit(this);return found;
 }
 querySelector(sel){return this.querySelectorAll(sel)[0]||null;}
 focus(){document.activeElement=this;this.onfocus?.();}
 scrollIntoView(){scrollEvents++;}
 getBoundingClientRect(){const index=this.parent?.children.indexOf(this)??0;const top=index*44;return {top,bottom:top+40,left:0,right:120,width:120,height:40};}
 click(){if(!this.disabled)this.onclick?.();}
}
const html=fs.readFileSync(__dirname+"/../index.html","utf8");
const ids={};
for(const m of html.matchAll(/<([a-z0-9-]+)[^>]*\bid="([^"]+)"/g))ids[m[2]]=new Element(m[1],m[2]);
assert(!ids.fullscreen&&!ids["category-up"]&&!ids["list-up"]&&!ids["guide-down"]&&!ids.favorite&&!ids.next&&!ids.previous);
document={documentElement:new Element("html"),head:new Element("head"),activeElement:new Element("body"),handlers:{},getElementById:id=>ids[id]||null,createElement:tag=>new Element(tag),addEventListener(type,fn){(this.handlers[type]??=[]).push(fn);}};
ids.app.append(ids["video-wrap"],ids["tv-menu"],ids.dialog,ids["program-dialog"]);
ids.pairing.append(ids.pin,ids.numberpad,ids["pair-clear"],ids["pair-submit"],ids["pair-cursor-edge-hint"]);
for(const name of ["categories","channels","guide-items","remote-mode","refresh","guide-now"])ids["tv-menu"].append(ids[name]);
ids["video-wrap"].append(ids.video);
ids["program-dialog"].append(...["play-archive","program-live","program-favorite","close-program"].map(id=>ids[id]));
ids.dialog.append(...["test-fullscreen","test-pointerlock","close-diagnostics"].map(id=>ids[id]));
ids["tv-menu"].append(ids.diagnostics);
ids.video.controls=false;ids.video.pause=()=>{};ids.video.load=()=>{mediaLoads++;};ids.video.play=()=>Promise.resolve();ids.video.canPlayType=()=>false;
ids["program-dialog"].hidden=true;ids.dialog.hidden=true;ids.pairing.hidden=true;ids["cursor-edge-hint"].hidden=true;
const channels=[{id:"1",name:"One",category:"A",num:1,archived_days:0},{id:"2",name:"Two",category:"B",num:2,archived_days:0}];
const categories=[{id:"100",name:"Всички",channel_ids:["1","2"]},{id:"10",name:"A",channel_ids:["1"]},{id:"11",name:"B",channel_ids:["1","2"]},{id:"12",name:"Empty",channel_ids:[]}];
const now=Math.floor(Date.now()/1000),past=now-3600;
const dates=[];const dateKey=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const today=dateKey(new Date());
const fixture=[{start:now-600,end:now+600,title:"Live programme",can_play_archive:false},{start:now+600,end:now+1200,title:"Future programme",can_play_archive:false}];
let mockNow=1,pairRequests=0,restoreCalls=0,finishPair=null,connected=true,savedLogin="previous-name";
const sandbox={document,URLSearchParams,window:{RemotePolicy:policy,innerWidth:1000,innerHeight:600},navigator:{userAgent:"test"},location:{search:""},localStorage:{getItem:()=>null,setItem(){}},setInterval:()=>0,setTimeout:(fn,ms)=>setTimeout(fn,ms).unref(),clearTimeout,performance:{now:()=>mockNow},queueMicrotask,console,fetch:async url=>{
 let data;
 if(url==="/api/pair"){pairRequests++;await new Promise(resolve=>{finishPair=resolve;});return {ok:false,status:403,json:async()=>({error:"Mock PIN error"})};}
 if(url==="/api/status")data={paired:connected,epoch:1,hlsjs:true};
 else if(url==="/api/channels")data={channels,categories,epoch:1,demo:false};
 else if(url.startsWith("/api/guide/")){
  const date=url.split("date=")[1];dates.push(date);
  const ts=Math.floor(new Date(date+"T09:00:00").getTime()/1000);
  data={programs:date===today?fixture.map(p=>url.startsWith("/api/guide/2?")&&p.title==="Live programme"?{...p,can_play_archive:false}:p):[{start:ts,end:ts+1800,title:"Programme "+date,can_play_archive:ts<now}]};
 }
 else if(url.startsWith("/api/stream/")){streamCalls++;streams.push(url);data={format:"mp4",url:"/static/demo/test.mp4"};}
 else throw Error("Unexpected "+url);
 return {ok:true,json:async()=>data};
}};
sandbox.window.fetch=sandbox.fetch;sandbox.window.localStorage=sandbox.localStorage;sandbox.window.FusionProvider={createClient:()=>({
 api:async (url,body,signal)=>{const r=await sandbox.fetch(url);return r.json();},
 savedLogin:()=>savedLogin,restore:async()=>{restoreCalls++;return connected;},
 login:async (name,password)=>{pairRequests++;assert.equal(name,"test@example.invalid");assert.equal(password,"Test123!");await new Promise(resolve=>{finishPair=resolve;});connected=true;return {remembered:true};},
 logout:async()=>{connected=false;return true;},isConnected:()=>connected,refresh:async()=>{},diagnostics:()=>[]
})};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(__dirname+"/../static/app.js","utf8").replace(/\nboot\(\);\s*$/,""),sandbox);
const run=code=>vm.runInContext(code,sandbox);
assert.equal(ids.pin.value,"");assert.equal(run("loginStep"),"name");
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const key=(name,code)=>document.handlers.keydown[0]({key:name,keyCode:code,preventDefault(){},stopPropagation(){}});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
(async()=>{
 await run("boot()");assert.equal(restoreCalls,1);assert.equal(ids.app.hidden,false);
 assert.equal(ids.categories.children.length,5);
 ids.categories.children[1].click();assert.equal(ids.channels.children.length,2);
 ids.channels.children[1].focus();await pause(200);
 assert.equal(run("state.browseChannel.id"),"2");assert.equal(streamCalls,0);
 assert.equal(run("state.programs.length"),2);assert.equal(run("guideDays.size"),1);
 await run("extendGuide(-1)");await run("extendGuide(1)");assert.equal(run("guideDays.size"),1);assert(dates.every(d=>d===today));
 ids.app.requestFullscreen=()=>Promise.reject(new Error("Native fullscreen denied"));
 ids.channels.children[1].click();await flush();
 assert.equal(streamCalls,1);assert.equal(streams[0],"/api/stream/2");assert.equal(ids["tv-menu"].hidden,true);
 const loads=mediaLoads;key("Enter",13);assert.equal(ids["tv-menu"].hidden,false);assert.equal(mediaLoads,loads);
 ids.channels.children[0].focus();await pause(200);
 assert.equal(run("state.browseChannel.id"),"1");assert.equal(run("state.selected.id"),"2");
 assert.equal(streamCalls,1);
 ids["guide-items"].querySelector(".current").click();assert.equal(ids["program-dialog"].hidden,false);assert.equal(ids["play-archive"].hidden,true);
 ids["program-favorite"].click();assert.equal(run('favorites.has("1")'),true);ids["close-program"].click();assert.equal(streamCalls,1);
 ids.channels.children[0].oncontextmenu({preventDefault(){}});assert.equal(run('favorites.has("1")'),false);
 ids.channels.children[1].focus();key("Enter",13);await pause(720);
 assert.equal(run('favorites.has("2")'),true);
 document.handlers.keyup[0]({key:"Enter",keyCode:13,preventDefault(){},stopPropagation(){}});
 assert.equal(streamCalls,1);
 await ids.logout.onclick();assert.equal(ids.app.hidden,true);assert.equal(ids.pairing.hidden,false);assert.equal(ids.pin.value,"");
 assert.equal(run("loginStep"),"name");
 run("startupMode.enabled=true;syncPairRemote();resetMotion(true)");
 assert(document.documentElement.classList.contains("pair-remote-mode"));
 let keys=ids.numberpad.children;assert(keys.some(b=>b.textContent==="@"));assert(keys.some(b=>b.textContent==="q"));assert(keys.some(b=>b.textContent==="1"));
 keys[0].focus();run('movePairFocus("ArrowDown")');assert.equal(document.activeElement,keys[10]);
 keys.find(b=>b.textContent==="q").click();assert.equal(ids.pin.value,"q");
 keys.find(b=>b.textContent==="⌫").click();assert.equal(ids.pin.value,"");
 keys.find(b=>b.textContent==="⇧").click();assert(ids.numberpad.children.some(b=>b.textContent==="Q"));
 keys=ids.numberpad.children;keys.find(b=>b.textContent=="#+=").click();assert(ids.numberpad.children.some(b=>b.textContent==="!"));
 ids.pin.value="test@example.invalid";await ids["pair-form"].handlers.submit[0]({preventDefault(){}});
 assert.equal(ids.pin.type,"password");assert.equal(ids.pin.value,"");assert.equal(pairRequests,0);
 ids.pin.value="Test123!";const pending=ids["pair-form"].handlers.submit[0]({preventDefault(){}});
 assert.equal(ids["pair-submit"].disabled,true);assert.equal(pairRequests,1);finishPair();await pending;
 assert.equal(ids.app.hidden,false);assert.equal(ids.pairing.hidden,true);await ids.logout.onclick();assert.equal(ids.pin.value,"");assert.equal(run("loginStep"),"name");
 console.log("UI: verified categories, now/next, live/background, favorites, sign-in keyboard and logout.");
})().catch(err=>{console.error(err);process.exitCode=1;});
