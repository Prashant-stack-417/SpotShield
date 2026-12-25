import type {
  InstalledTheme,
  SpotShieldState,
  ThemeSchemeMap,
  ValidationResult,
} from '../types';

interface CoreModule {
  BASE_COLORS: Record<string, string>;
  COLOR_ORDER: string[];
  BUILTIN_PRESETS: InstalledTheme[];
  DEFAULT_STATE: SpotShieldState;
  normalizeState(saved: unknown): SpotShieldState;
  normalizeHex(raw: string | null | undefined): string | null;
  parseColorIni(text: string): ThemeSchemeMap;
  resolvePalette(state: SpotShieldState): Record<string, string>;
  paletteToCSS(palette: Record<string, string>): string;
  compilePayload(
    state: SpotShieldState,
    remote?: Record<string, unknown> | null,
    opts?: {platform?: string},
  ): Record<string, unknown>;
  absolutizeCSS(css: string, baseUrl: string): string;
  rawUrl(owner: string, repo: string, branch: string, filePath: string): string;
  uid(prefix?: string): string;
}

interface PackageModule {
  LICENSES: Record<string, string>;
  PERMISSIONS: Record<string, {label: string; detail: string}>;
  COLOR_KEYS: string[];
  detectPermissions(code: string): {used: string[]; risks: string[]};
  validate(pkg: Record<string, unknown>, opts?: {previousVersion?: string}): ValidationResult;
}

const Core = require('../shared/core-colors.js') as CoreModule;
const Pkg = require('../shared/package.js') as PackageModule;

export const spicetifyCore = Core;
export const spicetifyPackage = Pkg;
