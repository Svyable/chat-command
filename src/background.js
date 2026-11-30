import {prepareNativeDraft} from "./native-draft.js";
import {prepareNativeProject} from "./native-project.js";
import {classify,projectRows,activityFor,titleOf,unassignedCandidates,sameThread} from "./project-browser.js";
import {read,write} from "./database.js";
import {url} from "./model.js";
import {fetchSnapshot} from "./github.js";
chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(console.warn);
const own=chrome.runtime.getURL("");
let openTail=Promise.resolve();
function serializeOpen(fn){const result=openTail.then(fn);openTail=result.catch(()=>{});return result;}
async function openTarget(target,group,activate=true){
  const href=url(target),tabs=await chrome.tabs.query({url:"https://chatgpt.com/*"});
  const existing=tabs.find(t=>{try{return url(t.url)===href||sameThread(t.url,href)}catch{return false}});
  let t;
  if(existing){t=existing;if(activate){await chrome.windows.update(existing.windowId,{focused:true});t=await chrome.tabs.update(existing.id,{active:true});}}
  else t=await chrome.tabs.create({url:href,active:activate});
  // Group only an explicitly requested tab, and never move an existing user tab.
  if(group&&!existing){try{const matches=await chrome.tabGroups.query({windowId:t.windowId,title:group});const g=await chrome.tabs.group(matches.length?{tabIds:t.id,groupId:matches[0].id}:{tabIds:t.id});await chrome.tabGroups.update(g,{title:group,color:"grey"});}catch(e){console.warn("Optional grouping unavailable",e);}}
  return {tabId:t.id};
}
async function handle(m){
  if(m.type==="read")return read();
  if(m.type==="write")return write(m.command,m.revision);
  if(m.type==="project-context"){
    const tabs=await chrome.tabs.query({active:true,lastFocusedWindow:true});
    const tab=tabs[0],route=classify(tab?.url);
    if(!route)return null;
    const projectUrl=route.kind==="project"?route.url:route.projectId?"https://chatgpt.com/g/"+route.projectId+"/project":null;
    return {route,projectUrl,name:titleOf(tab.title,"ChatGPT project")};
  }
  if(m.type==="project-import"){
    const route=classify(m.url);if(route?.kind!=="project")throw Error("Use a ChatGPT project overview URL");
    const before=await read(),tabs=await chrome.tabs.query({url:"https://chatgpt.com/*"});let history=[];
    if(m.history===true){
      if(!await chrome.permissions.contains({permissions:["history"]}))throw Error("Browser history permission is not granted");
      history=await chrome.history.search({text:"https://chatgpt.com/g/"+route.projectId+"/c/",startTime:0,maxResults:1000});
    }
    const rows=projectRows(route.url,tabs,history).slice(0,1000);
    const projectTab=tabs.find(t=>classify(t.url)?.url===route.url);
    const name=titleOf(projectTab?.title,m.name||"ChatGPT project");
    const state=await write({type:"project.import-browser",payload:{url:route.url,name,rows}},before.revision);
    return {state,found:rows.length,history:m.history===true};
  }
  if(m.type==="unassigned-candidates"){
    const state=await read(),tabs=await chrome.tabs.query({url:"https://chatgpt.com/*"});
    return unassignedCandidates(tabs,state.threads);
  }
  if(m.type==="tab-activity"){
    const state=await read(),tabs=await chrome.tabs.query({url:"https://chatgpt.com/*"});
    return {observedAt:new Date().toISOString(),rows:activityFor(state.threads,tabs)};
  }
  if(m.type==="prepare-draft")return serializeOpen(async()=>{
    const state=await read(),q=state.queue.find(x=>x.id===m.id);
    if(state.paused||q?.state!=="ready")throw Error("Queue is paused or instruction is not ready");
    if(state.queue.some(x=>x.id!==q.id&&x.threadId===q.threadId&&["handed-off","working","review"].includes(x.state)))throw Error("This thread has active work");
    const t=state.threads.find(x=>x.id===q.threadId);
    if(!t||classify(t.url)?.kind!=="thread")throw Error("Conversation URL is not recognized");
    const p=state.projects.find(x=>x.id===t.projectId);
    const target=await openTarget(t.url,p?"CC · "+p.name:undefined);
    if(!await chrome.permissions.contains({permissions:["scripting"],origins:["https://chatgpt.com/*"]}))return {state:"permission-not-granted"};
    for(let i=0;i<50;i++){
      const tab=await chrome.tabs.get(target.tabId);
      if(tab.status==="complete"&&sameThread(t.url,tab.url)){
        try{const result=await chrome.scripting.executeScript({target:{tabId:target.tabId},func:prepareNativeDraft,args:[t.url,q.text]});return result[0]?.result||{state:"unverified"};}catch{return {state:"unverified"};}
      }
      await new Promise(r=>setTimeout(r,100));
    }
    return {state:"target-not-ready"};
  });
  if(m.type==="native-project")return serializeOpen(async()=>{
    if(typeof m.name!=="string"||!m.name.trim()||m.name.length>200)throw Error("Enter a project name (up to 200 characters)");
    const [active]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
    const valid=t=>{try{return new URL(t?.url).origin==="https://chatgpt.com"}catch{return false}};
    const target=valid(active)?{tabId:active.id}:await openTarget("https://chatgpt.com");
    if(!m.assist)return {...target,state:"manual"};
    if(!await chrome.permissions.contains({permissions:["scripting"],origins:["https://chatgpt.com/*"]}))return {...target,state:"manual"};
    try{
      for(let i=0;i<40;i++){
        const tab=await chrome.tabs.get(target.tabId);
        if(tab.status==="complete"&&valid(tab)){
          const result=await chrome.scripting.executeScript({target:{tabId:target.tabId},func:prepareNativeProject,args:[m.name.trim()]});
          return {...target,state:result[0]?.result?.state||"unverified"};
        }
        await new Promise(r=>setTimeout(r,100));
      }
      return {...target,state:"page-not-ready"};
    }catch{return {...target,state:"unverified"};}
  });
  if(m.type==="active"){
    const tabs=await chrome.tabs.query({active:true,lastFocusedWindow:true});const t=tabs[0];
    if(!t?.url)throw Error("Open a ChatGPT tab first");
    return {url:url(t.url),name:(t.title||"ChatGPT").replace(/ - ChatGPT$/,"")};
  }
  if(m.type==="open")return serializeOpen(()=>openTarget(m.url,m.group));
  if(m.type==="open-batch")return serializeOpen(async()=>{
    const state=await read();if(state.paused)throw Error("Resume queue first");
    if(!Array.isArray(m.ids)||m.ids.length<1||m.ids.length>10||new Set(m.ids).size!==m.ids.length)throw Error("Choose 1–10 distinct threads");
    const result=[];
    for(const id of m.ids){
      const t=state.threads.find(x=>x.id===id);
      if(!t){result.push({id,ok:false,error:"Missing thread"});continue;}
      const p=state.projects.find(x=>x.id===t.projectId);
      try{const tab=await openTarget(t.url,p?"CC · "+p.name:undefined,false);result.push({id,ok:true,...tab});}catch(e){result.push({id,ok:false,error:e.message});}
    }return result;
  });
  if(m.type==="github-refresh"){
    const state=await read(),p=state.projects.find(x=>x.id===m.id);
    if(!p?.repo)throw Error("Link a repository first");
    if(!await chrome.permissions.contains({origins:["https://api.github.com/*"]}))throw Error("GitHub access not granted");
    const snapshot=await fetchSnapshot(p.repo);
    return write({type:"project.github",payload:{id:p.id,snapshot}},state.revision);
  }
  if(m.type==="dashboard"){await chrome.tabs.create({url:chrome.runtime.getURL("src/index.html?view=dashboard")});return true;}
  throw Error("Unknown message");
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{
  if(s.id!==chrome.runtime.id||!s.url?.startsWith(own)||!m||typeof m.type!=="string")return false;
  handle(m).then(data=>reply({ok:true,data}),e=>reply({ok:false,error:e.message||String(e)}));return true;
});
chrome.commands.onCommand.addListener(c=>{if(c==="open-dashboard")void handle({type:"dashboard"});});
