import React from 'react';
import {Image, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {colors, formatMs, radius} from '../theme';
import type {CatalogItem} from '../types';

export function CatalogRow({
  item,
  index,
  onPress,
}: {
  item: CatalogItem;
  index?: number;
  onPress: () => void;
}) {
  const isLiked = item.kind === 'liked';
  const isArtist = item.kind === 'artist';
  return (
    <TouchableOpacity
      activeOpacity={0.78}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={item.title}
      style={styles.row}>
      {typeof index === 'number' ? (
        <Text style={styles.index}>{index + 1}</Text>
      ) : null}
      {isLiked ? (
        <View style={[styles.art, styles.likedArt]}>
          <Text style={styles.likedHeart}>♥</Text>
        </View>
      ) : item.art ? (
        <Image
          source={{uri: item.art}}
          style={[styles.art, isArtist && styles.artRound]}
        />
      ) : (
        <View style={[styles.art, styles.fallbackArt, isArtist && styles.artRound]}>
          <Text style={styles.fallbackGlyph}>
            {item.kind === 'playlist' ? '▤' : item.kind === 'artist' ? '◉' : '♪'}
          </Text>
        </View>
      )}
      <View style={styles.meta}>
        <Text numberOfLines={1} style={styles.title}>
          {item.title}
        </Text>
        <Text numberOfLines={1} style={styles.subtitle}>
          {item.subtitle || item.kind}
        </Text>
      </View>
      {item.durationMs > 0 ? (
        <Text style={styles.dur}>{formatMs(item.durationMs)}</Text>
      ) : (
        <Text style={styles.chev}>›</Text>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  index: {
    width: 24,
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  art: {
    width: 50,
    height: 50,
    borderRadius: radius.sm,
    backgroundColor: '#222222',
  },
  artRound: {
    borderRadius: 25,
  },
  likedArt: {
    backgroundColor: '#3a22a8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  likedHeart: {
    color: '#ffffff',
    fontSize: 22,
  },
  fallbackArt: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackGlyph: {
    color: colors.accent,
    fontSize: 20,
    fontWeight: '700',
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  subtitle: {
    color: '#a7a7a7',
    fontSize: 12.5,
  },
  dur: {
    color: '#8f8f8f',
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  chev: {
    color: '#7f7f7f',
    fontSize: 22,
    fontWeight: '500',
    paddingHorizontal: 4,
  },
});
