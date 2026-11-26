// Inlined right after Ravelon's bridge in every built frame (scripts/build.mjs).
// `init` is sent once, possibly before a deferred app script subscribes, so
// this keeps it (and early params/locale/visibility events) for the SDK.
// Whole-line comments only: the build drops them and joins the lines.
(() => {
  var r = window.ravelon;
  var q = { init: null, events: [] };
  window.__ravelonEarly = q;
  if (!r || typeof r.on !== "function") return;
  ["init", "params", "locale", "visibility"].forEach((n) => {
    try {
      r.on(n, (p) => {
        if (n === "init") q.init = p;
        q.events.push([n, p]);
      });
    } catch (_) {
      // An older bridge without this event.
    }
  });
})();
