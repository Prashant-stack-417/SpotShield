import {
  NativeEventEmitter,
  NativeModules,
  Platform,
  requireNativeComponent,
  type EmitterSubscription,
  type ViewProps,
} from 'react-native';
import type {AppInfo, CatalogResponse, PlaybackAudit, TrackState} from '../types';

export interface SpotShieldNativeApi {
  getState(): Promise<string>;
  setState(patchJson: string): Promise<boolean>;
  getAppInfo(): Promise<AppInfo>;
  playerCommand(cmd: string): Promise<boolean>;
  catalogRequest(op: string, argsJson: string): Promise<string>;
  reloadPlayer(forceReload: boolean): Promise<boolean>;
  getDiagnostics(): Promise<string>;
  getPlaybackAudit(): Promise<string>;
  getTrackState(): Promise<string>;
  ensureCssMap(force: boolean): Promise<{ok: boolean; entries: number}>;
  saveBackupFile(fileName: string, content: string): Promise<boolean>;
  openBatterySettings(): Promise<boolean>;
  openLogin(): Promise<boolean>;
  clearCookies(): Promise<boolean>;
  openExternalUrl(rawUrl: string): Promise<boolean>;
  canGoBack(): Promise<boolean>;
  goBack(): Promise<boolean>;
  minimizeApp(): Promise<boolean>;
  addListener?(eventName: string): void;
  removeListeners?(count: number): void;
}

let memoryStoreJson = '{}';

const mockBridge: SpotShieldNativeApi = {
  getState: async () => memoryStoreJson,
  setState: async (patchJson: string) => {
    try {
      const current = JSON.parse(memoryStoreJson || '{}') as Record<string, unknown>;
      const patch = JSON.parse(patchJson || '{}') as Record<string, unknown>;
      memoryStoreJson = JSON.stringify({...current, ...patch});
      return true;
    } catch {
      return false;
    }
  },
  getAppInfo: async () => ({
    version: '1.0.0',
    androidApi: 36,
    deviceModel: Platform.OS === 'android' ? 'Android' : 'Preview',
    batteryUnrestricted: false,
    isPlaying: false,
    sandboxUrl: 'https://appassets.androidplatform.net/ui/ext-sandbox.html',
  }),
  playerCommand: async () => false,
  catalogRequest: async () => '{"error":"Native player unavailable"}',
  reloadPlayer: async () => false,
  getDiagnostics: async () => 'SpotShield Web 1.0.0 (native bridge unavailable)',
  getPlaybackAudit: async () => '{}',
  getTrackState: async () => '{}',
  ensureCssMap: async () => ({ok: false, entries: 0}),
  saveBackupFile: async () => false,
  openBatterySettings: async () => false,
  openLogin: async () => false,
  clearCookies: async () => false,
  openExternalUrl: async () => false,
  canGoBack: async () => false,
  goBack: async () => false,
  minimizeApp: async () => false,
};

const rawNative = NativeModules.SpotShieldBridge as SpotShieldNativeApi | undefined;
export const isNativeAvailable = Boolean(rawNative && Platform.OS === 'android');
const bridge: SpotShieldNativeApi = rawNative || mockBridge;
const emitter = rawNative ? new NativeEventEmitter(rawNative as any) : null;

export const EMPTY_TRACK: TrackState = {
  title: '',
  artist: '',
  album: '',
  artUrl: '',
  playing: false,
  durationMs: 0,
  positionMs: 0,
  hasSession: false,
  shuffleEnabled: false,
  smartShuffleEnabled: false,
  repeatMode: 0,
};

export const EMPTY_AUDIT: PlaybackAudit = {
  hasSession: false,
  shuffleEnabled: false,
  smartShuffleEnabled: false,
  repeatMode: 0,
  orderPattern: 'INSUFFICIENT_DATA',
  observedTracks: [],
  queue: [],
  queueReadStatus: 'UNKNOWN',
  queueAddStatus: 'UNKNOWN',
  queueReorderStatus: 'UNKNOWN',
  queueRestrictionReason: '',
  capabilities: {
    playPause: 'UNKNOWN',
    skipNext: 'UNKNOWN',
    skipPrevious: 'UNKNOWN',
    shuffleControl: 'UNKNOWN',
    repeatControl: 'UNKNOWN',
    sequentialPlayback: 'UNKNOWN',
  },
  lastControlResult: null,
};

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const SpotShieldBridge = {
  isNativeAvailable,
  getState: () => bridge.getState(),
  setState: (patch: Record<string, unknown>) => bridge.setState(JSON.stringify(patch)),
  getAppInfo: () => bridge.getAppInfo(),
  playerCommand: (cmd: string) => bridge.playerCommand(cmd),
  catalogRequest: async (
    op: 'home' | 'library' | 'likedTracks' | 'playlistTracks' | 'search' | 'profile' | 'play' | 'artist' | 'control' | 'recents' | 'webSearch',
    args: Record<string, unknown> = {},
  ): Promise<CatalogResponse> => {
    let raw: string;
    try {
      raw = await bridge.catalogRequest(op, JSON.stringify(args));
    } catch {
      return {error: 'Player disconnected. Please retry.'};
    }
    return safeJsonParse<CatalogResponse>(raw, {error: 'Invalid response from player bridge.'});
  },
  reloadPlayer: (forceReload = true) => bridge.reloadPlayer(forceReload),
  getDiagnostics: () => bridge.getDiagnostics(),
  getPlaybackAudit: async (): Promise<PlaybackAudit> => {
    const raw = await bridge.getPlaybackAudit();
    const parsed = safeJsonParse<Partial<PlaybackAudit>>(raw, {});
    return {
      ...EMPTY_AUDIT,
      ...parsed,
      capabilities: {
        ...EMPTY_AUDIT.capabilities,
        ...(parsed.capabilities || {}),
      },
      observedTracks: Array.isArray(parsed.observedTracks) ? parsed.observedTracks : [],
      queue: Array.isArray(parsed.queue) ? parsed.queue : [],
    };
  },
  getTrackState: async (): Promise<TrackState> => {
    const raw = await bridge.getTrackState();
    return {...EMPTY_TRACK, ...safeJsonParse<Partial<TrackState>>(raw, {})};
  },
  ensureCssMap: (force = false) => bridge.ensureCssMap(force),
  saveBackupFile: (fileName: string, content: string) => bridge.saveBackupFile(fileName, content),
  openBatterySettings: () => bridge.openBatterySettings(),
  openLogin: () => bridge.openLogin(),
  clearCookies: () => bridge.clearCookies(),
  openExternalUrl: (rawUrl: string) => bridge.openExternalUrl(rawUrl),
  canGoBack: () => bridge.canGoBack(),
  goBack: () => bridge.goBack(),
  minimizeApp: () => bridge.minimizeApp(),
  subscribe(event: string, listener: (raw: string) => void): EmitterSubscription | null {
    if (!emitter) return null;
    return emitter.addListener(event, payload => {
      listener(typeof payload === 'string' ? payload : String(payload));
    });
  },
};

export const NativePlayerView = isNativeAvailable
  ? requireNativeComponent<ViewProps>('SpotShieldPlayerView')
  : null;
