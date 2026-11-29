import {read,write} from "./database.js";
import {url} from "./model.js";
import {fetchSnapshot} from "./github.js";
chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(console.warn);
const own=chrome.runtime.getURL("");
let openTail=Promise.resolve();
function serializeOpen(fn){const result=openTail.then(fn);openTail=result.catch(()=>{});return result;}
async function openTarget(target,group,activate=true){
  const href=url(target),tabs=await chrome.tabs.query({url:"https://chatgpt.com/*"});
  const existing=tabs.find(t=>{try{return url(t.url)===href}catch{return false}});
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
