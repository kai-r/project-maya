# SPDX-License-Identifier: MIT
# Spec: docs/maya-core/spec/web-ui.md
"""Dependency-free v2 integration checks for the native visualization assets."""
import ast
import hashlib
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "maya_app" / "web"


class VisualizationPort(unittest.TestCase):
    def test_asset_inventory_and_vendor(self):
        tree = ast.parse((ROOT / "maya_app/resources/__init__.py").read_text(encoding="utf-8"))
        inventory = next(ast.literal_eval(n.value) for n in tree.body
                         if isinstance(n, ast.AnnAssign)
                         and getattr(n.target, "id", "") == "REQUIRED_WEB_RESOURCES")
        expected = {p.name for p in WEB.glob("viz*") if p.suffix in (".js", ".css")}
        expected.update(("three-vendor.min.js", "LICENSE.three.txt"))
        self.assertEqual(len(inventory), len(set(inventory)))
        self.assertTrue(expected.issubset(inventory), expected.difference(inventory))
        for name in expected:
            self.assertGreater((WEB / name).stat().st_size, 0)
        self.assertEqual(
            hashlib.sha256((WEB / "three-vendor.min.js").read_bytes()).hexdigest(),
            "173af852cdacc279928e7290bbe9cd43e99c3932265a5176aa6e89a374578a11",
        )

    @unittest.skipUnless(shutil.which("node"), "Node is required for web module checks")
    def test_chat_and_context_integration(self):
        checks = r"""
import assert from "node:assert/strict";
import {apiMessages, estimateTokens} from "./chats.js";
import {setVizPreference} from "./viz-preferences.js";
import {renderMarkdownHtml as render} from "./md.js";
const chat={system:"Keep my instructions",messages:[{role:"user",text:"Plot this"}]};
const fence="```maya-viz\n{}\n";
setVizPreference("enabled",false);
const original=apiMessages(chat);
assert.equal(original[0].content,chat.system);
assert.ok(!render(fence+"```").includes("data-viz-source"));
const base=estimateTokens(chat.messages,chat);
setVizPreference("enabled",true);
const augmented=apiMessages(chat);
assert.ok(augmented[0].content.startsWith(chat.system+"\n\n"));
assert.ok(augmented[0].content.includes("maya-viz"));
assert.deepEqual(augmented.slice(1),original.slice(1));
assert.equal(chat.system,"Keep my instructions");
assert.ok(estimateTokens(chat.messages,chat)>base);
assert.ok(!render(fence).includes("data-viz-source"));
assert.ok(render(fence+"```").includes("data-viz-source"));
const scene=JSON.stringify({type:"graph",title:"Network",nodes:[{id:"a",label:"Server"}],links:[]});
setVizPreference("autoRender",true);
const recovered=render("```json\n"+scene+"\n```");
assert.ok(recovered.includes("data-viz-source"));
assert.ok(recovered.includes('data-lang="json"'));
assert.ok(recovered.includes('data-viz-auto="false"'));
assert.ok(!render("```json\n"+scene).includes("data-viz-source"));
assert.ok(!render("```json\n{\"type\":\"chart\",\"title\":\"config\"}\n```").includes("data-viz-source"));
assert.ok(!render("```python\n"+scene+"\n```").includes("data-viz-source"));
setVizPreference("enabled",false);
assert.ok(!render("```json\n"+scene+"\n```").includes("data-viz-source"));
setVizPreference("enabled",true);
const attachment=render("```my notes.py\nprint('<img>')\n```");
assert.ok(attachment.includes("my notes.py"));
assert.ok(attachment.includes("&lt;img&gt;"));
assert.ok(!attachment.includes("<img>"));
await import("./settings.js");
await import("./chat-view.js");
"""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "package.json").write_text('{"type":"module"}', encoding="utf-8")
            for p in WEB.glob("*.js"):
                shutil.copyfile(p, root / p.name)
            result = subprocess.run(["node", "--input-type=module"], input=checks, cwd=root,
                                    text=True, capture_output=True, timeout=15)
            self.assertEqual(result.returncode, 0, result.stderr)

    def test_terminal_dashboard_uses_existing_runtime_and_stops_cleanly(self):
        # Execute the real serve command and argument parser, with a fake
        # engine, controller and terminal. No native GPU or Textual required.
        import argparse
        import os
        import signal
        import sys
        import threading
        from types import ModuleType, SimpleNamespace
        from unittest.mock import Mock, patch
        tree = ast.parse((ROOT / "maya_app/cli.py").read_text(encoding="utf-8"))
        names = {"_build_serve_arg_parser", "_cmd_serve"}
        selected = ast.Module(body=[n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in names], type_ignores=[])
        host = ["127.0.0.1"]
        opts = lambda: {"model_path": "model.fitq", "model": "qwen4moe", "host": host[0], "port": 8081, "ctx_max": 16384}
        engine, server, ui = Mock(), Mock(), Mock()
        engine.is_running = True
        server.start_background.return_value = ("127.0.0.1", 8081)
        server.web_dir = WEB
        server.engine = engine
        ui.stopped = threading.Event()
        ui.server_log = ["startup"]
        events = []
        def put(event):
            events.append(event)
            if event[0] == "serve":
                ui.stopped.set()
        ui.events.put.side_effect = put
        def run(body, version, log_path, me, steps):
            self.assertFalse(steps)
            return body(ui)
        factory = Mock(return_value=(server, engine, SimpleNamespace(max_context=16384, parallel=1), None))
        namespace = dict(
            __package__="maya_app", argparse=argparse, os=os, sys=sys, signal=signal, Path=Path,
            maya_paths=SimpleNamespace(),
            _load_registry_safe=lambda root: (None, None),
            extract_mcp_config_arg=lambda args: (None, args),
            config_store=SimpleNamespace(MCPConfigError=ValueError, ConfigStoreError=ValueError,
                                         merge_mcp_configs=lambda a,b: None),
            _strip_global_options=lambda args: ({}, args),
            cli_aliases=SimpleNamespace(translate_cli_args=lambda *a, **k: SimpleNamespace(
                options=opts(), passthrough=[], warnings=[])),
            _reject_unknown_options=lambda args: None,
            find_maya_core_binary=lambda **kw: Path("maya-core"),
            install=SimpleNamespace(repo_identity=SimpleNamespace(guard_isolated_dev_root=lambda **kw: None),
                                    InstallManager=lambda *a, **kw: SimpleNamespace(get_active_release=lambda: {})),
            create_unified_runtime_server=factory,
            _current_app_version=lambda: "2.0.3",
            _sleep_tick=Mock(side_effect=KeyboardInterrupt),
            serve=SimpleNamespace(EngineError=RuntimeError),
        )
        # Avoid requiring the rest of the application just to resolve type annotations.
        exec("from __future__ import annotations\n", namespace)
        import __future__
        exec(compile(selected, "serve-fixture", "exec", flags=__future__.annotations.compiler_flag), namespace)
        maya = ModuleType("maya_app")
        tui = ModuleType("maya_app.tui")
        setup = ModuleType("maya_app.tui_setup")
        setup.interactive = lambda: True
        app = ModuleType("maya_app.tui.app")
        app.run = Mock(side_effect=run)
        dash = ModuleType("maya_app.tui.dash")
        dash.MetricsReader = Mock(return_value="reader")
        maya.tui_setup = setup
        with tempfile.TemporaryDirectory() as tmp, patch.dict(sys.modules, {
            "maya_app": maya, "maya_app.tui": tui, "maya_app.tui_setup": setup,
            "maya_app.tui.app": app, "maya_app.tui.dash": dash,
        }):
            paths = SimpleNamespace(data_dir=Path(tmp), settings_file=Path(tmp)/"settings.json")
            cmd = namespace["_cmd_serve"]
            self.assertEqual(cmd(["--dashboard", "--allow-dev-binary"], repo_root=ROOT, paths=paths, env={}), 0)
            app.run.assert_called_once()
            self.assertIs(factory.call_args.kwargs["terminal"], ui)
            self.assertFalse(factory.call_args.kwargs["production"])
            self.assertEqual(events[0][0], "serve")
            self.assertEqual(events[0][1]["context"], 16384)
            self.assertEqual(events[0][1]["dashboard"], "http://127.0.0.1:8081/")
            self.assertIn(("live", "startup"), events)
            server.stop.assert_called_once()
            engine.close.assert_called_once()
            self.assertFalse(namespace["_build_serve_arg_parser"]().parse_args([]).dashboard)
            # Plain or LAN serving never starts an interactive dashboard.
            for args, address in [([], "127.0.0.1"), (["--dashboard"], "0.0.0.0")]:
                host[0] = address
                self.assertEqual(cmd(args, repo_root=ROOT, paths=paths, env={}), 0)
                self.assertIsNone(factory.call_args.kwargs["terminal"])
            app.run.assert_called_once()
