import * as React from "react";
import { ActivityIndicator, AppState, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import {
  useAgent, useAgents, useHosts, usePaseo, useProject, useProjects, useRpc, useSettings, useWorkspace, useWorkspaces,
  type AgentRef, type PluginClientContext, type PluginSidebarViewProps, type ProjectRef, type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { Icon, copyText } from "@getpaseo/plugin/client/ui";
import { dockNavigation, openAddProject, openNewChat, closeSidebar, navigateHistory } from "./client/web";
import { paseoLogo } from "./client/paseo-logo";
import { providerIcons } from "./client/provider-icons";
import { localDateTime, parseFutureLocalDateTime, snoozeDeadline, snoozeKey, snoozeState, tomorrowAtNine } from "./client/snooze";

import { sidebarPreferences } from "./client/sidebar-preferences";
import { pinnedKey, groupKey, orderKey, readGroup, newGroup, groupSection, parseSection, compareOrganized, moveBefore, moveBy, type Group, type OrderedShelf } from "./client/organization";
import { bindThreadDrag, bindShelfDrop, GroupRows, type Arrange } from "./client/organization-ui";
import { settledKey, settledAtKey, snoozedAtKey, returnAtKey, indefiniteSnooze, classify, isWorking, returnAt } from "./shared/lifecycle";
import { lifecyclePreferences, lifecycleBootstrap } from "./shared/lifecycle-settings";
import { LifecycleSettings } from "./client/lifecycle-ui";
type Props = PluginSidebarViewProps;
type Colors = Props["theme"]["colors"];
type Shelf = "inbox" | "working" | "settled" | "snoozed" | "pinned";
type Change = (reference: AgentRef, settled: boolean, title: string) => void;
type SetSnooze = (reference: AgentRef, until: number | null, title: string) => Promise<boolean>;

function WorkingTime({ since }: { since: string | null }) {
  const [mounted] = React.useState(Date.now);
  const [now, setNow] = React.useState(Date.now);
  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const start = Date.parse(since ?? "");
  const seconds = Math.max(0, Math.floor((now - (Number.isFinite(start) ? start : mounted)) / 1000));
  const duration = seconds < 60 ? seconds + "s" : Math.floor(seconds / 60) + "m " + seconds % 60 + "s";
  return <View style={s.status}>
    <ActivityIndicator size={13} color="#469fff" />
    <Text style={[s.statusLabel, { color: "#469fff", fontVariant: ["tabular-nums"] }]}>Working {duration}</Text>
  </View>;
}

function ThreadRow({ reference, shelf, pending, change, setSnooze, arrange, presets, view }: {
  reference: AgentRef; shelf: Shelf; pending: boolean; change: Change; setSnooze: SetSnooze; arrange: Arrange; presets: readonly number[]; view: Props;
}) {
  const agent = useAgent(reference);
  if (!agent) return null;
  const failed = agent.status === "error" || agent.attentionReason === "error";
  const done = agent.status === "idle" && agent.attentionReason === "finished";
  return <ThreadCard reference={reference} workspace={agent.workspace} shelf={shelf} pending={pending}
    change={change} setSnooze={setSnooze} arrange={arrange} presets={presets} agentWorking={isWorking(agent)} view={view} until={snoozeDeadline(agent.metadata?.[snoozeKey])} title={agent.title || "Untitled thread"} provider={agent.provider}
    activity={agent.lastActivityAt} failed={failed} done={done} attention={agent.requiresAttention && !done} />;
}

function ThreadCard({ reference, workspace, shelf, pending, change, setSnooze, arrange, presets, agentWorking, view, until, title, provider, activity,
  failed, done, attention }: {
  reference: AgentRef; workspace: WorkspaceRef; shelf: Shelf; pending: boolean; change: Change; setSnooze: SetSnooze; arrange: Arrange; presets: readonly number[]; agentWorking: boolean; view: Props; until: number | null;
  title: string; provider: string; activity: string; failed: boolean; done: boolean; attention: boolean;
}) {
  const item = useWorkspace(workspace);
  const hosts = useHosts();
  const [hover, setHover] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [menuPosition, setMenuPosition] = React.useState({ left: 8, top: 8 });
  const cardRef = React.useRef<any>(null);
  const [menuError, setMenuError] = React.useState("");
  const [menuPage, setMenuPage] = React.useState<"main" | "rename" | "labels" | "archive" | "snooze" | "groups">("main");
  const [editValue, setEditValue] = React.useState("");
  const [menuBusy, setMenuBusy] = React.useState(false);
  const paseo = usePaseo();
  React.useEffect(() => {
    const node = cardRef.current;
    if (Platform.OS !== "web" || !node?.addEventListener) return;
    const openMenu = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      setMenuPosition({
        left: Math.max(8, Math.min(event.clientX, window.innerWidth - 224)),
        top: Math.max(8, Math.min(event.clientY, window.innerHeight - 460)),
      });
      setMenuError("");
      setMenuPage("main");
      setMenuOpen(true);
    };
    node.addEventListener("contextmenu", openMenu);
    return () => node.removeEventListener("contextmenu", openMenu);
  }, [item]);
  React.useEffect(()=>bindThreadDrag(cardRef.current, reference.key, arrange.drop, arrange.draggable && !view.layout.compact),[reference.key,arrange,view.layout.compact]);
  if (!item) return null;
  const { colors } = view.theme;
  const selected = view.active.agent?.key === reference.key;
  const working = agentWorking || shelf === "working";
  const settled = shelf === "settled";
  const snoozed = shelf === "snoozed";
  const due = !settled && until !== null && !snoozed;
  const compact = view.layout.compact || Platform.OS !== "web";
  const card = !settled && !snoozed && (working || done);
  const brand = providerIcons[provider === "claude-code" ? "claude" : provider];
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(activity)) / 60000));
  const age = !Number.isFinite(minutes) ? "" : minutes < 1 ? "now" : minutes < 60 ? minutes + "m" :
    minutes < 1440 ? Math.floor(minutes / 60) + "h" : Math.floor(minutes / 1440) + "d";
  const status = settled ? "Settled" : snoozed ? "Snoozed" : due ? "Reminder due" : failed ? "Failed" : working ? "Working" : done ? "Done" : attention ? "Needs attention" : age;
  const project = item.projectDisplayName;
  const host = hosts.find(entry => entry.serverId === reference.hostId)?.label ?? item.name;
  const action = settled ? "Restore" : snoozed ? "Wake now" : due ? "Dismiss reminder" : "Settle";
  const openMenu = () => { setMenuError(""); setMenuPage("main"); setMenuOpen(true); };
  const organize = async (work: () => Promise<boolean>) => {
    if(menuBusy||pending)return;
    setMenuBusy(true);setMenuError("");
    try{if(await work())setMenuOpen(false);else setMenuError("Could not update thread organization. Try again.");}
    finally{setMenuBusy(false);}
  };
  const saveSnooze = async (value: number | null) => {
    if (menuBusy || pending) return;
    setMenuBusy(true);
    setMenuError("");
    try {
      if (await setSnooze(reference, value, title)) setMenuOpen(false);
      else setMenuError("Could not update the reminder. Try again.");
    } finally { setMenuBusy(false); }
  };
  return <View ref={cardRef} style={[s.card, { backgroundColor: card || selected || hover ? colors.surface2 : colors.surface0 }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={[title, project, provider, status].join(", ")}
      accessibilityState={{ selected }} onPress={() => view.navigation.openAgent(reference)}
      accessibilityActions={compact ? [{ name: "showActions", label: "Show thread actions" }] : undefined}
      onAccessibilityAction={event => { if (event.nativeEvent.actionName === "showActions") openMenu(); }}
      onLongPress={compact ? openMenu : undefined}
      onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
      style={{ paddingHorizontal: 10, paddingVertical: settled && !compact ? 5 : 8, minHeight: compact ? 48 : undefined }}>
      <View style={s.line}>
        {settled || card ? <View style={[s.initials, { backgroundColor: settled ? colors.surface2 : "#38232c" }]}>
          <Text style={{ fontSize: 9, fontWeight: "700", color: settled ? colors.foregroundMuted : "#ff708c" }}>
            {project.slice(0, 2).toUpperCase()}
          </Text>
        </View> : <Icon name="Folder" size={12} color={colors.foregroundMuted} />}
        {settled ? <View style={s.grow}>
          <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: selected ? "600" : "400", color: colors.foreground }}>{title}</Text>
          <Text numberOfLines={1} style={[s.small, { color: colors.foregroundMuted }]}>{project}</Text>
        </View> : <Text numberOfLines={1} style={[s.small, s.grow, { color: colors.foregroundMuted }]}>{project}</Text>}
        <View style={{ marginRight: compact ? 45 : 25 }}>
          {settled ? <Text style={[s.small, { color: colors.foregroundMuted }]}>{age}</Text> :
            snoozed || due ? <Text style={[s.statusLabel, { color: colors.accent }]}>
              {snoozed && until !== null ? (until === indefiniteSnooze ? "Indefinitely" : localDateTime(new Date(until))) : "Reminder due"}
            </Text> : failed ? <Icon name="CircleX" size={14} color={colors.statusDanger} /> :
            working ? <WorkingTime since={item.status === "running" ? item.statusEnteredAt : null} /> :
            done ? <View style={s.status}>
              <Icon name="CircleCheck" size={14} color={colors.statusSuccess} />
              <Text style={[s.statusLabel, { color: colors.statusSuccess }]}>Done</Text>
            </View> :
            attention ? <Icon name="CircleDot" size={12} color={colors.accent} /> :
            <Text style={[s.small, { color: colors.foregroundMuted }]}>{age}</Text>}
        </View>
      </View>
      {!settled && <>
        <Text numberOfLines={1} style={[s.title, { color: colors.foreground, fontWeight: selected || done ? "600" : "400" }]}>{title}</Text>
        <View style={[s.line, { minHeight: 16 }]}>
          {card && <Icon name="Server" size={13} color={colors.foregroundMuted} />}
          <Text numberOfLines={1} style={[s.small, s.grow, { color: colors.foregroundMuted }]}>
            {card ? host : item.branch ? "\u2442  " + item.branch : item.name}
          </Text>
          <View accessibilityRole="image" accessibilityLabel={provider}>
            <Icon icon={brand ?? "Bot"} size={15} color={colors.foregroundMuted} />
          </View>
        </View>
      </>}
    </Pressable>
    <Modal transparent visible={menuOpen} animationType="fade" onRequestClose={() => setMenuOpen(false)}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.menuBackdrop}>
        {compact && <View style={s.menuShade} pointerEvents="none" />}
        <Pressable accessibilityRole="button" accessibilityLabel="Close chat menu" onPress={() => setMenuOpen(false)} style={s.menuDismiss} />
        <View accessibilityViewIsModal style={[s.menu, compact && s.compactMenu, !compact && (menuPage === "snooze" || menuPage === "groups" || menuPage === "main") && s.desktopSnoozeMenu, !compact ? { position: "absolute", left: menuPosition.left, top: menuPosition.top, maxHeight: Math.max(100, Math.min(440, window.innerHeight - menuPosition.top - 12)) } : null, { backgroundColor: colors.surface2, borderColor: colors.border }]}>
          <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
          {menuPage === "main" && <>
            <Pressable accessibilityRole="button" style={s.menuItem} disabled={pending}
              onPress={() => { setMenuOpen(false); change(reference, !settled, title); }}>
              <Text style={{ color: colors.foreground }}>{settled ? "Restore thread" : "Settle thread"}</Text>
            </Pressable>
            {!settled && <>
              <Pressable accessibilityRole="button" style={[s.menuItem, compact && s.touch]} disabled={pending || menuBusy}
                onPress={() => {
                  setEditValue(localDateTime(new Date(Math.max(until === indefiniteSnooze ? 0 : until ?? 0, Date.now() + 60 * 60 * 1000))));
                  setMenuError(""); setMenuPage("snooze");
                }}>
                <Text style={{ color: colors.foreground }}>{until === null ? "Snooze thread" : "Reschedule reminder"}</Text>
              </Pressable>
              {until !== null && <Pressable accessibilityRole="button" style={[s.menuItem, compact && s.touch]}
                disabled={pending || menuBusy} onPress={() => void saveSnooze(null)}>
                <Text style={{ color: colors.foreground }}>{snoozed ? "Wake now" : "Dismiss reminder"}</Text>
              </Pressable>}
            </>}
            <Pressable accessibilityRole="button" style={s.menuItem} disabled={pending||menuBusy}
              onPress={()=>void organize(()=>arrange.setPinned(!arrange.pinned))}>
              <Text style={{color:colors.foreground}}>{arrange.pinned?"Unpin thread":"Pin thread"}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={s.menuItem} onPress={()=>{setEditValue("");setMenuPage("groups");setMenuError("");}}>
              <Text style={{color:colors.foreground}}>{arrange.group?"Move to group…":"Add to group…"}</Text>
            </Pressable>
            {arrange.group && <Pressable accessibilityRole="button" style={s.menuItem} disabled={pending||menuBusy}
              onPress={()=>void organize(()=>arrange.setGroup(null))}><Text style={{color:colors.foreground}}>Remove from group</Text></Pressable>}
            {arrange.canMove && <>
              <Pressable accessibilityRole="button" style={s.menuItem} disabled={pending||menuBusy} onPress={()=>void organize(()=>arrange.move(-1))}>
                <Text style={{color:colors.foreground}}>Move up</Text></Pressable>
              <Pressable accessibilityRole="button" style={s.menuItem} disabled={pending||menuBusy} onPress={()=>void organize(()=>arrange.move(1))}>
                <Text style={{color:colors.foreground}}>Move down</Text></Pressable>
            </>}
            <Pressable accessibilityRole="button" style={s.menuItem} disabled={menuBusy} onPress={async () => {
              setMenuBusy(true); setMenuError("");
              try { await copyText(item.directory); setMenuOpen(false); }
              catch (cause) { setMenuError(cause instanceof Error ? cause.message : String(cause)); }
              finally { setMenuBusy(false); }
            }}><Text style={{ color: colors.foreground }}>Copy path</Text></Pressable>
            <Pressable accessibilityRole="button" style={s.menuItem} onPress={() => {
              setEditValue(item.title ?? item.name); setMenuError(""); setMenuPage("rename");
            }}><Text style={{ color: colors.foreground }}>Rename workspace</Text></Pressable>
            <Pressable accessibilityRole="button" style={s.menuItem} disabled={menuBusy} onPress={async () => {
              setMenuBusy(true); setMenuError("");
              try { await paseo.workspaces.ref(workspace).setPinned(!item.pinnedAt); setMenuOpen(false); }
              catch (cause) { setMenuError(cause instanceof Error ? cause.message : String(cause)); }
              finally { setMenuBusy(false); }
            }}><Text style={{ color: colors.foreground }}>{item.pinnedAt ? "Unpin workspace" : "Pin workspace"}</Text></Pressable>
            <Pressable accessibilityRole="button" style={s.menuItem} onPress={() => {
              setEditValue(""); setMenuError(""); setMenuPage("labels");
            }}><Text style={{ color: colors.foreground }}>Labels</Text></Pressable>
            <Pressable accessibilityRole="button" style={s.menuItem} onPress={() => {
              setMenuError(""); setMenuPage("archive");
            }}><Text style={{ color: colors.foreground }}>Archive workspace</Text></Pressable>
          </>}
          {menuPage === "groups" && <>
            <Text style={[s.menuHeading,{color:colors.foregroundMuted}]}>Choose a group</Text>
            {arrange.groups.filter(g=>g.id!==arrange.group?.id).map(g=><Pressable key={g.id}
              accessibilityRole="button" disabled={menuBusy||pending} style={[s.menuItem,compact&&s.touch]}
              onPress={()=>void organize(()=>arrange.setGroup(g))}><Text style={{color:colors.foreground}}>{g.name}</Text></Pressable>)}
            <TextInput accessibilityLabel="New group name" placeholder="New group name" maxLength={160}
              value={editValue} onChangeText={setEditValue} style={[s.menuInput,{color:colors.foreground,borderColor:colors.border}]}/>
            <Pressable accessibilityRole="button" style={s.menuItem} disabled={menuBusy||!editValue.trim()}
              onPress={()=>void organize(()=>arrange.createGroup(editValue))}><Text style={{color:colors.foreground}}>Create group</Text></Pressable>
          </>}
          {menuPage === "snooze" && <>
            <Text style={[s.menuHeading, { color: colors.foregroundMuted }]}>Remind me</Text>
            {presets.map((minutes,index)=>
              <Pressable key={minutes+":"+index} accessibilityRole="button" style={[s.menuItem, compact && s.touch]}
                disabled={menuBusy || pending} onPress={()=>void saveSnooze(Date.now()+minutes*60000)}>
                <Text style={{color:colors.foreground}}>In {minutes%60===0 ? minutes/60+"h" : minutes+"m"}</Text>
              </Pressable>)}
            <Pressable accessibilityRole="button" style={[s.menuItem,compact&&s.touch]} disabled={menuBusy||pending}
              onPress={()=>void saveSnooze(tomorrowAtNine(Date.now()))}><Text style={{color:colors.foreground}}>Tomorrow at 9:00</Text></Pressable>
            <Pressable accessibilityRole="button" style={[s.menuItem,compact&&s.touch]} disabled={menuBusy||pending}
              onPress={()=>void saveSnooze(indefiniteSnooze)}><Text style={{color:colors.foreground}}>Indefinitely</Text></Pressable>
            <Text style={[s.message, { color: colors.foregroundMuted }]}>Custom date and time (local)</Text>
            <TextInput accessibilityLabel="Reminder date and time" placeholder="YYYY-MM-DD HH:mm"
              placeholderTextColor={colors.foregroundMuted} value={editValue} onChangeText={setEditValue}
              autoCorrect={false} autoCapitalize="none" style={[s.menuInput, { color: colors.foreground, borderColor: colors.border }]} />
            <Pressable accessibilityRole="button" style={[s.menuItem, compact && s.touch]} disabled={menuBusy || pending}
              onPress={() => {
                const value = parseFutureLocalDateTime(editValue, Date.now());
                if (value === null) { setMenuError("Enter a future time as YYYY-MM-DD HH:mm."); return; }
                void saveSnooze(value);
              }}><Text style={{ color: colors.foreground }}>Save reminder</Text></Pressable>
          </>}
          {menuPage === "rename" && <>
            <Text style={[s.message, { color: colors.foregroundMuted }]}>Workspace name</Text>
            <TextInput accessibilityLabel="Workspace name" value={editValue} onChangeText={setEditValue}
              autoFocus style={[s.menuInput, { color: colors.foreground, borderColor: colors.border }]} />
            <Pressable accessibilityRole="button" accessibilityLabel="Save workspace name" style={s.menuItem}
              disabled={menuBusy || !editValue.trim()} onPress={async () => {
                setMenuBusy(true); setMenuError("");
                try { await paseo.workspaces.ref(workspace).setTitle(editValue.trim()); setMenuOpen(false); }
                catch (cause) { setMenuError(cause instanceof Error ? cause.message : String(cause)); }
                finally { setMenuBusy(false); }
              }}><Text style={{ color: colors.foreground }}>Save</Text></Pressable>
          </>}
          {menuPage === "labels" && <>
            <Text style={[s.message, { color: colors.foregroundMuted }]}>Current workspace labels</Text>
            {item.labels.map(label => <Pressable key={label} accessibilityRole="button" style={s.menuItem}
              disabled={menuBusy} onPress={async () => {
                setMenuBusy(true); setMenuError("");
                try { await paseo.workspaces.ref(workspace).setLabel(label, { assigned: false }); }
                catch (cause) { setMenuError(cause instanceof Error ? cause.message : String(cause)); }
                finally { setMenuBusy(false); }
              }}><Text style={{ color: colors.foreground }}>Remove {label}</Text></Pressable>)}
            <TextInput accessibilityLabel="New label" placeholder="Add label" placeholderTextColor={colors.foregroundMuted}
              value={editValue} onChangeText={setEditValue} style={[s.menuInput, { color: colors.foreground, borderColor: colors.border }]} />
            <Pressable accessibilityRole="button" style={s.menuItem} disabled={menuBusy || !editValue.trim()} onPress={async () => {
              setMenuBusy(true); setMenuError("");
              try { await paseo.workspaces.ref(workspace).setLabel(editValue.trim(), { assigned: true }); setEditValue(""); }
              catch (cause) { setMenuError(cause instanceof Error ? cause.message : String(cause)); }
              finally { setMenuBusy(false); }
            }}><Text style={{ color: colors.foreground }}>Add label</Text></Pressable>
          </>}
          {menuPage === "archive" && <>
            <Text style={[s.message, { color: colors.foreground }]}>Archive this workspace and its chats?</Text>
            <Pressable accessibilityRole="button" style={s.menuItem} disabled={menuBusy} onPress={async () => {
              setMenuBusy(true); setMenuError("");
              try { await paseo.workspaces.ref(workspace).archive(); setMenuOpen(false); }
              catch (cause) { setMenuError(cause instanceof Error ? cause.message : String(cause)); }
              finally { setMenuBusy(false); }
            }}><Text style={{ color: colors.statusDanger }}>Archive workspace</Text></Pressable>
          </>}
          {!!menuError && <Text accessibilityRole="alert" style={[s.message, { color: colors.statusDanger }]}>{menuError}</Text>}
          <Pressable accessibilityRole="button" style={s.menuItem} onPress={() => setMenuOpen(false)}>
            <Text style={{ color: colors.foregroundMuted }}>Cancel</Text>
          </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
    <Pressable accessibilityRole="button" accessibilityLabel={action + " " + title}
      onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
      disabled={pending} onPress={() => {
        if (snoozed || due) void setSnooze(reference, null, title);
        else change(reference, !settled, title);
      }}
      style={[s.action, compact && s.touchAction, { opacity: pending ? 0.45 : 1 }]}>
      <Icon name={settled || snoozed ? "Undo2" : "Check"} size={14} color={colors.foregroundMuted} />
    </Pressable>
  </View>;
}

function ProjectChoice({ project, selected, colors, pick }: {
  project: ProjectRef; selected: boolean; colors: Colors; pick: (name: string) => void;
}) {
  const item = useProject(project);
  if (!item) return null;
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }}
    onPress={() => pick(item.displayName)} style={[s.projectRow, Platform.OS !== "web" && s.touch, selected && { backgroundColor: colors.surface2 }]}>
    <Icon name={selected ? "FolderCheck" : "Folder"} size={15} color={colors.foregroundMuted} />
    <Text numberOfLines={1} style={[s.projectLabel, { color: colors.foreground }]}>{item.displayName}</Text>
  </Pressable>;
}

function SettledProject({ project, chats, renderChat, colors, searching }: {
  project: ProjectRef;
  chats: readonly AgentRef[];
  renderChat: (reference: AgentRef) => React.ReactNode;
  colors: Colors;
  searching: boolean;
}) {
  const item = useProject(project);
  const [expanded, setExpanded] = React.useState<boolean | null>(null);
  const open = expanded ?? chats.length > 0;
  if (!item) return null;
  return <View>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
      accessibilityLabel={item.displayName + ", " + chats.length + " settled chats"}
      onPress={() => setExpanded(!open)} style={[s.projectRow, Platform.OS !== "web" && s.touch]}>
      <Icon name="Folder" size={14} color={colors.foregroundMuted} />
      <Text numberOfLines={1} style={[s.projectLabel, { color: colors.foreground }]}>{item.displayName}</Text>
      <Text style={[s.small, { color: colors.foregroundMuted }]}>{chats.length}</Text>
      <Icon name={open ? "ChevronDown" : "ChevronRight"} size={12} color={colors.foregroundMuted} />
    </Pressable>
    {open && <View style={s.settledProjectChats}>
      {chats.length > 0 ? chats.map(renderChat) :
        <Text style={[s.message, { color: colors.foregroundMuted }]}>
          {searching ? "No matching settled chats" : "No settled chats yet"}
        </Text>}
    </View>}
  </View>;
}

function ShelfButton({ label, count, open, toggle, view, disabled }: {
  label: string; count: number; open: boolean; toggle: () => void; view: Props; disabled?: boolean;
}) {
  const { colors } = view.theme;
  return <Pressable accessibilityRole="button" accessibilityLabel={label + ", " + count}
    accessibilityState={{ expanded: open, disabled }} disabled={disabled} onPress={toggle}
    style={[s.toggle, { minHeight: view.layout.compact ? 44 : 36, borderColor: colors.border }]}>
    <Text style={[s.label, s.grow, { color: colors.foregroundMuted }]}>{label}</Text>
    <Text style={[s.label, { color: colors.foregroundMuted }]}>{count}</Text>
    <Icon name={open ? "ChevronDown" : "ChevronRight"} size={12} color={colors.foregroundMuted} />
  </Pressable>;
}

function Inbox(view: Props) {
  const { colors } = view.theme;
  const compact = view.layout.compact || Platform.OS !== "web";
  React.useEffect(() => { if (!compact) return dockNavigation(); }, [compact]);
  const paseo = usePaseo();
  const [scope, setScope] = React.useState<{ key: string; name: string } | null>(null);
  const [search, setSearch] = React.useState("");
  const [searchFocused, setSearchFocused] = React.useState(false);
  const [picker, setPicker] = React.useState(false);
  const [projectSearch, setProjectSearch] = React.useState("");
  const [workingOpen, setWorkingOpen] = React.useState(true);
  const settledSettings = useSettings(sidebarPreferences);
  const settledOpen = settledSettings.status === "ready" && settledSettings.values.settledOpen;
  const settledSavePending = React.useRef(false);
  const [settledError, setSettledError] = React.useState("");
  const toggleSettled = async () => {
    if (settledSettings.status !== "ready") {
      await settledSettings.reload();
      return;
    }
    if (settledSettings.saving || settledSavePending.current) return;
    settledSavePending.current = true;
    setSettledError("");
    try {
      const saved = await settledSettings.save({ ...settledSettings.values, settledOpen: !settledOpen }, settledSettings.revision);
      if (!saved) {
        setSettledError("Could not save Settled state. Try again.");
        await settledSettings.reload();
      }
    } finally {
      settledSavePending.current = false;
    }
  };
  const lifecycleSettings=useSettings(lifecyclePreferences);
  const presets=lifecycleSettings.status==="ready"?lifecycleSettings.values.snoozePresetMinutes:[60,180];
  const boot=useRpc(lifecycleBootstrap);
  React.useEffect(()=>{void boot({}).catch(()=>{});},[boot]);
  const [snoozedOpen, setSnoozedOpen] = React.useState(false);
  const [now, setNow] = React.useState(Date.now);
  const [snoozePending, setSnoozePending] = React.useState<ReadonlySet<string>>(new Set());
  const [error, setError] = React.useState("");
  const [pending, setPending] = React.useState<ReadonlyMap<string, boolean>>(new Map());
  const locks = React.useRef(new Set<string>());
  const query = search.trim().toLowerCase();
  const projectQuery = projectSearch.trim().toLowerCase();
  const projects = useProjects({ orderBy: "displayName" });
  const matchingProjects = useProjects({
    orderBy: "displayName", where: project => project.displayName.toLowerCase().includes(projectQuery),
  });
  const selectedProject = projects.find(project => project.key === scope?.key);
  const pinnedWorkspaces = useWorkspaces({ where: item => item.pinnedAt !== null });
  const pinnedKeys = React.useMemo(() => new Set(pinnedWorkspaces.map(item => item.key)), [pinnedWorkspaces]);
  const workspaceGroups = useWorkspaces({ groupBy: item => item.project.key });
  const projectByWorkspace = React.useMemo(() => {
    const lookup = new Map<string, string>();
    for (const group of workspaceGroups) {
      for (const workspace of group.items) lookup.set(workspace.key, group.key);
    }
    return lookup;
  }, [workspaceGroups]);
  const isSettled = (key: string, stored: unknown) => pending.get(key) ?? (stored === true);
  const sectionOf = (agent: Parameters<typeof classify>[0] & {ref:AgentRef;workspace:WorkspaceRef}) => {
    if (isSettled(agent.ref.key, agent.metadata?.[settledKey])) return "settled";
    // An optimistic manual restore must not be classified against the old stored flag.
    const base=classify({...agent,metadata:{...agent.metadata,[settledKey]:false}},now);
    if(base==="snoozed"||base==="due")return base;
    if(agent.metadata?.[pinnedKey]===true)return "pinned";
    if(readGroup(agent.metadata?.[groupKey]))return "inbox";
    return base;
  };
  const shelves = useAgents({
    where: agent => !agent.background
      && (!query || (agent.title || "Untitled thread").toLowerCase().includes(query))
      && (isSettled(agent.ref.key, agent.metadata?.[settledKey]) ||
        (projectByWorkspace.has(agent.workspace.key) &&
          (!selectedProject || projectByWorkspace.get(agent.workspace.key) === selectedProject.key))),
    orderBy: (left, right) => compareOrganized(
      {key:left.ref.key,createdAt:left.createdAt,workspacePinned:pinnedKeys.has(left.workspace.key),order:left.metadata?.[orderKey],returnedAt:returnAt(left),shelf:sectionOf(left)},
      {key:right.ref.key,createdAt:right.createdAt,workspacePinned:pinnedKeys.has(right.workspace.key),order:right.metadata?.[orderKey],returnedAt:returnAt(right),shelf:sectionOf(right)}),
    groupBy: agent => {
      const section=sectionOf(agent);
      const group=readGroup(agent.metadata?.[groupKey]);
      if(section==="settled"&&!group) return "settled:"+ (projectByWorkspace.get(agent.workspace.key)??"");
      return groupSection(section,group);
    },
  });
  const allGroups=useAgents({
    where:agent=>!agent.background&&readGroup(agent.metadata?.[groupKey])!==null,
    groupBy:agent=>groupSection("group",readGroup(agent.metadata?.[groupKey])),
  });
  const allRefs=useAgents({where:agent=>!agent.background});
  const pinnedRefs=useAgents({where:agent=>!agent.background&&agent.metadata?.[pinnedKey]===true});
  const groupById=new Map<string,{group:Group;members:AgentRef[]}>();
  for(const record of allGroups){
    const group=parseSection(record.key).group;if(!group)continue;
    const old=groupById.get(group.id);
    if(old)old.members.push(...record.items);else groupById.set(group.id,{group,members:[...record.items]});
  }
  const groups=[...groupById.values()].map(entry=>entry.group).sort((a,b)=>a.name.localeCompare(b.name));
  const groupFor=(key:string)=>[...groupById.values()].find(g=>g.members.some(ref=>ref.key===key))?.group??null;
  const pinnedSet=new Set(pinnedRefs.map(ref=>ref.key));

  const scheduled = useAgents({
    where: agent => !agent.background && agent.metadata?.[settledKey] !== true &&
      snoozeState(agent.metadata?.[snoozeKey], now) === "snoozed" && agent.metadata?.[snoozeKey] !== indefiniteSnooze,
    groupBy: agent => String(agent.metadata?.[snoozeKey]),
  });
  const nextWake = scheduled.reduce((next, group) => Math.min(next, Number(group.key)), Infinity);
  React.useEffect(() => {
    if (!Number.isFinite(nextWake)) return;
    const delay = Math.min(2147483647, Math.max(0, nextWake - Date.now()));
    const timeout = setTimeout(() => setNow(Date.now()), delay);
    return () => clearTimeout(timeout);
  }, [nextWake, now]);
  React.useEffect(() => {
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") setNow(Date.now());
    });
    return () => listener.remove();
  }, []);

  function closePicker() {
    setPicker(false);
    setProjectSearch("");
  }

  const change: Change = async (agent, settled, title) => {
    if (locks.current.has(agent.key)) return;
    locks.current.add(agent.key);
    setPending(previous => new Map(previous).set(agent.key, settled));
    setError("");
    try {
      await paseo.agents.ref(agent).setMetadata(settled ? { [settledKey]: true, [settledAtKey]:Date.now(), [snoozeKey]: null,[snoozedAtKey]:null,[pinnedKey]:null } : { [settledKey]: null,[settledAtKey]:null,[returnAtKey]:Date.now() });
    } catch (cause) {
      setError("Could not " + (settled ? "settle " : "restore ") + title + ". " +
        (cause instanceof Error ? cause.message : String(cause)));
    } finally {
      locks.current.delete(agent.key);
      setPending(previous => {
        const next = new Map(previous);
        next.delete(agent.key);
        return next;
      });
    }
  };

  const setSnooze: SetSnooze = async (agent, until, title) => {
    if (locks.current.has(agent.key)) return false;
    locks.current.add(agent.key);
    setSnoozePending(old => new Set(old).add(agent.key));
    setError("");
    try {
      await paseo.agents.ref(agent).setMetadata({ [snoozeKey]: until,[snoozedAtKey]:until===null?null:Date.now(),...(until===null?{[returnAtKey]:Date.now()}:{} ) });
      setNow(Date.now());
      if (until !== null) setSnoozedOpen(true);
      return true;
    } catch (cause) {
      setError("Could not update reminder for " + title + ". " +
        (cause instanceof Error ? cause.message : String(cause)));
      return false;
    } finally {
      locks.current.delete(agent.key);
      setSnoozePending(old => { const next = new Set(old); next.delete(agent.key); return next; });
    }
  };

  const sections=(section:string)=>shelves.filter(group=>parseSection(group.key).section===section);
  const sectionItems=(section:string)=>sections(section).flatMap(group=>group.items);
  const workingCount=sectionItems("working").length+sectionItems("due").length;
  const dueCount=sectionItems("due").length;
  const snoozedCount=sectionItems("snoozed").length;
  const pinnedCount=sectionItems("pinned").length;
  const settledGroups=shelves.filter(group=>group.key.startsWith("settled:"));
  const settledCount=settledGroups.reduce((total,group)=>total+group.items.length,0)+sectionItems("settled").length;
  const chatsByProject = new Map(settledGroups.map(group => [group.key.slice("settled:".length), group.items]));
  const projectKeys = new Set(projects.map(project => project.key));
  const otherSettledChats = settledGroups.flatMap(group =>
    projectKeys.has(group.key.slice("settled:".length)) ? [] : group.items);
  const [pinnedOpen,setPinnedOpen]=React.useState(true);
  const [arranging,setArranging]=React.useState(false);
  const arrangeLock=React.useRef(false);
  const organize=async (work:()=>Promise<void>)=>{
    if(arrangeLock.current)return false;
    arrangeLock.current=true;setArranging(true);setError("");
    try{await work();return true;}
    catch(cause){setError("Could not update thread organization. "+(cause instanceof Error?cause.message:String(cause)));return false;}
    finally{arrangeLock.current=false;setArranging(false);}
  };
  function setThreadGroup(ref:AgentRef,group:Group|null){return organize(()=>paseo.agents.ref(ref).setMetadata({[groupKey]:group}));}
  function setThreadPin(ref:AgentRef,pinned:boolean){return organize(()=>paseo.agents.ref(ref).setMetadata({[pinnedKey]:pinned||null,[orderKey]:null,...(pinned?{[settledKey]:null,[settledAtKey]:null}: {})}));}
  async function writeBatch<T>(items:readonly T[],write:(item:T,index:number)=>Promise<unknown>){
    const failures:unknown[]=[];
    for(let offset=0;offset<items.length;offset+=8){
      const results=await Promise.allSettled(items.slice(offset,offset+8).map((item,index)=>write(item,index+offset)));
      for(const result of results)if(result.status==="rejected")failures.push(result.reason);
    }
    if(failures.length)throw new Error(failures.length+" thread updates failed. Retry with all hosts connected.");
  }
  function manageGroup(group:Group,action:"rename"|"ungroup",name?:string){
    const entry=groupById.get(group.id);if(!entry)return Promise.resolve(false);
    if(action==="rename"&&(!name?.trim()||name.length>160))return Promise.resolve(false);
    return organize(async()=>{await writeBatch(entry.members,ref=>paseo.agents.ref(ref).setMetadata({[groupKey]:action==="ungroup"?null:{id:group.id,name:name!.trim()}}));});
  }
  // Arrange only in the unfiltered list, avoiding changes to hidden rows.
  const reorderEnabled=!query&&!selectedProject;
  const arrangedItems=(section:OrderedShelf)=>sections(section).slice().sort((a,b)=>Number(!!parseSection(b.key).group)-Number(!!parseSection(a.key).group)).flatMap(g=>g.items);
  async function persistOrder(refs:readonly AgentRef[],shelf:OrderedShelf){
    const at=Date.now();
    await writeBatch(refs,(ref,rank)=>paseo.agents.ref(ref).setMetadata({[orderKey]:{shelf,at,rank}}));
  }
  const moveWithin=(ref:AgentRef,shelf:OrderedShelf,offset:-1|1)=>{
    const group=groupFor(ref.key);
    const peers=arrangedItems(shelf).filter(row=>groupFor(row.key)?.id===group?.id);
    const before=peers.map(row=>row.key),after=moveBy(before,ref.key,offset);
    if(after.every((key,i)=>key===before[i]))return Promise.resolve(true);
    const byKey=new Map(peers.map(row=>[row.key,row]));
    const all=arrangedItems(shelf);let i=0;
    const ordered=all.map(row=>groupFor(row.key)?.id===group?.id?byKey.get(after[i++])!:row);
    return organize(()=>persistOrder(ordered,shelf));
  };
  const dropInto=(sourceKey:string,shelf:OrderedShelf,target?:AgentRef,after=false)=>{
    if(!reorderEnabled||sourceKey===target?.key)return;
    const source=allRefs.find(ref=>ref.key===sourceKey);if(!source)return;
    const rows=arrangedItems(shelf).filter(ref=>ref.key!==sourceKey);
    const sourceIsInShelf=arrangedItems(shelf).some(ref=>ref.key===sourceKey);
    const group=target?groupFor(target.key):groupFor(sourceKey);
    const targetIndex=target?rows.findIndex(ref=>ref.key===target.key):-1;
    rows.splice(targetIndex>=0?targetIndex+Number(after):0,0,source);
    void organize(async()=>{
      const patch:Record<string, boolean | number | string | null | Group>={[pinnedKey]:shelf==="pinned"?true:null,[groupKey]:group};
      if(!sourceIsInShelf){patch[settledKey]=null;patch[settledAtKey]=null;patch[snoozeKey]=null;patch[snoozedAtKey]=null;}
      await paseo.agents.ref(source).setMetadata(patch);
      await persistOrder(rows,shelf);
    });
  };
  const inboxDropRef=React.useRef<any>(null), pinnedDropRef=React.useRef<any>(null), settledDropRef=React.useRef<any>(null);
  React.useEffect(()=>bindShelfDrop(inboxDropRef.current,key=>dropInto(key,"inbox"),reorderEnabled&&!compact),[reorderEnabled,compact,shelves]);
  React.useEffect(()=>bindShelfDrop(pinnedDropRef.current,key=>dropInto(key,"pinned"),reorderEnabled&&!compact),[reorderEnabled,compact,shelves]);
  React.useEffect(()=>bindShelfDrop(settledDropRef.current,key=>{
    const source=allRefs.find(ref=>ref.key===key);if(source)change(source,true,"thread");
  },reorderEnabled&&!compact),[reorderEnabled,compact,shelves]);
  const renderChat = (reference:AgentRef,shelf:Shelf) => {
    const canMove=reorderEnabled&&(shelf==="inbox"||shelf==="pinned");
    const arrange:Arrange={groups,pinned:pinnedSet.has(reference.key),group:groupFor(reference.key),canMove,
      setPinned:value=>setThreadPin(reference,value),setGroup:value=>setThreadGroup(reference,value),
      createGroup:name=>{const group=newGroup(name);return group?setThreadGroup(reference,group):Promise.resolve(false);},
      move:delta=>canMove?moveWithin(reference,shelf as OrderedShelf,delta):Promise.resolve(false),
      drop:(source,after)=>{if(canMove)dropInto(source,shelf as OrderedShelf,reference,after);},draggable:reorderEnabled};
    return <ThreadRow key={reference.key} reference={reference} shelf={shelf}
      pending={pending.has(reference.key)||snoozePending.has(reference.key)||arranging} change={change} setSnooze={setSnooze} arrange={arrange} presets={presets} view={view}/>;
  };
  function groupOpen(section:string,group:Group){
    const state=settledSettings.status==="ready"?settledSettings.values.collapsedGroups[group.id+":"+section]:undefined;
    return state===undefined?section!=="snoozed"&&section!=="settled":!state;
  }
  function toggleGroup(section:string,group:Group) {
    if(settledSettings.status!=="ready"||settledSettings.saving||settledSavePending.current)return;
    settledSavePending.current=true;
    void settledSettings.save({...settledSettings.values,collapsedGroups:{...settledSettings.values.collapsedGroups,[group.id+":"+section]:groupOpen(section,group)}},settledSettings.revision)
      .then(saved=>{if(!saved){setSettledError("Could not save group state.");void settledSettings.reload();}})
      .finally(()=>{settledSavePending.current=false;});
  }
  const rows=(section:"inbox"|"pinned"|"working"|"snoozed"|"due"|"settled")=>{
    const shelf: Shelf = section==="due"?"working":section;
    const records=sections(section);
    const byGroup=new Map<string,{group:Group;members:AgentRef[]}>();
    const plain:AgentRef[]=[];
    for(const record of records){
      const parsed=parseSection(record.key);
      if(!parsed.group){plain.push(...record.items);continue;}
      const canonical=groupById.get(parsed.group.id)?.group??parsed.group;
      const match=byGroup.get(canonical.id);
      if(match)match.members.push(...record.items);else byGroup.set(canonical.id,{group:canonical,members:[...record.items]});
    }
    return <>{[...byGroup.values()].map(({group,members})=><GroupRows key={group.id} group={group} chats={members}
      open={groupOpen(section,group)} toggle={()=>toggleGroup(section,group)}
      manage={(action,name)=>manageGroup(group,action,name)} renderChat={ref=>renderChat(ref,shelf)}
      colors={colors} compact={compact}/>)}{plain.map(ref=>renderChat(ref,shelf))}</>;
  };

  return <View testID="thread-inbox-layout" style={[s.panel, { backgroundColor: colors.surface0 }]}>
    {!compact && <View style={s.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close sidebar" style={s.iconButton}
        onPress={() => { if (Platform.OS !== "web" || !closeSidebar()) view.dismiss(); }}>
        <Icon name="PanelLeftClose" size={16} color={colors.foregroundMuted} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Go to Paseo home" style={s.brand}
        onPress={() => {
          if (openNewChat()) return;
          if (selectedProject) view.navigation.openProject(selectedProject);
          else setError("Enable New workspace in Settings > Sidebar to open the home screen.");
        }}>
        <Icon icon={paseoLogo} size={21} color={colors.foreground} />
        <Text style={{fontSize:15, fontWeight:"600", color:colors.foreground}}>Paseo</Text>
      </Pressable>
      {!compact && <>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" style={s.iconButton}
          onPress={() => navigateHistory("back")}><Icon name="ArrowLeft" size={15} color={colors.foregroundMuted} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Go forward" style={s.iconButton}
          onPress={() => navigateHistory("forward")}><Icon name="ArrowRight" size={15} color={colors.foregroundMuted} /></Pressable>
      </>}
    </View>}
    <View style={s.toolbar}>
      <View style={[s.search, { backgroundColor: colors.surface2 }, searchFocused && { borderColor: colors.accent }]}>
        <Icon name="Search" size={14} color={colors.foregroundMuted} />
        <TextInput accessibilityLabel="Search chats" placeholder="Search" value={search} onChangeText={setSearch}
          onFocus={() => setSearchFocused(true)} onBlur={() => setSearchFocused(false)}
          placeholderTextColor={colors.foregroundMuted} autoCorrect={false} autoCapitalize="none"
          style={[s.searchInput, { color: colors.foreground }]} />
        {search !== "" && <Pressable accessibilityRole="button" accessibilityLabel="Clear search"
          onPress={() => setSearch("")} style={[s.iconButton, compact && s.touchIcon]}><Icon name="X" size={14} color={colors.foregroundMuted} /></Pressable>}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={selectedProject && scope ? "Projects, " + scope.name : "Projects"}
        accessibilityState={{ expanded: picker }} onPress={() => picker ? closePicker() : setPicker(true)} style={[s.iconButton, compact && s.touchIcon]}>
        <Icon name="Folder" size={16} color={selectedProject ? colors.accent : colors.foregroundMuted} />
      </Pressable>
      {!compact && <>
        <Pressable accessibilityRole="button" accessibilityLabel="Sidebar navigation" testID="thread-inbox-navigation"
          onPress={closePicker} style={s.iconButton}><Icon name="Menu" size={16} color="#fff" /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="New chat" style={s.iconButton}
          onPress={() => {
            closePicker();
            if (openNewChat()) return;
            if (selectedProject) view.navigation.openProject(selectedProject);
            else setError("Enable New workspace in Settings > Sidebar to start a new chat here.");
          }}><Icon name="SquarePen" size={16} color={colors.foreground} /></Pressable>
      </>}
    </View>
    {picker && <View style={[s.projectPicker, { backgroundColor: colors.surface0, borderColor: colors.border }]}>
      <View style={[s.projectSearch, { borderColor: colors.accent }]}>
        <Icon name="Search" size={14} color={colors.foregroundMuted} />
        <TextInput autoFocus accessibilityLabel="Search projects" placeholder="Search projects..."
          value={projectSearch} onChangeText={setProjectSearch} placeholderTextColor={colors.foregroundMuted}
          autoCorrect={false} autoCapitalize="none" style={[s.searchInput, { color: colors.foreground }]} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled">
        {!compact && <Pressable accessibilityRole="button" style={s.projectRow}
          onPress={() => {
            if (openAddProject()) closePicker();
            else setError("Add project is unavailable");
          }}>
          <Icon name="FolderPlus" size={15} color={colors.foregroundMuted} />
          <Text style={[s.projectLabel, { color: colors.foreground }]}>Add project</Text>
        </Pressable>}
        <Pressable accessibilityRole="button" accessibilityState={{ selected: !selectedProject }}
          onPress={() => { setScope(null); closePicker(); }}
          style={[s.projectRow, compact && s.touch, !selectedProject && { backgroundColor: colors.surface2 }]}>
          <Icon name={selectedProject ? "Folder" : "FolderCheck"} size={15} color={colors.foregroundMuted} />
          <Text style={[s.projectLabel, { color: colors.foreground }]}>All projects</Text>
        </Pressable>
        {matchingProjects.map(project => <ProjectChoice key={project.key} project={project} colors={colors}
          selected={selectedProject?.key === project.key} pick={name => { setScope({ key: project.key, name }); closePicker(); }} />)}
        {matchingProjects.length === 0 && <Text style={[s.message, { color: colors.foregroundMuted }]}>
          {projectQuery ? "No matching projects" : "No projects yet"}
        </Text>}
      </ScrollView>
    </View>}
    {(pinnedCount>0||(!compact&&reorderEnabled))&&<View ref={pinnedDropRef}>
      <ShelfButton label="Pinned" count={pinnedCount} open={pinnedOpen} toggle={()=>setPinnedOpen(open=>!open)} view={view}/>
    </View>}
    {pinnedCount>0&&pinnedOpen&&<ScrollView style={s.drawer} contentContainerStyle={s.list} keyboardShouldPersistTaps="handled">{rows("pinned")}</ScrollView>}
    <View ref={inboxDropRef} style={s.grow}><ScrollView style={s.grow} contentContainerStyle={s.list} keyboardShouldPersistTaps="handled">
      {rows("inbox")}
      {query && shelves.length === 0 ? <Text style={[s.message, { color: colors.foregroundMuted }]}>No matching chats</Text> : null}
    </ScrollView></View>
    {!!error && <Text accessibilityRole="alert" style={[s.message, { color: colors.statusDanger }]}>{error}</Text>}
    {workingCount > 0 && <>
      <ShelfButton label={dueCount ? "Working · " + dueCount + " due" : "Working"} count={workingCount} open={workingOpen} toggle={() => setWorkingOpen(open => !open)} view={view} />
      {workingOpen && <ScrollView style={s.drawer} contentContainerStyle={s.list}>{rows("due")}{rows("working")}</ScrollView>}
    </>}
    {snoozedCount > 0 && <>
      <ShelfButton label="Snoozed" count={snoozedCount} open={snoozedOpen} toggle={() => setSnoozedOpen(open => !open)} view={view} />
      {snoozedOpen && <ScrollView style={s.drawer} contentContainerStyle={s.list}>{rows("snoozed")}</ScrollView>}
    </>}
    <View ref={settledDropRef}><ShelfButton label="Settled" count={settledCount} open={settledOpen}
      disabled={settledSettings.status === "loading" || settledSettings.saving}
      toggle={() => void toggleSettled()} view={view} /></View>
    {(settledError || settledSettings.status === "invalid" || settledSettings.status === "error") &&
      <Text accessibilityRole="alert" style={[s.message, { color: colors.statusDanger }]}>
        {settledError || "Could not load Settled state. Tap Settled to retry."}
      </Text>}
    {settledOpen && <ScrollView style={s.drawer} contentContainerStyle={s.list} keyboardShouldPersistTaps="handled">
      {rows("settled")}
      {projects.map(project => <SettledProject key={project.key} project={project}
        chats={chatsByProject.get(project.key) ?? []} colors={colors} searching={query !== ""}
        renderChat={reference => renderChat(reference, "settled")} />)}
      {otherSettledChats.map(reference => renderChat(reference, "settled"))}
      {projects.length === 0 && settledCount === 0 &&
        <Text style={[s.message, { color: colors.foregroundMuted }]}>No projects yet</Text>}
    </ScrollView>}
  </View>;
}

const s = StyleSheet.create({
  panel: { flex: 1, minHeight: 0 },
  menuBackdrop: { flex: 1, justifyContent: "center", padding: 8 },
  menuDismiss: { ...StyleSheet.absoluteFillObject },
  menuShade: { ...StyleSheet.absoluteFillObject, backgroundColor: "#0005" },
  compactMenu: { width: "90%", maxWidth: 360, maxHeight: "80%" },
  touch: { minHeight: 44 },
  touchIcon: { width: 44, height: 44 },
  touchAction: { width: 44, height: 44 },
  menu: { width: 216, alignSelf: "center", borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingVertical: 6 },
  desktopSnoozeMenu: { maxHeight: "85%" },
  menuHeading: { paddingHorizontal: 16, paddingVertical: 8, fontSize: 12 },
  menuItem: { minHeight: 32, justifyContent: "center", paddingHorizontal: 16 },
  menuInput: { minHeight: 38, marginHorizontal: 16, paddingHorizontal: 8, borderWidth: 1, borderRadius: 6 },
  grow: { flex: 1, minWidth: 0 },
  header: { flexDirection:"row", alignItems:"center", paddingHorizontal:8, minHeight:40 },
  brand: { flex:1, flexDirection:"row", alignItems:"center", gap:7, paddingLeft:4 },
  toolbar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, minHeight: 38 },
  search: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 7, paddingLeft: 6,
    borderRadius: 7, borderWidth: 1, borderColor: "transparent" },
  searchInput: { flex: 1, minWidth: 0, minHeight: 32, fontSize: 13, paddingVertical: 5 },
  iconButton: { width: 29, height: 34, alignItems: "center", justifyContent: "center" },
  projectPicker: { marginHorizontal: 4, maxHeight: "55%", borderRadius: 6, borderWidth: StyleSheet.hairlineWidth },
  projectSearch: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, gap: 4, borderBottomWidth: 1 },
  projectRow: { minHeight: 32, flexDirection: "row", gap: 8, alignItems: "center", paddingHorizontal: 8, borderRadius: 4 },
  settledProjectChats: { paddingLeft: 12 },
  projectLabel: { flex: 1, fontSize: 13, fontWeight: "500" },
  list: { paddingHorizontal: 6, paddingVertical: 4 },
  card: { marginHorizontal: 4, marginVertical: 1, borderRadius: 6 },
  line: { flexDirection: "row", alignItems: "center", minHeight: 20, gap: 6 },
  initials: { minWidth: 18, borderRadius: 4, height: 16, justifyContent: "center", alignItems: "center" },
  status: { flexDirection: "row", alignItems: "center", gap: 4 },
  statusLabel: { fontSize: 12, fontWeight: "600" },
  title: { fontSize: 14, lineHeight: 20, marginVertical: 2 },
  small: { fontSize: 11, lineHeight: 16 },
  action: { position: "absolute", right: 2, top: 2, width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  toggle: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14 },
  label: { fontSize: 12, fontWeight: "500" },
  drawer: { flexGrow: 0, maxHeight: "40%" },
  message: { padding: 8, fontSize: 12 },
});

export default function contribute(client: PluginClientContext) {
  const clean=client.addSidebarView({ id: "inbox", title: "T3-Sidebar", Component: Inbox });
  const settings=client.addSettingsScreen({id:"lifecycle",title:"Thread lifecycle",icon:"Clock",Component:LifecycleSettings});
  return ()=>{clean();settings();};
}
