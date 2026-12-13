/**
 * Test-only MV3 lifecycle driver for Playwright Chromium.
 * Uses an exact extension worker URL; never stops an unrelated worker.
 * No Playwright import here: callers provide an isolated BrowserContext.
 */
export async function withSuspendedWorker(context,{scriptURL,scopeURL,timeout=15000},exercise){
  if(!/^chrome-extension:\/\/[a-p]{32}\//.test(scriptURL)||new URL(scriptURL).host!==new URL(scopeURL).host||new URL(scopeURL).protocol!=="chrome-extension:"||!scriptURL.startsWith(scopeURL)||!scopeURL.endsWith("/"))throw Error("Expected matching extension worker and scope URLs");
  if(!Number.isFinite(timeout)||timeout<=0||timeout>2147483647)throw Error("Expected positive lifecycle timeout within timer range");
  const control=await context.newPage();
  let cdp;
  const pending=new Set();
  const event="ServiceWorker.workerVersionUpdated";
  function watch(predicate,stage){
    let cancel;
    const promise=new Promise((resolve,reject)=>{
      const finish=(error,value)=>{
        cdp.off(event,handler);pending.delete(cancel);
        if(error)reject(error);else resolve(value);
      };
      const handler=({versions})=>{
        const match=versions.find(v=>v.scriptURL===scriptURL&&predicate(v));
        if(match)finish(null,match);
      };
      cancel=()=>finish(Error("MV3 "+stage+" cancelled"));
      pending.add(cancel);
      cdp.on(event,handler);
    });
    promise.catch(()=>{});
    return {promise,cancel};
  }
  // The event alone does not complete a stage: its command or application
  // action must also settle. Keep the deadline until BOTH have completed.
  async function runStage(predicate,stage,action){
    const {promise,cancel}=watch(predicate,stage);
    let timer;
    try{
      const deadline=new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error("MV3 "+stage+" timed out: "+scriptURL)),timeout);
      });
      return await Promise.race([
        Promise.all([Promise.resolve().then(action),promise]),deadline
      ]);
    }finally{
      clearTimeout(timer);
      if(pending.has(cancel))cancel();
    }
  }
  try{
    cdp=await context.newCDPSession(control);
    const [,version]=await runStage(v=>v.status==="activated","activation",()=>cdp.send("ServiceWorker.enable"));
    const same=v=>v.versionId===version.versionId;
    if(version.runningStatus==="stopped"){
      await runStage(v=>same(v)&&v.runningStatus==="running","initial wake",()=>cdp.send("ServiceWorker.startWorker",{scopeURL}));
    }
    await runStage(v=>same(v)&&v.runningStatus==="stopped","stop",()=>cdp.send("ServiceWorker.stopWorker",{versionId:version.versionId}));
    // The caller must wake the worker through its own ordinary application
    // interaction; the helper never issues startWorker for this assertion.
    const [result]=await runStage(v=>same(v)&&v.runningStatus==="running","application wake",exercise);
    return result;
  }finally{
    for(const cancel of [...pending])cancel();
    try{await cdp?.detach();}finally{await control.close();}
  }
}
