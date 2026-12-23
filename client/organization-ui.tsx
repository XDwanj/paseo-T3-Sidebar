import * as React from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, Modal } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { AgentRef, PluginSidebarViewProps } from "@getpaseo/plugin/client";
import type { Group } from "./organization";

type Props = PluginSidebarViewProps;
type Colors = Props["theme"]["colors"];
export type Arrange = {
  groups: readonly Group[];
  pinned: boolean;
  group: Group | null;
  canMove: boolean;
  setPinned(value: boolean): Promise<boolean>;
  setGroup(value: Group | null): Promise<boolean>;
  createGroup(name: string): Promise<boolean>;
  move(delta: -1 | 1): Promise<boolean>;
  drop(sourceKey: string, after: boolean): void;
  draggable: boolean;
};
const dragMime = "application/x-paseo-thread-inbox";
export function bindThreadDrag(node: HTMLElement | null, key: string, drop: Arrange["drop"], enabled: boolean) {
  if (!enabled || !node?.addEventListener || Platform.OS !== "web") return;
  const original = node.getAttribute("draggable");
  node.setAttribute("draggable", "true");
  const start = (event: DragEvent) => {
    if (!event.dataTransfer) return;
    event.dataTransfer.setData(dragMime, key);
    event.dataTransfer.effectAllowed = "move";
  };
  const over = (event: DragEvent) => {
    if (!event.dataTransfer?.types.includes(dragMime)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  };
  const finish = (event: DragEvent) => {
    const source = event.dataTransfer?.getData(dragMime);
    if (!source) return;
    event.preventDefault(); event.stopPropagation();
    const bounds = node.getBoundingClientRect();
    drop(source, event.clientY > bounds.top + bounds.height / 2);
  };
  node.addEventListener("dragstart", start);
  node.addEventListener("dragover", over);
  node.addEventListener("drop", finish);
  return () => {
    node.removeEventListener("dragstart", start);
    node.removeEventListener("dragover", over);
    node.removeEventListener("drop", finish);
    if (original === null) node.removeAttribute("draggable");
    else node.setAttribute("draggable", original);
  };
}
export function bindShelfDrop(node: HTMLElement | null, drop: (sourceKey: string) => void, enabled: boolean) {
  if (!enabled || !node?.addEventListener || Platform.OS !== "web") return;
  const over = (event: DragEvent) => {
    if (event.dataTransfer?.types.includes(dragMime)) event.preventDefault();
  };
  const finish = (event: DragEvent) => {
    const source = event.dataTransfer?.getData(dragMime);
    if (!source) return;
    event.preventDefault(); event.stopPropagation(); drop(source);
  };
  node.addEventListener("dragover", over); node.addEventListener("drop", finish);
  return () => { node.removeEventListener("dragover", over); node.removeEventListener("drop", finish); };
}
export function GroupRows({ group, chats, open, toggle, manage, renderChat, colors, compact }: {
  group: Group; chats: readonly AgentRef[]; open: boolean; toggle(): void;
  manage(action: "rename" | "ungroup", name?: string): Promise<boolean>;
  renderChat(ref: AgentRef): React.ReactNode; colors: Colors; compact: boolean;
}) {
  const [editing, setEditing] = React.useState(false);
  const [name, setName] = React.useState(group.name);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  async function apply(action: "rename" | "ungroup") {
    if (busy) return;
    setBusy(true); setError("");
    try {
      if (await manage(action, name.trim())) setEditing(false);
      else setError("Could not update all group members. Try again.");
    } finally { setBusy(false); }
  }
  return <View>
    <View style={[styles.heading, compact && { minHeight: 44 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={group.name + ", " + chats.length + " threads"}
        accessibilityState={{expanded:open}} onPress={toggle} style={styles.headingButton}>
        <Icon name="Folder" size={15} color={colors.foregroundMuted} />
        <Text numberOfLines={1} style={[styles.name,{color:colors.foreground}]}>{group.name}</Text>
        <Text style={{color:colors.foregroundMuted,fontSize:12}}>{chats.length}</Text>
        <Icon name={open?"ChevronDown":"ChevronRight"} size={12} color={colors.foregroundMuted}/>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={"Manage group " + group.name}
        onPress={()=>{setName(group.name);setError("");setEditing(true)}} style={styles.more}>
        <Icon name="MoreHorizontal" size={16} color={colors.foregroundMuted}/>
      </Pressable>
    </View>
    {open && <View style={styles.children}>{chats.map(renderChat)}</View>}
    <Modal transparent visible={editing} animationType="fade" onRequestClose={()=>setEditing(false)}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFillObject} onPress={()=>setEditing(false)} accessibilityLabel="Close group menu"/>
        <View style={[styles.menu,{backgroundColor:colors.surface2,borderColor:colors.border}]}>
          <TextInput accessibilityLabel="Group name" value={name} onChangeText={setName} autoCorrect={false}
            maxLength={160} style={[styles.input,{color:colors.foreground,borderColor:colors.border}]}/>
          <Pressable style={styles.action} disabled={busy||!name.trim()} onPress={()=>void apply("rename")}><Text style={{color:colors.foreground}}>Rename group</Text></Pressable>
          <Pressable style={styles.action} disabled={busy} onPress={()=>void apply("ungroup")}><Text style={{color:colors.foreground}}>Ungroup chats</Text></Pressable>
          {!!error&&<Text accessibilityRole="alert" style={{color:colors.statusDanger}}>{error}</Text>}
          <Pressable style={styles.action} onPress={()=>setEditing(false)}><Text style={{color:colors.foregroundMuted}}>Cancel</Text></Pressable>
        </View>
      </View>
    </Modal>
  </View>;
}
const styles = StyleSheet.create({
  heading:{flexDirection:"row",alignItems:"center",minHeight:32,paddingHorizontal:8},
  headingButton:{flex:1,minWidth:0,flexDirection:"row",alignItems:"center",gap:8},
  name:{flex:1,fontSize:13,fontWeight:"500"},
  more:{width:36,height:36,alignItems:"center",justifyContent:"center"},
  children:{paddingLeft:12},
  backdrop:{flex:1,justifyContent:"center",alignItems:"center",backgroundColor:"#0005",padding:12},
  menu:{width:"90%",maxWidth:340,borderWidth:StyleSheet.hairlineWidth,borderRadius:10,padding:12,gap:6},
  input:{borderWidth:1,borderRadius:6,minHeight:40,paddingHorizontal:8},
  action:{minHeight:40,justifyContent:"center",paddingHorizontal:8},
});
