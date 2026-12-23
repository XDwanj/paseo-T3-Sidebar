import assert from "node:assert/strict";
import test from "node:test";
import { compareOrganized, moveBefore, moveBy, newGroup, groupSection, parseSection, readGroup, readOrder } from "../client/organization.ts";
const row = (key, createdAt, extras = {}) => ({key, createdAt, workspacePinned:false, order:null, returnedAt:0, shelf:"inbox", ...extras});
test("manual shelf order remains stable until a thread returns or is new", () => {
  const at = Date.parse("2026-12-23T01:00:00Z");
  const stamp = "2026-12-22T01:00:00Z";
  const a = row("a", stamp, {order:{shelf:"inbox", at, rank:0}});
  const b = row("b", stamp, {order:{shelf:"inbox", at, rank:1}});
  assert.deepEqual([b,a].sort(compareOrganized).map(x=>x.key), ["a","b"]);
  assert.deepEqual([a,{...b,returnedAt:at+1}].sort(compareOrganized).map(x=>x.key), ["b","a"]);
  const fresh = row("fresh", new Date(at+5000).toISOString());
  assert.deepEqual([b,fresh,a].sort(compareOrganized).map(x=>x.key), ["fresh","a","b"]);
});
test("unorganized threads retain workspace-pin and creation order", () => {
  assert.equal([row("a","2026-12-23"),row("b","2026-12-22",{workspacePinned:true})].sort(compareOrganized)[0].key,"b");
});
test("reorder moves only the selected thread within the list", () => {
  assert.deepEqual(moveBefore(["a","b","c"],"c","a"),["c","a","b"]);
  assert.deepEqual(moveBefore(["a","b","c"],"a","b",true),["b","a","c"]);
  assert.deepEqual(moveBy(["a","b","c"],"b",1),["a","c","b"]);
  assert.deepEqual(moveBy(["a","b"],"a",-1),["a","b"]);
});
test("group identity survives serialization and separates same-name groups", () => {
  const g = newGroup("  Project / group  ",100);
  assert.equal(g.name,"Project / group");
  assert.deepEqual(parseSection(groupSection("pinned",g)),{section:"pinned",group:g});
  assert.deepEqual(parseSection("inbox"),{section:"inbox",group:null});
  assert.equal(readGroup({id:1,name:"foo"}),null);
  assert.equal(readOrder({shelf:"working",at:0,rank:1},"working"),null);
});
