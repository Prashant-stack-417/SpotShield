import React, {useState} from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {colors} from '../theme';
import type {CreationItem, SpotShieldState} from '../types';
import {ItemCreatorModal} from '../components/ItemCreatorModal';
import {ActionButton, Badge, Card, SectionTitle} from '../components/Primitives';

export function LibraryScreen({
  state,
  onUpdate,
  onOpenLikedSongs,
  onToast,
}: {
  state: SpotShieldState;
  onUpdate: (fn: (prev: SpotShieldState) => SpotShieldState) => Promise<void>;
  onOpenLikedSongs: () => void;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CreationItem | null>(null);

  const saveCreation = async (item: CreationItem) => {
    await onUpdate(prev => {
      const exists = prev.creations.some(c => c.id === item.id);
      const next = exists
        ? prev.creations.map(c => (c.id === item.id ? item : c))
        : [item, ...prev.creations];
      return {...prev, creations: next};
    });
    setModalOpen(false);
    setEditing(null);
    onToast(`Saved ${item.name}`);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <SectionTitle
        title="Spotify Library"
        subtitle="Open your original saved tracks directly inside Spotify Web Player."
      />
      <Card>
        <View style={styles.rowBetween}>
          <View style={styles.flex}>
            <Text style={styles.title}>Liked Songs</Text>
            <Text style={styles.desc}>Launches the SpotShield Liked Songs sheet over Spotify.</Text>
          </View>
          <ActionButton compact label="Open" variant="primary" onPress={onOpenLikedSongs} />
        </View>
      </Card>

      <SectionTitle
        title="My Creations"
        subtitle="Author local themes, CSS snippets, or sandboxed extensions."
      />
      <ActionButton
        label="+ New Creation"
        variant="primary"
        onPress={() => {
          setEditing(null);
          setModalOpen(true);
        }}
      />

      {state.creations.length === 0 ? (
        <Card>
          <Text style={styles.empty}>No custom creations yet.</Text>
        </Card>
      ) : (
        state.creations.map(item => (
          <Card key={item.id}>
            <View style={styles.rowBetween}>
              <View style={styles.flex}>
                <View style={styles.tagRow}>
                  <Text style={styles.title}>{item.name}</Text>
                  <Badge label={item.kind} tone="info" />
                  <Badge label={`v${item.version}`} />
                </View>
                <Text numberOfLines={2} style={styles.desc}>
                  {item.description}
                </Text>
              </View>
            </View>
            <View style={styles.btnRow}>
              <ActionButton
                compact
                label="Edit"
                style={styles.flex}
                onPress={() => {
                  setEditing(item);
                  setModalOpen(true);
                }}
              />
              <ActionButton
                compact
                variant="danger"
                label="Delete"
                style={styles.flex}
                onPress={async () => {
                  await onUpdate(prev => ({
                    ...prev,
                    creations: prev.creations.filter(c => c.id !== item.id),
                  }));
                  onToast(`Deleted ${item.name}`);
                }}
              />
            </View>
          </Card>
        ))
      )}

      <ItemCreatorModal
        visible={modalOpen}
        initial={editing}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        onSave={saveCreation}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {padding: 14, gap: 10, paddingBottom: 110},
  rowBetween: {flexDirection: 'row', alignItems: 'center', gap: 12},
  flex: {flex: 1, minWidth: 0, gap: 3},
  tagRow: {flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap'},
  title: {color: colors.text, fontSize: 14.5, fontWeight: '700'},
  desc: {color: colors.subtext, fontSize: 12.5, lineHeight: 17},
  empty: {color: colors.subtext, fontSize: 13, textAlign: 'center', paddingVertical: 8},
  btnRow: {flexDirection: 'row', gap: 8},
});
