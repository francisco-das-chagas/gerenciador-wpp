/**
 * Dark Premium Theme — Atlas Chat Design System.
 *
 * Centralized inline style objects for dark theme consistency.
 */

import type { CSSProperties } from 'react';

// ── Dark header ──
export const SATIN_HEADER: CSSProperties = {
  background: 'var(--dark-bg-card)',
  boxShadow: '0 1px 0 rgba(255,255,255,0.04), 0 4px 16px rgba(0,0,0,0.2)',
  borderBottom: '1px solid var(--border)',
};

// ── Table header row ──
export const TABLE_HEADER: CSSProperties = {
  background: 'rgba(255,255,255,0.03)',
  boxShadow: 'inset 0 -1px 0 var(--border)',
};

// ── Dark footer ──
export const SATIN_FOOTER: CSSProperties = {
  background: 'rgba(255,255,255,0.02)',
  boxShadow: 'inset 0 1px 0 var(--border)',
};

// ── Tab bar background ──
export const TAB_BAR_BG: CSSProperties = {
  background: 'var(--dark-bg-card)',
  boxShadow: 'inset 0 -1px 0 var(--border)',
};

// ── Icon circle ──
export const NEO_ICON_CIRCLE: CSSProperties = {
  background: 'rgba(20, 184, 166, 0.08)',
  boxShadow: '0 0 0 1px rgba(20, 184, 166, 0.12)',
};

// ── Avatar ──
export const KNOB_AVATAR: CSSProperties = {
  background: 'linear-gradient(135deg, rgba(20, 184, 166, 0.2) 0%, rgba(20, 184, 166, 0.1) 100%)',
  boxShadow: '0 0 0 1px rgba(20, 184, 166, 0.2)',
  color: '#2DD4BF',
};

// ── Info box ──
export const SATIN_INFO_BOX: CSSProperties = {
  background: 'rgba(255, 255, 255, 0.03)',
  boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.15)',
  border: '1px solid var(--border)',
};

// ── Error banner ──
export const ERROR_BANNER: CSSProperties = {
  background: 'rgba(239, 68, 68, 0.06)',
  border: '1px solid rgba(239, 68, 68, 0.15)',
};

// ── Divider ──
export const SATIN_DIVIDER: CSSProperties = {
  borderTop: '1px solid var(--border)',
};

// ── Color picker container ──
export const COLOR_PICKER: CSSProperties = {
  border: '1px solid var(--border-strong)',
  boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.2)',
};

// ── Avatar with border ──
export const KNOB_AVATAR_BORDERED: CSSProperties = {
  ...KNOB_AVATAR,
  boxShadow: '0 0 0 2px var(--dark-bg-card), 0 0 0 3px rgba(20, 184, 166, 0.2)',
};
