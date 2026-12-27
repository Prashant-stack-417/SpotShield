import { useCallback, useEffect, useRef, useState } from 'react';
import { readSettings } from '../core/backup';
import { spicetifyCore } from '../core/spicetifyCore';
import {
  EMPTY_AUDIT,
  EMPTY_TRACK,
  safeJsonParse,
  SpotShieldBridge,
} from '../native/SpotShieldBridge';
import type { AppInfo, PlaybackAudit, SpotShieldState, StoreEnvelope, TrackState } from '../types';

export function useSpotShieldState(onOpenDashboard: () => void) {
  const [state, setState] = useState<SpotShieldState>(() => spicetifyCore.normalizeState(null));
  const stateRef = useRef<SpotShieldState>(state);
  const writes = useRef(Promise.resolve());
  const pending = useRef(0);
  const [connection, setConnection] = useState('loading');
  const [generation, setGeneration] = useState(0);
  const clearSession = useCallback(() => {
    setTrack(EMPTY_TRACK);
    setAudit(EMPTY_AUDIT);
    setConnection('login');
  }, []);
  const [cssMapCount, setCssMapCount] = useState(0);
  const [track, setTrack] = useState<TrackState>(EMPTY_TRACK);
  const [audit, setAudit] = useState<PlaybackAudit>(EMPTY_AUDIT);
  const [appInfo, setAppInfo] = useState<AppInfo>({
    version: '1.0.0',
    androidApi: 36,
    deviceModel: 'Android',
    batteryUnrestricted: false,
    isPlaying: false,
    sandboxUrl: 'https://appassets.androidplatform.net/ui/ext-sandbox.html',
  });
  const [diagnostics, setDiagnostics] = useState('Loading diagnostics...');
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string, isError = false) => {
    setToast({ msg, isError });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), isError ? 5000 : 2800);
  }, []);

  const applyEnvelope = useCallback(
    (raw: string) => {
      const env = safeJsonParse<StoreEnvelope>(raw, {});
      if (!pending.current) {
        try {
          const next = readSettings(env.state);
          stateRef.current = next;
          setState(next);
        } catch {
          showToast('Invalid saved settings. Using the last valid settings.', true);
        }
      }
      const mapObj = env.cssMap?.map;
      setCssMapCount(mapObj ? Object.keys(mapObj).length : 0);
    },
    [showToast],
  );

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
    let receivedConnection = false;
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
        if (info.connection && !receivedConnection) setConnection(info.connection);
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
        setTrack({ ...EMPTY_TRACK, ...safeJsonParse<Partial<TrackState>>(raw, {}) });
      }),
      SpotShieldBridge.subscribe('spotshield:playback', raw => {
        const parsed = safeJsonParse<Partial<PlaybackAudit>>(raw, {});
        setAudit(prev => ({
          ...prev,
          ...parsed,
          capabilities: { ...prev.capabilities, ...(parsed.capabilities || {}) },
          observedTracks: Array.isArray(parsed.observedTracks)
            ? parsed.observedTracks
            : prev.observedTracks,
          queue: Array.isArray(parsed.queue) ? parsed.queue : prev.queue,
        }));
      }),
      SpotShieldBridge.subscribe('spotshield:stateChanged', raw => {
        applyEnvelope(raw);
      }),
      SpotShieldBridge.subscribe('spotshield:openDashboard', () => {
        onOpenDashboard();
      }),
      SpotShieldBridge.subscribe('spotshield:connection', status => {
        receivedConnection = true;
        setConnection(status);
        if (status === 'ready') setGeneration(v => v + 1);
        if (status === 'login') clearSession();
      }),
      SpotShieldBridge.subscribe('spotshield:rendererGone', () => {
        showToast('Player interrupted. Reconnecting…', true);
      }),
    ];

    return () => {
      active = false;
      if (toastTimer.current) clearTimeout(toastTimer.current);
      subs.forEach(s => s?.remove());
    };
  }, [applyEnvelope, onOpenDashboard, showToast, clearSession]);

  // Serialize writes so a failed save never becomes the base of a later update.
  const updateState = useCallback(
    (updater: (prev: SpotShieldState) => SpotShieldState) => {
      pending.current++;
      const save = writes.current
        .then(async () => {
          const next = spicetifyCore.normalizeState(updater(stateRef.current));
          if (!(await SpotShieldBridge.setState({ state: next }))) throw new Error('Save failed');
          stateRef.current = next;
          setState(next);
        })
        .finally(() => {
          pending.current--;
        });
      writes.current = save.catch(() =>
        showToast('Settings could not be saved. Previous values retained.', true),
      );
      return save;
    },
    [showToast],
  );

  const resetAll = useCallback(async () => {
    try {
      await updateState(() => spicetifyCore.normalizeState(null));
      await SpotShieldBridge.reloadPlayer(true);
      showToast('Reset SpotShield settings to defaults.');
    } catch {
      /* save failures are reported by updateState */
    }
  }, [showToast, updateState]);

  return {
    state,
    connection,
    generation,
    clearSession,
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
