/* Startup selection: explicit URL wins, then a recognizable TV browser user agent. */
(function(root){
 function startupRemote(search,userAgent){
  const value=new URLSearchParams(search||"").get("remote");
  if(value==="1")return {enabled:true,source:"URL"};
  if(value==="0")return {enabled:false,source:"URL"};
  const tv=/\bOMI\/|\bVEWD\b|\bMOVIN\b|TV Store|MT9660|\bHbbTV\b|\bSmartTV\b/i.test(userAgent||"");
  return {enabled:tv,source:tv?"TV browser":"Desktop/other"};
 }
 function listStep(index,length,direction){
  if(length<1||index<0||index>=length)return -1;
  const delta=direction==="ArrowUp"?-1:direction==="ArrowDown"?1:0;
  return Math.max(0,Math.min(length-1,index+delta));
 }
 function listNeighbor(id,direction){
  const columns=["categories","channels","guide-items"];
  const index=columns.indexOf(id);
  if(index<0)return null;
  const next=index+(direction==="ArrowLeft"?-1:direction==="ArrowRight"?1:0);
  return next!==index?columns[next]||null:null;
 }
 // One small movement is enough to navigate; throttling applies only to repeated
 // movement in the same direction. Actual key events take priority over pointer echoes.
 const directions=["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"];
 function directionKey(event){
  for(const name of [event.key,event.code,event.keyIdentifier]){
   if(directions.includes(name))return name;
   if(["Left","Right","Up","Down"].includes(name))return "Arrow"+name;
  }
  // Older TV browsers may expose only the traditional key code.
  return ({37:"ArrowLeft",38:"ArrowUp",39:"ArrowRight",40:"ArrowDown"})[event.keyCode||event.which]||null;
 }
 function motionNavigator({repeatMs=40,keyRepeatMs=0}={}){
  let x=0,y=0,lastArrow=null,lastStep=null,lastDirection=null,source=null,duplicateUsed=false,lastKeyStep=null,lastKeyDirection=null;
  return {
   reset(){x=y=0;lastArrow=lastStep=lastDirection=source=lastKeyStep=lastKeyDirection=null;duplicateUsed=false;},
   clearPointer(){x=y=0;lastStep=lastDirection=null;if(source==="pointer")source=null;},
   pointerAllowed(now){return lastArrow===null||now-lastArrow>=160;},
   pointer(dx,dy,now){
    if(!Number.isFinite(dx)||!Number.isFinite(dy))return null;
    if(lastArrow!==null&&now-lastArrow<160){x=y=0;return null;}
    if(!dx&&!dy)return null;
    if(dx*x<0)x=0;if(dy*y<0)y=0;
    x+=dx;y+=dy;
    if(Math.max(Math.abs(x),Math.abs(y))<1)return null;
    const direction=Math.abs(x)>=Math.abs(y)?(x>0?"ArrowRight":"ArrowLeft"):(y>0?"ArrowDown":"ArrowUp");
    if(lastStep!==null&&direction===lastDirection&&now-lastStep<repeatMs){x=y=0;return null;}
    x=y=0;lastStep=now;lastDirection=direction;source="pointer";duplicateUsed=false;return direction;
   },
   arrow(direction,now,repeat=false){
    const duplicate=!repeat&&!duplicateUsed&&source==="pointer"&&lastDirection===direction&&lastStep!==null&&now-lastStep<75;
    const tooFast=repeat&&keyRepeatMs>0&&lastKeyDirection===direction&&lastKeyStep!==null&&now-lastKeyStep<keyRepeatMs;
    lastArrow=now;x=y=0;duplicateUsed=true;source="key";
    if(duplicate||tooFast)return null;
    lastKeyStep=now;lastKeyDirection=direction;return direction;
   }
  };
 }
 // Browser scripts cannot reposition the real system pointer. Suppress inward
 // movement on the affected axis after reaching a viewport edge, so the user
 // can move it back into the page without changing the marked row/column.
 function edgeRecovery(){
  let edge=null;
  const distance=(side,p,w,h)=>({top:p.y,bottom:h-1-p.y,left:p.x,right:w-1-p.x})[side];
  const inward=(side,dx,dy)=>({top:dy,bottom:-dy,left:dx,right:-dx})[side];
  const vertical=side=>side==="top"||side==="bottom";
  const limit=(side,w,h)=>Math.max(16,Math.min(56,Math.round((vertical(side)?h:w)*.05)));
  return {
   reset(){edge=null;},
   active(){return edge;},
   update(p,w,h,dx,dy,leaving=false){
    if(!p||![p.x,p.y,w,h,dx,dy].every(Number.isFinite)||w<80||h<80)return {consume:false,edge};
    if(edge){
     const amount=inward(edge,dx,dy),other=vertical(edge)?Math.abs(dx):Math.abs(dy);
     const dist=distance(edge,p,w,h),recovering=amount>0&&amount>=other;
     if(dist>=limit(edge,w,h)){
      edge=null;if(recovering)return {consume:true,edge,recovered:true};
     }else if(recovering)return {consume:true,edge};
     // A real relative movement towards the edge still counts. Movement on
     // the perpendicular axis remains available, even alongside an edge.
    }
    if(dx||dy){
     const candidate=Math.abs(dx)>=Math.abs(dy)?(dx<0?"left":"right"):(dy<0?"top":"bottom");
     if(distance(candidate,p,w,h)<=(leaving?14:4))edge=candidate;
    }
    return {consume:false,edge};
   }
  };
 }
 const policy={startupRemote,listStep,listNeighbor,motionNavigator,directionKey,edgeRecovery};
 if(typeof module!=="undefined"&&module.exports)module.exports=policy;
 else root.RemotePolicy=policy;
})(typeof window!=="undefined"?window:globalThis);
