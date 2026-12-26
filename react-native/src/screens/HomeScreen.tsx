import React, {useCallback, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {SpotShieldBridge} from '../native/SpotShieldBridge';
import {colors, radius} from '../theme';
import type {CatalogItem} from '../types';
import {CatalogRow} from '../components/CatalogRow';
import {ActionButton} from '../components/Primitives';

function greetingForHour(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export function HomeScreen({
  onSelectItem,
  onOpenWebPlayer,
}: {
  onSelectItem: (item: CatalogItem) => void;
  onOpenWebPlayer: () => void;
}) {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await SpotShieldBridge.catalogRequest('home');
    if (res.error) {
      setError(res.error);
      setItems([]);
    } else {
      setItems(Array.isArray(res.items) ? res.items : []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const playlists = items.filter(i => i.kind !== 'track').slice(0, 6);
  const recentTracks = items.filter(i => i.kind === 'track');

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />
      }>
      <View style={styles.topRow}>
        <Text style={styles.greeting}>{greetingForHour()}</Text>
        <TouchableOpacity
          onPress={onOpenWebPlayer}
          accessibilityRole="button"
          style={styles.webChip}>
          <Text style={styles.webChipText}>Web View</Text>
        </TouchableOpacity>
      </View>

      {error ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>Connect Spotify Web Player</Text>
          <Text style={styles.noticeText}>{error}</Text>
          <View style={styles.noticeBtns}>
            <ActionButton compact label="Open Login / Web" variant="primary" onPress={onOpenWebPlayer} style={styles.flex} />
            <ActionButton compact label="Retry" onPress={load} />
          </View>
        </View>
      ) : null}

      {loading && items.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} size="large" />
          <Text style={styles.muted}>Loading your Spotify Home...</Text>
        </View>
      ) : null}

      {playlists.length > 0 ? (
        <View style={styles.grid}>
          {playlists.map(item => (
            <TouchableOpacity
              key={item.uri}
              activeOpacity={0.8}
              onPress={() => onSelectItem(item)}
              style={styles.tile}>
              {item.art ? (
                <Image source={{uri: item.art}} style={styles.tileArt} />
              ) : (
                <View style={[styles.tileArt, styles.tileFallback]}>
                  <Text style={styles.tileGlyph}>♪</Text>
                </View>
              )}
              <Text numberOfLines={2} style={styles.tileTitle}>
                {item.title}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {recentTracks.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Recently played</Text>
          {recentTracks.map(item => (
            <CatalogRow key={item.uri} item={item} onPress={() => onSelectItem(item)} />
          ))}
        </View>
      ) : null}

      {!loading && !error && items.length === 0 ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>No items loaded yet</Text>
          <Text style={styles.noticeText}>
            Open Spotify Web once to sign in or finish loading your feed, then pull to refresh.
          </Text>
          <ActionButton compact label="Open Spotify Web" variant="primary" onPress={onOpenWebPlayer} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: '#121212'},
  content: {paddingBottom: 140, gap: 14},
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 14,
  },
  greeting: {color: '#ffffff', fontSize: 22, fontWeight: '800'},
  webChip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: '#242424',
    alignItems: 'center',
    justifyContent: 'center',
  },
  webChipText: {color: '#ffffff', fontSize: 12.5, fontWeight: '700'},
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 14,
    gap: 8,
  },
  tile: {
    width: '48.6%',
    minHeight: 58,
    backgroundColor: '#242424',
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    gap: 8,
  },
  tileArt: {width: 58, height: 58, backgroundColor: '#1a1a1a'},
  tileFallback: {alignItems: 'center', justifyContent: 'center'},
  tileGlyph: {color: colors.accent, fontSize: 20},
  tileTitle: {flex: 1, color: '#ffffff', fontSize: 12.5, fontWeight: '700', paddingRight: 8},
  section: {gap: 2},
  sectionTitle: {
    color: '#ffffff',
    fontSize: 19,
    fontWeight: '800',
    paddingHorizontal: 14,
    marginBottom: 4,
  },
  center: {alignItems: 'center', paddingVertical: 40, gap: 10},
  muted: {color: '#a7a7a7', fontSize: 13},
  noticeCard: {
    marginHorizontal: 14,
    backgroundColor: '#1e1e1e',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    padding: 16,
    gap: 10,
  },
  noticeTitle: {color: '#ffffff', fontSize: 15.5, fontWeight: '700'},
  noticeText: {color: '#b3b3b3', fontSize: 13, lineHeight: 18},
  noticeBtns: {flexDirection: 'row', gap: 8},
  flex: {flex: 1},
});
