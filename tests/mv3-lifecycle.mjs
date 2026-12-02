/**
 * Test-only MV3 lifecycle driver for Playwright Chromium.
 * Uses an exact extension worker URL; never stops an unrelated worker.
 * No Playwright import here: callers provide an isolated BrowserContext.
 */
export async function withSuspendedWorker(context,{scriptURL,scopeURL,timeout=15000},exercise){
  if(!/^chrome-extension:\/\/[a-p]{32}\//.test(scriptURL)||new URL(scriptURL).host!==new URL(scopeURL).host||new URL(scopeURL).protocol!=="chrome-extension:"||!scriptURL.startsWith(scopeURL)||!scopeURL.endsWith("/"))throw Error("Expected matching extension worker and scope URLs");
  if(!Number.isFinite(timeout)||timeout<=0)throw Error("Expected positive lifecycle timeout");
  const control=await context.newPage();
  let cdp;
  const pending=new Set();
  const event="ServiceWorker.workerVersionUpdated";
  function watch(predicate,stage){
    let cancel;
    const promise=new Promise((resolve,reject)=>{
      const finish=(error,value)=>{
        clearTimeout(timer);cdp.off(event,handler);pending.delete(cancel);
        if(error)reject(error);else resolve(value);
      };
      const handler=({versions})=>{
        const match=versions.find(v=>v.scriptURL===scriptURL&&predicate(v));
        if(match)finish(null,match);
      };
      const timer=setTimeout(()=>finish(Error("MV3 "+stage+" timed out: "+scriptURL)),timeout);
      cancel=()=>finish(Error("MV3 "+stage+" cancelled"));
      pending.add(cancel);
      cdp.on(event,handler);
    });
    // A command may reject before its corresponding event. Observe the
    // rejection immediately and clean up any remaining listener in finally.
    promise.catch(()=>{});
    return promise;
  }
  try{
    cdp=await context.newCDPSession(control);
    const activated=watch(v=>v.status==="activated","activation");
    const [,version]=await Promise.all([cdp.send("ServiceWorker.enable"),activated]);
    const same=v=>v.versionId===version.versionId;
    if(version.runningStatus==="stopped"){
      const running=watch(v=>same(v)&&v.runningStatus==="running","initial wake");
      await Promise.all([cdp.send("ServiceWorker.startWorker",{scopeURL}),running]);
    }
    const stopped=watch(v=>same(v)&&v.runningStatus==="stopped","stop");
    await Promise.all([cdp.send("ServiceWorker.stopWorker",{versionId:version.versionId}),stopped]);
    const resumed=watch(v=>same(v)&&v.runningStatus==="running","application wake");
    // The caller must wake the worker through its own ordinary application
    // interaction; the helper never issues startWorker for this assertion.
    const [result]=await Promise.all([Promise.resolve().then(exercise),resumed]);
    return result;
  }finally{
    for(const cancel of [...pending])cancel();
    try{await cdp?.detach();}finally{await control.close();}
  }
}
