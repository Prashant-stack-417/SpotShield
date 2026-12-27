import { themedStyles } from '../playerTheme';
import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { radius, touchTarget } from '../theme';
import type { PlaybackAudit, TrackState } from '../types';
import { Badge } from './Primitives';

export function QueueSheetModal({
  visible,
  track,
  audit,
  onClose,
}: {
  visible: boolean;
  track: TrackState;
  audit: PlaybackAudit;
  onClose: () => void;
}) {
  const styles = useStyles();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={styles.scrim} onPress={onClose} activeOpacity={1} />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Queue preview</Text>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityLabel="Close queue"
            >
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.pinned}>
            <Text style={styles.kicker}>Now Playing</Text>
            <Text numberOfLines={1} style={styles.nowTitle}>
              {track.title || 'Nothing playing'}
            </Text>
            <Text numberOfLines={1} style={styles.nowSub}>
              {track.artist || 'Spotify Web Player'}
            </Text>
            <View style={styles.badges}>
              <Badge
                label={`Read: ${audit.queueReadStatus}`}
                tone={audit.queueReadStatus === 'SUPPORTED' ? 'ok' : 'warn'}
              />
              <Badge
                label={`Add: ${audit.queueAddStatus}`}
                tone={audit.queueAddStatus === 'SUPPORTED' ? 'ok' : 'warn'}
              />
              <Badge
                label={`Reorder: ${audit.queueReorderStatus}`}
                tone={audit.queueReorderStatus === 'SUPPORTED' ? 'ok' : 'warn'}
              />
            </View>
            {audit.queueRestrictionReason ? (
              <Text style={styles.reason}>Restriction: {audit.queueRestrictionReason}</Text>
            ) : null}
          </View>

          <ScrollView contentContainerStyle={styles.list}>
            {audit.queue.length === 0 ? (
              <Text style={styles.empty}>
                No upcoming tracks exposed by Spotify in the current session.
              </Text>
            ) : (
              audit.queue.map((item, idx) => (
                <View key={`${item.uri}-${idx}`} style={styles.row}>
                  <Text style={styles.index}>{idx + 1}</Text>
                  <View style={styles.rowMeta}>
                    <Text numberOfLines={1} style={styles.rowTitle}>
                      {item.title}
                    </Text>
                    <Text numberOfLines={1} style={styles.rowSub}>
                      {item.subtitle || (item.explicit ? 'Queued' : 'Up next')}
                    </Text>
                  </View>
                  {item.explicit ? <Badge label="Queued" tone="info" /> : null}
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = themedStyles(palette =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: 'rgba(0,0,0,0.68)',
    },
    scrim: {
      flex: 1,
    },
    sheet: {
      maxHeight: '78%',
      backgroundColor: palette.surface,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      borderTopWidth: 1,
      borderColor: palette.borderStrong,
      overflow: 'hidden',
    },
    header: {
      minHeight: 54,
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    title: {
      color: palette.text,
      fontSize: 17,
      fontWeight: '800',
    },
    closeBtn: {
      width: touchTarget.min,
      height: touchTarget.min,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeText: {
      color: palette.subtext,
      fontSize: 18,
      fontWeight: '700',
    },
    pinned: {
      padding: 14,
      backgroundColor: palette.card,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
      gap: 4,
    },
    kicker: {
      color: palette.accent,
      fontSize: 11,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    nowTitle: {
      color: palette.text,
      fontSize: 15,
      fontWeight: '700',
    },
    nowSub: {
      color: palette.subtext,
      fontSize: 12.5,
    },
    badges: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 6,
    },
    reason: {
      color: palette.warn,
      fontSize: 11.5,
      marginTop: 4,
    },
    list: {
      padding: 12,
      gap: 6,
      paddingBottom: 28,
    },
    empty: {
      color: palette.subtext,
      fontSize: 13,
      textAlign: 'center',
      paddingVertical: 28,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: 52,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.md,
      backgroundColor: palette.card,
    },
    index: {
      width: 24,
      color: palette.muted,
      fontSize: 12.5,
      fontWeight: '700',
      textAlign: 'center',
    },
    rowMeta: {
      flex: 1,
      minWidth: 0,
    },
    rowTitle: {
      color: palette.text,
      fontSize: 13.5,
      fontWeight: '600',
    },
    rowSub: {
      color: palette.subtext,
      fontSize: 12,
    },
  }),
);
