import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { sidebarPreferences } from "../client/sidebar-preferences.ts";
import * as organization from "../client/organization.ts";
import * as lifecycle from "../shared/lifecycle.ts";
import * as snooze from "../client/snooze.ts";
import * as lifecycleSettings from "../shared/lifecycle-settings.ts";

const compiled = ts.transpileModule(
  readFileSync(new URL("../index.client.tsx", import.meta.url), "utf8"),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } },
).outputText;

function renderSidebar(platform, settings, agents = [], operations = [], wholeTree=false) {
  const jsx = (type, props, key) => ({ type, props, key });
  const modules = {
    react: {
      useEffect() {},
      useState: initial => [typeof initial === "function" ? initial() : initial, () => {}],
      useRef: current => ({ current }),
      useMemo: create => create(),
    },
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
    "react-native": new Proxy({
      Platform: { OS: platform }, StyleSheet: { create: value => value },
    }, { get: (target, key) => target[key] ?? key }),
    "@getpaseo/plugin/client": {
      useSettings: definition => {
        return definition === sidebarPreferences ? settings : { status:"ready", values:{autoSettleDays:7,snoozePresetMinutes:[60,180]} };
      },
      useRpc: () => async()=>({started:true}),
      usePaseo: () => ({agents:{ref:ref=>({async setMetadata(patch){operations.push({key:ref.key,patch});const a=agents.find(a=>a.ref.key===ref.key); if(a)Object.assign(a.metadata,patch);}})}}),
      useProjects: () => [{key:"project-a"},{key:"project-b"}],
      useWorkspaces: options => options.groupBy ? [{key:"project-a", items:[{key:"workspace-a"}]},{key:"project-b",items:[{key:"workspace-b"}]}] : [],
      useAgents: options => {
        let found = agents.filter(options.where ?? (()=>true));
        if (options.orderBy) found=found.sort(options.orderBy);
        if (!options.groupBy) return found.map(a=>a.ref);
        return Object.values(found.reduce((acc,a)=>{const key=options.groupBy(a);(acc[key]??={key,items:[]}).items.push(a.ref);return acc},{}));
      },
    },
    "@getpaseo/plugin/client/ui": {},
    "./client/web": {},
    "./client/paseo-logo": {},
    "./client/provider-icons": {},
    "./client/snooze": snooze,
    "./client/organization": organization,
    "./client/organization-ui": {GroupRows:function GroupRows(){},bindThreadDrag(){},bindShelfDrop(){}},
    "./shared/lifecycle": lifecycle,
    "./shared/lifecycle-settings": lifecycleSettings,
    "./client/lifecycle-ui": {LifecycleSettings(){}},
    "./client/sidebar-preferences": { sidebarPreferences },
  };
  const context = { exports: {}, require: name => modules[name] };
  runInNewContext(compiled, context);
  let Inbox;
  context.exports.default({ addSidebarView: ({ Component }) => { Inbox = Component;return ()=>{}; }, addSettingsScreen:()=>()=>{} });
  const tree = Inbox({
    theme: { colors: {} }, layout: { compact: platform !== "web" },
    active: {}, navigation: {},
  });
  function find(node) {
    if (Array.isArray(node)) return node.map(find).find(Boolean);
    if (!node?.props) return;
    if (node.type?.name === "ShelfButton" && node.props.label === "Settled") return node.props;
    return find(node.props.children);
  }
  return wholeTree ? tree : find(tree);
}

test("device settings default to collapsed and preserve either saved boolean", () => {
  assert.equal(sidebarPreferences.scope, "device");
  assert.deepEqual(sidebarPreferences.schema.parse({}), { settledOpen: false, collapsedGroups: {} });
  for (const open of [true, false]) {
    assert.deepEqual(sidebarPreferences.schema.parse(JSON.parse(JSON.stringify({ settledOpen: open }))), { settledOpen: open, collapsedGroups: {} });
  }
  assert.equal(sidebarPreferences.schema.safeParse({ settledOpen: "true" }).success, false);
});

for (const platform of ["web", "ios", "android"]) {
  test(platform + ": first open collapsed, manually expand, reopen expanded, manually collapse, reopen collapsed", async () => {
    let stored = sidebarPreferences.schema.parse({});
    let revision = 0;
    const reads = () => ({
      status: "ready", values: sidebarPreferences.schema.parse(stored), revision: String(revision),
      saving: false,
      async save(values, expected) {
        assert.equal(expected, String(revision));
        stored = sidebarPreferences.schema.parse(values);
        revision++;
        return true;
      },
    });
    let shelf = renderSidebar(platform, reads());
    assert.equal(shelf.open, false);
    shelf.toggle();
    await Promise.resolve();
    shelf = renderSidebar(platform, reads());
    assert.equal(shelf.open, true);
    shelf.toggle();
    await Promise.resolve();
    shelf = renderSidebar(platform, reads());
    assert.equal(shelf.open, false);
    assert.equal(revision, 2);
  });
  test(platform + ": collapsed and disabled while saved choice loads", () => {
    const shelf = renderSidebar(platform, { status: "loading", saving: false });
    assert.equal(shelf.open, false);
    assert.equal(shelf.disabled, true);
  });
}


function allNodes(node, name) {
  if(Array.isArray(node))return node.flatMap(child=>allNodes(child,name));
  if(!node?.props)return [];
  return [...(node.type?.name===name?[node.props]:[]),...allNodes(node.props.children,name)];
}
function fixture(key, workspace, metadata={}, status="idle",createdAt="2026-12-22T00:00:00Z"){
  return {ref:{key,hostId:workspace}, workspace:{key:workspace},title:key,metadata,createdAt,updatedAt:createdAt,status};
}
test("real sidebar partitions pinned chats and groups across hosts while preserving Working/Snoozed/Settled",async()=>{
  const group={id:"shared-group",name:"Together"};
  const agents=[fixture("normal","workspace-a"),fixture("pin","workspace-a",{[organization.pinnedKey]:true}),fixture("a","workspace-a",{[organization.groupKey]:group},"running"),fixture("b","workspace-b",{[organization.groupKey]:group}),fixture("working","workspace-b",{},"running"),fixture("snoozed","workspace-a",{[snooze.snoozeKey]:Date.now()+60000}),fixture("settled","workspace-b",{[lifecycle.settledKey]:true})];
  const ops=[];
  let stored=sidebarPreferences.schema.parse({});
  const read=()=>({status:"ready",values:stored,revision:"1",saving:false,async save(values){stored=sidebarPreferences.schema.parse(values);return true;}});
  let tree=renderSidebar("ios",read(),agents,ops,true);
  let shelves=allNodes(tree,"ShelfButton");
  assert.deepEqual(shelves.map(x=>x.label),["Pinned","Working","Snoozed","Settled"]);
  assert.equal(shelves.find(x=>x.label==="Working").count,1);
  assert.equal(shelves.find(x=>x.label==="Pinned").count,1);
  const groupRows=allNodes(tree,"GroupRows");
  assert.equal(groupRows.length,1);assert.equal(groupRows[0].group.id,group.id);
  assert.deepEqual(Array.from(groupRows[0].chats,ref=>ref.key).sort(),["a","b"]);
  assert.equal(groupRows[0].open,true);
  groupRows[0].toggle();await Promise.resolve();
  tree=renderSidebar("ios",read(),agents,ops,true);
  assert.equal(allNodes(tree,"GroupRows")[0].open,false);
  const ordinary=allNodes(tree,"ThreadRow").find(x=>x.reference.key==="normal");
  await ordinary.arrange.setPinned(true);assert.equal(ops.at(-1).patch[organization.pinnedKey],true);
  tree=renderSidebar("ios",read(),agents,ops,true);
  assert.equal(allNodes(tree,"ShelfButton").find(x=>x.label==="Pinned").count,2);
});
test("dragging into Pinned updates thread metadata and writes chosen order",async()=>{
  const agents=[fixture("normal","workspace-a"),fixture("pin","workspace-b",{[organization.pinnedKey]:true})];
  const operations=[];
  const settings={status:"ready",values:sidebarPreferences.schema.parse({}),saving:false,revision:"1"};
  const tree=renderSidebar("web",settings,agents,operations,true);
  const pin=allNodes(tree,"ThreadRow").find(x=>x.reference.key==="pin");
  pin.arrange.drop("normal",false);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(agents[0].metadata[organization.pinnedKey],true);
  assert.equal(agents[0].metadata[organization.orderKey].rank,0);
  assert.equal(agents[1].metadata[organization.orderKey].rank,1);
});
