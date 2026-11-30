// Explicit, single-target UI assistance. Never clicks Send, never reads conversation output.
export async function prepareNativeDraft(expectedUrl,instruction){
 const route=value=>{try{const u=new URL(value);if(u.origin!=="https://chatgpt.com")return null;const m=u.pathname.match(/^\/(?:g\/(g-p-[a-zA-Z0-9-]{1,128})\/)?c\/([a-zA-Z0-9-]{1,128})\/?$/);return m?{p:m[1]||"",id:m[2]}:null}catch{return null}};
 const expected=route(expectedUrl),actual=route(location.href);
 if(!expected||!actual||expected.id!==actual.id||(expected.p&&actual.p&&expected.p!==actual.p))return {state:"wrong-conversation"};
 if(typeof instruction!=="string"||!instruction.trim()||instruction.length>20000)return {state:"invalid-instruction"};
 const visible=e=>e.isConnected&&e.getClientRects().length>0&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none";
 // Only exact recognized Chat composer. Work and changed UI safely fall back.
 const candidates=[...document.querySelectorAll('#prompt-textarea')].filter(e=>visible(e)&&!e.disabled&&!e.readOnly&&e.getAttribute("aria-disabled")!=="true"&&(e instanceof HTMLTextAreaElement||e.isContentEditable));
 if(candidates.length!==1)return {state:"composer-not-recognized"};
 const field=candidates[0],isText=field instanceof HTMLTextAreaElement;
 const prior=isText?field.value:field.innerText;
 if(prior.trim())return {state:"existing-draft-preserved"};
 const stop=[...document.querySelectorAll('button[data-testid="stop-button"],button[aria-label="Stop generating"]')].filter(visible);
 if(stop.length)return {state:"generation-control-visible"};
 field.focus();
 if(isText){const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value")?.set;if(!setter)return {state:"unsupported-field"};setter.call(field,instruction);field.dispatchEvent(new Event("input",{bubbles:true}));}
 else{
  // Browser editing command supplies text to contenteditable editor; no direct HTML insertion.
  if(!document.execCommand("insertText",false,instruction))return {state:"editor-insertion-unsupported"};
 }
 await new Promise(r=>setTimeout(r,120));
 const after=route(location.href);if(!after||after.id!==expected.id||(expected.p&&after.p&&expected.p!==after.p))return {state:"navigation-changed"};
 if(!field.isConnected||(isText?field.value:field.innerText).replace(/\r\n/g,"\n")!==instruction.replace(/\r\n/g,"\n"))return {state:"draft-not-verified"};
 return {state:"prepared"};
}
