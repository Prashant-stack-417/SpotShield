import { ToastBanner } from './Primitives';
import { themedStyles } from '../playerTheme';
import React, { type ComponentRef, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Modal,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { formatMs, touchTarget } from '../theme';
import type { PlaybackAudit, TrackState } from '../types';
import {
  ChevronDownIcon,
  MusicNoteIcon,
  PauseIcon,
  PlayIcon,
  QueueIcon,
  RepeatIcon,
  ShuffleIcon,
  SkipNextIcon,
  SkipPrevIcon,
} from './Icons';

export function NowPlayingModal({
  toast,
  visible,
  track,
  audit,
  onClose,
  onCommand,
  onOpenQueue,
}: {
  toast?: { msg: string; isError?: boolean } | null;
  visible: boolean;
  track: TrackState;
  audit: PlaybackAudit;
  onClose: () => void;
  onCommand: (cmd: string) => void;
  onOpenQueue: () => void;
}) {
  const styles = useStyles();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const { height, width } = useWindowDimensions();
  const isLandscape = width > height && height <= 540;
  const [scrubMs, setScrubMs] = useState<number | null>(null);
  const [pendingSeekMs, setPendingSeekMs] = useState<number | null>(null);
  const seekBarRef = useRef<ComponentRef<typeof View> | null>(null);
  const seekBarPageX = useRef(0);
  const seekBarWidth = useRef(1);
  const durationRef = useRef(track.durationMs);
  durationRef.current = audit.capabilities.seek === false ? 0 : track.durationMs;
  useEffect(() => {
    setPendingSeekMs(null);
    setScrubMs(null);
  }, [track.title, track.artist, visible]);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipeFired = useRef(false);

  useEffect(() => {
    return () => {
      if (pendingTimer.current) clearTimeout(pendingTimer.current);
    };
  }, []);

  const canToggle = audit.hasSession || track.hasSession || audit.capabilities.playPause === 'SUPPORTED';
  const canShuffle = audit.capabilities.shuffleControl === 'SUPPORTED';
  const canRepeat = audit.capabilities.repeatControl === 'SUPPORTED';
  const modes = [0];
  if (audit.capabilities.repeatContext !== false) modes.push(1);
  if (audit.capabilities.repeatTrack !== false) modes.push(2);
  const nextRepeat = modes[(modes.indexOf(audit.repeatMode) + 1) % modes.length];
  const canPrev = audit.capabilities.skipPrevious === 'SUPPORTED';
  const canNext = audit.capabilities.skipNext === 'SUPPORTED';

  const displayPos = scrubMs ?? pendingSeekMs ?? track.positionMs;
  const progress =
    track.durationMs > 0 ? Math.max(0, Math.min(1, displayPos / track.durationMs)) : 0;

  const measureSeekBar = () => {
    seekBarRef.current?.measureInWindow?.((x, _y, w) => {
      if (Number.isFinite(x)) seekBarPageX.current = x;
      if (Number.isFinite(w) && w > 0) {
        seekBarWidth.current = w;
      }
    });
  };

  const seekResponder = useMemo(() => {
    const resolveTarget = (pageX: number, fallbackLocationX: number) => {
      const dur = durationRef.current;
      const w = Math.max(1, seekBarWidth.current);
      const rawX =
        Number.isFinite(pageX) && seekBarPageX.current > 0
          ? pageX - seekBarPageX.current
          : fallbackLocationX;
      const clamped = Math.max(0, Math.min(w, rawX));
      return Math.round((clamped / w) * dur);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => durationRef.current > 0,
      onStartShouldSetPanResponderCapture: () => durationRef.current > 0,
      onMoveShouldSetPanResponder: () => durationRef.current > 0,
      onMoveShouldSetPanResponderCapture: () => durationRef.current > 0,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: evt => {
        measureSeekBar();
        const target = resolveTarget(evt.nativeEvent.pageX, evt.nativeEvent.locationX);
        setScrubMs(target);
      },
      onPanResponderMove: evt => {
        const target = resolveTarget(evt.nativeEvent.pageX, evt.nativeEvent.locationX);
        setScrubMs(target);
      },
      onPanResponderRelease: evt => {
        const target = resolveTarget(evt.nativeEvent.pageX, evt.nativeEvent.locationX);
        setScrubMs(null);
        setPendingSeekMs(target);
        if (pendingTimer.current) clearTimeout(pendingTimer.current);
        pendingTimer.current = setTimeout(() => setPendingSeekMs(null), 1500);
        onCommand(`seek:${target}`);
      },
      onPanResponderTerminate: () => setScrubMs(null),
    });
  }, [onCommand]);

  const artworkSwipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > 22 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
        onPanResponderGrant: () => {
          swipeFired.current = false;
        },
        onPanResponderRelease: (_, g) => {
          if (swipeFired.current) return;
          if (g.dx <= -55 && canNext) {
            swipeFired.current = true;
            onCommand('next');
          } else if (g.dx >= 55 && canPrev) {
            swipeFired.current = true;
            onCommand('prev');
          }
        },
      }),
    [canNext, canPrev, onCommand],
  );

  const nextTrack = audit.queue && audit.queue.length > 0 ? audit.queue[0] : null;
  const artSize = isLandscape
    ? Math.min(200, Math.max(140, height - 130))
    : Math.min(width - 48, Math.max(220, height * 0.42));

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} transparent={false}>
      <View style={styles.screen}>
        {track.artUrl ? (
          <Image
            source={{ uri: track.artUrl }}
            blurRadius={34}
            resizeMode="cover"
            style={styles.backdropImg}
          />
        ) : null}
        <View pointerEvents="none" style={styles.scrimTop} />
        <View pointerEvents="none" style={styles.scrimBottom} />

        <View style={[styles.inner, { paddingTop: insets.top, paddingBottom: insets.bottom + 8 }]}>
          <View style={styles.topBar}>
            <TouchableOpacity
              onPress={onClose}
              style={styles.iconBtn}
              accessibilityLabel="Collapse Now Playing"
            >
              <ChevronDownIcon color="#ffffff" size={24} />
            </TouchableOpacity>
            <View style={styles.topCenter}>
              <Text style={styles.topOverline}>PLAYING FROM</Text>
              <Text numberOfLines={1} style={styles.topTitle}>
                {track.album || 'Spotify Web Player'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onOpenQueue}
              style={styles.iconBtn}
              accessibilityLabel="Open Queue"
            >
              <QueueIcon color="#ffffff" size={20} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={[styles.body, isLandscape && styles.bodyLandscape]}>
            <View
              {...artworkSwipe.panHandlers}
              style={[styles.artBox, { width: artSize, height: artSize }]}
            >
              {track.artUrl ? (
                <Image source={{ uri: track.artUrl }} style={styles.artImg} />
              ) : (
                <View style={styles.artPlaceholder}>
                  <MusicNoteIcon color="#b3b3b3" size={64} />
                </View>
              )}
            </View>

            <View style={styles.panel}>
              <View style={styles.metaRow}>
                <View style={styles.metaText}>
                  <Text numberOfLines={1} style={styles.trackTitle}>
                    {track.title || 'Not Playing'}
                  </Text>
                  <Text numberOfLines={1} style={styles.trackArtist}>
                    {track.artist || 'Open Spotify Player to start playback'}
                  </Text>
                </View>
              </View>

              <View style={styles.seekSection}>
                <View
                  ref={seekBarRef}
                  onLayout={e => {
                    const w = Math.max(1, e.nativeEvent.layout.width);
                    seekBarWidth.current = w;
                    measureSeekBar();
                  }}
                  {...seekResponder.panHandlers}
                  style={styles.seekHit}
                >
                  <View pointerEvents="none" style={styles.seekTrack}>
                    <View
                      pointerEvents="none"
                      style={[styles.seekFill, { width: `${Math.round(progress * 1000) / 10}%` }]}
                    />
                    <View
                      pointerEvents="none"
                      style={[styles.seekThumb, { left: `${Math.round(progress * 1000) / 10}%` }]}
                    />
                  </View>
                </View>
                <View style={styles.timeRow}>
                  <Text style={styles.timeText}>{formatMs(displayPos)}</Text>
                  <Text style={styles.timeText}>{formatMs(track.durationMs)}</Text>
                </View>
              </View>

              <View style={styles.controls}>
                <TouchableOpacity
                  disabled={!canShuffle}
                  onPress={() =>
                    onCommand(audit.shuffleEnabled ? 'cmd-shuffle-off' : 'cmd-shuffle-on')
                  }
                  accessibilityLabel="Toggle shuffle"
                  style={[styles.ctrlBtn, !canShuffle && styles.dim]}
                >
                  <ShuffleIcon color={audit.shuffleEnabled ? '#1ed760' : '#ffffff'} size={22} />
                  {audit.shuffleEnabled ? <View style={styles.activeDot} /> : null}
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={!canPrev}
                  onPress={() => onCommand('prev')}
                  accessibilityLabel="Previous track"
                  style={[styles.ctrlBtn, !canPrev && styles.dim]}
                >
                  <SkipPrevIcon color="#ffffff" size={28} />
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={!canToggle}
                  onPress={() => onCommand('toggle')}
                  accessibilityLabel={track.playing ? 'Pause' : 'Play'}
                  style={styles.playBtn}
                >
                  {track.playing ? (
                    <PauseIcon color="#000000" size={26} />
                  ) : (
                    <PlayIcon color="#000000" size={26} />
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={!canNext}
                  onPress={() => onCommand('next')}
                  accessibilityLabel="Next track"
                  style={[styles.ctrlBtn, !canNext && styles.dim]}
                >
                  <SkipNextIcon color="#ffffff" size={28} />
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={!canRepeat}
                  onPress={() => onCommand(`cmd-repeat-${nextRepeat}`)}
                  accessibilityLabel="Cycle repeat"
                  style={[styles.ctrlBtn, !canRepeat && styles.dim]}
                >
                  <RepeatIcon color={audit.repeatMode > 0 ? '#1ed760' : '#ffffff'} size={22} />
                  {audit.repeatMode === 2 ? (
                    <Text style={styles.repeatOne}>1</Text>
                  ) : audit.repeatMode === 1 ? (
                    <View style={styles.activeDot} />
                  ) : null}
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                activeOpacity={0.82}
                onPress={onOpenQueue}
                style={styles.upNextCard}
              >
                <View style={styles.upNextHeader}>
                  <Text style={styles.upNextLabel}>Up next</Text>
                  <QueueIcon color="#ffffff" size={16} />
                </View>
                <Text numberOfLines={1} style={styles.upNextTitle}>
                  {nextTrack
                    ? `${nextTrack.title}${nextTrack.subtitle ? ` · ${nextTrack.subtitle}` : ''}`
                    : 'View queue'}
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
        <ToastBanner toast={toast ?? null} />
      </View>
    </Modal>
  );
}

const useStyles = themedStyles(palette =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: palette.bg,
    },
    backdropImg: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      width: '100%',
      height: '100%',
      opacity: 0.65,
    },
    scrimTop: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: '45%',
      backgroundColor: 'rgba(0,0,0,0.36)',
    },
    scrimBottom: {
      position: 'absolute',
      top: '35%',
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0,0,0,0.68)',
    },
    inner: {
      flex: 1,
    },
    topBar: {
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 8,
    },
    topCenter: {
      flex: 1,
      alignItems: 'center',
      paddingHorizontal: 8,
      gap: 1,
    },
    topOverline: {
      color: 'rgba(255,255,255,0.78)',
      fontSize: 10.5,
      fontWeight: '600',
      letterSpacing: 1,
    },
    topTitle: {
      color: palette.text,
      fontSize: 13.5,
      fontWeight: '700',
    },
    iconBtn: {
      width: touchTarget.min,
      height: touchTarget.min,
      alignItems: 'center',
      justifyContent: 'center',
    },
    body: {
      flexGrow: 1,
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 22,
      paddingTop: 14,
      paddingBottom: 14,
      gap: 20,
    },
    bodyLandscape: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 28,
    },
    artBox: {
      borderRadius: 8,
      overflow: 'hidden',
      backgroundColor: palette.card,
      elevation: 14,
    },
    artImg: {
      width: '100%',
      height: '100%',
    },
    artPlaceholder: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    panel: {
      width: '100%',
      maxWidth: 420,
      gap: 14,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    metaText: {
      flex: 1,
      gap: 3,
    },
    trackTitle: {
      color: palette.text,
      fontSize: 23,
      fontWeight: '800',
      letterSpacing: -0.3,
    },
    trackArtist: {
      color: 'rgba(255,255,255,0.76)',
      fontSize: 15.5,
      fontWeight: '500',
    },
    seekSection: {
      gap: 2,
    },
    seekHit: {
      height: 32,
      justifyContent: 'center',
    },
    seekTrack: {
      height: 3.5,
      borderRadius: 2,
      backgroundColor: 'rgba(255,255,255,0.28)',
      justifyContent: 'center',
    },
    seekFill: {
      height: 3.5,
      borderRadius: 2,
      backgroundColor: '#ffffff',
    },
    seekThumb: {
      position: 'absolute',
      width: 12,
      height: 12,
      borderRadius: 6,
      marginLeft: -6,
      backgroundColor: '#ffffff',
    },
    timeRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    timeText: {
      color: 'rgba(255,255,255,0.72)',
      fontSize: 11.5,
      fontVariant: ['tabular-nums'],
    },
    controls: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    ctrlBtn: {
      width: 50,
      height: 50,
      borderRadius: 25,
      alignItems: 'center',
      justifyContent: 'center',
    },
    activeDot: {
      position: 'absolute',
      bottom: 6,
      width: 4,
      height: 4,
      borderRadius: 2,
      backgroundColor: palette.accent,
    },
    repeatOne: {
      position: 'absolute',
      color: palette.accent,
      fontSize: 9,
      fontWeight: '900',
    },
    playBtn: {
      width: 66,
      height: 66,
      borderRadius: 33,
      backgroundColor: '#ffffff',
      alignItems: 'center',
      justifyContent: 'center',
    },
    upNextCard: {
      backgroundColor: 'rgba(255,255,255,0.12)',
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 4,
      marginTop: 6,
    },
    upNextHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    upNextLabel: {
      color: palette.text,
      fontSize: 14.5,
      fontWeight: '800',
    },
    upNextTitle: {
      color: 'rgba(255,255,255,0.82)',
      fontSize: 13,
    },
    dim: {
      opacity: 0.32,
    },
  }),
);
