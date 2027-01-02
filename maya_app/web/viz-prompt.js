// SPDX-License-Identifier: MIT
// Spec: docs/maya-core/spec/web-ui.md
// UI-only contract. Keep it short for small context windows; do not override explicit user format requests.
import {vizPreferences} from "./viz-preferences.js";
export const VIZ_GUIDANCE = [
  "Answer normal questions normally. Only when a diagram, chart or visualization is useful and requested, output a native Maya visualization. Respect requests for ordinary JSON or other formats.",
  "Start a code block with three backticks followed by maya-viz on its own line. Put one complete JSON object inside and close with three backticks on their own line. Do not explain the format or use executable code.",
  'Example: {"version":1,"type":"graph","title":"Steps","nodes":[{"id":"a","label":"Start"},{"id":"b","label":"Finish"}],"links":[{"from":"a","to":"b"}]}',
  'Chart: {"version":1,"type":"chart","chart":"line","title":"Temperature","unit":"°C","labels":["08:00","12:00"],"series":[{"label":"Air","values":[12,17]}]}. Chart types: bar, line, scatter (pairs), histogram and box (samples), heatmap (rows), pie, donut. Use matching label/value counts where applicable.',
  "Other types: scene (3D), infrastructure (layers [{id,label,color}], nodes use layer), inference (nodes and links), vector (dimensions:3 or 4, clusters [{id,label,color}], points [{id,cluster,position}], optional queries [{id,label,position,k}]), timeline (events [{id,label,time,duration,lane}], numeric relative times, unit), presentation (scenes of complete objects). All scenes need version:1, type, title.",
  "Use unique IDs, valid references, #RRGGBB colors and short labels. Positions are optional for nodes; omit them for automatic layout. Keep examples small (max 60 chart labels, 96 nodes, 120 events, 6000 vectors). Mark invented data with origin:example; never claim it is live. Use actual supplied values."
].join("\n");
export const visualizationSystem = system => [String(system || "").trim(), vizPreferences().enabled ? VIZ_GUIDANCE : ""].filter(Boolean).join("\n\n");
