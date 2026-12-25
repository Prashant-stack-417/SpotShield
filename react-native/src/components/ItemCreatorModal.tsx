import React, {useEffect, useState} from 'react';
import {Modal, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {spicetifyCore, spicetifyPackage} from '../core/spicetifyCore';
import {colors, radius} from '../theme';
import type {CreationItem} from '../types';
import {ActionButton, ChipButton} from './Primitives';

export function ItemCreatorModal({
  visible,
  initial,
  onClose,
  onSave,
}: {
  visible: boolean;
  initial?: CreationItem | null;
  onClose: () => void;
  onSave: (item: CreationItem) => void;
}) {
  const [kind, setKind] = useState<'theme' | 'extension' | 'snippet'>('snippet');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [version, setVersion] = useState('1.0.0');
  const [license, setLicense] = useState('MIT');
  const [body, setBody] = useState('');
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (!visible) return;
    if (initial) {
      setKind(initial.kind);
      setName(initial.name);
      setDescription(initial.description);
      setVersion(initial.version || '1.0.0');
      setLicense(initial.license || 'MIT');
      setBody(initial.kind === 'extension' ? initial.code || '' : initial.css || '');
    } else {
      setKind('snippet');
      setName('');
      setDescription('');
      setVersion('1.0.0');
      setLicense('MIT');
      setBody('');
    }
    setErrors([]);
  }, [initial, visible]);

  const handleSave = () => {
    const pkg: Record<string, unknown> = {
      kind,
      name: name.trim(),
      description: description.trim(),
      version: version.trim(),
      license,
    };
    if (kind === 'extension') {
      const detected = spicetifyPackage.detectPermissions(body);
      pkg.code = body;
      pkg.permissions = detected.used;
    } else {
      pkg.css = body;
    }
    const result = spicetifyPackage.validate(pkg);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    onSave({
      id: initial?.id || spicetifyCore.uid('cr'),
      kind,
      name: name.trim(),
      description: description.trim(),
      version: version.trim(),
      license,
      css: kind === 'extension' ? undefined : body,
      code: kind === 'extension' ? body : undefined,
      permissions: kind === 'extension' ? result.detected : undefined,
      updatedAt: Date.now(),
    });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.box}>
          <Text style={styles.title}>{initial ? 'Edit Creation' : 'New Creation'}</Text>
          <View style={styles.chips}>
            {(['snippet', 'theme', 'extension'] as const).map(k => (
              <ChipButton
                key={k}
                label={k[0].toUpperCase() + k.slice(1)}
                active={kind === k}
                onPress={() => setKind(k)}
              />
            ))}
          </View>
          <ScrollView contentContainerStyle={styles.body}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Name (2-60 chars)"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Short description (min 10 chars)"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
            <View style={styles.row}>
              <TextInput
                value={version}
                onChangeText={setVersion}
                placeholder="1.0.0"
                placeholderTextColor={colors.muted}
                style={[styles.input, styles.flex]}
              />
              <TextInput
                value={license}
                onChangeText={setLicense}
                placeholder="MIT"
                placeholderTextColor={colors.muted}
                style={[styles.input, styles.flex]}
              />
            </View>
            <TextInput
              value={body}
              onChangeText={setBody}
              multiline
              placeholder={
                kind === 'extension' ? 'JavaScript code...' : 'CSS rules...'
              }
              placeholderTextColor={colors.muted}
              style={[styles.input, styles.area]}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {errors.map((err, i) => (
              <Text key={i} style={styles.error}>
                • {err}
              </Text>
            ))}
          </ScrollView>
          <View style={styles.actions}>
            <ActionButton label="Cancel" onPress={onClose} style={styles.flex} />
            <ActionButton label="Validate & Save" variant="primary" onPress={handleSave} style={styles.flex} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  box: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '88%',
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
  row: {flexDirection: 'row', gap: 10},
  input: {
    minHeight: 46,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: colors.text,
    fontSize: 13.5,
  },
  area: {
    minHeight: 150,
    textAlignVertical: 'top',
    fontFamily: 'monospace',
    fontSize: 12,
  },
  error: {color: '#fca5a5', fontSize: 12},
  actions: {flexDirection: 'row', gap: 10},
  flex: {flex: 1},
});
