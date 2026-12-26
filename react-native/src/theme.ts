export const colors = {
  bg: '#121212',
  surface: '#121212',
  surfaceElevated: '#242424',
  card: '#1f1f1f',
  cardHover: '#2a2a2a',
  border: 'rgba(255,255,255,0.08)',
  borderStrong: 'rgba(255,255,255,0.14)',
  accent: '#1ed760',
  accentDim: 'rgba(30,215,96,0.14)',
  accentBorder: 'rgba(30,215,96,0.45)',
  accentText: '#000000',
  text: '#ffffff',
  subtext: '#b3b3b3',
  muted: '#7a7a7a',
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
