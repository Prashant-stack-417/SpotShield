export type TabId =
  | 'themes'
  | 'colors'
  | 'extensions'
  | 'snippets'
  | 'css'
  | 'library'
  | 'settings';

export type CapabilityStatus =
  | 'SUPPORTED'
  | 'PREMIUM_RESTRICTED'
  | 'UNSUPPORTED'
  | 'UNKNOWN'
  | string;

export interface ThemeSchemeMap {
  [schemeName: string]: Record<string, string>;
}

export interface InstalledTheme {
  id: string;
  name: string;
  description?: string;
  css?: string;
  schemes?: ThemeSchemeMap;
  builtIn?: boolean;
  source?: string;
  version?: string;
  scripts?: Array<{
    name: string;
    code: string;
    permissions?: string[];
  }>;
}

export interface InstalledExtension {
  id: string;
  name: string;
  code: string;
  enabled: boolean;
  consented: boolean;
  version?: string;
  source?: string;
  description?: string;
  permissions?: string[];
  crashCount?: number;
  lastError?: string;
}

export interface CssSnippet {
  id: string;
  title: string;
  description?: string;
  code: string;
  enabled: boolean;
  source?: string;
}

export interface CreationItem {
  id: string;
  kind: 'theme' | 'extension' | 'snippet';
  name: string;
  description: string;
  version: string;
  license: string;
  css?: string;
  code?: string;
  schemes?: ThemeSchemeMap;
  permissions?: string[];
  tags?: string[];
  author?: string;
  updatedAt?: number;
}

export interface PlaybackSettings {
  hideUpgradeBanners: boolean;
  backgroundPlayback: boolean;
  pauseOnNoisyAudio: boolean;
  resumeOnHeadphones: boolean;
  mobileResponsiveLayout: boolean;
  userAgentMode: 'native_mobile_ua' | 'native_mobile_shell' | 'mobile_view' | 'desktop' | string;
}

export interface SafetySettings {
  safeMode: boolean;
  consentedExtensionIds: string[];
  disabledCrashedExtensions: string[];
}

export interface RuntimeOptions {
  recolorSpotify: boolean;
  classCompat: boolean;
  shim: boolean;
  topbarButton: boolean;
  githubToken: string;
  updateServer: string;
}

export interface SpotShieldState {
  version: number;
  enabled: boolean;
  theme: InstalledTheme | null;
  scheme: string | null;
  colorOverrides: Record<string, string>;
  snippets: CssSnippet[];
  extensions: InstalledExtension[];
  customCSS: string;
  creator: {key: string; name: string; bio: string; link: string};
  creations: CreationItem[];
  favorites: string[];
  playback: PlaybackSettings;
  safety: SafetySettings;
  options: RuntimeOptions;
}

export interface StoreEnvelope {
  state?: Partial<SpotShieldState>;
  cssMap?: {fetchedAt: number; map: Record<string, string>};
  remote?: {fetchedAt?: number; data?: Record<string, unknown>};
}

export interface TrackState {
  title: string;
  artist: string;
  album: string;
  artUrl: string;
  playing: boolean;
  durationMs: number;
  positionMs: number;
  hasSession: boolean;
  shuffleEnabled: boolean;
  smartShuffleEnabled: boolean;
  repeatMode: number;
}

export interface QueueItem {
  title: string;
  subtitle: string;
  uri: string;
  explicit: boolean;
}

export interface ObservedTrack {
  uri: string;
  label: string;
  shuffleEnabled: boolean;
  smartShuffleEnabled: boolean;
}

export interface PlaybackAudit {
  hasSession: boolean;
  shuffleEnabled: boolean;
  smartShuffleEnabled: boolean;
  repeatMode: number;
  orderPattern: string;
  observedTracks: ObservedTrack[];
  queue: QueueItem[];
  queueReadStatus: CapabilityStatus;
  queueAddStatus: CapabilityStatus;
  queueReorderStatus: CapabilityStatus;
  queueRestrictionReason: string;
  capabilities: {
    playPause: CapabilityStatus;
    skipNext: CapabilityStatus;
    skipPrevious: CapabilityStatus;
    shuffleControl: CapabilityStatus;
    repeatContext?: boolean;
    repeatTrack?: boolean;
    seek?: boolean;
    repeatControl: CapabilityStatus;
    sequentialPlayback: CapabilityStatus;
  };
  lastControlResult: Record<string, unknown> | null;
}

export interface AppInfo {
  connection?: string;
  version: string;
  androidApi: number;
  deviceModel: string;
  batteryUnrestricted: boolean;
  isPlaying: boolean;
  sandboxUrl: string;
}

export interface MarketplaceEntry {
  kind: 'theme' | 'extension';
  key: string;
  name: string;
  description: string;
  author: string;
  owner: string;
  repo: string;
  branch: string;
  stars: number;
  official: boolean;
  tags: string[];
  url: string;
  preview: string | null;
  usercss?: string | null;
  schemes?: string | null;
  main?: string;
  include?: string[];
}

export interface MarketplaceSnippet {
  id: string;
  title: string;
  description: string;
  code: string;
  preview?: string | null;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  notes: string[];
  detected: string[];
  package: Record<string, unknown>;
}

export type CatalogKind = 'track' | 'playlist' | 'album' | 'artist' | 'liked';

export interface CatalogItem {
  uri: string;
  id: string;
  kind: CatalogKind;
  title: string;
  subtitle: string;
  art: string;
  durationMs: number;
}

export interface CatalogResponse {
  nextOffset?: number;
  ok?: boolean;
  uri?: string;
  title?: string;
  subtitle?: string;
  art?: string;
  total?: number;
  items?: CatalogItem[];
  error?: string;
}

export type MobileShellTab = 'home' | 'search' | 'library' | 'spotshield';
