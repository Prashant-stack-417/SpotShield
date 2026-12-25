import React, {useEffect, useState} from 'react';
import {ScrollView, StyleSheet, TextInput, View} from 'react-native';
import {colors, radius} from '../theme';
import type {SpotShieldState} from '../types';
import {ActionButton, Card, SectionTitle} from '../components/Primitives';

export function CssScreen({
  state,
  onUpdate,
  onToast,
}: {
  state: SpotShieldState;
  onUpdate: (fn: (prev: SpotShieldState) => SpotShieldState) => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const [css, setCss] = useState(state.customCSS || '');

  useEffect(() => {
    setCss(state.customCSS || '');
  }, [state.customCSS]);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <SectionTitle
        title="Custom CSS"
        subtitle="Mapped through Spicetify CSS class-map before injection."
      />
      <Card>
        <TextInput
          value={css}
          onChangeText={setCss}
          multiline
          placeholder={'/* Custom Spotify CSS */\n:root { --spice-button: #1ed760; }'}
          placeholderTextColor={colors.muted}
          style={styles.editor}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <View style={styles.row}>
          <ActionButton
            label="Apply CSS"
            variant="primary"
            style={styles.flex}
            onPress={async () => {
              await onUpdate(prev => ({...prev, customCSS: css}));
              onToast('Applied custom CSS.');
            }}
          />
          <ActionButton
            label="Clear"
            variant="danger"
            onPress={async () => {
              setCss('');
              await onUpdate(prev => ({...prev, customCSS: ''}));
              onToast('Cleared custom CSS.');
            }}
          />
        </View>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {padding: 14, gap: 10, paddingBottom: 110},
  editor: {
    minHeight: 280,
    textAlignVertical: 'top',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    padding: 12,
    color: colors.text,
    fontFamily: 'monospace',
    fontSize: 12.5,
    lineHeight: 18,
  },
  row: {flexDirection: 'row', gap: 10},
  flex: {flex: 1},
});
