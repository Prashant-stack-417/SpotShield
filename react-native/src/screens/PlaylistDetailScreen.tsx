import React, {useCallback, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {SpotShieldBridge} from '../native/SpotShieldBridge';
import {colors, radius, touchTarget} from '../theme';
import type {CatalogItem} from '../types';
import {CatalogRow} from '../components/CatalogRow';

export function PlaylistDetailScreen({
  item,
  onBack,
  onPlayTrack,
}: {
  item: CatalogItem;
  onBack: () => void;
  onPlayTrack: (uris: string[], index: number, contextUri?: string) => void;
}) {
  const [tracks, setTracks] = useState<CatalogItem[]>([]);
  const [title, setTitle] = useState(item.title);
  const [subtitle, setSubtitle] = useState(item.subtitle);
  const [art, setArt] = useState(item.art);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const op = item.kind === 'liked' ? 'likedTracks' : 'playlistTracks';
    const res = await SpotShieldBridge.catalogRequest(op, {
      uri: item.uri,
      title: item.title,
      art: item.art,
      limit: 50,
    });
    if (res.error) {
      setError(res.error);
    } else {
      if (res.title) setTitle(res.title);
      if (res.subtitle) setSubtitle(res.subtitle);
      if (res.art) setArt(res.art);
      setTracks(Array.isArray(res.items) ? res.items : []);
    }
    setLoading(false);
  }, [item]);

  useEffect(() => {
    load();
  }, [load]);

  const uris = tracks.map(t => t.uri).filter(Boolean);

  return (
    <View style={styles.screen}>
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.backBtn}>
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>
        <Text numberOfLines={1} style={styles.topTitle}>
          {title}
        </Text>
        <View style={styles.spacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.hero, item.kind === 'liked' && styles.likedHero]}>
          {item.kind === 'liked' ? (
            <View style={[styles.cover, styles.likedCover]}>
              <Text style={styles.likedHeart}>♥</Text>
            </View>
          ) : art ? (
            <Image source={{uri: art}} style={styles.cover} />
          ) : (
            <View style={[styles.cover, styles.fallbackCover]}>
              <Text style={styles.fallbackGlyph}>♪</Text>
            </View>
          )}
          <Text style={styles.heroTitle}>{title}</Text>
          <Text style={styles.heroSub}>{subtitle}</Text>
          <TouchableOpacity
            disabled={!uris.length}
            onPress={() =>
              onPlayTrack(uris, 0, item.kind === 'liked' ? undefined : item.uri)
            }
            style={[styles.playAll, !uris.length && styles.dim]}>
            <Text style={styles.playAllText}>▶  Play</Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.accent} size="large" style={styles.loader} />
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {!loading && !error && tracks.length === 0 ? (
          <Text style={styles.empty}>No tracks returned by Spotify.</Text>
        ) : null}

        {tracks.map((t, idx) => (
          <CatalogRow
            key={`${t.uri}-${idx}`}
            item={t}
            index={idx}
            onPress={() =>
              onPlayTrack(uris, idx, item.kind === 'liked' ? undefined : item.uri)
            }
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: '#121212'},
  topBar: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  backBtn: {
    width: touchTarget.min,
    height: touchTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: {color: '#ffffff', fontSize: 30, lineHeight: 32},
  topTitle: {flex: 1, color: '#ffffff', fontSize: 15, fontWeight: '700', textAlign: 'center'},
  spacer: {width: touchTarget.min},
  content: {paddingBottom: 140},
  hero: {alignItems: 'center', padding: 20, gap: 10},
  likedHero: {backgroundColor: '#25156b'},
  cover: {width: 176, height: 176, borderRadius: radius.md, backgroundColor: '#222'},
  likedCover: {backgroundColor: '#3a22a8', alignItems: 'center', justifyContent: 'center'},
  likedHeart: {color: '#ffffff', fontSize: 64},
  fallbackCover: {alignItems: 'center', justifyContent: 'center'},
  fallbackGlyph: {color: colors.accent, fontSize: 56},
  heroTitle: {color: '#ffffff', fontSize: 22, fontWeight: '800', textAlign: 'center'},
  heroSub: {color: '#b3b3b3', fontSize: 13, textAlign: 'center'},
  playAll: {
    marginTop: 6,
    minHeight: touchTarget.min,
    paddingHorizontal: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playAllText: {color: colors.accentText, fontSize: 15, fontWeight: '800'},
  dim: {opacity: 0.4},
  loader: {marginVertical: 24},
  error: {color: '#fca5a5', fontSize: 13, textAlign: 'center', paddingHorizontal: 16},
  empty: {color: '#a7a7a7', fontSize: 13.5, textAlign: 'center', paddingVertical: 28},
});
