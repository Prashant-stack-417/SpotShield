import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {NativePlayerView} from '../native/SpotShieldBridge';
import {colors, radius} from '../theme';

export function PlayerScreen({hidden}: {hidden: boolean}) {
  return (
    <View
      pointerEvents={hidden ? 'none' : 'auto'}
      style={[styles.container, hidden && styles.hidden]}>
      {NativePlayerView ? (
        <NativePlayerView style={styles.webview} />
      ) : (
        <View style={styles.fallback}>
          <Text style={styles.logo}>SpotShield Web</Text>
          <Text style={styles.desc}>
            Official Spotify Web Player runs inside the native Android WebView
            (Widevine DRM + WebMessagePort bridge). Run this APK on Android to stream.
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.black,
  },
  hidden: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    opacity: 0,
    zIndex: -1,
  },
  webview: {
    flex: 1,
    backgroundColor: colors.black,
  },
  fallback: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  logo: {
    color: colors.accent,
    fontSize: 22,
    fontWeight: '800',
  },
  desc: {
    color: colors.subtext,
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 340,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 14,
  },
});
