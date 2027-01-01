"""Optional local, GPU-free browser tests for the Maya Visualization Studio.

Run: python -m unittest serve.test_visualization_browser
Set MAYA_TEST_CHROMIUM to an existing Chromium executable if desired.
"""
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import threading
import unittest

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

WEB = Path(__file__).resolve().parent / "web"
HARNESS = """<!doctype html><html data-theme="dark"><meta charset="utf-8">
<link rel="stylesheet" href="web/tokens.css"><link rel="stylesheet" href="web/components.css">
<style>body{margin:0}#answer{max-width:768px;margin:auto}#host{height:90vh}.viz-host{height:100%}</style>
<div id="answer"></div><div id="host"></div><script type="module">
import {markdown, patchHtml, onCodeClick} from "./web/md.js";
import {createVisualizationFrame} from "./web/viz.js";
import {S} from "./web/state.js";
import {visualizationSystem} from "./web/viz-prompt.js";
window.vizPrompt = visualizationSystem;
const answer=document.querySelector("#answer"), host=document.querySelector("#host");
window.paint=text=>patchHtml(answer,markdown(text));
answer.addEventListener("click",e=>{onCodeClick(e);if(e.target.closest("[data-viz-open]")&&S.dialog?.node)host.replaceChildren(S.dialog.node);});
window.studio=source=>host.replaceChildren(createVisualizationFrame(source).node);
</script></html>"""

class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/":
            body = HARNESS.encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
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
                page.evaluate("s => window.paint('```maya-viz\\n'+s+'\\n```')", source)
                self.assertEqual(page.locator("[data-viz-open]").count(), 1)
                self.assertEqual(page.locator("[data-mermaid-action]").count(), 0)
                inline = page.frame_locator("#answer .viz-host__frame")
                inline.locator("#sceneTitle").get_by_text("Imported graph").wait_for()
                self.assertTrue(inline.locator("#studio").evaluate("e=>e.classList.contains('embedded')"))
                self.assertTrue(inline.locator("#fullscreenBtn").is_visible())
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
                page.evaluate("document.activeElement.blur(); document.querySelector('#host').style.height='2000px'")
                page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
                page.wait_for_function("document.querySelector('[data-viz-slot]').getBoundingClientRect().bottom < -160")
                page.locator("#answer iframe").wait_for(state="detached")
                page.evaluate("document.querySelector('#host').style.height=''; window.scrollTo(0,0)")
                inline.locator("#sceneTitle").get_by_text("Imported graph").wait_for()
                self.assertIn("Existing instructions", page.evaluate("window.vizPrompt('Existing instructions')"))
                self.assertIn("maya-viz", page.evaluate("window.vizPrompt('')"))
                if os.environ.get("MAYA_INLINE_SCREENSHOT"):
                    page.screenshot(path=os.environ["MAYA_INLINE_SCREENSHOT"])
                page.locator("[data-viz-open]").click()
                frame = page.frame_locator("#host .viz-host__frame")
                frame.locator("#sceneTitle").get_by_text("Imported graph").wait_for()
                self.assertEqual(frame.locator(".top").evaluate("e=>getComputedStyle(e).backgroundColor"), "rgb(34, 34, 39)")
                self.assertEqual(frame.locator(".left").evaluate("e=>getComputedStyle(e).backgroundColor"), "rgb(34, 34, 39)")
                self.assertEqual(page.locator("#host .viz-host__frame").get_attribute("sandbox"), "allow-scripts allow-downloads")
                self.assertEqual(frame.locator("#outline script").count(), 0)
                frame.locator(".outline-item").first.click()
                self.assertIn("<script>", frame.locator("#inspector h3").inner_text())
                # Invalid model-generated JSON must not silently display a built-in example.
                page.evaluate("window.paint('```maya-viz\\n{bad}\\n```')")
                inline.locator("#sourceError").get_by_text("Invalid JSON", exact=False).wait_for()
                self.assertEqual(inline.locator("#sceneTitle").inner_text(), "Invalid scene")
                page.evaluate("window.paint('No visualization')")
                self.assertEqual(page.locator("#answer iframe").count(), 0)
                # Every renderer loads, with real 4D rotation and nearest-neighbor inspection.
                for name, title in [
                    ("Flow graph", "Knowledge retrieval pipeline"),
                    ("Spatial scene", "Distributed compute fabric"),
                    ("Vector space", "Semantic vector space"),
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
                # Dense infrastructure similar in size to a real chat-generated scene.
                dense = {
                    "version": 1, "type": "infrastructure", "title": "Dense infrastructure",
                    "layers": [{"id": f"l{i}", "label": f"Layer {i+1}"} for i in range(6)],
                    "nodes": [{"id": f"n{i}", "label": f"Service component {i+1:02}", "kind": "Worker",
                               "layer": f"l{layer}"} for i, layer in enumerate(
                                   [0]*4+[1]*3+[2]*6+[3]*10+[4]*4+[5]*2)],
                    "links": [{"from": f"n{i}", "to": f"n{i+1}"} for i in range(28)],
                }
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
