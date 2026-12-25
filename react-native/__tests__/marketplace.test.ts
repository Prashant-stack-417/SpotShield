import {isSafeHttpsUrl, rawFromGithubUrl} from '../src/services/marketplace';
import {SpotShieldBridge} from '../src/native/SpotShieldBridge';

describe('marketplace helpers', () => {
  test('converts github blob URL to raw.githubusercontent.com URL', () => {
    expect(
      rawFromGithubUrl('https://github.com/spicetify/cli/blob/main/Extensions/shuffle+.js'),
    ).toBe('https://raw.githubusercontent.com/spicetify/cli/main/Extensions/shuffle+.js');
  });

  test('accepts only https URLs', () => {
    expect(isSafeHttpsUrl('https://raw.githubusercontent.com/a/b/main/x.js')).toBe(true);
    expect(isSafeHttpsUrl('http://example.com/x.js')).toBe(false);
    expect(isSafeHttpsUrl('javascript:alert(1)')).toBe(false);
  });

  test('SpotShieldBridge falls back safely in non-native environments', async () => {
    await SpotShieldBridge.setState({testKey: 'ok'});
    const raw = await SpotShieldBridge.getState();
    expect(JSON.parse(raw)).toEqual({testKey: 'ok'});
    const audit = await SpotShieldBridge.getPlaybackAudit();
    expect(audit.orderPattern).toBe('INSUFFICIENT_DATA');
  });
});
