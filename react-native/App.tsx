import React, {useCallback, useEffect, useState} from 'react';
import {
  BackHandler,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {MiniPlayer} from './src/components/MiniPlayer';
import {NowPlayingModal} from './src/components/NowPlayingModal';
import {ToastBanner} from './src/components/Primitives';
import {QueueSheetModal} from './src/components/QueueSheetModal';
import {useSpotShieldState} from './src/hooks/useSpotShieldState';
import {SpotShieldBridge} from './src/native/SpotShieldBridge';
import {ColorsScreen} from './src/screens/ColorsScreen';
import {CssScreen} from './src/screens/CssScreen';
import {LibraryScreen} from './src/screens/LibraryScreen';
import {PlayerScreen} from './src/screens/PlayerScreen';
import {PluginsScreen} from './src/screens/PluginsScreen';
import {SettingsScreen} from './src/screens/SettingsScreen';
import {SnippetsScreen} from './src/screens/SnippetsScreen';
import {ThemesScreen} from './src/screens/ThemesScreen';
import {colors, radius, touchTarget} from './src/theme';
import type {TabId} from './src/types';

const TABS: Array<{id: TabId; label: string; glyph: string}> = [
  {id: 'themes', label: 'Themes', glyph: '◐'},
  {id: 'colors', label: 'Colors', glyph: '◈'},
  {id: 'extensions', label: 'Plugins', glyph: '⬡'},
  {id: 'snippets', label: 'Snippets', glyph: '✦'},
  {id: 'css', label: 'CSS', glyph: '</>'},
  {id: 'library', label: 'Library', glyph: '♪'},
  {id: 'settings', label: 'Settings', glyph: '⚙'},
];

function SpotShieldShell() {
  const {width, height} = useWindowDimensions();
  const isLandscape = width >= 680 && height <= 500;

  const [dashOpen, setDashOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('themes');
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);

  const openDashboard = useCallback(() => {
    setNowPlayingOpen(false);
    setQueueOpen(false);
    setDashOpen(true);
  }, []);

  const {
    state,
    cssMapCount,
    track,
    audit,
    appInfo,
    diagnostics,
    toast,
    showToast,
    updateState,
    refreshDiagnostics,
    refreshAudit,
    resetAll,
  } = useSpotShieldState(openDashboard);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (queueOpen) {
        setQueueOpen(false);
        return true;
      }
      if (nowPlayingOpen) {
        setNowPlayingOpen(false);
        return true;
      }
      if (dashOpen) {
        setDashOpen(false);
        return true;
      }
      // Defer WebView history / minimize to native bridge asynchronously.
      SpotShieldBridge.canGoBack().then(can => {
        if (can) {
          SpotShieldBridge.goBack();
        } else {
          SpotShieldBridge.minimizeApp();
        }
      });
      return true;
    });
    return () => sub.remove();
  }, [dashOpen, nowPlayingOpen, queueOpen]);

  const sendPlayerCmd = useCallback(
    async (cmd: string) => {
      const ok = await SpotShieldBridge.playerCommand(cmd);
      if (!ok && SpotShieldBridge.isNativeAvailable) {
        showToast('Player not ready yet.', true);
      }
    },
    [showToast],
  );

  const openLikedSongs = useCallback(async () => {
    setDashOpen(false);
    await SpotShieldBridge.playerCommand('cmd-open-liked');
  }, []);

  const renderTabContent = () => {
    switch (activeTab) {
      case 'themes':
        return <ThemesScreen state={state} onUpdate={updateState} onToast={showToast} />;
      case 'colors':
        return <ColorsScreen state={state} onUpdate={updateState} onToast={showToast} />;
      case 'extensions':
        return <PluginsScreen state={state} onUpdate={updateState} onToast={showToast} />;
      case 'snippets':
        return <SnippetsScreen state={state} onUpdate={updateState} onToast={showToast} />;
      case 'css':
        return <CssScreen state={state} onUpdate={updateState} onToast={showToast} />;
      case 'library':
        return (
          <LibraryScreen
            state={state}
            onUpdate={updateState}
            onOpenLikedSongs={openLikedSongs}
            onToast={showToast}
          />
        );
      case 'settings':
      default:
        return (
          <SettingsScreen
            state={state}
            cssMapCount={cssMapCount}
            audit={audit}
            appInfo={appInfo}
            diagnostics={diagnostics}
            onUpdate={updateState}
            onRefreshDiagnostics={refreshDiagnostics}
            onRefreshAudit={refreshAudit}
            onOpenQueue={() => setQueueOpen(true)}
            onResetAll={resetAll}
            onToast={showToast}
          />
        );
    }
  };

  const navItems = TABS.map(tab => {
    const active = activeTab === tab.id;
    return (
      <TouchableOpacity
        key={tab.id}
        activeOpacity={0.8}
        onPress={() => setActiveTab(tab.id)}
        accessibilityRole="tab"
        accessibilityState={{selected: active}}
        style={[
          isLandscape ? styles.sideNavBtn : styles.bottomNavBtn,
          active && styles.navBtnActive,
        ]}>
        <Text style={[styles.navGlyph, active && styles.navTextActive]}>{tab.glyph}</Text>
        <Text numberOfLines={1} style={[styles.navLabel, active && styles.navTextActive]}>
          {tab.label}
        </Text>
      </TouchableOpacity>
    );
  });

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar barStyle="light-content" />

      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text numberOfLines={1} style={styles.brand}>
            SpotShield Web
          </Text>
          {state.safety.safeMode ? <Text style={styles.safePill}>SAFE</Text> : null}
        </View>
        <View style={styles.headerRight}>
          {dashOpen ? (
            <Switch
              value={state.enabled}
              onValueChange={v => updateState(prev => ({...prev, enabled: v}))}
              trackColor={{false: '#2f3d34', true: colors.accent}}
              thumbColor="#ffffff"
              accessibilityLabel="Toggle SpotShield engine"
            />
          ) : null}
          <TouchableOpacity
            onPress={() => SpotShieldBridge.reloadPlayer(true)}
            accessibilityRole="button"
            accessibilityLabel="Reload Spotify player"
            style={styles.headerBtn}>
            <Text style={styles.headerBtnText}>↻</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setDashOpen(prev => !prev)}
            accessibilityRole="button"
            accessibilityLabel={dashOpen ? 'Back to Player' : 'Open SpotShield Settings'}
            style={[styles.headerAction, dashOpen && styles.headerActionActive]}>
            <Text style={[styles.headerActionText, dashOpen && styles.headerActionTextActive]}>
              {dashOpen ? 'Player' : 'Settings'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.content}>
        {/* Keep PlayerScreen mounted permanently so audio & cookies stay alive. */}
        <PlayerScreen hidden={dashOpen} />

        {dashOpen ? (
          <View style={[styles.dashboard, isLandscape && styles.dashboardLandscape]}>
            {isLandscape ? (
              <ScrollView style={styles.sidebar} contentContainerStyle={styles.sidebarContent}>
                {navItems}
              </ScrollView>
            ) : null}

            <View style={styles.dashMain}>
              <View style={styles.screenArea}>{renderTabContent()}</View>
              <MiniPlayer
                track={track}
                onOpenNowPlaying={() => setNowPlayingOpen(true)}
                onTogglePlay={() => sendPlayerCmd('toggle')}
                onNext={() => sendPlayerCmd('next')}
              />
              {!isLandscape ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.bottomBar}
                  contentContainerStyle={styles.bottomBarContent}>
                  {navItems}
                </ScrollView>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>

      <NowPlayingModal
        visible={nowPlayingOpen}
        track={track}
        audit={audit}
        onClose={() => setNowPlayingOpen(false)}
        onCommand={sendPlayerCmd}
        onOpenQueue={() => setQueueOpen(true)}
      />

      <QueueSheetModal
        visible={queueOpen}
        track={track}
        audit={audit}
        onClose={() => setQueueOpen(false)}
      />

      <ToastBanner toast={toast} />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SpotShieldShell />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  brand: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  safePill: {
    color: '#fde68a',
    backgroundColor: colors.warnBg,
    borderColor: colors.warn,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 7,
    paddingVertical: 1,
    fontSize: 10,
    fontWeight: '800',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerBtn: {
    width: touchTarget.min,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBtnText: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '700',
  },
  headerAction: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerActionActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  headerActionText: {
    color: colors.text,
    fontSize: 12.5,
    fontWeight: '800',
  },
  headerActionTextActive: {
    color: colors.accentText,
  },
  content: {
    flex: 1,
    position: 'relative',
  },
  dashboard: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.bg,
    flexDirection: 'column',
  },
  dashboardLandscape: {
    flexDirection: 'row',
  },
  sidebar: {
    width: 184,
    flexGrow: 0,
    backgroundColor: colors.surface,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  sidebarContent: {
    padding: 8,
    gap: 4,
  },
  dashMain: {
    flex: 1,
    minWidth: 0,
  },
  screenArea: {
    flex: 1,
  },
  bottomBar: {
    flexGrow: 0,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  bottomBarContent: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    gap: 4,
    alignItems: 'center',
  },
  bottomNavBtn: {
    minWidth: 66,
    minHeight: touchTarget.min,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    gap: 2,
  },
  sideNavBtn: {
    minHeight: touchTarget.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  navBtnActive: {
    backgroundColor: colors.accentDim,
  },
  navGlyph: {
    color: colors.subtext,
    fontSize: 14,
    fontWeight: '700',
  },
  navLabel: {
    color: colors.subtext,
    fontSize: 11.5,
    fontWeight: '700',
  },
  navTextActive: {
    color: colors.accent,
  },
});
