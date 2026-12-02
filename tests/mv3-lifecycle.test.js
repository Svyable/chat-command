import test from "node:test";
import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {withSuspendedWorker} from "./mv3-lifecycle.mjs";
const id="a".repeat(32),scopeURL="chrome-extension://"+id+"/",scriptURL=scopeURL+"background.js";
function fixture({initial="running",wake=true,failStop=false}={}){
  const cdp=new EventEmitter(),commands=[];
  let closed=0,detached=0;
  const emit=(runningStatus)=>cdp.emit("ServiceWorker.workerVersionUpdated",{versions:[
    {scriptURL:"chrome-extension://"+"b".repeat(32)+"/background.js",versionId:"other",status:"activated",runningStatus},
    {scriptURL,versionId:"target",status:"activated",runningStatus}
  ]});
  cdp.send=async(method,args)=>{
    commands.push({method,args});
    if(method==="ServiceWorker.enable")emit(initial);
    if(method==="ServiceWorker.stopWorker"){if(failStop)throw Error("stop failed");emit("stopped");}
    if(method==="ServiceWorker.startWorker")emit("running");
  };
  cdp.detach=async()=>{detached++;};
  const context={newPage:async()=>({close:async()=>{closed++;}}),newCDPSession:async()=>cdp};
  const exercise=async()=>{if(wake)emit("running");return "application result";};
  return {context,commands,exercise,cdp,cleanup:()=>({closed,detached,listeners:cdp.listenerCount("ServiceWorker.workerVersionUpdated")})};
}
const opts={scopeURL,scriptURL,timeout:100};
test("stops the exact worker and observes ordinary application wake",async()=>{
  const f=fixture();
  assert.equal(await withSuspendedWorker(f.context,opts,f.exercise),"application result");
  assert.deepEqual(f.commands.map(c=>c.method),["ServiceWorker.enable","ServiceWorker.stopWorker"]);
  assert.deepEqual(f.commands[1].args,{versionId:"target"});
  assert.deepEqual(f.cleanup(),{closed:1,detached:1,listeners:0});
});
test("already-idle worker is explicitly woken and stopped before exercise",async()=>{
  const f=fixture({initial:"stopped"});
  await withSuspendedWorker(f.context,opts,f.exercise);
  assert.deepEqual(f.commands.map(c=>c.method),["ServiceWorker.enable","ServiceWorker.startWorker","ServiceWorker.stopWorker"]);
  assert.deepEqual(f.cleanup(),{closed:1,detached:1,listeners:0});
});
test("missing application wake fails and releases listeners",async()=>{
  const f=fixture({wake:false});
  await assert.rejects(withSuspendedWorker(f.context,{...opts,timeout:20},f.exercise),/application wake timed out/);
  assert.deepEqual(f.cleanup(),{closed:1,detached:1,listeners:0});
});
test("command rejection does not leak pending listeners",async()=>{
  const f=fixture({failStop:true});
  await assert.rejects(withSuspendedWorker(f.context,opts,f.exercise),/stop failed/);
  assert.deepEqual(f.cleanup(),{closed:1,detached:1,listeners:0});
});
test("mismatched scope is rejected before browser operations",async()=>{
  const f=fixture();
  await assert.rejects(withSuspendedWorker(f.context,{...opts,scopeURL:"chrome-extension://"+"b".repeat(32)+"/"},f.exercise),/matching extension/);
  assert.deepEqual(f.commands,[]);
  assert.deepEqual(f.cleanup(),{closed:0,detached:0,listeners:0});
});
