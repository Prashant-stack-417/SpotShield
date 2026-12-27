import { createContext, useContext } from 'react';
import { spicetifyCore } from './core/spicetifyCore';
import { colors } from './theme';
import type { SpotShieldState } from './types';

const defaults = { ...colors, player: '#282828', sidebar: '#000000' };
export type PlayerPalette = typeof defaults;
export const PlayerTheme = createContext(defaults);

export function playerPalette(state: SpotShieldState): PlayerPalette {
  if (
    !state.enabled ||
    state.safety.safeMode ||
    (!state.theme?.schemes && !Object.keys(state.colorOverrides).length)
  )
    return defaults;
  const resolved = spicetifyCore.resolvePalette(state);
  const pick = (key: string, fallback: string) => {
    const hex = spicetifyCore.normalizeHex(resolved[key]);
    return hex ? '#' + hex : fallback;
  };
  const bg = pick('main', defaults.bg);
  return {
    ...defaults,
    bg,
    surface: bg,
    player: pick('player', defaults.player),
    sidebar: pick('sidebar', defaults.sidebar),
    text: pick('text', defaults.text),
    subtext: pick('subtext', defaults.subtext),
    accent: pick('button', defaults.accent),
    card: pick('card', defaults.card),
    surfaceElevated: pick('main-elevated', defaults.surfaceElevated),
  };
}

// All rows using the same palette share a single StyleSheet.
export function themedStyles<T extends object>(factory: (palette: PlayerPalette) => T) {
  const cache = new WeakMap<PlayerPalette, T>();
  return function useStyles() {
    const palette = useContext(PlayerTheme);
    const stored = cache.get(palette);
    if (stored) return stored;
    const sheet = factory(palette);
    cache.set(palette, sheet);
    return sheet;
  };
}
