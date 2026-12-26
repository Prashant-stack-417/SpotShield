import React from 'react';
import {Image, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import type {TrackState} from '../types';
import {MusicNoteIcon, PauseIcon, PlayIcon, SkipNextIcon} from './Icons';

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
    <View style={styles.outer}>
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
              <MusicNoteIcon color="#b3b3b3" size={18} />
            </View>
          )}
          <View style={styles.meta}>
            <Text numberOfLines={1} style={styles.title}>
              {track.title || 'Nothing playing'}
            </Text>
            <Text numberOfLines={1} style={styles.artist}>
              {track.artist || 'Tap to open player'}
            </Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={onTogglePlay}
          style={styles.ctrlBtn}
          accessibilityRole="button"
          accessibilityLabel={track.playing ? 'Pause' : 'Play'}>
          {track.playing ? (
            <PauseIcon color="#ffffff" size={18} />
          ) : (
            <PlayIcon color="#ffffff" size={18} />
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={onNext}
          style={styles.ctrlBtn}
          accessibilityRole="button"
          accessibilityLabel="Next track">
          <SkipNextIcon color="#d4d4d4" size={18} />
        </TouchableOpacity>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, {width: `${Math.round(ratio * 100)}%`}]} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    backgroundColor: '#000000',
    paddingHorizontal: 8,
    paddingTop: 6,
    paddingBottom: 2,
  },
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#282828',
    borderRadius: 8,
    paddingLeft: 8,
    paddingRight: 2,
    minHeight: 56,
    overflow: 'hidden',
  },
  main: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  art: {
    width: 40,
    height: 40,
    borderRadius: 4,
    backgroundColor: '#1a1a1a',
  },
  artFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: '#ffffff',
    fontSize: 13.5,
    fontWeight: '600',
  },
  artist: {
    color: '#b3b3b3',
    fontSize: 12,
    marginTop: 1,
  },
  ctrlBtn: {
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 0,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  progressFill: {
    height: 2,
    borderRadius: 1,
    backgroundColor: '#ffffff',
  },
});
