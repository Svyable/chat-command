// User-invoked, bounded native UI assistance. No submission, no data harvest.
export async function prepareNativeProject(name){
 if(location.origin!=="https://chatgpt.com"||typeof name!=="string"||!name.trim()||name.length>200)return {state:"unsupported"};
 name=name.trim();
 const visible=e=>e.isConnected&&e.getClientRects().length>0&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none";
 const label=e=>(e.getAttribute("aria-label")||e.textContent||"").trim().replace(/\s+/g," ").toLowerCase();
 const dialogs=()=>[...document.querySelectorAll('[role="dialog"],dialog[open]')].filter(visible);
 if(dialogs().length)return {state:"dialog-already-open"};
 const controls=[...document.querySelectorAll('button,[role="button"]')].filter(e=>visible(e)&&!e.disabled&&e.getAttribute("aria-disabled")!=="true"&&label(e)==="new project");
 if(controls.length!==1)return {state:"new-project-control-not-unique"};
 controls[0].click(); // exactly one, never retry
 for(let i=0;i<30;i++){
  await new Promise(r=>setTimeout(r,100));
  if(location.origin!=="https://chatgpt.com")return {state:"navigation-changed"};
  const ds=dialogs();if(ds.length>1)return {state:"ambiguous-dialog"};
  if(ds.length!==1)continue;
  const dialog=ds[0];
  const headings=[...dialog.querySelectorAll("h1,h2,h3,[role=heading]")].filter(visible);
  const described=(dialog.getAttribute("aria-label")||"").trim().toLowerCase();
  if(!["new project","create project"].includes(described)&&!headings.some(e=>["new project","create project"].includes(label(e))))return {state:"unrecognized-dialog"};
  const fields=[...dialog.querySelectorAll('input:not([type]),input[type="text"],textarea')].filter(e=>visible(e)&&!e.disabled&&!e.readOnly&&["project name","name your project","name your project…","name your project..."].includes((e.getAttribute("aria-label")||e.getAttribute("placeholder")||"").trim().toLowerCase()));
  if(fields.length!==1)return {state:"name-field-not-unique"};
  const field=fields[0];if(field.value.trim())return {state:"existing-draft-preserved"};
  const setter=Object.getOwnPropertyDescriptor(field instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,"value")?.set;
  if(!setter)return {state:"unsupported-field"};
  setter.call(field,name);field.dispatchEvent(new Event("input",{bubbles:true}));field.dispatchEvent(new Event("change",{bubbles:true}));
  await new Promise(r=>setTimeout(r,100));
  if(!field.isConnected||field.value!==name)return {state:"input-unverified"};
  field.focus();return {state:"prepared"};
 }
 return {state:"dialog-not-confirmed"};
}
