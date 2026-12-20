// Vita website widget: adds a button that opens the intake assistant in a panel.
(function () {
  var origin = new URL(document.currentScript.src).origin;
  var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // A critically damped spring; browsers without linear() fall back to an ease.
  var spring = window.CSS && CSS.supports("transition-timing-function", "linear(0, 1)")
    ? "linear(0, .186, .465, .682, .821, .903, .949, .973, .986, .993, 1)"
    : "cubic-bezier(.2, .8, .2, 1)";
  var closed = still ? "none" : "translateY(12px) scale(.94)";
  var frame;
  var open = false;

  var button = document.createElement("button");
  button.type = "button";
  button.textContent = "Start your intake";
  button.setAttribute("aria-expanded", "false");
  button.style.cssText =
    "position:fixed;right:20px;bottom:20px;z-index:2147483001;min-height:48px;padding:12px 22px;border:0;border-radius:99px;background:#0f766e;color:#fff;font:600 15px -apple-system,system-ui,sans-serif;box-shadow:0 8px 24px rgba(15,118,110,.35);cursor:pointer;touch-action:manipulation;transition:transform .1s ease-out";
  // Feedback on press, not on release.
  button.addEventListener("pointerdown", function () { button.style.transform = "scale(.96)"; });
  ["pointerup", "pointerleave", "pointercancel"].forEach(function (type) {
    button.addEventListener(type, function () { button.style.transform = ""; });
  });

  function show(next) {
    open = next;
    // The panel grows out of the button and returns along the same path.
    frame.style.opacity = open ? "1" : "0";
    frame.style.transform = open ? "none" : closed;
    frame.style.visibility = open ? "visible" : "hidden";
    button.textContent = open ? "Close" : "Start your intake";
    button.setAttribute("aria-expanded", String(open));
  }

  button.addEventListener("click", function () {
    if (!frame) {
      frame = document.createElement("iframe");
      frame.title = "Vita intake assistant";
      frame.src = origin + "/?embed=1";
      frame.allow = "microphone; autoplay";
      frame.style.cssText =
        "position:fixed;right:20px;bottom:80px;z-index:2147483000;width:min(400px,calc(100vw - 40px));height:min(640px,calc(100vh - 108px));border:0;border-radius:22px;background:#fff;box-shadow:0 24px 60px rgba(0,0,0,.22),0 0 0 1px rgba(0,0,0,.08);transform-origin:bottom right;opacity:0;visibility:hidden";
      frame.style.transform = closed;
      document.body.appendChild(frame);
      frame.getBoundingClientRect(); // lay out the closed state so the first open animates
      frame.style.transition = "transform .45s " + spring + ",opacity .25s ease,visibility .45s";
    }
    show(!open);
  });
  document.body.appendChild(button);
})();
