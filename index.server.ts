import type { PluginServerContext, PluginHookContext } from "@getpaseo/plugin/server";
import { lifecycleBootstrap, lifecyclePreferences } from "./shared/lifecycle-settings";
import { settledKey, snoozeKey, settledAtKey, snoozedAtKey, returnAtKey, shouldWake, shouldReopen, shouldAutoSettle, isWorking } from "./shared/lifecycle";
type Api = PluginHookContext["paseo"];
export default function contribute(server: PluginServerContext) {
  const preferences = server.registerSettings(lifecyclePreferences);
  let api: Api | null = null, timer: ReturnType<typeof setInterval> | null = null, running = false, stopped = false;
  const locks = new Map<string, Promise<void>>();
  const working = new Set<string>();
  let unsubscribe: (()=>void)|null=null;
  type Kind = "turn" | "permission" | "finish" | "failed" | "return" | "sweep";
  async function mutateNow(p: Api, id: string, kind: Kind, days=0) {
    if (stopped) return;
    try {
      const handle=p.agents.ref(id), result=await handle.refresh();
      const a=result?.agent; if (!a || a.background || a.archivedAt || stopped) return;
      const m=a.metadata??{}, now=Date.now();
      const patch: Record<string,boolean|number|null> = {};
      const wake=kind==="turn"||kind==="permission"||kind==="failed"||shouldWake(a)||shouldReopen(a);
      if(wake) {
        if(m[settledKey]===true){patch[settledKey]=null;patch[settledAtKey]=null;patch[returnAtKey]=now;}
        if(m[snoozeKey]!=null){patch[snoozeKey]=null;patch[snoozedAtKey]=null;patch[returnAtKey]=now;}
      }
      if((kind==="finish"||kind==="failed"||kind==="return")&&!isWorking(a)&&
          m["thread-inbox.pinned"]!==true&&m["thread-inbox.group"]==null&&
          (m[settledKey]!==true||wake)&&(m[snoozeKey]==null||wake))patch[returnAtKey]=now;
      if(kind==="sweep"&&!wake&&shouldAutoSettle(a,now,days)){patch[settledKey]=true;patch[settledAtKey]=now;}
      if(!stopped&&Object.keys(patch).length)await handle.setMetadata(patch);
    }catch(error){console.warn("Thread sidebar lifecycle update failed",id,error instanceof Error?error.message:String(error));}
  }
  function mutate(p:Api,id:string,kind:Kind,days=0) {
    const prior=locks.get(id)??Promise.resolve();
    const op=prior.then(()=>mutateNow(p,id,kind,days));
    locks.set(id,op);
    void op.finally(()=>{if(locks.get(id)===op)locks.delete(id);});
    return op;
  }
  async function tick() {
    if(stopped||running||!api)return;
    running=true;const p=api;
    try{
      const prefs=await preferences.read();const days=prefs.status==="ready"?prefs.values.autoSettleDays:0;
      let cursor:string|undefined; const seen=new Set<string>();
      do {
        const page=await p.agents.list({filter:{includeArchived:false},page:{limit:200,...(cursor?{cursor}:{})}});
        for(const {agent:a} of page.entries) {
          if(stopped)break;
          if(a.background||a.archivedAt)continue;
          observe(p,a);
          if(shouldWake(a)||shouldReopen(a)||shouldAutoSettle(a,Date.now(),days))await mutate(p,a.id,"sweep",days);
        }
        const next=page.pageInfo.nextCursor;
        if(!page.pageInfo.hasMore||!next||seen.has(next))break;
        seen.add(next);cursor=next;
      }while(!stopped);
    }catch(error){console.warn("Thread sidebar lifecycle sweep failed",error instanceof Error?error.message:String(error));}
    finally{running=false;}
  }
  type Agent = NonNullable<Awaited<ReturnType<ReturnType<Api["agents"]["ref"]>["refresh"]>>>["agent"];
  function observe(p:Api,a:Agent){
    if(stopped||a.background||a.archivedAt){working.delete(a.id);return;}
    const wasWorking=working.has(a.id);
    if(isWorking(a))working.add(a.id);else working.delete(a.id);
    if(wasWorking&&!isWorking(a))void mutate(p,a.id,"return");
    if(shouldWake(a)||shouldReopen(a))void mutate(p,a.id,"sweep");
  }
  function start(p:Api) {
    api=p;
    if(timer===null){
      unsubscribe=p.agents.subscribe(update=>{
        if(update.kind==="upsert")observe(p,update.agent);
      });
      timer=setInterval(()=>void tick(),60000);
      void tick();
    }
  }
  server.handle(lifecycleBootstrap,(_input,ctx)=>{start(ctx.paseo);return {started:true};});
  const off=[
    server.addHook("agent.turn.before",async ({agent},ctx)=>{start(ctx.paseo);if(!agent.background){working.add(agent.id);void mutate(ctx.paseo,agent.id,"turn");}}),
    server.addHook("agent.permission.before",async ({agent},ctx)=>{start(ctx.paseo);if(!agent.background)void mutate(ctx.paseo,agent.id,"permission");}),
    server.addHook("agent.turn.after",async ({agent,outcome},ctx)=>{start(ctx.paseo);if(!agent.background)await mutate(ctx.paseo,agent.id,outcome.kind==="failed"?"failed":"finish");}),
    server.addHook("agent.create.after",async (_evt,ctx)=>{start(ctx.paseo);}),
  ];
  return ()=>{stopped=true;if(timer!==null)clearInterval(timer);unsubscribe?.();for(const f of off)f();};
}
