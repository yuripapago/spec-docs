/* ==========================================================================
   spec-docs · 테마 (a2ui ⇄ editorial)
   <html data-theme> 를 바꾸고 localStorage 에 남긴다. 페이지 이동에도 유지된다.
   ========================================================================== */
(function () {
  "use strict";

  var KEY = "spec-docs-theme";
  var THEMES = ["a2ui", "editorial"];

  function read() {
    try {
      var v = localStorage.getItem(KEY);
      return THEMES.indexOf(v) >= 0 ? v : "a2ui";
    } catch (e) {
      return "a2ui";
    }
  }

  function apply(theme) {
    var t = THEMES.indexOf(theme) >= 0 ? theme : "a2ui";
    document.documentElement.setAttribute("data-theme", t);
    var btns = document.querySelectorAll("[data-theme-value]");
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute("data-theme-value") === t;
      btns[i].setAttribute("aria-pressed", on ? "true" : "false");
    }
    return t;
  }

  function set(theme) {
    var t = apply(theme);
    try { localStorage.setItem(KEY, t); } catch (e) { /* private mode */ }
  }

  function wire(root) {
    var scope = root || document;
    var btns = scope.querySelectorAll("[data-theme-value]");
    for (var i = 0; i < btns.length; i++) {
      if (btns[i].getAttribute("data-theme-wired")) continue;
      btns[i].setAttribute("data-theme-wired", "1");
      btns[i].addEventListener("click", function () {
        set(this.getAttribute("data-theme-value"));
      });
    }
    apply(read());
  }

  window.SpecTheme = { get: read, set: set, apply: apply, wire: wire };

  function boot() {
    wire(document);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
