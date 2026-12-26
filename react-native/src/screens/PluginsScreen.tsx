import React, {useEffect, useMemo, useState} from 'react';
import {ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {
  CURATED_EXTENSIONS,
  downloadExtensionCode,
  fetchExtensionsCatalog,
  searchCommunityCatalog,
} from '../services/marketplace';
import {colors, radius} from '../theme';
import type {InstalledExtension, MarketplaceEntry, SpotShieldState} from '../types';
import {AddExtensionModal} from '../components/AddExtensionModal';
import {
  ExtensionConsentModal,
  type ConsentCandidate,
} from '../components/ExtensionConsentModal';
import {ActionButton, Badge, Card, SectionTitle, ToggleRow} from '../components/Primitives';

export function PluginsScreen({
  state,
  onUpdate,
  onToast,
}: {
  state: SpotShieldState;
  onUpdate: (fn: (prev: SpotShieldState) => SpotShieldState) => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const [catalog, setCatalog] = useState<MarketplaceEntry[]>(CURATED_EXTENSIONS);
  const [query, setQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [searchingCommunity, setSearchingCommunity] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [candidate, setCandidate] = useState<ConsentCandidate | null>(null);

  const loadCatalog = () => {
    setLoading(true);
    fetchExtensionsCatalog(state.options.githubToken)
      .then(list => setCatalog(list))
      .catch(() => onToast('Offline: showing curated extensions.', true))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchExtensionsCatalog(state.options.githubToken)
      .then(list => {
        if (alive) setCatalog(list);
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
      const found = await searchCommunityCatalog('extension', query, state.options.githubToken);
      if (!found.length) {
        onToast('No community extension manifests matched.');
        return;
      }
      setCatalog(prev => {
        const seen = new Set(prev.map(i => i.key));
        return [...prev, ...found.filter(i => !seen.has(i.key))];
      });
      onToast(`Added ${found.length} community extension(s).`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Community search failed', true);
    } finally {
      setSearchingCommunity(false);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog.slice(0, 25);
    return catalog
      .filter(
        item =>
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q),
      )
      .slice(0, 25);
  }, [catalog, query]);

  const approveCandidate = async (permissions: string[]) => {
    if (!candidate) return;
    const ext: InstalledExtension = {
      id: candidate.id,
      name: candidate.name,
      code: candidate.code,
      enabled: true,
      consented: true,
      version: candidate.version || '1.0.0',
      source: candidate.source,
      description: candidate.description,
      permissions,
    };
    await onUpdate(prev => {
      const others = prev.extensions.filter(e => e.id !== ext.id);
      const consented = Array.from(
        new Set([...prev.safety.consentedExtensionIds, ext.id]),
      );
      return {
        ...prev,
        extensions: [ext, ...others],
        safety: {...prev.safety, consentedExtensionIds: consented},
      };
    });
    setCandidate(null);
    setAddOpen(false);
    onToast(`Enabled ${ext.name} in isolated sandbox.`);
  };

  const installFromMarket = async (entry: MarketplaceEntry) => {
    setBusyKey(entry.key);
    try {
      const code = await downloadExtensionCode(entry, state.options.githubToken);
      setCandidate({
        id: entry.key,
        name: entry.name,
        version: '1.0.0',
        source: entry.url,
        description: entry.description,
        code,
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Download failed', true);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <SectionTitle
        title="Sandboxed Extensions"
        subtitle="Third-party JS runs in an isolated, cookie-less WebView (never open.spotify.com)."
      />
      <ActionButton label="+ Add Extension (URL or JS)" variant="primary" onPress={() => setAddOpen(true)} />

      {state.extensions.length === 0 ? (
        <Card>
          <Text style={styles.empty}>No extensions installed yet.</Text>
        </Card>
      ) : (
        state.extensions.map(ext => {
          const isCrashed = state.safety.disabledCrashedExtensions.includes(ext.id);
          return (
            <Card key={ext.id}>
              <ToggleRow
                label={ext.name}
                hint={ext.description || ext.source || 'Isolated extension'}
                value={ext.enabled && !isCrashed}
                onChange={async next => {
                  if (next && !ext.consented) {
                    setCandidate({
                      id: ext.id,
                      name: ext.name,
                      version: ext.version,
                      source: ext.source,
                      description: ext.description,
                      code: ext.code,
                    });
                    return;
                  }
                  await onUpdate(prev => ({
                    ...prev,
                    extensions: prev.extensions.map(item =>
                      item.id === ext.id ? {...item, enabled: next} : item,
                    ),
                    safety: {
                      ...prev.safety,
                      disabledCrashedExtensions: next
                        ? prev.safety.disabledCrashedExtensions.filter(id => id !== ext.id)
                        : prev.safety.disabledCrashedExtensions,
                    },
                  }));
                }}
              />
              <View style={styles.metaRow}>
                <Badge label={`v${ext.version || '1.0.0'}`} />
                <Badge
                  label={isCrashed ? 'Crashed' : ext.enabled ? 'Isolated' : 'Disabled'}
                  tone={isCrashed ? 'danger' : ext.enabled ? 'ok' : 'neutral'}
                />
                <ActionButton
                  compact
                  variant="danger"
                  label="Remove"
                  onPress={async () => {
                    await onUpdate(prev => ({
                      ...prev,
                      extensions: prev.extensions.filter(i => i.id !== ext.id),
                      safety: {
                        ...prev.safety,
                        consentedExtensionIds: prev.safety.consentedExtensionIds.filter(
                          id => id !== ext.id,
                        ),
                      },
                    }));
                    onToast(`Removed ${ext.name}`);
                  }}
                />
              </View>
              {ext.lastError ? <Text style={styles.errorText}>{ext.lastError}</Text> : null}
            </Card>
          );
        })
      )}

      <SectionTitle title="Marketplace Catalog" subtitle="Review permissions before enabling." />
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search extensions..."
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
          style={styles.flex}
        />
        <ActionButton
          compact
          label="Retry"
          busy={loading}
          onPress={loadCatalog}
        />
      </View>
      {filtered.map(entry => (
        <Card key={entry.key}>
          <View style={styles.rowBetween}>
            <View style={styles.flex}>
              <Text style={styles.title}>{entry.name}</Text>
              <Text numberOfLines={2} style={styles.desc}>
                {entry.description}
              </Text>
            </View>
            <ActionButton
              compact
              label="Review"
              variant="secondary"
              busy={busyKey === entry.key}
              onPress={() => installFromMarket(entry)}
            />
          </View>
        </Card>
      ))}

      <AddExtensionModal
        visible={addOpen}
        githubToken={state.options.githubToken}
        onClose={() => setAddOpen(false)}
        onReview={c => {
          setAddOpen(false);
          setCandidate(c);
        }}
      />
      <ExtensionConsentModal
        candidate={candidate}
        onCancel={() => setCandidate(null)}
        onApprove={approveCandidate}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {padding: 14, gap: 10, paddingBottom: 110},
  empty: {color: colors.subtext, fontSize: 13, textAlign: 'center', paddingVertical: 8},
  metaRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8},
  btnRow: {flexDirection: 'row', gap: 8, alignItems: 'center'},
  errorText: {color: '#fca5a5', fontSize: 12, lineHeight: 16},
  rowBetween: {flexDirection: 'row', alignItems: 'center', gap: 12},
  flex: {flex: 1, minWidth: 0, gap: 3},
  title: {color: colors.text, fontSize: 14.5, fontWeight: '700'},
  desc: {color: colors.subtext, fontSize: 12.5, lineHeight: 17},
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
