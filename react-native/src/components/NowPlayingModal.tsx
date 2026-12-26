import React, {type ComponentRef, useEffect, useMemo, useRef, useState} from 'react';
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
import {colors, formatMs, radius, touchTarget} from '../theme';
import type {PlaybackAudit, TrackState} from '../types';
import {Badge} from './Primitives';

export function NowPlayingModal({
  visible,
  track,
  audit,
  onClose,
  onCommand,
  onOpenQueue,
}: {
  visible: boolean;
  track: TrackState;
  audit: PlaybackAudit;
  onClose: () => void;
  onCommand: (cmd: string) => void;
  onOpenQueue: () => void;
}) {
  const {height, width} = useWindowDimensions();
  const isLandscape = width >= 620 && height <= 500;
  const [barWidth, setBarWidth] = useState(1);
  const [scrubMs, setScrubMs] = useState<number | null>(null);
  const [pendingSeekMs, setPendingSeekMs] = useState<number | null>(null);
  const seekBarRef = useRef<ComponentRef<typeof View> | null>(null);
  const seekBarPageX = useRef(0);
  const seekBarWidth = useRef(1);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipeFired = useRef(false);

  useEffect(() => {
    return () => {
      if (pendingTimer.current) clearTimeout(pendingTimer.current);
    };
  }, []);

  const canShuffle = audit.capabilities.shuffleControl === 'SUPPORTED';
  const canRepeat = audit.capabilities.repeatControl === 'SUPPORTED';
  const canPrev = audit.capabilities.skipPrevious !== 'PREMIUM_RESTRICTED';
  const canNext = audit.capabilities.skipNext !== 'PREMIUM_RESTRICTED';

  const displayPos = scrubMs ?? pendingSeekMs ?? track.positionMs;
  const progress =
    track.durationMs > 0
      ? Math.max(0, Math.min(1, displayPos / track.durationMs))
      : 0;

  const measureSeekBar = () => {
    seekBarRef.current?.measureInWindow?.((x, _y, w) => {
      if (Number.isFinite(x)) seekBarPageX.current = x;
      if (Number.isFinite(w) && w > 0) {
        seekBarWidth.current = w;
        setBarWidth(w);
      }
    });
  };

  const computeSeekTarget = (pageX: number, fallbackLocationX: number) => {
    const w = Math.max(1, seekBarWidth.current || barWidth);
    const rawX = Number.isFinite(pageX) && seekBarPageX.current > 0
      ? pageX - seekBarPageX.current
      : fallbackLocationX;
    const clamped = Math.max(0, Math.min(w, rawX));
    return Math.round((clamped / w) * track.durationMs);
  };

  const seekResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => track.durationMs > 0,
        onStartShouldSetPanResponderCapture: () => track.durationMs > 0,
        onMoveShouldSetPanResponder: () => track.durationMs > 0,
        onMoveShouldSetPanResponderCapture: () => track.durationMs > 0,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: evt => {
          measureSeekBar();
          const target = computeSeekTarget(evt.nativeEvent.pageX, evt.nativeEvent.locationX);
          setScrubMs(target);
        },
        onPanResponderMove: evt => {
          const target = computeSeekTarget(evt.nativeEvent.pageX, evt.nativeEvent.locationX);
          setScrubMs(target);
        },
        onPanResponderRelease: evt => {
          const target = computeSeekTarget(evt.nativeEvent.pageX, evt.nativeEvent.locationX);
          setScrubMs(null);
          setPendingSeekMs(target);
          if (pendingTimer.current) clearTimeout(pendingTimer.current);
          pendingTimer.current = setTimeout(() => setPendingSeekMs(null), 1500);
          onCommand(`seek:${target}`);
        },
        onPanResponderTerminate: () => setScrubMs(null),
      }),
    [barWidth, onCommand, track.durationMs],
  );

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

  const repeatLabel =
    audit.repeatMode === 2 ? 'Repeat 1' : audit.repeatMode === 1 ? 'Repeat All' : 'Repeat';
  const artSize = isLandscape
    ? Math.min(200, Math.max(140, height - 130))
    : Math.min(width - 56, Math.max(180, height * 0.42));

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} transparent={false}>
      <View style={styles.screen}>
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={onClose}
            style={styles.iconBtn}
            accessibilityLabel="Collapse Now Playing">
            <Text style={styles.iconText}>⌄</Text>
          </TouchableOpacity>
          <View style={styles.topCenter}>
            <Text style={styles.topTitle}>Now Playing</Text>
            <Text numberOfLines={1} style={styles.topSub}>
              {track.album || 'Spotify Web Player'}
            </Text>
          </View>
          <TouchableOpacity
            onPress={onOpenQueue}
            style={styles.iconBtn}
            accessibilityLabel="Open Queue">
            <Text style={styles.iconText}>☰</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.body,
            isLandscape && styles.bodyLandscape,
          ]}>
          <View
            {...artworkSwipe.panHandlers}
            style={[styles.artBox, {width: artSize, height: artSize}]}>
            {track.artUrl ? (
              <Image source={{uri: track.artUrl}} style={styles.artImg} />
            ) : (
              <View style={styles.artPlaceholder}>
                <Text style={styles.artPlaceholderIcon}>♪</Text>
              </View>
            )}
          </View>

          <View style={styles.panel}>
            <View style={styles.metaRow}>
              <View style={styles.metaText}>
                <Text numberOfLines={2} style={styles.trackTitle}>
                  {track.title || 'Not Playing'}
                </Text>
                <Text numberOfLines={1} style={styles.trackArtist}>
                  {track.artist || 'Open Spotify Player to start playback'}
                </Text>
              </View>
            </View>

            <View style={styles.capsRow}>
              <Badge
                label={canShuffle ? 'Shuffle ready' : 'Shuffle restricted'}
                tone={canShuffle ? 'ok' : 'warn'}
              />
              <Badge
                label={canRepeat ? repeatLabel : 'Repeat restricted'}
                tone={canRepeat ? 'ok' : 'warn'}
              />
            </View>

            <View style={styles.seekSection}>
              <View
                ref={seekBarRef}
                onLayout={e => {
                  const w = Math.max(1, e.nativeEvent.layout.width);
                  seekBarWidth.current = w;
                  setBarWidth(w);
                  measureSeekBar();
                }}
                {...seekResponder.panHandlers}
                style={styles.seekHit}>
                <View pointerEvents="none" style={styles.seekTrack}>
                  <View
                    pointerEvents="none"
                    style={[styles.seekFill, {width: `${Math.round(progress * 1000) / 10}%`}]}
                  />
                  <View
                    pointerEvents="none"
                    style={[styles.seekThumb, {left: `${Math.round(progress * 1000) / 10}%`}]}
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
                style={[styles.ctrlBtn, !canShuffle && styles.dim]}>
                <Text
                  style={[
                    styles.ctrlSymbol,
                    audit.shuffleEnabled && styles.ctrlActive,
                  ]}>
                  ⇄
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={!canPrev}
                onPress={() => onCommand('prev')}
                accessibilityLabel="Previous track"
                style={[styles.ctrlBtn, !canPrev && styles.dim]}>
                <Text style={styles.ctrlSymbol}>⏮</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => onCommand('toggle')}
                accessibilityLabel={track.playing ? 'Pause' : 'Play'}
                style={styles.playBtn}>
                <Text style={styles.playSymbol}>{track.playing ? '❚❚' : '▶'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={!canNext}
                onPress={() => onCommand('next')}
                accessibilityLabel="Next track"
                style={[styles.ctrlBtn, !canNext && styles.dim]}>
                <Text style={styles.ctrlSymbol}>⏭</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={!canRepeat}
                onPress={() => onCommand(`cmd-repeat-${(audit.repeatMode + 1) % 3}`)}
                accessibilityLabel="Cycle repeat"
                style={[styles.ctrlBtn, !canRepeat && styles.dim]}>
                <Text
                  style={[
                    styles.ctrlSymbol,
                    audit.repeatMode > 0 && styles.ctrlActive,
                  ]}>
                  {audit.repeatMode === 2 ? '↻1' : '↻'}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.swipeHint}>Swipe artwork left/right to skip tracks</Text>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  topCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  topTitle: {
    color: colors.text,
    fontSize: 13.5,
    fontWeight: '700',
  },
  topSub: {
    color: colors.subtext,
    fontSize: 11.5,
  },
  iconBtn: {
    width: touchTarget.min,
    height: touchTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '600',
  },
  body: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 20,
  },
  bodyLandscape: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
  },
  artBox: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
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
  artPlaceholderIcon: {
    color: colors.accent,
    fontSize: 56,
  },
  panel: {
    width: '100%',
    maxWidth: 420,
    flexShrink: 1,
    gap: 14,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  metaText: {
    flex: 1,
    gap: 4,
  },
  trackTitle: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '800',
  },
  trackArtist: {
    color: colors.subtext,
    fontSize: 14.5,
    fontWeight: '500',
  },
  capsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  seekSection: {
    gap: 4,
  },
  seekHit: {
    height: 36,
    justifyContent: 'center',
  },
  seekTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.18)',
    justifyContent: 'center',
  },
  seekFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.accent,
  },
  seekThumb: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    marginLeft: -7,
    backgroundColor: colors.text,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeText: {
    color: colors.subtext,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  ctrlBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlSymbol: {
    color: colors.text,
    fontSize: 21,
    fontWeight: '700',
  },
  ctrlActive: {
    color: colors.accent,
  },
  playBtn: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playSymbol: {
    color: colors.accentText,
    fontSize: 24,
    fontWeight: '800',
  },
  swipeHint: {
    color: colors.muted,
    fontSize: 11.5,
    textAlign: 'center',
  },
  dim: {
    opacity: 0.32,
  },
});
