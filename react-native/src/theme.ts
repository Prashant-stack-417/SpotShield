export const colors = {
  bg: '#0d1510',
  surface: '#142019',
  surfaceElevated: '#1a2920',
  card: '#18241d',
  cardHover: '#1f2f25',
  border: 'rgba(255,255,255,0.09)',
  borderStrong: 'rgba(255,255,255,0.16)',
  accent: '#1ed760',
  accentDim: 'rgba(30,215,96,0.14)',
  accentBorder: 'rgba(30,215,96,0.45)',
  accentText: '#05140a',
  text: '#f5f8f6',
  subtext: '#a9b8ae',
  muted: '#74857a',
  danger: '#ef4444',
  dangerBg: 'rgba(239,68,68,0.15)',
  warn: '#f59e0b',
  warnBg: 'rgba(245,158,11,0.14)',
  info: '#60a5fa',
  infoBg: 'rgba(96,165,250,0.14)',
  black: '#000000',
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
};

export const touchTarget = {
  min: 48,
};

export function formatMs(ms: number): string {
  const safe = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
