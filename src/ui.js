import {classify,parseLinks,recentThreads,exportCandidates} from "./project-browser.js";
import {MODES,STATUSES,search,orderedQueue,nextReady,validate} from "./model.js";
const $=s=>document.querySelector(s);
const el=(tag,props={},children=[])=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(k==="class")n.className=v;else if(k==="text")n.textContent=v;else if(k.startsWith("on"))n.addEventListener(k.slice(2),v);else if(k==="checked"||k==="disabled")n[k]=v;else n.setAttribute(k,v);}for(const c of children)n.append(typeof c==="string"?document.createTextNode(c):c);return n};
const button=(text,fn,cls="",disabled=false)=>el("button",{text,type:"button",class:cls,onclick:()=>void run(fn),disabled});
const div=(cls,...children)=>el("div",{class:cls},children);
const text=(v,cls="")=>el("span",{class:cls,text:String(v)});
const small=v=>el("small",{text:v});
const head=(title,sub)=>div("",el("h1",{text:title}),small(sub));
const card=(...children)=>div("card",...children);
const status=v=>div("status "+v,el("span",{class:"dot"}),text(labelStatus(v)));
const pages=["Projects","Threads","Queue","Inbox","Library","Settings"];
let state,view="Projects",projectFilter="",teamFilter="",query="",page=0,selected=new Set(),instruction="",effort="current",priority="5",noticeTimer;
let focusedProject="",threadStatus="",threadMode="",queueFilter="active",advanced=false,targetsExpanded=false,refreshingRepo=null;
let activity=new Map(),observedAt="",polling=false,importing=false,recentCount="10",tabFilter="",sortOrder="recent",activeContext=null;
let theme="system";try{theme=localStorage.getItem("cc-theme")||"system";}catch{}if(!["system","light","dark"].includes(theme))theme="system";document.documentElement.dataset.theme=theme;
function setTheme(v){theme=v;document.documentElement.dataset.theme=v;try{localStorage.setItem("cc-theme",v)}catch{}const n=$("#theme");if(n)n.value=v;}
let importFeedback="",filterExpanded=false;
const STATUS_NAMES={idle:"Idle",ready:"Ready",working:"Working",review:"Review",blocked:"Blocked",done:"Done",unknown:"Unknown","handed-off":"Handed off",cancelled:"Cancelled"};
const labelStatus=v=>STATUS_NAMES[v]||v;
const PAGE=60;
const demo=location.protocol!=="chrome-extension:";
const transport=demo?globalThis.chatCommandDemo:m=>chrome.runtime.sendMessage(m);
async function rpc(type,other={}){const r=await transport({type,...other});if(!r?.ok)throw Error(r?.error||"Extension unavailable");return r.data}
function notify(v){$("#notice").textContent=v;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$("#notice").textContent="",4500)}
async function run(fn){try{await fn()}catch(e){notify(e.message||String(e));}}
async function refresh(){const incoming=await rpc("read");if(!state||incoming.revision>state.revision){state=incoming;render();}}
async function command(type,payload){try{state=await rpc("write",{revision:state.revision,command:{type,payload}});render();return true}catch(e){await refresh();throw e}}
function go(v){view=v;query="";page=0;render()}
function showThreads(id){projectFilter=id;focusedProject=id;importFeedback="";teamFilter="";threadStatus="";threadMode="";tabFilter="";selected.clear();go("Threads");}
function focusProject(id){focusedProject=id;render();}
const plural=(n,s)=>n+" "+s+(n===1?"":"s");
const iconButton=(glyph,label,fn,cls="")=>el("button",{text:glyph,type:"button",title:label,"aria-label":label,class:"icon-action "+cls,onclick:()=>void run(fn)});
function field(name,label,value="",opts={}){const control=opts.options?el("select",{name},opts.options.map(o=>el("option",{value:typeof o==="string"?o:o.value,text:typeof o==="string"?o:o.label}))):el(opts.area?"textarea":"input",{name,type:opts.type||"text",placeholder:opts.placeholder||"",...(opts.required?{required:""}:{})});control.value=value;return div("field",el("label",{text:label,for:"edit-"+name}),control);}
function edit(title,fields,save){const d=$("#editor");$("#dialog-title").textContent=title;$("#fields").replaceChildren(...fields);for(const c of $("#fields").querySelectorAll("[name]"))c.id="edit-"+c.name;$("#form").onsubmit=e=>{e.preventDefault();void run(async()=>{const submit=$("#form").querySelector("[type=submit]");if(submit.disabled)return;submit.disabled=true;try{await save(Object.fromEntries(new FormData($("#form"))));d.close();}finally{submit.disabled=false;}})};d.showModal()}
const projectOptions=()=>[{value:"",label:"No project"},...state.projects.map(p=>({value:p.id,label:p.name}))];
const threadName=id=>state.threads.find(t=>t.id===id)?.name||"Unknown thread";
const projectName=id=>state.projects.find(p=>p.id===id)?.name||"Unassigned";
function projectEditor(p={}){edit(p.id?"Edit project":"Register project",[field("name","Project name",p.name||"",{required:true}),field("url","ChatGPT project URL",p.url||"",{required:true}),field("notes","Mission / notes",p.notes||"",{area:true}),field("repo","GitHub repository (owner/name)",p.repo||""),field("page","Project website (HTTPS)",p.page||""),field("pinned","Pin project",p.pinned?"yes":"no",{options:["no","yes"]})],async v=>{await command("project.save",{...v,id:p.id,pinned:v.pinned==="yes"});if(!p.id&&classify(v.url)?.kind==="project"){try{await importProject(v.url,v.name);}catch(e){notify("Project saved. Browser import unavailable: "+e.message);}}})}
function threadEditor(t={}){edit(t.id?"Edit thread":"Register conversation",[field("name","Conversation name",t.name||"",{required:true}),field("url","ChatGPT conversation URL",t.url||"",{required:true}),field("projectId","Project",t.projectId||projectFilter,{options:projectOptions()}),field("mode","Mode",t.mode||"unknown",{options:MODES}),field("status","Task status (manual)",t.status||"idle",{options:STATUSES}),field("tags","Tags (comma separated)",(t.tags||[]).join(", ")),field("notes","Notes / result / next action",t.notes||"",{area:true})],v=>command("thread.save",{...v,id:t.id,tags:v.tags.split(",").map(s=>s.trim()).filter(Boolean)}))}
function confirmRemove(kind,id){if(confirm("Remove this local record? ChatGPT is not changed."))return command("remove",{kind,id})}
async function importProject(href,name="",history=false){
 if(importing)throw Error("Import already running");
 if(history&&!demo&&!await chrome.permissions.request({permissions:["history"]}))throw Error("History access declined. Open-tab sync and manual import are still available.");
 importing=true;try{const r=await rpc("project-import",{url:href,name,history});state=r.state;const project=state.projects.find(p=>p.url===classify(href)?.url);if(project){focusedProject=project.id;projectFilter=project.id;teamFilter="";threadStatus="";threadMode="";tabFilter="";selected.clear();}
 importFeedback=r.found?"Found "+r.found+" project-scoped conversation links in "+(history?"browser history and open tabs":"open tabs")+".":"No project-scoped conversation links found in "+(history?"browser history or open tabs":"open tabs")+". Try reviewing open conversations or importing your own list.";go("Threads");notify(importFeedback);void pollActivity();
 }finally{importing=false;}
}
async function capture(kind){
 if(kind==="project"){const ctx=await rpc("project-context");if(!ctx?.projectUrl)throw Error("Open the ChatGPT project overview or a project conversation first");await importProject(ctx.projectUrl,ctx.name);return;}
 const active=await rpc("active"),route=classify(active.url);
 if(route?.kind!=="thread")throw Error("Open an actual conversation, not the project overview");
 const old=state.threads.find(x=>x.url===active.url);
 const p=route.projectId?state.projects.find(x=>classify(x.url)?.projectId===route.projectId):null;
 threadEditor(old||{...active,projectId:p?.id||projectFilter});
}
function importLinks(p){
 edit("Import conversation links",[small("Paste one ChatGPT conversation URL per line, newest first. Optionally put its title before the URL. This is your supplied list, not a scan of ChatGPT."),field("links","Ordered conversation links","",{area:true,required:true})],async v=>{const rows=parseLinks(v.links,p.url);if(!confirm("Import "+rows.length+" conversation links into "+p.name+"?"))return;await command("project.import-browser",{url:p.url,name:p.name,rows});showThreads(p.id);notify("Imported "+rows.length+" ordered links.");});
}

function reviewCandidates(p,rows,source){
 if(!rows.length){notify("No unregistered conversations found.");return;}
 const chosen=new Set();let term="",offset=0;
 const search=el("input",{type:"text",placeholder:"Find conversations by title","aria-label":"Find import candidates"});
 const listBox=div("candidate-list"),count=small("0 selected");
 const redraw=()=>{const filtered=rows.filter(r=>r.name.toLowerCase().includes(term)||r.url.toLowerCase().includes(term));offset=Math.max(0,Math.min(offset,Math.floor(Math.max(0,filtered.length-1)/40)*40));
 const visible=filtered.slice(offset,offset+40);
 listBox.replaceChildren(div("row",button("Select page",()=>{visible.forEach(r=>chosen.add(r.url));redraw()},"quiet"),button("Clear",()=>{chosen.clear();redraw()},"quiet"),count),
 ...visible.map(r=>{const c=el("input",{type:"checkbox",checked:chosen.has(r.url),"aria-label":"Import "+r.name});c.onchange=()=>{c.checked?chosen.add(r.url):chosen.delete(r.url);count.textContent=chosen.size+" selected"};return el("label",{class:"candidate-row"},[c,div("grow",el("strong",{text:r.name}),small(r.url))])}),
 div("row pager",button("Previous",()=>{offset-=40;redraw()},"",offset===0),small(filtered.length?String(offset+1)+"–"+Math.min(offset+40,filtered.length)+" / "+filtered.length:"No matches"),button("Next",()=>{offset+=40;redraw()},"",offset+40>=filtered.length)));count.textContent=chosen.size+" selected";};
 search.oninput=()=>{term=search.value.toLowerCase().trim();offset=0;redraw();};redraw();
 edit("Assign conversations to "+p.name,[small(source+". Only select conversations you know belong to this project. Chat Command will not guess project membership."),search,listBox],async()=>{const selected=rows.filter(r=>chosen.has(r.url));if(!selected.length)throw Error("Select at least one conversation");if(selected.length>1000)throw Error("Import up to 1,000 at a time");if(!confirm("Assign "+selected.length+" conversations to "+p.name+"?"))throw Error("Import cancelled");await command("project.import-browser",{url:p.url,name:p.name,rows:selected,preserveOrder:true});showThreads(p.id);notify("Imported "+selected.length+" selected conversations.");void pollActivity();});
}
async function reviewOpen(p){const rows=await rpc("unassigned-candidates");reviewCandidates(p,rows,"Unassigned open ChatGPT tabs");}
function importExport(p){
 const input=el("input",{type:"file",accept:".json,application/json","aria-label":"Conversation export file"});
 edit("Import conversation export",[small("Choose a conversations.json file you already downloaded from ChatGPT. Only title, conversation ID and available timestamps are read; messages are not imported. You will select the project members on the next screen."),input],async()=>{const file=input.files[0];if(!file)throw Error("Choose a JSON file");if(file.size>100*1024*1024)throw Error("File exceeds 100 MB. Use a smaller conversation JSON export.");const rows=exportCandidates(JSON.parse(await file.text()));const existing=new Set(state.threads.map(t=>classify(t.url)?.conversationId));const available=rows.filter(r=>!existing.has(classify(r.url)?.conversationId));$("#editor").close();setTimeout(()=>reviewCandidates(p,available,"User-supplied export metadata, newest available timestamp first"),0);});
}
function importBar(p,empty=false){
 return div("card import-card",div("section-head",div("grow",el("h2",{text:empty?"Add conversations":"Conversation import"}),small(empty?"Your project is linked. Now add its threads.":"Bring in more threads without losing your existing work.")),text("LOCAL","eyeline")),importFeedback?div("import-feedback",text(importFeedback)):div(""),
 div("import-primary",button("Sync open tabs",()=>importProject(p.url,p.name),"primary"),button("Import history",()=>importProject(p.url,p.name,true))),
 div("import-actions",button("Review open chats",()=>reviewOpen(p),"quiet"),button("Paste links",()=>importLinks(p),"quiet"),button("Import JSON",()=>importExport(p),"quiet")),
 small("A project URL alone does not expose its complete conversation list. Open/visited links can be discovered; unassigned chats and export records require your selection."));
}

function nativeProject(){
 edit("New native ChatGPT project",[small("Experimental assist: open the real New project dialog and fill its name if the exact controls are recognized. You review and click Create yourself."),field("name","Project name","",{required:true}),field("assist","Creation method","assisted",{options:[{value:"assisted",label:"Assist with native form (optional site access)"},{value:"manual",label:"Open ChatGPT and copy name"}]})],async v=>{
 if(!v.name.trim()||v.name.trim().length>200)throw Error("Enter a project name (up to 200 characters)");
 const assist=v.assist==="assisted"&&(demo||await chrome.permissions.request({permissions:["scripting"],origins:["https://chatgpt.com/*"]}));
 if(!demo)try{await navigator.clipboard.writeText(v.name.trim())}catch{}
 const r=await rpc("native-project",{name:v.name.trim(),assist});
 notify(demo?"Sandbox: native creation simulated.":r.state==="prepared"?"Native form prepared. Review it, click Create, then import the active project.":"Opened ChatGPT. Native form not verified ("+r.state+"). Use New project manually; no Create click was attempted.");
 });
}
function recentInput(){const n=el("input",{type:"number",min:"1",max:"1000",step:"1","aria-label":"Recent thread count",title:"Number of recent threads"});n.value=recentCount;n.oninput=()=>recentCount=n.value;n.onchange=()=>recentCount=n.value;return n;}
function chooseRecent(p){
 if(!p)throw Error("Select a project first");
 const countInput=$("#app input[aria-label='Recent thread count']");const count=Number(countInput?.value??recentCount);const rows=recentThreads(state.threads,p.id,count);
 if(!rows.length)throw Error("No dated browser visits or ordered links. Import project conversations first.");
 selected=new Set(rows.map(t=>t.id));threadStatus="";threadMode="";teamFilter="";tabFilter="";query="";page=0;targetsExpanded=true;if(!instruction.trim())instruction=state.prompts.find(p=>p.name==="Proceed methodically")?.text||"";render();
 const target=$("#app .sticky-command textarea");target?.scrollIntoView({block:"nearest",behavior:"instant"});target?.focus({preventScroll:true});
 notify("Selected "+rows.length+" by imported order or available recency metadata.");
}
function activityLabel(t){const a=activity.get(t.id);if(!observedAt||!a)return "Unknown";return a.discarded?"Discarded":a.loading?"Loading":a.focused?"Focused":a.open?"Open":"Closed";}
function renderActivity(){
 for(const n of document.querySelectorAll("[data-tab-activity]")){const t=state?.threads.find(t=>t.id===n.dataset.tabActivity);if(t)n.textContent=activityLabel(t);}
 for(const n of document.querySelectorAll("[data-project-tabs]")){const ids=state?.threads.filter(t=>t.projectId===n.dataset.projectTabs).map(t=>t.id)||[];const count=ids.filter(id=>activity.get(id)?.open).length;n.textContent=observedAt?String(count):"—";}
 for(const n of document.querySelectorAll("[data-activity-time]"))n.textContent=observedAt?"Browser tabs checked "+new Date(observedAt).toLocaleTimeString()+" · model generation unknown":"Browser activity not checked";
}
async function pollActivity(){
 if(polling||document.hidden||!state)return;
 polling=true;try{const r=await rpc("tab-activity");const changed=JSON.stringify(r.rows)!==JSON.stringify([...activity.values()]);activity=new Map(r.rows.map(a=>[a.id,a]));observedAt=r.observedAt;if(changed&&view==="Threads"&&tabFilter&&!$("#editor").open&&!["INPUT","TEXTAREA","SELECT"].includes(document.activeElement?.tagName))render();else renderActivity();}catch{activity=new Map();observedAt="";renderActivity();}finally{polling=false;}
}

async function open(t){await rpc("open",{url:t.url,group:t.projectId?"CC · "+projectName(t.projectId):undefined})}
function searchBox(placeholder){const input=el("input",{type:"text",placeholder,"aria-label":placeholder,"data-search":"true",autocomplete:"off"});input.value=query;input.addEventListener("input",()=>{query=input.value;page=0;const start=input.selectionStart,end=input.selectionEnd;render();const next=$("#app input[data-search]");next?.focus({preventScroll:true});try{next?.setSelectionRange(start,end)}catch{}});return input}
function selectControl(options,value,fn,label){const n=el("select",{"aria-label":label},options.map(o=>el("option",{value:o.value,text:o.label})));n.value=value;n.onchange=()=>{fn(n.value)};return n}
function paginate(rows,draw){const max=Math.max(0,Math.ceil(rows.length/PAGE)-1);page=Math.min(page,max);return div("",...rows.slice(page*PAGE,(page+1)*PAGE).map(draw),rows.length?div("row pager",button("Previous",()=>{page--;render()},"",page===0),small((page*PAGE+1)+"–"+Math.min(rows.length,(page+1)*PAGE)+" of "+rows.length),button("Next",()=>{page++;render()},"",page>=max)):div("empty","Nothing here yet."))}
const link=(name,href)=>el("a",{text:name,href,target:"_blank",rel:"noopener noreferrer"});
async function refreshGithub(p){
  if(refreshingRepo)return;
  if(!demo&&!await chrome.permissions.request({origins:["https://api.github.com/*"]}))throw Error("GitHub access declined");
  refreshingRepo=p.id;render();try{state=await rpc("github-refresh",{id:p.id});notify(demo?"Sample repository snapshot loaded":"GitHub snapshot refreshed");}finally{refreshingRepo=null;render();}
}
function hud(p,compact=false){
  const t=state.threads.filter(x=>x.projectId===p.id),ids=new Set(t.map(x=>x.id)),q=state.queue.filter(x=>ids.has(x.threadId)),g=p.github;
  const metric=(n,v,cls="")=>div("stat "+cls,el("strong",{text:String(v??"—")}),small(n));
  const openMetric=div("stat",el("strong",{"data-project-tabs":p.id,text:"—"}),small("Open tabs"));
  const complete=t.filter(x=>x.status==="done").length;
  const ci=g?.ci||"unknown",ciClass=ci==="success"?"good":ci==="failure"?"bad":"";
  return div("card project-hud",div("section-head",div("eyeline",text("PROJECT HUD"),text(demo?"SAMPLE":"LOCAL WORKSPACE","eyeline-secondary")),iconButton("⋯","Edit project",()=>projectEditor(p))),
  div("hud-title",el("h3",{text:p.name}),p.pinned?text("★","pin"):text("","pin")),
  p.notes?el("p",{class:"mission",text:p.notes}):small("Add a mission in project settings."),
  div("stats hud-metrics",metric("Registered",t.length),metric("Working (manual)",t.filter(x=>x.status==="working").length),metric("Queued",q.filter(x=>x.state==="ready").length),openMetric),small(""),el("small",{"data-activity-time":"true",text:"Browser activity not checked"}),
  t.length?div("progress-wrap",div("row progress-label",small(plural(complete,"thread")+" marked done"),small(Math.round(complete/t.length*100)+"%")),el("progress",{value:complete,max:t.length,"aria-label":"Threads marked done"})):div(""),
  p.repo?div("repo-hud",div("section-head",div("grow",small("CONNECTED REPOSITORY"),link(p.repo,"https://github.com/"+p.repo)),button(refreshingRepo===p.id?"Refreshing…":"Refresh GitHub",()=>refreshGithub(p),"quiet",!!refreshingRepo)),
  g?div("",div("stats hud-metrics",metric("Open issues",g.issues),metric("Open PRs",g.pulls),metric("Stars",g.stars)),div("repo-detail",div("row",text("CI","eyeline"),text(ci,"ci-chip "+ciClass),text(g.branch||"—","branch-chip")),g.commit?link(g.commit.slice(0,7)+" · "+g.commitTitle,"https://github.com/"+p.repo+"/commit/"+encodeURIComponent(g.commit)):small("Commit unavailable"),small((demo?"Sample snapshot: ":"Fetched: ")+new Date(g.fetchedAt).toLocaleString()))):small("Refresh to load public repository metrics."),
  div("quicklinks",link("Issues ↗","https://github.com/"+p.repo+"/issues"),link("PRs ↗","https://github.com/"+p.repo+"/pulls"),link("Actions ↗","https://github.com/"+p.repo+"/actions"),...(p.page||g?.homepage?[link("Website ↗",p.page||g.homepage)]:[]))):div("repo-hud",small("Add a repository to connect GitHub activity."),button("Connect repository",()=>projectEditor(p),"quiet")),
  compact?div("actions",button("Open project",()=>open(p),"quiet")):div("actions",button("Open project",()=>open(p),"quiet"),button(t.length?"Manage threads":"Add conversations",()=>showThreads(p.id),"primary")));
}
let openingBatch=false;
async function openBatch(ids){
  if(openingBatch)throw Error("A tab launch is already in progress");
  if(!ids.length||ids.length>10)throw Error("Select 1–10 conversations per launch");
  if(!confirm("Open "+ids.length+" registered conversations? No messages will be sent."))return;
  openingBatch=true;try{const results=await rpc("open-batch",{ids});const count=results.filter(x=>x.ok).length;
  notify((demo?"Simulated opening: ":"Opened or reused: ")+count+"/"+ids.length+" threads. Submit instructions manually.");}finally{openingBatch=false;}
}
function projects(){
 const rows=search([...state.projects].sort((a,b)=>Number(b.pinned)-Number(a.pinned)||a.name.localeCompare(b.name)),query);
 const counts=new Map();for(const t of state.threads)counts.set(t.projectId,(counts.get(t.projectId)||0)+1);
 const current=rows.find(p=>p.id===focusedProject)||rows[0];
 const projectRows=paginate(rows,p=>div("project-item "+(p.id===current?.id?"is-current":""),el("button",{class:"project-select",type:"button","aria-pressed":String(p.id===current?.id),onclick:()=>focusProject(p.id)},[div("folder-icon",text(p.pinned?"★":"▱")),div("grow",el("strong",{text:p.name}),small(plural(counts.get(p.id)||0,"thread")+(p.repo?" · "+p.repo:""))),text("›","chevron")]),div("project-actions",button("Threads",()=>showThreads(p.id),"quiet"),iconButton("↗","Open "+p.name,()=>open(p)),iconButton("⋯","Edit "+p.name,()=>projectEditor(p)),iconButton("×","Remove "+p.name,()=>confirmRemove("projects",p.id),"danger"))));
 return div("",head("Projects","Your ChatGPT workspace, organized."),div("toolbar",button("+ Project",()=>projectEditor(),"primary"),button("Import active project",()=>capture("project"),"quiet"),button("New in ChatGPT",()=>nativeProject(),"quiet")),searchBox("Find a project"),rows.length?div("project-layout",div("project-list",div("eyeline",text(plural(rows.length,"project"))),projectRows),hud(current)):card(div("empty",el("h3",{text:state.projects.length?"No matching projects":"Your first project"}),el("p",{text:state.projects.length?"Try a different search.":"Open a ChatGPT project, then import the active project or paste its URL."}),button("Create your first project",()=>projectEditor(),"primary"))));
}
function threads(){
 const team=state.teams.find(t=>t.id===teamFilter),teamIds=team?new Set(team.threadIds):null;
 const rows=search(state.threads.filter(t=>(!projectFilter||t.projectId===projectFilter)&&(!teamIds||teamIds.has(t.id))&&(!threadStatus||t.status===threadStatus)&&(!threadMode||t.mode===threadMode)&&(!tabFilter||(tabFilter==="open"?activity.get(t.id)?.open:tabFilter==="closed"?observedAt&&activity.has(t.id)&&!activity.get(t.id).open:tabFilter==="unknown"?!activity.has(t.id)||!observedAt:activityLabel(t).toLowerCase()===tabFilter))),query).sort((a,b)=>sortOrder==="name"?a.name.localeCompare(b.name):(Number.isSafeInteger(a.recentRank)?a.recentRank:1e9)-(Number.isSafeInteger(b.recentRank)?b.recentRank:1e9)||(b.visited||"").localeCompare(a.visited||"")||a.name.localeCompare(b.name));
 const max=Math.max(0,Math.ceil(rows.length/PAGE)-1);page=Math.min(page,max);
 const visible=rows.slice(page*PAGE,(page+1)*PAGE),chosen=[...selected].filter(id=>state.threads.some(t=>t.id===id)),hidden=chosen.filter(id=>!rows.some(t=>t.id===id)).length;
 const p=state.projects.find(p=>p.id===projectFilter);
 const projectCount=p?state.threads.filter(t=>t.projectId===p.id).length:0;
 const input=el("textarea",{"aria-label":"Instruction",placeholder:"What should these threads do next?",rows:"4"});input.value=instruction;input.oninput=()=>instruction=input.value;
 const selectAll=el("input",{type:"checkbox","aria-label":"Select visible page",checked:visible.length>0&&visible.every(t=>selected.has(t.id))});selectAll.indeterminate=visible.some(t=>selected.has(t.id))&&!selectAll.checked;selectAll.onchange=()=>{visible.forEach(t=>selectAll.checked?selected.add(t.id):selected.delete(t.id));render();$("#app input[aria-label='Select visible page']")?.focus({preventScroll:true})};
 const pick=t=>{const chk=el("input",{type:"checkbox","aria-label":"Select "+t.name,checked:selected.has(t.id)});chk.onchange=()=>{chk.checked?selected.add(t.id):selected.delete(t.id);render();[...document.querySelectorAll("input[type=checkbox]")].find(x=>x.getAttribute("aria-label")==="Select "+t.name)?.focus({preventScroll:true})};
 return div("thread-row "+(selected.has(t.id)?"is-selected":""),chk,div("grow",el("button",{class:"thread-title",type:"button",text:t.name,onclick:()=>void run(()=>open(t))}),div("thread-meta",text(t.mode==="unknown"?"Mode unknown":t.mode==="chat"?"Chat":"Work","mode-chip"),small(projectName(t.projectId)),el("span",{class:"mode-chip browser-chip","data-tab-activity":t.id,text:activityLabel(t)})),t.visited?small("Recent metadata · "+new Date(t.visited).toLocaleDateString()):div(""),t.tags.length?div("tags",...t.tags.slice(0,3).map(x=>text(x,"chip"))):div("")),status(t.status),div("row-actions",iconButton("↗","Open "+t.name,()=>open(t)),iconButton("⋯","Edit "+t.name,()=>threadEditor(t)),iconButton("×","Remove "+t.name,()=>confirmRemove("threads",t.id),"danger")))};
 const prompt=selectControl([{value:"",label:"Choose saved prompt"},...state.prompts.map(p=>({value:p.id,label:p.name}))],"",v=>{if(v){instruction=state.prompts.find(p=>p.id===v).text;render()}},"Saved prompt");
 const commandCard=div("card sticky-command",div("section-head",el("h2",{text:"Command"}),text(plural(chosen.length,"selected thread"),"selection-pill")),hidden?div("callout",text(plural(hidden,"selected thread")+" outside current filters. "),button("Keep filtered only",()=>{selected=new Set(chosen.filter(id=>rows.some(t=>t.id===id)));render()},"quiet")):div(""),
 chosen.length?div("target-summary",button(targetsExpanded?"Hide targets":"Review targets",()=>{targetsExpanded=!targetsExpanded;render()},"quiet"),targetsExpanded?div("scroll",...chosen.map(id=>small(threadName(id)))):div("")):small("Select conversations to prepare an instruction."),
 div("field",prompt),div("field",input),button(advanced?"Hide options":"More options",()=>{advanced=!advanced;render()},"quiet"),...(advanced?[div("command-options",div("field",selectControl(["current","medium","high","extra high"].map(v=>({value:v,label:"Effort preference: "+v})),effort,v=>effort=v,"Effort preference")),div("field",selectControl(Array.from({length:10},(_,i)=>({value:String(i),label:"Priority: "+i})),priority,v=>priority=v,"Priority")),div("field",selectControl([{value:"",label:"Set selected task status"},...STATUSES.map(v=>({value:v,label:labelStatus(v)}))],"",v=>{if(v&&chosen.length)void run(()=>command("thread.status",{ids:chosen,status:v}))},"Bulk status")))]:[]),
 div("command-actions",button("Queue instructions",async()=>{if(!instruction.trim())throw Error("Enter an instruction");if(!confirm("Queue instructions for "+chosen.length+" selected conversations? Nothing is sent automatically."))return;await command("queue.add",{ids:chosen,text:instruction,effort,priority:Number(priority)});selected.clear();queueFilter="active";go("Queue")},"primary",!chosen.length),button(chosen.length>10?"Open first 10 tabs":"Open selected tabs",()=>openBatch(chosen.slice(0,10)),"",!chosen.length||state.paused),button("Save as team",()=>teamEditor({threadIds:chosen}),"quiet",!chosen.length)),small("You send instructions in ChatGPT. Nothing is sent automatically."));
 return div("",head("Threads",p?p.name+" · select conversations":"Select conversations across your projects."),div("toolbar",button("+ Thread",()=>threadEditor(),"primary"),button("Register active tab",()=>capture("thread"),"quiet"),button("Import active project",()=>capture("project"),"quiet")),p?div("",projectCount?el("details",{class:"import-disclosure"},[el("summary",{text:"Import more conversations"}),importBar(p)]):importBar(p,true),el("details",{class:"hud-disclosure"},[el("summary",{text:"Project HUD · "+p.name}),hud(p,true)])):div(""),
 div("filter-grid",selectControl([{value:"",label:"All projects"},...state.projects.map(p=>({value:p.id,label:p.name}))],projectFilter,v=>{projectFilter=v;page=0;render()},"Project filter"),selectControl([{value:"",label:"All teams"},...state.teams.map(t=>({value:t.id,label:t.name}))],teamFilter,v=>{teamFilter=v;page=0;render()},"Team filter"),selectControl([{value:"",label:"All statuses"},...STATUSES.map(v=>({value:v,label:labelStatus(v)}))],threadStatus,v=>{threadStatus=v;page=0;render()},"Status filter"),selectControl([{value:"",label:"All modes"},...MODES.map(v=>({value:v,label:v==="unknown"?"Unknown":v==="chat"?"Chat":"Work"}))],threadMode,v=>{threadMode=v;page=0;render()},"Mode filter")),div("filter-grid browser-filters",selectControl([{value:"",label:"All browser activity"},...["open","closed","focused","loading","discarded","unknown"].map(v=>({value:v,label:v[0].toUpperCase()+v.slice(1)}))],tabFilter,v=>{tabFilter=v;page=0;render()},"Browser activity filter"),selectControl([{value:"recent",label:"Recent (import / visit)"},{value:"name",label:"Name A–Z"}],sortOrder,v=>{sortOrder=v;page=0;render()},"Sort threads")),searchBox("Search conversations"),
 p?div("recent-box",div("grow",el("strong",{text:"Prompt recent threads"}),small("Choose a count, review targets, queue a prompt.")),recentInput(),button("Select recent",()=>chooseRecent(p),"primary")):div(""),
 div("split",div("thread-list",div("selection-bar",el("label",{class:"row"},[selectAll,text("Page")]),button("Select filtered",()=>{rows.forEach(t=>selected.add(t.id));render()},"quiet",!rows.length),button("Clear",()=>{selected.clear();render()},"quiet",!chosen.length),button("Command ↓",()=>{const target=$("#app .sticky-command textarea");target?.scrollIntoView({block:"center",behavior:"auto"});target?.focus({preventScroll:true});},"command-jump",!chosen.length),small(plural(rows.length,"match"))),card(paginate(rows,pick))),commandCard));
}
function teamEditor(t={}){const chosen=new Set(t.threadIds||[]);edit(t.id?"Edit team":"Save team",[field("name","Team name",t.name||"",{required:true}),small(chosen.size+" existing members. To create a new team, select threads on Threads."),...t.id?[div("scroll",...state.threads.filter(x=>chosen.has(x.id)).map(x=>{const c=el("input",{type:"checkbox",checked:true});c.onchange=()=>c.checked?chosen.add(x.id):chosen.delete(x.id);return el("label",{class:"row"},[c,text(x.name)])}))]:[]],v=>command("team.save",{id:t.id,name:v.name,threadIds:[...chosen]}))}
function promptEditor(p={}){edit(p.id?"Edit prompt":"Save prompt",[field("name","Name",p.name||"",{required:true}),field("text","Instruction",p.text||"",{area:true,required:true})],v=>command("prompt.save",{...v,id:p.id}))}
function library(){return div("",head("Library","Reusable teams and instructions."),card(el("h2",{text:"Teams"}),small("Select threads to save a new team."),...state.teams.map(t=>div("line",div("grow",el("strong",{text:t.name}),small(t.threadIds.length+" threads")),button("Select",()=>{projectFilter="";teamFilter=t.id;selected=new Set(t.threadIds);go("Threads")}),button("Edit",()=>teamEditor(t)),button("×",()=>confirmRemove("teams",t.id),"danger")))),card(div("section-head",el("h2",{text:"Prompts"}),button("+ Prompt",()=>promptEditor(),"primary")),...state.prompts.map(p=>div("line",div("grow",el("strong",{text:p.name}),small(p.text.slice(0,120))),button("Use",()=>{instruction=p.text;go("Threads")}),button("Edit",()=>promptEditor(p)),button("×",()=>confirmRemove("prompts",p.id),"danger")))))}
function queueEditor(q){edit("Update work",[field("state","Status",q.state,{options:[q.state,...({ready:["handed-off","blocked","cancelled"],"handed-off":["working","review","blocked","cancelled"],working:["review","blocked","done","cancelled"],review:["done","blocked"],blocked:["ready","review","cancelled"],done:[],cancelled:[]}[q.state])]}),field("notes","Result / notes",q.notes,{area:true})],async v=>{const reconciled=q.state==="blocked"&&v.state==="ready"?confirm("I checked the conversation and confirm it is safe to prepare again."):false;await command("queue.state",{id:q.id,...v,reconciled})})}
async function fillDraft(q){
 if(demo){notify("Sandbox: draft preparation simulated. No real message sent.");return;}
 const allowed=await chrome.permissions.request({permissions:["scripting"],origins:["https://chatgpt.com/*"]});if(!allowed){notify("Site access declined. Use Prepare & open to copy the instruction.");return;}
 const result=await rpc("prepare-draft",{id:q.id});notify(result.state==="prepared"?"Draft filled in ChatGPT. Review and send yourself.":result.state==="existing-draft-preserved"?"Existing draft preserved. Nothing was overwritten.":"Draft not verified ("+result.state+"). Use Prepare & open to copy instead.");
}
async function prepare(q){
 const t=state.threads.find(t=>t.id===q.threadId);if(!t)throw Error("Thread missing");
 if(state.paused)throw Error("Resume queue first");
 if(q.state!=="ready"||state.queue.some(x=>x.id!==q.id&&x.threadId===q.threadId&&["handed-off","working","review"].includes(x.state)))throw Error("This thread already has active work");
 if(demo){await open(t);notify("Sandbox: instruction prepared. No real clipboard or ChatGPT action.");return;}
 await navigator.clipboard.writeText(q.text);await open(t);notify("Copied and opened. Paste, send, then mark handed off.");
}
function queueRow(q){
 const t=state.threads.find(t=>t.id===q.threadId);
 return div("queue-row",div("section-head",div("grow",el("strong",{text:threadName(q.threadId)}),small("Priority "+q.priority+" · effort "+q.effort)),status(q.state)),el("details",{class:"instruction-detail"},[el("summary",{text:q.text.length>110?q.text.slice(0,110)+"…":q.text}),el("p",{class:"pre",text:q.text})]),q.notes?small(q.notes.slice(0,180)):div(""),
 div("actions",...(q.state==="ready"?[button("Fill draft",()=>fillDraft(q),"primary",state.paused),button("Prepare & open",()=>prepare(q),"quiet",state.paused)]:[]),button("Copy",async()=>{if(demo){notify("Sandbox: instruction ready to copy.");return;}await navigator.clipboard.writeText(q.text);notify("Instruction copied. Paste and send in ChatGPT.")},"quiet"),button("Open",()=>open(t),"quiet"),button("Update",()=>queueEditor(q)),...["done","cancelled"].includes(q.state)?[iconButton("×","Remove completed item",()=>confirmRemove("queue",q.id),"danger")]:[]));
}
function queue(){
 const next=nextReady(state),all=orderedQueue(state),active=new Set(all.filter(q=>["handed-off","working","review"].includes(q.state)).map(q=>q.threadId));
 const batch=[...new Set(all.filter(q=>q.state==="ready"&&!active.has(q.threadId)).map(q=>q.threadId))].slice(0,10);
 const filters=[["active","Active"],["ready","Ready"],["review","Review"],["done","History"],["all","All"]];
 const rows=all.filter(q=>queueFilter==="all"||queueFilter==="active"&&!["done","cancelled"].includes(q.state)||queueFilter==="done"&&["done","cancelled"].includes(q.state)||queueFilter==="review"&&["review","blocked","handed-off"].includes(q.state)||queueFilter===q.state);
 return div("",head("Queue","Prepare work, then record what happened."),div("toolbar",button(state.paused?"Resume queue":"Pause queue",()=>command("queue.pause",{paused:!state.paused}),state.paused?"primary":"quiet"),text(state.paused?"Paused":"Ready for assisted handoffs","queue-indicator "+(state.paused?"":"good")),button("Open next "+batch.length+" threads",()=>openBatch(batch),"",state.paused||!batch.length)),
 next?div("card next-up",div("eyeline",text("NEXT UP")),el("h3",{text:threadName(next.threadId)}),el("p",{class:"next-instruction",text:next.text}),small("Fill draft opens the target and prepares the recognized Chat composer; Prepare & open copies the instruction instead. Review and send yourself."),div("actions",button("Fill draft",()=>fillDraft(next),"primary"),button("Prepare & open",()=>prepare(next)),button("Copy instruction",async()=>{if(demo){notify("Sandbox: instruction ready to copy.");return;}await navigator.clipboard.writeText(next.text);notify("Copied")},"quiet"),button("Open thread",()=>open(state.threads.find(t=>t.id===next.threadId)),"quiet"),button("Mark handed off",()=>{if(confirm("Confirm you already submitted the instruction in the correct conversation."))return command("queue.state",{id:next.id,state:"handed-off"})})),small("Only mark handed off after you have sent the instruction.")):card(small(state.paused?"Resume to prepare the next item.":"No eligible queued item.")),
 div("filter-tabs",...filters.map(([v,l])=>el("button",{type:"button",class:queueFilter===v?"selected-filter":"",text:l,"aria-pressed":String(queueFilter===v),onclick:()=>{queueFilter=v;page=0;render()}}))),card(paginate(rows,queueRow)));
}
function inbox(){const rows=orderedQueue(state).filter(q=>["review","blocked","handed-off"].includes(q.state));return div("",head("Inbox","Manual review, blocked work and unconfirmed handoffs."),card(paginate(rows,queueRow)),card(el("h3",{text:"Thread attention"}),...state.threads.filter(t=>["review","blocked","unknown"].includes(t.status)).slice(0,60).map(t=>div("line",div("grow",el("strong",{text:t.name}),status(t.status)),button("Open",()=>open(t)),button("Edit",()=>threadEditor(t))))))}
function settings(){const input=el("input",{type:"file",accept:".json,application/json","aria-label":"Import workspace backup"});input.onchange=()=>void run(async()=>{const f=input.files[0];if(!f)return;if(f.size>50*1024*1024)throw Error("Backup exceeds 50 MB");const data=JSON.parse(await f.text());if(data?.kind==="pm-project-board"){const name=prompt("Name for imported PM project:",data.projectId);if(name&&confirm("Import missing projects and threads as local records? Tasks become notes; no instructions will be sent. Existing matching records are preserved."))await command("legacy.import",{exportData:data,name});return;}const incoming=validate(data);if(confirm("Replace workspace with "+incoming.projects.length+" projects and "+incoming.threads.length+" threads? Export current data first. Restored queue will be paused."))await command("backup.replace",{state:incoming});});return div("",head("Settings","Local data, backups and compatibility."),card(el("h2",{text:"Workspace backup"}),el("p",{text:"Backups contain URLs, instructions and notes. Keep them private. PM project-board JSON exports can also be imported."}),button("Export JSON",()=>{const a=el("a",{download:"chat-command-backup.json",href:URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:"application/json"}))});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)},"primary"),div("field",input)),card(el("h2",{text:"Chat & Work compatibility"}),el("p",{text:"Register the actual conversation URL and choose Chat or Work. Chat Command opens the saved URL and prepares instructions. It does not change modes, send messages, read model output, or infer model generation from browser tabs. Open, focused, loading and discarded are browser observations."})),card(el("h2",{text:"Privacy"}),el("p",{text:"No backend, telemetry, API keys or cookie access. Native project form assistance is optional and only runs when requested; it never clicks Create. Optional GitHub permission retrieves public repository data only. Tab titles and URLs are used for explicit import. Optional browser history access imports only the selected project's matching URLs; no background history polling. Statuses are manual. Data stays in this Chrome profile until exported or removed."})),small("Chat Command v0.3.1 · independent of OpenAI"))}
function render(){
 if(!state)return;
 const waiting=state.queue.filter(q=>["review","blocked","handed-off"].includes(q.state)).length,queued=state.queue.filter(q=>q.state==="ready").length;
 $("#nav").replaceChildren(...pages.map(p=>{const b=button(p,()=>go(p));b.setAttribute("aria-label",p);if(p===view)b.setAttribute("aria-current","page");const n=p==="Inbox"?waiting:p==="Queue"?queued:0;if(n)b.append(text(n,"nav-count"));return b}));
 const counts=[["Projects",state.projects.length],["Threads",state.threads.length],["Working · manual",state.threads.filter(t=>t.status==="working").length]];
 const stats=div("stats overview",...counts.map(([k,v])=>div("stat",el("strong",{text:String(v)}),small(k))));
 $("#app").replaceChildren(...(view==="Projects"?[stats]:[]),({Projects:projects,Threads:threads,Queue:queue,Inbox:inbox,Library:library,Settings:settings}[view])());renderActivity();
}
$("#theme").value=theme;$("#theme").onchange=()=>setTheme($("#theme").value);
if(demo){const b=el("div",{class:"demo-banner",text:"INTERACTIVE SANDBOX · SAMPLE DATA · NO LIVE CHATGPT OR GITHUB ACTIONS"});document.body.prepend(b);}
$("#expand").onclick=()=>void run(()=>rpc("dashboard"));$("#close-dialog").onclick=()=>$("#editor").close();
if(new URLSearchParams(location.search).get("view")==="dashboard")$("#expand").hidden=true;
document.addEventListener("keydown",e=>{if(e.key==="/"&&!["INPUT","TEXTAREA","SELECT"].includes(document.activeElement?.tagName)&&!$("#editor").open){const search=$("#app input[data-search]");if(search){e.preventDefault();search.focus();}}});
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!$("#editor").open){void run(refresh);void pollActivity();}});
void run(async()=>{await refresh();await pollActivity();if(!demo){activeContext=await rpc("project-context");if(activeContext?.projectUrl){const p=state.projects.find(p=>p.url===activeContext.projectUrl);if(p){focusedProject=p.id;render();}}}});
setInterval(()=>void pollActivity(),10000);
