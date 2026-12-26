import React, {useCallback, useEffect, useMemo, useState} from 'react';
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
import type {CatalogItem} from '../types';
import {CatalogRow} from '../components/CatalogRow';

const FILTERS: Array<{id: 'all' | 'playlist' | 'album'; label: string}> = [
  {id: 'all', label: 'All'},
  {id: 'playlist', label: 'Playlists'},
  {id: 'album', label: 'Albums'},
];

export function SpotifyLibraryScreen({
  onSelectItem,
  onOpenWebPlayer,
  onOpenDrawer,
  avatarUrl = '',
  displayName = '',
}: {
  onSelectItem: (item: CatalogItem) => void;
  onOpenWebPlayer: () => void;
  onOpenDrawer?: () => void;
  avatarUrl?: string;
  displayName?: string;
}) {
  const [filter, setFilter] = useState<'all' | 'playlist' | 'album'>('all');
  const [items, setItems] = useState<CatalogItem[]>([
    {
      uri: 'spotify:collection:tracks',
      id: 'liked',
      kind: 'liked',
      title: 'Liked Songs',
      subtitle: 'Playlist · Saved songs',
      art: '',
      durationMs: 0,
    },
  ]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await SpotShieldBridge.catalogRequest('library');
    if (res.error) {
      setError(res.error);
    } else if (Array.isArray(res.items) && res.items.length > 0) {
      setItems(res.items);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    if (filter === 'all') return items;
    return items.filter(i => i.kind === 'liked' || i.kind === filter);
  }, [filter, items]);

  const initial = (displayName || 'S').trim().charAt(0).toUpperCase() || 'S';

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <TouchableOpacity
            onPress={onOpenDrawer || onOpenWebPlayer}
            accessibilityRole="button"
            accessibilityLabel="Open profile menu"
            style={styles.avatarBtn}>
            {avatarUrl ? (
              <Image source={{uri: avatarUrl}} style={styles.avatarImg} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarText}>{initial}</Text>
              </View>
            )}
          </TouchableOpacity>
          <Text style={styles.title}>Your Library</Text>
        </View>
        <View style={styles.chips}>
          {FILTERS.map(f => {
            const active = filter === f.id;
            return (
              <TouchableOpacity
                key={f.id}
                onPress={() => setFilter(f.id)}
                style={[styles.pill, active && styles.pillActive]}>
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={load} tintColor="#1ed760" />
        }>
        {error ? (
          <Text style={styles.error} onPress={onOpenWebPlayer}>
            {error} Tap to open Spotify Web.
          </Text>
        ) : null}
        {loading && items.length <= 1 ? (
          <ActivityIndicator color="#1ed760" style={styles.loader} />
        ) : null}
        {visible.map(item => (
          <CatalogRow key={item.uri} item={item} onPress={() => onSelectItem(item)} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: '#121212'},
  header: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  titleRow: {flexDirection: 'row', alignItems: 'center', gap: 12},
  avatarBtn: {width: 34, height: 34, borderRadius: 17, overflow: 'hidden'},
  avatarImg: {width: 34, height: 34, borderRadius: 17, backgroundColor: '#282828'},
  avatarFallback: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#1ed760',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {color: '#000000', fontSize: 15, fontWeight: '800'},
  title: {flex: 1, color: '#ffffff', fontSize: 23, fontWeight: '800', letterSpacing: -0.3},
  chips: {flexDirection: 'row', gap: 8},
  pill: {
    height: 34,
    paddingHorizontal: 15,
    borderRadius: 999,
    backgroundColor: '#2a2a2a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillActive: {backgroundColor: '#1ed760'},
  pillText: {color: '#ffffff', fontSize: 13, fontWeight: '500'},
  pillTextActive: {color: '#000000', fontWeight: '700'},
  list: {paddingTop: 4, paddingBottom: 24},
  loader: {marginVertical: 14},
  error: {color: '#fde68a', fontSize: 12.5, paddingHorizontal: 14, paddingVertical: 8},
});
