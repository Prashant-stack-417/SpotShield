import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {HomeScreen} from '../src/screens/HomeScreen';
import {SearchScreen} from '../src/screens/SearchScreen';
import {SpotifyLibraryScreen} from '../src/screens/SpotifyLibraryScreen';
import {PlaylistDetailScreen} from '../src/screens/PlaylistDetailScreen';
import {SpotShieldBridge} from '../src/native/SpotShieldBridge';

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
});
