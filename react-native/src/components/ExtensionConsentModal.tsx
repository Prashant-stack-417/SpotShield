import React, {useMemo} from 'react';
import {Modal, ScrollView, StyleSheet, Text, View} from 'react-native';
import {spicetifyPackage} from '../core/spicetifyCore';
import {colors, radius} from '../theme';
import {ActionButton, Badge} from './Primitives';

export interface ConsentCandidate {
  id: string;
  name: string;
  version?: string;
  source?: string;
  description?: string;
  code: string;
}

export function ExtensionConsentModal({
  candidate,
  onCancel,
  onApprove,
}: {
  candidate: ConsentCandidate | null;
  onCancel: () => void;
  onApprove: (permissions: string[]) => void;
}) {
  const analysis = useMemo(() => {
    if (!candidate) return {used: [] as string[], risks: [] as string[]};
    return spicetifyPackage.detectPermissions(candidate.code);
  }, [candidate]);

  return (
    <Modal visible={Boolean(candidate)} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.box}>
          <Text style={styles.title}>Review Extension Permissions</Text>
          <Text style={styles.sub}>
            Runs inside SpotShield&apos;s isolated, cookie-less sandbox WebView (never on
            open.spotify.com).
          </Text>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            <Text style={styles.name}>
              {candidate?.name}{' '}
              <Text style={styles.version}>v{candidate?.version || '1.0.0'}</Text>
            </Text>
            {candidate?.source ? <Text style={styles.source}>{candidate.source}</Text> : null}

            <Text style={styles.sectionLabel}>Detected Capabilities</Text>
            {analysis.used.length === 0 ? (
              <Badge label="No sensitive APIs detected" tone="ok" />
            ) : (
              analysis.used.map(perm => {
                const info = spicetifyPackage.PERMISSIONS[perm];
                return (
                  <View key={perm} style={styles.permCard}>
                    <Text style={styles.permTitle}>{info?.label || perm}</Text>
                    <Text style={styles.permDetail}>
                      {info?.detail || 'Requested by extension code.'}
                    </Text>
                  </View>
                );
              })
            )}

            {analysis.risks.length > 0 ? (
              <>
                <Text style={[styles.sectionLabel, {color: colors.warn}]}>Risk Signals</Text>
                {analysis.risks.map((risk, idx) => (
                  <View key={idx} style={styles.riskCard}>
                    <Text style={styles.riskText}>• {risk}</Text>
                  </View>
                ))}
              </>
            ) : null}
          </ScrollView>

          <View style={styles.actions}>
            <ActionButton label="Cancel" onPress={onCancel} style={styles.flexBtn} />
            <ActionButton
              label="Allow & Enable"
              variant="primary"
              onPress={() => onApprove(analysis.used)}
              style={styles.flexBtn}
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
    maxHeight: '86%',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: 16,
    gap: 10,
  },
  title: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '800',
  },
  sub: {
    color: colors.subtext,
    fontSize: 12.5,
    lineHeight: 17,
  },
  scroll: {
    maxHeight: 340,
  },
  scrollContent: {
    gap: 8,
    paddingVertical: 4,
  },
  name: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  version: {
    color: colors.muted,
    fontWeight: '600',
  },
  source: {
    color: colors.muted,
    fontSize: 11.5,
  },
  sectionLabel: {
    color: colors.text,
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 6,
  },
  permCard: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    gap: 2,
  },
  permTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  permDetail: {
    color: colors.subtext,
    fontSize: 12,
  },
  riskCard: {
    backgroundColor: colors.warnBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.45)',
    padding: 9,
  },
  riskText: {
    color: '#fde68a',
    fontSize: 12,
    lineHeight: 17,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  flexBtn: {
    flex: 1,
  },
});
