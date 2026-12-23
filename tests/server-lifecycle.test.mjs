import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as lifecycle from "../shared/lifecycle.ts";
import * as settings from "../shared/lifecycle-settings.ts";

const source = ts.transpileModule(readFileSync(new URL("../index.server.ts", import.meta.url), "utf8"), {
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
}).outputText;
const flush = ()=>new Promise(resolve=>setImmediate(resolve));
function harness(agents,days=7) {
  const hooks=new Map();
  let rpc,tick,observer,cleared=false;
  const map=new Map(agents.map(a=>[a.id,a]));
  const patches=[];
  const api={agents:{
    async list(){return {entries:[...map.values()].map(agent=>({agent})),pageInfo:{hasMore:false}};},
    ref(id){return {async refresh(){return {agent:map.get(id)};},async setMetadata(patch){patches.push({id,patch});
      const agent=map.get(id);for(const [k,v] of Object.entries(patch)){if(v===null)delete agent.metadata[k];else agent.metadata[k]=v;}}};},
    subscribe(callback){observer=callback;return ()=>{observer=null;}},
  }};
  const vm={exports:{},require:name=>name.endsWith("lifecycle-settings")?settings:lifecycle,
    console, setInterval:fn=>{tick=fn;return 1;},clearInterval:()=>{cleared=true;}};
  runInNewContext(source,vm);
  const cleanup=vm.exports.default({
    registerSettings(){return {read:async()=>({status:"ready",values:{autoSettleDays:days}})}},
    handle(_contract,handler){rpc=handler;},
    addHook(name,handler){hooks.set(name,handler);return ()=>hooks.delete(name);},
  });
  return {start:()=>rpc({},{paseo:api}),tick:()=>tick(),emit:a=>observer({kind:"upsert",agent:a}),
    hook:(name,payload)=>hooks.get(name)(payload,{paseo:api}),cleanup,patches,cleared:()=>cleared};
}
const recent=new Date().toISOString(),old=new Date(Date.now()-8*86400000).toISOString();
const agent=(id,metadata={},extra={})=>({id,metadata,status:"idle",background:false,createdAt:recent,updatedAt:recent,...extra});
test("daemon hooks clear settled and snooze while sidebar is closed",async()=>{
  const a=agent("settled",{[lifecycle.settledKey]:true});
  const b=agent("snoozed",{[lifecycle.snoozeKey]:lifecycle.indefiniteSnooze});
  const h=harness([a,b],0);
  await h.hook("agent.turn.before",{agent:a});await flush();
  assert.equal(a.metadata[lifecycle.settledKey],undefined);
  await h.hook("agent.permission.before",{agent:b});await flush();
  assert.equal(b.metadata[lifecycle.snoozeKey],undefined);
  assert.ok(b.metadata[lifecycle.returnAtKey]>0);
  h.cleanup();assert.equal(h.cleared(),true);
});
test("after turn and background-work exit mark a fresh return time",async()=>{
  const a=agent("active",{}, {status:"running"});
  const h=harness([a],0);h.start();await flush();
  a.status="idle";await h.hook("agent.turn.after",{agent:a,outcome:{kind:"completed"}});
  assert.ok(a.metadata[lifecycle.returnAtKey]>0);
  a.backgroundWork={count:1};h.emit(a);await flush();
  a.backgroundWork={count:0};h.emit(a);await flush();
  assert.ok(h.patches.filter(x=>x.id==="active").length>=2);
  h.cleanup();
});
test("daemon sweep settles only eligible old threads and recovers missed messages",async()=>{
  const a=agent("old",{}, {createdAt:old,updatedAt:old});
  const b=agent("pinned",{"thread-inbox.pinned":true},{createdAt:old,updatedAt:old});
  const c=agent("attention",{}, {createdAt:old,updatedAt:old,requiresAttention:true});
  const d=agent("missed",{[lifecycle.settledKey]:true,[lifecycle.settledAtKey]:Date.now()-10000},{lastUserMessageAt:recent});
  const h=harness([a,b,c,d]);h.start();await flush();await flush();
  assert.equal(a.metadata[lifecycle.settledKey],true);
  assert.equal(b.metadata[lifecycle.settledKey],undefined);
  assert.equal(c.metadata[lifecycle.settledKey],undefined);
  assert.equal(d.metadata[lifecycle.settledKey],undefined);
  h.cleanup();
});
