import * as React from "react";
import { Pressable, TextInput, Text, View } from "react-native";
import { useSettings, useRpc, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { lifecyclePreferences, lifecycleBootstrap } from "../shared/lifecycle-settings";
export function LifecycleSettings({theme}:PluginSurfaceProps) {
  const settings=useSettings(lifecyclePreferences), boot=useRpc(lifecycleBootstrap);
  React.useEffect(()=>{void boot({}).catch(()=>{});},[boot]);
  const [days,setDays]=React.useState("");
  const [presets,setPresets]=React.useState("");
  const [error,setError]=React.useState("");
  React.useEffect(()=>{
    if(settings.status==="ready"){setDays(String(settings.values.autoSettleDays));setPresets(settings.values.snoozePresetMinutes.join(", "));}
  },[settings.status,settings.status==="ready"?settings.revision:null]);
  const colors=theme.colors;
  if(settings.status!=="ready")return <View style={{padding:12}}><Text style={{color:colors.foreground}}>{settings.status==="loading"?"Loading lifecycle settings…":"Could not load lifecycle settings"}</Text></View>;
  async function save(){
    if(settings.status!=="ready")return;
    const parsed=lifecyclePreferences.schema.safeParse({autoSettleDays:Number(days),snoozePresetMinutes:presets.split(",").map(x=>Number(x.trim()))});
    if(!days.trim()||!parsed.success){setError("Enter 0–365 days and 1–8 positive minute presets.");return;}
    setError("");if(!await settings.save(parsed.data,settings.revision))setError("Could not save settings. Reload and try again.");
  }
  const input={minHeight:44,borderWidth:1,borderColor:colors.border,color:colors.foreground,paddingHorizontal:8,borderRadius:6};
  return <View style={{padding:12,gap:12}}>
    <Text style={{color:colors.foreground}}>Automatically settle inactive threads after days (0 to disable)</Text>
    <TextInput accessibilityLabel="Auto settle days" value={days} onChangeText={setDays} keyboardType="numeric" style={input}/>
    <Text style={{color:colors.foreground}}>Snooze duration presets, minutes (comma separated)</Text>
    <TextInput accessibilityLabel="Snooze duration presets" value={presets} onChangeText={setPresets} style={input}/>
    <Pressable disabled={settings.saving} onPress={()=>void save()} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:colors.accent}}>Save</Text></Pressable>
    {!!(error||settings.saveError)&&<Text accessibilityRole="alert" style={{color:colors.statusDanger}}>{error||settings.saveError}</Text>}
    <Text style={{color:colors.foregroundMuted}}>These preferences apply to this plugin host. Opening the sidebar starts the inactivity check for its providing host; other hosts start on their next supported agent event.</Text>
  </View>;
}
