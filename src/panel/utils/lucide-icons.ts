// ─── LUCIDE ICON REGISTRY ────────────────────────────────────────────────────
// Single source of truth for all Lucide icons used in the panel.
// Both createIcons() calls (index.ts, info-popover.ts) use this shared registry.
// When adding a new data-lucide="..." to panel.html, add the icon here.

import {
  Cable,
  Database,
  ChevronDown,
  Eraser,
  Cookie,
  Sun,
  Moon,
  Trash2,
  Settings,
  Settings2,
  CircleHelp,
  Search,
  X,
  ArrowUpDown,
  Filter,
  Download,
  Pause,
  Play,
  SlidersHorizontal,
  Upload,
  WrapText,
  AlignJustify,
  Maximize2,
  ShoppingCart,
  CheckCircle,
  EyeOff,
  // ─── View Mode bar icons (Fáze 0) ─────────────────────────────────────
  List,
  LayoutGrid,
  Pin,
  GitFork,
  Boxes,
  // ─── Settings section icons (Phase 1 of settings-redesign PLAN) ─────
  Monitor,
  // ─── Info trust banner (Phase 3 of about-panel-audit PLAN) ─────
  ShieldCheck,
  // ─── DataLayer Save Session button (Phase 7 of sessions PLAN) ─────
  Save,
  // ─── Toolbar overflow menu + providers drawer ─────────────────────────
  Ellipsis,
  PanelLeftOpen,
  PanelLeftClose,
  // ─── Read-only session banner ─────────────────────────────────────────
  LogOut,
} from 'lucide';

/** All Lucide icons used in the panel (static HTML + dynamic components). */
export const PANEL_ICONS = {
  Cable,
  Database,
  ChevronDown,
  Eraser,
  Cookie,
  Sun,
  Moon,
  Trash2,
  Settings,
  Settings2,
  CircleHelp,
  Search,
  X,
  ArrowUpDown,
  Filter,
  Download,
  Pause,
  Play,
  SlidersHorizontal,
  Upload,
  WrapText,
  AlignJustify,
  Maximize2,
  ShoppingCart,
  CheckCircle,
  EyeOff,
  // ─── View Mode bar icons (Fáze 0) ─────────────────────────────────────
  List,
  LayoutGrid,
  Pin,
  GitFork,
  Boxes,
  // ─── Settings section icons (Phase 1 of settings-redesign PLAN) ─────
  Monitor,
  // ─── Info trust banner (Phase 3 of about-panel-audit PLAN) ─────
  ShieldCheck,
  // ─── DataLayer Save Session button (Phase 7 of sessions PLAN) ─────
  Save,
  Ellipsis,
  PanelLeftOpen,
  PanelLeftClose,
  LogOut,
};
