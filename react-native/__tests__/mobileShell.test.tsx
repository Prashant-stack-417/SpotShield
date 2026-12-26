import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {HomeScreen} from '../src/screens/HomeScreen';
import {SearchScreen} from '../src/screens/SearchScreen';
import {SpotifyLibraryScreen} from '../src/screens/SpotifyLibraryScreen';
import {PlaylistDetailScreen} from '../src/screens/PlaylistDetailScreen';
import {SettingsScreen} from '../src/screens/SettingsScreen';
import {spicetifyCore} from '../src/core/spicetifyCore';
import {EMPTY_AUDIT, SpotShieldBridge} from '../src/native/SpotShieldBridge';

describe('Native Mobile Shell screens', () => {
  test('catalogRequest returns safe fallback when native player is unavailable', async () => {
    const res = await SpotShieldBridge.catalogRequest('home');
    expect(res.error).toBeTruthy();
  });

  test('renders Home, Search, Library, and PlaylistDetail cleanly', async () => {
    await ReactTestRenderer.act(async () => {
      ReactTestRenderer.create(
        <HomeScreen onSelectItem={() => {}} onOpenWebPlayer={() => {}} />,
      );
      ReactTestRenderer.create(<SearchScreen onSelectItem={() => {}} />);
      ReactTestRenderer.create(
        <SpotifyLibraryScreen onSelectItem={() => {}} onOpenWebPlayer={() => {}} />,
      );
      ReactTestRenderer.create(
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
        />,
      );
    });
  });

  test('SettingsScreen exposes Native Mobile UI chip', async () => {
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
          onUpdate={async () => {}}
          onRefreshDiagnostics={async () => {}}
          onRefreshAudit={async () => {}}
          onOpenQueue={() => {}}
          onResetAll={async () => {}}
          onToast={() => {}}
        />,
      );
    });
    const labels = tree!.root
      .findAllByType('Text' as never)
      .map(node => node.props.children);
    expect(labels).toContain('Native Mobile UI');
  });
});
