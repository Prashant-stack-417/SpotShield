import {HomeScreen} from '../src/screens/HomeScreen';
import {useSpotShieldState} from '../src/hooks/useSpotShieldState';
import React from 'react';
import R from 'react-test-renderer';
import {TextInput, TouchableOpacity} from 'react-native';
import {SearchScreen} from '../src/screens/SearchScreen';
import {PlaylistDetailScreen} from '../src/screens/PlaylistDetailScreen';
import {CatalogRow} from '../src/components/CatalogRow';
import {SpotShieldBridge} from '../src/native/SpotShieldBridge';
import {spicetifyCore} from '../src/core/spicetifyCore';
import {importBackup, readSettings} from '../src/core/backup';
import {playerPalette} from '../src/playerTheme';
import type {CatalogItem, CatalogResponse} from '../src/types';

const row = (id: string): CatalogItem => ({
  id,
  title: id,
  uri: 'spotify:track:' + id,
  kind: 'track',
  subtitle: '',
  art: '',
  durationMs: 0,
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('the newest search wins even if an older response arrives last', async () => {
  jest.useFakeTimers();
  let resolveOld!: (value: CatalogResponse) => void;
  let tree!: R.ReactTestRenderer;
  jest
    .spyOn(SpotShieldBridge, 'catalogRequest')
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveOld = resolve;
        }),
    )
    .mockResolvedValueOnce({items: [row('new')]});
  await R.act(async () => {
    tree = R.create(<SearchScreen onSelectItem={jest.fn()} />);
  });
  for (const q of ['old', 'new']) {
    await R.act(async () => {
      tree.root.findByType(TextInput).props.onChangeText(q);
    });
    await R.act(async () => {
      jest.advanceTimersByTime(350);
    });
  }
  await R.act(async () => resolveOld({items: [row('old')]}));
  expect(tree.root.findByType(CatalogRow).props.item.id).toBe('new');
  await R.act(async () => tree.unmount());
});

test.each(['playlist', 'album'] as const)(
  '%s paging preserves repeats and advances past missing rows',
  async kind => {
    let tree!: R.ReactTestRenderer;
    const request = jest
      .spyOn(SpotShieldBridge, 'catalogRequest')
      .mockResolvedValueOnce({items: [row('a')], total: 3, nextOffset: 2})
      .mockResolvedValueOnce({items: [row('a')], total: 3, nextOffset: 3});
    const play = jest.fn();
    await R.act(async () => {
      tree = R.create(
        <PlaylistDetailScreen item={{...row('pl'), kind}} onBack={jest.fn()} onPlayTrack={play} />,
      );
    });
    await R.act(async () => {
      const buttons = tree.root.findAllByType(TouchableOpacity);
      buttons[buttons.length - 1].props.onPress();
    });
    expect(request.mock.calls[1][1]?.offset).toBe(2);
    const rows = tree.root.findAllByType(CatalogRow);
    expect(rows.length).toBe(2);
    rows[1].props.onPress();
    expect(play).toHaveBeenCalledWith(
      ['spotify:track:a', 'spotify:track:a'],
      1,
      'spotify:track:pl',
    );
    await R.act(async () => tree.unmount());
  },
);

test('backup import rejects malformed data and discards plugin approvals', () => {
  const current = readSettings(null);
  current.options.githubToken = 'local';
  for (const bad of [
    {playback: null},
    {extensions: [null]},
    {theme: {schemes: []}},
    {options: null},
    {},
  ]) {
    expect(() => importBackup(JSON.stringify(bad), current)).toThrow();
  }
  const imported = importBackup(
    JSON.stringify({
      state: {
        ...current,
        options: {githubToken: 'foreign'},
        safety: {consentedExtensionIds: ['demo']},
        extensions: [
          {
            id: 'demo',
            name: 'Demo',
            code: '',
            enabled: true,
            consented: true,
            permissions: ['library'],
          },
        ],
      },
    }),
    current,
  );
  expect(imported.extensions[0]).toMatchObject({
    enabled: false,
    consented: false,
    permissions: [],
  });
  expect(imported.safety.consentedExtensionIds).toEqual([]);
  expect(imported.options.githubToken).toBe('local');
});

test('native palette responds to colors and is disabled in Safe Mode', () => {
  const state = spicetifyCore.normalizeState(null);
  state.colorOverrides = {main: '003344', button: 'aaff00'};
  expect(playerPalette(state)).toMatchObject({bg: '#003344', accent: '#aaff00'});
  state.safety.safeMode = true;
  expect(playerPalette(state).bg).toBe('#121212');
});

test('native Home waits for connection and shows sign-in on a signed-out reply', async () => {
  const login = jest.fn();
  const request = jest
    .spyOn(SpotShieldBridge, 'catalogRequest')
    .mockResolvedValue({error: 'Signed out'});
  const home = (connection: string) => (
    <HomeScreen
      onSelectItem={jest.fn()}
      onLogin={login}
      onOpenWebPlayer={jest.fn()}
      connection={connection}
    />
  );
  let tree!: R.ReactTestRenderer;
  await R.act(async () => {
    tree = R.create(home('loading'));
  });
  expect(request).not.toHaveBeenCalled();
  await R.act(async () => {
    tree.update(home('ready'));
  });
  expect(request).toHaveBeenCalledWith('home');
  tree.root.findByProps({label: 'Sign in'}).props.onPress();
  expect(login).toHaveBeenCalledTimes(1);
  await R.act(async () => tree.unmount());
});

test('a failed write keeps the last saved settings and does not block later changes', async () => {
  const dashboard = jest.fn();
  let snapshot!: ReturnType<typeof useSpotShieldState>;
  function Probe() {
    snapshot = useSpotShieldState(dashboard);
    return null;
  }
  const write = jest
    .spyOn(SpotShieldBridge, 'setState')
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  let tree!: R.ReactTestRenderer;
  await R.act(async () => {
    tree = R.create(<Probe />);
  });
  await R.act(async () => {
    await expect(snapshot.updateState(prev => ({...prev, enabled: false}))).rejects.toThrow();
  });
  expect(snapshot.state.enabled).toBe(true);
  expect(snapshot.toast?.isError).toBe(true);
  await R.act(async () => {
    await snapshot.updateState(prev => ({...prev, customCSS: 'body {}'}));
  });
  expect(write.mock.calls[1][0].state).toMatchObject({enabled: true, customCSS: 'body {}'});
  await R.act(async () => tree.unmount());
});
