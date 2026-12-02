import {prepareNativeDraft} from "../src/native-draft.js";
import {prepareNativeProject} from "../src/native-project.js";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {mkdtemp,rm,readFile,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve,extname} from "node:path";
import {createServer} from "node:http";
const profile=await mkdtemp(join(tmpdir(),"cc-browser-"));const root=resolve(".");
let context,server;
const launch=()=>chromium.launchPersistentContext(profile,{channel:"chromium",headless:true,reducedMotion:"reduce",args:["--disable-extensions-except="+root,"--load-extension="+root]});
const routeFixtures=ctx=>ctx.route("https://chatgpt.com/**",route=>route.fulfill({contentType:"text/html",body:"<html><title>Offline conversation fixture</title><body>No live ChatGPT requests.</body></html>"}));
try{
context=await launch();
await routeFixtures(context);
let worker=context.serviceWorkers()[0];if(!worker)worker=await context.waitForEvent("serviceworker");
const id=new URL(worker.url()).host;const href="chrome-extension://"+id+"/src/index.html?view=dashboard";
const page=await context.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));await page.goto(href);
const nav=(p,name)=>p.getByRole("navigation").getByRole("button",{name,exact:true});
await page.getByRole("heading",{name:"Projects",exact:true}).waitFor();
await page.getByLabel("Theme",{exact:true}).selectOption("dark");assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");await page.reload();await page.getByRole("heading",{name:"Projects",exact:true}).waitFor();assert.equal(await page.getByLabel("Theme",{exact:true}).inputValue(),"dark");await page.getByLabel("Theme",{exact:true}).selectOption("light");assert.equal(await page.locator("html").getAttribute("data-theme"),"light");
await page.getByRole("button",{name:"+ Project",exact:true}).click();
await page.locator("#edit-name").fill("Fixture project");await page.locator("#edit-url").fill("https://chatgpt.com/g/g-p-fixture/project");await page.locator("#edit-repo").fill("svyable/chat-command");await page.locator("#edit-page").fill("https://svyable.github.io/chat-command/");await page.getByRole("button",{name:"Save",exact:true}).click();
await page.getByRole("heading",{name:"Threads",exact:true}).waitFor();
await nav(page,"Threads").click();await page.getByRole("heading",{name:"Add conversations",exact:true}).waitFor();
for(const [name,slug,mode] of [["Fixture chat","fixture","chat"],["Fixture work","fixture-work","work"]]){
await page.getByRole("button",{name:"+ Thread",exact:true}).click();await page.locator("#edit-name").fill(name);await page.locator("#edit-url").fill("https://chatgpt.com/c/"+slug);await page.locator("#edit-projectId").selectOption({label:"Fixture project"});await page.locator("#edit-mode").selectOption(mode);await page.getByRole("button",{name:"Save",exact:true}).click();
await page.getByRole("checkbox",{name:"Select "+name}).waitFor();
}
await page.getByLabel("Mode filter").selectOption("work");assert.equal(await page.getByRole("checkbox",{name:"Select Fixture work"}).count(),1);assert.equal(await page.getByRole("checkbox",{name:"Select Fixture chat"}).count(),0);await page.getByLabel("Mode filter").selectOption("");await page.getByRole("button",{name:"Select filtered",exact:true}).click();
await page.getByRole("textbox",{name:"Instruction",exact:true}).fill("Fixture instruction");
page.once("dialog",d=>d.accept());await page.getByRole("button",{name:"Queue instructions",exact:true}).click();
await page.getByRole("heading",{name:"Queue",exact:true}).waitFor();await page.locator(".queue-row summary").filter({hasText:"Fixture instruction"}).first().waitFor();
assert.equal(await page.locator(".queue-row summary").filter({hasText:"Fixture instruction"}).count(),2);
page.once("dialog",d=>d.accept());await page.getByRole("button",{name:"Open next 2 threads",exact:true}).click();
await page.getByText("Opened or reused: 2/2 threads. Submit instructions manually.",{exact:true}).waitFor();
let tabUrls=[];for(let i=0;i<50;i++){tabUrls=await worker.evaluate(async()=> (await chrome.tabs.query({})).flatMap(t=>[t.url,t.pendingUrl]).filter(Boolean));if(tabUrls.includes("https://chatgpt.com/c/fixture")&&tabUrls.includes("https://chatgpt.com/c/fixture-work"))break;await new Promise(r=>setTimeout(r,100));}
assert.ok(tabUrls.includes("https://chatgpt.com/c/fixture"));assert.ok(tabUrls.includes("https://chatgpt.com/c/fixture-work"));
await page.getByRole("button",{name:"Pause queue",exact:true}).click();await page.getByRole("button",{name:"Resume queue",exact:true}).waitFor();
await page.reload();await page.getByRole("heading",{name:"Projects",exact:true}).waitFor();await page.getByRole("heading",{name:"Fixture project",exact:true}).waitFor();await nav(page,"Queue").click();await page.getByRole("button",{name:"Resume queue",exact:true}).waitFor();assert.deepEqual(errors,[]);
console.log("Chromium extension smoke passed: project/repo mapping, two threads, batch opening, queue, persistence, pause.");
// Project-aware browser import, without any site extraction.
const scoped=await context.newPage();await scoped.goto("https://chatgpt.com/g/g-p-fixture/c/scoped-test");
await page.bringToFront();const imported=await page.evaluate(async()=>chrome.runtime.sendMessage({type:"project-import",url:"https://chatgpt.com/g/g-p-fixture/project",history:false}));
assert.equal(imported.ok,true);assert.equal(imported.data.found,1);assert.equal(imported.data.state.projects[0].repo,"svyable/chat-command");assert.ok(imported.data.state.threads.some(t=>t.url.endsWith("/c/scoped-test")));
const tabs=await page.evaluate(async()=>chrome.runtime.sendMessage({type:"tab-activity"}));assert.equal(tabs.ok,true);assert.ok(tabs.data.rows.some(t=>t.open));
// Offline native dialog fixture tests UI preparation only; never create a real project.
const fixture=await context.newPage();await fixture.goto("https://chatgpt.com/");
await fixture.setContent('<button id="new">New project</button><dialog aria-label="New project" id="dialog"><input aria-label="Project name"><button id="create">Create</button></dialog>');
await fixture.evaluate(()=>{document.querySelector("#new").onclick=()=>document.querySelector("#dialog").showModal();globalThis.created=0;document.querySelector("#create").onclick=()=>globalThis.created++});
assert.equal((await fixture.evaluate(prepareNativeProject,"Fixture new project")).state,"prepared");assert.equal(await fixture.locator("input").inputValue(),"Fixture new project");assert.equal(await fixture.evaluate(()=>globalThis.created),0);assert.equal((await fixture.evaluate(prepareNativeProject,"Second")).state,"dialog-already-open");
await fixture.goto("https://chatgpt.com/c/draft-fixture");await fixture.setContent('<textarea id="prompt-textarea"></textarea><button id="send">Send</button>');await fixture.evaluate(()=>{globalThis.sent=0;document.querySelector("#send").onclick=()=>globalThis.sent++});await fixture.addScriptTag({content:prepareNativeDraft.toString()+"\n globalThis.testDraft=prepareNativeDraft;"});const draftResult=await fixture.evaluate(()=>globalThis.testDraft("https://chatgpt.com/c/draft-fixture","Test draft"));assert.equal(draftResult.state,"prepared");assert.equal(await fixture.locator("#prompt-textarea").inputValue(),"Test draft");assert.equal(await fixture.evaluate(()=>globalThis.sent),0);assert.equal((await fixture.evaluate(()=>globalThis.testDraft("https://chatgpt.com/c/draft-fixture","New draft"))).state,"existing-draft-preserved");await fixture.close();await scoped.close();
const unassigned=await context.newPage();await unassigned.goto("https://chatgpt.com/c/unassigned-fixture");
await page.bringToFront();await page.reload();await nav(page,"Projects").click();await page.getByRole("button",{name:"Manage threads",exact:true}).click();await page.getByText("Import more conversations",{exact:true}).click();await page.getByRole("button",{name:"Review open chats",exact:true}).click();await page.getByRole("heading",{name:"Assign conversations to Fixture project",exact:true}).waitFor();await page.locator(".candidate-row").filter({hasText:"unassigned-fixture"}).getByRole("checkbox").check();page.once("dialog",d=>d.accept());await page.getByRole("button",{name:"Save",exact:true}).click();await page.getByRole("checkbox",{name:"Select Offline conversation fixture",exact:true}).first().waitFor();
const candidateImport=await page.evaluate(async()=>chrome.runtime.sendMessage({type:"read"}));assert.ok(candidateImport.data.threads.some(t=>t.url==="https://chatgpt.com/c/unassigned-fixture"&&t.projectId===candidateImport.data.projects[0].id));await unassigned.close();
console.log("Browser import, candidate review, native form and draft fixture passed.");
// Close fixture tabs before restarting so no ChatGPT navigation can be restored
// before routing is installed in the new browser context.
const beforeRestart=await page.evaluate(()=>chrome.runtime.sendMessage({type:"read"}));
assert.equal(beforeRestart.ok,true);
assert.equal(beforeRestart.data.paused,true);
assert.equal(beforeRestart.data.queue.length,2);
assert.ok(beforeRestart.data.queue.every(q=>q.state==="ready"));
for(const tab of context.pages()){if(tab!==page)await tab.close();}
await context.close();
context=await launch();
await routeFixtures(context);
const restarted=await context.newPage();
const restartErrors=[];
restarted.on("pageerror",e=>restartErrors.push(e.message));
await restarted.goto(href);
await restarted.getByRole("heading",{name:"Projects",exact:true}).waitFor();
assert.equal(await restarted.evaluate(()=>chrome.runtime.id),id);
const afterRestart=await restarted.evaluate(()=>chrome.runtime.sendMessage({type:"read"}));
assert.equal(afterRestart.ok,true);
assert.deepEqual(afterRestart.data,beforeRestart.data,"Workspace and revision must survive Chromium restart");
assert.equal(await restarted.getByLabel("Theme",{exact:true}).inputValue(),"light");
await nav(restarted,"Queue").click();
await restarted.getByRole("button",{name:"Resume queue",exact:true}).waitFor();
assert.equal(await restarted.getByRole("button",{name:"Open next 2 threads",exact:true}).isDisabled(),true);
assert.equal(await restarted.locator(".queue-row summary").filter({hasText:"Fixture instruction"}).count(),2);
const resumedTabs=await restarted.evaluate(async()=> (await chrome.tabs.query({url:"https://chatgpt.com/*"})).length);
assert.equal(resumedTabs,0,"Startup must not reopen fixture conversation tabs");
assert.deepEqual(restartErrors,[]);
console.log("Chromium restart passed: persisted workspace, theme and paused queue; no automatic tab opening at startup.");
// Exercise worker suspension without restarting the browser, using CDP's
// stopWorker command (the same target remains, like natural MV3 idle eviction).
const control=await context.newPage();
for(const tab of context.pages()){if(tab!==control)await tab.close();}
const cdp=await context.newCDPSession(control);
const workerScript="chrome-extension://"+id+"/src/background.js";
function workerVersion(predicate){
  return new Promise((resolve,reject)=>{
    const event="ServiceWorker.workerVersionUpdated";
    const timer=setTimeout(()=>{cdp.off(event,handler);reject(Error("Timed out waiting for extension worker lifecycle event"));},15000);
    function handler({versions}){
      const match=versions.find(v=>v.scriptURL===workerScript&&predicate(v));
      if(match){clearTimeout(timer);cdp.off(event,handler);resolve(match);}
    }
    cdp.on(event,handler);
  });
}
try{
  const versionPromise=workerVersion(v=>v.status==="activated");
  const [,version]=await Promise.all([cdp.send("ServiceWorker.enable"),versionPromise]);
  if(version.runningStatus!=="stopped"){
    const stopped=workerVersion(v=>v.versionId===version.versionId&&v.runningStatus==="stopped");
    await Promise.all([cdp.send("ServiceWorker.stopWorker",{versionId:version.versionId}),stopped]);
  }else{
    // Do not pass merely because a worker was already idle: wake it, then
    // demonstrate a deliberate stop before testing recovery.
    const running=workerVersion(v=>v.versionId===version.versionId&&v.runningStatus==="running");
    await Promise.all([cdp.send("ServiceWorker.startWorker",{scopeURL:"chrome-extension://"+id+"/"}),running]);
    const stopped=workerVersion(v=>v.versionId===version.versionId&&v.runningStatus==="stopped");
    await Promise.all([cdp.send("ServiceWorker.stopWorker",{versionId:version.versionId}),stopped]);
  }
  // Opening the normal dashboard triggers its usual read RPC; do not manually
  // restart the worker for the recovery assertion.
  const running=workerVersion(v=>v.versionId===version.versionId&&v.runningStatus==="running");
  const recovered=await context.newPage();
  await Promise.all([recovered.goto(href),running]);
  await recovered.getByRole("heading",{name:"Projects",exact:true}).waitFor();
  const recoveredState=await recovered.evaluate(()=>chrome.runtime.sendMessage({type:"read"}));
  assert.deepEqual(recoveredState,afterRestart,"Worker eviction must preserve the exact workspace");
  await nav(recovered,"Queue").click();
  await recovered.getByRole("button",{name:"Resume queue",exact:true}).waitFor();
  assert.equal(await recovered.getByRole("button",{name:"Open next 2 threads",exact:true}).isDisabled(),true);
  assert.equal(await recovered.evaluate(async()=> (await chrome.tabs.query({url:"https://chatgpt.com/*"})).length),0);
  // Two independent extension views may both hold the same workspace revision.
  // A real IndexedDB transaction must admit exactly one conflicting edit.
  const secondView=await context.newPage();
  try{
    await secondView.goto(href);
    await secondView.getByRole("heading",{name:"Projects",exact:true}).waitFor();
    const readWorkspace=p=>p.evaluate(()=>chrome.runtime.sendMessage({type:"read"}));
    const [left,right]=await Promise.all([readWorkspace(recovered),readWorkspace(secondView)]);
    assert.equal(left.ok,true);
    assert.deepEqual(right,left);
    const project=left.data.projects[0];
    assert.ok(project?.id);
    const editFrom=(p,notes,revision)=>p.evaluate(({project,notes,revision})=>
      chrome.runtime.sendMessage({type:"write",revision,command:{type:"project.save",payload:{...project,notes}}}),
      {project,notes,revision});
    const labels=["First concurrent fixture edit","Second concurrent fixture edit"];
    const results=await Promise.all([
      editFrom(recovered,labels[0],left.data.revision),
      editFrom(secondView,labels[1],left.data.revision)
    ]);
    assert.equal(results.filter(r=>r.ok===true).length,1,"Exactly one concurrent write must commit");
    const winner=results.findIndex(r=>r.ok===true);
    const loser=1-winner;
    assert.equal(results[loser].ok,false);
    assert.match(results[loser].error,/Workspace changed in another view/);
    const persisted=await readWorkspace(secondView);
    assert.equal(persisted.ok,true);
    assert.deepEqual(persisted.data,results[winner].data);
    assert.equal(persisted.data.revision,left.data.revision+1);
    assert.equal(persisted.data.projects[0].notes,labels[winner]);
    assert.deepEqual(persisted.data.queue,left.data.queue);
    assert.deepEqual(persisted.data.threads,left.data.threads);
    assert.equal(persisted.data.paused,true);
    const staleRetry=await editFrom(loser===0?recovered:secondView,"Stale retry must not commit",left.data.revision);
    assert.equal(staleRetry.ok,false);
    assert.match(staleRetry.error,/Workspace changed in another view/);
    assert.deepEqual(await readWorkspace(recovered),persisted);
    // Reload the losing view, observe the accepted revision, then retry explicitly
    // using the refreshed project rather than overwriting from the stale snapshot.
    const losingView=loser===0?recovered:secondView;
    await losingView.reload();
    await losingView.getByRole("heading",{name:"Projects",exact:true}).waitFor();
    const fresh=await readWorkspace(losingView);
    assert.deepEqual(fresh,persisted);
    const retried=await losingView.evaluate(({project,revision})=>
      chrome.runtime.sendMessage({type:"write",revision,command:{type:"project.save",payload:{...project,notes:"Refreshed fixture edit"}}}),
      {project:fresh.data.projects[0],revision:fresh.data.revision});
    assert.equal(retried.ok,true);
    assert.equal(retried.data.revision,left.data.revision+2);
    assert.equal(retried.data.projects[0].notes,"Refreshed fixture edit");
    assert.deepEqual(await readWorkspace(secondView),retried);
    assert.deepEqual(retried.data.queue,left.data.queue);
    assert.equal(retried.data.paused,true);
    console.log("Concurrent workspace writes passed: one winner, stale revision rejection, explicit refreshed retry.");
  }finally{await secondView.close();}
  await recovered.close();
  console.log("MV3 worker suspension passed: CDP stop, dashboard wake, unchanged workspace and paused queue.");
}finally{await cdp.detach();await control.close();}
// Serve only known docs assets locally, then exercise the exact synchronized extension UI.
server=createServer(async(req,res)=>{try{const path=new URL(req.url,"http://localhost").pathname;const relative=path==="/"?"index.html":path.slice(1);if(!/^(?:demo\/)?[a-zA-Z0-9_.-]+$/.test(relative))throw Error("bad path");const type={".html":"text/html",".js":"text/javascript",".css":"text/css"}[extname(relative)]||"text/plain";res.writeHead(200,{"Content-Type":type});res.end(await readFile(join(root,"docs",relative)));}catch{res.writeHead(404);res.end("Not found");}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));const web=await context.newPage();const webErrors=[];web.on("pageerror",e=>webErrors.push(e.message));await web.goto("http://127.0.0.1:"+server.address().port);await web.locator("#demo").scrollIntoViewIfNeeded();const frame=web.frameLocator("iframe");
await frame.getByRole("heading",{name:"Projects",exact:true}).waitFor();await frame.getByRole("button",{name:"Manage threads",exact:true}).click();await frame.getByRole("heading",{name:"Threads",exact:true}).waitFor();await frame.getByLabel("Theme",{exact:true}).selectOption("dark");assert.equal(await frame.locator("html").getAttribute("data-theme"),"dark");await frame.getByLabel("Theme",{exact:true}).selectOption("light");await frame.getByLabel("Recent thread count").fill("5");await frame.getByRole("button",{name:"Select recent",exact:true}).click();const selectedText=await frame.locator(".selection-pill").innerText();const notice=await frame.locator("#notice").innerText();assert.equal(selectedText,"5 selected threads","Recent selection: "+notice);await frame.getByRole("textbox",{name:"Instruction",exact:true}).fill("Website smoke instruction");web.once("dialog",d=>d.accept());await frame.getByRole("button",{name:"Queue instructions",exact:true}).click();await frame.getByRole("heading",{name:"Queue",exact:true}).waitFor();await frame.locator(".queue-row summary").filter({hasText:"Website smoke instruction"}).first().waitFor();assert.equal(await frame.locator(".queue-row summary").filter({hasText:"Website smoke instruction"}).count(),5);
await frame.getByRole("button",{name:"History",exact:true}).click();await frame.getByText("Nothing here yet.",{exact:true}).waitFor();await frame.getByRole("button",{name:"Active",exact:true}).click();await web.setViewportSize({width:360,height:800});await frame.getByRole("navigation").getByRole("button",{name:"Threads",exact:true}).click();const narrow=await frame.locator("body").evaluate(b=>({scroll:b.scrollWidth,width:document.documentElement.clientWidth}));assert.ok(narrow.scroll<=narrow.width+1,"Narrow viewport must not overflow horizontally");await web.setViewportSize({width:1280,height:900});await mkdir("dist",{recursive:true});await web.screenshot({path:"dist/pages-home.png",fullPage:true});assert.deepEqual(webErrors,[]);console.log("Pages sandbox smoke passed: real UI, multi-thread queue, sample HUD.");
}finally{await context?.close();if(server)await new Promise(r=>server.close(r));await rm(profile,{recursive:true,force:true})}
