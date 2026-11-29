import {readFileSync,writeFileSync,mkdirSync} from "node:fs";import assert from "node:assert/strict";
const check=process.argv.includes("--check");mkdirSync("docs/demo",{recursive:true});
for(const name of ["model.js","github.js","project-browser.js","ui.js","styles.css","index.html"]){
  let content=readFileSync("src/"+name,"utf8");
  if(name==="index.html")content=content.replace('src="ui.js"','src="demo-adapter.js"');
  const path="docs/demo/"+name;
  if(check)assert.equal(readFileSync(path,"utf8"),content,"Demo drift: "+name);else writeFileSync(path,content);
}
console.log("Demo UI and domain source synchronized.");
