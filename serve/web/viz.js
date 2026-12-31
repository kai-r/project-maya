/* Visualization Studio bootstrapping. Never interpolate scene data into HTML or script. */
import {esc} from "./lib.js";
import {openDialog} from "./state.js";

const urls = ["three-vendor.min.js", "viz-schema.js", "viz-examples.js", "viz-renderers.js", "viz-studio.js"]
  .map(file => new URL("./" + file, import.meta.url).href);
const css = new URL("./viz-studio.css", import.meta.url).href;

/** A lazy, opaque, local-only frame. The source is sent as a string after the trusted renderer is ready. */
export function createVisualizationFrame(source = null) {
  const wrap = document.createElement("div");
  wrap.className = "viz-host";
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
  const csp = "default-src 'none'; script-src " + urls.join(" ") + "; style-src " + css +
    "; img-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
  const tags = urls.map(url => '<script defer src="' + esc(url) + '"></script>').join("");
  const cleanup = () => { clearTimeout(timer); window.removeEventListener("message", receive); };
  function receive(e) {
    if (e.source !== f.contentWindow || e.origin !== "null" || e.data?.type !== "maya-viz-ready") return;
    cleanup();
    note.hidden = true;
    f.contentWindow.postMessage({type:"maya-viz-open", source: typeof source === "string" ? source : null}, "*");
  }
  const timer = setTimeout(() => {
    cleanup();
    note.textContent = "Visualization Studio did not start. Reopen the view to retry.";
  }, 15000);
  window.addEventListener("message", receive);
  f.srcdoc = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="' + esc(csp) + '">' +
    '<title>Maya Visualization Studio</title><link rel="stylesheet" href="' + esc(css) + '">' + tags + '<body></body></html>';
  wrap.append(note, f);
  return {node:wrap, frame:f, dispose:cleanup};
}

export function openVisualization(source = null) {
  const {node, dispose} = createVisualizationFrame(source);
  openDialog({title:"Visualization Studio", node, wide:true, onClose:dispose});
}
