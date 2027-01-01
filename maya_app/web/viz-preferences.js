// SPDX-License-Identifier: MIT
// Spec: docs/maya-core/spec/web-ui.md
// Browser-local preferences. No server or inference-engine settings are changed.
import {store} from "./lib.js";
const defaults = {enabled:true, autoRender:false, autoplay:false};
let prefs = Object.fromEntries(Object.entries(defaults).map(([key,value]) => [key,store.get("viz."+key,value)===true]));
export const vizPreferences = () => prefs;
export const setVizPreference = (key, value) => {
  if (!Object.hasOwn(defaults,key)) return;
  prefs = {...prefs,[key]:!!value};
  store.set("viz."+key,!!value);
};
