import React, {useCallback, useEffect, useMemo, useState} from 'react';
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
import type {CatalogItem} from '../types';
import {CatalogRow} from '../components/CatalogRow';
import {BackIcon, HeartIcon, MusicNoteIcon, PlayIcon} from '../components/Icons';

function HeroArt({
  kind,
  art,
  mosaicArts,
}: {
  kind: CatalogItem['kind'];
  art: string;
  mosaicArts: string[];
}) {
  if (kind === 'liked') {
    return (
      <View style={[styles.cover, styles.likedCover]}>
        <View style={styles.likedGlow} />
        <HeartIcon color="#ffffff" size={72} />
      </View>
    );
  }
  if (art) {
    return <Image source={{uri: art}} style={styles.cover} />;
  }
  if (mosaicArts.length >= 4) {
    return (
      <View style={[styles.cover, styles.mosaic]}>
        {mosaicArts.slice(0, 4).map((url, i) => (
          <Image key={`${url}-${i}`} source={{uri: url}} style={styles.mosaicTile} />
        ))}
      </View>
    );
  }
  if (mosaicArts.length > 0) {
    return <Image source={{uri: mosaicArts[0]}} style={styles.cover} />;
  }
  return (
    <View style={[styles.cover, styles.fallbackCover]}>
      <MusicNoteIcon color="#8f8f8f" size={64} />
    </View>
  );
}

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
  const [total, setTotal] = useState(0);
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
      const rows = Array.isArray(res.items) ? res.items : [];
      setTracks(rows);
      setTotal(typeof res.total === 'number' && res.total > 0 ? res.total : rows.length);
    }
    setLoading(false);
  }, [item]);

  useEffect(() => {
    load();
  }, [load]);

  const uris = useMemo(() => tracks.map(t => t.uri).filter(Boolean), [tracks]);
  const mosaicArts = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const t of tracks) {
      if (t.art && !seen.has(t.art)) {
        seen.add(t.art);
        out.push(t.art);
      }
      if (out.length >= 4) break;
    }
    return out;
  }, [tracks]);

  const isLiked = item.kind === 'liked';
  const isAlbum = item.kind === 'album';

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={[styles.heroWrap, isLiked ? styles.likedBg : styles.defaultBg]}>
        <TouchableOpacity
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.backBtn}>
          <BackIcon color="#ffffff" size={24} />
        </TouchableOpacity>

        <View style={styles.artWrap}>
          <HeroArt kind={item.kind} art={art} mosaicArts={mosaicArts} />
        </View>

        <Text style={styles.heroTitle}>{title}</Text>
        {subtitle ? (
          <Text numberOfLines={2} style={styles.heroSub}>
            {subtitle}
          </Text>
        ) : null}

        <View style={styles.actionRow}>
          <Text style={styles.metaLine}>
            {isAlbum ? 'Album' : isLiked ? 'Your Library' : 'Playlist'}
            {total > 0 ? ` · ${total} songs` : ''}
          </Text>
          <TouchableOpacity
            disabled={!uris.length}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Play playlist"
            onPress={() =>
              onPlayTrack(uris, 0, isLiked ? undefined : item.uri)
            }
            style={[styles.playFab, !uris.length && styles.dim]}>
            <PlayIcon color="#000000" size={22} />
          </TouchableOpacity>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator color="#1ed760" size="large" style={styles.loader} />
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!loading && !error && tracks.length === 0 ? (
        <Text style={styles.empty}>No tracks returned by Spotify.</Text>
      ) : null}

      <View style={styles.trackList}>
        {tracks.map((t, idx) => (
          <CatalogRow
            key={`${t.uri}-${idx}`}
            item={t}
            index={isAlbum ? idx : undefined}
            showArt={!isAlbum}
            onPress={() =>
              onPlayTrack(uris, idx, isLiked ? undefined : item.uri)
            }
          />
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: '#121212'},
  content: {paddingBottom: 24},
  heroWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
  },
  defaultBg: {backgroundColor: '#262626'},
  likedBg: {backgroundColor: '#2b1a7a'},
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  artWrap: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 18,
  },
  cover: {
    width: 216,
    height: 216,
    borderRadius: 6,
    backgroundColor: '#1a1a1a',
    elevation: 10,
  },
  mosaic: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    overflow: 'hidden',
  },
  mosaicTile: {width: '50%', height: '50%'},
  likedCover: {
    backgroundColor: '#450af5',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  likedGlow: {
    position: 'absolute',
    right: -46,
    bottom: -46,
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: '#8e8ee5',
    opacity: 0.65,
  },
  fallbackCover: {alignItems: 'center', justifyContent: 'center', backgroundColor: '#333333'},
  heroTitle: {
    color: '#ffffff',
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  heroSub: {
    color: '#c7c7c7',
    fontSize: 13.5,
    marginTop: 5,
    lineHeight: 18,
  },
  actionRow: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metaLine: {color: '#c7c7c7', fontSize: 13, fontWeight: '500'},
  playFab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#1ed760',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
  dim: {opacity: 0.4},
  trackList: {paddingTop: 6},
  loader: {marginVertical: 28},
  error: {color: '#fca5a5', fontSize: 13, textAlign: 'center', padding: 16},
  empty: {color: '#a7a7a7', fontSize: 13.5, textAlign: 'center', paddingVertical: 28},
});
