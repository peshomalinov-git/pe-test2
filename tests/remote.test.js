const assert=require('node:assert/strict');
const {startupRemote,listStep,listNeighbor}=require('../static/remote-policy.js');
const projector='Mozilla/5.0 (Linux armv7l) AppleWebKit/537.36 Chrome/122.0.6261.128 OMI/4.24.3.102.Jimmy.44.0 TV Store OPR/109.0.0.0 Model/Jimmy-MT9660';
const desktop='Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/141.0.0.0 Safari/537.36';
assert.equal(startupRemote('',projector).enabled,true);
assert.equal(startupRemote('',desktop).enabled,false);
assert.equal(startupRemote('?remote=1',desktop).enabled,true);
assert.equal(startupRemote('?remote=0',projector).enabled,false);
assert.equal(startupRemote('?remote=bogus',projector).enabled,true);
assert.equal(listStep(0,35,"ArrowUp"),0);
assert.equal(listStep(0,35,"ArrowDown"),1);
assert.equal(listStep(33,35,"ArrowDown"),34);
assert.equal(listStep(34,35,"ArrowDown"),34);
assert.equal(listNeighbor("categories","ArrowRight"),"channels");
assert.equal(listNeighbor("channels","ArrowRight"),"guide-items");
assert.equal(listNeighbor("guide-items","ArrowLeft"),"channels");
assert.equal(listNeighbor("channels","ArrowLeft"),"categories");
console.log('13 navigation assertions passed');
const motion=require('../static/remote-policy.js').motionNavigator();
assert.equal(motion.pointer(0,0,0),null);
assert.equal(motion.pointer(0,1,1),'ArrowDown'); // only 1 px
assert.equal(motion.pointer(0,2,20),null); // no duplicate in one burst
assert.equal(motion.pointer(0,-2,21),'ArrowUp'); // direction change is immediate
assert.equal(motion.arrow('ArrowUp',30),null); // pointer echo before key
assert.equal(motion.pointer(0,-6,32),null); // pointer echo after key
assert.equal(motion.arrow('ArrowUp',40,true),'ArrowUp'); // actual repeated key
assert.equal(motion.pointer(2,0,201),'ArrowRight');
assert.equal(motion.pointer(1,0,241),'ArrowRight'); // 40ms repeat
motion.reset();
assert.equal(motion.arrow('ArrowDown',261),'ArrowDown');
assert.equal(motion.pointer(0,12,263),null);
console.log('11 low-latency input / duplicate suppression assertions passed');

const {directionKey,edgeRecovery}=require('../static/remote-policy.js');
assert.equal(directionKey({key:'Unidentified',keyCode:38}),'ArrowUp');
assert.equal(directionKey({key:'Left'}),'ArrowLeft');
assert.equal(directionKey({keyIdentifier:'Down'}),'ArrowDown');
assert.equal(directionKey({code:'ArrowRight'}),'ArrowRight');
assert.equal(directionKey({which:37}),'ArrowLeft');
assert.equal(directionKey({key:'Enter',keyCode:13}),null);
const edge=edgeRecovery(),w=1200,h=800;
assert.deepEqual(edge.update({x:300,y:0},w,h,0,-1),{consume:false,edge:'top'});
assert.equal(edge.update({x:300,y:0},w,h,0,-8).consume,false); // actual relative outward movement still works
assert.equal(edge.update({x:300,y:5},w,h,0,5).consume,true);
assert.equal(edge.update({x:301,y:5},w,h,1,0).consume,false); // horizontal still works
assert.deepEqual(edge.update({x:300,y:41},w,h,0,36),{consume:true,edge:null,recovered:true});
assert.equal(edge.update({x:300,y:40},w,h,0,-1).consume,false);
assert.equal(edge.update({x:1199,y:300},w,h,1,0).edge,'right');
assert.equal(edge.update({x:1198,y:300},w,h,-1,0).consume,true);
assert.equal(edge.update({x:1140,y:300},w,h,-58,0).recovered,true);
edge.reset();assert.equal(edge.update({x:0,y:300},w,h,-1,0).edge,'left');
assert.equal(edge.update({x:70,y:300},w,h,70,0).consume,true);
assert.equal(edge.update({x:300,y:799},w,h,0,1).edge,'bottom');
assert.equal(edge.update({x:300,y:749},w,h,0,-50).consume,true);
edge.reset();assert.equal(edge.update({x:300,y:12},w,h,0,-10,true).edge,'top'); // browser toolbar exit
edge.reset();assert.equal(edge.update({x:300,y:100},w,h,0,-10,true).edge,null);
console.log('20 legacy key and four-edge recovery assertions passed');
const pinMotion=require('../static/remote-policy.js').motionNavigator({repeatMs:115,keyRepeatMs:90});
assert.equal(pinMotion.pointer(1,0,0),'ArrowRight');
assert.equal(pinMotion.pointer(21,0,40),null); // no skipped digit during a noisy burst
assert.equal(pinMotion.pointer(15,0,114),null);
assert.equal(pinMotion.pointer(1,0,115),'ArrowRight');
assert.equal(pinMotion.pointer(-1,0,116),'ArrowLeft'); // direction change still immediate
pinMotion.reset();
assert.equal(pinMotion.arrow('ArrowRight',150),'ArrowRight');
assert.equal(pinMotion.arrow('ArrowRight',180,true),null);
assert.equal(pinMotion.arrow('ArrowRight',240,true),'ArrowRight');
console.log('8 PIN single-step/controlled-repeat assertions passed');
