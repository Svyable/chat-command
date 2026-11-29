import {chromium} from "playwright";import assert from "node:assert/strict";import {mkdtemp,rm} from "node:fs/promises";import {tmpdir} from "node:os";import {join,resolve} from "node:path";
const profile=await mkdtemp(join(tmpdir(),"cc-browser-"));const root=resolve(".");
let context;
try{
context=await chromium.launchPersistentContext(profile,{channel:"chromium",headless:true,args:["--disable-extensions-except="+root,"--load-extension="+root]});
let worker=context.serviceWorkers()[0];if(!worker)worker=await context.waitForEvent("serviceworker");
const id=new URL(worker.url()).host;const href="chrome-extension://"+id+"/src/index.html?view=dashboard";
const page=await context.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));await page.goto(href);
await page.getByRole("heading",{name:"Projects",exact:true}).waitFor();
await page.getByRole("button",{name:"+ Project",exact:true}).click();
await page.locator("#edit-name").fill("Fixture project");await page.locator("#edit-url").fill("https://chatgpt.com/g/g-p-fixture/project");await page.getByRole("button",{name:"Save",exact:true}).click();
await page.getByText("Fixture project",{exact:true}).waitFor();
await page.getByRole("navigation").getByRole("button",{name:"Threads",exact:true}).click();
await page.getByRole("button",{name:"+ Thread",exact:true}).click();await page.locator("#edit-name").fill("Fixture chat");await page.locator("#edit-url").fill("https://chatgpt.com/c/fixture");await page.locator("#edit-mode").selectOption("chat");await page.getByRole("button",{name:"Save",exact:true}).click();
await page.getByRole("checkbox",{name:"Select Fixture chat"}).check();await page.getByRole("textbox",{name:"Instruction",exact:true}).fill("Fixture instruction");
page.once("dialog",d=>d.accept());await page.getByRole("button",{name:"Queue instructions",exact:true}).click();
await page.getByRole("heading",{name:"Queue",exact:true}).waitFor();await page.getByText("Fixture instruction",{exact:true}).waitFor();
await page.getByRole("button",{name:"Pause queue",exact:true}).click();await page.getByRole("button",{name:"Resume queue",exact:true}).waitFor();
await page.reload();await page.getByRole("heading",{name:"Projects",exact:true}).waitFor();await page.getByText("Fixture project",{exact:true}).waitFor();await page.getByRole("navigation").getByRole("button",{name:"Queue",exact:true}).click();await page.getByRole("button",{name:"Resume queue",exact:true}).waitFor();assert.deepEqual(errors,[]);
console.log("Chromium extension smoke passed: registry, queue, persistence, pause.");
}finally{await context?.close();await rm(profile,{recursive:true,force:true})}
