import {spicetifyCore} from '../core/spicetifyCore';
import type {MarketplaceEntry, MarketplaceSnippet} from '../types';

const MARKET_OWNER = 'spicetify';
const MARKET_REPO = 'marketplace';
const MARKET_BRANCH = 'main';
const BLACKLIST_URL = `https://raw.githubusercontent.com/${MARKET_OWNER}/${MARKET_REPO}/${MARKET_BRANCH}/resources/blacklist.json`;
const SNIPPETS_URL = `https://raw.githubusercontent.com/${MARKET_OWNER}/${MARKET_REPO}/${MARKET_BRANCH}/resources/snippets.json`;
const THEMES_MANIFEST_URL =
  'https://raw.githubusercontent.com/spicetify/spicetify-themes/master/manifest.json';
const EXT_MANIFEST_URL =
  'https://raw.githubusercontent.com/spicetify/cli/main/Extensions/manifest.json';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, {t: number; v: unknown}>();

export const CURATED_SNIPPETS: MarketplaceSnippet[] = [
  {
    id: 'compact-rows',
    title: 'Compact track rows',
    description: 'Tightens playlist row spacing for dense phone lists.',
    code: '[data-testid="tracklist-row"] { min-height: 52px !important; padding-block: 4px !important; }',
  },
  {
    id: 'hide-connect-bar',
    title: 'Hide bottom Connect banner',
    description: 'Removes the green Spotify Connect bar when not casting.',
    code: '[data-testid="device-picker-row-bar"] { display: none !important; }',
  },
  {
    id: 'round-artwork',
    title: 'Rounded album artwork',
    description: 'Softens cover corners across Home, playlists, and player.',
    code: '[data-testid="cover-art-image"] { border-radius: 10px !important; }',
  },
  {
    id: 'hide-podcasts-home',
    title: 'Cleaner Home feed',
    description: 'Hides promotional upsell strips on Spotify Home.',
    code: '[data-testid="home-ad-card"], .main-topBar-UpgradeButton { display: none !important; }',
  },
];

export const CURATED_THEMES: MarketplaceEntry[] = [
  {
    kind: 'theme',
    key: 'spicetify/spicetify-themes:Dribbblish',
    name: 'Dribbblish',
    description: 'Rounded floating panels with vibrant Spicetify color schemes.',
    author: 'spicetify',
    owner: 'spicetify',
    repo: 'spicetify-themes',
    branch: 'master',
    stars: 5200,
    official: true,
    tags: ['official', 'rounded'],
    url: 'https://github.com/spicetify/spicetify-themes/tree/master/Dribbblish',
    preview: null,
    usercss: 'Dribbblish/user.css',
    schemes: 'Dribbblish/color.ini',
  },
  {
    kind: 'theme',
    key: 'spicetify/spicetify-themes:Sleek',
    name: 'Sleek',
    description: 'Minimal dark layout with clean typography and accents.',
    author: 'spicetify',
    owner: 'spicetify',
    repo: 'spicetify-themes',
    branch: 'master',
    stars: 5200,
    official: true,
    tags: ['official', 'minimal'],
    url: 'https://github.com/spicetify/spicetify-themes/tree/master/Sleek',
    preview: null,
    usercss: 'Sleek/user.css',
    schemes: 'Sleek/color.ini',
  },
  {
    kind: 'theme',
    key: 'spicetify/spicetify-themes:StarryNight',
    name: 'StarryNight',
    description: 'Deep twilight gradient backdrop with crisp contrast.',
    author: 'spicetify',
    owner: 'spicetify',
    repo: 'spicetify-themes',
    branch: 'master',
    stars: 5200,
    official: true,
    tags: ['official', 'dark'],
    url: 'https://github.com/spicetify/spicetify-themes/tree/master/StarryNight',
    preview: null,
    usercss: 'StarryNight/user.css',
    schemes: 'StarryNight/color.ini',
  },
];

export const CURATED_EXTENSIONS: MarketplaceEntry[] = [
  {
    kind: 'extension',
    key: 'spicetify/cli:shuffle+.js',
    name: 'Shuffle+',
    description: 'Fisher-Yates queue shuffler via Spicetify.Player API.',
    author: 'spicetify',
    owner: 'spicetify',
    repo: 'cli',
    branch: 'main',
    stars: 19000,
    official: true,
    tags: ['official', 'queue'],
    url: 'https://github.com/spicetify/cli',
    preview: null,
    main: 'Extensions/shuffle+.js',
  },
  {
    kind: 'extension',
    key: 'spicetify/cli:trashbin.js',
    name: 'Trashbin',
    description: 'Auto-skip disliked tracks and artists inside sandbox.',
    author: 'spicetify',
    owner: 'spicetify',
    repo: 'cli',
    branch: 'main',
    stars: 19000,
    official: true,
    tags: ['official', 'playback'],
    url: 'https://github.com/spicetify/cli',
    preview: null,
    main: 'Extensions/trashbin.js',
  },
];

export function rawFromGithubUrl(url: string): string {
  const m = String(url || '').match(
    /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/,
  );
  return m ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}/${m[4]}` : url;
}

export function isSafeHttpsUrl(url: string): boolean {
  return /^https:\/\/[^\s"'<>]+$/i.test(String(url || '').trim());
}

async function fetchWithAuth(url: string, githubToken: string, asText = false): Promise<any> {
  const headers: Record<string, string> = {};
  if (githubToken && url.startsWith('https://api.github.com/')) {
    headers.Authorization = `Bearer ${githubToken}`;
  }
  const res = await fetch(url, {headers});
  if ((res.status === 403 || res.status === 429) && url.includes('api.github.com')) {
    throw new Error('GitHub rate limit reached. Add an optional token in Settings.');
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return asText ? res.text() : res.json();
}

async function cached<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < CACHE_TTL_MS) {
    return hit.v as T;
  }
  const value = await loader();
  cache.set(key, {t: Date.now(), v: value});
  return value;
}

export async function fetchBlacklist(githubToken: string): Promise<Set<string>> {
  try {
    const repos = await cached('blacklist', async () => {
      const json = (await fetchWithAuth(BLACKLIST_URL, githubToken)) as {repos?: string[]};
      return (json.repos || [])
        .filter(r => r.startsWith('http'))
        .map(r => r.toLowerCase().replace(/\/$/, ''));
    });
    return new Set(repos);
  } catch {
    return new Set();
  }
}

export async function fetchSnippets(githubToken: string): Promise<MarketplaceSnippet[]> {
  try {
    return await cached('snippets', async () => {
      const list = (await fetchWithAuth(SNIPPETS_URL, githubToken)) as Array<Record<string, unknown>>;
      if (!Array.isArray(list)) return CURATED_SNIPPETS;
      return list
        .filter(item => item && typeof item.title === 'string' && typeof item.code === 'string')
        .slice(0, 80)
        .map((item, idx) => ({
          id: `mkt-snip-${idx}-${String(item.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24)}`,
          title: String(item.title),
          description: String(item.description || ''),
          code: String(item.code),
          preview: typeof item.preview === 'string' ? item.preview : null,
        }));
    });
  } catch {
    return CURATED_SNIPPETS;
  }
}

function normalizeManifestEntry(
  raw: Record<string, unknown>,
  owner: string,
  repo: string,
  branch: string,
  kind: 'theme' | 'extension',
  official: boolean,
): MarketplaceEntry | null {
  if (!raw || typeof raw.name !== 'string') return null;
  const entryBranch = typeof raw.branch === 'string' && raw.branch ? raw.branch : branch;
  const preview =
    typeof raw.preview === 'string' && raw.preview
      ? spicetifyCore.rawUrl(owner, repo, entryBranch, raw.preview)
      : null;
  const authors = Array.isArray(raw.authors) ? raw.authors : [];
  const authorName =
    authors.length && typeof (authors[0] as Record<string, unknown>)?.name === 'string'
      ? String((authors[0] as Record<string, unknown>).name)
      : owner;

  if (kind === 'theme') {
    const usercss = typeof raw.usercss === 'string' ? raw.usercss : null;
    const schemes = typeof raw.schemes === 'string' ? raw.schemes : null;
    if (!usercss && !schemes) return null;
    return {
      kind,
      key: `${owner}/${repo}:${raw.name}`,
      name: raw.name,
      description: String(raw.description || ''),
      author: authorName,
      owner,
      repo,
      branch: entryBranch,
      stars: 0,
      official,
      tags: Array.isArray(raw.tags) ? raw.tags.map(String).slice(0, 5) : [],
      url: `https://github.com/${owner}/${repo}`,
      preview,
      usercss,
      schemes,
      include: Array.isArray(raw.include) ? raw.include.map(String) : [],
    };
  }

  if (typeof raw.main !== 'string' || !raw.main) return null;
  return {
    kind,
    key: `${owner}/${repo}:${raw.name}`,
    name: raw.name,
    description: String(raw.description || ''),
    author: authorName,
    owner,
    repo,
    branch: entryBranch,
    stars: 0,
    official,
    tags: Array.isArray(raw.tags) ? raw.tags.map(String).slice(0, 5) : [],
    url: `https://github.com/${owner}/${repo}`,
    preview,
    main: raw.main,
  };
}

export async function fetchThemesCatalog(githubToken: string): Promise<MarketplaceEntry[]> {
  try {
    return await cached('themes-catalog', async () => {
      const list = (await fetchWithAuth(THEMES_MANIFEST_URL, githubToken)) as Array<Record<string, unknown>>;
      if (!Array.isArray(list)) return CURATED_THEMES;
      const out = list
        .map(item =>
          normalizeManifestEntry(item, 'spicetify', 'spicetify-themes', 'master', 'theme', true),
        )
        .filter((x): x is MarketplaceEntry => x !== null);
      return out.length ? out : CURATED_THEMES;
    });
  } catch {
    return CURATED_THEMES;
  }
}

export async function fetchExtensionsCatalog(githubToken: string): Promise<MarketplaceEntry[]> {
  try {
    return await cached('extensions-catalog', async () => {
      const blocked = await fetchBlacklist(githubToken);
      const list = (await fetchWithAuth(EXT_MANIFEST_URL, githubToken)) as Array<Record<string, unknown>>;
      const official = Array.isArray(list)
        ? list
            .map(item => normalizeManifestEntry(item, 'spicetify', 'cli', 'main', 'extension', true))
            .filter((x): x is MarketplaceEntry => x !== null)
            .filter(x => !blocked.has(x.url.toLowerCase().replace(/\/$/, '')))
        : [];
      return official.length ? official : CURATED_EXTENSIONS;
    });
  } catch {
    return CURATED_EXTENSIONS;
  }
}

export async function downloadTheme(
  entry: MarketplaceEntry,
  githubToken: string,
): Promise<{css: string; schemes: Record<string, Record<string, string>>}> {
  let css = '';
  let schemes: Record<string, Record<string, string>> = {};
  if (entry.usercss) {
    const cssUrl = spicetifyCore.rawUrl(entry.owner, entry.repo, entry.branch, entry.usercss);
    const rawCss = (await fetchWithAuth(cssUrl, githubToken, true)) as string;
    css = spicetifyCore.absolutizeCSS(rawCss, cssUrl);
  }
  if (entry.schemes) {
    const iniUrl = spicetifyCore.rawUrl(entry.owner, entry.repo, entry.branch, entry.schemes);
    const rawIni = (await fetchWithAuth(iniUrl, githubToken, true)) as string;
    schemes = spicetifyCore.parseColorIni(rawIni);
  }
  return {css, schemes};
}

export async function downloadExtensionCode(
  entry: MarketplaceEntry,
  githubToken: string,
): Promise<string> {
  if (!entry.main) throw new Error('Extension entry is missing main script path.');
  const scriptUrl = spicetifyCore.rawUrl(entry.owner, entry.repo, entry.branch, entry.main);
  return (await fetchWithAuth(scriptUrl, githubToken, true)) as string;
}

export async function fetchTextUrl(rawUrl: string, githubToken: string): Promise<string> {
  const normalized = rawFromGithubUrl(rawUrl.trim());
  if (!isSafeHttpsUrl(normalized)) {
    throw new Error('Only https:// URLs are allowed.');
  }
  return (await fetchWithAuth(normalized, githubToken, true)) as string;
}

export async function installThemeFromUrl(
  name: string,
  cssUrl: string,
  iniUrl: string,
  githubToken: string,
): Promise<{name: string; css: string; schemes: Record<string, Record<string, string>>; source: string}> {
  const trimmedCss = rawFromGithubUrl(cssUrl.trim());
  const trimmedIni = rawFromGithubUrl(iniUrl.trim());
  if (!trimmedCss && !trimmedIni) {
    throw new Error('Provide an https:// user.css or color.ini URL.');
  }
  let css = '';
  let schemes: Record<string, Record<string, string>> = {};
  if (trimmedCss) {
    if (!isSafeHttpsUrl(trimmedCss)) throw new Error('Theme CSS URL must use https://.');
    const rawCss = (await fetchWithAuth(trimmedCss, githubToken, true)) as string;
    css = spicetifyCore.absolutizeCSS(rawCss, trimmedCss);
  }
  if (trimmedIni) {
    if (!isSafeHttpsUrl(trimmedIni)) throw new Error('color.ini URL must use https://.');
    const rawIni = (await fetchWithAuth(trimmedIni, githubToken, true)) as string;
    schemes = spicetifyCore.parseColorIni(rawIni);
  }
  const source = trimmedCss || trimmedIni;
  const derivedName =
    name.trim() ||
    source
      .split('/')
      .slice(-2, -1)[0] ||
    'Custom Theme';
  return {name: derivedName.slice(0, 60), css, schemes, source};
}

export function buildTopicSearchUrl(kind: 'theme' | 'extension', query: string): string {
  const topic = kind === 'theme' ? 'spicetify-themes' : 'spicetify-extensions';
  const clean = String(query || '').trim().replace(/[^\w\s-]/g, '');
  const q = clean ? `${clean} topic:${topic}` : `topic:${topic}`;
  return `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=12`;
}

export async function searchCommunityCatalog(
  kind: 'theme' | 'extension',
  query: string,
  githubToken: string,
): Promise<MarketplaceEntry[]> {
  const blocked = await fetchBlacklist(githubToken);
  const url = buildTopicSearchUrl(kind, query);
  const payload = (await fetchWithAuth(url, githubToken)) as {
    items?: Array<Record<string, unknown>>;
  };
  const repos = Array.isArray(payload.items) ? payload.items : [];
  const results: MarketplaceEntry[] = [];

  for (const repo of repos) {
    const htmlUrl = typeof repo.html_url === 'string' ? repo.html_url : '';
    if (!htmlUrl || blocked.has(htmlUrl.toLowerCase().replace(/\/$/, ''))) continue;
    const ownerObj = repo.owner as {login?: string} | undefined;
    const owner = typeof ownerObj?.login === 'string' ? ownerObj.login : '';
    const repoName = typeof repo.name === 'string' ? repo.name : '';
    const branch = typeof repo.default_branch === 'string' && repo.default_branch ? repo.default_branch : 'main';
    if (!owner || !repoName) continue;
    try {
      const manifestUrl = spicetifyCore.rawUrl(owner, repoName, branch, 'manifest.json');
      const manifest = (await fetchWithAuth(manifestUrl, githubToken)) as unknown;
      const items = Array.isArray(manifest)
        ? manifest
        : manifest && typeof manifest === 'object'
          ? [manifest]
          : [];
      for (const item of items.slice(0, 5)) {
        const entry = normalizeManifestEntry(
          item as Record<string, unknown>,
          owner,
          repoName,
          branch,
          kind,
          false,
        );
        if (entry) {
          entry.stars = typeof repo.stargazers_count === 'number' ? repo.stargazers_count : 0;
          results.push(entry);
        }
      }
    } catch {
      // Skip repositories without a valid root manifest.json.
    }
  }
  return results;
}
