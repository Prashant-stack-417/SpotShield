import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { ActionButton, ChipButton } from '../src/components/Primitives';
import { HomeScreen } from '../src/screens/HomeScreen';
import { SearchScreen } from '../src/screens/SearchScreen';
import { SpotifyLibraryScreen } from '../src/screens/SpotifyLibraryScreen';
import { PlaylistDetailScreen } from '../src/screens/PlaylistDetailScreen';
import { SettingsScreen } from '../src/screens/SettingsScreen';
import { spicetifyCore } from '../src/core/spicetifyCore';
import { EMPTY_AUDIT, SpotShieldBridge } from '../src/native/SpotShieldBridge';

describe('Native Mobile Shell screens', () => {
  test('catalogRequest returns safe fallback when native player is unavailable', async () => {
    const res = await SpotShieldBridge.catalogRequest('home');
    expect(res.error).toBeTruthy();
  });

  test('renders Home, Search, Library, and PlaylistDetail cleanly', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <>
          <HomeScreen onSelectItem={() => {}} onOpenWebPlayer={() => {}} />
          <SearchScreen onSelectItem={() => {}} />
          <SpotifyLibraryScreen onSelectItem={() => {}} onOpenWebPlayer={() => {}} />
          <PlaylistDetailScreen
            item={{
              uri: 'spotify:collection:tracks',
              id: 'liked',
              kind: 'liked',
              title: 'Liked Songs',
              subtitle: 'Saved songs',
              art: '',
              durationMs: 0,
            }}
            onBack={() => {}}
            onPlayTrack={() => {}}
          />
        </>,
      );
    });
    expect(tree.root.findByType(SearchScreen)).toBeTruthy();
    await ReactTestRenderer.act(async () => tree.unmount());
  });

  test('mobile mode uses the mobile player and login preserves existing cookies', async () => {
    const onLogin = jest.fn();
    const onUpdate = jest.fn(async (update: Parameters<React.ComponentProps<typeof SettingsScreen>['onUpdate']>[0]) => {
      const next = update(spicetifyCore.normalizeState(null));
      expect(next.playback.userAgentMode).toBe('native_mobile_ua');
      expect(next.playback.mobileResponsiveLayout).toBe(false);
    });
    let tree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <SettingsScreen
          state={spicetifyCore.normalizeState(null)}
          cssMapCount={0}
          audit={EMPTY_AUDIT}
          appInfo={{
            version: '1.0.0',
            androidApi: 36,
            deviceModel: 'Test',
            batteryUnrestricted: false,
            isPlaying: false,
            sandboxUrl: 'https://appassets.androidplatform.net/ui/ext-sandbox.html',
          }}
          diagnostics="ok"
          onUpdate={onUpdate}
          onLogin={onLogin}
          onRefreshDiagnostics={async () => {}}
          onRefreshAudit={async () => {}}
          onOpenQueue={() => {}}
          onResetAll={async () => {}}
          onToast={() => {}}
        />,
      );
    });
    const labels = tree!.root.findAllByType('Text' as never).map(node => node.props.children);
    expect(labels).toContain('Native Mobile UI');
    const mobile = tree!.root.findAllByType(ChipButton).find(b => b.props.label === 'Mobile App UI');
    const login = tree!.root.findAllByType(ActionButton).find(b => b.props.label === 'Spotify Login');
    await ReactTestRenderer.act(async () => {
      await mobile!.props.onPress();
      login!.props.onPress();
    });
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onLogin).toHaveBeenCalledWith(false);
    await ReactTestRenderer.act(async () => tree!.unmount());
  });
});
