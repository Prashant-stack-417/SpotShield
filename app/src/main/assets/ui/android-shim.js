/*
 * SpotShield Web — Dashboard WebView Native Storage & Messaging Shim
 * Exposed only inside https://appassets.androidplatform.net/ui/marketplace/index.html.
 */
(function () {
  "use strict";
  const N = window.SpotShieldNative;
  const listeners = new Set();
  const parse = (s, fallback) => { try { return s ? JSON.parse(s) : fallback; } catch { return fallback; } };

  window.__spotshieldStorageChanged = function (changes) {
    for (const fn of listeners) { try { fn(changes, "local"); } catch (e) { console.error(e); } }
  };
  window.__spectraStorageChanged = window.__spotshieldStorageChanged;

  const host = {
    storage: {
      local: {
        get: async (keys) => parse(N ? N.storageGet(JSON.stringify(keys == null ? null : keys)) : "{}", {}),
        set: async (obj) => { if (N) N.storageSet(JSON.stringify(obj || {})); },
      },
      onChanged: { addListener: (fn) => { listeners.add(fn); } },
    },
    runtime: {
      spectraApp: true,
      platform: "android",
      sendMessage: async (msg) => parse(N ? N.sendMessage(JSON.stringify(msg || {})) : "{}", {}),
      getURL: (p) => p,
    },
    permissions: { contains: async () => true, request: async () => true },
  };
  window.spotshieldHost = host;
  window.spectraHost = host;
  document.documentElement.classList.add("is-app", "is-android");
})();
