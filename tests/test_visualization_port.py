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
