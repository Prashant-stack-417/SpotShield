import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {NowPlayingModal} from '../src/components/NowPlayingModal';
import {EMPTY_AUDIT, EMPTY_TRACK} from '../src/native/SpotShieldBridge';

describe('NowPlayingModal commands', () => {
  test('dispatches verified shuffle and repeat commands matching android-player-glue.js', async () => {
    const commands: string[] = [];
    let tree!: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(() => {
      tree = ReactTestRenderer.create(
        <NowPlayingModal
          visible
          track={{...EMPTY_TRACK, title: 'Song', artist: 'Artist', durationMs: 180000}}
          audit={{
            ...EMPTY_AUDIT,
            shuffleEnabled: false,
            repeatMode: 1,
            capabilities: {
              ...EMPTY_AUDIT.capabilities,
              shuffleControl: 'SUPPORTED',
              repeatControl: 'SUPPORTED',
              skipNext: 'SUPPORTED',
              skipPrevious: 'SUPPORTED',
            },
          }}
          onClose={() => {}}
          onCommand={cmd => commands.push(cmd)}
          onOpenQueue={() => {}}
        />,
      );
    });

    const shuffleBtn = tree.root.findByProps({accessibilityLabel: 'Toggle shuffle'});
    const repeatBtn = tree.root.findByProps({accessibilityLabel: 'Cycle repeat'});
    const playBtn = tree.root.findByProps({accessibilityLabel: 'Play'});

    await ReactTestRenderer.act(() => {
      shuffleBtn.props.onPress();
      repeatBtn.props.onPress();
      playBtn.props.onPress();
    });

    expect(commands).toEqual(['cmd-shuffle-on', 'cmd-repeat-2', 'toggle']);
  });
});
