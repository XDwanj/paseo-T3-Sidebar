import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
export const lifecycleBootstrap = defineRpc({name:"lifecycle-bootstrap",input:z.object({}),output:z.object({started:z.boolean()})});
export const lifecyclePreferences = defineSettings({
  id:"sidebar-lifecycle", scope:"host", version:1,
  schema:z.object({
    autoSettleDays:z.number().int().min(0).max(365).default(7),
    snoozePresetMinutes:z.array(z.number().int().min(1).max(525600)).min(1).max(8).default([60,180]),
  }),
});
