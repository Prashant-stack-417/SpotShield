import React, {useState} from 'react';
import {Modal, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {fetchTextUrl} from '../services/marketplace';
import {colors, radius} from '../theme';
import {ActionButton, ChipButton} from './Primitives';
import type {ConsentCandidate} from './ExtensionConsentModal';

export function AddExtensionModal({
  visible,
  githubToken,
  onClose,
  onReview,
}: {
  visible: boolean;
  githubToken: string;
  onClose: () => void;
  onReview: (candidate: ConsentCandidate) => void;
}) {
  const [mode, setMode] = useState<'url' | 'code'>('url');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    setError('');
    if (mode === 'url') {
      if (!url.trim()) {
        setError('Enter an https:// GitHub or raw JS URL.');
        return;
      }
      setBusy(true);
      try {
        const fetched = await fetchTextUrl(url.trim(), githubToken);
        const derived =
          name.trim() ||
          url
            .trim()
            .split('/')
            .pop()
            ?.replace(/\.js$/i, '') ||
          'Custom Extension';
        setBusy(false);
        onReview({
          id: `ext-${Date.now()}`,
          name: derived.slice(0, 60),
          version: '1.0.0',
          source: url.trim(),
          code: fetched,
        });
        setName('');
        setUrl('');
      } catch (err) {
        setBusy(false);
        setError(err instanceof Error ? err.message : 'Download failed.');
      }
      return;
    }

    if (code.trim().length < 10) {
      setError('Paste extension JavaScript code (at least 10 characters).');
      return;
    }
    onReview({
      id: `ext-${Date.now()}`,
      name: (name.trim() || 'Pasted Extension').slice(0, 60),
      version: '1.0.0',
      source: 'Manual paste',
      code,
    });
    setName('');
    setCode('');
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.box}>
          <Text style={styles.title}>Add Extension</Text>
          <View style={styles.chips}>
            <ChipButton label="From URL" active={mode === 'url'} onPress={() => setMode('url')} />
            <ChipButton label="Paste JS" active={mode === 'code'} onPress={() => setMode('code')} />
          </View>
          <ScrollView contentContainerStyle={styles.body}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Extension name (optional)"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
            {mode === 'url' ? (
              <TextInput
                value={url}
                onChangeText={setUrl}
                placeholder="https://raw.githubusercontent.com/.../ext.js"
                placeholderTextColor={colors.muted}
                style={styles.input}
                autoCapitalize="none"
                autoCorrect={false}
              />
            ) : (
              <TextInput
                value={code}
                onChangeText={setCode}
                multiline
                placeholder="(function () { ... })();"
                placeholderTextColor={colors.muted}
                style={[styles.input, styles.codeArea]}
                autoCapitalize="none"
                autoCorrect={false}
              />
            )}
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </ScrollView>
          <View style={styles.actions}>
            <ActionButton label="Cancel" onPress={onClose} style={styles.flex} />
            <ActionButton
              label="Review Permissions"
              variant="primary"
              busy={busy}
              onPress={handleSubmit}
              style={styles.flex}
            />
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
    maxWidth: 460,
    maxHeight: '85%',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: 16,
    gap: 10,
  },
  title: {color: colors.text, fontSize: 17, fontWeight: '800'},
  chips: {flexDirection: 'row', gap: 8},
  body: {gap: 10},
  input: {
    minHeight: 46,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 13.5,
  },
  codeArea: {
    minHeight: 150,
    textAlignVertical: 'top',
    fontFamily: 'monospace',
    fontSize: 12,
  },
  error: {color: '#fca5a5', fontSize: 12},
  actions: {flexDirection: 'row', gap: 10},
  flex: {flex: 1},
});
