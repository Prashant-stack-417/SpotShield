import React from 'react';
import {Image, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {formatMs} from '../theme';
import type {CatalogItem} from '../types';
import {HeartIcon, MusicNoteIcon} from './Icons';

export function CatalogRow({
  item,
  index,
  showArt = true,
  onPress,
}: {
  item: CatalogItem;
  index?: number;
  showArt?: boolean;
  onPress: () => void;
}) {
  const isLiked = item.kind === 'liked';
  const isArtist = item.kind === 'artist';
  const isLibraryItem =
    item.kind === 'liked' ||
    item.kind === 'playlist' ||
    item.kind === 'album' ||
    item.kind === 'artist';

  return (
    <TouchableOpacity
      activeOpacity={0.72}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={item.title}
      style={styles.row}>
      {typeof index === 'number' ? (
        <Text style={styles.index}>{index + 1}</Text>
      ) : null}

      {showArt ? (
        isLiked ? (
          <View style={[styles.art, isLibraryItem && styles.artLg, styles.likedArt]}>
            <View style={styles.likedGlow} />
            <HeartIcon color="#ffffff" size={isLibraryItem ? 22 : 18} />
          </View>
        ) : item.art ? (
          <Image
            source={{uri: item.art}}
            style={[
              styles.art,
              isLibraryItem && styles.artLg,
              isArtist && styles.artRound,
            ]}
          />
        ) : (
          <View
            style={[
              styles.art,
              isLibraryItem && styles.artLg,
              styles.fallbackArt,
              isArtist && styles.artRound,
            ]}>
            <MusicNoteIcon color="#8f8f8f" size={20} />
          </View>
        )
      ) : null}

      <View style={styles.meta}>
        <Text numberOfLines={1} style={styles.title}>
          {item.title}
        </Text>
        <Text numberOfLines={1} style={styles.subtitle}>
          {item.subtitle || (item.kind[0].toUpperCase() + item.kind.slice(1))}
        </Text>
      </View>

      {item.durationMs > 0 ? (
        <Text style={styles.dur}>{formatMs(item.durationMs)}</Text>
      ) : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  index: {
    width: 24,
    color: '#b3b3b3',
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  art: {
    width: 48,
    height: 48,
    borderRadius: 4,
    backgroundColor: '#282828',
  },
  artLg: {
    width: 58,
    height: 58,
    borderRadius: 6,
  },
  artRound: {
    borderRadius: 29,
  },
  likedArt: {
    backgroundColor: '#450af5',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  likedGlow: {
    position: 'absolute',
    right: -14,
    bottom: -14,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#8e8ee5',
    opacity: 0.72,
  },
  fallbackArt: {
    backgroundColor: '#282828',
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  title: {
    color: '#ffffff',
    fontSize: 15.5,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  subtitle: {
    color: '#a7a7a7',
    fontSize: 13,
    fontWeight: '400',
  },
  dur: {
    color: '#a7a7a7',
    fontSize: 12.5,
    fontVariant: ['tabular-nums'],
    paddingLeft: 4,
  },
});
