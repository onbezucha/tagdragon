// ─── SCRIPT TRACKER ────────────────────────────────────────────────────────────
// Captures script/resource loads from the inspected page using
// chrome.devtools.inspectedWindow.eval() + Performance Resource Timing.
//
// PerformanceObserver does NOT work in the DevTools page context — it only
// observes resources loaded by the DevTools panel itself. We must eval into
// the inspected page to read its `performance.getEntriesByType('resource')`.

import { matchProvider } from '@/providers/index';
import { generateId } from '@/shared/id-gen';
import { sendScriptLoadToPanel } from './panel-bridge';

// ─── TYPES ────────────────────────────────────────────────────────────────────

export interface ScriptNode {
  id: string;
  url: string;
  hostname: string;
  initiatorUrl: string | null;
  initiatorType: string;
  provider: string | null;
  providerColor: string | null;
  timestamp: number;
  loadDuration: number;
}

interface ResourceTimingEntry {
  name: string;
  fetchStart: number;
  duration: number;
  initiatorType: string;
}

// ─── TRACKER CLASS ────────────────────────────────────────────────────────────

/**
 * Captures script/link resource loads from the inspected page and forwards them
 * to the panel as `ScriptNode`s. De-duplicates by URL.
 */
export class ScriptTracker {
  private nodes = new Map<string, ScriptNode>(); // url → node
  // Buffer for initiator info that arrived before the corresponding Resource
  // Timing entry (network requests typically fire before Resource Timing observes
  // them). Keyed by script URL.
  private pendingInitiators = new Map<string, string>();
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private running = false;

  start(): void {
    if (this.running) return;
    this.running = true;
    this.captureResourceTiming();
    // Re-poll every 2 seconds to catch newly loaded scripts (defer, async, dynamic).
    this.pollTimer = setInterval(() => this.captureResourceTiming(), 2000);
  }

  stop(): void {
    this.running = false;
    if (this.pollTimer) {
      // Must use clearInterval — start() sets the timer with setInterval.
      // clearTimeout would not cancel an interval and the polling loop would leak.
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  /**
   * Clear all captured nodes. Called by the panel on Clear All.
   */
  clear(): void {
    this.nodes.clear();
    this.pendingInitiators.clear();
  }

  /**
   * Called from network-capture when a request's initiator is known.
   *
   * Two cases:
   * 1. The script node already exists (Resource Timing entry processed first) →
   *    update it in place and re-send to the panel so the tree re-renders with
   *    the new parent info.
   * 2. The script node does not exist yet → store in `pendingInitiators` and
   *    apply it inside `processEntry()` when the Resource Timing entry arrives.
   */
  setInitiator(url: string, initiatorUrl: string): void {
    const existing = this.nodes.get(url);
    if (existing) {
      existing.initiatorUrl = initiatorUrl;
      sendScriptLoadToPanel(existing);
    } else {
      this.pendingInitiators.set(url, initiatorUrl);
    }
  }

  /**
   * Read-only access to captured nodes (URL → ScriptNode). Mainly for tests.
   */
  getNodes(): Map<string, ScriptNode> {
    return this.nodes;
  }

  // ─── PRIVATE ───────────────────────────────────────────────────────────────

  private captureResourceTiming(): void {
    // IIFE string injected into inspected page. Filters to script/link initiator
    // types and returns serialized JSON to avoid function/cross-realm issues.
    const script = `(function() {
      try {
        var entries = performance.getEntriesByType('resource');
        return JSON.stringify(entries
          .filter(function(e) { return e.initiatorType === 'script' || e.initiatorType === 'link'; })
          .map(function(e) {
            return { name: e.name, fetchStart: e.fetchStart, duration: e.duration, initiatorType: e.initiatorType };
          })
        );
      } catch(e) { return '[]'; }
    })()`;

    chrome.devtools.inspectedWindow.eval(script, (result: unknown, isException: unknown) => {
      if (isException || !result) return;
      if (typeof result !== 'string') return;
      try {
        const entries = JSON.parse(result) as ResourceTimingEntry[];
        for (const entry of entries) {
          this.processEntry(entry);
        }
      } catch {
        // ignore parse errors — bad payload shouldn't crash the tracker
      }
    });
  }

  private processEntry(entry: ResourceTimingEntry): void {
    // De-dup by URL — Resource Timing entries persist for the page lifetime.
    if (this.nodes.has(entry.name)) return;

    const provider = matchProvider(entry.name);
    const node: ScriptNode = {
      id: String(generateId()),
      url: entry.name,
      hostname: this.extractHostname(entry.name),
      // initiatorUrl is filled from network initiator data when available.
      // Performance Resource Timing only exposes initiatorType (not initiator URL).
      initiatorUrl: null,
      initiatorType: entry.initiatorType,
      provider: provider?.name ?? null,
      providerColor: provider?.color ?? null,
      timestamp: entry.fetchStart,
      loadDuration: entry.duration,
    };
    // Apply any pending initiator info captured by network-capture earlier
    // (network requests typically fire before Resource Timing observes them).
    const pendingInitiator = this.pendingInitiators.get(entry.name);
    if (pendingInitiator) {
      node.initiatorUrl = pendingInitiator;
      this.pendingInitiators.delete(entry.name);
    }
    this.nodes.set(entry.name, node);
    sendScriptLoadToPanel(node);
  }

  private extractHostname(url: string): string {
    try {
      return new URL(url).hostname;
    } catch {
      return url;
    }
  }
}

// ─── SINGLETON ACCESSOR ───────────────────────────────────────────────────────

let _tracker: ScriptTracker | null = null;

export function getScriptTracker(): ScriptTracker {
  if (!_tracker) _tracker = new ScriptTracker();
  return _tracker;
}
