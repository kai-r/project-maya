// SPDX-License-Identifier: MIT
// Spec: docs/maya-core/spec/web-ui.md
/* Visualization Studio bootstrapping. Never interpolate scene data into HTML or script. */
import {esc} from "./lib.js";
import {vizPreferences} from "./viz-preferences.js";
import {closeDialog, copyText, emit, openDialog, S} from "./state.js";

const urls = ["three-vendor.min.js", "viz-schema.js", "viz-examples.js", "viz-charts.js", "viz-gif.js", "viz-renderers.js", "viz-studio.js"]
  .map(file => new URL("./" + file, import.meta.url).href);
const css = ["tokens.css", "viz-studio.css"].map(file => new URL("./" + file, import.meta.url).href);
// The examples are small LLM tasks, not a copy of the potentially large built-in dataset.
const examplePrompts = Object.freeze({
  graph:"Create a 2D flow graph of a local retrieval-augmented generation pipeline: user prompt, embedding, vector search, metadata filtering, context assembly, local LLM and grounded answer. Show the directed connections.",
  scene:"Create a 3D spatial scene of a distributed compute fabric with one network switch, eight GPU workers and shared storage. Show the connections and illustrative data flow.",
  qdrant:"Visualize an example Qdrant search with three semantic clusters, six points per cluster and three query vectors. Animate nearest-neighbor retrieval and returning results.",
  vector:"Create a 4D semantic vector space with six synthetic clusters: Infrastructure, Security, Knowledge, Documents, Operations and Research. Include six example points per cluster, each with four coordinates.",
  timeline:"Create a timeline of an Ansible deployment: gather facts, validate configuration, stage changes on two servers in parallel, restart services and verify health. Include execution lanes and illustrative start times and durations.",
  infrastructure:"Create a layered 3D infrastructure visualization of a local AI platform with four layers: access, services, compute and storage. Include a browser, Maya API, MCP knowledge service, RAG pipeline, CPU, GPU, Qdrant, MariaDB and local model archive.",
  inference:"Create a 3D LLM inference visualization showing token IDs, embeddings, attention, KV cache, feed-forward network, LM head and next-token selection. Include one small illustrative LM-head calculation with matching input and weight dimensions.",
  bar:"Create a grouped bar chart of average temperature (°C) for Oslo, Bergen, Trondheim and Tromsø for two illustrative January days. Include positive and negative values and a zero baseline.",
  line:"Create a line chart comparing illustrative token throughput of Talos1 and Talos2 over six consecutive context sizes (8k, 16k, 24k, 32k, 48k, 64k).",
  scatter:"Create a scatter plot of twelve illustrative requests, comparing context size in thousands of tokens (X) and decode throughput in tokens per second (Y).",
  histogram:"Create a histogram of twenty illustrative request latencies in milliseconds, with six bins. Provide the raw latency samples, not precomputed counts.",
  heatmap:"Create a heatmap of illustrative hourly log event counts for four servers at six times of day. Use a matrix of actual sample counts.",
  pie:"Create a pie chart of illustrative log events split into web, system, application, authentication and network events. Supply nonnegative counts.",
  donut:"Create a donut chart showing illustrative storage usage by model weights, documents, logs and backups. Supply nonnegative sizes in GB.",
  box:"Create a box plot comparing illustrative response latencies (ms) on three servers. Provide ten raw samples per server, including one outlier.",
  presentation:"Create a five-slide interactive presentation of a local AI platform: a retrieval flow graph, a layered infrastructure diagram, a small 4D vector space, an LLM inference scene and a deployment timeline. Keep each scene compact and self-contained."
});
const promptFor = key => typeof key === "string" && Object.hasOwn(examplePrompts, key)
  ? examplePrompts[key] + " Return a complete `maya-viz` visualization. Mark sample data as illustrative."
  : null;
const readTheme = () => ({
  theme: document.documentElement.dataset.theme === "light" ? "light" : "dark",
  scheme: document.documentElement.dataset.scheme === "violet" ? "violet" : "default"
});

/** A lazy, opaque, local-only frame. The source is sent as a string after the trusted renderer is ready. */
export function createVisualizationFrame(source = null, {inline = false, examples = false} = {}) {
  const exampleMode = examples && !inline && source === null;
  const wrap = document.createElement("div");
  wrap.className = inline ? "viz-host viz-host--inline" : "viz-host";
  const note = document.createElement("div");
  note.className = "viz-host__loading";
  note.setAttribute("role", "status");
  note.textContent = exampleMode ? "Starting Viz Examples…" : "Starting visualization…";
  const f = document.createElement("iframe");
  f.className = "viz-host__frame";
  f.title = exampleMode ? "Maya Viz Examples" : "Maya Visualization Studio";
  f.setAttribute("sandbox", "allow-scripts allow-downloads");
  f.setAttribute("allowfullscreen", "");
  // Explicit script/style allowlist, no network connections, no other frames or external assets.
  // Download permission is required for the user-initiated local JSON/PNG/GIF exports.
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
  const cleanup = () => { finishHandshake(); themeObserver.disconnect(); window.removeEventListener("message", receivePrompt); };
  async function receivePrompt(e) {
    if (!exampleMode || !f.isConnected || S.dialog?.node !== wrap || !vizPreferences().enabled || e.source !== f.contentWindow || e.origin !== "null" || e.data?.type !== "maya-viz-example-prompt") return;
    const prompt = promptFor(e.data.key);
    if (!prompt) return;
    if (e.data.action === "copy") {
      try {
        await copyText(prompt);
        if (f.isConnected) f.contentWindow.postMessage({type:"maya-viz-prompt-result", copied:true}, "*");
      } catch {
        if (f.isConnected) f.contentWindow.postMessage({type:"maya-viz-prompt-result", copied:false}, "*");
      }
    } else if (e.data.action === "use") {
      // Preserve any unsent text and attachments; never submit a request for the user.
      S.draft = S.draft ? S.draft + "\n\n" + prompt : prompt;
      S.settings = null;
      S.view = "chat";
      S.drawer = false;
      closeDialog();
      emit();
      const {focusInput, updateCtxMeter} = await import("./chats.js");
      if (S.current) updateCtxMeter();
      focusInput();
    }
  }
  function receive(e) {
    if (e.source !== f.contentWindow || e.origin !== "null" || e.data?.type !== "maya-viz-ready") return;
    finishHandshake();
    note.hidden = true;
    if (exampleMode) window.addEventListener("message", receivePrompt);
    themeObserver.observe(document.documentElement, {attributes:true, attributeFilter:["data-theme","data-scheme"]});
    f.contentWindow.postMessage({type:"maya-viz-open", source: typeof source === "string" ? source : null, inline, examples:exampleMode, autoplay:vizPreferences().autoplay, ...readTheme()}, "*");
  }
  const timer = setTimeout(() => {
    cleanup();
    note.textContent = "Visualization did not start. Reopen the view to retry.";
  }, 15000);
  window.addEventListener("message", receive);
  const {theme, scheme} = readTheme();
  f.srcdoc = '<!doctype html><html lang="en" data-theme="' + theme + '" data-scheme="' + scheme + '"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="' + esc(csp) + '">' +
    '<title>' + (exampleMode ? 'Maya Viz Examples' : 'Maya Visualization Studio') + '</title>' + styles + tags + '<body></body></html>';
  wrap.append(note, f);
  return {node:wrap, frame:f, dispose:cleanup};
}

export function openVisualization(source = null) {
  const examples = source === null;
  const {node, dispose} = createVisualizationFrame(source, {examples});
  openDialog({title:examples ? "Viz Examples" : "Visualization Studio", node, wide:true, onClose:dispose});
}

// Mount only viewports close to the visible chat. Reclaim GPU/frame resources when scrolling far away.
// The answer itself remains the source of truth; revisiting an unloaded scene starts at its default view.
const inlineViews = new WeakMap();
const unmount = view => { if (view.handle) { view.handle.dispose(); view.handle.node.remove(); view.handle = null; } };
let nearView;
const getNearView = () => nearView ||= new IntersectionObserver(entries => {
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
    getNearView().observe(slot);
  }
}
export function disposeInlineVisualizations(root) {
  if (!root) return;
  const slots = root.matches?.("[data-viz-slot]") ? [root] : root.querySelectorAll?.("[data-viz-slot]") || [];
  for (const slot of slots) {
    const view = inlineViews.get(slot);
    if (!view) continue;
    nearView?.unobserve(slot);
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
  btn.querySelector("span").textContent = showSource ? "Visualize" : "Source";
  const view = inlineViews.get(slot);
  if (showSource && view) unmount(view);
  else if (view && !view.handle) {
    view.handle = createVisualizationFrame(view.source, {inline:true});
    slot.append(view.handle.node);
  }
}
