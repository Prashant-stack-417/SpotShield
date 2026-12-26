import React, {useEffect, useMemo, useState} from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {spicetifyCore} from '../core/spicetifyCore';
import {
  CURATED_THEMES,
  downloadTheme,
  fetchThemesCatalog,
  installThemeFromUrl,
  searchCommunityCatalog,
} from '../services/marketplace';
import {colors, radius} from '../theme';
import type {InstalledTheme, MarketplaceEntry, SpotShieldState} from '../types';
import {ActionButton, Badge, Card, ChipButton, SectionTitle} from '../components/Primitives';

export function ThemesScreen({
  state,
  onUpdate,
  onToast,
}: {
  state: SpotShieldState;
  onUpdate: (fn: (prev: SpotShieldState) => SpotShieldState) => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState<MarketplaceEntry[]>(CURATED_THEMES);
  const [loading, setLoading] = useState(false);
  const [searchingCommunity, setSearchingCommunity] = useState(false);
  const [installingKey, setInstallingKey] = useState<string | null>(null);
  const [customName, setCustomName] = useState('');
  const [customCssUrl, setCustomCssUrl] = useState('');
  const [customIniUrl, setCustomIniUrl] = useState('');
  const [installingUrl, setInstallingUrl] = useState(false);

  const loadCatalog = () => {
    setLoading(true);
    fetchThemesCatalog(state.options.githubToken)
      .then(items => setCatalog(items))
      .catch(() => onToast('Offline: showing curated themes.', true))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchThemesCatalog(state.options.githubToken)
      .then(items => {
        if (alive) setCatalog(items);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [state.options.githubToken]);

  const searchCommunity = async () => {
    setSearchingCommunity(true);
    try {
      const found = await searchCommunityCatalog('theme', query, state.options.githubToken);
      if (!found.length) {
        onToast('No community theme manifests matched.');
        return;
      }
      setCatalog(prev => {
        const seen = new Set(prev.map(i => i.key));
        return [...prev, ...found.filter(i => !seen.has(i.key))];
      });
      onToast(`Added ${found.length} community theme(s).`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Community search failed', true);
    } finally {
      setSearchingCommunity(false);
    }
  };

  const handleInstallUrl = async () => {
    setInstallingUrl(true);
    try {
      const built = await installThemeFromUrl(
        customName,
        customCssUrl,
        customIniUrl,
        state.options.githubToken,
      );
      const firstScheme = Object.keys(built.schemes)[0] || null;
      await onUpdate(prev => ({
        ...prev,
        theme: {
          id: `url:${built.source}`,
          name: built.name,
          description: 'Installed from HTTPS URL',
          css: built.css,
          schemes: built.schemes,
          builtIn: false,
          source: built.source,
        },
        scheme: firstScheme,
        colorOverrides: {},
      }));
      setCustomName('');
      setCustomCssUrl('');
      setCustomIniUrl('');
      onToast(`Installed ${built.name}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'URL theme install failed', true);
    } finally {
      setInstallingUrl(false);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog.slice(0, 30);
    return catalog
      .filter(
        item =>
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.author.toLowerCase().includes(q),
      )
      .slice(0, 30);
  }, [catalog, query]);

  const applyPreset = async (preset: InstalledTheme) => {
    const schemeName = preset.schemes ? Object.keys(preset.schemes)[0] || null : null;
    await onUpdate(prev => ({
      ...prev,
      theme: {...preset, builtIn: true},
      scheme: schemeName,
      colorOverrides: {},
    }));
    onToast(`Applied theme: ${preset.name}`);
  };

  const installMarketplaceTheme = async (entry: MarketplaceEntry) => {
    setInstallingKey(entry.key);
    try {
      const {css, schemes} = await downloadTheme(entry, state.options.githubToken);
      const schemeNames = Object.keys(schemes);
      await onUpdate(prev => ({
        ...prev,
        theme: {
          id: entry.key,
          name: entry.name,
          description: entry.description,
          css,
          schemes,
          builtIn: false,
          source: entry.url,
        },
        scheme: schemeNames[0] || null,
        colorOverrides: {},
      }));
      onToast(`Installed ${entry.name}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Theme install failed', true);
    } finally {
      setInstallingKey(null);
    }
  };

  const activeSchemes = state.theme?.schemes ? Object.keys(state.theme.schemes) : [];

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <SectionTitle
        title="Built-in Themes"
        subtitle="Instant palettes tailored for OLED & mobile screens."
      />

      {state.theme ? (
        <Card>
          <View style={styles.rowBetween}>
            <View style={styles.flex}>
              <Badge label="Active" tone="ok" />
              <Text style={styles.activeName}>{state.theme.name}</Text>
              <Text style={styles.desc}>{state.theme.description || 'Custom theme active'}</Text>
            </View>
            <ActionButton
              compact
              label="Clear"
              onPress={async () => {
                await onUpdate(prev => ({
                  ...prev,
                  theme: null,
                  scheme: null,
                  colorOverrides: {},
                }));
                onToast('Removed active theme.');
              }}
            />
          </View>
          {activeSchemes.length > 1 ? (
            <View style={styles.chips}>
              {activeSchemes.map(sc => (
                <ChipButton
                  key={sc}
                  label={sc}
                  active={state.scheme === sc}
                  onPress={async () => {
                    await onUpdate(prev => ({...prev, scheme: sc, colorOverrides: {}}));
                    onToast(`Scheme: ${sc}`);
                  }}
                />
              ))}
            </View>
          ) : null}
        </Card>
      ) : null}

      {spicetifyCore.BUILTIN_PRESETS.map(preset => {
        const isCurrent = state.theme?.id === preset.id;
        const firstScheme = preset.schemes ? Object.values(preset.schemes)[0] : null;
        return (
          <Card key={preset.id}>
            <View style={styles.rowBetween}>
              <View style={styles.flex}>
                <Text style={styles.title}>{preset.name}</Text>
                <Text style={styles.desc}>{preset.description}</Text>
                {firstScheme ? (
                  <View style={styles.swatches}>
                    {['main', 'card', 'button', 'text'].map(k => (
                      <View
                        key={k}
                        style={[
                          styles.swatch,
                          {backgroundColor: `#${firstScheme[k] || '121212'}`},
                        ]}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
              <ActionButton
                compact
                label={isCurrent ? 'Active' : 'Apply'}
                variant={isCurrent ? 'secondary' : 'primary'}
                onPress={() => applyPreset(preset)}
              />
            </View>
          </Card>
        );
      })}

      <SectionTitle
        title="Spicetify Marketplace"
        subtitle={loading ? 'Refreshing catalog...' : `${catalog.length} themes indexed`}
      />
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search themes..."
        placeholderTextColor={colors.muted}
        style={styles.search}
        autoCapitalize="none"
      />
      <View style={styles.btnRow}>
        <ActionButton
          compact
          label="Search GitHub"
          busy={searchingCommunity}
          onPress={searchCommunity}
          style={styles.flexBtn}
        />
        <ActionButton
          compact
          label="Retry"
          busy={loading}
          onPress={loadCatalog}
        />
      </View>

      <Card>
        <Text style={styles.title}>Install Theme from HTTPS URL</Text>
        <TextInput
          value={customName}
          onChangeText={setCustomName}
          placeholder="Theme name (optional)"
          placeholderTextColor={colors.muted}
          style={styles.search}
        />
        <TextInput
          value={customCssUrl}
          onChangeText={setCustomCssUrl}
          placeholder="https://.../user.css"
          placeholderTextColor={colors.muted}
          style={styles.search}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <TextInput
          value={customIniUrl}
          onChangeText={setCustomIniUrl}
          placeholder="https://.../color.ini (optional)"
          placeholderTextColor={colors.muted}
          style={styles.search}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <ActionButton
          compact
          variant="primary"
          label="Install Theme URL"
          busy={installingUrl}
          onPress={handleInstallUrl}
        />
      </Card>

      {filtered.map(entry => {
        const isCurrent = state.theme?.id === entry.key;
        return (
          <Card key={entry.key}>
            <View style={styles.rowBetween}>
              <View style={styles.flex}>
                <View style={styles.tagRow}>
                  <Text style={styles.title}>{entry.name}</Text>
                  {entry.official ? <Badge label="Official" tone="info" /> : null}
                </View>
                <Text numberOfLines={2} style={styles.desc}>
                  {entry.description || `By ${entry.author}`}
                </Text>
              </View>
              <ActionButton
                compact
                label={isCurrent ? 'Installed' : 'Install'}
                variant={isCurrent ? 'secondary' : 'primary'}
                busy={installingKey === entry.key}
                onPress={() => installMarketplaceTheme(entry)}
              />
            </View>
          </Card>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {padding: 14, gap: 10, paddingBottom: 110},
  rowBetween: {flexDirection: 'row', alignItems: 'center', gap: 12},
  flex: {flex: 1, minWidth: 0, gap: 4},
  activeName: {color: colors.text, fontSize: 16, fontWeight: '800', marginTop: 4},
  title: {color: colors.text, fontSize: 14.5, fontWeight: '700'},
  desc: {color: colors.subtext, fontSize: 12.5, lineHeight: 17},
  swatches: {flexDirection: 'row', gap: 6, marginTop: 4},
  swatch: {width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)'},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6},
  btnRow: {flexDirection: 'row', gap: 8, alignItems: 'center'},
  flexBtn: {flex: 1},
  tagRow: {flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap'},
  search: {
    minHeight: 46,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    color: colors.text,
    fontSize: 14,
  },
});
