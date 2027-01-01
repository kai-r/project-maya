# Maya Visualization Studio

A separate, local visualization and presentation engine. It does not replace the existing Markdown or HTML preview.
Open **Settings → Appearance → Viz Examples** to explore the built-in scene library, or ask the chat model to visualize a process.
Select a built-in example and use the upper-right toolbar: choose **Copy prompt** to copy a small natural-language request, or **Use in chat** to add it to the current chat composer without sending it or replacing any existing draft.
When visualizations are enabled, the web chat provides the model with a compact `maya-viz` schema in its system message (appended to existing chat instructions).
Closed `maya-viz` JSON fences show source by default; incomplete fences remain code while streaming. Automatic rendering and animation playback are optional settings.
**Visualize** opens the inline view and **Source** returns to the original JSON. The inline view has PNG export, GIF export for animated scenes, inspection and **Full screen** to expand to the focused workspace, including the editor, on browsers that support fullscreen.
The focused workspace contains only the current scene or presentation, its outline, inspector and export controls;
the example library, import action and example prompt actions are available exclusively in Settings → Appearance → Viz Examples.
The renderer is mounted only near the visible conversation, and unloaded when scrolled away; reopening a distant scene starts its camera and playback at defaults.
Scroll normally through chat; use Ctrl + scroll or the zoom buttons to zoom an inline scene.
No npm install, CDN, remote fonts, API key or engine restart is needed at runtime. External API clients are unchanged. Studio controls follow the host Maya light/dark theme and color scheme; the visualization viewport and data colors retain their independent palette.

## Workspace

- Scene library: flow graph, spatial 3D scene, 3D/4D vector space, timeline, layered infrastructure, inference, a presentation, and eight statistical chart examples (bar, line, scatter, histogram, heatmap, pie, donut, box).
- Viewport: click an object (or its outline entry), drag to rotate a spatial camera or pan a 2D graph, zoom, reset, and
  optionally auto-orbit. Play/pause, speed, and scrub controls affect the illustrative flows and timeline playhead.
- Spatial labels adapt to the projected camera view, available viewport space and node density. **Labels: Auto**
  prioritizes coverage across infrastructure layers, **More** attempts to place more compact labels, and **Focus**
  shows only selected and mouse-hovered objects. Labels that would collide are omitted; all nodes, links and animation
  remain visible and selectable. Selected objects have first priority when in view; full titles remain in the inspector.
  Cluster titles and selected/hovered vector points use the same placement system. Infrastructure layer names are in
  the legend. These options affect only the view, not the scene JSON.
- For 4D data, rotate X–W, Y–W or Z–W by angle or Spin W. The displayed coordinates are an orthogonal projection into
  XYZ; a selected point's five nearest neighbors use **all** input coordinates and Euclidean distance, not the projection.
- Inspector: object details, links, layers, time ranges, vector coordinates and candidate probabilities. Inference nodes
  can also contain a small numerical calculation; the renderer computes each dot product and stable softmax locally. Charts
  expose numeric values, derived histogram counts, shares or box statistics in the inspector. Charts use Canvas, not WebGL;
  they have no animation or camera controls and are responsive to the viewport.
- Source: edit and validate declarative JSON. Import a .json file in Viz Examples; export a scene/presentation as normalized JSON or
  the visible scene as a PNG. PNG captures the viewport (including labels), not the surrounding controls.
  Validation reports independent errors together (up to 40 detailed entries), including field paths and slide numbers.
  If the only schema violations are positive finite link weights outside 0.1–5, Maya scales the scene's explicit
  weights together, with a minimum of 0.1 for visibility. The status reports the change and the editor/export
  use the corrected weights; the original chat JSON remains unchanged. Nonpositive/non-numeric weights,
  invalid endpoints, overlong units and other invalid data are not automatically repaired. Chart values,
  labels and timeline data are never altered by this repair.
- **GIF** appears beside PNG for animated scenes, including individual animated presentation slides.
  Choose the playback speed (0.25×–4×), then click GIF. Export starts at the beginning of the scene,
  retaining the current view, selection, orbit and W-spin settings, without moving the live playhead.
  With Orbit enabled in a 3D view, the live camera and GIF use the same fixed 16-second
  revolution, independent of the playback speed. The GIF completes one 360° turn from the
  current angle. Data runs at the selected speed and repeats as needed within that turn
  (or shows just part of its cycle at slow speeds). Only the camera loop is guaranteed
  to return to its starting phase. Orbit off preserves the camera angle and the regular
  animation export duration. No extra export controls are needed.
  The resulting GIF loops locally; no recording service or additional dependency is needed.
  Exports are bounded to an 800-pixel longest edge, up to 160 frames and 64 seconds of playback.
  Longer/slower clips use fewer frames per second; exceptionally long timelines export the first 64 seconds
  at the chosen speed, as indicated in the status bar. Click **Cancel GIF** to stop an active export.
  Static charts retain PNG export only.
- Present: hide the side panels, optionally enter browser full screen, and navigate the presentation's scenes.
  Left/right arrow keys navigate scenes and Space toggles playback when focus is not in a control.
- If WebGL is unavailable, spatial scenes use a simpler projected Canvas drawing.

## Scene schema, version 1

The outer object always contains:

| Field | Type | Meaning |
| --- | --- | --- |
| `version` | number, **1** | Schema version |
| `type` | string | `graph`, `scene`, `vector`, `timeline`, `infrastructure`, `inference`, `presentation`, or `chart` |
| `title` | string | Scene or presentation title |
| `description` | optional string | Context or explanation |
| `origin` | optional string | `example`, `provided` (default), `recorded` |

`origin` is a provenance label, not independent verification. All built-in examples are synthetic or illustrative, not
connected to live systems. There is no LLM engine instrumentation, Qdrant integration, or network collection in this PR.
For animation, a link describes illustrative traffic; it does not prove traffic was observed.

### Graph, scene, infrastructure, inference

Use `nodes` (1–96) and optional `links` (0–240). Each node has unique `id` and `label`, optional `kind`,
`description`, `color` (#RRGGBB), `value` (text), and `position` ([x,y] for graph, [x,y,z] otherwise).
Omit positions to use the default layout (automatic flow ranks with wrapped rows for 2D graphs). Links have `from` and `to` referencing existing node IDs,
optional `label`, `color` and `weight` (0.1–5). Weight controls visual thickness, not raw measurement; preserve actual counts in labels or descriptions. Add `layers` with unique `id`, `label`, optional `color` for infrastructure;
each node's `layer` refers to one of those IDs. Layer order is top to bottom, and layer assignment determines node Y.

```maya-viz
{
  "version": 1,
  "type": "infrastructure",
  "title": "Local inference stack",
  "origin": "example",
  "description": "Illustrative data path",
  "layers": [
    {"id":"access","label":"Access","color":"#37d7c5"},
    {"id":"compute","label":"Compute","color":"#76a5ff"},
    {"id":"storage","label":"Storage","color":"#f5b96e"}
  ],
  "nodes": [
    {"id":"client","label":"Browser","kind":"Client","layer":"access","position":[0,0,0]},
    {"id":"engine","label":"Inference engine","kind":"Compute","layer":"compute","position":[0,0,0]},
    {"id":"store","label":"Model storage","kind":"Storage","layer":"storage","position":[0,0,0]}
  ],
  "links": [
    {"from":"client","to":"engine","label":"prompt"},
    {"from":"store","to":"engine","label":"weights"}
  ]
}
```

An inference node may contain `candidates` (1–20 objects with `label` and `probability` in [0,1]); supplied top-k scores
are not renormalized, since omitted tokens may have probability mass. Alternatively set `calculation`:
`input` (1–32 values), `weights` (1–20 rows with `label`, same-length `values`, optional `bias`) and optional
`temperature` (0.01–10, default 1). The inspector calculates dot products, logits and softmax over these supplied rows.
That distribution is over the listed rows only; it is not a complete real-model vocabulary unless the input includes it.

### Vector space

```maya-viz
{
  "version": 1,
  "type": "vector",
  "title": "Two semantic clusters",
  "origin": "example",
  "dimensions": 4,
  "clusters": [
    {"id":"c1","label":"Operations","color":"#37d7c5"},
    {"id":"c2","label":"Research","color":"#ba92ff"}
  ],
  "points": [
    {"id":"a","cluster":"c1","position":[0,1,2,1]},
    {"id":"b","cluster":"c1","position":[0,1,2,1.3]},
    {"id":"c","cluster":"c2","position":[3,2,0,-1]},
    {"id":"d","cluster":"c2","position":[2.8,2,0,-1.4]}
  ]
}
```

Use dimensions 3 or 4, 1–12 clusters, 1–6,000 explicitly supplied points. Coordinates must have that exact dimension.
The built-in 1,080-point example is seeded and repeatable. Higher dimensional embeddings must be reduced to 3 or 4
dimensions before importing; the engine does not silently reduce original high-dimensional vectors.

### Timeline

Set `unit` (max 24 characters, default s) and `events` (1–120), each with `id`, `label`, `time` (nonnegative), optional `duration`,
`lane` (up to 16 distinct lanes), `color`, `description`. Coordinates are relative numeric time values, not absolute dates.
A duration of zero is a milestone. A timeline's scrubber spans from zero through the latest event end.

### Statistical charts

Use `type: "chart"` and the `chart` subtype. Numeric values are preserved by the schema; do not convert
data into graph nodes or link weights. Select any chart example under **Viz Examples** to preview it,
copy a compact prompt, or insert that prompt in chat.

```maya-viz
{
  "version": 1,
  "type": "chart",
  "chart": "bar",
  "title": "Average temperature by city",
  "origin": "example",
  "unit": "°C",
  "labels": ["Oslo", "Bergen", "Trondheim", "Tromsø"],
  "series": [
    {"label":"1 January","values":[-2.4,3.6,-3.6,-5.8]},
    {"label":"2 January","values":[-1.4,4.1,-2.8,-4.6]}
  ]
}
```

| Subtype | Data | Rendering |
| --- | --- | --- |
| `bar` | Labels and one or more equal-length series | Grouped bars from a common zero baseline, including negative values |
| `line` | Labels and one or more equal-length series | Connected observations, in supplied category order, with even category spacing |
| `scatter` | Each series contains `values: [[x,y],...]` | Numeric X and Y axes, no connecting lines |
| `histogram` | One series of raw samples, optional integer `bins` (1–50) | Equal-width bins from minimum to maximum; last interval includes its upper bound |
| `heatmap` | Labels are columns; each series is a row of matching values | Color scale from actual extrema; diverging scale around zero for mixed signs |
| `pie` / `donut` | Labels and one series of nonnegative numbers with positive total | Shares computed locally; donut also shows total |
| `box` | One or more series of raw samples | Linearly interpolated quartiles, median, 1.5×IQR whiskers to observed inliers, and outlier points |

Every series has a unique `label`, `values`, and optional `color` (#RRGGBB). For categorical
charts, `labels` must be unique. Optional `xLabel`, `yLabel` (max 80 characters), and `unit` (max 24 characters) describe the axes/values.
Line charts use equally spaced categories; use scatter for numeric X coordinates. Histograms and box plots
compute statistics from raw samples and do not require generated bin counts or quartiles. Identical observations
get a small padded histogram domain. Pie/donut slices and heatmap cell colors are inferred from the data.
No data is synthesized by the chart renderer. The existing schema v1 limits also apply; chart-specific limits
are 1–8 series (heatmap up to 24 rows), 60 category labels (heatmap 40, pie/donut 12), 1,200 total numeric
values or coordinate pairs, and finite numbers in [-1e12,1e12]. Long category labels may be abbreviated
in the viewport; the full labels and values are available in the inspector and JSON. Chart examples are
illustrative. The chart renderer supports the same Source, JSON, PNG, full screen, and presentation integration
as other scenes, and requires no extra library, remote assets, or execution of model-supplied code.

### Presentation

Set `type: "presentation"` and `scenes` containing 1–12 complete non-presentation scene objects. Each scene can use a
different renderer. Export JSON to retain the deck; PNG exports the current view; GIF exports the current animated slide.

## Integration and safety

`viz.js` is a small host-side adapter. Only its fixed scripts/styles load into an opaque sandbox iframe. The renderer
uses an explicit resource allowlist, `connect-src 'none'`, no same-origin or top navigation permission, and
`allow-downloads` for user-initiated exports. The parent sends source as text through a source-checked handshake;
schema validation constructs a bounded object and UI text is inserted as text, not executable markup. The source limit
is 600,000 characters. This differs from the pre-existing arbitrary HTML preview: model-produced scene JSON never
executes code, loads a URL, or obtains credentials. Heavy assets are loaded only when a visualization is opened and
WebGL resources for a scene are disposed when switching scenes. Example prompt actions are available only in the
Settings example workspace: the frame sends a known example key, and the parent resolves the fixed prompt locally.
The frame cannot supply arbitrary text for clipboard or chat insertion, and no example prompt is automatically sent.

The renderer does not change API routes, model engines, weights or the HTML preview. Its static assets are registered in the v2 verified web-resource inventory. The UI adds schema guidance to the outgoing chat system message (and includes it in context estimation); it does not change saved custom instructions.
For live Qdrant/probability traces, add a separate authenticated server-side adapter that emits bounded scene snapshots,
and keep the renderer isolated. No live data is fabricated by the examples.

## Tests

Optional schema and GIF timing tests (Node.js, no browser or additional dependencies):

```bash
node --test tests/test_visualization_schema.js
```

Browser and actual canvas export tests:

```bash
python -m pip install playwright
python -m playwright install chromium
python -m unittest discover -s tests -p test_visualization_browser.py -v
```

Set `MAYA_TEST_CHROMIUM` to an existing Chromium executable if preferred. The browser test uses software WebGL,
checks adaptive label bounds, collision avoidance, density modes, camera rotation, selection, streaming fences, inline/source switching, stable inline rendering during later text, isolation, all scene types, selection, numerical projection/distance/softmax, all eight charts, signed bar geometry, histogram bins, quartiles/outliers, donut hit testing, chart source validation, all fifteen example prompts and downloads. The visualizations can be viewed on desktop or mobile; on small screens select an object and use Inspect.

See [LICENSES.md](../LICENSES.md) for the pinned Three.js distribution.
