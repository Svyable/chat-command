import {read,write} from "./database.js";
import {url} from "./model.js";
chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(console.warn);
const own=chrome.runtime.getURL("");
async function openTarget(target,group){
  const href=url(target),tabs=await chrome.tabs.query({url:"https://chatgpt.com/*"});
  const existing=tabs.find(t=>{try{return url(t.url)===href}catch{return false}});
  let t;
  if(existing){await chrome.windows.update(existing.windowId,{focused:true});t=await chrome.tabs.update(existing.id,{active:true});}
  else t=await chrome.tabs.create({url:href,active:true});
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
  if(m.type==="open")return openTarget(m.url,m.group);
  if(m.type==="dashboard"){await chrome.tabs.create({url:chrome.runtime.getURL("src/index.html?view=dashboard")});return true;}
  throw Error("Unknown message");
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{
  if(s.id!==chrome.runtime.id||!s.url?.startsWith(own)||!m||typeof m.type!=="string")return false;
  handle(m).then(data=>reply({ok:true,data}),e=>reply({ok:false,error:e.message||String(e)}));return true;
});
chrome.commands.onCommand.addListener(c=>{if(c==="open-dashboard")void handle({type:"dashboard"});});
