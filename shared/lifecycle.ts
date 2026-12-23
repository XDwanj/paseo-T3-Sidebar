export const settledKey = "thread-inbox.settled";
export const snoozeKey = "thread-inbox.snoozeUntil";
export const settledAtKey = "thread-inbox.settledAt";
export const snoozedAtKey = "thread-inbox.snoozedAt";
export const returnAtKey = "thread-inbox.returnAt";
export const indefiniteSnooze = 8640000000000000;
export type AgentState = {
  status: string;
  metadata?: Readonly<Record<string, unknown>>;
  requiresAttention?: boolean;
  attentionReason?: string | null;
  backgroundWork?: {count: number};
  background?: boolean;
  createdAt: string;
  updatedAt: string;
  lastUserMessageAt?: string | null;
  attentionTimestamp?: string | null;
  pendingPermissions?: readonly unknown[];
};
export function isWorking(a: AgentState) {
  return !["error", "permission"].includes(a.attentionReason ?? "") &&
    (a.status === "running" || a.status === "initializing" || (a.backgroundWork?.count ?? 0) > 0);
}
export function classify(a: AgentState, now: number): "settled" | "snoozed" | "due" | "working" | "inbox" {
  const m = a.metadata ?? {};
  if (m[settledKey] === true) return "settled";
  const due = m[snoozeKey];
  if (typeof due === "number" && Number.isSafeInteger(due) && due > 0 && due <= indefiniteSnooze)
    return due > now ? "snoozed" : "due";
  return isWorking(a) ? "working" : "inbox";
}
export function returnAt(a: AgentState) {
  const n = a.metadata?.[returnAtKey];
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
}
export function recency(a: AgentState) {
  return Math.max(Date.parse(a.createdAt) || 0, returnAt(a));
}
export function shouldWake(a: AgentState) {
  const m = a.metadata ?? {};
  if (typeof m[snoozeKey] !== "number") return false;
  const since = m[snoozedAtKey];
  const attention = (a.pendingPermissions?.length ?? 0) > 0 || a.status === "error" || a.attentionReason === "permission" || a.attentionReason === "error";
  const attentionAt = Date.parse(a.attentionTimestamp ?? "");
  return (attention && (!Number.isFinite(attentionAt) || typeof since !== "number" || attentionAt > since)) ||
    (typeof since === "number" && Date.parse(a.lastUserMessageAt ?? "") > since);
}
export function shouldReopen(a: AgentState) {
  const m = a.metadata ?? {};
  const at = m[settledAtKey];
  return m[settledKey] === true && typeof at === "number" && Date.parse(a.lastUserMessageAt ?? "") > at;
}
export function shouldAutoSettle(a: AgentState, now: number, days: number) {
  const m = a.metadata ?? {};
  const idle = Math.max(Date.parse(a.createdAt), Date.parse(a.updatedAt), Date.parse(a.lastUserMessageAt ?? a.createdAt));
  return days > 0 && a.status === "idle" && !a.background && !isWorking(a) && !a.requiresAttention && (a.pendingPermissions?.length ?? 0) === 0 && !["error", "permission"].includes(a.attentionReason ?? "") &&
    m[settledKey] !== true && m[snoozeKey] == null && m["thread-inbox.pinned"] !== true &&
    Number.isFinite(idle) && now-idle >= days*86400000;
}
