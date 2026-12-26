import {
  buildTopicSearchUrl,
  installThemeFromUrl,
  isSafeHttpsUrl,
  parseOfficialExtensionFiles,
  rawFromGithubUrl,
} from '../src/services/marketplace';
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

  test('builds sanitized GitHub topic search URL', () => {
    expect(buildTopicSearchUrl('theme', 'oled!')).toBe(
      'https://api.github.com/search/repositories?q=oled%20topic%3Aspicetify-themes&sort=stars&order=desc&per_page=30&page=1',
    );
    expect(buildTopicSearchUrl('extension', '', 2, 30)).toContain('topic%3Aspicetify-extensions');
    expect(buildTopicSearchUrl('extension', '', 2, 30)).toContain('page=2');
  });

  test('parseOfficialExtensionFiles keeps only .js extension scripts', () => {
    const parsed = parseOfficialExtensionFiles([
      {name: 'shuffle+.js', path: 'Extensions/shuffle+.js'},
      {name: 'README.md', path: 'Extensions/README.md'},
      {name: 'bookmark.js', path: 'Extensions/bookmark.js'},
    ]);
    expect(parsed.map(e => e.name)).toEqual(['shuffle+', 'bookmark']);
    expect(parsed.every(e => e.official && e.main?.startsWith('Extensions/'))).toBe(true);
  });

  test('installThemeFromUrl rejects non-HTTPS URLs and empty input', async () => {
    await expect(installThemeFromUrl('Bad', '', '', '')).rejects.toThrow(/https:\/\//i);
    await expect(
      installThemeFromUrl('Bad', 'http://example.com/user.css', '', ''),
    ).rejects.toThrow(/https:\/\//i);
  });

  test('SpotShieldBridge falls back safely in non-native environments', async () => {
    await SpotShieldBridge.setState({testKey: 'ok'});
    const raw = await SpotShieldBridge.getState();
    expect(JSON.parse(raw)).toEqual({testKey: 'ok'});
    const audit = await SpotShieldBridge.getPlaybackAudit();
    expect(audit.orderPattern).toBe('INSUFFICIENT_DATA');
  });
});
