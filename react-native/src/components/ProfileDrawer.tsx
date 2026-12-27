import { themedStyles } from '../playerTheme';
import React, { useContext } from 'react';
import { Image, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { TabId } from '../types';
import { ClockIcon, GlobeIcon, QueueIcon, ReloadIcon, SpotShieldIcon } from './Icons';

export function ProfileDrawer({
  visible,
  displayName,
  avatarUrl,
  onClose,
  onOpenWebPlayer,
  onReload,
  onOpenLiked,
  onOpenQueue,
  onOpenTab,
}: {
  visible: boolean;
  displayName: string;
  avatarUrl: string;
  onClose: () => void;
  onOpenWebPlayer: () => void;
  onReload: () => void;
  onOpenLiked: () => void;
  onOpenQueue: () => void;
  onOpenTab: (tab: TabId) => void;
}) {
  const styles = useStyles();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const initial = (displayName || 'S').trim().charAt(0).toUpperCase() || 'S';

  const run = (fn: () => void) => {
    onClose();
    fn();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View
          style={[
            styles.drawer,
            { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 16 },
          ]}
        >
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => run(onOpenWebPlayer)}
            style={styles.profileRow}
          >
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback]}>
                <Text style={styles.avatarText}>{initial}</Text>
              </View>
            )}
            <View style={styles.profileMeta}>
              <Text numberOfLines={1} style={styles.profileName}>
                {displayName || 'SpotShield'}
              </Text>
              <Text style={styles.profileSub}>Open Spotify Web</Text>
            </View>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => run(onOpenWebPlayer)}
            style={styles.row}
          >
            <GlobeIcon color="#ffffff" size={22} />
            <Text style={styles.rowText}>Account / Web Login</Text>
          </TouchableOpacity>

          <TouchableOpacity activeOpacity={0.75} onPress={() => run(onReload)} style={styles.row}>
            <ReloadIcon color="#ffffff" size={21} />
            <Text style={styles.rowText}>Reload Spotify Player</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => run(onOpenLiked)}
            style={styles.row}
          >
            <ClockIcon color="#ffffff" size={21} />
            <Text style={styles.rowText}>Recents &amp; Liked Songs</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => run(onOpenQueue)}
            style={styles.row}
          >
            <QueueIcon color="#ffffff" size={21} />
            <Text style={styles.rowText}>Queue</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => run(() => onOpenTab('themes'))}
            style={styles.row}
          >
            <SpotShieldIcon color="#1ed760" size={21} />
            <Text style={styles.rowText}>Themes &amp; Extensions</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => run(() => onOpenTab('settings'))}
            style={styles.row}
          >
            <SpotShieldIcon color="#ffffff" size={21} />
            <Text style={styles.rowText}>Settings and privacy</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          activeOpacity={1}
          onPress={onClose}
          accessibilityLabel="Close menu"
          style={styles.scrim}
        />
      </View>
    </Modal>
  );
}

const useStyles = themedStyles(palette =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      flexDirection: 'row',
    },
    drawer: {
      width: '82%',
      maxWidth: 340,
      backgroundColor: '#1f1f1f',
      paddingHorizontal: 18,
      elevation: 16,
    },
    scrim: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.68)',
    },
    profileRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingBottom: 16,
    },
    avatar: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: '#2c2c2c',
    },
    avatarFallback: {
      backgroundColor: palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      color: palette.sidebar,
      fontSize: 20,
      fontWeight: '800',
    },
    profileMeta: {
      flex: 1,
      gap: 2,
    },
    profileName: {
      color: palette.text,
      fontSize: 20,
      fontWeight: '800',
    },
    profileSub: {
      color: palette.subtext,
      fontSize: 13,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: 'rgba(255,255,255,0.16)',
      marginBottom: 10,
    },
    row: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
      paddingHorizontal: 2,
    },
    rowText: {
      color: palette.text,
      fontSize: 16,
      fontWeight: '500',
    },
  }),
);
