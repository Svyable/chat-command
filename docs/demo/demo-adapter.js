import {classify,activityFor} from "./project-browser.js";
import {empty,reduce} from "./model.js";
let state=empty();
const apply=(type,payload)=>{state=reduce(state,{type,payload});return state};
apply("project.save",{name:"Atlas / research platform",url:"https://chatgpt.com/g/g-p-demo/project",notes:"Ship the evidence dashboard and verify the release.",repo:"svyable/chat-command",page:"https://svyable.github.io/chat-command/",pinned:true});
const project=state.projects[0];
for(const [i,name,mode,status] of [[1,"Architecture lead","chat","ready"],[2,"Implementation","work","working"],[3,"Independent QA","chat","ready"],[4,"Release notes","chat","review"],[5,"Evidence audit","chat","idle"]]){
apply("thread.save",{name,url:"https://chatgpt.com/c/demo-"+i,projectId:project.id,mode,status,notes:"Illustrative conversation",tags:["demo"]});
}
apply("project.import-browser",{url:project.url,name:project.name,rows:state.threads.map((t,i)=>({url:t.url,name:t.name,source:"ordered-links",rank:i,visited:""}))});
apply("team.save",{name:"Release team",threadIds:state.threads.map(t=>t.id)});
apply("queue.add",{ids:[state.threads[0].id,state.threads[2].id],text:"Proceed methodically. Review the current repository and complete the next highest-value task.",priority:8,effort:"high"});
const snapshot=repo=>({repo,fetchedAt:new Date().toISOString(),issues:7,pulls:3,stars:42,forks:2,branch:"main",commit:"b87c123",commitTitle:"Improve project HUD",pushedAt:"",ci:"success",homepage:""});
apply("project.github",{id:project.id,snapshot:snapshot(project.repo)});
globalThis.chatCommandDemo=async m=>{try{
let data;
switch(m.type){
case "read":data=state;break;
case "write":if(m.revision!==state.revision)throw Error("Refresh the workspace");data=apply(m.command.type,m.command.payload);break;
case "project-context":data={projectUrl:project.url,name:project.name};break;
case "project-import":{const p=state.projects.find(p=>p.url===m.url);if(!p)apply("project.import-browser",{url:m.url,name:m.name||"Demo project",rows:[]});const current=state.projects.find(p=>p.url===m.url);data={state,found:state.threads.filter(t=>t.projectId===current.id).length,history:!!m.history};break;}
case "unassigned-candidates":data=[{url:"https://chatgpt.com/c/demo-unassigned",name:"Unassigned sample conversation",visited:new Date().toISOString(),source:"ordered-links"}];break;
case "tab-activity":data={observedAt:new Date().toISOString(),rows:activityFor(state.threads,[{url:state.threads[0]?.url,status:"complete",active:true}])};break;
case "prepare-draft":data={state:"prepared"};break;
case "native-project":data={tabId:1,state:"prepared"};break;
case "active":data={name:"Demo conversation",url:"https://chatgpt.com/c/demo-new"};break;
case "open":data={tabId:1};break;
case "open-batch":data=m.ids.map((id,i)=>({id,ok:true,tabId:i+1}));break;
case "github-refresh":{const p=state.projects.find(x=>x.id===m.id);data=apply("project.github",{id:p.id,snapshot:snapshot(p.repo)});break}
case "dashboard":data=true;break;
default:throw Error("Unsupported demo action");
}
return {ok:true,data:structuredClone(data)};
}catch(e){return {ok:false,error:e.message}}};
await import("./ui.js");
