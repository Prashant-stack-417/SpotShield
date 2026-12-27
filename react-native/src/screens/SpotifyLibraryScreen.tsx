import { themedStyles } from '../playerTheme';
import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import {
  ActivityIndicator,
  Image,
  RefreshControl,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SpotShieldBridge } from '../native/SpotShieldBridge';
import type { CatalogItem } from '../types';
import { CatalogRow } from '../components/CatalogRow';

const FILTERS: Array<{ id: 'all' | 'playlist' | 'album'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'playlist', label: 'Playlists' },
  { id: 'album', label: 'Albums' },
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
  const styles = useStyles();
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

  const request = useRef(0);
  const [cursor, setCursor] = useState(0);
  const kind = filter === 'album' ? 'album' : 'playlist';
  const load = useCallback(
    async (offset = 0) => {
      const id = ++request.current;
      setLoading(true);
      setError('');
      const res = await SpotShieldBridge.catalogRequest('library', { kind, offset, limit: 50 });
      if (request.current !== id) return;
      if (res.error) setError(res.error);
      else {
        const page = res.items || [];
        setItems(prev => (offset ? [...prev, ...page] : page));
        const next = res.nextOffset || 0;
        setCursor(next > offset && next < (res.total || 0) ? next : 0);
      }
      setLoading(false);
    },
    [kind],
  );

  useEffect(() => {
    setItems([]);
    setCursor(0);
    load();
    const counter = request;
    return () => {
      counter.current++;
    };
  }, [load]);

  const visible = useMemo(
    () =>
      filter === 'all'
        ? items
        : items.filter(i => i.kind === filter || (filter === 'playlist' && i.kind === 'liked')),
    [filter, items],
  );

  const initial = (displayName || 'S').trim().charAt(0).toUpperCase() || 'S';

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <TouchableOpacity
            onPress={onOpenDrawer || onOpenWebPlayer}
            accessibilityRole="button"
            hitSlop={7}
            accessibilityLabel="Open profile menu"
            style={styles.avatarBtn}
          >
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={styles.avatarImg} />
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
                style={[styles.pill, active && styles.pillActive]}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>{f.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <FlatList
        contentContainerStyle={styles.list}
        data={visible}
        keyExtractor={(item, index) => item.uri + index}
        renderItem={({ item }) => <CatalogRow item={item} onPress={() => onSelectItem(item)} />}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => load()} tintColor="#1ed760" />
        }
        ListHeaderComponent={
          error ? (
            <Text style={styles.error} onPress={onOpenWebPlayer}>
              {error} Tap to open Spotify Web.
            </Text>
          ) : undefined
        }
        ListEmptyComponent={
          !loading && !error ? <Text style={styles.title}>No saved items</Text> : undefined
        }
        ListFooterComponent={
          loading ? (
            <ActivityIndicator color="#1ed760" style={styles.loader} />
          ) : cursor ? (
            <TouchableOpacity onPress={() => load(cursor)}>
              <Text style={styles.title}>Load more</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />
    </View>
  );
}

const useStyles = themedStyles(palette =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: palette.bg },
    header: {
      paddingHorizontal: 14,
      paddingTop: 12,
      paddingBottom: 10,
      gap: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: 'rgba(255,255,255,0.08)',
    },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    avatarBtn: { width: 34, height: 34, borderRadius: 17, overflow: 'hidden' },
    avatarImg: { width: 34, height: 34, borderRadius: 17, backgroundColor: palette.card },
    avatarFallback: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: { color: palette.sidebar, fontSize: 15, fontWeight: '800' },
    title: { flex: 1, color: palette.text, fontSize: 23, fontWeight: '800', letterSpacing: -0.3 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    pill: {
      minHeight: 44,
      paddingHorizontal: 13,
      borderRadius: 999,
      backgroundColor: '#2a2a2a',
      alignItems: 'center',
      justifyContent: 'center',
    },
    pillActive: { backgroundColor: palette.accent },
    pillText: { color: palette.text, fontSize: 13, fontWeight: '500' },
    pillTextActive: { color: palette.sidebar, fontWeight: '700' },
    list: { paddingTop: 4, paddingBottom: 24 },
    loader: { marginVertical: 14 },
    error: { color: '#fde68a', fontSize: 12.5, paddingHorizontal: 14, paddingVertical: 8 },
  }),
);
