/* Visualization Studio bootstrapping. Never interpolate scene data into HTML or script. */
import {esc} from "./lib.js";
import {vizPreferences} from "./viz-preferences.js";
import {openDialog} from "./state.js";

const urls = ["three-vendor.min.js", "viz-schema.js", "viz-examples.js", "viz-renderers.js", "viz-studio.js"]
  .map(file => new URL("./" + file, import.meta.url).href);
const css = ["tokens.css", "viz-studio.css"].map(file => new URL("./" + file, import.meta.url).href);
const readTheme = () => ({
  theme: document.documentElement.dataset.theme === "light" ? "light" : "dark",
  scheme: document.documentElement.dataset.scheme === "violet" ? "violet" : "default"
});

/** A lazy, opaque, local-only frame. The source is sent as a string after the trusted renderer is ready. */
export function createVisualizationFrame(source = null, {inline = false} = {}) {
  const wrap = document.createElement("div");
  wrap.className = inline ? "viz-host viz-host--inline" : "viz-host";
  const note = document.createElement("div");
  note.className = "viz-host__loading";
  note.setAttribute("role", "status");
  note.textContent = "Starting Visualization Studio…";
  const f = document.createElement("iframe");
  f.className = "viz-host__frame";
  f.title = "Maya Visualization Studio";
  f.setAttribute("sandbox", "allow-scripts allow-downloads");
  f.setAttribute("allowfullscreen", "");
  // Explicit script/style allowlist, no network connections, no other frames or external assets.
  // Download permission is required for the user-initiated local JSON/PNG exports.
  const csp = "default-src 'none'; script-src " + urls.join(" ") + "; style-src " + css.join(" ") +
    "; img-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
  const tags = urls.map(url => '<script defer src="' + esc(url) + '"></script>').join("");
  const styles = css.map(url => '<link rel="stylesheet" href="' + esc(url) + '">').join("");
  const finishHandshake = () => { clearTimeout(timer); window.removeEventListener("message", receive); };
  // Theme updates are UI metadata only, independent of the scene JSON. Keep the sandbox opaque.
  const themeObserver = new MutationObserver(() => {
    if (!f.isConnected) { themeObserver.disconnect(); return; }
    f.contentWindow.postMessage({type:"maya-viz-theme", ...readTheme()}, "*");
  });
  const cleanup = () => { finishHandshake(); themeObserver.disconnect(); };
  function receive(e) {
    if (e.source !== f.contentWindow || e.origin !== "null" || e.data?.type !== "maya-viz-ready") return;
    finishHandshake();
    note.hidden = true;
    themeObserver.observe(document.documentElement, {attributes:true, attributeFilter:["data-theme","data-scheme"]});
    f.contentWindow.postMessage({type:"maya-viz-open", source: typeof source === "string" ? source : null, inline, autoplay:vizPreferences().autoplay, ...readTheme()}, "*");
  }
  const timer = setTimeout(() => {
    cleanup();
    note.textContent = "Visualization Studio did not start. Reopen the view to retry.";
  }, 15000);
  window.addEventListener("message", receive);
  const {theme, scheme} = readTheme();
  f.srcdoc = '<!doctype html><html lang="en" data-theme="' + theme + '" data-scheme="' + scheme + '"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="' + esc(csp) + '">' +
    '<title>Maya Visualization Studio</title>' + styles + tags + '<body></body></html>';
  wrap.append(note, f);
  return {node:wrap, frame:f, dispose:cleanup};
}

export function openVisualization(source = null) {
  const {node, dispose} = createVisualizationFrame(source);
  openDialog({title:"Visualization Studio", node, wide:true, onClose:dispose});
}

// Mount only viewports close to the visible chat. Reclaim GPU/frame resources when scrolling far away.
// The answer itself remains the source of truth; revisiting an unloaded scene starts at its default view.
const inlineViews = new WeakMap();
const unmount = view => { if (view.handle) { view.handle.dispose(); view.handle.node.remove(); view.handle = null; } };
const nearView = new IntersectionObserver(entries => {
  for (const entry of entries) {
    const slot = entry.target, view = inlineViews.get(slot);
    if (!view) continue;
    if (entry.isIntersecting && !slot.hidden) {
      if (!view.handle) {
        view.handle = createVisualizationFrame(view.source, {inline:true});
        slot.append(view.handle.node);
      }
    } else if (!document.fullscreenElement || !slot.contains(document.fullscreenElement)) {
      unmount(view);
    }
  }
}, {rootMargin:"160px 0px"});

export function mountInlineVisualizations(root) {
  for (const slot of root.querySelectorAll("[data-viz-slot]")) {
    if (inlineViews.has(slot)) continue;
    const source = slot.closest(".code").querySelector("pre").textContent;
    inlineViews.set(slot, {source, handle:null});
    nearView.observe(slot);
  }
}
export function disposeInlineVisualizations(root) {
  if (!root) return;
  const slots = root.matches?.("[data-viz-slot]") ? [root] : root.querySelectorAll?.("[data-viz-slot]") || [];
  for (const slot of slots) {
    const view = inlineViews.get(slot);
    if (!view) continue;
    nearView.unobserve(slot);
    unmount(view);
    inlineViews.delete(slot);
  }
}
export function toggleInlineSource(block) {
  const slot = block.querySelector("[data-viz-slot]"), pre = block.querySelector("pre");
  if (!slot) return;
  const showSource = pre.hidden;
  pre.hidden = !showSource;
  slot.hidden = showSource;
  const btn = block.querySelector("[data-viz-source]");
  btn.setAttribute("aria-pressed", String(!showSource));
  block.querySelector("[data-viz-open]").hidden = showSource;
  btn.querySelector("span").textContent = showSource ? "Visualize" : "Source";
  const view = inlineViews.get(slot);
  if (showSource && view) unmount(view);
  else if (view && !view.handle) {
    view.handle = createVisualizationFrame(view.source, {inline:true});
    slot.append(view.handle.node);
  }
}
