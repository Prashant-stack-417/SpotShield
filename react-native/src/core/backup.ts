import { spicetifyCore } from './spicetifyCore';
import type { SpotShieldState } from '../types';

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function check(value: unknown): asserts value {
  if (!value) throw new Error('Invalid SpotShield settings');
}

function validMap(value: unknown) {
  return record(value) && Object.values(value).every(v => typeof v === 'string');
}

function checkTheme(value: unknown) {
  check(record(value) && typeof value.name === 'string' && typeof value.id === 'string');
  if (value.schemes !== undefined) {
    check(record(value.schemes) && Object.values(value.schemes).every(validMap));
  }
  if (value.css !== undefined) check(typeof value.css === 'string');
}

export function readSettings(data: unknown): SpotShieldState {
  if (data == null) return spicetifyCore.normalizeState(null);
  check(record(data));
  const defaults = spicetifyCore.DEFAULT_STATE;
  for (const [key, sample] of Object.entries(defaults)) {
    if (!(key in data)) continue;
    const value = data[key];
    if (sample === null) continue;
    if (Array.isArray(sample)) {
      check(Array.isArray(value));
    } else if (record(sample)) {
      check(record(value));
      for (const [field, example] of Object.entries(sample)) {
        if (!(field in value)) continue;
        const item = value[field];
        if (Array.isArray(example)) {
          check(Array.isArray(item) && item.every(v => typeof v === 'string'));
        } else check(typeof item === typeof example);
      }
    } else check(typeof value === typeof sample);
  }
  const state = spicetifyCore.normalizeState(data);
  check(
    ['desktop', 'mobile_view', 'native_mobile_shell', 'native_mobile_ua'].includes(
      state.playback.userAgentMode,
    ),
  );
  check(validMap(state.colorOverrides));
  check(state.scheme === null || typeof state.scheme === 'string');
  if (state.theme !== null) checkTheme(state.theme);
  check(state.favorites.every(v => typeof v === 'string'));
  for (const list of [state.extensions, state.snippets, state.creations]) {
    const ids = new Set<string>();
    for (const item of list) {
      check(record(item) && typeof item.id === 'string' && item.id.trim() && !ids.has(item.id));
      ids.add(item.id);
      for (const key of [
        'title',
        'name',
        'description',
        'source',
        'version',
        'license',
        'code',
        'css',
        'author',
      ]) {
        if (key in item) check(typeof item[key] === 'string');
      }
      for (const key of ['permissions', 'tags']) {
        const values = item[key];
        if (key in item) check(Array.isArray(values) && values.every(v => typeof v === 'string'));
      }
    }
  }
  for (const ext of state.extensions) {
    check(ext.name && typeof ext.code === 'string' && typeof ext.enabled === 'boolean');
    check(ext.consented === undefined || typeof ext.consented === 'boolean');
  }
  for (const snip of state.snippets)
    check(snip.title && typeof snip.code === 'string' && typeof snip.enabled === 'boolean');
  for (const creation of state.creations) {
    checkTheme(creation);
    check(['snippet', 'extension', 'theme'].includes(creation.kind));
  }
  return state;
}

export function importBackup(json: string, current: SpotShieldState) {
  const doc: unknown = JSON.parse(json);
  check(record(doc));
  const data = 'state' in doc ? doc.state : doc;
  check(record(data) && ('playback' in data || 'extensions' in data || 'theme' in data));
  const state = readSettings(data);
  state.options.githubToken = current.options.githubToken;
  state.safety = {
    ...state.safety,
    safeMode: current.safety.safeMode || state.safety.safeMode,
    consentedExtensionIds: [],
    disabledCrashedExtensions: [],
  };
  state.extensions = state.extensions.map(ext => ({
    ...ext,
    enabled: false,
    consented: false,
    permissions: [],
  }));
  if (state.theme) state.theme = { ...state.theme, builtIn: false, scripts: [] };
  return state;
}
