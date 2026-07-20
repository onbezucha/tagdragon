// ─── SCRIPT NODE STORE (panel-side state) ─────────────────────────────────────
// Module-level cache of ScriptNodes received from the devtools ScriptTracker
// via window.receiveScriptLoad → addScriptNode().
//
// De-duplicates by URL — same script can be reported multiple times if it was
// already in the Performance Resource Timing buffer when the panel re-renders.

import type { ScriptNode } from '@/devtools/script-tracker';

const scriptNodes: ScriptNode[] = [];

/**
 * Add a ScriptNode. De-duplicates by URL (no-op if already present).
 */
export function addScriptNode(node: ScriptNode): void {
  if (scriptNodes.some((n) => n.url === node.url)) return;
  scriptNodes.push(node);
}

/**
 * Get all captured ScriptNodes (in arrival order).
 */
export function getScriptNodes(): ScriptNode[] {
  return scriptNodes;
}

/**
 * Clear all ScriptNodes. Called by Clear All.
 */
export function clearScriptNodes(): void {
  scriptNodes.length = 0;
}
