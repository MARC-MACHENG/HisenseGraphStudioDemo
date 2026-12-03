import type { GraphResult, LongTermAction, RootCause } from "@/lib/types";

export function getRootKey(root: RootCause) {
  return `${root.source_type}:${root.source_id}`;
}

export function getActionKey(action: LongTermAction) {
  return `${action.source_type}:${action.source_id}`;
}

export function normalizeGraph(input: GraphResult): GraphResult {
  return {
    ...input,
    root_causes: (input.root_causes || []).map((root) => ({
      ...root,
      id: String(root.id ?? root.source_id),
      source_type: root.source_type || "graph",
      source_id: String(root.source_id ?? root.id),
      long_term_actions: (root.long_term_actions || []).map((action) => ({
        ...action,
        id: String(action.id ?? action.source_id),
        source_type: action.source_type || "graph",
        source_id: String(action.source_id ?? action.id)
      }))
    }))
  };
}
