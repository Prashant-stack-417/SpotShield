(function () {
  "use strict";
  let bridgePort = null;
  const loadedIds = new Set();

  function send(obj) {
    if (!bridgePort) return;
    try { bridgePort.postMessage(JSON.stringify(obj)); } catch {}
  }

  const sandbox = globalThis.SpotShieldExtensionSandbox.createExtensionSandbox({
    post: send,
    onError(ext, errorMsg) {
      send({
        type: "extensionError",
        id: ext.id,
        name: ext.name,
        error: String(errorMsg || "Extension runtime error").slice(0, 300),
      });
    },
    onStatus(status) {
      send({ type: "extensionStatus", status });
    },
  });

  window.addEventListener("message", (ev) => {
    if (ev.origin !== window.location.origin) return;
    if (ev.data === "__spotshield_ext_port__" && ev.ports && ev.ports[0]) {
      if (bridgePort) {
        try { bridgePort.close(); } catch {}
      }
      bridgePort = ev.ports[0];
      bridgePort.onmessage = (msgEv) => {
        try {
          const payload = JSON.parse(String(msgEv.data || "{}"));
          if (payload.type === "loadExtensions" && Array.isArray(payload.scripts)) {
            for (const s of payload.scripts) {
              if (s && s.id && !loadedIds.has(s.id)) {
                loadedIds.add(s.id);
                sandbox.runExtension(s);
              }
            }
            return;
          }
          sandbox.handleHostMessage(payload);
        } catch {}
      };
      bridgePort.start();
      send({ type: "sandboxReady" });
    }
  });
})();
