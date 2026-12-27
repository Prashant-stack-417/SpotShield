import { ActionButton } from '../components/Primitives';
import { themedStyles } from '../playerTheme';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SpotShieldBridge } from '../native/SpotShieldBridge';
import type { CatalogItem, CatalogKind } from '../types';
import { CatalogRow } from '../components/CatalogRow';
import { SearchIcon } from '../components/Icons';

const FILTERS: Array<{ id: 'all' | CatalogKind; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'track', label: 'Songs' },
  { id: 'playlist', label: 'Playlists' },
  { id: 'album', label: 'Albums' },
  { id: 'artist', label: 'Artists' },
];

const GENRES: Array<{ label: string; query: string; color: string }> = [
  { label: 'Bollywood', query: 'bollywood hits', color: '#dc148c' },
  { label: 'Punjabi', query: 'punjabi hits', color: '#e13300' },
  { label: 'Hip-Hop', query: 'hip hop', color: '#ba5d07' },
  { label: 'Pop', query: 'pop hits', color: '#148a08' },
  { label: 'Chill', query: 'chill vibes', color: '#0d73ec' },
  { label: 'Workout', query: 'workout', color: '#777777' },
  { label: 'Focus', query: 'focus instrumental', color: '#503750' },
  { label: 'Electronic', query: 'electronic dance', color: '#1e3264' },
];

export function SearchScreen({
  onSelectItem,
  onWebSearch,
}: {
  onSelectItem: (item: CatalogItem) => void;
  onWebSearch?: (query: string) => void;
}) {
  const styles = useStyles();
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
    setError('');
    let active = true;
    setItems([]);
    setLoading(true);
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      const res = await SpotShieldBridge.catalogRequest('search', { query: trimmed, limit: 15 });
      if (!active) return;
      if (res.error) {
        setError(res.error);
        setItems([]);
      } else {
        setItems(Array.isArray(res.items) ? res.items : []);
      }
      setLoading(false);
    }, 320);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const visible = useMemo(
    () => (filter === 'all' ? items : items.filter(i => i.kind === filter)),
    [filter, items],
  );

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title}>Search</Text>
        <View style={styles.searchBox}>
          <SearchIcon color="#121212" size={18} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="What do you want to listen to?"
            placeholderTextColor="#5a5a5a"
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery('')} style={styles.clearBtn}>
              <Text style={styles.clearText}>✕</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {query.trim() ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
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
          </ScrollView>
        ) : null}
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.list}
      >
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color="#1ed760" />
          </View>
        ) : null}
        {error ? (
          <View>
            <Text style={styles.error}>{error}</Text>
            {onWebSearch && (
              <ActionButton
                label="Search in Spotify Web"
                onPress={() => onWebSearch(query.trim())}
              />
            )}
          </View>
        ) : null}

        {!query.trim() ? (
          <View style={styles.browseWrap}>
            <Text style={styles.browseTitle}>Browse all</Text>
            <View style={styles.genreGrid}>
              {GENRES.map(g => (
                <TouchableOpacity
                  key={g.label}
                  activeOpacity={0.82}
                  onPress={() => setQuery(g.query)}
                  style={[styles.genreCard, { backgroundColor: g.color }]}
                >
                  <Text style={styles.genreLabel}>{g.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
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

const useStyles = themedStyles(palette =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: palette.bg },
    header: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8, gap: 12 },
    title: { color: palette.text, fontSize: 24, fontWeight: '800', letterSpacing: -0.3 },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#ffffff',
      borderRadius: 6,
      paddingHorizontal: 12,
      minHeight: 46,
      gap: 10,
    },
    input: {
      flex: 1,
      color: palette.bg,
      fontSize: 15,
      fontWeight: '600',
      paddingVertical: 10,
    },
    clearBtn: { paddingHorizontal: 6, paddingVertical: 6 },
    clearText: { color: '#333333', fontSize: 15, fontWeight: '700' },
    chips: { gap: 8 },
    pill: {
      minHeight: 44,
      paddingHorizontal: 13,
      borderRadius: 999,
      backgroundColor: '#2a2a2a',
      alignItems: 'center',
      justifyContent: 'center',
    },
    pillActive: { backgroundColor: palette.accent },
    pillText: { color: palette.text, fontSize: 12.5, fontWeight: '500' },
    pillTextActive: { color: palette.sidebar, fontWeight: '700' },
    list: { paddingBottom: 24 },
    browseWrap: { paddingHorizontal: 14, paddingTop: 6, gap: 12 },
    browseTitle: { color: palette.text, fontSize: 17, fontWeight: '800' },
    genreGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    genreCard: {
      width: '48%',
      minHeight: 92,
      borderRadius: 8,
      padding: 14,
      justifyContent: 'flex-start',
    },
    genreLabel: { color: palette.text, fontSize: 16, fontWeight: '800' },
    center: { paddingVertical: 28, alignItems: 'center' },
    error: { color: '#fca5a5', fontSize: 13, paddingHorizontal: 14, paddingVertical: 12 },
    empty: {
      color: '#a7a7a7',
      fontSize: 13.5,
      textAlign: 'center',
      paddingVertical: 32,
      paddingHorizontal: 20,
    },
  }),
);
