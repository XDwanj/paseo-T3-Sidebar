import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
const source=ts.transpileModule(readFileSync(new URL("../client/organization-ui.tsx",import.meta.url),"utf8"),{
 compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}
}).outputText;
function run(platform){
 const ctx={exports:{},require:name=>name==="react-native"?{Platform:{OS:platform},StyleSheet:{create:x=>x}}:{}};
 runInNewContext(source,ctx);return ctx.exports;
}
test("desktop drag MIME transfers only a thread key and calculates before/after",()=>{
 const listeners=new Map(),attributes=new Map(),calls=[];
 const node={getAttribute:k=>attributes.get(k)??null,setAttribute:(k,v)=>attributes.set(k,v),
 removeAttribute:k=>attributes.delete(k),addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k),
 getBoundingClientRect:()=>({top:10,height:80})};
 const api=run("web");const cleanup=api.bindThreadDrag(node,"one",(source,after)=>calls.push({source,after}),true);
 assert.equal(attributes.get("draggable"),"true");
 const data=new Map();const transfer={setData:(k,v)=>data.set(k,v),getData:k=>data.get(k),get types(){return [...data.keys()]}};
 listeners.get("dragstart")({dataTransfer:transfer});
 listeners.get("drop")({dataTransfer:transfer,clientY:70,preventDefault(){},stopPropagation(){}});
 assert.deepEqual(calls,[{source:"one",after:true}]);
 cleanup();assert.equal(listeners.size,0);assert.equal(attributes.has("draggable"),false);
 assert.equal(run("ios").bindThreadDrag(node,"one",()=>{},true),undefined);
});
