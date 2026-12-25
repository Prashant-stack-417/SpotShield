import React, {useState} from 'react';
import {Modal, StyleSheet, Text, TextInput, View} from 'react-native';
import {spicetifyCore} from '../core/spicetifyCore';
import {colors, radius} from '../theme';
import type {ThemeSchemeMap} from '../types';
import {ActionButton} from './Primitives';

export function ColorIniModal({
  visible,
  onClose,
  onImport,
}: {
  visible: boolean;
  onClose: () => void;
  onImport: (schemes: ThemeSchemeMap) => void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  const handleImport = () => {
    const parsed = spicetifyCore.parseColorIni(text);
    if (!Object.keys(parsed).length) {
      setError('No valid hex colors found. Paste a Spicetify color.ini section.');
      return;
    }
    setError('');
    setText('');
    onImport(parsed);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.box}>
          <Text style={styles.title}>Import color.ini</Text>
          <Text style={styles.sub}>Paste Spicetify INI color sections (`[Scheme] key = hex`).</Text>
          <TextInput
            value={text}
            onChangeText={t => {
              setText(t);
              if (error) setError('');
            }}
            multiline
            placeholder={'[Dark]\nmain = 121212\nbutton = 1ed760'}
            placeholderTextColor={colors.muted}
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <ActionButton label="Cancel" onPress={onClose} style={styles.flex} />
            <ActionButton label="Apply Schemes" variant="primary" onPress={handleImport} style={styles.flex} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  box: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: 16,
    gap: 10,
  },
  title: {color: colors.text, fontSize: 17, fontWeight: '800'},
  sub: {color: colors.subtext, fontSize: 12.5},
  input: {
    minHeight: 160,
    textAlignVertical: 'top',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    padding: 10,
    color: colors.text,
    fontFamily: 'monospace',
    fontSize: 12.5,
  },
  error: {color: '#fca5a5', fontSize: 12},
  actions: {flexDirection: 'row', gap: 10},
  flex: {flex: 1},
});
