export type ShortcutTab = "utility" | "operator" | "tells" | "predict" | "prep";

export type ShortcutAction =
  | { kind: "tab"; tab: ShortcutTab }
  | { kind: "help" }
  | { kind: "toggleDemo" };

export interface ShortcutTarget {
  tagName?: string;
  isContentEditable?: boolean;
}

export interface ShortcutEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  target?: ShortcutTarget | null;
}

export function isTypingTarget(target: ShortcutTarget | null | undefined): boolean {
  if (!target) return false;
  if (target.isContentEditable === true) return true;
  const tag = target.tagName?.toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function resolveGlobalShortcut(
  ev: ShortcutEventLike,
  modalOpen: boolean,
): ShortcutAction | null {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return null;
  if (isTypingTarget(ev.target)) return null;
  if (modalOpen) {
    return ev.key === "?" ? { kind: "help" } : null;
  }
  switch (ev.key) {
    case "1":
      return { kind: "tab", tab: "utility" };
    case "2":
      return { kind: "tab", tab: "operator" };
    case "3":
      return { kind: "tab", tab: "tells" };
    case "4":
      return { kind: "tab", tab: "predict" };
    case "5":
      return { kind: "tab", tab: "prep" };
    case "?":
      return { kind: "help" };
    case "d":
    case "D":
      return { kind: "toggleDemo" };
    default:
      return null;
  }
}
