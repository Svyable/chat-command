// Browser metadata and explicitly provided URLs, not ChatGPT DOM or hidden state.
const ID="[a-zA-Z0-9-]{1,128}";
const projectRE=new RegExp("^/g/(g-p-"+ID+")/project/?$");
const threadRE=new RegExp("^/g/(g-p-"+ID+")/c/("+ID+")/?$");
const bareRE=new RegExp("^/c/("+ID+")/?$");
export function classify(value){
 try{const u=new URL(value);if(u.origin!=="https://chatgpt.com"||u.username||u.password)return null;
 const project=projectRE.exec(u.pathname),thread=threadRE.exec(u.pathname),bare=bareRE.exec(u.pathname);
 if(project)return {kind:"project",projectId:project[1],url:u.origin+u.pathname.replace(/\/$/,"")};
 if(thread)return {kind:"thread",projectId:thread[1],conversationId:thread[2],url:u.origin+u.pathname.replace(/\/$/,"")};
 if(bare)return {kind:"thread",projectId:null,conversationId:bare[1],url:u.origin+u.pathname.replace(/\/$/,"")};
 }catch{}return null;
}
export function sameThread(a,b){const x=classify(a),y=classify(b);return !!(x?.kind==="thread"&&y?.kind==="thread"&&x.conversationId===y.conversationId&&(!x.projectId||!y.projectId||x.projectId===y.projectId))}
export function titleOf(value,fallback){const s=typeof value==="string"?value.trim().replace(/\s+[-–|]\s*ChatGPT$/i,"").trim():"";return s&&s!=="ChatGPT"?s.slice(0,200):fallback;}
export function projectRows(projectUrl,tabs=[],history=[]){
 const p=classify(projectUrl);if(p?.kind!=="project")throw Error("Use a native ChatGPT Project overview URL");
 const rows=new Map();
 for(const [source,items] of [["history",history],["tab",tabs]])for(const entry of items){
 const route=classify(entry.url);if(route?.kind!=="thread"||route.projectId!==p.projectId)continue;
 const prior=rows.get(route.conversationId),stamp=source==="history"?entry.lastVisitTime:entry.lastAccessed;
 const visited=Number.isFinite(stamp)&&stamp>0?new Date(stamp).toISOString():"";
 const title=titleOf(entry.title,"Thread "+route.conversationId);
 const name=title.startsWith("Thread ")&&prior?prior.name:title;
 rows.set(route.conversationId,{url:route.url,name,visited:[prior?.visited||"",visited].sort().at(-1),source});
 }return [...rows.values()].sort((a,b)=>b.visited.localeCompare(a.visited)||a.name.localeCompare(b.name));
}
export function parseLinks(text,projectUrl){
 const p=classify(projectUrl);if(p?.kind!=="project")throw Error("Select a native project first");
 if(typeof text!=="string"||text.length>500000)throw Error("Link list too large");
 const rows=[],seen=new Set();
 for(const line of text.split(/\r?\n/)){
 const match=line.match(/https:\/\/chatgpt\.com\/[^\s<>"\]]+/);if(!match)continue;
 const r=classify(match[0]);if(r?.kind!=="thread"||(r.projectId&&r.projectId!==p.projectId)||seen.has(r.conversationId))continue;
 seen.add(r.conversationId);
 const label=line.slice(0,match.index).replace(/[\s\t,|:;-]+$/,"").trim();
 rows.push({url:r.url,name:titleOf(label,"Thread "+r.conversationId),source:"ordered-links",rank:rows.length,visited:""});
 if(rows.length>=1000)break;
 }if(!rows.length)throw Error("No matching conversation URLs. Paste one link per line, most recent first.");return rows;
}
export function recentThreads(threads,projectId,count){
 if(!projectId||!Number.isSafeInteger(count)||count<1||count>1000)throw Error("Choose a project and 1–1,000 threads");
 return threads.filter(t=>t.projectId===projectId&&(Number.isSafeInteger(t.recentRank)||t.visited)).sort((a,b)=>{
 const ar=Number.isSafeInteger(a.recentRank),br=Number.isSafeInteger(b.recentRank);
 if(ar&&br)return a.recentRank-b.recentRank;
 if(ar!==br)return ar?-1:1;
 return (b.visited||"").localeCompare(a.visited||"")||a.name.localeCompare(b.name);
 }).slice(0,count);
}
export function activityFor(threads,tabs){
 return threads.map(t=>{
 const matches=tabs.filter(tab=>sameThread(t.url,tab.url));
 const open=matches.length>0,loaded=matches.some(tab=>!tab.discarded&&tab.status==="complete");
 return {id:t.id,open,loaded,focused:matches.some(tab=>tab.active&&!tab.discarded),loading:matches.some(tab=>!tab.discarded&&tab.status==="loading"),discarded:open&&matches.every(tab=>tab.discarded===true)};
 });
}

export function unassignedCandidates(tabs,threads){
 const rows=new Map();
 for(const tab of tabs){
  const r=classify(tab.url);if(r?.kind!=="thread"||r.projectId||threads.some(t=>sameThread(t.url,r.url)))continue;
  const stamp=Number.isFinite(tab.lastAccessed)&&tab.lastAccessed>0?new Date(tab.lastAccessed).toISOString():"";
  rows.set(r.conversationId,{url:r.url,name:titleOf(tab.title,"Thread "+r.conversationId),visited:stamp,source:"ordered-links"});
 }
 return [...rows.values()].sort((a,b)=>b.visited.localeCompare(a.visited)||a.name.localeCompare(b.name));
}
// Parse only conversation metadata from a user-selected export file. No messages are stored.
// Membership is NOT inferred from an export's arbitrary project-like fields.
export function exportCandidates(data){
 const list=Array.isArray(data)?data:Array.isArray(data?.conversations)?data.conversations:null;
 if(!list)throw Error("Expected a conversation JSON array. Extract conversations.json from your export first.");
 const rows=new Map();
 for(const row of list){
  const id=row?.conversation_id||row?.id;
  if(typeof id!=="string"||!/^[a-zA-Z0-9-]{1,128}$/.test(id))continue;
  const name=typeof row.title==="string"&&row.title.trim()?row.title.trim().slice(0,200):"Thread "+id;
  const seconds=Number(row.update_time??row.create_time);
  const visited=Number.isFinite(seconds)&&seconds>0&&seconds<8640000000000?new Date(seconds*1000).toISOString():"";
  rows.set(id,{url:"https://chatgpt.com/c/"+id,name,visited,source:"ordered-links"});
 }
 if(!rows.size)throw Error("No recognized conversation metadata in this file.");
 return [...rows.values()].sort((a,b)=>b.visited.localeCompare(a.visited)||a.name.localeCompare(b.name));
}
