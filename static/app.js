"use strict";
const $=id=>document.getElementById(id);
const video=$("video");
const state={channels:[],categories:[],filtered:[],selected:null,filter:"all",category:"",query:"",demo:true,epoch:null,hls:null,hlsjs:false,request:0,lastKey:"—",mouseMoves:0,mode:"—",playbackError:"—",playbackStage:"—",remote:false,lastDirection:"—",guideRequest:0,programs:[],guideDate:"",programFocus:null};
state.archiveProgram=null;state.detailProgram=null;state.detailChannel=null;state.browseChannel=null;state.fullView=false;state.awaitGesture=false;
let guideTimer=null,watchTimer=null,guideFocusOnLoad=false,favoriteToastTimer=null;
let guideDays=new Map(),guidePending=new Set(),guideStarted=false,guideMin=0,guideMax=0,guideBaseDate=null,guideScrollPause=0;
const guideBusy={back:false,forward:false};
const startupMode=window.RemotePolicy.startupRemote(location.search,navigator.userAgent);
let remoteInitialized=false;
let favorites=new Set();
try{favorites=new Set(JSON.parse(localStorage.getItem("peTest2FusionFavorites")||"[]"));}catch{}
const safeText=(el,value)=>{el.textContent=String(value??"");};
const el=(tag,css,text)=>{let x=document.createElement(tag);if(css)x.className=css;if(text!==undefined)x.textContent=text;return x;};
let accountStorage;try{accountStorage=window.localStorage;}catch{accountStorage=null;}
const provider=window.FusionProvider.createClient({fetch:window.fetch.bind(window),storage:accountStorage,crypto:window.crypto});
async function api(url,body,signal){return provider.api(url,body,signal);}
function status(text,visible=true){safeText($("video-status"),text);$("video-status").hidden=!visible;}
function saveFavorites(){try{localStorage.setItem("peTest2FusionFavorites",JSON.stringify([...favorites]))}catch{}}
function clock(){safeText($("clock"),new Date().toLocaleTimeString("bg-BG",{hour:"2-digit",minute:"2-digit"}))}
clock();setInterval(clock,30000);
let pairBusy=false,lastPairDigit=0,lastPairKeyOK=-Infinity,lastPairPointerOK=-Infinity;
function pairRemoteActive(){return !$('pairing').hidden&&startupMode.enabled;}
function remoteControlsActive(){return pairRemoteActive()||(state.remote&&!$("app").hidden);}
function pairKeys(){return [...$("numberpad").querySelectorAll("button")];}
function focusPair(node){
 if(!node||node.disabled)return;
 node.focus({preventScroll:true});
 const index=pairKeys().indexOf(node);if(index>=0)lastPairDigit=index;
 // A TV-sized login fits on one screen; only scroll on smaller viewports.
 const r=node.getBoundingClientRect(),[w,h]=viewport();
 if(w&&h&&(r.top<0||r.bottom>h||r.left<0||r.right>w))node.scrollIntoView({block:"nearest",inline:"nearest"});
}
let loginName="",loginStep="name",keyboardLayer="letters",keyboardShift=false;
const KEY_COLUMNS=10;
const LETTER_KEYS=[..."1234567890",..."qwertyuiop",..."asdfghjkl",..."zxcvbnm","@","-","_","."];
const SYMBOL_KEYS=[..."1234567890",..."!#$%&'()*+",...",./:;<=>?",..."@[\\]^_`{|}", "~", '"'];
function validEntry(){const value=$("pin").value.trim();return loginStep==="name"?/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value):value.length>0;}
function updatePairReady(){ $("pair-submit").classList.toggle("ready",validEntry()); }
function paintLogin(){
 const password=loginStep==="password",field=$("pin");
 safeText($("pair-title"),password?"Въведи парола":"Въведи имейл");
 safeText($("pair-subtitle"),password?loginName:"Имейл на абоната");
 field.type=password?"password":"email";field.value="";field.placeholder=password?"Парола":"name@example.com";
 field.setAttribute("inputmode",password?"text":"email");field.setAttribute("aria-label",password?"Парола":"Имейл");
 safeText($("pair-clear"),password?"Назад":"Изчисти");safeText($("pair-submit"),password?"Вход":"Напред");safeText($("pair-error"),"");
 keyboardLayer="letters";keyboardShift=false;initNumberpad();updatePairReady();
}
function syncPairRemote(){
 const enabled=pairRemoteActive();document.documentElement.classList.toggle("pair-remote-mode",enabled);
 if(enabled&&!pairBusy){lastPairDigit=0;lastPairKeyOK=lastPairPointerOK=-Infinity;focusPair(pairKeys()[0]);}
 else if(!$("pairing").hidden&&!pairBusy&&!enabled)focusPair($("pin"));
}
function movePairFocus(direction){
 if(pairBusy)return;
 const keys=pairKeys(),active=document.activeElement,index=keys.indexOf(active),clear=$("pair-clear"),submit=$("pair-submit");
 if(!keys.length)return;
 if(index>=0){
  if(direction==="ArrowLeft")focusPair(keys[(index-1+keys.length)%keys.length]);
  else if(direction==="ArrowRight")focusPair(keys[(index+1)%keys.length]);
  else if(direction==="ArrowDown")focusPair(keys[index+KEY_COLUMNS]||submit);
  else if(direction==="ArrowUp")focusPair(keys[index-KEY_COLUMNS]||keys[index]);
  return;
 }
 if(active===clear||active===submit){
  if(direction==="ArrowUp")focusPair(keys[lastPairDigit]||keys[0]);
  else if(direction==="ArrowLeft")focusPair(clear);
  else if(direction==="ArrowRight")focusPair(submit);
  return;
 }
 focusPair(keys[lastPairDigit]||keys[0]);
}
function initNumberpad(){
 const box=$("numberpad"),keys=keyboardLayer==="symbols"?SYMBOL_KEYS:LETTER_KEYS;
 box.replaceChildren();
 const chars=keys.map(c=>keyboardLayer==="letters"&&keyboardShift?c.toUpperCase():c);
 const items=[...chars.map(c=>({label:c,value:c})),{label:keyboardShift?"⇩":"⇧",action:"shift"},{label:keyboardLayer==="symbols"?"ABC":"#+=",action:"layer"},{label:"Празно",value:" "},{label:"⌫",action:"delete"}];
 for(const item of items){
  const b=el("button","ghost",item.label);b.type="button";b.dataset.key=item.action||item.value;
  if(item.action==="delete")b.setAttribute("aria-label","Изтрий последния знак");
  if(item.action==="shift")b.setAttribute("aria-label","Главни или малки букви");
  if(item.action==="layer")b.setAttribute("aria-label","Букви или специални знаци");
  b.onfocus=()=>{lastPairDigit=pairKeys().indexOf(b);};
  b.onclick=()=>{if(pairBusy)return;const field=$("pin");
   if(item.action==="shift"||item.action==="layer"){
    if(item.action==="shift"){keyboardShift=!keyboardShift;keyboardLayer="letters";}else{keyboardLayer=keyboardLayer==="letters"?"symbols":"letters";}
    initNumberpad();focusPair(pairKeys().find(k=>k.dataset.key===item.action)||pairKeys()[0]);return;
   }
   if(item.action==="delete")field.value=field.value.slice(0,-1);
   else if(field.value.length<200)field.value+=item.value;
   safeText($("pair-error"),"");updatePairReady();
  };
  box.append(b);
 }
}
paintLogin();
$("pin").addEventListener("input",()=>{safeText($("pair-error"),"");updatePairReady();});
$("pair-clear").onclick=()=>{if(pairBusy)return;if(loginStep==="password"){loginStep="name";paintLogin();}else{$("pin").value="";safeText($("pair-error"),"");updatePairReady();}syncPairRemote();};
$("pair-form").addEventListener("submit",async e=>{
 e.preventDefault();if(pairBusy)return;const value=$("pin").value,button=$("pair-submit");
 if(!validEntry()){safeText($("pair-error"),loginStep==="name"?"Въведи валиден имейл.":"Въведи парола.");return;}
 if(loginStep==="name"){loginName=value.trim();loginStep="password";paintLogin();syncPairRemote();return;}
 pairBusy=true;button.disabled=true;button.classList.add("checking");button.setAttribute("aria-busy","true");safeText(button,"Проверка…");
 try{const result=await provider.login(loginName,value);$("pin").value="";loginName="";loginStep="name";safeText($("pair-error"),"");await start();if(!result.remembered)status("Браузърът не запази сесията. Следващия път ще е необходим вход.");}
 catch(error){$("pin").value="";safeText($("pair-error"),error.message);}
 finally{pairBusy=false;button.disabled=false;button.classList.remove("checking");button.removeAttribute("aria-busy");safeText(button,loginStep==="name"?"Напред":"Вход");updatePairReady();if(pairRemoteActive())focusPair(button);}
});
function categoryCatalog(data){
 const rows=Array.isArray(data.categories)?data.categories:[];
 if(rows.length)return rows.filter(g=>g&&typeof g.name==="string"&&Array.isArray(g.channel_ids)).map(g=>({id:String(g.id),name:g.name,icons:g.icons||[g.icon].filter(Boolean),ids:new Set(g.channel_ids.map(String))}));
 // Compatibility with a server that has no separate category catalog.
 const byName=new Map();
 for(const c of data.channels||[]){const name=c.category||"Телевизия";if(!byName.has(name))byName.set(name,new Set());byName.get(name).add(String(c.id));}
 return [...byName].map(([name,ids])=>({id:"name:"+name,name,ids}));
}
function providerAllGroup(){
 return state.categories.find(g=>["всички","всички канали","all","all channels"].includes(g.name.trim().toLocaleLowerCase("bg")));
}
function renderCategories(){
 const list=$("categories"),scroll=list.scrollTop,focusKey=document.activeElement?.dataset?.catKey;
 const all=providerAllGroup();
 if(!state.categories.some(g=>g.id===state.category))state.category="";
 if(!state.category&&state.filter!=="favorite"&&all)state.category=all.id;
 const allowed=new Set(state.channels.map(c=>String(c.id)));
 const choices=[{key:"favorite",label:"Любими",count:state.channels.filter(c=>favorites.has(c.id)).length},
  ...(!all?[{key:"all",label:"Всички канали",count:state.channels.length}]:[]),
  ...state.categories.map(g=>({key:"cat:"+g.id,label:g.name,icons:g.icons,count:[...g.ids].filter(id=>allowed.has(id)).length,group:g.id}))];
 const active=state.filter==="favorite"?"favorite":state.category?"cat:"+state.category:"all";
 list.replaceChildren();
 for(const item of choices){
  const b=el("button","category-button"+(active===item.key?" active":""));b.type="button";b.dataset.catKey=item.key;b.setAttribute("aria-pressed",String(active===item.key));
  b.append(assetLogo(item.icons,item.key==="favorite"?"★":item.key==="all"?"▦":item.label.slice(0,2).toUpperCase(),"category-logo"),el("span","cat-name",item.label),el("span","category-count",item.count));
  b.onclick=()=>{state.filter=item.key==="favorite"?"favorite":"all";state.category=item.group||"";renderCategories();$("channels").scrollTop=0;renderChannels();if(state.remote)focusElement($("categories").querySelector(".active"));};
  list.append(b);
 }
 list.scrollTop=scroll;
 safeText($("category-title"),state.filter==="favorite"?"Любими":state.categories.find(g=>g.id===state.category)?.name||"Всички канали");
 if(focusKey)[...list.querySelectorAll("button")].find(b=>b.dataset.catKey===focusKey)?.focus({preventScroll:true});
}
// Keep lazy images mounted in the DOM; detached lazy img nodes may never load on VEWD.
function assetLogo(urls,text,css){
 const box=el("span",css),fallback=el("span","logo-fallback",text);
 box.append(fallback);
 const links=[...new Set((Array.isArray(urls)?urls:[]).filter(u=>typeof u==="string"&&/^https:\/\//i.test(u)))];
 if(!links.length)return box;
 const img=el("img","logo-image");img.alt="";img.referrerPolicy="no-referrer";img.loading="lazy";
 let index=0;
 img.onload=()=>{img.classList.add("ready");fallback.hidden=true;};
 img.onerror=()=>{index++;if(index<links.length){img.src=links[index];}else{img.removeAttribute("src");img.hidden=true;fallback.hidden=false;}};
 box.append(img);img.src=links[0];return box;
}
function logo(c){return assetLogo(c.icons?.length?c.icons:[c.icon],String(c.name||"TV").slice(0,2).toUpperCase(),"channel-logo");}
function renderChannels(){
 const query=state.query.trim().toLocaleLowerCase("bg");
 const group=state.categories.find(g=>g.id===state.category);
 state.filtered=state.channels.filter(c=>(state.filter!=="favorite"||favorites.has(c.id))&&(!group||group.ids.has(String(c.id)))&&(!query||c.name.toLocaleLowerCase("bg").includes(query)||String(c.num??"").includes(query)));
 const list=$("channels"),scroll=list.scrollTop,focusId=document.activeElement?.dataset?.cid;
 list.replaceChildren();safeText($("count"),state.filtered.length+" канала");
 $("list-empty").hidden=state.filtered.length!==0;
 for(const c of state.filtered){
  const b=el("button","channel"+(c.id===state.selected?.id?" selected":"")+(c.id===state.browseChannel?.id?" browsed":""));b.type="button";b.dataset.cid=c.id;b.setAttribute("aria-pressed",String(c.id===state.selected?.id));
  b.append(el("span","channel-num",c.num??"—"),logo(c),el("span","channel-name",c.name));
  if(favorites.has(c.id))b.append(el("span","channel-star","★"));
  if(c.hd)b.append(el("span","channel-hd","HD"));
  b.onfocus=()=>setBrowseChannel(c);
  b.oncontextmenu=e=>handleChannelContext(e,c);
  b.onclick=()=>activateChannel(c);list.append(b);
 }
 list.scrollTop=scroll;
 if(!state.filtered.some(c=>c.id===state.browseChannel?.id)){
  setBrowseChannel(state.filtered.find(c=>c.id===state.selected?.id)||state.filtered[0]||null);
 }else markBrowseChannel();
 if(focusId){const old=[...list.querySelectorAll("button")].find(b=>b.dataset.cid===focusId);old?.focus({preventScroll:true});}
}
function toggleFavorite(c=state.browseChannel){
 if(!c)return;
 const id=c.id,removed=favorites.has(id);
 removed?favorites.delete(id):favorites.add(id);saveFavorites();renderCategories();renderChannels();updateFavoriteDialog();
 const toast=$("favorite-toast");safeText(toast,removed?"Премахнат от Любими":"Добавен в Любими");toast.hidden=false;
 clearTimeout(favoriteToastTimer);favoriteToastTimer=setTimeout(()=>{toast.hidden=true;},1800);
 if(state.remote&&!visibleFocusables().includes(document.activeElement))focusElement($("channels").querySelector("button")||$("categories").querySelector(".active"));
}
function markBrowseChannel(){
 const list=$("channels"),previous=list.querySelector(".browsed"),id=state.browseChannel?.id;
 if(previous&&previous.dataset.cid!==id)previous.classList.remove("browsed");
 if(id&&previous?.dataset.cid!==id){const next=[...list.querySelectorAll("button")].find(row=>row.dataset.cid===id);next?.classList.add("browsed");}
}
function setBrowseChannel(c,immediate=false,force=false){
 if(!force&&state.browseChannel?.id===c?.id){return;}
 clearTimeout(guideTimer);guideTimer=null;guideFocusOnLoad=false;state.guideRequest++;
 state.browseChannel=c;clearGuideState();
 markBrowseChannel();updateNow();
 const container=$("guide-items");
 container.replaceChildren(el("div","guide-empty",c?"Зареждане на програмата…":"Маркирай канал, за да видиш програмата."));
 safeText($("guide-status"),"");
 if(!c){safeText($("guide-date"),"");return;}
 if(immediate){loadGuide(c);return;}
 guideTimer=setTimeout(()=>{guideTimer=null;if(state.browseChannel?.id===c.id)loadGuide(c);},160);
}
function updateNow(){
 const c=state.browseChannel,playing=state.selected;
 safeText($("now-title"),c?c.name:"Избери канал");
 const archiveLabel=c?.radio?"Радио":"";
 safeText($("now-subtitle"),c?[c.num!=null?"Канал "+c.num:"",c.hd?"HD":"",archiveLabel].filter(Boolean).join(" · "):"");
 $("guide-now").disabled=!c;
 const mode=state.demo?"Демо":state.archiveProgram?"Архив":"На живо";
 $("playing-summary").hidden=!playing;
 safeText($("live-label"),mode);$("live-label").classList.toggle("archive",!!state.archiveProgram);
 safeText($("playing-name"),playing?[playing.name,state.archiveProgram?.title].filter(Boolean).join(" · "):"");
 $("archive-controls").hidden=!state.archiveProgram;
 safeText($("watch-mode"),mode.toLocaleUpperCase("bg"));$("watch-mode").classList.toggle("archive",!!state.archiveProgram);
 safeText($("watch-channel"),playing?.name||"");safeText($("watch-program"),state.archiveProgram?.title||"");
}
function resetPlayback(){
 state.request++;state.guideRequest++;clearTimeout(guideTimer);clearTimeout(watchTimer);guideTimer=null;guideFocusOnLoad=false;
 closeFullView(false);exitPointerLock();exitNative();stopVideo();state.selected=null;state.browseChannel=null;state.archiveProgram=null;clearGuideState();state.awaitGesture=false;
 $("program-dialog").hidden=true;$("dialog").hidden=true;$("watch-overlay").hidden=true;
 $("guide-items").replaceChildren(el("div","guide-empty","Маркирай канал, за да видиш програмата."));
 safeText($("guide-date"),"");safeText($("guide-status"),"");$("video-placeholder").hidden=false;status("",false);
 updateNow();
}
async function loadChannels(){
 const data=await api("/api/channels");
 if(state.epoch!==null&&state.epoch!==data.epoch)resetPlayback();
 state.channels=data.channels||[];state.categories=categoryCatalog(data);state.demo=!!data.demo;state.epoch=data.epoch;
 safeText($("status-text"),state.demo?"Демо режим":"Булсатком · свързан");
 $("status-dot").classList.toggle("online",!state.demo);
 renderCategories();renderChannels();updateNow();
}
let startBusy=false;
async function start(){
 if(startBusy)return;startBusy=true;
 try{
  const data=await api("/api/status");state.hlsjs=!!data.hlsjs;
  $("pairing").hidden=!!data.paired;$("app").hidden=!data.paired;syncPairRemote();
  if(!data.paired){resetPlayback();setRemote(false);remoteInitialized=false;syncPairRemote();}
  if(data.paired){await loadChannels();if(!remoteInitialized){remoteInitialized=true;setRemote(startupMode.enabled);}}
 }catch(err){
  resetPlayback();$("pairing").hidden=false;$("app").hidden=true;setRemote(false);remoteInitialized=false;syncPairRemote();safeText($("pair-error"),err.message);
 }finally{startBusy=false;}
}
$("refresh").onclick=async()=>{try{await provider.refresh();await start();}catch(err){if(!provider.isConnected()){blankLogin();await start();safeText($("pair-error"),err.message);}else status(err.message);}};
function blankLogin(){loginName="";loginStep="name";paintLogin();}
$("logout").onclick=async()=>{const pending=provider.logout();blankLogin();await start();const cleared=await pending;if(cleared===false)safeText($("pair-error"),"Браузърът не потвърди изтриването на сесията. Изчисти данните на сайта.");};
// Only the successful device token is remembered, never the entered password.
setInterval(()=>{if(!$("app").hidden&&!provider.isConnected()){blankLogin();start();safeText($("pair-error"),"Сесията изтече. Влез отново.");}},8000);
$("search").addEventListener("input",e=>{state.query=e.target.value;renderChannels()});
function stopVideo(){
 if(state.hls){state.hls.destroy();state.hls=null;}
 video.onerror=null;video.onplaying=null;video.onwaiting=null;
 video.pause();video.removeAttribute("src");video.load();
}
function safePlay(){
 const seq=state.request;
 return video.play().then(()=>{if(seq===state.request)state.awaitGesture=false;}).catch(err=>{
  if(seq!==state.request)return;
  if(err.name==="NotAllowedError"){state.awaitGesture=true;noteVideoError("Браузърът изисква потвърждение. Натисни OK за старт.");}
  else if(err.name!=="AbortError")noteVideoError("HTML5 видео: "+(err.name||"грешка"));
 });
}
function noteVideoError(text){state.playbackError=text;status(text)}
let hlsLibraryPromise=null;
function loadLibrary(){
 if(window.Hls)return Promise.resolve(window.Hls);
 if(!state.hlsjs)return Promise.resolve(null);
 if(!hlsLibraryPromise){hlsLibraryPromise=new Promise(resolve=>{
  let script=el("script");script.src="./static/vendor/hls.min.js";script.onload=()=>resolve(window.Hls||null);script.onerror=()=>{state.hlsjs=false;resolve(null);};document.head.appendChild(script);
 })}
 return hlsLibraryPromise;
}
async function playStream(stream,seq){
 if(seq!==state.request)return;
 const url=stream.url,format=stream.format;
 let usedFallback=false, triedMP4=false;
 const fallback=async()=>{
  if(seq!==state.request)return;
  if(!usedFallback&&format==="hls"){
   usedFallback=true;
   const H=await loadLibrary();if(seq!==state.request)return;
   if(H&&H.isSupported()){
    stopVideo();state.mode="HLS.js / MSE";bindVideo();
    state.hls=new H({enableWorker:true,lowLatencyMode:false,maxBufferLength:18,backBufferLength:12});
    state.hls.on(H.Events.ERROR,(_,data)=>{if(data.fatal&&seq===state.request){const code=Number(data.response?.code||data.networkDetails?.status||0);state.playbackStage="HLS медия";noteVideoError("HLS.js: "+(data.details||"грешка")+(code?" · HTTP "+code:"")+". Провери диагностика.");}});
    state.hls.loadSource(url);state.hls.attachMedia(video);
    state.hls.on(H.Events.MANIFEST_PARSED,()=>{if(seq===state.request)safePlay()});
    return;
   }
  }
  if(stream.fallback&&!triedMP4){triedMP4=true;stopVideo();state.mode="MP4 резервен тест (HLS не тръгна)";bindVideo();video.src=stream.fallback;video.loop=true;safePlay();return;}
  state.playbackStage="HLS/HTML5 декодиране";
  noteVideoError(format==="hls"?(!state.hlsjs?"Адресът на стрийма е получен, но HLS.js не е наличен. Провери GitHub Pages пакета.":"Браузърът не зареди HLS. Провери диагностика."):"HTML5 видеото не се възпроизвежда. Провери диагностика.");
 };
 const bindVideo=()=>{
  video.onplaying=()=>{if(seq===state.request){status("",false);state.playbackError="Няма";state.awaitGesture=false;state.playbackStage="Гледане";}};
  video.onwaiting=()=>{if(seq===state.request)status("Зареждане на видео…")};
  video.onerror=()=>{if(seq===state.request)fallback()};
 };
 video.loop=!!state.demo;
 bindVideo();
 if(format!=="hls"){state.mode="HTML5 MP4";video.src=url;safePlay();return;}
 const native=video.canPlayType("application/vnd.apple.mpegurl")||video.canPlayType("application/x-mpegURL");
 if(native){state.mode="Native HLS";video.src=url;safePlay();}
 else{await fallback();}
}
function activateChannel(c){
 choose(c,null,false);
}
function samePlaying(c,program){
 return c.id===state.selected?.id&&(program?.start??null)===(state.archiveProgram?.start??null)&&
  (state.playbackError==="—"||state.playbackError==="Няма"||state.awaitGesture);
}
async function choose(c,program=null,keepGuide=false){
 const same=samePlaying(c,program);
 if(same){openFullView();if(state.awaitGesture)safePlay();return;}
 const seq=++state.request;
 state.selected=c;state.archiveProgram=program;state.mode="—";state.playbackError="—";state.awaitGesture=false;state.playbackStage="API за стрийм";
 // Opening or closing the menu never touches playback. Only selecting new content does.
 stopVideo();
 if(!keepGuide){
  if(state.browseChannel?.id!==c.id)setBrowseChannel(c,true,true);
  else if(guideTimer){clearTimeout(guideTimer);guideTimer=null;loadGuide(c);}
 }else if(state.browseChannel?.id!==c.id)setBrowseChannel(c,true);
 renderChannels();updateNow();$("video-placeholder").hidden=true;
 markPlayingProgram();
 status("Зареждане на "+(program?program.title:c.name)+"…");
 openFullView();
 try{const stream=await api("/api/stream/"+encodeURIComponent(c.id)+(program?"?ts="+encodeURIComponent(Math.floor(program.start)):""));if(seq!==state.request)return;state.playbackStage="Стрийм адресът е получен";await playStream(stream,seq);}
 catch(err){if(seq===state.request)noteVideoError(err.message);}
}
function formatTime(n){try{return new Date(n*1000).toLocaleTimeString("bg-BG",{hour:"2-digit",minute:"2-digit"})}catch{return "—"}}
function clearGuideState(){
 guideDays=new Map();guidePending=new Set();guideStarted=false;guideMin=0;guideMax=0;guideBusy.back=false;guideBusy.forward=false;guideScrollPause=0;
 guideBaseDate=new Date();guideBaseDate.setHours(12,0,0,0);
 state.programs=[];state.guideDate="";
}
function dateForOffset(offset){const date=new Date(guideBaseDate||Date.now());date.setHours(12,0,0,0);date.setDate(date.getDate()+offset);return date;}
function localDateKey(date){return date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");}
function maxPastDays(){return Math.max(0,Math.min(365,state.browseChannel?.archived_days??(state.demo?7:30)));}
function dayLabel(key){
 const date=new Date(key+"T12:00:00");
 const prefix=key===localDateKey(dateForOffset(0))?"Днес · ":key===localDateKey(dateForOffset(-1))?"Вчера · ":key===localDateKey(dateForOffset(1))?"Утре · ":"";
 return prefix+date.toLocaleDateString("bg-BG",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
}
function scrollToProgram(list,row){guideScrollPause=Date.now()+150;list.scrollTop=Math.max(0,list.scrollTop+row.getBoundingClientRect().top-list.getBoundingClientRect().top-4);}
function guideNow(){const list=$("guide-items"),row=list.querySelector(".current")||list.querySelector(".upcoming")||list.querySelector(".channel-info-row");if(row){scrollToProgram(list,row);focusElement(row);}}
function updateFavoriteDialog(){
 const c=state.detailChannel,added=!!c&&favorites.has(c.id),b=$("program-favorite");
 safeText(b,added?"★ Премахни от Любими":"☆ Добави в Любими");
 b.setAttribute("aria-pressed",String(added));b.disabled=!c;
}
function openProgram(p,button){
 const c=state.browseChannel;if(!c)return;
 state.programFocus=button;state.detailProgram=p;state.detailChannel=c;
 const now=Date.now()/1000,current=!!p&&p.start<=now&&p.end>now;
 safeText($("program-detail-title"),p?.title||c.name);
 safeText($("program-detail-time"),p?formatTime(p.start)+(p.end>p.start?" – "+formatTime(p.end):"")+" · "+c.name:"");$("program-detail-time").hidden=!p;
 safeText($("program-detail-description"),p?(p.description||"Няма допълнителна информация за това предаване."):"Програмата на канала не е налична.");
 safeText($("program-availability"),p?(p.start>now?"Следващо предаване":current?"В момента в ефир":"Приключило предаване"):"");$("program-availability").hidden=!p;
 $("play-archive").hidden=!p?.can_play_archive;$("program-live").hidden=!!p&&!current;$("program-dialog").hidden=false;updateFavoriteDialog();
 focusElement(current?$("program-live"):p?.can_play_archive?$("play-archive"):$("program-favorite"));
}
function markPlayingProgram(){
 for(const row of $("guide-items").querySelectorAll("button")){
  const playing=state.browseChannel?.id===state.selected?.id&&(state.archiveProgram?Number(row.dataset.ts)===state.archiveProgram.start:row.classList.contains("current"));
  row.classList.toggle("playing-program",playing);
 }
}
$("program-favorite").onclick=()=>{if(state.detailChannel){toggleFavorite(state.detailChannel);focusElement($("program-favorite"));}};
$("close-program").onclick=()=>{
 $("program-dialog").hidden=true;
 const list=$("guide-items"),restored=state.programFocus?.isConnected?state.programFocus:[...list.querySelectorAll("button")].find(b=>b.dataset.ts===state.programFocus?.dataset?.ts&&state.browseChannel?.id===state.detailChannel?.id);
 focusElement(restored||list.querySelector(".current")||$("channels").querySelector(".browsed")||$("categories").querySelector(".active"));
};
function programRow(p,now){
 const current=p.start<=now&&p.end>now,past=(p.end||p.start)<=now&&!current;
 const b=el("button","program-row"+(current?" current":past?" past":" upcoming"));b.type="button";b.dataset.ts=String(p.start);
 const when=el("time","",formatTime(p.start));if(p.end>p.start)when.append(el("span","program-end",formatTime(p.end)));
 b.append(when,el("strong","",p.title));
 if(current){
  b.append(el("span","program-tag","НА ЖИВО"));
  const track=el("span","progress-track"),fill=el("span","progress-fill");track.append(fill);b.append(track);
  fill.style.width=Math.max(0,Math.min(100,(now-p.start)/(p.end-p.start)*100))+"%";
 }else if(p.can_play_archive)b.append(el("span","program-tag archive-tag","▶ Архив"));
 b.onclick=()=>{const c=state.browseChannel;if(!c)return;const now=Date.now()/1000,live=p.start<=now&&p.end>now;
  if(p.start<=now&&!live&&p.can_play_archive)choose(c,p,true);
  else openProgram(p,b);
 };
 return b;
}
function renderGuide(initial=false){
 const list=$("guide-items"),now=Date.now()/1000,priorScroll=list.scrollTop,priorHeight=list.scrollHeight||0;
 const priorFocus=document.activeElement?.dataset?.ts;
 const visible=[...list.querySelectorAll("button")].find(r=>isVisibleRow(r));
 const anchorTS=visible?.dataset?.ts,anchorTop=visible?.getBoundingClientRect().top;
 const sections=new Map(),seen=new Set();
 // Separate real calendar dates, even if a provider response includes a programme crossing midnight.
 for(const [offset,data] of [...guideDays.entries()].sort((a,b)=>a[0]-b[0])){
  const key=localDateKey(dateForOffset(offset));
  if(!sections.has(key))sections.set(key,{programs:[],error:data.error});
  for(const p of data.programs){
   const id=String(p.start);if(seen.has(id))continue;seen.add(id);
   const actual=localDateKey(new Date(p.start*1000));
   if(!sections.has(actual))sections.set(actual,{programs:[],error:false});
   sections.get(actual).programs.push(p);
  }
 }
 state.programs=[];list.replaceChildren();
 for(const [key,data] of [...sections.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
  const section=el("section","guide-day-section");section.dataset.date=key;
  section.append(el("h3","guide-day",dayLabel(key)));
  const rows=data.programs.sort((a,b)=>a.start-b.start);
  if(!rows.length)section.append(el("div","guide-day-empty",data.error?"Програмата не е достъпна.":"Няма предавания."));
  for(const p of rows){state.programs.push(p);section.append(programRow(p,now));}
  list.append(section);
 }
 // Even a channel without usable EPG must have a remote-accessible favourites action.
 if(!state.programs.some(p=>p.start>now||p.end>now||!p.can_play_archive)){
  const info=el("button","program-row channel-info-row","Информация за канала");info.type="button";info.dataset.ts="info";info.onclick=()=>openProgram(null,info);list.append(info);
 }
 markPlayingProgram();
 safeText($("guide-date"),"Сега и следващо");
 safeText($("guide-status"),guidePending.size?"Зареждане…":state.programs.length+" предавания");
 guideScrollPause=Date.now()+150;
 if(initial){
  list.scrollTop=0;const anchor=list.querySelector(".current")||list.querySelector(".upcoming");
  if(anchor)scrollToProgram(list,anchor);
 }else{
  const anchor=[...list.querySelectorAll("button")].find(r=>r.dataset.ts===anchorTS);
  list.scrollTop=priorScroll;
  if(anchor&&anchorTop!=null)list.scrollTop=Math.max(0,priorScroll+anchor.getBoundingClientRect().top-anchorTop);
  else if(guideMin<0&&priorScroll>0)list.scrollTop=Math.max(0,priorScroll+Math.max(0,(list.scrollHeight||0)-priorHeight));
  if(priorFocus){const focused=[...list.querySelectorAll("button")].find(r=>r.dataset.ts===priorFocus);focused?.focus({preventScroll:true});}
 }
 if(guideFocusOnLoad&&!state.fullView&&ownerList(document.activeElement)?.id==="channels"){
  focusElement(list.querySelector(".playing-program")||list.querySelector(".current")||list.querySelector("button"));
  guideFocusOnLoad=false;
 }
}
async function fetchGuideDay(c,offset,seq,initial=false){
 if(seq!==state.guideRequest||guidePending.has(offset)||guideDays.has(offset))return false;
 guidePending.add(offset);safeText($("guide-status"),"Зареждане…");
 const date=localDateKey(dateForOffset(offset));let data;
 try{
  const response=await api("/api/guide/"+encodeURIComponent(c.id)+"?date="+encodeURIComponent(date));
  data={programs:(response.programs||[]).filter(p=>Number.isFinite(p.start)&&p.start>0).sort((a,b)=>a.start-b.start),error:false};
 }catch{data={programs:[],error:true};}
 if(seq!==state.guideRequest||state.browseChannel?.id!==c.id)return false;
 guidePending.delete(offset);guideDays.set(offset,data);
 renderGuide(initial);return true;
}
async function extendGuide(){return false;}
async function loadGuide(c){
 if(guideStarted||state.browseChannel?.id!==c.id)return;
 guideStarted=true;const seq=state.guideRequest;
 await fetchGuideDay(c,0,seq,true);
 if(seq!==state.guideRequest)return;
 // The verified provider endpoint returns only now and next.
}
$("guide-now").onclick=guideNow;
setInterval(()=>{if(!$("app").hidden&&provider.isConnected()&&state.browseChannel&&guideStarted&&!guidePending.has(0)){guideDays.delete(0);fetchGuideDay(state.browseChannel,0,state.guideRequest,false);}},120000);
$("guide-items").addEventListener("scroll",()=>{
 const list=$("guide-items");if(state.fullView||Date.now()<guideScrollPause||!guideDays.size)return;
 const remaining=list.scrollHeight-list.clientHeight-list.scrollTop;
 if(list.scrollTop<65)extendGuide(-1);
 if(remaining<65)extendGuide(1);
});
$("play-archive").onclick=()=>{const p=state.detailProgram,c=state.detailChannel;$("close-program").click();if(c&&p?.can_play_archive)choose(c,p,true);};
$("program-live").onclick=()=>{const c=state.detailChannel;$("close-program").click();if(c)choose(c,null,true);};
$("return-live").onclick=()=>{if(state.selected)choose(state.selected,null,false);};
$("play-pause").onclick=()=>{if(video.paused)safePlay();else video.pause();};
video.addEventListener("pause",()=>safeText($("play-pause"),"Пусни"));video.addEventListener("play",()=>safeText($("play-pause"),"Пауза"));
function seekBy(delta){try{if(!video.seekable.length){status("Потокът не предоставя превъртане.");return;}const lo=video.seekable.start(0),hi=video.seekable.end(video.seekable.length-1);video.currentTime=Math.max(lo,Math.min(hi-.2,video.currentTime+delta));}catch{status("Превъртането не е налично.");}}
$("seek-back").onclick=()=>seekBy(-30);$("seek-forward").onclick=()=>seekBy(30);
// The video is permanently mounted behind the menu. Native fullscreen applies to the app,
 // not just the video, so opening the guide works even while the browser is fullscreen.
const videoWrap=$("video-wrap"),app=$("app");
let nativeWasActive=false,nativePending=false,nativeAttempt=0,nativeTimer=null,nativeGeneration=0;
let nativeStatus="Не е заявен",pointerStatus="Не е заявен",pointerLockTimer=null,pointerLockVerified=false;
function fullscreenElement(){return document.fullscreenElement||document.webkitFullscreenElement||document.webkitCurrentFullScreenElement||(document.webkitIsFullScreen?document.documentElement:null);}
function appFullscreen(){const actual=fullscreenElement();return actual===app||actual===document.documentElement;}
function fullscreenCandidates(){
 const result=[];
 // Some embedded engines permit fullscreen only on the document root; others on the app element.
 for(const target of [document.documentElement,app]){
  const used=new Set();
  for(const name of ["requestFullscreen","webkitRequestFullscreen","webkitRequestFullScreen"]){
   if(typeof target[name]==="function"&&!used.has(target[name])){used.add(target[name]);result.push({target,name});}
  }
 }
 return result;
}
function reportBrowserTest(text){const node=$("browser-test-status");safeText(node,text);node.hidden=false;}
function refreshBrowserDiagnostics(){
 const full=$("diag-fullscreen"),ptr=$("diag-pointerlock");
 if(full)safeText(full,appFullscreen()?"Активен (приложение)":nativeStatus);
 if(ptr)safeText(ptr,pointerLocked()?"Заключен":pointerStatus);
 const button=$("test-pointerlock");button.hidden=!state.remote||!pointerLockRequest();
 safeText(button,pointerLocked()?"Освободи курсора":"Заключи курсора");
}
function nativeFailure(generation,message){
 if(generation!==nativeGeneration||appFullscreen())return;
 clearTimeout(nativeTimer);nativePending=false;nativeStatus=message;refreshBrowserDiagnostics();
 if(!$("dialog").hidden)reportBrowserTest(message+". Остава режимът в прозореца на браузъра.");
}
function tryNativeFullscreen(){
 if(appFullscreen()){nativeStatus="Активен";refreshBrowserDiagnostics();return;}
 if(nativePending)return;
 const candidates=fullscreenCandidates();
 if(!candidates.length){nativeStatus="API не е наличен";refreshBrowserDiagnostics();if(!$("dialog").hidden)reportBrowserTest("Браузърът не предоставя режим на цял екран за страницата.");return;}
 const {target,name}=candidates[nativeAttempt++%candidates.length],generation=++nativeGeneration;
 nativePending=true;nativeStatus="Заявка: "+name;refreshBrowserDiagnostics();
 // This must run synchronously inside the OK/click event, before requesting a stream.
 try{
  let result;
  if(name==="requestFullscreen"){
   try{result=target[name]({navigationUI:"hide"});}catch(err){if(err?.name!=="TypeError")throw err;result=target[name]();}
  }else result=target[name]();
  Promise.resolve(result).then(()=>{if(appFullscreen())handleFullscreenChange();},err=>nativeFailure(generation,"Отказ: "+(err?.name||"fullscreen")));
  if(nativePending)nativeTimer=setTimeout(()=>{if(appFullscreen())handleFullscreenChange();else nativeFailure(generation,"Не е потвърден цял екран");},1000);
 }catch(err){nativeFailure(generation,"Отказ: "+(err?.name||"fullscreen"));}
}
function exitNative(){
 nativeGeneration++;nativePending=false;clearTimeout(nativeTimer);
 const exit=document.exitFullscreen||document.webkitExitFullscreen||document.webkitCancelFullScreen;
 if(appFullscreen()&&exit){try{Promise.resolve(exit.call(document)).catch(()=>{});}catch{}}
}
// Pointer Lock is experimental on embedded browsers. It is never required for navigation.
// A user can test it in diagnostics; release automatically if no directional input arrives.
function pointerLockRequest(){return app.requestPointerLock||app.webkitRequestPointerLock||app.mozRequestPointerLock;}
function pointerLocked(){return (document.pointerLockElement||document.webkitPointerLockElement||document.mozPointerLockElement)===app;}
function exitPointerLock(){
 clearTimeout(pointerLockTimer);pointerLockVerified=false;
 const exit=document.exitPointerLock||document.webkitExitPointerLock||document.mozExitPointerLock;
 if(pointerLocked()&&exit){try{exit.call(document);}catch{}}
}
function confirmPointerNavigation(){if(pointerLocked()&&!pointerLockVerified){pointerLockVerified=true;clearTimeout(pointerLockTimer);}}
function handlePointerLockChange(){
 resetMotion(true);clearTimeout(pointerLockTimer);pointerLockVerified=false;
 if(pointerLocked()){
  pointerStatus="Заключен";reportBrowserTest("Тествай стрелките. Ако няма движение, курсорът се освобождава след 8 секунди.");
  pointerLockTimer=setTimeout(()=>{if(pointerLocked()&&!pointerLockVerified){exitPointerLock();reportBrowserTest("Курсорът е освободен: не са получени посоки.");}},8000);
 }else{pointerStatus="Свободен";}
 refreshBrowserDiagnostics();
}
function pointerLockFailure(){pointerStatus="Отказан / неподдържан";refreshBrowserDiagnostics();reportBrowserTest("Заключването не е налично. Дистанционното остава в нормален режим.");}
for(const name of ["pointerlockchange","webkitpointerlockchange","mozpointerlockchange"])document.addEventListener(name,handlePointerLockChange);
for(const name of ["pointerlockerror","webkitpointerlockerror","mozpointerlockerror"])document.addEventListener(name,pointerLockFailure);
$("test-pointerlock").onclick=()=>{
 if(pointerLocked()){exitPointerLock();return;}
 const request=pointerLockRequest();if(!state.remote||!request)return;
 pointerStatus="Заявка";refreshBrowserDiagnostics();
 try{Promise.resolve(request.call(app)).catch(pointerLockFailure);}catch{pointerLockFailure();}
};
$("test-fullscreen").onclick=()=>{tryNativeFullscreen();if(appFullscreen())reportBrowserTest("Нативният цял екран е активен.");};
function showWatchOverlay(){
 clearTimeout(watchTimer);$("watch-overlay").hidden=false;
 watchTimer=setTimeout(()=>{$("watch-overlay").hidden=true;},3500);
}
function openFullView(){
 if(!state.selected||state.fullView)return;
 state.fullView=true;$("program-dialog").hidden=true;$("dialog").hidden=true;
 $("tv-menu").hidden=true;document.documentElement.classList.add("full-view");videoWrap.focus({preventScroll:true});
 showWatchOverlay();resetMotion();
 tryNativeFullscreen();
}
function closeFullView(restore=true){
 if(!state.fullView)return;
 state.fullView=false;$("tv-menu").hidden=false;document.documentElement.classList.remove("full-view");
 clearTimeout(watchTimer);$("watch-overlay").hidden=true;
 if(restore){
  const guide=$("guide-items"),channelList=$("channels");
  const target=guide.querySelector(".playing-program")||guide.querySelector(".current")||guide.querySelector(".channel-info-row")||channelList.querySelector(".browsed")||channelList.querySelector(".selected")||$("categories").querySelector(".active");
  focusElement(target);
 }
 resetMotion();
}
function handleFullscreenChange(){
 if(appFullscreen()){
  nativeWasActive=true;nativePending=false;clearTimeout(nativeTimer);nativeStatus="Активен";
  if(!$("dialog").hidden)reportBrowserTest("Нативният цял екран е активен.");
 }else if(nativeWasActive){nativeWasActive=false;nativeStatus="Изход от цял екран";if(state.fullView)closeFullView();}
 refreshBrowserDiagnostics();
}
document.addEventListener("fullscreenchange",handleFullscreenChange);
document.addEventListener("webkitfullscreenchange",handleFullscreenChange);
for(const name of ["fullscreenerror","webkitfullscreenerror"])document.addEventListener(name,()=>nativeFailure(nativeGeneration,"Браузърът отказа цял екран"));
videoWrap.addEventListener("click",event=>{if(state.fullView){event.preventDefault();if(state.awaitGesture)safePlay();else closeFullView();}});
function focusScope(){return !$("pairing").hidden?$("pairing"):!$("program-dialog").hidden?$("program-dialog"):!$("dialog").hidden?$("dialog"):$("tv-menu");}
function validFocus(node){return !!node&&focusScope().contains(node)&&!node.hidden&&!node.disabled&&node.offsetWidth>0&&node.offsetHeight>0&&(node.tagName==="BUTTON"||(!remoteControlsActive()&&["INPUT","SELECT"].includes(node.tagName)));}
function visibleFocusables(){
 const parent=focusScope();
 const selector=remoteControlsActive()?"button:not(:disabled)":"button:not(:disabled),input,select";
 return [...parent.querySelectorAll(selector)].filter(x=>!x.hidden&&x.offsetWidth>0&&x.offsetHeight>0);
}
const listIds=["categories","channels","guide-items"];
function ownerList(node){return listIds.map($).find(p=>p.contains(node))||null;}
function focusElement(node){
 if(!node)return;
 if(document.activeElement!==node)node.focus({preventScroll:true});
 const list=ownerList(node);if(!list){node.scrollIntoView({block:"nearest",inline:"nearest"});return;}
 const r=node.getBoundingClientRect(),p=list.getBoundingClientRect();
 // Don't force layout/scroll for every small motion within the already visible part of a list.
 if(r.top<p.top||r.bottom>p.bottom||r.left<p.left||r.right>p.right)node.scrollIntoView({block:"nearest",inline:"nearest"});
}
function listButtons(list){return [...list.querySelectorAll("button:not(:disabled)")].filter(x=>!x.hidden);}
function isVisibleRow(button){
 const list=ownerList(button);if(!list)return true;
 const r=button.getBoundingClientRect(),p=list.getBoundingClientRect();
 return r.bottom>p.top&&r.top<p.bottom&&r.right>p.left&&r.left<p.right;
}
function moveFocus(direction){
 if(state.fullView)return;
 if(pairRemoteActive()){movePairFocus(direction);return;}
 const active=document.activeElement;
 if(!validFocus(active)){focusElement(visibleFocusables()[0]);return;}
 const list=ownerList(active),vertical=direction==="ArrowUp"||direction==="ArrowDown";
 if(list&&vertical){
  const rows=listButtons(list),index=rows.indexOf(active),next=window.RemotePolicy.listStep(index,rows.length,direction);
  if(next>=0&&next!==index){
   focusElement(rows[next]);if(list.id==="guide-items"){if(next<=2&&direction==="ArrowUp")extendGuide(-1);if(next>=rows.length-3&&direction==="ArrowDown")extendGuide(1);}return;
  }
  if(list.id==="guide-items"){extendGuide(direction==="ArrowUp"?-1:1,true);return;}
  if(direction==="ArrowDown")return; // bottom of a list: stay put, do not jump to another column
 }
 if(list&&!vertical){
  const neighbor=window.RemotePolicy.listNeighbor(list.id,direction);
  if(neighbor){
   const target=$(neighbor),rows=listButtons(target);
   if(neighbor==="guide-items"&&!rows.length&&state.browseChannel&&target.textContent.includes("Зареждане")){
    guideFocusOnLoad=true;
    if(guideTimer){clearTimeout(guideTimer);guideTimer=null;loadGuide(state.browseChannel);}
    return;
   }
   const targetRow=neighbor==="categories"?target.querySelector(".active"):
    neighbor==="channels"?(target.querySelector(".browsed")||target.querySelector(".selected")):(target.querySelector(".playing-program")||target.querySelector(".current"));
   if(rows.length){
    const visible=rows.filter(isVisibleRow);
    const ay=active.getBoundingClientRect().top+active.getBoundingClientRect().height/2;
    const nearest=visible.reduce((best,row)=>{const r=row.getBoundingClientRect(),dist=Math.abs(r.top+r.height/2-ay);return !best||dist<best.dist?{row,dist}:best;},null);
    focusElement(targetRow&&(neighbor==="categories"||isVisibleRow(targetRow))?targetRow:nearest?.row||rows[0]);return;
   }
  }
 }
 const a=active.getBoundingClientRect(),ax=a.left+a.width/2,ay=a.top+a.height/2;
 let best=null,score=Infinity;
 for(const b of visibleFocusables()){
  if(b===active||!isVisibleRow(b))continue;
  const r=b.getBoundingClientRect(),dx=r.left+r.width/2-ax,dy=r.top+r.height/2-ay;
  const main=direction==="ArrowLeft"?-dx:direction==="ArrowRight"?dx:direction==="ArrowUp"?-dy:dy;
  const perp=(direction==="ArrowLeft"||direction==="ArrowRight")?Math.abs(dy):Math.abs(dx);
  if(main<2)continue;
  const candidate=main+perp*2.7;
  if(candidate<score){score=candidate;best=b}
 }
 focusElement(best);
}
// Cursor mode: gently scroll when the pointer rests by a list edge (VEWD may not send wheel events).
let edgeList=null,edgeDirection=0;
for(const id of listIds){
 const panel=$(id);
 panel.addEventListener("mousemove",ev=>{
  if(state.remote||state.fullView){edgeList=null;return;}
  const rect=panel.getBoundingClientRect(),edge=Math.min(34,rect.height/5);
  edgeDirection=ev.clientY<rect.top+edge?-1:ev.clientY>rect.bottom-edge?1:0;
  edgeList=edgeDirection?panel:null;
 });
 panel.addEventListener("mouseleave",()=>{if(edgeList===panel)edgeList=null;});
}
setInterval(()=>{if(edgeList&&!state.remote&&!state.fullView&&!$("app").hidden)edgeList.scrollTop+=edgeDirection*13;},95);
// VEWD may deliver only mouse movement, or both mouse and keyboard events.
// Relative deltas (including Pointer Lock) do not require moving across a row.
let lastPointer=null;
const motion=window.RemotePolicy.motionNavigator(),pairMotion=window.RemotePolicy.motionNavigator({repeatMs:115,keyRepeatMs:90}),edgeRecovery=window.RemotePolicy.edgeRecovery();
const edgeEnabled=new URLSearchParams(location.search||"").get("edge")!=="0";
let lastRawMove=null,lastEdgeHint=null,diagMotionAt=-Infinity;
function edgeHint(){
 const edge=edgeRecovery.active(),pair=pairRemoteActive(),key=(edge||"")+":"+pair;
 if(key===lastEdgeHint)return;lastEdgeHint=key;
 const hints=[$("cursor-edge-hint"),$("pair-cursor-edge-hint")];for(const hint of hints)hint.hidden=true;
 if(edge){const names={top:["горе","↓"],bottom:["долу","↑"],left:["вляво","→"],right:["вдясно","←"]},[place,arrow]=names[edge],hint=hints[pair?1:0];
  hint.hidden=false;safeText(hint,"Курсор "+place+" · Натисни "+arrow+" за връщане навътре (без смяна на маркировката)");}
}
function resetEdge(){edgeRecovery.reset();edgeHint();}
function resetMotion(clearPointer=false){motion.reset();pairMotion.reset();resetEdge();lastRawMove=null;if(clearPointer)lastPointer=null;}
function viewport(){return [Number(window.innerWidth||document.documentElement.clientWidth)||0,Number(window.innerHeight||document.documentElement.clientHeight)||0];}
function updateMotionDiagnostics(force=false){
 if($("dialog").hidden)return;const now=performance.now();if(!force&&now-diagMotionAt<100)return;diagMotionAt=now;
 const values={"diag-input":state.lastInput||"—","diag-direction":state.lastDirection,"diag-key":state.lastKey,"diag-mouse":String(state.mouseMoves)+" движения","diag-position":lastPointer?Math.round(lastPointer.x)+", "+Math.round(lastPointer.y):"—","diag-edge":edgeRecovery.active()||"—"};
 for(const [id,value] of Object.entries(values)){const node=$(id);if(node)safeText(node,value);}
}
function setRemote(enabled){
 state.remote=!!enabled;
 if(!state.remote)exitPointerLock();
 document.documentElement.classList.toggle("remote-mode",state.remote);
 $("remote-mode").setAttribute("aria-pressed",String(state.remote));
 safeText($("remote-mode"),state.remote?"Дистанционно: вкл.":"Дистанционно: изкл.");
 safeText($("navigation-hint"),state.remote?"OK: гледай · Любими: информация · Back: гледане / програма":"OK: гледай · Десен клик: Любими · Клик върху картината: програма");
 resetMotion(true);
 if(state.remote){const first=$("channels").querySelector(".selected")||$("categories").querySelector(".active")||$("channels").querySelector("button")||$("remote-mode");focusElement(first);}
 else if(!$("app").hidden)$("remote-mode").focus({preventScroll:true});
}
$("remote-mode").onclick=()=>setRemote(!state.remote);
function ensureRemoteFocus(){
 if(pairRemoteActive()){if(!pairBusy&&!validFocus(document.activeElement))focusPair(pairKeys()[lastPairDigit]||pairKeys()[0]);return;}
 if(state.remote&&!state.fullView&&!$("app").hidden&&!validFocus(document.activeElement)){
  const first=(!$("program-dialog").hidden?$("program-favorite"):!$("dialog").hidden?$("close-diagnostics"):$("channels").querySelector(".browsed")||$("channels").querySelector("button"))||$("remote-mode");
  first.focus({preventScroll:true});
 }
}
function rememberPointer(event){
 const pos={x:Number(event.clientX),y:Number(event.clientY)};
 if(Number.isFinite(pos.x)&&Number.isFinite(pos.y))lastPointer=pos;
}
document.addEventListener("mousemove",event=>{
 state.mouseMoves++;
 const previous=lastPointer;rememberPointer(event);
 if(!remoteControlsActive()||state.fullView||channelPress||(pairRemoteActive()&&pairBusy))return;
 const inputMotion=pairRemoteActive()?pairMotion:motion;
 const relativeX=Number(event.movementX)||0,relativeY=Number(event.movementY)||0;
 const dx=relativeX||relativeY||pointerLocked()?relativeX:previous&&lastPointer?lastPointer.x-previous.x:0;
 const dy=relativeX||relativeY||pointerLocked()?relativeY:previous&&lastPointer?lastPointer.y-previous.y:0;
 const now=performance.now();if(!inputMotion.pointerAllowed(now)){updateMotionDiagnostics();return;}
 if(dx||dy)lastRawMove={dx,dy};
 if(edgeEnabled&&!pointerLocked()){
  const [width,height]=viewport(),result=edgeRecovery.update(lastPointer,width,height,dx,dy);edgeHint();
  if(result.consume){inputMotion.clearPointer();updateMotionDiagnostics(true);return;}
 }
 const direction=inputMotion.pointer(dx,dy,now);if(!direction){updateMotionDiagnostics();return;}
 state.lastDirection=direction;state.lastInput="Курсор";confirmPointerNavigation();ensureRemoteFocus();moveFocus(direction);updateMotionDiagnostics(true);
});
// VEWD's address bar may intercept the pointer before it reaches the physical screen edge.
// Observe leaving the page as well, but only near a viewport boundary.
document.addEventListener("mouseout",event=>{
 const inputMotion=pairRemoteActive()?pairMotion:motion;
 if(event.relatedTarget||!edgeEnabled||!remoteControlsActive()||state.fullView||pointerLocked()||!lastRawMove||!inputMotion.pointerAllowed(performance.now()))return;
 const [width,height]=viewport(),p={x:Number(event.clientX),y:Number(event.clientY)};
 if(!Number.isFinite(p.x)||!Number.isFinite(p.y))return;
 edgeRecovery.update(p,width,height,lastRawMove.dx,lastRawMove.dy,true);edgeHint();updateMotionDiagnostics(true);
});
// A short OK opens live TV; a held OK toggles the local favourite exactly once.
const HOLD_MS=650;
let channelPress=null,suppressPointerClick=false;
function channelButton(node){
 while(node&&node!==$("channels")){if(node.dataset?.cid&&node.tagName==="BUTTON")return node;node=node.parentElement;}
 return null;
}
function confirmChannelHold(press){
 if(channelPress!==press||press.held||state.fullView)return;
 const c=state.channels.find(ch=>ch.id===press.cid);if(!c)return;
 clearTimeout(press.timer);press.held=true;toggleFavorite(c);
 if(press.kind==="pointer")suppressPointerClick=true;
}
function beginChannelPress(button,kind){
 if(!button||channelPress||state.fullView)return false;
 const c=state.channels.find(ch=>ch.id===button.dataset.cid);if(!c)return false;
 const press={cid:c.id,kind,held:false,startedAt:Date.now(),timer:null};channelPress=press;
 press.timer=setTimeout(()=>confirmChannelHold(press),HOLD_MS);
 return true;
}
function handleChannelContext(event,c){
 event.preventDefault();
 if(channelPress){confirmChannelHold(channelPress);}
 else if(!suppressPointerClick){
  const marked=state.remote?state.channels.find(ch=>ch.id===document.activeElement?.dataset?.cid):null;
  toggleFavorite(marked||c);
 }
}
function endChannelPress(kind){
 const press=channelPress;if(!press||press.kind!==kind)return null;
 if(!press.held&&Date.now()-press.startedAt>=HOLD_MS)confirmChannelHold(press);
 clearTimeout(press.timer);channelPress=null;
 return press;
}
function cancelChannelPress(){if(channelPress){clearTimeout(channelPress.timer);channelPress=null;}}
function finishOKPress(){
 const press=endChannelPress("key");if(!press)return false;
 if(!press.held){
  const c=state.channels.find(ch=>ch.id===press.cid);
  if(c&&!state.fullView)activateChannel(c);
 }
 return true;
}
document.addEventListener("mousedown",event=>{
 rememberPointer(event);
 if(event.button!==0||state.fullView)return;
 suppressPointerClick=false;
 if(pairRemoteActive()){event.preventDefault();ensureRemoteFocus();if(document.activeElement===$("pair-submit"))$("pair-submit").classList.add("pressed");return;}
 if(state.remote){event.preventDefault();ensureRemoteFocus();}
 const target=state.remote?channelButton(document.activeElement):channelButton(event.target);
 if(target)beginChannelPress(target,"pointer");
},true);
document.addEventListener("mouseup",event=>{
 if(event.button!==0)return;
 $("pair-submit").classList.remove("pressed");
 const press=endChannelPress("pointer");
 if(press?.held){suppressPointerClick=true;event.preventDefault();}
},true);
document.addEventListener("pointercancel",()=>{cancelChannelPress();suppressPointerClick=false;$("pair-submit").classList.remove("pressed");},true);
window.addEventListener?.("blur",()=>{cancelChannelPress();suppressPointerClick=false;$("pair-submit").classList.remove("pressed");});
document.addEventListener("click",event=>{
 if(suppressPointerClick&&event.isTrusted){suppressPointerClick=false;event.preventDefault();event.stopImmediatePropagation();queueMicrotask(ensureRemoteFocus);return;}
 if(!remoteControlsActive()||!event.isTrusted)return;
 if(pairRemoteActive()){
  const now=performance.now();
  if(pairBusy||now-lastPairKeyOK<100){event.preventDefault();event.stopImmediatePropagation();return;}
  lastPairPointerOK=now;
 }
 if(state.fullView&&pointerLocked()){
  event.preventDefault();event.stopImmediatePropagation();if(state.awaitGesture)safePlay();else closeFullView();return;
 }
 if(state.fullView)return;
 // A pointer click from OK activates the currently marked button, not the physical pointer location.
 ensureRemoteFocus();const active=document.activeElement;
 if(active?.tagName!=="BUTTON")return;
 if(active.contains(event.target)){queueMicrotask(ensureRemoteFocus);return;}
 event.preventDefault();event.stopImmediatePropagation();active.click();queueMicrotask(ensureRemoteFocus);
},true);
document.addEventListener("keyup",event=>{
 const k=String(event.key||""),ok=k==="Enter"||k==="OK"||k===" "||event.keyCode===13;
 if(pairRemoteActive()&&ok){event.preventDefault();event.stopPropagation();return;}
 if(ok&&finishOKPress()){event.preventDefault();event.stopPropagation();}
},true);
document.addEventListener("keydown",event=>{
 state.lastKey=(event.key||event.keyIdentifier||"—")+" ("+(event.keyCode||event.which||0)+")";
 let k=window.RemotePolicy.directionKey(event)||String(event.key||"");updateMotionDiagnostics(true);
 if(state.fullView){
  if(k==="Enter"||k==="OK"||k===" "||k==="Escape"||k==="BrowserBack"||k==="Backspace"||[13,461,10009].includes(event.keyCode)){
   event.preventDefault();event.stopPropagation();if(!event.repeat){if(state.awaitGesture&&(k==="Enter"||k==="OK"||k===" "||event.keyCode===13))safePlay();else closeFullView();}return;
  }
  if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(k)){event.preventDefault();return;}
 }
 const active=document.activeElement,field=["INPUT","SELECT","TEXTAREA"].includes(active?.tagName);
 const ok=k==="Enter"||k==="OK"||k===" "||event.keyCode===13;
 if(pairRemoteActive()&&ok){
  event.preventDefault();event.stopPropagation();const now=performance.now();
  if(!event.repeat&&!pairBusy&&now-lastPairPointerOK>=100){lastPairKeyOK=now;ensureRemoteFocus();document.activeElement?.click();}return;
 }
 if(ok&&!field&&(channelPress?.kind==="key"||channelButton(active))){
  event.preventDefault();event.stopPropagation();if(!event.repeat&&!channelPress)beginChannelPress(channelButton(active),"key");return;
 }
 if(k==="Escape"||k==="BrowserBack"||(!field&&[461,10009].includes(event.keyCode))){
  if(!$("program-dialog").hidden){event.preventDefault();$("close-program").click();}
  else if(!$("dialog").hidden){event.preventDefault();$("close-diagnostics").click();}
  else if(state.selected){event.preventDefault();openFullView();}
  else if(state.remote){event.preventDefault();setRemote(false);}
  return;
 }
 if((!field||pairRemoteActive())&&["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(k)){
  event.preventDefault();resetEdge();const direction=(pairRemoteActive()?pairMotion:motion).arrow(k,performance.now(),event.repeat);
  state.lastInput="Стрелки";state.lastDirection=k;confirmPointerNavigation();if(direction)moveFocus(direction);updateMotionDiagnostics(true);return;
 }
 if(!field&&k.toLowerCase()==="f"&&active?.dataset?.cid){event.preventDefault();toggleFavorite(state.channels.find(c=>c.id===active.dataset.cid));return;}
 if(!field&&(k==="OK"||(!k&&event.keyCode===13))&&active?.tagName==="BUTTON"){event.preventDefault();if(!event.repeat)active.click();return;}
 if(!field&&(k==="Enter"||k===" ")&&event.repeat){event.preventDefault();return;}
 if(!field&&(k==="Enter"||k===" ")&&active?.tagName!=="BUTTON"){event.preventDefault();active?.click();}
});
$("diagnostics").onclick=()=>{
 const d=$("diagnostic-details");d.replaceChildren();
 const data=[["Версия","1.0 HTML5"],["User-Agent",navigator.userAgent],["Прозорец / екран",(window.innerWidth||"?")+"×"+(window.innerHeight||"?")+" / "+(window.screen?.width||"?")+"×"+(window.screen?.height||"?")],["Native HLS",video.canPlayType("application/vnd.apple.mpegurl")||"не"],["MSE",typeof MediaSource!=="undefined"?"да":"не"],["HLS.js",window.Hls?"зареден":"при нужда"],["Плеър",state.mode],["Етап",state.playbackStage],["Режим дистанционно",state.remote?"включен":"изключен"],["Автоматичен избор",startupMode.source],["Вход за навигация",state.lastInput||"—"],["Последна посока",state.lastDirection],["Последен бутон",state.lastKey],["Мишка",String(state.mouseMoves)+" движения"],["Последна грешка",state.playbackError]];
 data.push(...provider.diagnostics().map(([path,value])=>["API · "+path,value]));
 const liveIds={"Вход за навигация":"diag-input","Последна посока":"diag-direction","Последен бутон":"diag-key","Мишка":"diag-mouse"};
 for(const [k,v] of data){const dd=el("dd","",v);if(liveIds[k])dd.id=liveIds[k];d.append(el("dt","",k),dd);}
 for(const [label,id] of [["Позиция на курсора","diag-position"],["Ръб на прозореца","diag-edge"]]){const dd=el("dd","","—");dd.id=id;d.append(el("dt","",label),dd);}
 for(const [label,id] of [["Цял екран","diag-fullscreen"],["Заключване на курсора","diag-pointerlock"]]){const dd=el("dd","");dd.id=id;d.append(el("dt","",label),dd);}
 $("browser-test-status").hidden=true;$("dialog").hidden=false;refreshBrowserDiagnostics();updateMotionDiagnostics(true);$("close-diagnostics").focus();
};
$("close-diagnostics").onclick=()=>{$("dialog").hidden=true;$("diagnostics").focus();};
async function boot(){
 let failure="";
 try{await provider.restore();}catch(err){failure=err.message;}
 await start();
 if(failure&&!provider.isConnected())safeText($("pair-error"),failure);
}
boot();
