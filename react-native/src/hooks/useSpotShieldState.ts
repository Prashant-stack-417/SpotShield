import {useCallback, useEffect, useRef, useState} from 'react';
import {spicetifyCore} from '../core/spicetifyCore';
import {
  EMPTY_AUDIT,
  EMPTY_TRACK,
  safeJsonParse,
  SpotShieldBridge,
} from '../native/SpotShieldBridge';
import type {
  AppInfo,
  PlaybackAudit,
  SpotShieldState,
  StoreEnvelope,
  TrackState,
} from '../types';

export function useSpotShieldState(onOpenDashboard: () => void) {
  const [state, setState] = useState<SpotShieldState>(() => spicetifyCore.normalizeState(null));
  const stateRef = useRef<SpotShieldState>(state);
  stateRef.current = state;
  const [cssMapCount, setCssMapCount] = useState(0);
  const [track, setTrack] = useState<TrackState>(EMPTY_TRACK);
  const [audit, setAudit] = useState<PlaybackAudit>(EMPTY_AUDIT);
  const [appInfo, setAppInfo] = useState<AppInfo>({
    version: '3.1.0',
    androidApi: 36,
    deviceModel: 'Android',
    batteryUnrestricted: false,
    isPlaying: false,
    sandboxUrl: 'https://appassets.androidplatform.net/ui/ext-sandbox.html',
  });
  const [diagnostics, setDiagnostics] = useState('Loading diagnostics...');
  const [toast, setToast] = useState<{msg: string; isError?: boolean} | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string, isError = false) => {
    setToast({msg, isError});
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), isError ? 5000 : 2800);
  }, []);

  const applyEnvelope = useCallback((raw: string) => {
    const env = safeJsonParse<StoreEnvelope>(raw, {});
    setState(spicetifyCore.normalizeState(env.state || null));
    const mapObj = env.cssMap?.map;
    setCssMapCount(mapObj ? Object.keys(mapObj).length : 0);
  }, []);

  const refreshDiagnostics = useCallback(async () => {
    const text = await SpotShieldBridge.getDiagnostics();
    setDiagnostics(text);
  }, []);

  const refreshAudit = useCallback(async () => {
    const next = await SpotShieldBridge.getPlaybackAudit();
    setAudit(next);
  }, []);

  const refreshAppInfo = useCallback(async () => {
    const info = await SpotShieldBridge.getAppInfo();
    setAppInfo(info);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [rawState, nextTrack, nextAudit, info, diag] = await Promise.all([
          SpotShieldBridge.getState(),
          SpotShieldBridge.getTrackState(),
          SpotShieldBridge.getPlaybackAudit(),
          SpotShieldBridge.getAppInfo(),
          SpotShieldBridge.getDiagnostics(),
        ]);
        if (!active) return;
        applyEnvelope(rawState);
        setTrack(nextTrack);
        setAudit(nextAudit);
        setAppInfo(info);
        setDiagnostics(diag);
      } catch {
        // Keep safe defaults when native bridge is unavailable (e.g., Jest).
      }
    })();

    const subs = [
      SpotShieldBridge.subscribe('spotshield:track', raw => {
        setTrack({...EMPTY_TRACK, ...safeJsonParse<Partial<TrackState>>(raw, {})});
      }),
      SpotShieldBridge.subscribe('spotshield:playback', raw => {
        const parsed = safeJsonParse<Partial<PlaybackAudit>>(raw, {});
        setAudit(prev => ({
          ...prev,
          ...parsed,
          capabilities: {...prev.capabilities, ...(parsed.capabilities || {})},
          observedTracks: Array.isArray(parsed.observedTracks) ? parsed.observedTracks : prev.observedTracks,
          queue: Array.isArray(parsed.queue) ? parsed.queue : prev.queue,
        }));
      }),
      SpotShieldBridge.subscribe('spotshield:stateChanged', raw => {
        applyEnvelope(raw);
      }),
      SpotShieldBridge.subscribe('spotshield:openDashboard', () => {
        onOpenDashboard();
      }),
      SpotShieldBridge.subscribe('spotshield:rendererGone', () => {
        showToast('Spotify player renderer stopped. Restart SpotShield to recover.', true);
      }),
    ];

    return () => {
      active = false;
      if (toastTimer.current) clearTimeout(toastTimer.current);
      subs.forEach(s => s?.remove());
    };
  }, [applyEnvelope, onOpenDashboard, showToast]);

  const updateState = useCallback(
    async (updater: (prev: SpotShieldState) => SpotShieldState) => {
      const next = spicetifyCore.normalizeState(updater(stateRef.current));
      stateRef.current = next;
      setState(next);
      await SpotShieldBridge.setState({state: next});
    },
    [],
  );

  const resetAll = useCallback(async () => {
    const clean = spicetifyCore.normalizeState(null);
    setState(clean);
    await SpotShieldBridge.setState({state: clean});
    await SpotShieldBridge.reloadPlayer(true);
    showToast('Reset SpotShield settings to defaults.');
  }, [showToast]);

  return {
    state,
    cssMapCount,
    track,
    audit,
    appInfo,
    diagnostics,
    toast,
    showToast,
    updateState,
    refreshDiagnostics,
    refreshAudit,
    refreshAppInfo,
    resetAll,
  };
}
