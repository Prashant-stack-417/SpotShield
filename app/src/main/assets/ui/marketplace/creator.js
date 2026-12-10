/*
 * SpotShield Web — My Library (Local Theme, Extension & Snippet Creator)
 * Derived from Spectra creator.js (MIT License, Copyright (c) 2026 Spectra contributors).
 */
(function () {
  "use strict";
  const D = globalThis.__spectraDash;
  const P = globalThis.SpotShieldPackage || globalThis.SpectraPackage;
  const Core = globalThis.SpotShieldCore || globalThis.SpectraCore;
  if (!D || !P || !Core) return;
  const { h, $, toast, openDrawer, closeDrawer, empty } = D;
  const S = () => D.S;

  function newCreation(kind) {
    const c = Object.assign({
      id: Core.uid("mine"),
      kind,
      name: `My ${kind}`,
      description: `Custom ${kind} created in SpotShield Web`,
      version: "1.0.0",
      license: "MIT",
      platforms: ["android", "web"],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }, kind === "theme" ? { css: "", schemes: {} } : kind === "extension" ? { code: "(function () {\n  // Your Spicetify extension\n})();", permissions: ["interface"] } : { css: "" });
    S().creations.unshift(c);
    return c;
  }

  function applyCreation(c) {
    const st = S();
    if (c.kind === "theme") {
      st.theme = { id: "mine:" + c.id, creationId: c.id, name: c.name, builtIn: true, css: c.css || "", schemes: c.schemes || {}, scripts: [], installedAt: Date.now() };
      st.scheme = Object.keys(c.schemes || {})[0] || null;
      D.save().then(() => { D.renderThemes(); D.renderColors(); toast(`${c.name} applied`); });
    } else if (c.kind === "snippet") {
      const existing = st.snippets.find((x) => x.creationId === c.id);
      if (existing) existing.code = c.css || "";
      else st.snippets.push({ id: "mine:" + c.id, creationId: c.id, title: c.name, code: c.css || "", enabled: true, source: "mine" });
      D.save().then(() => { D.renderSnippets(); toast(`${c.name} enabled`); });
    } else {
      const existing = st.extensions.find((x) => x.creationId === c.id);
      const extId = "mine:" + c.id;
      if (existing) {
        existing.code = c.code || "";
        existing.permissions = P.detectPermissions(c.code || "").used;
      } else {
        st.extensions.push({
          id: extId, creationId: c.id, name: c.name, code: c.code || "",
          permissions: P.detectPermissions(c.code || "").used,
          enabled: true, consented: true, version: c.version || "1.0.0", installedAt: Date.now(),
        });
      }
      if (!st.safety.consentedExtensionIds.includes(extId)) st.safety.consentedExtensionIds.push(extId);
      D.save().then(() => { D.renderExtensions(); toast(`${c.name} saved. Reload Player to apply.`); });
    }
  }

  function editCreation(c) {
    const name = h("input", { class: "input", value: c.name, style: { width: "100%" } });
    const content = h("textarea", { class: "input mono", style: { minHeight: "240px" }, spellcheck: false });
    content.value = c.kind === "extension" ? (c.code || "") : (c.css || "");
    const saveBtn = h("button", { class: "btn primary" }, "Save & Apply");
    saveBtn.onclick = async () => {
      c.name = name.value.trim() || "Untitled";
      if (c.kind === "extension") c.code = content.value;
      else c.css = content.value;
      c.updatedAt = Date.now();
      await D.save();
      applyCreation(c);
      renderLibrary();
      closeDrawer();
    };
    openDrawer(
      h("h2", {}, `Edit ${c.kind}`),
      h("div", { class: "field" }, h("label", {}, "Name"), name),
      h("div", { class: "field" }, h("label", {}, c.kind === "extension" ? "JavaScript" : "CSS"), content),
      saveBtn
    );
  }

  function renderLibrary() {
    const list = $("#lib-list");
    if (!list) return;
    const items = S().creations || [];
    list.replaceChildren(...(items.length ? items.map((c) => h("div", { class: "row" },
      h("div", { class: "grow" },
        h("div", { class: "title" }, c.name, h("span", { class: "tag" }, c.kind)),
        h("div", { class: "sub" }, `v${c.version || "1.0.0"}`)),
      h("div", { class: "actions" },
        h("button", { class: "btn link small", onclick: () => editCreation(c) }, "Edit"),
        h("button", { class: "btn link small", onclick: async () => { S().creations = S().creations.filter((x) => x !== c); await D.save(); renderLibrary(); } }, "Delete"))))
      : [empty("Your Library is empty", "Create a custom theme, snippet, or extension above.")]));
  }

  $("#new-theme").onclick = async () => { const c = newCreation("theme"); await D.save(); renderLibrary(); editCreation(c); };
  $("#new-extension").onclick = async () => { const c = newCreation("extension"); await D.save(); renderLibrary(); editCreation(c); };
  $("#new-snippet").onclick = async () => { const c = newCreation("snippet"); await D.save(); renderLibrary(); editCreation(c); };
  $("#import-package").onclick = () => $("#import-package-file").click();
  $("#import-package-file").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const pkg = P.normalizePackage(JSON.parse(await f.text()));
      const c = Object.assign({ id: Core.uid("mine"), createdAt: Date.now(), updatedAt: Date.now() }, pkg);
      S().creations.unshift(c);
      await D.save();
      renderLibrary();
      toast(`Imported ${c.name}`);
    } catch (err) { toast(err.message, true); }
    e.target.value = "";
  };

  D.onView("library", renderLibrary);
  D.onRender(renderLibrary);
})();
