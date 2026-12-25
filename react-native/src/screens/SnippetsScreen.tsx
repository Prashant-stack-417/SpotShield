import React, {useEffect, useState} from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {spicetifyCore} from '../core/spicetifyCore';
import {CURATED_SNIPPETS, fetchSnippets} from '../services/marketplace';
import {colors} from '../theme';
import type {MarketplaceSnippet, SpotShieldState} from '../types';
import {ActionButton, Card, SectionTitle, ToggleRow} from '../components/Primitives';

export function SnippetsScreen({
  state,
  onUpdate,
  onToast,
}: {
  state: SpotShieldState;
  onUpdate: (fn: (prev: SpotShieldState) => SpotShieldState) => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const [catalog, setCatalog] = useState<MarketplaceSnippet[]>(CURATED_SNIPPETS);

  useEffect(() => {
    let alive = true;
    fetchSnippets(state.options.githubToken).then(list => {
      if (alive) setCatalog(list);
    });
    return () => {
      alive = false;
    };
  }, [state.options.githubToken]);

  const install = async (s: MarketplaceSnippet) => {
    const exists = state.snippets.some(x => x.id === s.id || x.title === s.title);
    if (exists) {
      onToast(`${s.title} already installed.`);
      return;
    }
    await onUpdate(prev => ({
      ...prev,
      snippets: [
        {id: s.id || spicetifyCore.uid('snip'), title: s.title, description: s.description, code: s.code, enabled: true},
        ...prev.snippets,
      ],
    }));
    onToast(`Added snippet: ${s.title}`);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <SectionTitle title="Installed CSS Snippets" />
      {state.snippets.length === 0 ? (
        <Card>
          <Text style={styles.empty}>No CSS snippets enabled yet.</Text>
        </Card>
      ) : (
        state.snippets.map(snip => (
          <Card key={snip.id}>
            <ToggleRow
              label={snip.title}
              hint={snip.description || `${snip.code.length} chars CSS`}
              value={snip.enabled}
              onChange={async next => {
                await onUpdate(prev => ({
                  ...prev,
                  snippets: prev.snippets.map(item =>
                    item.id === snip.id ? {...item, enabled: next} : item,
                  ),
                }));
              }}
            />
            <ActionButton
              compact
              variant="danger"
              label="Delete"
              onPress={async () => {
                await onUpdate(prev => ({
                  ...prev,
                  snippets: prev.snippets.filter(item => item.id !== snip.id),
                }));
                onToast(`Deleted ${snip.title}`);
              }}
            />
          </Card>
        ))
      )}

      <SectionTitle title="Marketplace Snippets" subtitle="One-tap visual tweaks." />
      {catalog.slice(0, 30).map(item => (
        <Card key={item.id}>
          <View style={styles.rowBetween}>
            <View style={styles.flex}>
              <Text style={styles.title}>{item.title}</Text>
              <Text numberOfLines={2} style={styles.desc}>
                {item.description || item.code}
              </Text>
            </View>
            <ActionButton compact label="Add" variant="primary" onPress={() => install(item)} />
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {padding: 14, gap: 10, paddingBottom: 110},
  empty: {color: colors.subtext, fontSize: 13, textAlign: 'center', paddingVertical: 8},
  rowBetween: {flexDirection: 'row', alignItems: 'center', gap: 12},
  flex: {flex: 1, minWidth: 0, gap: 3},
  title: {color: colors.text, fontSize: 14.5, fontWeight: '700'},
  desc: {color: colors.subtext, fontSize: 12.5, lineHeight: 17},
});
