// Vita website widget: adds a button that opens the intake assistant in a panel.
(function () {
  var origin = new URL(document.currentScript.src).origin;
  var frame;
  var button = document.createElement("button");
  button.type = "button";
  button.textContent = "Talk to our intake assistant";
  button.setAttribute("aria-expanded", "false");
  button.style.cssText =
    "position:fixed;right:20px;bottom:20px;z-index:2147483001;padding:14px 20px;border:0;border-radius:99px;background:#0f766e;color:#fff;font:600 15px system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.2);cursor:pointer";
  button.addEventListener("click", function () {
    if (!frame) {
      frame = document.createElement("iframe");
      frame.title = "Vita intake assistant";
      frame.src = origin + "/?embed=1";
      frame.allow = "microphone; autoplay";
      frame.style.cssText =
        "position:fixed;right:20px;bottom:84px;z-index:2147483000;width:min(400px,calc(100vw - 40px));height:min(620px,calc(100vh - 110px));border:1px solid #dbe5e4;border-radius:14px;background:#fff;box-shadow:0 18px 50px rgba(0,0,0,.22);display:none";
      document.body.appendChild(frame);
    }
    var open = frame.style.display === "none";
    frame.style.display = open ? "block" : "none";
    button.textContent = open ? "Close assistant" : "Talk to our intake assistant";
    button.setAttribute("aria-expanded", String(open));
  });
  document.body.appendChild(button);
})();
