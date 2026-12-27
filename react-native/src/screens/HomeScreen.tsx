import { themedStyles } from '../playerTheme';
import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import {
  ActivityIndicator,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SpotShieldBridge } from '../native/SpotShieldBridge';
import type { CatalogItem } from '../types';
import { CatalogRow } from '../components/CatalogRow';
import { LikedCover, MusicNoteIcon } from '../components/Icons';
import { ActionButton } from '../components/Primitives';

const FILTERS: Array<{ id: 'all' | 'music' | 'playlists'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'music', label: 'Music' },
  { id: 'playlists', label: 'Playlists' },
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

function TileArt({ item, idx }: { item: CatalogItem; idx: number }) {
  const styles = useStyles();
  if (item.kind === 'liked') {
    return <LikedCover size={56} borderRadius={0} heartSize={20} />;
  }
  if (item.art) {
    return <Image source={{ uri: item.art }} style={styles.tileArt} />;
  }
  return (
    <View
      style={[
        styles.tileArt,
        { backgroundColor: CARD_TONES[idx % CARD_TONES.length] },
        styles.centerBox,
      ]}
    >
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
  const styles = useStyles();
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      style={[styles.shelfCard, { width: size }]}
    >
      {item.kind === 'liked' ? (
        <LikedCover size={size} borderRadius={6} heartSize={Math.round(size * 0.34)} />
      ) : item.art ? (
        <Image
          source={{ uri: item.art }}
          style={[styles.shelfArt, { width: size, height: size }]}
        />
      ) : (
        <View
          style={[
            styles.shelfArt,
            { width: size, height: size, backgroundColor: CARD_TONES[idx % CARD_TONES.length] },
            styles.centerBox,
          ]}
        >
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
  connection,
  onLogin,
  avatarUrl = '',
  displayName = '',
}: {
  onSelectItem: (item: CatalogItem) => void;
  onOpenWebPlayer: () => void;
  onOpenDrawer?: () => void;
  connection?: string;
  onLogin?: () => void;
  avatarUrl?: string;
  displayName?: string;
}) {
  const styles = useStyles();
  const { width, height } = useWindowDimensions();
  const [filter, setFilter] = useState<'all' | 'music' | 'playlists'>('all');
  const request = useRef(0);
  const [history, setHistory] = useState<CatalogItem[]>([]);
  const [waiting, setWaiting] = useState(connection === 'loading');
  const [expanded, setExpanded] = useState(false);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    SpotShieldBridge.catalogRequest('recents').then(result => {
      if (request.current === id) setHistory(result.items || []);
    });
    setError('');
    const res = await SpotShieldBridge.catalogRequest('home');
    if (request.current !== id) return;
    if (res.error) {
      setError(res.error);
      setItems([]);
    } else {
      setItems(dedupeByUri(Array.isArray(res.items) ? res.items : []));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (connection === 'loading') {
      setWaiting(true);
      const timer = setTimeout(() => setWaiting(false), 9000);
      return () => clearTimeout(timer);
    }
    setWaiting(false);
    load();
    const counter = request;
    return () => {
      counter.current++;
    };
  }, [load, connection]);

  const { quickTiles, playlistShelf, recentTracks } = useMemo(() => {
    const collections = items.filter(i => ['playlist', 'liked', 'album'].includes(i.kind));
    const quick =
      filter === 'music'
        ? history
        : filter === 'playlists'
        ? collections.filter(i => i.kind !== 'album')
        : collections;
    return {
      quickTiles: quick.slice(0, 8),
      playlistShelf: filter === 'music' ? [] : quick.slice(8).filter(i => i.kind === 'playlist'),
      recentTracks: filter === 'playlists' ? [] : history.slice(filter === 'music' ? 8 : 0),
    };
  }, [filter, items, history]);

  const initial = (displayName || 'S').trim().charAt(0).toUpperCase() || 'S';

  const compact = height < 440;
  if (waiting || error || connection === 'loading') {
    const signedOut = /sign in/i.test(error);
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.welcome}>
        <View style={[styles.welcomeInner, compact && styles.welcomeWide]}>
          {!compact || width > 510 ? (
            <View
              style={styles.wave}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {[10, 22, 40, 24, 55, 78, 42, 62, 94, 58, 34, 70, 48, 25, 45, 26, 10].map(
                (bar, i) => (
                  <View
                    key={i}
                    style={[styles.waveBar, { height: bar, opacity: 0.45 + bar / 170 }]}
                  />
                ),
              )}
            </View>
          ) : null}
          <View style={styles.invite}>
            <Text style={styles.welcomeTitle}>
              {waiting
                ? 'Connecting to Spotify'
                : signedOut
                ? 'Your music in SpotShield'
                : 'Connect Spotify'}
            </Text>
            {waiting ? (
              <ActivityIndicator />
            ) : (
              <Text style={styles.welcomeCopy}>
                {signedOut
                  ? 'Sign in to see your playlists, liked songs and listening history.'
                  : error || 'The player is taking longer than expected.'}
              </Text>
            )}
            {!waiting && (
              <ActionButton
                label="Sign in"
                variant="primary"
                onPress={onLogin || onOpenWebPlayer}
              />
            )}
            <View style={styles.welcomeActions}>
              <ActionButton label="Open Web Player" compact onPress={onOpenWebPlayer} />
              {!waiting && !signedOut && (
                <ActionButton
                  compact
                  label="Retry"
                  onPress={() => {
                    if (connection === 'loading') SpotShieldBridge.reloadPlayer(true);
                    else load();
                  }}
                />
              )}
            </View>
          </View>
        </View>
      </ScrollView>
    );
  }
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={loading && items.length > 0}
          onRefresh={load}
          tintColor="#1ed760"
        />
      }
    >
      <View style={styles.topRow}>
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
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pillRow}
        >
          {FILTERS.map(f => {
            const active = filter === f.id;
            return (
              <TouchableOpacity
                key={f.id}
                onPress={() => setFilter(f.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.pill, active && styles.pillActive]}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>{f.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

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
              key={item.uri + idx}
              activeOpacity={0.8}
              onPress={() => onSelectItem(item)}
              style={styles.tile}
            >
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
            contentContainerStyle={styles.shelfRow}
          >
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

      {recentTracks.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitleNoPad}>Recently played songs</Text>
            {recentTracks.length > 8 ? (
              <TouchableOpacity onPress={() => setExpanded(v => !v)} accessibilityRole="button">
                <Text style={styles.showAll}>{expanded ? 'Show less' : 'Show all'}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          {recentTracks.slice(0, expanded ? undefined : 8).map((item, idx) => (
            <CatalogRow key={item.uri + idx} item={item} onPress={() => onSelectItem(item)} />
          ))}
        </View>
      ) : null}
      {filter === 'music' && !loading && !history.length ? (
        <Text style={styles.muted}>No listening history available.</Text>
      ) : null}

      {!loading && !error && items.length === 0 ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>Ready to browse</Text>
          <Text style={styles.noticeText}>
            Open Spotify Web once to finish loading your account, then pull down to refresh.
          </Text>
          <ActionButton compact label="Open Web View" variant="primary" onPress={onOpenWebPlayer} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const useStyles = themedStyles(palette =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: palette.bg },
    content: { paddingTop: 10, paddingBottom: 24, gap: 20 },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      gap: 10,
    },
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
    pillRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 10 },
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
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      paddingHorizontal: 14,
    },
    tile: {
      width: '48%',
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: palette.card,
      borderRadius: 5,
      overflow: 'hidden',
      minHeight: 56,
    },
    tileArt: { width: 56, height: 56, backgroundColor: '#1a1a1a' },
    centerBox: { alignItems: 'center', justifyContent: 'center' },
    tileTitle: {
      flex: 1,
      color: palette.text,
      fontSize: 12.5,
      fontWeight: '700',
      paddingHorizontal: 9,
      lineHeight: 16,
    },
    section: { gap: 12 },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
    },
    sectionTitle: {
      color: palette.text,
      fontSize: 22,
      fontWeight: '800',
      letterSpacing: -0.3,
      paddingHorizontal: 14,
    },
    sectionTitleNoPad: {
      color: palette.text,
      fontSize: 22,
      fontWeight: '800',
      letterSpacing: -0.3,
    },
    showAll: { color: palette.subtext, fontSize: 13, fontWeight: '700' },
    shelfRow: { paddingHorizontal: 14, gap: 12 },
    shelfCard: { gap: 6 },
    shelfArt: { borderRadius: 6, backgroundColor: palette.card },
    shelfTitle: { color: palette.text, fontSize: 13.5, fontWeight: '700', lineHeight: 17 },
    shelfSub: { color: '#a7a7a7', fontSize: 12.5 },
    noticeCard: {
      marginHorizontal: 14,
      backgroundColor: '#1e1e1e',
      borderRadius: 12,
      padding: 16,
      gap: 10,
    },
    noticeTitle: { color: palette.text, fontSize: 16, fontWeight: '700' },
    noticeText: { color: palette.subtext, fontSize: 13, lineHeight: 18 },
    welcome: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
    welcomeInner: { width: '100%', maxWidth: 380, alignItems: 'center', gap: 26 },
    welcomeWide: { maxWidth: 660, flexDirection: 'row', justifyContent: 'center' },
    wave: {
      height: 100,
      flexDirection: 'row',
      gap: 5,
      alignItems: 'center',
      justifyContent: 'center',
    },
    waveBar: { width: 6, borderRadius: 4, backgroundColor: palette.accent },
    invite: { width: '100%', flexShrink: 1, gap: 12, maxWidth: 350 },
    welcomeTitle: { fontSize: 26, fontWeight: '800', color: palette.text, textAlign: 'center' },
    welcomeCopy: {
      fontSize: 15,
      lineHeight: 21,
      color: palette.subtext,
      textAlign: 'center',
      marginBottom: 6,
    },
    welcomeActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
    flex: { flex: 1 },
    loadingWrap: { paddingVertical: 48, alignItems: 'center', gap: 12 },
    muted: { color: palette.subtext, fontSize: 13 },
  }),
);
