import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {SpotShieldBridge} from '../native/SpotShieldBridge';
import {colors} from '../theme';
import type {CatalogItem} from '../types';
import {CatalogRow} from '../components/CatalogRow';
import {ChipButton} from '../components/Primitives';

export function SpotifyLibraryScreen({
  onSelectItem,
  onOpenWebPlayer,
}: {
  onSelectItem: (item: CatalogItem) => void;
  onOpenWebPlayer: () => void;
}) {
  const [filter, setFilter] = useState<'all' | 'playlist' | 'album'>('all');
  const [items, setItems] = useState<CatalogItem[]>([
    {
      uri: 'spotify:collection:tracks',
      id: 'liked',
      kind: 'liked',
      title: 'Liked Songs',
      subtitle: 'Saved tracks in your Spotify library',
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

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title}>Your Library</Text>
        <View style={styles.chips}>
          <ChipButton label="All" active={filter === 'all'} onPress={() => setFilter('all')} />
          <ChipButton
            label="Playlists"
            active={filter === 'playlist'}
            onPress={() => setFilter('playlist')}
          />
          <ChipButton
            label="Albums"
            active={filter === 'album'}
            onPress={() => setFilter('album')}
          />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />
        }>
        {error ? (
          <Text style={styles.error} onPress={onOpenWebPlayer}>
            {error} Tap to open Spotify Web.
          </Text>
        ) : null}
        {loading && items.length <= 1 ? (
          <ActivityIndicator color={colors.accent} style={styles.loader} />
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
  header: {paddingHorizontal: 14, paddingTop: 14, paddingBottom: 8, gap: 10},
  title: {color: '#ffffff', fontSize: 22, fontWeight: '800'},
  chips: {flexDirection: 'row', gap: 8},
  list: {paddingBottom: 140},
  loader: {marginVertical: 14},
  error: {color: '#fde68a', fontSize: 12.5, paddingHorizontal: 14, paddingVertical: 8},
});
