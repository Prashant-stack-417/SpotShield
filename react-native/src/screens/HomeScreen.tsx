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
import {HeartIcon, MusicNoteIcon} from '../components/Icons';
import {ActionButton} from '../components/Primitives';

const FILTERS: Array<{id: 'all' | 'music' | 'playlists'; label: string}> = [
  {id: 'all', label: 'All'},
  {id: 'music', label: 'Music'},
  {id: 'playlists', label: 'Playlists'},
];

const CARD_TONES = ['#2f1b4d', '#16382b', '#44201c', '#18324a', '#3d2c14', '#2b2b2b'];

function dedupeByUri(raw: CatalogItem[]): CatalogItem[] {
  const seen = new Set<string>();
  const out: CatalogItem[] = [];
  for (const item of raw) {
    if (!item?.uri || seen.has(item.uri)) continue;
    seen.add(item.uri);
    out.push(item);
  }
  return out;
}

function TileArt({item, idx}: {item: CatalogItem; idx: number}) {
  if (item.kind === 'liked') {
    return (
      <View style={[styles.tileArt, styles.likedTile]}>
        <View style={styles.likedGlow} />
        <HeartIcon color="#ffffff" size={20} />
      </View>
    );
  }
  if (item.art) {
    return <Image source={{uri: item.art}} style={styles.tileArt} />;
  }
  return (
    <View
      style={[
        styles.tileArt,
        {backgroundColor: CARD_TONES[idx % CARD_TONES.length]},
        styles.centerBox,
      ]}>
      <MusicNoteIcon color="rgba(255,255,255,0.85)" size={20} />
    </View>
  );
}

function ShelfCard({
  item,
  idx,
  size = 158,
  onPress,
}: {
  item: CatalogItem;
  idx: number;
  size?: number;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity activeOpacity={0.8} onPress={onPress} style={[styles.shelfCard, {width: size}]}>
      {item.kind === 'liked' ? (
        <View style={[styles.shelfArt, styles.likedTile, {width: size, height: size}]}>
          <View style={styles.likedGlowLg} />
          <HeartIcon color="#ffffff" size={50} />
        </View>
      ) : item.art ? (
        <Image source={{uri: item.art}} style={[styles.shelfArt, {width: size, height: size}]} />
      ) : (
        <View
          style={[
            styles.shelfArt,
            {width: size, height: size, backgroundColor: CARD_TONES[idx % CARD_TONES.length]},
            styles.centerBox,
          ]}>
          <MusicNoteIcon color="rgba(255,255,255,0.85)" size={42} />
        </View>
      )}
      <Text numberOfLines={2} style={styles.shelfTitle}>
        {item.title}
      </Text>
      <Text numberOfLines={1} style={styles.shelfSub}>
        {item.subtitle || (item.kind === 'playlist' ? 'Playlist' : 'Album')}
      </Text>
    </TouchableOpacity>
  );
}

export function HomeScreen({
  onSelectItem,
  onOpenWebPlayer,
  onOpenDrawer,
  onShowAllRecents,
  avatarUrl = '',
  displayName = '',
}: {
  onSelectItem: (item: CatalogItem) => void;
  onOpenWebPlayer: () => void;
  onOpenDrawer?: () => void;
  onShowAllRecents?: () => void;
  avatarUrl?: string;
  displayName?: string;
}) {
  const [filter, setFilter] = useState<'all' | 'music' | 'playlists'>('all');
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
      setItems(dedupeByUri(Array.isArray(res.items) ? res.items : []));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const {quickTiles, playlistShelf, recentsShelf, recentTracks} = useMemo(() => {
    const collections = items.filter(i => i.kind !== 'track');
    const tracks = items.filter(i => i.kind === 'track');
    const filteredCollections =
      filter === 'playlists'
        ? collections.filter(i => i.kind === 'playlist' || i.kind === 'liked')
        : collections;
    return {
      quickTiles: filteredCollections.slice(0, 8),
      playlistShelf: filteredCollections.slice(0, 14),
      recentsShelf:
        filteredCollections.length > 8
          ? filteredCollections.slice(8, 20)
          : filteredCollections.slice(0, 10),
      recentTracks: filter === 'playlists' ? [] : tracks.slice(0, 8),
    };
  }, [filter, items]);

  const initial = (displayName || 'S').trim().charAt(0).toUpperCase() || 'S';

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={load} tintColor="#1ed760" />
      }>
      <View style={styles.topRow}>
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
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pillRow}>
          {FILTERS.map(f => {
            const active = filter === f.id;
            return (
              <TouchableOpacity
                key={f.id}
                onPress={() => setFilter(f.id)}
                accessibilityRole="button"
                accessibilityState={{selected: active}}
                style={[styles.pill, active && styles.pillActive]}>
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {error ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>Connect Spotify</Text>
          <Text style={styles.noticeText}>{error}</Text>
          <View style={styles.noticeBtns}>
            <ActionButton
              compact
              label="Open Login / Web"
              variant="primary"
              onPress={onOpenWebPlayer}
              style={styles.flex}
            />
            <ActionButton compact label="Retry" onPress={load} />
          </View>
        </View>
      ) : null}

      {loading && items.length === 0 ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color="#1ed760" size="large" />
          <Text style={styles.muted}>Loading your Spotify Home...</Text>
        </View>
      ) : null}

      {quickTiles.length > 0 ? (
        <View style={styles.grid}>
          {quickTiles.map((item, idx) => (
            <TouchableOpacity
              key={item.uri}
              activeOpacity={0.8}
              onPress={() => onSelectItem(item)}
              style={styles.tile}>
              <TileArt item={item} idx={idx} />
              <Text numberOfLines={2} style={styles.tileTitle}>
                {item.title}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {playlistShelf.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Your playlists</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.shelfRow}>
            {playlistShelf.map((item, idx) => (
              <ShelfCard
                key={`shelf-${item.uri}`}
                item={item}
                idx={idx}
                size={158}
                onPress={() => onSelectItem(item)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {recentsShelf.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitleNoPad}>Recents</Text>
            {onShowAllRecents ? (
              <TouchableOpacity onPress={onShowAllRecents} accessibilityRole="button">
                <Text style={styles.showAll}>Show all</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.shelfRow}>
            {recentsShelf.map((item, idx) => (
              <ShelfCard
                key={`rec-${item.uri}`}
                item={item}
                idx={idx + 3}
                size={136}
                onPress={() => onSelectItem(item)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {recentTracks.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Recently played songs</Text>
          {recentTracks.map(item => (
            <CatalogRow key={`rp-${item.uri}`} item={item} onPress={() => onSelectItem(item)} />
          ))}
        </View>
      ) : null}

      {!loading && !error && items.length === 0 ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>Ready to browse</Text>
          <Text style={styles.noticeText}>
            Open Spotify Web once to finish loading your account, then pull down to refresh.
          </Text>
          <ActionButton
            compact
            label="Open Web View"
            variant="primary"
            onPress={onOpenWebPlayer}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: '#121212'},
  content: {paddingTop: 10, paddingBottom: 24, gap: 20},
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 10,
  },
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
  pillRow: {flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 10},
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
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 14,
  },
  tile: {
    width: '48.7%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#282828',
    borderRadius: 5,
    overflow: 'hidden',
    height: 56,
  },
  tileArt: {width: 56, height: 56, backgroundColor: '#1a1a1a'},
  centerBox: {alignItems: 'center', justifyContent: 'center'},
  likedTile: {
    backgroundColor: '#450af5',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  likedGlow: {
    position: 'absolute',
    right: -14,
    bottom: -14,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#8e8ee5',
    opacity: 0.72,
  },
  likedGlowLg: {
    position: 'absolute',
    right: -32,
    bottom: -32,
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: '#8e8ee5',
    opacity: 0.65,
  },
  tileTitle: {
    flex: 1,
    color: '#ffffff',
    fontSize: 12.5,
    fontWeight: '700',
    paddingHorizontal: 9,
    lineHeight: 16,
  },
  section: {gap: 12},
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  sectionTitle: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
    paddingHorizontal: 14,
  },
  sectionTitleNoPad: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  showAll: {color: '#b3b3b3', fontSize: 13, fontWeight: '700'},
  shelfRow: {paddingHorizontal: 14, gap: 12},
  shelfCard: {gap: 6},
  shelfArt: {borderRadius: 6, backgroundColor: '#282828'},
  shelfTitle: {color: '#ffffff', fontSize: 13.5, fontWeight: '700', lineHeight: 17},
  shelfSub: {color: '#a7a7a7', fontSize: 12.5},
  noticeCard: {
    marginHorizontal: 14,
    backgroundColor: '#1e1e1e',
    borderRadius: 12,
    padding: 16,
    gap: 10,
  },
  noticeTitle: {color: '#ffffff', fontSize: 16, fontWeight: '700'},
  noticeText: {color: '#b3b3b3', fontSize: 13, lineHeight: 18},
  noticeBtns: {flexDirection: 'row', gap: 8},
  flex: {flex: 1},
  loadingWrap: {paddingVertical: 48, alignItems: 'center', gap: 12},
  muted: {color: '#b3b3b3', fontSize: 13},
});
