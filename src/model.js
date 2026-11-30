import {classify,sameThread} from "./project-browser.js";
import {repoName,pageUrl,validateSnapshot} from "./github.js";
// Pure domain model. No Chrome dependency.
export const VERSION=1;
export const STATUSES=["idle","ready","working","review","blocked","done","unknown"];
export const MODES=["chat","work","unknown"];
export const QUEUE_STATES=["ready","handed-off","working","review","blocked","done","cancelled"];
const uid=()=>crypto.randomUUID();
const now=()=>new Date().toISOString();
const txt=(v,max=20000)=>{if(typeof v!=="string")throw Error("Expected text");return v.trim().slice(0,max)};
const required=(v,max=200)=>{const s=txt(v,max);if(!s)throw Error("Required field");return s};
const one=(v,arr)=>{if(!arr.includes(v))throw Error("Unsupported value");return v};
const list=(v)=>{if(!Array.isArray(v))throw Error("Expected list");return [...new Set(v)]};
export function url(value){
  const u=new URL(value);
  if(u.origin!=="https://chatgpt.com"||u.username||u.password)throw Error("Use a ChatGPT web URL");
  u.hash="";u.search="";return u.href.replace(/\/$/,"");
}
export function empty(){return {version:VERSION,revision:0,projects:[],threads:[],teams:[],prompts:[{id:uid(),name:"Proceed methodically",text:"Proceed methodically. Review your progress and complete the next highest-value task.",updated:now()}],queue:[],paused:false};}
const get=(s,k,id)=>{const r=s[k].find(x=>x.id===id);if(!r)throw Error("Record not found");return r};
const ids=(s,k,values)=>list(values).map(id=>get(s,k,id).id);
const edit=(r,patch)=>Object.assign(r,patch,{updated:now()});
const set=(v)=>new Set(v);
export function validate(s){
  if(!s||s.version!==VERSION||!Number.isSafeInteger(s.revision)||s.revision<0||typeof s.paused!=="boolean")throw Error("Unsupported backup");
  for(const k of ["projects","threads","teams","prompts","queue"]){
    if(!Array.isArray(s[k])||s[k].length>100000)throw Error("Invalid "+k);
    if(set(s[k].map(x=>x.id)).size!==s[k].length)throw Error("Duplicate IDs");
    for(const r of s[k]){required(r.id);required(r.updated,100);}
  }
  const ps=set(s.projects.map(p=>p.id)),ts=set(s.threads.map(t=>t.id));
  for(const p of s.projects){required(p.name);if(url(p.url)!==p.url)throw Error("Invalid project URL");txt(p.notes);if(typeof p.pinned!=="boolean")throw Error("Invalid pin");if(p.repo&&repoName(p.repo)!==p.repo)throw Error("Invalid repository mapping");if(p.page&&pageUrl(p.page)!==p.page)throw Error("Invalid page");if(p.github)validateSnapshot(p.github,p.repo);}
  if(set(s.projects.map(p=>p.url)).size!==s.projects.length)throw Error("Duplicate project URL");
  for(const t of s.threads){required(t.name);if(url(t.url)!==t.url)throw Error("Invalid thread URL");if(!ps.has(t.projectId)&&t.projectId!==null)throw Error("Missing project");one(t.mode,MODES);one(t.status,STATUSES);txt(t.notes);if(!Array.isArray(t.tags)||t.tags.some(x=>typeof x!=="string"))throw Error("Invalid tags");if(t.visited!==undefined&&(typeof t.visited!=="string"||!Number.isFinite(Date.parse(t.visited))))throw Error("Invalid visit date");if(t.recentRank!==undefined&&(!Number.isSafeInteger(t.recentRank)||t.recentRank<0))throw Error("Invalid recent rank");}
  if(set(s.threads.map(t=>t.url)).size!==s.threads.length)throw Error("Duplicate thread URL");
  for(const t of s.teams){required(t.name);if(list(t.threadIds).length!==t.threadIds.length||t.threadIds.some(id=>!ts.has(id)))throw Error("Invalid team");}
  for(const p of s.prompts){required(p.name);required(p.text,20000);}
  const pending=new Set();
  for(const q of s.queue){if(!ts.has(q.threadId))throw Error("Missing queue target");required(q.text,20000);one(q.state,QUEUE_STATES);one(q.effort,["current","medium","high","extra high"]);txt(q.notes);if(!Number.isSafeInteger(q.priority)||q.priority<0||q.priority>9)throw Error("Invalid priority");if(["handed-off","working","review"].includes(q.state)){if(pending.has(q.threadId))throw Error("Conflicting handoffs");pending.add(q.threadId);}}
  return s;
}
export function reduce(previous,c){
  const s=structuredClone(previous);
  if(!c||typeof c.type!=="string")throw Error("Invalid command");
  const p=c.payload||{};
  const add=(k,r)=>{s[k].push({id:uid(),updated:now(),...r});};
  switch(c.type){
    case "project.save":{
      const v={name:required(p.name),url:url(p.url),notes:txt(p.notes||""),pinned:!!p.pinned};
      const old=p.id?get(s,"projects",p.id):s.projects.find(x=>x.url===v.url);
      v.repo=p.repo===undefined?(old?.repo||""):p.repo.trim()?repoName(p.repo):"";
      v.page=p.page===undefined?(old?.page||""):pageUrl(p.page);
      v.github=old?.repo===v.repo?old.github||null:null;
      if(old)edit(old,v);else add("projects",v);break;
    }
    case "project.import-browser":{
      const route=classify(p.url);
      if(route?.kind!=="project")throw Error("Use a native ChatGPT Project overview URL");
      if(!Array.isArray(p.rows)||p.rows.length>1000)throw Error("Import limited to 1,000 links per batch");
      let project=s.projects.find(x=>x.url===route.url);
      if(!project){project={id:uid(),updated:now(),name:required(p.name||"ChatGPT project"),url:route.url,notes:"",pinned:false,repo:"",page:"",github:null};s.projects.push(project);}
      const ordered=p.rows.some(x=>x.source==="ordered-links")&&p.preserveOrder!==true;
      if(ordered)for(const t of s.threads.filter(t=>t.projectId===project.id))delete t.recentRank;
      let rank=0;
      for(const row of p.rows){
        const target=classify(row.url);
        if(target?.kind!=="thread"||(target.projectId&&target.projectId!==route.projectId)||(!target.projectId&&row.source!=="ordered-links"))throw Error("Conversation is not in the selected project");
        const name=required(row.name),visited=row.visited||"";
        if(visited&&!Number.isFinite(Date.parse(visited)))throw Error("Invalid browser visit date");
        const old=s.threads.find(t=>sameThread(t.url,target.url));
        if(old&&old.projectId&&old.projectId!==project.id)throw Error("A conversation is already assigned to a different project; reconcile before importing");
        const meta={projectId:project.id};
        if(visited&&(!old?.visited||visited>old.visited))meta.visited=visited;
        if(ordered)meta.recentRank=rank++;
        if(old){if(old.name.startsWith("Thread ")&&!name.startsWith("Thread "))meta.name=name;edit(old,meta);}
        else add("threads",{name,url:target.url,projectId:project.id,mode:"unknown",status:"unknown",notes:"",tags:[],...meta});
      }
      break;
    }
    case "project.github":{
      const project=get(s,"projects",p.id);if(!project.repo)throw Error("Link a repository first");
      edit(project,{github:validateSnapshot(p.snapshot,project.repo)});break;
    }
    case "thread.save":{
      const projectId=p.projectId||null;if(projectId)get(s,"projects",projectId);
      const v={name:required(p.name),url:url(p.url),projectId,mode:one(p.mode||"unknown",MODES),status:one(p.status||"idle",STATUSES),notes:txt(p.notes||""),tags:list(p.tags||[]).map(x=>required(x,60))};
      const old=p.id?get(s,"threads",p.id):s.threads.find(x=>x.url===v.url||sameThread(x.url,v.url));
      if(old?.projectId&&projectId&&old.projectId!==projectId&&!p.id)throw Error("Conversation already belongs to another local project. Edit it explicitly.");
      if(old)edit(old,v);else add("threads",v);break;
    }
    case "thread.status":for(const id of ids(s,"threads",p.ids))edit(get(s,"threads",id),{status:one(p.status,STATUSES)});break;
    case "team.save":{
      const v={name:required(p.name),threadIds:ids(s,"threads",p.threadIds)};
      if(p.id)edit(get(s,"teams",p.id),v);else add("teams",v);break;
    }
    case "prompt.save":{
      const v={name:required(p.name),text:required(p.text,20000)};
      if(p.id)edit(get(s,"prompts",p.id),v);else add("prompts",v);break;
    }
    case "queue.add":{
      const instruction=required(p.text,20000),effort=one(p.effort||"current",["current","medium","high","extra high"]);
      const priority=Number(p.priority??5);if(!Number.isSafeInteger(priority)||priority<0||priority>9)throw Error("Priority 0–9");
      const targets=ids(s,"threads",p.ids);if(!targets.length)throw Error("Select threads");
      for(const id of targets){
        if(s.queue.some(q=>q.threadId===id&&q.text===instruction&&!["done","cancelled"].includes(q.state)))continue;
        add("queue",{threadId:id,text:instruction,effort,priority,state:"ready",notes:"",created:now()});
        const t=get(s,"threads",id);if(["idle","unknown","done"].includes(t.status))edit(t,{status:"ready"});
      }break;
    }
    case "queue.state":{
      const q=get(s,"queue",p.id),next=one(p.state,QUEUE_STATES);
      const allowed={ready:["handed-off","blocked","cancelled"],"handed-off":["working","review","blocked","cancelled"],working:["review","blocked","done","cancelled"],review:["done","blocked"],blocked:["ready","review","cancelled"],done:[],cancelled:[]};
      if(next!==q.state&&!allowed[q.state].includes(next))throw Error("Invalid transition");
      if(next==="handed-off"){
        if(s.paused)throw Error("Queue is paused");
        if(s.queue.some(x=>x.id!==q.id&&x.threadId===q.threadId&&["handed-off","working","review"].includes(x.state)))throw Error("Thread already has active work");
      }
      if(next==="ready"&&q.state==="blocked"&&p.reconciled!==true)throw Error("Confirm previous action before requeueing");
      edit(q,{state:next,notes:txt(p.notes??q.notes)});
      const t=get(s,"threads",q.threadId);
      if(!["cancelled","ready"].includes(next))edit(t,{status:next==="handed-off"?"ready":next});
      break;
    }
    case "queue.pause":s.paused=!!p.paused;break;
    case "remove":{
      const k=one(p.kind,["projects","threads","teams","prompts","queue"]);get(s,k,p.id);
      if(k==="projects"&&s.threads.some(t=>t.projectId===p.id))throw Error("Move or remove linked threads first");
      if(k==="threads"&&(s.queue.some(q=>q.threadId===p.id)||s.teams.some(t=>t.threadIds.includes(p.id))))throw Error("Remove linked queue items and team memberships first");
      if(k==="queue"&&!["done","cancelled"].includes(get(s,k,p.id).state))throw Error("Finish or cancel item first");
      s[k]=s[k].filter(x=>x.id!==p.id);break;
    }
    case "legacy.import":{
      const b=p.exportData;
      if(b?.kind!=="pm-project-board"||b.schema!==1||!/^g-p-[a-zA-Z0-9-]{1,128}$/.test(b.projectId)||!b.board||b.board.version!==1)throw Error("Unsupported PM board export");
      const board=b.board, tasks=board.tasks;
      if(!Array.isArray(tasks)||tasks.length>500||!board.threads||typeof board.threads!=="object"||Array.isArray(board.threads)||Object.keys(board.threads).length>1000)throw Error("Invalid PM board");
      const base="https://chatgpt.com/g/"+b.projectId, projectUrl=base+"/project";
      let project=s.projects.find(x=>x.url===projectUrl);
      const notes=[board.mission,board.objective,board.nextAction].filter(Boolean).join("\n\n");
      if(!project){project={id:uid(),updated:now(),name:required(p.name),url:projectUrl,notes:txt(notes),pinned:false};s.projects.push(project);}
      const byChat=new Map(Object.entries(board.threads));
      for(const task of tasks){
        if(!task||typeof task.title!=="string")throw Error("Invalid PM task");
        if(task.chatId&&!byChat.has(task.chatId))byChat.set(task.chatId,{});
      }
      for(const [cid,info] of byChat){
        if(!/^[a-zA-Z0-9-]{1,128}$/.test(cid)||!info||typeof info!=="object")throw Error("Invalid PM conversation");
        const href=base+"/c/"+cid;
        if(s.threads.some(t=>t.url===href))continue;
        const linked=tasks.filter(t=>t.chatId===cid).map(t=>[t.title,t.status,t.priority,t.due,t.milestone?"milestone":"",t.notes].filter(Boolean).join(" · ")).join("\n");
        const status={untriaged:"unknown",working:"working",waiting:"review",blocked:"blocked",done:"done"}[info.status]||"unknown";
        const combined=[info.notes,linked?"Imported PM tasks (notes only):\n"+linked:""].filter(Boolean).join("\n\n");
        add("threads",{name:required(info.label||"PM thread "+cid),url:href,projectId:project.id,mode:"unknown",status,notes:txt(combined),tags:["imported-pm"]});
      }
      const unlinked=tasks.filter(t=>!t.chatId).map(t=>[t.title,t.status,t.priority,t.due,t.notes].filter(Boolean).join(" · ")).join("\n");
      const marker="Imported PM unlinked tasks:\n"+unlinked;
      if(unlinked&&!project.notes.includes(marker))edit(project,{notes:txt([project.notes,marker].filter(Boolean).join("\n\n"))});
      s.paused=true;break;
    }
    case "backup.replace":{
      const incoming=validate(structuredClone(p.state));
      Object.assign(s,incoming);s.paused=true;
      // Restored outstanding handoffs remain outstanding; never dispatch automatically.
      break;
    }
    default:throw Error("Unknown command");
  }
  s.revision=previous.revision+1;return validate(s);
}
export function search(rows,q){const terms=q.trim().toLowerCase().split(/\s+/).filter(Boolean);return rows.filter(r=>{const t=[r.name,r.notes,r.url,...(r.tags||[])].join(" ").toLowerCase();return terms.every(x=>t.includes(x))});}
export function orderedQueue(s){return [...s.queue].sort((a,b)=>b.priority-a.priority||a.created.localeCompare(b.created));}
export function nextReady(s){if(s.paused)return null;const busy=set(s.queue.filter(q=>["handed-off","working","review"].includes(q.state)).map(q=>q.threadId));return orderedQueue(s).find(q=>q.state==="ready"&&!busy.has(q.threadId))||null;}
