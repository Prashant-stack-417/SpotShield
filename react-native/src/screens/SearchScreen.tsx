import React, {useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {SpotShieldBridge} from '../native/SpotShieldBridge';
import {colors, radius} from '../theme';
import type {CatalogItem, CatalogKind} from '../types';
import {CatalogRow} from '../components/CatalogRow';
import {ChipButton} from '../components/Primitives';

const FILTERS: Array<{id: 'all' | CatalogKind; label: string}> = [
  {id: 'all', label: 'All'},
  {id: 'track', label: 'Songs'},
  {id: 'playlist', label: 'Playlists'},
  {id: 'album', label: 'Albums'},
  {id: 'artist', label: 'Artists'},
];

export function SearchScreen({
  onSelectItem,
}: {
  onSelectItem: (item: CatalogItem) => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | CatalogKind>('all');
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setItems([]);
      setError('');
      setLoading(false);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      const res = await SpotShieldBridge.catalogRequest('search', {query: trimmed, limit: 15});
      if (res.error) {
        setError(res.error);
        setItems([]);
      } else {
        setItems(Array.isArray(res.items) ? res.items : []);
      }
      setLoading(false);
    }, 320);
    return () => clearTimeout(timer);
  }, [query]);

  const visible = useMemo(
    () => (filter === 'all' ? items : items.filter(i => i.kind === filter)),
    [filter, items],
  );

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title}>Search</Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="What do you want to listen to?"
          placeholderTextColor="#7a7a7a"
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {FILTERS.map(f => (
            <ChipButton
              key={f.id}
              label={f.label}
              active={filter === f.id}
              onPress={() => setFilter(f.id)}
            />
          ))}
        </ScrollView>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {!query.trim() && !loading ? (
          <Text style={styles.empty}>Search songs, artists, albums, or playlists on Spotify.</Text>
        ) : null}
        {query.trim() && !loading && !error && visible.length === 0 ? (
          <Text style={styles.empty}>No results for &ldquo;{query.trim()}&rdquo;.</Text>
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
  header: {paddingHorizontal: 14, paddingTop: 14, paddingBottom: 6, gap: 10},
  title: {color: '#ffffff', fontSize: 22, fontWeight: '800'},
  input: {
    minHeight: 48,
    backgroundColor: '#ffffff',
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    color: '#121212',
    fontSize: 15,
    fontWeight: '600',
  },
  chips: {gap: 8, paddingVertical: 2},
  list: {paddingBottom: 140},
  center: {paddingVertical: 28, alignItems: 'center'},
  error: {color: '#fca5a5', fontSize: 13, paddingHorizontal: 14, paddingVertical: 12},
  empty: {color: '#a7a7a7', fontSize: 13.5, textAlign: 'center', paddingVertical: 32, paddingHorizontal: 20},
});
