import React, {useMemo, useState} from 'react';
import {ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {spicetifyCore} from '../core/spicetifyCore';
import {colors, radius} from '../theme';
import type {SpotShieldState, ThemeSchemeMap} from '../types';
import {ColorIniModal} from '../components/ColorIniModal';
import {ActionButton, Card, SectionTitle} from '../components/Primitives';

export function ColorsScreen({
  state,
  onUpdate,
  onToast,
}: {
  state: SpotShieldState;
  onUpdate: (fn: (prev: SpotShieldState) => SpotShieldState) => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const [iniOpen, setIniOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const palette = useMemo(() => spicetifyCore.resolvePalette(state), [state]);

  const commitKey = async (key: string, raw: string) => {
    const hex = spicetifyCore.normalizeHex(raw);
    if (!hex) {
      onToast(`Invalid hex for --spice-${key}`, true);
      setDrafts(prev => {
        const next = {...prev};
        delete next[key];
        return next;
      });
      return;
    }
    await onUpdate(prev => ({
      ...prev,
      colorOverrides: {...prev.colorOverrides, [key]: hex},
    }));
    setDrafts(prev => {
      const next = {...prev};
      delete next[key];
      return next;
    });
  };

  const handleImportIni = async (schemes: ThemeSchemeMap) => {
    const first = Object.keys(schemes)[0];
    await onUpdate(prev => ({
      ...prev,
      theme: {
        ...(prev.theme || {id: 'custom-ini', name: 'Imported color.ini', css: ''}),
        schemes: {...(prev.theme?.schemes || {}), ...schemes},
      },
      scheme: first,
      colorOverrides: {},
    }));
    setIniOpen(false);
    onToast(`Imported ${Object.keys(schemes).length} scheme(s).`);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <SectionTitle
        title="Live Palette Preview"
        subtitle="Edits compile to --spice-* variables injected into Spotify."
      />

      <View style={[styles.mockup, {backgroundColor: `#${palette.main}`}]}>
        <View style={[styles.mockBar, {backgroundColor: `#${palette.sidebar}`}]}>
          <Text style={[styles.mockBrand, {color: `#${palette.button}`}]}>Spotify</Text>
          <Text style={[styles.mockSub, {color: `#${palette.subtext}`}]}>Preview</Text>
        </View>
        <View style={[styles.mockCard, {backgroundColor: `#${palette.card}`}]}>
          <Text style={[styles.mockTitle, {color: `#${palette.text}`}]}>
            {state.theme?.name || 'Custom Palette'}
          </Text>
          <Text style={[styles.mockSub, {color: `#${palette.subtext}`}]}>
            {state.scheme || 'Default scheme'}
          </Text>
          <View style={[styles.mockPill, {backgroundColor: `#${palette.button}`}]}>
            <Text style={[styles.mockPillText, {color: `#${palette.main}`}]}>Play</Text>
          </View>
        </View>
        <View style={[styles.mockPlayer, {backgroundColor: `#${palette.player}`}]}>
          <View style={[styles.mockDot, {backgroundColor: `#${palette['button-active']}`}]} />
          <Text style={[styles.mockSub, {color: `#${palette.text}`}]}>Now Playing Bar</Text>
        </View>
      </View>

      <View style={styles.actions}>
        <ActionButton
          label="Import color.ini"
          variant="primary"
          onPress={() => setIniOpen(true)}
          style={styles.flex}
        />
        <ActionButton
          label="Reset Overrides"
          onPress={async () => {
            await onUpdate(prev => ({...prev, colorOverrides: {}}));
            setDrafts({});
            onToast('Cleared color overrides.');
          }}
          style={styles.flex}
        />
      </View>

      <SectionTitle title="Spicetify Color Tokens (18)" />
      <Card>
        {spicetifyCore.COLOR_ORDER.map(key => {
          const val = drafts[key] ?? palette[key] ?? '121212';
          const previewHex = spicetifyCore.normalizeHex(val) || palette[key] || '121212';
          return (
            <View key={key} style={styles.tokenRow}>
              <View style={[styles.swatch, {backgroundColor: `#${previewHex}`}]} />
              <Text numberOfLines={1} style={styles.tokenName}>
                --spice-{key}
              </Text>
              <TextInput
                value={val}
                onChangeText={t => setDrafts(prev => ({...prev, [key]: t}))}
                onSubmitEditing={() => commitKey(key, val)}
                onEndEditing={() => {
                  if (drafts[key] !== undefined) commitKey(key, drafts[key]);
                }}
                maxLength={9}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.hexInput}
              />
            </View>
          );
        })}
      </Card>

      <ColorIniModal
        visible={iniOpen}
        onClose={() => setIniOpen(false)}
        onImport={handleImportIni}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {padding: 14, gap: 10, paddingBottom: 110},
  mockup: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
  mockBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  mockBrand: {fontSize: 13.5, fontWeight: '800'},
  mockCard: {
    margin: 12,
    borderRadius: radius.md,
    padding: 12,
    gap: 4,
    alignItems: 'flex-start',
  },
  mockTitle: {fontSize: 15, fontWeight: '800'},
  mockSub: {fontSize: 12},
  mockPill: {marginTop: 6, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 6},
  mockPillText: {fontSize: 12, fontWeight: '800'},
  mockPlayer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  mockDot: {width: 8, height: 8, borderRadius: 4},
  actions: {flexDirection: 'row', gap: 10},
  flex: {flex: 1},
  tokenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: 4,
  },
  swatch: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  tokenName: {flex: 1, color: colors.text, fontSize: 12.5, fontFamily: 'monospace'},
  hexInput: {
    width: 84,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
    color: colors.text,
    fontFamily: 'monospace',
    fontSize: 12.5,
    textAlign: 'center',
  },
});
