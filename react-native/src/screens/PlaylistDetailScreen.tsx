import { themedStyles } from '../playerTheme';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SpotShieldBridge } from '../native/SpotShieldBridge';
import type { CatalogItem } from '../types';
import { CatalogRow } from '../components/CatalogRow';
import { BackIcon, MusicNoteIcon, PlayIcon, SearchIcon, ShuffleIcon } from '../components/Icons';

const PAGE_SIZE = 50;
type SortMode = 'default' | 'title' | 'duration';

function HeroArt({ art, mosaicArts }: { art: string; mosaicArts: string[] }) {
  const styles = useStyles();
  if (art) {
    return <Image source={{ uri: art }} style={styles.cover} />;
  }
  if (mosaicArts.length >= 4) {
    return (
      <View style={[styles.cover, styles.mosaic]}>
        {mosaicArts.slice(0, 4).map((url, i) => (
          <Image key={`${url}-${i}`} source={{ uri: url }} style={styles.mosaicTile} />
        ))}
      </View>
    );
  }
  if (mosaicArts.length > 0) {
    return <Image source={{ uri: mosaicArts[0] }} style={styles.cover} />;
  }
  return (
    <View style={[styles.cover, styles.fallbackCover]}>
      <MusicNoteIcon color="#8f8f8f" size={60} />
    </View>
  );
}

export function PlaylistDetailScreen({
  item,
  onBack,
  onPlayTrack,
  canShuffle = false,
  shuffleEnabled = false,
  onToggleShuffle,
}: {
  item: CatalogItem;
  onBack: () => void;
  onPlayTrack: (uris: string[], index: number, contextUri?: string) => void;
  canShuffle?: boolean;
  shuffleEnabled?: boolean;
  onToggleShuffle?: () => void;
}) {
  const styles = useStyles();
  const [tracks, setTracks] = useState<CatalogItem[]>([]);
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState('');
  const [art, setArt] = useState(item.art);
  const requestId = useRef(0);
  const [nextOffset, setNextOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('default');

  const isLiked = item.kind === 'liked';
  const isAlbum = item.kind === 'album';
  const op = isLiked ? 'likedTracks' : 'playlistTracks';

  const loadPage = useCallback(
    async (offset: number, append: boolean) => {
      const request = ++requestId.current;
      setError('');
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setError('');
      }
      const res = await SpotShieldBridge.catalogRequest(op, {
        uri: item.uri,
        title: item.title,
        art: item.art,
        offset,
        limit: PAGE_SIZE,
      });
      if (request !== requestId.current) return;
      if (res.error) {
        setError(res.error);
      } else {
        if (!append) {
          if (res.title) setTitle(res.title);
          if (typeof res.subtitle === 'string') {
            const sub = res.subtitle.trim();
            const isCountEcho = /^\d+\s+(saved\s+)?(songs?|tracks?)$/i.test(sub);
            setDescription(isCountEcho ? '' : sub);
          }
          if (res.art) setArt(res.art);
        }
        const rows = Array.isArray(res.items) ? res.items : [];
        // A playlist can contain the same track at multiple positions.
        setTracks(prev => (append ? [...prev, ...rows] : rows));
        const cursor = res.nextOffset ?? offset + rows.length;
        setNextOffset(cursor > offset ? cursor : 0);
        if (typeof res.total === 'number' && res.total > 0) {
          setTotal(res.total);
        } else if (!append) {
          setTotal(rows.length);
        }
      }
      setLoading(false);
      setLoadingMore(false);
    },
    [item, op],
  );

  useEffect(() => {
    setTracks([]);
    setDescription('');
    setFilterQuery('');
    setFilterOpen(false);
    setSortMode('default');
    setNextOffset(0);
    setTotal(0);
    loadPage(0, false);
    const counter = requestId;
    return () => {
      counter.current++;
    };
  }, [loadPage]);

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

  const visibleTracks = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    let list = q
      ? tracks.filter(
          t => t.title.toLowerCase().includes(q) || (t.subtitle || '').toLowerCase().includes(q),
        )
      : tracks.slice();
    if (sortMode === 'title') {
      list.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortMode === 'duration') {
      list.sort((a, b) => (a.durationMs || 0) - (b.durationMs || 0));
    }
    return list;
  }, [filterQuery, sortMode, tracks]);

  const uris = useMemo(() => visibleTracks.map(t => t.uri).filter(Boolean), [visibleTracks]);
  const hasMore = nextOffset > 0 && nextOffset < total;
  const backdropUrl = art || mosaicArts[0] || '';

  const cycleSort = () => {
    setSortMode(prev => (prev === 'default' ? 'title' : prev === 'title' ? 'duration' : 'default'));
  };

  const sortLabel =
    sortMode === 'title' ? 'Sort: A–Z' : sortMode === 'duration' ? 'Sort: Time' : 'Sort';

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={visibleTracks}
      keyExtractor={(t, idx) => t.uri + '-' + idx}
      renderItem={({ item: t, index: idx }) => (
        <CatalogRow
          item={t}
          index={isAlbum ? idx : undefined}
          showArt={!isAlbum}
          onPress={() => onPlayTrack(uris, idx, isLiked ? undefined : item.uri)}
        />
      )}
      ListHeaderComponent={
        <>
          <View style={[styles.heroWrap, isLiked && styles.likedHeroBase]}>
            {!isLiked && backdropUrl ? (
              <Image
                source={{ uri: backdropUrl }}
                blurRadius={42}
                resizeMode="cover"
                style={styles.heroBackdropImg}
              />
            ) : null}

            {isLiked ? (
              <>
                <View pointerEvents="none" style={styles.likedFade1} />
                <View pointerEvents="none" style={styles.likedFade2} />
                <View pointerEvents="none" style={styles.likedFade3} />
              </>
            ) : (
              <>
                <View pointerEvents="none" style={styles.fade1} />
                <View pointerEvents="none" style={styles.fade2} />
                <View pointerEvents="none" style={styles.fade3} />
              </>
            )}

            <TouchableOpacity
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={styles.backBtn}
            >
              <BackIcon color="#ffffff" size={20} />
            </TouchableOpacity>

            {!isLiked ? (
              <View style={styles.artWrap}>
                <HeroArt art={art} mosaicArts={mosaicArts} />
              </View>
            ) : (
              <View style={styles.likedSpacer} />
            )}

            <Text style={styles.heroTitle}>{title}</Text>
            {description ? (
              <Text numberOfLines={2} style={styles.heroDesc}>
                {description}
              </Text>
            ) : null}

            <View style={styles.actionRow}>
              <View style={styles.countCol}>
                <Text style={styles.metaLine}>
                  {total > 0 ? `${total} songs` : isAlbum ? 'Album' : 'Playlist'}
                </Text>
              </View>
              <View style={styles.fabGroup}>
                {onToggleShuffle ? (
                  <TouchableOpacity
                    disabled={!canShuffle}
                    onPress={onToggleShuffle}
                    accessibilityRole="button"
                    accessibilityLabel="Toggle shuffle"
                    style={[styles.shuffleBtn, !canShuffle && styles.dim]}
                  >
                    <ShuffleIcon color={shuffleEnabled ? '#1ed760' : '#d4d4d4'} size={22} />
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  disabled={!uris.length}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Play playlist"
                  onPress={() => onPlayTrack(uris, 0, isLiked ? undefined : item.uri)}
                  style={[styles.playFab, !uris.length && styles.dim]}
                >
                  <PlayIcon color="#000000" size={22} />
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.chipRow}>
              <TouchableOpacity
                onPress={() => setFilterOpen(prev => !prev)}
                style={[styles.chip, (filterOpen || !!filterQuery) && styles.chipActive]}
              >
                <SearchIcon color={filterOpen || !!filterQuery ? '#000000' : '#ffffff'} size={14} />
                <Text
                  style={[styles.chipText, (filterOpen || !!filterQuery) && styles.chipTextActive]}
                >
                  Filter
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={cycleSort}
                style={[styles.chip, sortMode !== 'default' && styles.chipActive]}
              >
                <Text style={[styles.chipText, sortMode !== 'default' && styles.chipTextActive]}>
                  {sortLabel}
                </Text>
              </TouchableOpacity>
            </View>

            {filterOpen ? (
              <View style={styles.filterBox}>
                <SearchIcon color="#b3b3b3" size={16} />
                <TextInput
                  value={filterQuery}
                  onChangeText={setFilterQuery}
                  placeholder={`Find in ${title}`}
                  placeholderTextColor="#8f8f8f"
                  style={styles.filterInput}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {filterQuery ? (
                  <TouchableOpacity onPress={() => setFilterQuery('')}>
                    <Text style={styles.clearText}>✕</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </View>

          {loading ? (
            <ActivityIndicator color="#1ed760" size="large" style={styles.loader} />
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {!loading && !error && visibleTracks.length === 0 ? (
            <Text style={styles.empty}>
              {filterQuery ? 'No matching tracks loaded yet.' : 'No tracks returned by Spotify.'}
            </Text>
          ) : null}
        </>
      }
      ListFooterComponent={
        <>
          {hasMore ? (
            <TouchableOpacity
              disabled={loadingMore}
              onPress={() => loadPage(nextOffset, true)}
              style={styles.loadMoreBtn}
            >
              {loadingMore ? (
                <ActivityIndicator color="#1ed760" size="small" />
              ) : (
                <Text style={styles.loadMoreText}>
                  Load more songs ({nextOffset} / {total})
                </Text>
              )}
            </TouchableOpacity>
          ) : null}
        </>
      }
    />
  );
}

const useStyles = themedStyles(palette =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: palette.bg },
    content: { paddingBottom: 24 },
    heroWrap: {
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 10,
      backgroundColor: palette.card,
      overflow: 'hidden',
    },
    likedHeroBase: {
      backgroundColor: '#1c2b59',
    },
    heroBackdropImg: {
      position: 'absolute',
      top: -16,
      left: -16,
      right: -16,
      bottom: 0,
      opacity: 0.72,
    },
    fade1: {
      position: 'absolute',
      top: '28%',
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(18,18,18,0.34)',
    },
    fade2: {
      position: 'absolute',
      top: '56%',
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(18,18,18,0.58)',
    },
    fade3: {
      position: 'absolute',
      top: '78%',
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: palette.bg,
    },
    likedFade1: {
      position: 'absolute',
      top: '22%',
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(18,18,18,0.28)',
    },
    likedFade2: {
      position: 'absolute',
      top: '52%',
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(18,18,18,0.62)',
    },
    likedFade3: {
      position: 'absolute',
      top: '76%',
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: palette.bg,
    },
    backBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: 'rgba(0,0,0,0.42)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    likedSpacer: {
      height: 12,
    },
    artWrap: {
      alignItems: 'center',
      paddingTop: 2,
      paddingBottom: 14,
    },
    cover: {
      width: 192,
      height: 192,
      borderRadius: 6,
      backgroundColor: '#1f1f1f',
      elevation: 12,
    },
    mosaic: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      overflow: 'hidden',
    },
    mosaicTile: { width: '50%', height: '50%' },
    fallbackCover: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#2c2c2c' },
    heroTitle: {
      color: palette.text,
      fontSize: 24,
      fontWeight: '800',
      letterSpacing: -0.4,
    },
    heroDesc: {
      color: 'rgba(255,255,255,0.78)',
      fontSize: 13,
      marginTop: 4,
      lineHeight: 17,
    },
    actionRow: {
      marginTop: 6,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    countCol: { flex: 1 },
    metaLine: {
      color: 'rgba(255,255,255,0.76)',
      fontSize: 13.5,
      fontWeight: '500',
    },
    fabGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    shuffleBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    playFab: {
      width: 54,
      height: 54,
      borderRadius: 27,
      backgroundColor: palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
      elevation: 6,
    },
    chipRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 12,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 32,
      paddingHorizontal: 14,
      borderRadius: 999,
      backgroundColor: 'rgba(255,255,255,0.12)',
    },
    chipActive: {
      backgroundColor: palette.accent,
    },
    chipText: {
      color: palette.text,
      fontSize: 12.5,
      fontWeight: '600',
    },
    chipTextActive: {
      color: palette.sidebar,
      fontWeight: '700',
    },
    filterBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 10,
      backgroundColor: 'rgba(255,255,255,0.12)',
      borderRadius: 8,
      paddingHorizontal: 10,
      minHeight: 40,
    },
    filterInput: {
      flex: 1,
      color: palette.text,
      fontSize: 14,
      paddingVertical: 6,
    },
    clearText: {
      color: '#d4d4d4',
      fontSize: 14,
      fontWeight: '700',
      paddingHorizontal: 4,
    },
    dim: { opacity: 0.35 },
    trackList: { paddingTop: 2 },
    loader: { marginVertical: 28 },
    error: { color: '#fca5a5', fontSize: 13, textAlign: 'center', padding: 16 },
    empty: { color: '#a7a7a7', fontSize: 13.5, textAlign: 'center', paddingVertical: 28 },
    loadMoreBtn: {
      marginHorizontal: 16,
      marginTop: 12,
      minHeight: 44,
      borderRadius: 999,
      backgroundColor: palette.surfaceElevated,
      alignItems: 'center',
      justifyContent: 'center',
    },
    loadMoreText: {
      color: palette.text,
      fontSize: 13,
      fontWeight: '700',
    },
  }),
);
