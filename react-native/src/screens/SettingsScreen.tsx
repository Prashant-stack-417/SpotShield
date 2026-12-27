import React, {useEffect, useState} from 'react';
import {
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {importBackup} from '../core/backup';
import {spicetifyCore} from '../core/spicetifyCore';
import {SpotShieldBridge} from '../native/SpotShieldBridge';
import {colors, radius} from '../theme';
import type {AppInfo, PlaybackAudit, SpotShieldState} from '../types';
import {ActionButton, Badge, Card, ChipButton, SectionTitle, ToggleRow} from '../components/Primitives';

export function SettingsScreen({
  state,
  cssMapCount,
  audit,
  appInfo,
  diagnostics,
  onUpdate,
  onRefreshDiagnostics,
  onRefreshAudit,
  onOpenQueue,
  onLogin,
  onResetAll,
  onToast,
}: {
  state: SpotShieldState;
  cssMapCount: number;
  audit: PlaybackAudit;
  appInfo: AppInfo;
  diagnostics: string;
  onUpdate: (fn: (prev: SpotShieldState) => SpotShieldState) => Promise<void>;
  onRefreshDiagnostics: () => Promise<void>;
  onRefreshAudit: () => Promise<void>;
  onOpenQueue: () => void;
  onLogin?: (clear: boolean) => void;
  onResetAll: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const [tokenDraft, setTokenDraft] = useState(state.options.githubToken || '');
  useEffect(() => { setTokenDraft(state.options.githubToken); }, [state.options.githubToken]);
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [busyMap, setBusyMap] = useState(false);

  const exportBackup = async () => {
    const clean = spicetifyCore.normalizeState(state);
    // Strip GitHub token so plaintext credentials never land in Downloads or share sheets.
    const sanitized = {
      ...clean,
      options: {...clean.options, githubToken: ''},
    };
    const json = JSON.stringify({version: 3, state: sanitized}, null, 2);
    const ok = await SpotShieldBridge.saveBackupFile('spotshield-backup.json', json);
    if (ok) {
      onToast('Saved spotshield-backup.json to Downloads (GitHub token omitted).');
    } else {
      await Share.share({message: json, title: 'SpotShield Backup JSON'});
    }
  };

  const applyImport = async () => {
    try {
      const next = importBackup(importJson, state);
      await onUpdate(() => next);
      setImportOpen(false);
      setImportJson('');
      setTokenDraft(next.options.githubToken);
      await SpotShieldBridge.reloadPlayer(false);
      onToast('Backup restored. Review imported plugins before enabling them.');
    } catch {
      setImportOpen(false);
      onToast('Could not restore settings. Check the backup format and available storage.', true);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <SectionTitle
        title="SpotShield Web"
        subtitle={`v${appInfo.version} · API ${appInfo.androidApi} · ${appInfo.deviceModel}`}
      />
      <ActionButton label="Spotify Login" onPress={() => onLogin?.(false)} />
      <Card>
        <ToggleRow
          label="Enable SpotShield customizations"
          hint="Applies themes, snippets, and consented sandbox extensions."
          value={state.enabled}
          onChange={v => onUpdate(prev => ({...prev, enabled: v}))}
        />
        <ToggleRow
          label="Mobile-responsive layout"
          hint="Off keeps Spotify's pure original UI. Turn on only if you want SpotShield's mobile CSS adapter."
          value={state.playback.mobileResponsiveLayout}
          onChange={v =>
            onUpdate(prev => ({
              ...prev,
              playback: {...prev.playback, mobileResponsiveLayout: v},
            }))
          }
        />
        <View style={styles.uaBlock}>
          <Text style={styles.label}>Spotify Interface Mode</Text>
          <View style={styles.badgeWrap}>
            <ChipButton
              style={styles.modeButton}
              label="Native Mobile UI"
              active={state.playback.userAgentMode === 'native_mobile_shell'}
              onPress={async () => {
                await onUpdate(prev => ({
                  ...prev,
                  playback: {
                    ...prev.playback,
                    userAgentMode: 'native_mobile_shell',
                    mobileResponsiveLayout: false,
                  },
                }));
                await SpotShieldBridge.reloadPlayer(false);
                onToast('Switched to Native Mobile UI (Desktop stream underneath).');
              }}
            />
            <ChipButton
              style={styles.modeButton}
              label="Mobile App UI"
              active={state.playback.userAgentMode === 'native_mobile_ua'}
              onPress={async () => {
                await onUpdate(prev => ({
                  ...prev,
                  playback: {
                    ...prev.playback,
                    userAgentMode: 'native_mobile_ua',
                    mobileResponsiveLayout: false,
                  },
                }));
                await SpotShieldBridge.reloadPlayer(true);
                onToast('Switched to pure Spotify Mobile App UI.');
              }}
            />
            <ChipButton
              style={styles.modeButton}
              label="Desktop Full"
              active={state.playback.userAgentMode === 'desktop'}
              onPress={async () => {
                await onUpdate(prev => ({
                  ...prev,
                  playback: {
                    ...prev.playback,
                    userAgentMode: 'desktop',
                    mobileResponsiveLayout: false,
                  },
                }));
                await SpotShieldBridge.reloadPlayer(true);
                onToast('Switched to Desktop Full UI.');
              }}
            />
            <ChipButton
              style={styles.modeButton}
              label="Mobile Adapter"
              active={
                state.playback.userAgentMode !== 'native_mobile_shell' &&
                state.playback.userAgentMode !== 'native_mobile_ua' &&
                state.playback.userAgentMode !== 'desktop'
              }
              onPress={async () => {
                await onUpdate(prev => ({
                  ...prev,
                  playback: {
                    ...prev.playback,
                    userAgentMode: 'mobile_view',
                    mobileResponsiveLayout: true,
                  },
                }));
                await SpotShieldBridge.reloadPlayer(true);
                onToast('Switched to Mobile Adapter (full stream + Spicetify).');
              }}
            />
          </View>
          <Text style={styles.modeNote}>
            Native Mobile UI uses SpotShield screens. Mobile App UI opens Spotify’s mobile site.
            Tap Player to try the selected mode.
          </Text>
        </View>
        <ToggleRow
          label="Hide Spotify upgrade banners"
          hint="CSS-only hiding of upsell banners."
          value={state.playback.hideUpgradeBanners}
          onChange={v =>
            onUpdate(prev => ({
              ...prev,
              playback: {...prev.playback, hideUpgradeBanners: v},
            }))
          }
        />
        <ToggleRow
          label="Recolor Spotify CSS"
          hint="Replaces Spotify default grays with active --spice-* palette."
          value={state.options.recolorSpotify}
          onChange={v =>
            onUpdate(prev => ({
              ...prev,
              options: {...prev.options, recolorSpotify: v},
            }))
          }
        />
        <ToggleRow
          label="Class-map compatibility"
          hint={`${cssMapCount} Spicetify CSS mappings cached`}
          value={state.options.classCompat}
          onChange={v =>
            onUpdate(prev => ({
              ...prev,
              options: {...prev.options, classCompat: v},
            }))
          }
        />
      </Card>

      <SectionTitle title="Background Playback & Audio" />
      <Card>
        <ToggleRow
          label="Background media service"
          hint="Keeps MediaSession notification & lock-screen controls active."
          value={state.playback.backgroundPlayback}
          onChange={v =>
            onUpdate(prev => ({
              ...prev,
              playback: {...prev.playback, backgroundPlayback: v},
            }))
          }
        />
        <ToggleRow
          label="Pause on headphones disconnect"
          hint="Listens for ACTION_AUDIO_BECOMING_NOISY."
          value={state.playback.pauseOnNoisyAudio}
          onChange={v =>
            onUpdate(prev => ({
              ...prev,
              playback: {...prev.playback, pauseOnNoisyAudio: v},
            }))
          }
        />
        <ToggleRow
          label="Resume when headphones connect"
          hint="Auto-resumes paused session on wired/Bluetooth output."
          value={state.playback.resumeOnHeadphones}
          onChange={v =>
            onUpdate(prev => ({
              ...prev,
              playback: {...prev.playback, resumeOnHeadphones: v},
            }))
          }
        />
        <View style={styles.rowBetween}>
          <Badge
            label={appInfo.batteryUnrestricted ? 'Battery: Unrestricted' : 'Battery: Optimized'}
            tone={appInfo.batteryUnrestricted ? 'ok' : 'warn'}
          />
          <ActionButton
            compact
            label="App Info"
            onPress={() => SpotShieldBridge.openBatterySettings()}
          />
        </View>
      </Card>

      <SectionTitle
        title="Playback Order Verification"
        subtitle="Reports real Spotify session restrictions without simulating controls."
      />
      <Card>
        <View style={styles.badgeWrap}>
          <Badge label={`Order: ${audit.orderPattern}`} tone="info" />
          <Badge
            label={`Shuffle: ${audit.capabilities.shuffleControl}`}
            tone={audit.capabilities.shuffleControl === 'SUPPORTED' ? 'ok' : 'warn'}
          />
          <Badge
            label={`Repeat: ${audit.capabilities.repeatControl}`}
            tone={audit.capabilities.repeatControl === 'SUPPORTED' ? 'ok' : 'warn'}
          />
          <Badge label={`Queue Read: ${audit.queueReadStatus}`} />
          <Badge label={`Queue Add: ${audit.queueAddStatus}`} />
        </View>
        {audit.queueRestrictionReason ? (
          <Text style={styles.hint}>Restriction: {audit.queueRestrictionReason}</Text>
        ) : null}
        <View style={styles.btnRow}>
          <ActionButton
            compact
            label="Refresh Audit"
            style={styles.flex}
            onPress={async () => {
              await onRefreshAudit();
              onToast('Refreshed playback audit.');
            }}
          />
          <ActionButton compact label="Open Queue" style={styles.flex} onPress={onOpenQueue} />
        </View>
      </Card>

      <SectionTitle title="Safety, Auth & Spicetify" />
      <Card>
        <ToggleRow
          label="Safe Mode"
          hint="Disables themes, snippets, and extensions until turned off."
          value={state.safety.safeMode}
          onChange={v =>
            onUpdate(prev => ({
              ...prev,
              safety: {...prev.safety, safeMode: v},
            }))
          }
        />
        <Text style={styles.label}>Optional GitHub Token (API rate limits only)</Text>
        <View style={styles.btnRow}>
          <TextInput
            value={tokenDraft}
            onChangeText={setTokenDraft}
            secureTextEntry
            placeholder="ghp_... (never sent to Spotify)"
            placeholderTextColor={colors.muted}
            style={[styles.input, styles.flex]}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <ActionButton
            compact
            label="Save"
            onPress={async () => {
              await onUpdate(prev => ({
                ...prev,
                options: {...prev.options, githubToken: tokenDraft.trim()},
              }));
              onToast('Saved GitHub token.');
            }}
          />
        </View>
        <View style={styles.btnRow}>
          <ActionButton
            compact
            label="Sync CSS Map"
            busy={busyMap}
            style={styles.flex}
            onPress={async () => {
              setBusyMap(true);
              const res = await SpotShieldBridge.ensureCssMap(true);
              setBusyMap(false);
              onToast(
                res.ok ? `Synced ${res.entries} CSS map entries.` : 'CSS map sync failed.',
                !res.ok,
              );
            }}
          />
        </View>
        <ActionButton
          compact
          variant="danger"
          label="Clear Cookies & Re-login"
          onPress={() => onLogin?.(true)}
        />
      </Card>

      <SectionTitle title="Diagnostics" />
      <Card>
        <Text selectable style={styles.diag}>
          {diagnostics}
        </Text>
        <View style={styles.btnRow}>
          <ActionButton
            compact
            label="Refresh"
            style={styles.flex}
            onPress={async () => {
              await onRefreshDiagnostics();
              onToast('Diagnostics updated.');
            }}
          />
          <ActionButton
            compact
            label="Share"
            style={styles.flex}
            onPress={() => Share.share({message: diagnostics, title: 'SpotShield Diagnostics'})}
          />
        </View>
      </Card>

      <SectionTitle title="Backup & Reset" />
      <Card>
        <View style={styles.btnRow}>
          <ActionButton compact label="Export JSON" style={styles.flex} onPress={exportBackup} />
          <ActionButton
            compact
            label="Import JSON"
            style={styles.flex}
            onPress={() => setImportOpen(true)}
          />
        </View>
        <ActionButton compact variant="danger" label="Reset All Settings" onPress={onResetAll} />
      </Card>

      <Modal
        visible={importOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setImportOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Import Backup JSON</Text>
            <TextInput
              value={importJson}
              onChangeText={setImportJson}
              multiline
              placeholder='{"version":3,"state":{...}}'
              placeholderTextColor={colors.muted}
              style={styles.importArea}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <View style={styles.btnRow}>
              <ActionButton label="Cancel" style={styles.flex} onPress={() => setImportOpen(false)} />
              <ActionButton
                label="Import"
                variant="primary"
                style={styles.flex}
                onPress={applyImport}
              />
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {padding: 14, gap: 10, paddingBottom: 110},
  rowBetween: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10},
  modeButton: {width: '48%', minHeight: 48, paddingHorizontal: 5, paddingVertical: 6, borderRadius: 14},
  badgeWrap: {flexDirection: 'row', flexWrap: 'wrap', gap: 6},
  btnRow: {flexDirection: 'row', gap: 8, alignItems: 'center'},
  uaBlock: {gap: 6, paddingTop: 4},
  flex: {flex: 1},
  label: {color: colors.subtext, fontSize: 12, fontWeight: '600'},
  hint: {color: colors.warn, fontSize: 12},
  modeNote: {color: colors.subtext, fontSize: 12, lineHeight: 16},
  input: {
    minHeight: 44,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    color: colors.text,
    fontSize: 13,
  },
  diag: {
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    color: '#cce3d3',
    fontFamily: 'monospace',
    fontSize: 11.5,
    lineHeight: 16.5,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  modalBox: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: 16,
    gap: 10,
  },
  modalTitle: {color: colors.text, fontSize: 16, fontWeight: '800'},
  importArea: {
    minHeight: 160,
    textAlignVertical: 'top',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    padding: 10,
    color: colors.text,
    fontFamily: 'monospace',
    fontSize: 12,
  },
});
