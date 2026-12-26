import {spicetifyCore} from '../core/spicetifyCore';
import type {MarketplaceEntry, MarketplaceSnippet} from '../types';

const MARKET_OWNER = 'spicetify';
const MARKET_REPO = 'marketplace';
const MARKET_BRANCH = 'main';
const BLACKLIST_URL = `https://raw.githubusercontent.com/${MARKET_OWNER}/${MARKET_REPO}/${MARKET_BRANCH}/resources/blacklist.json`;
const SNIPPETS_URL = `https://raw.githubusercontent.com/${MARKET_OWNER}/${MARKET_REPO}/${MARKET_BRANCH}/resources/snippets.json`;
const THEMES_MANIFEST_URL =
  'https://raw.githubusercontent.com/spicetify/spicetify-themes/master/manifest.json';
const OFFICIAL_EXT_CONTENTS_URL =
  'https://api.github.com/repos/spicetify/cli/contents/Extensions';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, {t: number; v: unknown}>();

const OFFICIAL_EXT_DESCRIPTIONS: Record<string, string> = {
  'autoSkipExplicit.js': 'Automatically skips explicit tracks.',
  'autoSkipVideo.js': 'Automatically skips video tracks.',
  'bookmark.js': 'Save and jump back to pages, tracks, and timestamps.',
  'fullAppDisplay.js': 'Fullscreen minimalist album art & playback display.',
  'keyboardShortcut.js': 'Extra keyboard shortcuts for Spotify Web Player.',
  'loopyLoop.js': 'Loop a custom A–B section inside any track.',
  'popupLyrics.js': 'Floating lyrics popup window.',
  'shuffle+.js': 'Fisher-Yates queue shuffler via Spicetify.Player API.',
  'trashbin.js': 'Auto-skip disliked tracks and artists inside sandbox.',
  'webnowplaying.js': 'Broadcasts playback metadata to WebNowPlaying clients.',
};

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

export const CURATED_EXTENSIONS: MarketplaceEntry[] = Object.entries(
  OFFICIAL_EXT_DESCRIPTIONS,
).map(([fileName, description]) => ({
  kind: 'extension' as const,
  key: `spicetify/cli:${fileName}`,
  name: fileName.replace(/\.js$/i, ''),
  description,
  author: 'spicetify',
  owner: 'spicetify',
  repo: 'cli',
  branch: 'main',
  stars: 19000,
  official: true,
  tags: ['official'],
  url: `https://github.com/spicetify/cli/blob/main/Extensions/${fileName}`,
  preview: null,
  main: `Extensions/${fileName}`,
}));

export interface CatalogPageResult {
  entries: MarketplaceEntry[];
  totalCount: number;
  hasMore: boolean;
  page: number;
}

export function rawFromGithubUrl(url: string): string {
  const m = String(url || '').match(
    /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/,
  );
  return m ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}/${m[4]}` : url;
}

export function isSafeHttpsUrl(url: string): boolean {
  return /^https:\/\/[^\s"'<>]+$/i.test(String(url || '').trim());
}

export function parseOfficialExtensionFiles(
  files: Array<Record<string, unknown>>,
): MarketplaceEntry[] {
  if (!Array.isArray(files)) return CURATED_EXTENSIONS;
  const entries: MarketplaceEntry[] = [];
  for (const file of files) {
    const name = typeof file?.name === 'string' ? file.name : '';
    const filePath = typeof file?.path === 'string' ? file.path : `Extensions/${name}`;
    if (!name.toLowerCase().endsWith('.js')) continue;
    entries.push({
      kind: 'extension',
      key: `spicetify/cli:${name}`,
      name: name.replace(/\.js$/i, ''),
      description: OFFICIAL_EXT_DESCRIPTIONS[name] || 'Official Spicetify extension.',
      author: 'spicetify',
      owner: 'spicetify',
      repo: 'cli',
      branch: 'main',
      stars: 19000,
      official: true,
      tags: ['official'],
      url: `https://github.com/spicetify/cli/blob/main/${filePath}`,
      preview: null,
      main: filePath,
    });
  }
  return entries.length ? entries : CURATED_EXTENSIONS;
}

async function fetchWithAuth(url: string, githubToken: string, asText = false): Promise<any> {
  const headers: Record<string, string> = {};
  if (githubToken && url.startsWith('https://api.github.com/')) {
    headers.Authorization = `Bearer ${githubToken}`;
  }
  const res = await fetch(url, {headers});
  if ((res.status === 403 || res.status === 429) && url.includes('api.github.com')) {
    throw new Error('GitHub API rate limit reached. Add a GitHub token in Settings.');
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

async function runPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let cursor = 0;
  const lanes = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(
    Array.from({length: lanes}, async () => {
      while (cursor < items.length) {
        const idx = cursor++;
        out[idx] = await worker(items[idx]);
      }
    }),
  );
  return out;
}

export async function fetchBlacklist(githubToken: string): Promise<Set<string>> {
  try {
    const repos = await cached('blacklist', async () => {
      const j = (await fetchWithAuth(BLACKLIST_URL, githubToken)) as {repos?: string[]};
      return (j.repos || [])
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
      const list = (await fetchWithAuth(SNIPPETS_URL, githubToken)) as Array<
        Record<string, unknown>
      >;
      if (!Array.isArray(list)) return CURATED_SNIPPETS;
      return list
        .filter(item => item && typeof item.title === 'string' && typeof item.code === 'string')
        .map((item, idx) => ({
          id: `mkt-snip-${idx}-${String(item.title)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .slice(0, 24)}`,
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
      const list = (await fetchWithAuth(THEMES_MANIFEST_URL, githubToken)) as Array<
        Record<string, unknown>
      >;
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

export async function fetchOfficialExtensions(
  githubToken: string,
): Promise<MarketplaceEntry[]> {
  try {
    return await cached('official-extensions', async () => {
      const files = (await fetchWithAuth(OFFICIAL_EXT_CONTENTS_URL, githubToken)) as Array<
        Record<string, unknown>
      >;
      return parseOfficialExtensionFiles(files);
    });
  } catch {
    return CURATED_EXTENSIONS;
  }
}

export function buildTopicSearchUrl(
  kind: 'theme' | 'extension',
  query: string,
  page = 1,
  perPage = 30,
): string {
  const topic = kind === 'theme' ? 'spicetify-themes' : 'spicetify-extensions';
  const clean = String(query || '').trim().replace(/[^\w\s-]/g, '');
  const q = clean ? `${clean} topic:${topic}` : `topic:${topic}`;
  const safePage = Math.max(1, Math.floor(page));
  const safePerPage = Math.max(1, Math.min(50, Math.floor(perPage)));
  return `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=${safePerPage}&page=${safePage}`;
}

export async function searchCommunityCatalogPage(
  kind: 'theme' | 'extension',
  query: string,
  githubToken: string,
  page = 1,
  perPage = 30,
): Promise<CatalogPageResult> {
  const blocked = await fetchBlacklist(githubToken);
  const url = buildTopicSearchUrl(kind, query, page, perPage);
  const payload = (await fetchWithAuth(url, githubToken)) as {
    total_count?: number;
    items?: Array<Record<string, unknown>>;
  };
  const repos = Array.isArray(payload.items) ? payload.items : [];
  const totalCount = typeof payload.total_count === 'number' ? payload.total_count : repos.length;

  const grouped = await runPool(repos, 6, async repo => {
    const htmlUrl = typeof repo.html_url === 'string' ? repo.html_url : '';
    if (!htmlUrl || blocked.has(htmlUrl.toLowerCase().replace(/\/$/, ''))) return [] as MarketplaceEntry[];
    const ownerObj = repo.owner as {login?: string} | undefined;
    const owner = typeof ownerObj?.login === 'string' ? ownerObj.login : '';
    const repoName = typeof repo.name === 'string' ? repo.name : '';
    const branch =
      typeof repo.default_branch === 'string' && repo.default_branch
        ? repo.default_branch
        : 'main';
    const stars = typeof repo.stargazers_count === 'number' ? repo.stargazers_count : 0;
    const repoDesc = typeof repo.description === 'string' ? repo.description : '';
    if (!owner || !repoName) return [] as MarketplaceEntry[];

    try {
      const manifestUrl = spicetifyCore.rawUrl(owner, repoName, branch, 'manifest.json');
      const manifest = (await fetchWithAuth(manifestUrl, githubToken)) as unknown;
      const items = Array.isArray(manifest)
        ? manifest
        : manifest && typeof manifest === 'object'
          ? [manifest]
          : [];
      const parsed: MarketplaceEntry[] = [];
      for (const item of items) {
        const entry = normalizeManifestEntry(
          item as Record<string, unknown>,
          owner,
          repoName,
          branch,
          kind,
          false,
        );
        if (entry) {
          entry.stars = stars;
          if (!entry.description && repoDesc) entry.description = repoDesc;
          parsed.push(entry);
        }
      }
      if (parsed.length) return parsed;
    } catch {
      // Fallback below for extension repos without a root manifest.json.
    }

    if (kind === 'extension') {
      try {
        const contentsUrl = `https://api.github.com/repos/${owner}/${repoName}/contents`;
        const files = (await fetchWithAuth(contentsUrl, githubToken)) as Array<
          Record<string, unknown>
        >;
        if (Array.isArray(files)) {
          const jsFiles = files.filter(
            f =>
              f &&
              f.type === 'file' &&
              typeof f.name === 'string' &&
              f.name.toLowerCase().endsWith('.js') &&
              !/^(babel|webpack|vite|rollup|jest|eslint|prettier)\.config\.js$/i.test(f.name),
          );
          return jsFiles.slice(0, 4).map(f => {
            const fname = String(f.name);
            return {
              kind: 'extension' as const,
              key: `${owner}/${repoName}:${fname}`,
              name: fname.replace(/\.js$/i, ''),
              description: repoDesc || `From ${owner}/${repoName}`,
              author: owner,
              owner,
              repo: repoName,
              branch,
              stars,
              official: false,
              tags: ['community'],
              url: htmlUrl,
              preview: null,
              main: typeof f.path === 'string' ? f.path : fname,
            };
          });
        }
      } catch {
        // Ignore inaccessible repos / rate-limited fallback.
      }
    }
    return [] as MarketplaceEntry[];
  });

  return {
    entries: grouped.flat(),
    totalCount,
    hasMore: page * perPage < Math.min(totalCount, 1000) && repos.length > 0,
    page,
  };
}

export async function searchCommunityCatalog(
  kind: 'theme' | 'extension',
  query: string,
  githubToken: string,
): Promise<MarketplaceEntry[]> {
  const res = await searchCommunityCatalogPage(kind, query, githubToken, 1, 30);
  return res.entries;
}

export async function fetchExtensionsCatalog(
  githubToken: string,
): Promise<MarketplaceEntry[]> {
  const official = await fetchOfficialExtensions(githubToken);
  try {
    const community = await searchCommunityCatalogPage('extension', '', githubToken, 1, 30);
    const seen = new Set(official.map(e => e.key));
    return [...official, ...community.entries.filter(e => !seen.has(e.key))];
  } catch {
    return official;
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
): Promise<{
  name: string;
  css: string;
  schemes: Record<string, Record<string, string>>;
  source: string;
}> {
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
    name.trim() || source.split('/').slice(-2, -1)[0] || 'Custom Theme';
  return {name: derivedName.slice(0, 60), css, schemes, source};
}
