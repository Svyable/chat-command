import test from "node:test";
import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {withSuspendedWorker} from "./mv3-lifecycle.mjs";
const scopeURL="chrome-extension://"+"a".repeat(32)+"/",scriptURL=scopeURL+"background.js";
const event="ServiceWorker.workerVersionUpdated";
const never=()=>new Promise(()=>{});
function fixture({hangCommand,initial="running"}={}){
  const cdp=new EventEmitter();
  let closed=0,detached=0;
  const emit=runningStatus=>cdp.emit(event,{versions:[{scriptURL,versionId:"target",status:"activated",runningStatus}]});
  cdp.send=async method=>{
    if(method==="ServiceWorker.enable")emit(initial);
    if(method==="ServiceWorker.startWorker")emit("running");
    if(method==="ServiceWorker.stopWorker")emit("stopped");
    if(method===hangCommand)return never();
  };
  cdp.detach=async()=>{detached++;};
  return {
    context:{newPage:async()=>({close:async()=>{closed++;}}),newCDPSession:async()=>cdp},
    emit,cleanup:()=>({closed,detached,listeners:cdp.listenerCount(event)})
  };
}
const opts={scopeURL,scriptURL,timeout:30};
for(const [hangCommand,stage,initial] of [
  ["ServiceWorker.enable","activation","running"],
  ["ServiceWorker.startWorker","initial wake","stopped"],
  ["ServiceWorker.stopWorker","stop","running"]
]){
  test(stage+" event does not excuse an unresolved CDP command",{timeout:2000},async()=>{
    const f=fixture({hangCommand,initial});
    await assert.rejects(withSuspendedWorker(f.context,opts,()=>{throw Error("unexpected exercise");}),new RegExp(stage+" timed out"));
    assert.deepEqual(f.cleanup(),{closed:1,detached:1,listeners:0});
  });
}
test("running event does not excuse an unresolved application action",{timeout:2000},async()=>{
  const f=fixture();
  await assert.rejects(withSuspendedWorker(f.context,opts,()=>{f.emit("running");return never();}),/application wake timed out/);
  assert.deepEqual(f.cleanup(),{closed:1,detached:1,listeners:0});
});
test("late application rejection is observed after timeout",{timeout:2000},async()=>{
  const f=fixture();
  let rejectAction;
  await assert.rejects(withSuspendedWorker(f.context,opts,()=>{
    f.emit("running");return new Promise((_,reject)=>{rejectAction=reject;});
  }),/application wake timed out/);
  rejectAction(Error("late rejection"));
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(f.cleanup(),{closed:1,detached:1,listeners:0});
});
test("running event waits for the application result",{timeout:2000},async()=>{
  const f=fixture();
  const result=await withSuspendedWorker(f.context,{...opts,timeout:1000},async()=>{
    f.emit("running");await new Promise(resolve=>setImmediate(resolve));return "result";
  });
  assert.equal(result,"result");
  assert.deepEqual(f.cleanup(),{closed:1,detached:1,listeners:0});
});
