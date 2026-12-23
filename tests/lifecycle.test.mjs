import test from 'node:test';
import assert from 'node:assert/strict';
import {classify,recency,shouldWake,shouldReopen,shouldAutoSettle,settledKey,snoozeKey,snoozedAtKey,settledAtKey,returnAtKey,indefiniteSnooze} from '../shared/lifecycle.ts';
const now=Date.parse('2026-12-23T00:00:00Z');
const old=new Date(now-8*86400000).toISOString();
const a=(fields={})=>({status:'idle',metadata:{},createdAt:old,updatedAt:old,...fields});
test('shelves preserve legacy metadata and handle indefinite/due',()=>{
 assert.equal(classify(a({metadata:{[settledKey]:true}}),now),'settled');
 assert.equal(classify(a({metadata:{[snoozeKey]:indefiniteSnooze}}),now),'snoozed');
 assert.equal(classify(a({metadata:{[snoozeKey]:now}}),now),'due');
 assert.equal(classify(a({status:'running'}),now),'working');
 assert.equal(classify(a({backgroundWork:{count:1}}),now),'working');
 assert.equal(classify(a({}),now),'inbox');
});
test('snooze wakes early for permission or new user message',()=>{
 const metadata={[snoozeKey]:now+1000,[snoozedAtKey]:now-1000};
 assert.equal(shouldWake(a({metadata,attentionReason:'permission'})),true);
 assert.equal(shouldWake(a({metadata,pendingPermissions:[{}]})),true);
 assert.equal(shouldWake(a({metadata,lastUserMessageAt:new Date(now).toISOString()})),true);
 assert.equal(shouldWake(a({metadata,attentionReason:'finished'})),false);
});
test('settled wakes on a message newer than its manual settlement',()=>{
 const metadata={[settledKey]:true,[settledAtKey]:now-1000};
 assert.equal(shouldReopen(a({metadata,lastUserMessageAt:new Date(now).toISOString()})),true);
 assert.equal(shouldReopen(a({metadata,lastUserMessageAt:old})),false);
});
test('only inactive idle unpinned attention-safe threads auto-settle',()=>{
 assert.equal(shouldAutoSettle(a(),now,7),true);assert.equal(shouldAutoSettle(a({metadata:{'thread-inbox.group':{id:'g',name:'Group'}}}),now,7),true);assert.equal(shouldAutoSettle(a(),now,0),false);
 for(const props of [{status:'running'},{requiresAttention:true},{pendingPermissions:[{}]},{attentionReason:'permission'},{background:true},{backgroundWork:{count:1}},{metadata:{'thread-inbox.pinned':true}},{metadata:{[snoozeKey]:now+1000}},{metadata:{[settledKey]:true}}])assert.equal(shouldAutoSettle(a(props),now,7),false);
});
test('finished thread return metadata sorts ahead of untouched old threads',()=>{assert.ok(recency(a({metadata:{[returnAtKey]:now}}))>recency(a()));});
