// Host metadata persists thread organization across connected clients.
export const pinnedKey = "thread-inbox.pinned";
export const groupKey = "thread-inbox.group";
export const orderKey = "thread-inbox.order";

export type Group = { id: string; name: string };
export type OrderedShelf = "pinned" | "inbox";
export type ThreadOrder = { shelf: OrderedShelf; at: number; rank: number };
export function readGroup(input: unknown): Group | null {
  if (!input || typeof input !== "object") return null;
  const {id, name} = input as Partial<Group>;
  return typeof id === "string" && id.length > 0 && id.length <= 160 &&
    typeof name === "string" && name.trim().length > 0 && name.length <= 160 ? {id, name} : null;
}
export function newGroup(name: string, now = Date.now()): Group | null {
  name = name.trim();
  if (!name || name.length > 160) return null;
  return {id: "group-" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 14), name};
}
export function readOrder(input: unknown, shelf: string): ThreadOrder | null {
  if (!input || typeof input !== "object") return null;
  const order = input as Partial<ThreadOrder>;
  return order.shelf === shelf && (shelf === "pinned" || shelf === "inbox") &&
    typeof order.at === "number" && Number.isFinite(order.at) &&
    typeof order.rank === "number" && Number.isSafeInteger(order.rank) && order.rank >= 0
    ? order as ThreadOrder : null;
}
type SortInfo = {key: string; createdAt: string; workspacePinned: boolean; order: unknown; returnedAt: number; shelf: string};
export function compareOrganized(left: SortInfo, right: SortInfo): number {
  if(left.shelf!==right.shelf)return left.shelf.localeCompare(right.shelf);
  const active = (left.shelf === "inbox" || left.shelf === "pinned");
  if (active) {
    const key = (row: SortInfo) => {
      const saved = readOrder(row.order, row.shelf);
      const valid = saved && row.returnedAt <= saved.at ? saved : null;
      const created = Date.parse(row.createdAt) || 0;
      // A manually assigned rank supersedes old return events; a fresh return supersedes the rank.
      const tier = valid ? 0 : row.returnedAt ? 2 : row.workspacePinned ? 1 : 0;
      return { tier, timestamp: valid?.at ?? Math.max(row.returnedAt, created), rank: valid?.rank ?? -1 };
    };
    const l = key(left), r = key(right);
    return r.tier - l.tier || r.timestamp - l.timestamp || l.rank - r.rank || left.key.localeCompare(right.key);
  }
  return Number(right.workspacePinned) - Number(left.workspacePinned) ||
    right.createdAt.localeCompare(left.createdAt) || left.key.localeCompare(right.key);
}
export function moveBefore(keys: readonly string[], source: string, target: string, after = false): string[] {
  if (!keys.includes(source) || !keys.includes(target) || source === target) return [...keys];
  const result = keys.filter(key => key !== source);
  result.splice(result.indexOf(target) + Number(after), 0, source);
  return result;
}
export function moveBy(keys: readonly string[], source: string, offset: -1 | 1): string[] {
  const from = keys.indexOf(source), to = from + offset;
  if (from < 0 || to < 0 || to >= keys.length) return [...keys];
  return moveBefore(keys, source, keys[to], offset === 1);
}
export function groupSection(section: string, group: Group | null): string {
  return group ? JSON.stringify([section, group.id, group.name]) : section;
}
export function parseSection(value: string): {section: string; group: Group | null} {
  if (value.startsWith("[")) {
    try {
      const [section, id, name] = JSON.parse(value);
      if (typeof section === "string") return {section, group: readGroup({id, name})};
    } catch {}
  }
  return {section: value, group: null};
}
