// Public GitHub data only. Never sends project or conversation data to GitHub.
export function repoName(value){
  if(typeof value!=="string")throw Error("Enter owner/repository");
  let s=value.trim();
  if(s.startsWith("https://github.com/"))s=s.slice(19).replace(/\/$/,"");
  if(!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/.test(s)||s.endsWith("/.")||s.endsWith("/.."))throw Error("Use owner/repository or its GitHub URL");
  return s.toLowerCase();
}
export function pageUrl(value){
  if(!value)return "";
  const u=new URL(value);if(u.protocol!=="https:"||u.username||u.password)throw Error("Use a public HTTPS page URL");
  return u.href;
}
export function validateSnapshot(v,repo){
  if(!v||v.repo!==repo||typeof v.fetchedAt!=="string"||!Number.isFinite(Date.parse(v.fetchedAt)))throw Error("Invalid repository snapshot");
  for(const key of ["issues","pulls","stars","forks"])if(v[key]!==null&&(!Number.isSafeInteger(v[key])||v[key]<0))throw Error("Invalid repository metric");
  for(const key of ["branch","commit","commitTitle","pushedAt","ci","homepage"])if(typeof v[key]!=="string"||v[key].length>500)throw Error("Invalid repository detail");
  if(v.homepage)pageUrl(v.homepage);
  return v;
}
export async function fetchSnapshot(name,fetcher=fetch){
  const repo=repoName(name),base="https://api.github.com",path="/repos/"+repo;
  const request=async p=>{const r=await fetcher(base+p,{headers:{Accept:"application/vnd.github+json"},credentials:"omit",signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error(r.status===403||r.status===429?"GitHub rate limit or permission restriction":"GitHub HTTP "+r.status);return r.json()};
  const info=await request(path);
  if(repoName(info.full_name)!==repo)throw Error("Repository was renamed; update its mapping");
  const search=kind=>request("/search/issues?q="+encodeURIComponent("repo:"+repo+" is:"+kind+" is:open")+"&per_page=1");
  const result=await Promise.allSettled([search("issue"),search("pr"),request(path+"/commits?per_page=1&sha="+encodeURIComponent(info.default_branch)),request(path+"/actions/runs?per_page=1")]);
  const val=i=>result[i].status==="fulfilled"?result[i].value:null;
  const count=x=>x&&!x.incomplete_results&&Number.isSafeInteger(x.total_count)?x.total_count:null;
  const commit=val(2)?.[0],run=val(3)?.workflow_runs?.[0];
  let homepage="";try{homepage=pageUrl(info.homepage||"")}catch{}
  return validateSnapshot({repo,fetchedAt:new Date().toISOString(),issues:count(val(0)),pulls:count(val(1)),stars:info.stargazers_count??null,forks:info.forks_count??null,branch:String(info.default_branch||"").slice(0,500),commit:String(commit?.sha||"").slice(0,40),commitTitle:String(commit?.commit?.message||"").split("\n")[0].slice(0,500),pushedAt:String(info.pushed_at||""),ci:run?String(run.conclusion||run.status||"unknown"):"unavailable",homepage},repo);
}
