/*
 * SpotShield Web — Out-of-Page Isolated Extension Sandbox Runtime
 * Runs consented third-party extensions inside an origin-isolated container
 * (appassets.androidplatform.net on Android WebView or vm.Context in Node tests)
 * with zero access to Spotify cookies, OAuth tokens, webpack memory, or native bridges.
 */
(function (root) {
  "use strict";

  const FORBIDDEN_HOST_NAMES = new Set([
    "AuthorizationAPI", "Session", "UserAPI", "ProfileAPI",
    "SpotShieldAndroid", "SpotShieldNative", "SpectraAndroid"
  ]);

  function lockCookiesInPage(doc) {
    if (!doc || typeof Object.defineProperty !== "function") return;
    try {
      const desc = Object.getOwnPropertyDescriptor(doc, "cookie") ||
        (typeof Document !== "undefined" ? Object.getOwnPropertyDescriptor(Document.prototype, "cookie") : null);
      if (!desc || desc.configurable !== false) {
        Object.defineProperty(doc, "cookie", {
          configurable: false,
          get() { return ""; },
          set() { return ""; },
        });
      }
    } catch { }
  }

  function createExtensionSandbox(opts) {
    const postToHost = typeof opts?.post === "function" ? opts.post : () => { };
    const onError = typeof opts?.onError === "function" ? opts.onError : () => { };
    const onStatus = typeof opts?.onStatus === "function" ? opts.onStatus : () => { };
    const storageBacking = opts?.storageBacking || new Map();

    if (typeof document !== "undefined") lockCookiesInPage(document);

    let playerSnapshot = Object.assign({
      item: null,
      isPaused: true,
      duration: 0,
      positionAsOfTimestamp: 0,
      shuffle: false,
      repeat: 0,
      timestamp: Date.now(),
    }, opts?.initialPlayerState || {});

    const pendingRpc = new Map();
    const clickHandlers = new Map();
    const listeners = new Map();
    let seq = 1;

    function emitEvent(type, data) {
      for (const fn of listeners.get(type) || []) {
        try { fn({ type, data }); } catch { }
      }
    }

    function sendRpc(ext, op, args) {
      const reqId = `rpc-${seq++}`;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingRpc.delete(reqId);
          reject(new Error(`SpotShield sandbox RPC timed out (${op})`));
        }, 10000);
        if (typeof timer.unref === "function") timer.unref();
        pendingRpc.set(reqId, {
          resolve(val) { clearTimeout(timer); resolve(val); },
          reject(err) { clearTimeout(timer); reject(err); },
        });
        postToHost({
          type: "rpc",
          reqId,
          extId: ext.id,
          op,
          args: args || {},
        });
      });
    }

    function handleHostMessage(msg) {
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "playerState" && msg.state) {
        const prevUri = playerSnapshot.item?.uri || null;
        const prevPaused = playerSnapshot.isPaused;
        playerSnapshot = Object.assign({}, playerSnapshot, msg.state, { timestamp: Date.now() });
        const nextUri = playerSnapshot.item?.uri || null;
        if (nextUri !== prevUri) emitEvent("songchange", playerSnapshot);
        if (playerSnapshot.isPaused !== prevPaused) emitEvent("onplaypause", playerSnapshot);
        emitEvent("onprogress", playerSnapshot.positionAsOfTimestamp || 0);
        return;
      }
      if (msg.type === "rpcResult" && msg.reqId && pendingRpc.has(msg.reqId)) {
        const p = pendingRpc.get(msg.reqId);
        pendingRpc.delete(msg.reqId);
        if (msg.error) p.reject(new Error(msg.error));
        else p.resolve(msg.result);
        return;
      }
      if (msg.type === "uiClick" && msg.handlerId && clickHandlers.has(msg.handlerId)) {
        try { clickHandlers.get(msg.handlerId)(msg.arg); } catch { }
      }
    }

    function buildScopedApi(ext) {
      const allow = new Set(Array.isArray(ext.permissions) ? ext.permissions : []);
      const name = String(ext.name || "Extension");
      const deny = (perm, detail) => {
        const e = new Error(`${name} lacks permission '${perm}'${detail ? ` (${detail})` : ""}.`);
        return e;
      };
      const isSpotifyHost = (u) => {
        try {
          const h = new URL(u, "https://open.spotify.com/").hostname.toLowerCase();
          return h === "spotify.com" || h.endsWith(".spotify.com") || h.endsWith(".scdn.co") || h.endsWith(".spotifycdn.com");
        } catch { return false; }
      };
      const blockSecrets = (url) => /\b(sp:\/\/oauth|\/v1\/me\b|accessToken|AuthorizationAPI|sp_dc|sp_key)\b/i.test(String(url || ""));

      const requirePerm = (perm, detail) => {
        if (!allow.has(perm)) throw deny(perm, detail);
      };

      const fetchFn = (opts && opts.fetchImpl) || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
      const scopedFetch = function (input, init) {
        const url = typeof input === "string" ? input : (input && input.url) || "";
        if (blockSecrets(url)) return Promise.reject(deny("account", "Protected auth/account endpoint"));
        if (!allow.has("network") && !isSpotifyHost(url)) return Promise.reject(deny("network", url));
        if (!fetchFn) return Promise.reject(new Error("fetch unavailable in sandbox"));
        // Never allow extensions to send ambient browser cookies.
        const safeInit = Object.assign({}, init || {}, { credentials: "omit" });
        return fetchFn(input, safeInit);
      };

      const storagePrefix = `spotshield-ext:${ext.id}:`;
      const scopedStorage = allow.has("storage") ? {
        getItem(k) { const key = storagePrefix + String(k); return storageBacking.has(key) ? storageBacking.get(key) : null; },
        setItem(k, v) { storageBacking.set(storagePrefix + String(k), String(v)); },
        removeItem(k) { storageBacking.delete(storagePrefix + String(k)); },
        clear() {
          for (const k of [...storageBacking.keys()]) if (k.startsWith(storagePrefix)) storageBacking.delete(k);
        },
        get length() {
          let n = 0;
          for (const k of storageBacking.keys()) if (k.startsWith(storagePrefix)) n++;
          return n;
        },
      } : {
        getItem() { return null; }, setItem() { }, removeItem() { }, clear() { }, length: 0,
      };

      const Topbar = {
        Button: class {
          constructor(label, icon, onClick, disabled = false) {
            requirePerm("interface", "Topbar.Button");
            this._id = `btn-${seq++}`;
            if (typeof onClick === "function") clickHandlers.set(this._id, () => onClick(this));
            sendRpc(ext, "ui.topbar", { action: "register", id: this._id, label: String(label || ""), icon: String(icon || ""), disabled: !!disabled }).catch(() => { });
          }
          deregister() {
            clickHandlers.delete(this._id);
            sendRpc(ext, "ui.topbar", { action: "deregister", id: this._id }).catch(() => { });
          }
        },
      };

      const Menu = {
        Item: class {
          constructor(itemName, isEnabled, onClick) {
            requirePerm("interface", "Menu.Item");
            this._id = `menu-${seq++}`;
            this.name = String(itemName || "");
            this.isEnabled = !!isEnabled;
            if (typeof onClick === "function") clickHandlers.set(this._id, () => onClick(this));
          }
          register() {
            sendRpc(ext, "ui.menu", { action: "register", id: this._id, name: this.name, isEnabled: this.isEnabled }).catch(() => { });
          }
          deregister() {
            clickHandlers.delete(this._id);
            sendRpc(ext, "ui.menu", { action: "deregister", id: this._id }).catch(() => { });
          }
          setState(v) { this.isEnabled = !!v; this.register(); }
        },
      };

      const PopupModal = {
        display({ title, content, isLarge } = {}) {
          requirePerm("interface", "PopupModal.display");
          const safeText = typeof content === "string" ? content : (content?.textContent || "");
          return sendRpc(ext, "ui.modal", { action: "display", title: String(title || ""), html: String(safeText).slice(0, 64000), isLarge: !!isLarge }).catch(() => { });
        },
        hide() {
          return sendRpc(ext, "ui.modal", { action: "hide" }).catch(() => { });
        },
      };

      const Player = {
        get data() { return JSON.parse(JSON.stringify(playerSnapshot)); },
        addEventListener(type, fn) {
          if (!listeners.has(type)) listeners.set(type, new Set());
          listeners.get(type).add(fn);
        },
        removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
        isPlaying() { return !playerSnapshot.isPaused; },
        getProgress() { return playerSnapshot.positionAsOfTimestamp || 0; },
        getDuration() { return playerSnapshot.duration || 0; },
        getProgressPercent() { return playerSnapshot.duration ? (playerSnapshot.positionAsOfTimestamp || 0) / playerSnapshot.duration : 0; },
        getShuffle() { return !!playerSnapshot.shuffle; },
        getRepeat() { return playerSnapshot.repeat || 0; },
        play() { requirePerm("playback", "Player.play"); return sendRpc(ext, "player.play", {}); },
        pause() { requirePerm("playback", "Player.pause"); return sendRpc(ext, "player.pause", {}); },
        togglePlay() { requirePerm("playback", "Player.togglePlay"); return sendRpc(ext, "player.togglePlay", {}); },
        next() { requirePerm("playback", "Player.next"); return sendRpc(ext, "player.next", {}); },
        back() { requirePerm("playback", "Player.back"); return sendRpc(ext, "player.back", {}); },
        seek(ms) { requirePerm("playback", "Player.seek"); return sendRpc(ext, "player.seek", { ms: Number(ms) || 0 }); },
        setShuffle(b) { requirePerm("playback", "Player.setShuffle"); return sendRpc(ext, "player.setShuffle", { enabled: !!b }); },
        toggleShuffle() { return Player.setShuffle(!Player.getShuffle()); },
        setRepeat(mode) { requirePerm("playback", "Player.setRepeat"); return sendRpc(ext, "player.setRepeat", { mode: Number(mode) || 0 }); },
        toggleRepeat() { return Player.setRepeat((Player.getRepeat() + 1) % 3); },
        toggleHeart() { requirePerm("playback", "Player.toggleHeart"); return sendRpc(ext, "player.toggleHeart", {}); },
        playUri(uri) { requirePerm("playback", "Player.playUri"); return sendRpc(ext, "player.playUri", { uri: String(uri || "") }); },
      };

      const Platform = new Proxy({
        PlaylistAPI: {
          getContents(uri) {
            requirePerm("library", "Platform.PlaylistAPI.getContents");
            return sendRpc(ext, "library.getContents", { uri: String(uri || "") });
          },
        },
        LibraryAPI: {
          getTracks(opts2) {
            requirePerm("library", "Platform.LibraryAPI.getTracks");
            return sendRpc(ext, "library.getTracks", { offset: opts2?.offset || 0, limit: opts2?.limit || 50 });
          },
        },
      }, {
        get(t, k) {
          if (FORBIDDEN_HOST_NAMES.has(String(k))) throw deny("account", `Platform.${String(k)} (tokens protected)`);
          return Reflect.get(t, k);
        },
      });

      const CosmosAsync = {
        get(url, body) {
          if (blockSecrets(url)) return Promise.reject(deny("account", "Protected endpoint"));
          requirePerm("library", "CosmosAsync.get");
          return sendRpc(ext, "cosmos.get", { url: String(url || ""), query: body || null });
        },
        post(url, body) {
          if (blockSecrets(url)) return Promise.reject(deny("account", "Protected endpoint"));
          requirePerm("library", "CosmosAsync.post");
          return sendRpc(ext, "cosmos.mutate", { method: "POST", url: String(url || ""), body: body || null });
        },
        put(url, body) {
          if (blockSecrets(url)) return Promise.reject(deny("account", "Protected endpoint"));
          requirePerm("library", "CosmosAsync.put");
          return sendRpc(ext, "cosmos.mutate", { method: "PUT", url: String(url || ""), body: body || null });
        },
        del(url, body) {
          if (blockSecrets(url)) return Promise.reject(deny("account", "Protected endpoint"));
          requirePerm("library", "CosmosAsync.del");
          return sendRpc(ext, "cosmos.mutate", { method: "DELETE", url: String(url || ""), body: body || null });
        },
      };

      const safeDoc = new Proxy({}, {
        get(t, k) {
          if (k === "cookie") return "";
          if (k === "defaultView") return safeWin;
          if (typeof k === "string" && typeof document !== "undefined") {
            const v = document[k];
            return typeof v === "function" ? v.bind(document) : v;
          }
          return undefined;
        },
        set(t, k) {
          if (k === "cookie") return true;
          return false;
        },
      });

      const blockedDynamic = () => {
        throw new Error("Dynamic code construction (eval/Function) is disabled inside SpotShield isolated extension sandbox.");
      };

      const spicetify = {
        __spotshieldSandbox: true,
        Player,
        Platform,
        Topbar,
        Menu,
        PopupModal,
        CosmosAsync,
        LocalStorage: {
          get: (k) => scopedStorage.getItem(k),
          set: (k, v) => scopedStorage.setItem(k, v),
          remove: (k) => scopedStorage.removeItem(k),
          clear: () => scopedStorage.clear(),
        },
        showNotification(message, isError, ms) {
          requirePerm("interface", "showNotification");
          return sendRpc(ext, "ui.notify", { message: String(message || ""), isError: !!isError, ms: Number(ms) || 3000 }).catch(() => { });
        },
        Snackbar: {
          enqueueSnackbar: (m, o) => spicetify.showNotification(m, !!(o && o.variant === "error")),
        },
        Config: { version: "spotshield-1.0.0-sandbox", extensions: [] },
        Events: {
          platformLoaded: { on(fn) { try { fn(); } catch { } } },
          webpackLoaded: { on(fn) { try { fn(); } catch { } } },
        },
      };

      const safeWin = {
        Spicetify: spicetify,
        document: safeDoc,
        fetch: scopedFetch,
        localStorage: scopedStorage,
        sessionStorage: scopedStorage,
        eval: blockedDynamic,
        Function: blockedDynamic,
        SpotShieldAndroid: undefined,
        SpotShieldNative: undefined,
        __spotshield: undefined,
        __spectra: undefined,
        console: typeof console !== "undefined" ? console : { log() { }, warn() { }, error() { } },
        setTimeout: typeof setTimeout === "function" ? setTimeout : undefined,
        clearTimeout: typeof clearTimeout === "function" ? clearTimeout : undefined,
        URL: typeof URL === "function" ? URL : undefined,
        URLSearchParams: typeof URLSearchParams === "function" ? URLSearchParams : undefined,
      };
      safeWin.window = safeWin;
      safeWin.globalThis = safeWin;
      safeWin.self = safeWin;
      safeWin.top = safeWin;
      safeWin.parent = safeWin;

      return { safeWin, safeDoc, scopedFetch, scopedStorage, spicetify };
    }

    function runExtension(ext) {
      if (!ext || !ext.id || !ext.code) return false;
      const env = buildScopedApi(ext);
      try {
        const argNames = [
          "window", "globalThis", "self", "top", "parent", "frames",
          "document", "fetch", "localStorage", "sessionStorage",
          "XMLHttpRequest", "WebSocket", "EventSource",
          "Function", "Spicetify",
          "SpotShieldAndroid", "SpotShieldNative", "__spotshield", "__spectra",
          "__spotshieldBlockedEval"
        ];
        const argVals = [
          env.safeWin, env.safeWin, env.safeWin, env.safeWin, env.safeWin, env.safeWin,
          env.safeDoc, env.scopedFetch, env.scopedStorage, env.scopedStorage,
          undefined, undefined, undefined,
          env.safeWin.Function, env.spicetify,
          undefined, undefined, undefined, undefined,
          env.safeWin.eval
        ];
        const wrappedBody =
          `var eval = __spotshieldBlockedEval;\n` +
          `(function(){\n"use strict";\n${ext.code}\n}).call(window);`;
        const fn = new Function(...argNames, wrappedBody);
        fn.apply(undefined, argVals);
        onStatus({ id: ext.id, name: ext.name, version: ext.version || "1.0.0", status: "loaded", error: "" });
        return true;
      } catch (err) {
        onError(ext, err && err.message ? err.message : String(err));
        return false;
      }
    }

    return {
      runExtension,
      handleHostMessage,
      buildScopedApi,
      getPlayerSnapshot() { return JSON.parse(JSON.stringify(playerSnapshot)); },
    };
  }

  const exported = { createExtensionSandbox };
  root.SpotShieldExtensionSandbox = exported;
  if (typeof module !== "undefined" && module.exports) module.exports = exported;
})(typeof globalThis !== "undefined" ? globalThis : self);
