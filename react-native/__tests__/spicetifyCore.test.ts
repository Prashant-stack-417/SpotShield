import {spicetifyCore, spicetifyPackage} from '../src/core/spicetifyCore';

describe('spicetifyCore wrapper', () => {
  test('exposes built-in themes including AMOLED Obsidian', () => {
    const names = spicetifyCore.BUILTIN_PRESETS.map(t => t.name);
    expect(names).toContain('SpotShield Green');
    expect(names).toContain('AMOLED Obsidian');
    expect(names).toContain('Nord Frost');
  });

  test('defaults React Native fresh installs to native_mobile_shell', () => {
    const fresh = spicetifyCore.normalizeState(null);
    expect(fresh.playback.userAgentMode).toBe('native_mobile_shell');
    expect(fresh.playback.mobileResponsiveLayout).toBe(false);
  });

  test('parses Spicetify color.ini sections', () => {
    const parsed = spicetifyCore.parseColorIni(
      '[OLED]\nmain = #000000\nbutton = 1ed760\ninvalid = zzz\n',
    );
    expect(parsed.OLED).toEqual({
      main: '000000',
      button: '1ed760',
    });
  });

  test('compilePayload disables extensions and CSS when Safe Mode is active', () => {
    const base = spicetifyCore.normalizeState({
      enabled: true,
      customCSS: '.foo { color: red; }',
      extensions: [
        {
          id: 'ext-1',
          name: 'Demo',
          code: 'console.log("ok");',
          enabled: true,
          consented: true,
        },
      ],
      safety: {
        safeMode: true,
        consentedExtensionIds: ['ext-1'],
        disabledCrashedExtensions: [],
      },
    });
    const compiled = spicetifyCore.compilePayload(base, null, {platform: 'android'}) as {
      enabled: boolean;
      safeMode: boolean;
      scripts: unknown[];
      customCSS: string;
    };
    expect(compiled.safeMode).toBe(true);
    expect(compiled.enabled).toBe(false);
    expect(compiled.scripts).toEqual([]);
    expect(compiled.customCSS).toBe('');
  });

  test('detectPermissions flags eval and bridge globals', () => {
    const d = spicetifyPackage.detectPermissions(
      'eval("1+1"); const t = window.SpotShieldAndroid; Spicetify.Player.next();',
    );
    expect(d.used).toContain('playback');
    expect(d.risks.length).toBeGreaterThanOrEqual(2);
  });

  test('validate rejects invalid snippets and accepts clean CSS snippets', () => {
    const bad = spicetifyPackage.validate({
      kind: 'snippet',
      name: 'x',
      description: 'short',
      version: 'bad',
      license: 'MIT',
      css: '.a { color: red;',
    });
    expect(bad.ok).toBe(false);
    expect(bad.errors.length).toBeGreaterThan(0);

    const good = spicetifyPackage.validate({
      kind: 'snippet',
      name: 'Rounded Cover',
      description: 'Adds clean rounded corners to Spotify album art.',
      version: '1.0.0',
      license: 'MIT',
      css: '[data-testid="cover-art-image"] { border-radius: 10px; }',
    });
    expect(good.ok).toBe(true);
  });
});
