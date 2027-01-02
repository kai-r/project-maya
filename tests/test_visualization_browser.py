# SPDX-License-Identifier: MIT
# Spec: docs/maya-core/spec/web-ui.md
"""Optional local, GPU-free browser tests for the Maya Visualization Studio.

Run: python -m unittest discover -s tests -p test_visualization_browser.py
Set MAYA_TEST_CHROMIUM to an existing Chromium executable if desired.
"""
import ast
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import math
import os
from pathlib import Path
import threading
import unittest

try:
    from playwright.sync_api import sync_playwright, expect
except ImportError:
    sync_playwright = None

WEB = Path(__file__).resolve().parents[1] / "maya_app" / "web"
# Use the real application CSP, not a relaxed fixture policy.
server_tree = ast.parse((WEB.parent / "serve" / "http_server.py").read_text(encoding="utf-8"))
PARENT_CSP = next(ast.literal_eval(node.value) for node in server_tree.body
                  if isinstance(node, ast.Assign)
                  and any(isinstance(t, ast.Name) and t.id == "_STRICT_CSP_HEADER" for t in node.targets))
HARNESS = """<!doctype html><html data-theme="dark"><meta charset="utf-8">
<link rel="stylesheet" href="web/tokens.css"><link rel="stylesheet" href="web/components.css">
<link rel="stylesheet" href="/harness.css">
<div id="answer"></div><div id="host"></div><script type="module" src="/harness.js"></script></html>"""
HARNESS_CSS = "html,body{margin:0;height:auto;overflow:visible}#answer{max-width:768px;margin:auto}#host{height:90vh}.viz-host{height:100%}"
HARNESS_JS = """
import {markdown, patchHtml, onCodeClick} from "./web/md.js";
import {createVisualizationFrame} from "./web/viz.js";
import {visualizationSystem} from "./web/viz-prompt.js";
import {setVizPreference} from "./web/viz-preferences.js";
window.vizPref = setVizPreference;
window.vizPrompt = visualizationSystem;
const answer=document.querySelector("#answer"), host=document.querySelector("#host");
window.paint=text=>patchHtml(answer,markdown(text));
answer.addEventListener("click",onCodeClick);
window.studio=source=>host.replaceChildren(createVisualizationFrame(source,{examples:source===null}).node);
"""

class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path in ("/", "/harness.css", "/harness.js"):
            content, content_type = {
                "/": (HARNESS, "text/html; charset=utf-8"),
                "/harness.css": (HARNESS_CSS, "text/css"),
                "/harness.js": (HARNESS_JS, "text/javascript"),
            }[self.path]
            body = content.encode()
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            if self.path == "/":
                self.send_header("Content-Security-Policy", PARENT_CSP)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            super().do_GET()

    def log_message(self, *args):
        pass


@unittest.skipUnless(sync_playwright, "optional browser test requires Playwright")
class VisualizationBrowser(unittest.TestCase):
    def test_studio(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(WEB.parent)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        url = f"http://127.0.0.1:{server.server_port}/"
        with sync_playwright() as pw:
            exe = os.environ.get("MAYA_TEST_CHROMIUM")
            browser = pw.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"], **({"executable_path": exe} if exe else {}))
            try:
                page = browser.new_page(viewport={"width": 1512, "height": 970}, accept_downloads=True, reduced_motion="reduce")
                errors, external = [], []
                page.on("pageerror", lambda e: errors.append(str(e)))

                def confined(route):
                    if route.request.url.startswith(url):
                        route.continue_()
                    else:
                        external.append(route.request.url)
                        route.abort()
                page.route("**/*", confined)
                page.goto(url)
                page.wait_for_function("typeof window.paint === 'function'")
                spec = {"version": 1, "type": "graph", "title": "Imported graph", "nodes": [{"id": "a", "label": "<script>window.bad=true</script>", "position": [0, 0]}, {"id": "b", "label": "Target", "position": [3, 0]}], "links": [{"from": "a", "to": "b"}]}
                source = json.dumps(spec)
                page.evaluate("s => window.paint('```maya-viz\\n'+s)", source)
                self.assertEqual(page.locator("[data-viz-open]").count(), 0)
                # Incorrectly labelled but valid scene JSON is offered manually.
                page.evaluate("s => window.paint('```json\\n'+s+'\\n```')", source)
                expect(page.locator("[data-viz-source]")).to_have_count(1)
                expect(page.locator("#answer pre")).to_be_visible()
                expect(page.locator("#answer .code")).to_have_attribute("data-lang", "json")
                page.evaluate("window.paint('```json\\n{\"enabled\":true}\\n```')")
                expect(page.locator("[data-viz-source]")).to_have_count(0)
                page.evaluate("s => window.paint('```maya-viz\\n'+s+'\\n```')", source)
                self.assertEqual(page.locator("[data-viz-open]").count(), 0)
                self.assertEqual(page.locator("[data-mermaid-action]").count(), 0)
                self.assertTrue(page.locator("#answer pre").is_visible())
                self.assertEqual(page.locator("#answer iframe").count(), 0)
                self.assertEqual(page.locator("[data-viz-source]").inner_text(), "Visualize")
                page.locator("[data-viz-source]").click()
                inline = page.frame_locator("#answer .viz-host__frame")
                inline.locator("#sceneTitle").get_by_text("Imported graph").wait_for()
                self.assertTrue(inline.locator("#studio").evaluate("e=>e.classList.contains('embedded')"))
                self.assertTrue(inline.locator("#fullscreenBtn").is_visible())
                self.assertEqual(page.locator("[data-viz-open]").count(), 0)
                self.assertFalse(inline.locator("#exampleActions").is_visible())
                # Full screen opens the same frame's complete workspace (no separate Studio button).
                inline.locator("#fullscreenBtn").click()
                expect(inline.locator("#sourceBtn")).to_be_visible()
                expect(inline.locator("#library")).to_be_hidden()
                expect(inline.locator("#library button")).to_have_count(0)
                expect(inline.locator("#libraryHeading")).to_be_hidden()
                expect(inline.locator("#exampleActions")).to_be_hidden()
                expect(inline.locator("#importBtn")).to_be_hidden()
                expect(inline.locator("#outline")).to_be_visible()
                expect(inline.locator("#outline button")).to_have_count(2)
                expect(inline.locator("#sceneTitle")).to_have_text("Imported graph")
                expect(inline.locator("#exportPng")).to_be_visible()
                expect(inline.locator("#exportGif")).to_be_visible()
                inline.locator("#fullscreenBtn").click()
                expect(inline.locator("#sourceBtn")).to_be_hidden()
                self.assertEqual(inline.locator("#play").inner_text(), "Play")
                self.assertEqual(page.locator("#answer pre").is_visible(), False)
                self.assertEqual(page.locator("#answer .viz-host__frame").get_attribute("sandbox"), "allow-scripts allow-downloads")
                # Studio chrome inherits Maya theme tokens without changing the visualization's canvas palette.
                data_background = inline.locator("#viewport").evaluate("e=>getComputedStyle(e).backgroundImage")
                self.assertEqual(inline.locator(".transport").evaluate("e=>getComputedStyle(e).backgroundColor"), "rgb(34, 34, 39)")
                page.evaluate("document.documentElement.dataset.theme='light'")
                inline.locator("html[data-theme=light]").wait_for()
                self.assertEqual(inline.locator(".transport").evaluate("e=>getComputedStyle(e).backgroundColor"), "rgb(255, 255, 255)")
                page.evaluate("document.documentElement.dataset.scheme='violet'; document.documentElement.dataset.theme='dark'")
                inline.locator("html[data-theme=dark][data-scheme=violet]").wait_for()
                self.assertEqual(inline.locator(".transport").evaluate("e=>getComputedStyle(e).backgroundColor"), "rgb(17, 19, 42)")
                self.assertEqual(inline.locator("#viewport").evaluate("e=>getComputedStyle(e).backgroundImage"), data_background)
                self.assertEqual(inline.locator("#sceneTitle").inner_text(), "Imported graph")
                page.evaluate("document.documentElement.dataset.scheme='default'")
                inline.locator("html[data-scheme=default]").wait_for()
                page.evaluate("window.frameBefore=document.querySelector('#answer iframe')")
                page.evaluate("s => window.paint('```maya-viz\\n'+s+'\\n```\\n\\nMore text')", source)
                self.assertTrue(page.evaluate("window.frameBefore===document.querySelector('#answer iframe')"))
                inline.locator("#inspectBtn").click()
                self.assertTrue(inline.locator("#inspector").is_visible())
                inline.locator("#inspectClose").click()
                page.locator("[data-viz-source]").click()
                self.assertTrue(page.locator("#answer pre").is_visible())
                self.assertEqual(page.locator("#answer iframe").count(), 0)
                page.locator("[data-viz-source]").click()
                inline.locator("#sceneTitle").get_by_text("Imported graph").wait_for()
                # Leaving the viewport releases the iframe/WebGL resources; returning restores the original source.
                # Translate the answer out of the viewport rather than relying on
                # browser scroll anchoring, which can move the test back to a focused button.
                page.evaluate("document.activeElement.blur(); document.querySelector('#answer').style.transform='translateY(3000px)'")
                page.wait_for_function("document.querySelector('[data-viz-slot]').getBoundingClientRect().top > innerHeight + 160")
                page.locator("#answer iframe").wait_for(state="detached")
                page.evaluate("document.querySelector('#answer').style.transform=''; window.scrollTo(0,0)")
                inline.locator("#sceneTitle").get_by_text("Imported graph").wait_for()
                self.assertIn("Existing instructions", page.evaluate("window.vizPrompt('Existing instructions')"))
                self.assertIn("maya-viz", page.evaluate("window.vizPrompt('')"))
                if os.environ.get("MAYA_INLINE_SCREENSHOT"):
                    page.screenshot(path=os.environ["MAYA_INLINE_SCREENSHOT"])
                page.evaluate("s => window.studio(s)",source)
                frame = page.frame_locator("#host .viz-host__frame")
                frame.locator("#sceneTitle").get_by_text("Imported graph").wait_for()
                self.assertEqual(frame.locator(".top").evaluate("e=>getComputedStyle(e).backgroundColor"), "rgb(34, 34, 39)")
                self.assertEqual(frame.locator(".left").evaluate("e=>getComputedStyle(e).backgroundColor"), "rgb(34, 34, 39)")
                self.assertEqual(page.locator("#host .viz-host__frame").get_attribute("sandbox"), "allow-scripts allow-downloads")
                expect(frame.locator("#library")).to_be_hidden()
                expect(frame.locator("#library button")).to_have_count(0)
                expect(frame.locator("#exampleActions")).to_be_hidden()
                self.assertEqual(frame.locator("#outline script").count(), 0)
                frame.locator(".outline-item").first.click()
                self.assertIn("<script>", frame.locator("#inspector h3").inner_text())
                # Invalid model-generated JSON must not silently display a built-in example.
                page.evaluate("window.paint('```maya-viz\\n{bad}\\n```')")
                page.locator("[data-viz-source]").click()
                inline.locator("#sourceError").get_by_text("Invalid JSON", exact=False).wait_for()
                self.assertEqual(inline.locator("#sceneTitle").inner_text(), "Invalid scene")
                page.evaluate("window.paint('No visualization')")
                self.assertEqual(page.locator("#answer iframe").count(), 0)
                # The bundled gallery is a separate workspace, not the imported document.
                page.evaluate("window.studio(null)")
                expect(frame.locator("#workspaceName")).to_have_text("Viz Examples")
                expect(frame.locator("#library")).to_be_visible()
                # Every renderer loads, with real 4D rotation and nearest-neighbor inspection.
                for name, title in [
                    ("Flow graph", "Knowledge retrieval pipeline"),
                    ("Spatial scene", "Distributed compute fabric"),
                    ("Vector space", "Semantic vector space"),
                    ("Living Qdrant", "Living Qdrant vector space"),
                    ("Timeline", "Deployment and verification"),
                    ("Infrastructure", "Local AI infrastructure"),
                    ("LLM inference", "Inside a transformer"),
                    ("Presentation", "Knowledge retrieval pipeline"),
                ]:
                    with self.subTest(name=name):
                        frame.locator("#library button").filter(has_text=name).click()
                        frame.locator("#sceneTitle").get_by_text(title).wait_for()
                        self.assertGreater(frame.locator("#canvas").evaluate("c=>c.width"), 100)
                frame.locator("#nextSlide").click()
                self.assertEqual(frame.locator("#sceneTitle").inner_text(), "Local AI infrastructure")
                frame.locator("#presentBtn").click()
                self.assertTrue(frame.locator("#studio").evaluate("e=>e.classList.contains('presenting')"))
                frame.locator("#presentBtn").click()
                frame.locator("#library button").filter(has_text="Vector space").click()
                self.assertTrue(frame.locator("#fourControls").is_visible())
                frame.locator("#angle").evaluate("(e)=>{e.value=90;e.dispatchEvent(new Event('input',{bubbles:true}));}")
                self.assertEqual(frame.locator("#angleValue").inner_text(), "90°")
                frame.locator("#outline button").first.click()
                frame.locator("#inspector button").filter(has_text="Inspect p").click()
                self.assertIn("Nearest neighbors · 4D", frame.locator("#inspector").inner_text())
                self.assertEqual(frame.locator("#inspector .neighbor").count(), 5)
                with page.expect_download() as dl:
                    frame.locator("#exportJson").click()
                self.assertTrue(dl.value.suggested_filename.endswith(".json"))
                with page.expect_download() as dl:
                    frame.locator("#exportPng").click()
                self.assertTrue(dl.value.suggested_filename.endswith(".png"))
                frame.locator("#sourceBtn").click()
                frame.locator("#sourceText").fill('{"version":1,"type":"unknown","title":"bad"}')
                frame.locator("#applySource").click()
                self.assertIn("Unknown scene type", frame.locator("#sourceError").inner_text())
                frame.locator("#sourceText").fill(source)
                frame.locator("#applySource").click()
                self.assertEqual(frame.locator("#sceneTitle").inner_text(), "Imported graph")
                frame.locator("#library button").filter(has_text="LLM inference").click()
                frame.locator("#outline button").filter(has_text="Next token").click()
                self.assertIn("Calculated from illustrative weights", frame.locator("#inspector").inner_text())
                self.assertIn("LM-head calculation", frame.locator("#inspector").inner_text())
                if os.environ.get("MAYA_VIZ_SCREENSHOT"):
                    frame.locator("#library button").filter(has_text="Infrastructure").click()
                    page.wait_for_timeout(250)
                    page.screenshot(path=os.environ["MAYA_VIZ_SCREENSHOT"])
                # Exact 4-D projection, distance, and stable softmax checks.
                self.assertTrue(frame.locator("#studio").evaluate("""e => {
                    const renderer=new MayaVizRenderer(document.createElement('div'),document.createElement('canvas'),document.createElement('canvas'));
                    renderer.glFailed=true;const vector=MayaVizSchema.normalize(MayaVizExamples.vector);
                    renderer.set(vector);renderer.updateVector(90,'xw');
                    const p=vector.points[0];renderer.setSelection(p);
                    const want=vector.points.slice(1).map(q=>Math.hypot(...q.position.map((v,i)=>v-p.position[i]))).sort((a,b)=>a-b)[0];
                    const calc=MayaVizSchema.calculate(MayaVizSchema.normalize(MayaVizExamples.inference).nodes.at(-1).calculation);
                    const sum=calc.reduce((a,b)=>a+b.probability,0);
                    const flow=MayaVizSchema.normalize({version:1,type:'graph',title:'Flow',
                        nodes:Array.from({length:15},(_,i)=>({id:'n'+i,label:'Task '+i})),
                        links:Array.from({length:14},(_,i)=>({from:'n'+i,to:'n'+(i+1)}))});
                    const flowPos=renderer.graphPositions(flow);
                    if(new Set(flowPos.map(p=>p.join(','))).size!==15||new Set(flowPos.map(p=>p[1])).size<3)return false;
                    const pipeline=MayaVizSchema.normalize({version:1,type:'inference',title:'Long pipeline',
                        nodes:Array.from({length:12},(_,i)=>({id:'n'+i,label:'Layer '+i,position:[0,0,i*2]}))});
                    renderer.w=760;renderer.h=340;renderer.camera.aspect=760/340;
                    renderer.set(pipeline);renderer.cameraUpdate();
                    const projected=[...renderer.pos.values()].map(p=>renderer.project(p));
                    const span=Math.max(...projected.map(p=>p.x))-Math.min(...projected.map(p=>p.x));
                    if(span<380||projected.some(p=>p.x<0||p.x>760||p.y<0||p.y>340))return false;
                    renderer.set(vector);renderer.updateVector(90,'xw');renderer.setSelection(p);
                    return Math.abs(renderer.positions[0]+p.position[3])<1e-5 &&
                           Math.abs(renderer.neighbors[0].distance-want)<1e-8 && Math.abs(sum-1)<1e-12 &&
                           Math.abs(calc[0].logit-2.55)<1e-10;
                }"""))
                # Repair only control characters inside a string, preserving all data.
                self.assertTrue(frame.locator("#studio").evaluate("""(e, source) => {
                    const raw=source.replace('Target','Target'+String.fromCharCode(9)+'node');
                    const repaired=MayaVizSchema.parseWithRepair(raw);
                    if(repaired.repairs!==1||repaired.scene.nodes[1].label!=='Target'+String.fromCharCode(9)+'node')return false;
                    if(MayaVizSchema.parseWithRepair(source).repairs!==0)return false;
                    for(const bad of [raw.slice(0,-1),source.replace('"from": "a"','"from": "missing"')]){
                        try{MayaVizSchema.parseWithRepair(bad);return false;}catch{}
                    }
                    const vector=structuredClone(MayaVizExamples.vector);
                    vector.links=[{from:vector.points[0].id,to:vector.points[1].id}];
                    const valid=MayaVizSchema.normalize(vector);
                    if(valid.links.length!==1)return false;
                    vector.links[0].to='missing';
                    try{MayaVizSchema.normalize(vector);return false;}catch{}
                    return true;
                }""",source))
                page.evaluate("window.vizPref('enabled',false)")
                self.assertEqual(page.evaluate("window.vizPrompt('Keep this')"), "Keep this")
                page.evaluate(r"s => window.paint('```maya-viz\n'+s+'\n```')", source)
                self.assertEqual(page.locator("[data-viz-source]").count(),0)
                self.assertEqual(page.locator("#answer iframe").count(),0)
                page.evaluate("window.vizPref('enabled',true)")
                # Dense infrastructure similar in size to a real chat-generated scene.
                dense = {
                    "version": 1, "type": "infrastructure", "title": "Dense infrastructure",
                    "layers": [{"id": f"l{i}", "label": f"Layer {i+1}"} for i in range(6)],
                    "nodes": [{"id": f"n{i}", "label": f"Service component {i+1:02}", "kind": "Worker",
                               "layer": f"l{layer}"} for i, layer in enumerate(
                                   [0]*4+[1]*3+[2]*6+[3]*10+[4]*4+[5]*2)],
                    "links": [{"from": f"n{i}", "to": f"n{i+1}"} for i in range(28)],
                }
                page.evaluate("window.vizPref('autoRender', true)")
                page.evaluate(r"s => window.paint('```maya-viz\n'+s+'\n```')", json.dumps(dense))
                inline.locator("#sceneTitle").get_by_text("Dense infrastructure").wait_for()
                self.assertEqual(inline.locator("#labels").input_value(), "auto")
                inline.locator("#labels").select_option("more")
                self.assertEqual(inline.locator("#labels").input_value(), "more")
                inline.locator("#labels").select_option("selected")
                inline.locator("#labels").select_option("auto")
                if os.environ.get("MAYA_DENSE_SCREENSHOT"):
                    page.wait_for_timeout(250)
                    page.locator("#answer").screenshot(path=os.environ["MAYA_DENSE_SCREENSHOT"])
                # Check the actual layout geometry rather than comparing screenshots.
                density = frame.locator("#studio").evaluate("""(e,scene) => {
                    const r=new MayaVizRenderer(document.createElement('div'),document.createElement('canvas'),document.createElement('canvas'));
                    r.glFailed=true;r.w=768;r.h=420;r.canvas.width=768;r.canvas.height=420;r.camera.aspect=r.w/r.h;
                    r.set(MayaVizSchema.normalize(scene));
                    const state={playing:false,elapsed:1,angle:0,plane:'xw',labels:'auto'};
                    let valid=true;
                    const render=mode=>{
                        state.labels=mode;r.draw(state);
                        const boxes=r.labelBoxes,b=r.labelBounds();
                        for(let i=0;i<boxes.length;i++){
                            const a=boxes[i];valid=valid&&a.x>=b.x&&a.y>=b.y&&a.x+a.w<=b.x+b.w+.001&&a.y+a.h<=b.y+b.h+.001;
                            for(const c of boxes.slice(i+1))valid=valid&&!(a.x<c.x+c.w&&a.x+a.w>c.x&&a.y<c.y+c.h&&a.y+a.h>c.y);
                            valid=valid&&r.pick(a.x+a.w/2,a.y+a.h/2)===a.entry.item;
                        }
                        return boxes.length;
                    };
                    const auto=render('auto'),more=render('more');
                    const allNodeHits=r.hits.filter(h=>h.w===38&&h.h===30).length;
                    // Camera rotation can change which labels fit, but never overlap.
                    r.drag(120,70);const rotated=render('auto');r.resetView();
                    r.setSelection(r.data.nodes[14]);const focus=render('selected');
                    const selected=r.labelBoxes[0]?.entry.item===r.selection;
                    r.hover=r.data.nodes[2];render('selected');
                    const hover=r.labelBoxes.some(b=>b.entry.item===r.hover);
                    r.set(MayaVizSchema.normalize(MayaVizExamples.vector));
                    r.setSelection(r.data.points[0]);const vectorFocus=render('selected');
                    const vectorSelected=r.labelBoxes[0]?.entry.item===r.selection;
                    return {auto,more,rotated,allNodeHits,focus,selected,hover,vectorFocus,vectorSelected,valid};
                }""", dense)
                self.assertTrue(density["valid"], density)
                self.assertGreater(density["auto"], 0, density)
                self.assertLess(density["auto"], 29, density)
                self.assertGreaterEqual(density["more"], density["auto"], density)
                self.assertGreater(density["rotated"], 0, density)
                self.assertEqual(density["allNodeHits"], 29, density)
                self.assertEqual(density["focus"], 1, density)
                self.assertTrue(density["selected"] and density["hover"], density)
                self.assertEqual(density["vectorFocus"], 1, density)
                self.assertTrue(density["vectorSelected"], density)
                # Sandbox cannot read the parent or perform network fetches.
                self.assertTrue(frame.locator("#studio").evaluate("e => {try { parent.document.body; return false; } catch (_) { return true; }}"))
                self.assertTrue(frame.locator("#studio").evaluate("async e => {try { await fetch('/web/viz-schema.js'); return false; } catch (_) { return true; }}"))
                self.assertEqual(external, [])
                self.assertEqual(errors, [])
            finally:
                browser.close()

    def test_charts(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(WEB.parent)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        url = f"http://127.0.0.1:{server.server_port}/"
        with sync_playwright() as pw:
            exe = os.environ.get("MAYA_TEST_CHROMIUM")
            browser = pw.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"], **({"executable_path": exe} if exe else {}))
            try:
                page = browser.new_page(viewport={"width": 1440, "height": 900}, accept_downloads=True)
                errors, external = [], []
                page.on("pageerror", lambda e: errors.append(str(e)))
                def confined(route):
                    if route.request.url.startswith(url):
                        route.continue_()
                    else:
                        external.append(route.request.url)
                        route.abort()
                page.route("**/*", confined)
                page.goto(url)
                page.wait_for_function("typeof window.paint === 'function'")
                page.evaluate("window.studio(null)")
                frame = page.frame_locator("#host .viz-host__frame")
                cases = [
                    ("Bar chart", "Average temperature by city", 8),
                    ("Line chart", "Decode throughput by context", 12),
                    ("Scatter plot", "Context size and throughput", 12),
                    ("Histogram", "Request latency distribution", 6),
                    ("Heatmap", "Log volume by server and hour", 24),
                    ("Pie chart", "Log events by category", 5),
                    ("Donut chart", "Local storage usage", 4),
                    ("Box plot", "Latency variation by server", 3),
                ]
                for label, title, count in cases:
                    with self.subTest(label=label):
                        frame.locator("#library button").filter(has_text=label).click()
                        expect(frame.locator("#sceneTitle")).to_have_text(title)
                        expect(frame.locator(".transport")).to_be_hidden()
                        expect(frame.locator("#zoomIn")).to_be_hidden()
                        expect(frame.locator("#webgl")).to_be_hidden()
                        expect(frame.locator("#outline button")).to_have_count(count)
                        # Real canvas marks are painted, not just a successful schema parse.
                        frame.locator("#canvas").evaluate("""c => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))""")
                        self.assertGreater(frame.locator("#canvas").evaluate("""c => {
                            const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
                            let n=0;for(let i=3;i<data.length;i+=4)if(data[i]>0)n++;return n;
                        }"""), 2500)
                        frame.locator("#outline button").first.click()
                        self.assertTrue(frame.locator("#inspector .kv").count()>0)
                        if os.environ.get("MAYA_CHART_SCREENSHOTS"):
                            frame.locator("#viewport").screenshot(path=str(Path(os.environ["MAYA_CHART_SCREENSHOTS"])/(label.replace(" ","-")+".png")))
                # Statistics, strict schema validation, round-trip, actual geometry and hit testing.
                self.assertTrue(frame.locator("#studio").evaluate("""e=>{
                    const schema=MayaVizSchema,charts=MayaVizCharts;
                    const bar=schema.normalize(MayaVizExamples.bar);
                    const renderer=new MayaVizRenderer(document.createElement('div'),document.createElement('canvas'),document.createElement('canvas'));
                    renderer.w=700;renderer.h=420;renderer.canvas.width=700;renderer.canvas.height=420;
                    renderer.set(bar);renderer.draw({});
                    const marks=renderer.hits;
                    const negative=marks[0],positive=marks[1];
                    if(marks.length!==8||!(negative.item.value<0&&positive.item.value>0))return false;
                    if(Math.abs(negative.y-(positive.y+positive.h))>1.1)return false;
                    if(renderer.pick(negative.x+negative.w/2,negative.y+negative.h/2)!==negative.item)return false;
                    if(Math.abs(negative.h/positive.h-2.4/3.6)>.02)return false;
                    const bins=charts.histogram([0,1,2,3,4],2);
                    if(bins[0].count!==2||bins[1].count!==3)return false;
                    if(charts.histogram([3,3,3],4).reduce((a,b)=>a+b.count,0)!==3)return false;
                    const box=charts.boxStats([1,2,3,4,5,6,7,8,100]);
                    if(box.q1!==3||box.median!==5||box.q3!==7||box.low!==1||box.high!==8||box.outliers[0]!==100)return false;
                    const pie=schema.normalize(MayaVizExamples.donut);
                    renderer.set(pie);renderer.draw({});
                    const h=renderer.hits[0],cx=h.x+h.w/2,cy=h.y+h.h/2;
                    if(renderer.pick(cx,cy)!==null||renderer.pick(cx,cy-h.h*.42)!==h.item)return false;
                    if(Math.abs(renderer.chartModel.items.reduce((a,b)=>a+b.share,0)-1)>1e-12)return false;
                    const types=schema.chartTypes;
                    for(const type of types){
                        const n=schema.normalize(MayaVizExamples[type]);
                        if(JSON.stringify(schema.parse(JSON.stringify(n)))!==JSON.stringify(n))return false;
                    }
                    for(const bad of [
                        {...bar,labels:['only one']},{...bar,series:[{label:'bad',values:[1,2,3,'4']}]},
                        {...bar,chart:'bogus'},{...pie,series:[{label:'bad',values:[1,-1,2,3]}]},
                        {...pie,series:[{label:'zero',values:[0,0,0,0]}]},
                        {...schema.normalize(MayaVizExamples.scatter),series:[{label:'bad pair',values:[[1,2,3]]}]},
                        {...schema.normalize(MayaVizExamples.histogram),bins:2.5},
                        {...schema.normalize(MayaVizExamples.heatmap),series:[{label:'bad row',values:[5]}]},
                        {...bar,series:[{label:'over',values:[1,2,3,Infinity]}]}
                    ]){try{schema.normalize(bad);return false;}catch{}}
                    return true;
                }"""))
                frame.locator("#library button").filter(has_text="Bar chart").click()
                with page.expect_download() as dl:
                    frame.locator("#exportPng").click()
                self.assertTrue(dl.value.suggested_filename.endswith(".png"))
                with page.expect_download() as dl:
                    frame.locator("#exportJson").click()
                self.assertTrue(dl.value.suggested_filename.endswith(".json"))
                source = frame.locator("#studio").evaluate("e=>JSON.stringify(MayaVizExamples.bar)")
                page.evaluate("s=>window.paint(s)", chr(96)*3+"maya-viz"+chr(10)+source+chr(10)+chr(96)*3)
                page.locator("[data-viz-source]").click()
                inline = page.frame_locator("#answer .viz-host__frame")
                expect(inline.locator("#sceneTitle")).to_have_text("Average temperature by city")
                expect(inline.locator(".transport")).to_be_hidden()
                expect(inline.locator("#exportGif")).to_be_hidden()
                inline.locator("#fullscreenBtn").click()
                expect(inline.locator("#sourceBtn")).to_be_visible()
                inline.locator("#fullscreenBtn").click()
                expect(inline.locator("#sourceBtn")).to_be_hidden()
                # Chart can also occur in a deck, and playback controls return for a normal graph.
                page.evaluate("s=>window.studio(s)",frame.locator("#studio").evaluate("""e=>JSON.stringify({version:1,type:'presentation',title:'Mixed',scenes:[MayaVizExamples.bar,MayaVizExamples.graph]})"""))
                expect(frame.locator("#sceneTitle")).to_have_text("Average temperature by city")
                expect(frame.locator("#library button")).to_have_count(0)
                expect(frame.locator("#exampleActions")).to_be_hidden()
                expect(frame.locator("#slides")).to_be_visible()
                expect(frame.locator(".transport")).to_be_hidden()
                frame.locator("#nextSlide").click()
                expect(frame.locator(".transport")).to_be_visible()
                expect(frame.locator("#exportGif")).to_be_visible()
                self.assertEqual(external, [])
                self.assertEqual(errors, [])
            finally:
                browser.close()

    def test_schema_diagnostics_and_weight_repair(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(WEB.parent)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        url = f"http://127.0.0.1:{server.server_port}/"
        with sync_playwright() as pw:
            exe = os.environ.get("MAYA_TEST_CHROMIUM")
            browser = pw.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"], **({"executable_path": exe} if exe else {}))
            try:
                page = browser.new_page(viewport={"width": 1100, "height": 850}, reduced_motion="reduce")
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(url)
                page.wait_for_function("typeof window.paint === 'function'")
                prompt = page.evaluate("window.vizPrompt('')")
                self.assertIn("0.1–5", prompt)
                self.assertIn("max 24 chars", prompt)
                deck = {"version": 1, "type": "presentation", "title": "Multi-scene validation",
                        "scenes": [
                            {"version": 1, "type": "chart", "chart": "bar", "title": "File counts",
                             "unit": "a unit label exceeding twenty-four characters", "labels": ["A", "B"],
                             "series": [{"label": "Counts", "values": [23, 8]}]},
                            {"version": 1, "type": "chart", "chart": "scatter", "title": "Churn",
                             "series": [{"label": "Files", "values": [[23, 10000], [8, 500]]}]},
                            {"version": 1, "type": "infrastructure", "title": "Connections",
                             "layers": [{"id": "a", "label": "Authors"}, {"id": "b", "label": "Components"}],
                             "nodes": [{"id": "a", "label": "A", "layer": "a"},
                                       {"id": "b", "label": "B", "layer": "b"},
                                       {"id": "c", "label": "C", "layer": "b"}],
                             "links": [{"from": "a", "to": "b", "label": "23 file touches", "weight": 23},
                                       {"from": "a", "to": "c", "label": "8 file touches", "weight": 8}]},
                            {"version": 1, "type": "timeline", "title": "Merge times", "unit": "elapsed days",
                             "events": [{"id": "a", "label": "PR 1", "time": 0.25, "duration": 1.5}]}
                        ]}
                page.evaluate("s=>window.studio(s)", json.dumps(deck))
                frame = page.frame_locator("#host .viz-host__frame")
                expect(frame.locator("#sourceError")).to_contain_text("scenes[0].unit")
                self.assertIn("Slide 3", frame.locator("#sourceError").inner_text())
                self.assertIn("scenes[2].links[0].weight", frame.locator("#sourceError").inner_text())
                self.assertIn("scenes[2].links[1].weight", frame.locator("#sourceError").inner_text())
                expect(frame.locator("#sceneTitle")).to_have_text("Invalid scene")
                deck["scenes"][0]["unit"] = "file touches"
                frame.locator("#sourceText").fill(json.dumps(deck))
                frame.locator("#applySource").click()
                expect(frame.locator("#sceneTitle")).to_have_text("File counts")
                expect(frame.locator("#status")).to_contain_text("scaled 2 visual link weight(s)")
                # The stored source has the corrected style, but all observed values
                # and labels are exactly as before. Valid scene round trips unchanged.
                frame.locator("#sourceBtn").click()
                corrected = json.loads(frame.locator("#sourceText").input_value())
                self.assertEqual(corrected["scenes"][0], deck["scenes"][0])
                self.assertEqual(corrected["scenes"][1], deck["scenes"][1])
                self.assertEqual(corrected["scenes"][3], deck["scenes"][3])
                links = corrected["scenes"][2]["links"]
                self.assertEqual(links[0]["weight"], 5)
                self.assertAlmostEqual(links[1]["weight"], 5*8/23)
                self.assertEqual([link["label"] for link in links], ["23 file touches", "8 file touches"])
                frame.locator("#closeSource").click()
                frame.locator("#nextSlide").click()
                frame.locator("#nextSlide").click()
                expect(frame.locator("#sceneTitle")).to_have_text("Connections")
                expect(frame.locator("#exportGif")).to_be_visible()
                frame.locator("#nextSlide").click()
                expect(frame.locator("#sceneTitle")).to_have_text("Merge times")
                expect(frame.locator("#exportGif")).to_be_visible()
                self.assertTrue(frame.locator("#studio").evaluate("""(e, deck)=>{
                    const schema=MayaVizSchema,copy=()=>structuredClone(deck);
                    const getError=x=>{try{schema.parseWithRepair(JSON.stringify(x));return '';}catch(e){return e.message;}};
                    const bad=copy();bad.scenes[0].series[0].values[0]="23";
                    if(!getError(bad).includes("scenes[0].series[0].values[0]"))return false;
                    for(const weight of [0,-1,"23",null]){
                        const x=copy();x.scenes[2].links[0].weight=weight;
                        if(!getError(x).includes("scenes[2].links[0].weight"))return false;
                    }
                    const invalid=copy();invalid.scenes[2].links[0].to="missing";
                    if(!getError(invalid).includes("scenes[2].links[0]"))return false;
                    const tiny=copy();tiny.scenes[2].links[1].weight=.0001;
                    if(schema.parseWithRepair(JSON.stringify(tiny)).scene.scenes[2].links[1].weight!==.1)return false;
                    const ok=schema.parseWithRepair(JSON.stringify(deck));
                    return ok.weightRepairs===2&&schema.parseWithRepair(ok.source).weightRepairs===0;
                }""", deck))
                self.assertEqual(errors, [])
            finally:
                browser.close()

    def test_gif(self):
        try:
            from PIL import Image, ImageChops
        except ImportError:
            self.skipTest("GIF decoding test requires Pillow")
        server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(WEB.parent)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        url = f"http://127.0.0.1:{server.server_port}/"
        with sync_playwright() as pw:
            exe = os.environ.get("MAYA_TEST_CHROMIUM")
            browser = pw.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"], **({"executable_path": exe} if exe else {}))
            try:
                page = browser.new_page(viewport={"width": 1024, "height": 768}, accept_downloads=True, reduced_motion="reduce")
                errors, external = [], []
                page.on("pageerror", lambda e: errors.append(str(e)))
                def confined(route):
                    if route.request.url.startswith(url):
                        route.continue_()
                    else:
                        external.append(route.request.url)
                        route.abort()
                page.route("**/*", confined)
                page.goto(url)
                page.wait_for_function("typeof window.paint === 'function'")
                source = json.dumps({"version": 1, "type": "timeline", "title": "GIF timing",
                                     "events": [{"id": "a", "label": "Test", "time": 0, "duration": 2}]})
                page.evaluate("s=>window.paint(s)", chr(96)*3+"maya-viz"+chr(10)+source+chr(10)+chr(96)*3)
                page.locator("[data-viz-source]").click()
                frame = page.frame_locator("#answer .viz-host__frame")
                expect(frame.locator("#exportGif")).to_be_visible()
                expect(frame.locator("#play")).to_have_text("Play")
                frame.locator("#scrub").evaluate("e=>{e.value=450;e.dispatchEvent(new Event('input',{bubbles:true}));}")
                expect(frame.locator("#timeLabel")).to_have_text("0.9 s")
                for speed, expected_ms in [("2", 1000), (".5", 4000)]:
                    frame.locator("#speed").select_option(speed)
                    with page.expect_download(timeout=60000) as dl:
                        frame.locator("#exportGif").click()
                    self.assertTrue(dl.value.suggested_filename.endswith(".gif"))
                    with Image.open(dl.value.path()) as image:
                        self.assertEqual(image.format, "GIF")
                        self.assertEqual(image.info["loop"], 0)
                        self.assertLessEqual(max(image.size), 800)
                        self.assertGreater(image.n_frames, 1)
                        self.assertLessEqual(image.n_frames, 160)
                        first = image.convert("RGB")
                        total = 0
                        changed = False
                        for i in range(image.n_frames):
                            image.seek(i)
                            total += image.info["duration"]
                            changed |= ImageChops.difference(first, image.convert("RGB")).getbbox() is not None
                        self.assertTrue(changed)
                        self.assertEqual(total, expected_ms)
                    expect(frame.locator("#play")).to_have_text("Play")
                    expect(frame.locator("#timeLabel")).to_have_text("0.9 s")
                frame.locator("#fullscreenBtn").click()
                expect(frame.locator("#exportGif")).to_be_visible()
                frame.locator("#fullscreenBtn").click()
                expect(frame.locator("#exportGif")).to_be_visible()
                # 3D capture, including WebGL, works without altering the live camera.
                page.evaluate("window.studio(null)")
                frame = page.frame_locator("#host .viz-host__frame")
                frame.locator("#library button").filter(has_text="Spatial scene").click()
                # Observe the actual capture renderer, not only the timing plan.
                frame.locator("#studio").evaluate("""e=>{
                    const original=MayaVizRenderer.prototype.exportRenderer;
                    MayaVizRenderer.prototype.exportRenderer=function(...args){
                        const copy=original.apply(this,args);
                        const record=window.orbitCapture={start:copy.az,liveStart:this.az,frames:[]};
                        const draw=copy.draw.bind(copy),dispose=copy.disposeExport.bind(copy);
                        copy.draw=state=>{record.frames.push([copy.az,state.elapsed]);return draw(state);};
                        copy.disposeExport=()=>{record.liveEnd=this.az;dispose();};
                        return copy;
                    };
                }""")
                frame.locator("#orbit").click()
                frame.locator("#speed").select_option("4")
                with page.expect_download(timeout=120000) as dl:
                    frame.locator("#exportGif").click()
                with Image.open(dl.value.path()) as image:
                    self.assertEqual(image.n_frames, 160)
                    first = image.convert("RGB")
                    image.seek(80)
                    self.assertIsNotNone(ImageChops.difference(first, image.convert("RGB")).getbbox())
                    total = 0
                    for i in range(image.n_frames):
                        image.seek(i)
                        total += image.info["duration"]
                    self.assertEqual(total, 16000)
                expect(frame.locator("#exportGif")).to_have_text("GIF")
                record = frame.locator("#studio").evaluate("e=>window.orbitCapture")
                self.assertEqual(len(record["frames"]), 160)
                self.assertAlmostEqual(record["start"], record["liveStart"])
                self.assertAlmostEqual(record["liveStart"], record["liveEnd"])
                for i, (azimuth, elapsed) in enumerate(record["frames"]):
                    self.assertAlmostEqual(azimuth - record["start"], 2 * math.pi * i / 160)
                    self.assertAlmostEqual(elapsed, (i / 10 * 4) % 16)
                expect(frame.locator("#status")).to_contain_text("360° orbit")
                expect(frame.locator("#play")).to_have_text("Play")
                expect(frame.locator("#orbit")).to_have_attribute("aria-pressed", "true")
                # Export is cancellable, and static charts never offer GIF.
                frame.locator("#speed").select_option(".25")
                frame.locator("#exportGif").click()
                expect(frame.locator("#exportGif")).to_have_text("Cancel GIF")
                frame.locator("#exportGif").click()
                expect(frame.locator("#exportGif")).to_have_text("GIF")
                expect(frame.locator("#status")).to_have_text("GIF export cancelled")
                frame.locator("#library button").filter(has_text="Bar chart").click()
                expect(frame.locator("#exportGif")).to_be_hidden()
                expect(frame.locator("#exportPng")).to_be_visible()
                self.assertEqual(external, [])
                self.assertEqual(errors, [])
            finally:
                browser.close()

    def test_preferences(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(WEB.parent)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        url = f"http://127.0.0.1:{server.server_port}/"
        with sync_playwright() as pw:
            exe = os.environ.get("MAYA_TEST_CHROMIUM")
            browser = pw.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"], **({"executable_path": exe} if exe else {}))
            try:
                page = browser.new_page(viewport={"width": 1512, "height": 970}, reduced_motion="no-preference")
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(url)
                page.wait_for_function("typeof window.paint === 'function'")
                page.evaluate("""async()=>{
                    const {html,render}=await import('./web/preact.js');
                    const {SettingsDialog}=await import('./web/settings.js');
                    const {S,useStore}=await import('./web/state.js');
                    const {DialogHost}=await import('./web/ui.js');
                    const {apiMessages,newChatObj}=await import('./web/chats.js');
                    window.requestMessages=system=>apiMessages({system,messages:[]});
                    const root=document.createElement('div');document.body.append(root);
                    S.settings='general';S.current=newChatObj();
                    window.vizState=()=>({draft:S.draft,view:S.view,busy:!!S.busy,messages:S.current.messages.length});
                    window.prepareDraft=()=>{S.draft='Existing draft';S.view='monitor';};
                    function App(){useStore();return html`<div>${S.settings?html`<${SettingsDialog}/>`:null}<${DialogHost}/></div>`;}
                    render(html`<${App}/>`,root);
                }""")
                enabled = page.get_by_role("switch", name="Enable visualizations")
                auto = page.get_by_role("switch", name="Render automatically")
                play = page.get_by_role("switch", name="Play animations automatically")
                expect(enabled).to_have_attribute("aria-checked", "true")
                expect(auto).to_have_attribute("aria-checked", "false")
                expect(play).to_have_attribute("aria-checked", "false")
                enabled.click()
                expect(enabled).to_have_attribute("aria-checked", "false")
                expect(auto).to_be_disabled()
                expect(play).to_be_disabled()
                self.assertEqual(page.evaluate("window.requestMessages('')"), [])
                self.assertEqual(page.evaluate("window.requestMessages('Keep this')"), [{"role":"system","content":"Keep this"}])
                enabled.click()
                auto.click()
                play.click()
                expect(auto).to_have_attribute("aria-checked", "true")
                expect(play).to_have_attribute("aria-checked", "true")
                page.context.grant_permissions(["clipboard-read","clipboard-write"],origin=url.rstrip("/"))
                page.get_by_role("button", name="Open examples").click()
                expect(page.get_by_role("dialog",name="Viz Examples")).to_be_visible()
                studio = page.frame_locator(".dialog .viz-host__frame")
                expect(studio.locator("#play")).to_have_text("Pause")
                expect(studio.locator("#workspaceName")).to_have_text("Viz Examples")
                expect(studio.locator("#exampleActions")).to_be_visible()
                expect(studio.locator(".top-actions #copyExamplePrompt")).to_be_visible()
                expect(studio.locator(".top-actions #useExamplePrompt")).to_be_visible()
                expect(studio.locator(".left #exampleActions")).to_have_count(0)
                expect(studio.locator("#library")).to_be_visible()
                # Each actual example exposes a corresponding small prompt. Clipboard
                # operations originate in the parent, not in the opaque scene frame.
                for label, keyword in [
                    ("Flow graph","retrieval-augmented"),
                    ("Spatial scene","GPU workers"),
                    ("Vector space","four coordinates"),
                    ("Timeline","Ansible deployment"),
                    ("Infrastructure","Qdrant"),
                    ("LLM inference","LM-head calculation"),
                    ("Presentation","five-slide"),
                    ("Bar chart","grouped bar chart"),
                    ("Line chart","context sizes"),
                    ("Scatter plot","scatter plot"),
                    ("Histogram","raw latency samples"),
                    ("Heatmap","matrix of actual sample counts"),
                    ("Pie chart","pie chart"),
                    ("Donut chart","donut chart"),
                    ("Box plot","box plot"),
                ]:
                    studio.locator("#library button").filter(has_text=label).click()
                    studio.locator("#copyExamplePrompt").click()
                    expect(studio.locator("#status")).to_have_text("Example prompt copied")
                    # Focus the host before reading its clipboard (Chromium permission).
                    page.locator(".dialog__close").focus()
                    copied=page.evaluate("navigator.clipboard.readText()")
                    self.assertIn(keyword,copied)
                    self.assertIn("maya-viz",copied)
                self.assertEqual(page.evaluate("window.vizState().messages"),0)
                # A forged or unknown example key must not change the draft.
                studio.locator("#copyExamplePrompt").evaluate("""e=>parent.postMessage({type:'maya-viz-example-prompt',key:'__proto__',action:'use'},'*')""")
                page.wait_for_timeout(100)
                expect(page.get_by_role("dialog",name="Viz Examples")).to_be_visible()
                self.assertEqual(page.evaluate("window.vizState().draft"),"")
                page.evaluate("window.prepareDraft()")
                studio.locator("#library button").filter(has_text="Timeline").click()
                studio.locator("#useExamplePrompt").click()
                expect(page.get_by_role("dialog",name="Viz Examples")).to_be_hidden()
                state=page.evaluate("window.vizState()")
                self.assertTrue(state["draft"].startswith("Existing draft\n\nCreate a timeline"))
                self.assertIn("Ansible deployment",state["draft"])
                self.assertEqual(state["view"],"chat")
                self.assertFalse(state["busy"])
                self.assertEqual(state["messages"],0)
                self.assertIn("maya-viz",page.evaluate("window.requestMessages('')[0].content"))
                self.assertEqual(errors,[])
                page.reload()
                page.wait_for_function("typeof window.paint === 'function'")
                scene = {"version":1,"type":"graph","title":"Auto preferences","nodes":[{"id":"a","label":"A"}]}
                fence = chr(96)*3
                page.evaluate("s=>window.paint(s)",f"{fence}maya-viz\n{json.dumps(scene)}\n{fence}")
                inline = page.frame_locator("#answer iframe")
                expect(inline.locator("#sceneTitle")).to_have_text("Auto preferences")
                expect(inline.locator("#play")).to_have_text("Pause")
                self.assertEqual(page.locator("[data-viz-open]").count(), 0)
            finally:
                browser.close()
