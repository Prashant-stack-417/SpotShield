import React from 'react';
import {Image, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {colors, radius, touchTarget} from '../theme';
import type {TrackState} from '../types';

export function MiniPlayer({
  track,
  onOpenNowPlaying,
  onTogglePlay,
  onNext,
}: {
  track: TrackState;
  onOpenNowPlaying: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
}) {
  const ratio =
    track.durationMs > 0
      ? Math.max(0, Math.min(1, track.positionMs / track.durationMs))
      : 0;

  return (
    <View style={styles.wrap}>
      <TouchableOpacity
        style={styles.main}
        activeOpacity={0.85}
        onPress={onOpenNowPlaying}
        accessibilityRole="button"
        accessibilityLabel="Open Now Playing">
        {track.artUrl ? (
          <Image source={{uri: track.artUrl}} style={styles.art} />
        ) : (
          <View style={[styles.art, styles.artFallback]}>
            <Text style={styles.artGlyph}>♪</Text>
          </View>
        )}
        <View style={styles.meta}>
          <Text numberOfLines={1} style={styles.title}>
            {track.title || 'Spotify Ready'}
          </Text>
          <Text numberOfLines={1} style={styles.artist}>
            {track.artist || 'Tap to open Now Playing'}
          </Text>
        </View>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={onTogglePlay}
        style={styles.ctrlBtn}
        accessibilityRole="button"
        accessibilityLabel={track.playing ? 'Pause' : 'Play'}>
        <Text style={styles.ctrlIcon}>{track.playing ? '❚❚' : '▶'}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={onNext}
        style={styles.ctrlBtn}
        accessibilityRole="button"
        accessibilityLabel="Next track">
        <Text style={styles.ctrlIcon}>⏭</Text>
      </TouchableOpacity>

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, {width: `${Math.round(ratio * 100)}%`}]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#16241b',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    marginHorizontal: 10,
    marginBottom: 6,
    paddingHorizontal: 8,
    minHeight: 58,
    overflow: 'hidden',
  },
  main: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  art: {
    width: 42,
    height: 42,
    borderRadius: 6,
    backgroundColor: '#0e1611',
  },
  artFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  artGlyph: {
    color: colors.accent,
    fontSize: 18,
    fontWeight: '700',
  },
  meta: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: colors.text,
    fontSize: 13.5,
    fontWeight: '700',
  },
  artist: {
    color: colors.subtext,
    fontSize: 12,
    marginTop: 1,
  },
  ctrlBtn: {
    width: touchTarget.min,
    height: touchTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlIcon: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  progressFill: {
    height: 2,
    backgroundColor: colors.accent,
  },
});
