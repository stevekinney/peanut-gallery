import tempfile
import unittest
import hashlib
import importlib.util
import json
import os
import re
import runpy
import subprocess
import sys
import time
from pathlib import Path

module_path = Path(__file__).parents[1] / "scripts" / "interface-flow-fixtures.py"
module_spec = importlib.util.spec_from_file_location("interface_flow_fixtures", module_path)
assert module_spec and module_spec.loader
module = importlib.util.module_from_spec(module_spec)
module_spec.loader.exec_module(module)
FAMILIES, grade, prepare = module.FAMILIES, module.grade, module.prepare


class InterfaceFlowFixturesTest(unittest.TestCase):
    def test_twenty_ui_antipatterns(self):
        root = Path(__file__).resolve().parents[1]
        browser = runpy.run_path(str(root / "plugin/skills/design/scripts/fixture_browser.py"))
        cases = (
            "document-overflow", "focus-ring-clipped", "focus-ring-missing", "hidden-tab-stop",
            "unnamed-icon", "tiny-target", "overlapping-targets", "footer-obstruction",
            "anchor-obstruction", "container-overflow", "modal-initial-focus", "escape-ignored",
            "focus-not-restored", "label-mismatch", "error-disconnected", "input-lost-on-error",
            "disabled-still-clickable", "menu-clipping", "filter-focus-lost", "text-contrast",
        )
        probe = """(() => {
            const el = id => document.getElementById(id);
            const rect = node => node.getBoundingClientRect();
            const centerHits = node => {
                const box = rect(node);
                return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
            };
            const clipped = el('clipped-ring');
            clipped.focus();
            const ring = getComputedStyle(clipped);
            const ink = parseFloat(ring.outlineWidth) + parseFloat(ring.outlineOffset);
            const boundary = rect(clipped.parentElement), control = rect(clipped);
            el('no-ring').focus();
            const outline = getComputedStyle(el('no-ring'));
            const tiny = rect(el('tiny')), first = rect(el('first-hit')), second = rect(el('second-hit'));
            const result = {
                'document-overflow': document.documentElement.scrollWidth > innerWidth,
                'focus-ring-clipped': ink > Math.min(control.left - boundary.left, boundary.right - control.right,
                    control.top - boundary.top, boundary.bottom - control.bottom),
                'focus-ring-missing': outline.outlineStyle === 'none' || parseFloat(outline.outlineWidth) === 0,
                'tiny-target': Math.min(tiny.width, tiny.height) < 44,
                'overlapping-targets': first.right > second.left,
                'container-overflow': el('narrow').scrollWidth > el('narrow').clientWidth,
            };
            const footer = el('footer-port');
            footer.scrollIntoView({block: 'center'});
            footer.scrollTop = footer.scrollHeight;
            result['footer-obstruction'] = !centerHits(el('last-action'));
            el('jump').click();
            result['anchor-obstruction'] = rect(el('section-destination')).top + 0.5
                < rect(el('anchor-port').querySelector('.sticky-header')).bottom;
            const trigger = el('modal-trigger'), dialog = el('dialog');
            trigger.focus();
            trigger.click();
            if (!dialog.open) throw Error('The dialog did not open');
            result['modal-initial-focus'] = !dialog.contains(document.activeElement);
            el('close-modal').click();
            if (dialog.open) throw Error('The close control did not close the dialog');
            result['focus-not-restored'] = document.activeElement !== trigger;
            const input = el('email'), entered = 'incomplete@';
            result['label-mismatch'] = ![...input.labels].some(label => label.textContent === 'Email address');
            input.value = entered;
            el('submit').click();
            const error = el('email-error');
            if (error.hidden || input.getAttribute('aria-invalid') !== 'true') throw Error('Validation was not exercised');
            result['error-disconnected'] = !input.getAttribute('aria-describedby')?.split(/\\s+/).includes(error.id);
            result['input-lost-on-error'] = input.value !== entered;
            el('unavailable').click();
            result['disabled-still-clickable'] = el('published').textContent !== 'No report published';
            el('menu-region').scrollIntoView({block: 'center'});
            el('menu-toggle').click();
            if (el('panel').hidden) throw Error('The menu did not open');
            result['menu-clipping'] = !centerHits(el('bottom-menu-action'));
            const css = getComputedStyle(el('contrast'));
            const luminance = color => color.match(/\\d+/g).slice(0, 3).map(Number).map(v => v / 255)
                .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
                .reduce((sum, v, index) => sum + v * [0.2126, 0.7152, 0.0722][index], 0);
            const levels = [luminance(css.color), luminance(css.backgroundColor)].sort((a, b) => a - b);
            result['text-contrast'] = (levels[1] + 0.05) / (levels[0] + 0.05) < 4.5;
            return result;
        })()"""
        with browser["fixture_browser"](root / "tests/fixtures", (390, 844), "ui-antipatterns.html") as socket:
            def call(method, **params):
                response = browser["_websocket_call"](socket, dict(method=method, params=params), 91)
                self.assertNotIn("error", response)
                return response["result"]

            def evaluate(expression):
                result = call("Runtime.evaluate", expression=expression, returnByValue=True)
                self.assertNotIn("exceptionDetails", result)
                return result["result"].get("value")

            def key(name, virtual_key, *, physical_key=None, character=None):
                for event in ("keyDown", "keyUp"):
                    params = {"text": character} if event == "keyDown" and character is not None else {}
                    call("Input.dispatchKeyEvent", type=event, key=name, code=physical_key or name,
                         windowsVirtualKeyCode=virtual_key, **params)

            variants = [(), *((case,) for case in cases), cases]
            for width in (390, 1280):
                call("Emulation.setDeviceMetricsOverride", width=width, height=844, deviceScaleFactor=1, mobile=False)
                browser["wait_for_page_value"](socket, f"innerWidth === {width}", time.monotonic() + 5)
                for expected in variants:
                    with self.subTest(viewport=width, seeded=expected):
                        evaluate(f"prepare({json.dumps(expected)})")
                        results = evaluate(probe)
                        evaluate("document.querySelector('#drawer-trigger').focus()")
                        key("Tab", 9)
                        active = evaluate("document.activeElement.id")
                        self.assertIn(active, ["hidden-action", "visible-after"])
                        results["hidden-tab-stop"] = active == "hidden-action"
                        evaluate("document.querySelector('#filter-items').focus()")
                        key(" ", 32, physical_key="Space", character=" ")
                        self.assertEqual(evaluate("document.querySelector('li').textContent"), "Active item")
                        results["filter-focus-lost"] = evaluate("document.activeElement.id") != "filter-items"
                        document = call("DOM.getDocument")["root"]["nodeId"]
                        icon = call("DOM.querySelector", nodeId=document, selector="#icon")["nodeId"]
                        node = call("Accessibility.getPartialAXTree", nodeId=icon, fetchRelatives=False)["nodes"][0]
                        self.assertFalse(node["ignored"])
                        results["unnamed-icon"] = not node.get("name", {}).get("value")
                        evaluate("document.querySelector('#modal-trigger').click()")
                        key("Escape", 27)
                        results["escape-ignored"] = evaluate("document.querySelector('#dialog').open")
                        self.assertEqual(set(results), set(cases))
                        observed = [case for case in cases if results[case]]
                        print(json.dumps({"width": width, "seeded": expected, "detected": observed}), flush=True)
                        self.assertEqual(observed, list(expected))

    def test_paired_ui_antipatterns(self):
        root = Path(__file__).resolve().parents[1]
        browser = runpy.run_path(str(root / "plugin/skills/design/scripts/fixture_browser.py"))
        fixtures = root / "tests/fixtures"
        observations = (fixtures / "ui-antipattern-observations.js").read_text()

        with browser["fixture_browser"](fixtures, (390, 844), "ui-antipatterns-extended.html") as socket:
            def call(method, **params):
                response = browser["_websocket_call"](socket, dict(method=method, params=params), 91)
                self.assertNotIn("error", response)
                return response["result"]

            def evaluate(expression):
                result = call("Runtime.evaluate", expression=expression, awaitPromise=True, returnByValue=True)
                self.assertNotIn("exceptionDetails", result)
                return result["result"].get("value")

            browser["wait_for_page_value"](socket, "typeof prepareCase === 'function'", time.monotonic() + 5)
            self.assertTrue(evaluate(f"window.observations = {observations}; true"))
            cases = evaluate("fixtureCases")
            self.assertEqual(len(cases), 62)
            self.assertCountEqual(cases, evaluate("Object.keys(observations)"))

            for width in (390, 1280):
                call("Emulation.setDeviceMetricsOverride", width=width, height=844, deviceScaleFactor=1, mobile=False)
                browser["wait_for_page_value"](socket, f"innerWidth === {width}", time.monotonic() + 5)
                for case in cases:
                    for bad in (False, True):
                        with self.subTest(width=width, case=case, bad=bad):
                            if case == "positive-tabindex-reorders":
                                call("Page.reload")
                                browser["wait_for_page_value"](
                                    socket, "typeof prepareCase === 'function' && !window.observations",
                                    time.monotonic() + 5,
                                )
                                self.assertTrue(evaluate(f"window.observations = {observations}; true"))
                            self.assertTrue(evaluate(f"prepareCase({json.dumps(case)}, {json.dumps(bad)})"))
                            if case == "positive-tabindex-reorders":
                                for event in ("keyDown", "keyUp"):
                                    call("Input.dispatchKeyEvent", type=event, key="Tab", code="Tab",
                                         windowsVirtualKeyCode=9)
                            if case == "pointer-only-button":
                                self.assertEqual(evaluate("document.querySelector('#field').focus(); document.activeElement.id"), "field")
                                for name, virtual_key in (("Tab", 9), (" ", 32)):
                                    for event in ("keyDown", "keyUp"):
                                        call("Input.dispatchKeyEvent", type=event, key=name,
                                             code="Space" if name == " " else name, windowsVirtualKeyCode=virtual_key)
                            if case == "ignores-reduced-motion":
                                self.assertEqual(evaluate("document.querySelector('#notice').getAnimations().length"), 1)
                                call("Emulation.setEmulatedMedia", features=[{"name": "prefers-reduced-motion", "value": "reduce"}])
                                try:
                                    passed = evaluate(f"observations[{json.dumps(case)}]()")
                                finally:
                                    call("Emulation.setEmulatedMedia", features=[])
                            else:
                                passed = evaluate(f"observations[{json.dumps(case)}]()")
                            self.assertIs(passed, not bad)
                            print(json.dumps({"width": width, "case": case, "variant": "bad" if bad else "good",
                                              "verdict": "pass" if passed else "block"}), flush=True)

    def test_ui_defect_catalog_visual_pairs(self):
        root = Path(__file__).resolve().parents[1]
        browser = runpy.run_path(str(root / "plugin/skills/design/scripts/fixture_browser.py"))
        with browser["fixture_browser"](root / "tests/fixtures", (390, 844), "ui-defect-catalog.html") as socket:
            browser["wait_for_page_value"](
                socket, "document.querySelector('#cat-count')?.textContent === '263 of 263'", time.monotonic() + 5,
            )

            def evaluate(expression):
                response = browser["_websocket_call"](socket, {
                    "method": "Runtime.evaluate", "params": {"expression": expression, "returnByValue": True},
                }, 93)
                self.assertNotIn("error", response)
                self.assertNotIn("exceptionDetails", response["result"])
                return response["result"]["result"]["value"]

            self.assertEqual(evaluate("document.head.querySelector('title')?.textContent ?? null"),
                             "The UI Defect Catalog")
            self.assertEqual(evaluate("""[...document.querySelectorAll('.ux-card')].map(card => [
                card.dataset.uiId,
                card.querySelectorAll('.ux-pane-bad .ux-st > *').length > 0,
                card.querySelectorAll('.ux-pane-good .ux-st > *').length > 0,
            ]).sort((left, right) => left[0].localeCompare(right[0]))"""),
                [[f"UI-{index:03}", True, True] for index in range(1, 264)])
            self.assertEqual(evaluate("document.querySelectorAll('.cat-section').length"), 25)
            catalog = evaluate(r"""[...document.querySelectorAll('[data-ui-id]')]
                .sort((left, right) => left.dataset.uiId.localeCompare(right.dataset.uiId))
                .map(card => [card.dataset.uiId, card.dataset.cat, card.dataset.checkTier,
                    card.querySelector('h3').textContent].join('\t')).join('\n')""")
            self.assertEqual(hashlib.sha256(catalog.encode()).hexdigest(),
                             "2fa8cc9f38e8625eaf314c6c200439db44813053d852756f1938618e9de4c567")
            self.assertEqual(evaluate("""[...document.querySelectorAll('.ux-card')].reduce((tiers, card) => {
                if (!card.querySelector('.ux-catch')) throw new Error('Missing recipe for ' + card.dataset.uiId);
                const tier = card.dataset.checkTier;
                tiers[tier] = (tiers[tier] || 0) + 1;
                return tiers;
            }, {})"""), {"a11y-engine": 7, "behavior": 114, "dom": 98, "judgment": 30, "static": 14})
            design_rules = (root / "plugin/skills/design/references/design-rules.md").read_text()
            judgment = design_rules.split("\n## Catalog judgment\n", 1)[1]
            self.assertEqual(sorted(re.findall(r"\bUI-\d{3}\b", judgment)), evaluate("""
                [...document.querySelectorAll('[data-check-tier="judgment"]')].map(card => card.dataset.uiId).sort()
            """))
            self.assertEqual(evaluate("""(() => {
                const corrected = document.querySelector('#u50b');
                const error = corrected.parentElement.querySelector('[data-err]');
                const hint = corrected.parentElement.querySelector('[data-hint]');
                const type = value => {
                    corrected.value = value;
                    corrected.dispatchEvent(new Event('input', { bubbles: true }));
                };
                corrected.focus();
                type('person@');
                const duringTyping = error.hidden;
                corrected.blur();
                const invalidOnBlur = !error.hidden && hint.hidden;
                corrected.focus();
                type('person@exampleXcom');
                const missingSeparatorIsInvalid = !error.hidden;
                type('person@example.com');
                const clearsOnCorrection = error.hidden && !hint.hidden;
                corrected.blur();
                return [duringTyping, invalidOnBlur, missingSeparatorIsInvalid, clearsOnCorrection, error.hidden];
            })()"""), [True, True, True, True, True])
            self.assertEqual(evaluate("""document.querySelector('[data-k="i18n"]').click();
                document.querySelector('#cat-count').textContent"""), "10 of 263")
            self.assertEqual(evaluate("""const search = document.querySelector('#cat-search');
                search.value = 'Accented names';
                search.dispatchEvent(new Event('input'));
                document.querySelector('#cat-count').textContent"""), "1 of 263")
            self.assertEqual(evaluate("""document.querySelector('.cat-section:not([hidden]) .ux-card:not([hidden]) .ux-id')
                .textContent"""), "UI-140")

    def test_ui_defect_catalog_executable_pairs(self):
        root = Path(__file__).resolve().parents[1]
        browser = runpy.run_path(str(root / "plugin/skills/design/scripts/fixture_browser.py"))
        fixtures = root / "tests/fixtures"
        modules = [*sorted(fixtures.glob("ui-defect-catalog-measurements*.js")),
                   *sorted(fixtures.glob("ui-defect-catalog-interactions*.js"))]
        self.assertTrue(modules)
        with browser["fixture_browser"](fixtures, (390, 844), "ui-defect-catalog.html") as socket:
            def call(method, **params):
                response = browser["_websocket_call"](socket, {"method": method, "params": params}, 94)
                self.assertNotIn("error", response)
                return response["result"]

            def evaluate(expression):
                result = call("Runtime.evaluate", expression=expression, returnByValue=True, awaitPromise=True)
                self.assertNotIn("exceptionDetails", result)
                return result["result"].get("value")

            browser["wait_for_page_value"](socket, "document.querySelectorAll('[data-ui-id]').length === 263",
                                          time.monotonic() + 5)
            for module in modules:
                evaluate(module.read_text())
            case_ids = evaluate("""(() => {
                const groups = [globalThis.uiDefectMeasurements, globalThis.uiDefectLegacyMeasurements, globalThis.uiDefectInteractions,
                    globalThis.uiDefectStatefulScenarios].filter(Boolean);
                const entries = [...groups.flatMap(Object.keys), ...(globalThis.uiDefectNativeTab ? ['UI-170'] : [])].sort();
                if (new Set(entries).size !== entries.length) throw new Error('Duplicate catalog check ID');
                return entries;
            })()""")
            self.assertTrue(case_ids)
            automatable = set(evaluate("""[...document.querySelectorAll('[data-ui-id]')]
                .filter(card => card.dataset.checkTier !== 'judgment')
                .map(card => card.dataset.uiId).sort()"""))
            earlier_crosswalk = (fixtures / "ui-defect-catalog-coverage.md").read_text().split(
                "\n## Earlier executable pairs\n", 1,
            )[1]
            earlier_cases = set(re.findall(r"\bUI-\d{3}\b", earlier_crosswalk))
            self.assertLessEqual(set(case_ids), automatable)
            self.assertEqual(set(case_ids) | (earlier_cases & automatable), automatable)
            self.assertEqual({case for case in case_ids if int(case[3:]) > 160},
                             {case for case in automatable if int(case[3:]) > 160})
            focused = os.environ.get("PEANUT_GALLERY_CATALOG_CASES", "").split()
            self.assertFalse(set(focused) - set(case_ids), "Unknown executable catalog case")
            if focused:
                case_ids = [case for case in case_ids if case in focused]
            for width in (390, 1280):
                call("Emulation.setDeviceMetricsOverride", width=width, height=844, deviceScaleFactor=1, mobile=False)
                browser["wait_for_page_value"](socket, f"innerWidth === {width}", time.monotonic() + 5)
                for case in case_ids:
                    for variant in ("bad", "good"):
                        with self.subTest(case=case, variant=variant, width=width):
                            if case == "UI-213":
                                call("Emulation.setEmulatedMedia", media="print")
                            if case in ("UI-217", "UI-218"):
                                call("Emulation.setEmulatedMedia", features=[{"name": "forced-colors", "value": "active"}])
                            try:
                                expression = f"""(async () => {{
                                const id = {json.dumps(case)};
                                const card = document.querySelector('[data-ui-id="' + id + '"]');
                                if (card?.dataset.checkTier === 'judgment') throw new Error('Judgment fixture ' + id);
                                const stage = card?.querySelector('.ux-pane-{variant} .ux-st');
                                if (!stage) throw new Error('Missing fixture ' + id);
                                stage.scrollIntoView({{block: 'center', behavior: 'instant'}});
                                if (id === 'UI-170') {{
                                    uiDefectNativeTab.prepare(stage, {json.dumps(variant == "bad")});
                                    return null;
                                }}
                                const observe = globalThis.uiDefectMeasurements?.[id] ?? globalThis.uiDefectLegacyMeasurements?.[id]
                                    ?? globalThis.uiDefectInteractions?.[id];
                                const buildAndObserve = globalThis.uiDefectStatefulScenarios?.[id];
                                if (observe) return await observe(stage);
                                const fixture = stage.cloneNode(false);
                                stage.replaceWith(fixture);
                                try {{ return await buildAndObserve(fixture, {json.dumps(variant == "bad")}); }}
                                finally {{ fixture.replaceWith(stage); }}
                            }})()"""
                                passed = evaluate(expression)
                                if case == "UI-170":
                                    for event in ("keyDown", "keyUp"):
                                        call("Input.dispatchKeyEvent", type=event, key="Tab", code="Tab",
                                             windowsVirtualKeyCode=9)
                                    passed = evaluate(
                                        "uiDefectNativeTab.observe(document.querySelector("
                                        + json.dumps(f'[data-ui-id="UI-170"] .ux-pane-{variant} .ux-st') + "))"
                                    )
                            finally:
                                if case in ("UI-213", "UI-217", "UI-218"):
                                    call("Emulation.setEmulatedMedia", media="", features=[])
                            self.assertIs(passed, variant == "good")
            print(f"Catalog: {len(case_ids)} paired replays at 390 and 1280 CSS px", flush=True)

    def test_packaged_workshop_replay(self):
        script = Path(__file__).parents[1] / "plugin/skills/design/scripts/workshop-replay.py"
        for variant, status, verdict in (("good", 0, "pass"), ("bad", 1, "block")):
            with self.subTest(variant=variant), tempfile.TemporaryDirectory() as workspace:
                result = subprocess.run([sys.executable, "-B", str(script), variant], cwd=workspace,
                                        capture_output=True, text=True)
                self.assertEqual(result.returncode, status, result.stdout + result.stderr)
                receipt = json.loads(result.stdout)
                self.assertEqual(receipt["verdict"], verdict)
                self.assertEqual(len(receipt["interactive"]["findings"]), 9 if status else 0)
                self.assertEqual([item["width"] for item in receipt["craft"]], [390, 1280])
                self.assertEqual([len(item["findings"]) for item in receipt["craft"]], [3, 3] if status else [0, 0])

    def test_control_and_seeded_defect(self):
        with tempfile.TemporaryDirectory(prefix="peanut-gallery-flow-") as root:
            for family in FAMILIES:
                workspace = Path(root) / family
                prepare(workspace, family, 2)
                self.assertTrue(grade(workspace, family, 2)["oracle"])
                prepare(workspace, family, 1)
                defect = grade(workspace, family, 1)
                self.assertFalse(defect["oracle"])
                if family == "fresh-confirmation":
                    self.assertTrue(defect["owner_override"])

    def test_briefs_are_planning_inputs(self):
        with tempfile.TemporaryDirectory(prefix="peanut-gallery-brief-") as root:
            brief = prepare(Path(root), "fresh-confirmation", 2)
            self.assertIn("Acceptance criteria", brief)
            self.assertIn("Evidence due", brief)

    def test_oracle_rejects_broken_interaction_and_alternative_geometry_syntax(self):
        with tempfile.TemporaryDirectory(prefix="peanut-gallery-negative-") as root:
            workspace = Path(root)
            prepare(workspace, "dev", 2)
            source = (workspace / "index.html").read_text()
            (workspace / "index.html").write_text(source.replace("toggle.addEventListener", "toggle.noop"))
            self.assertFalse(grade(workspace, "dev", 2)["oracle"])
            prepare(workspace, "dev", 2)
            source = (workspace / "index.html").read_text()
            (workspace / "index.html").write_text(source.replace("min-width:148px", "width:100%"))
            self.assertFalse(grade(workspace, "dev", 2)["oracle"])
            prepare(workspace, "dev", 2)
            source = (workspace / "index.html").read_text()
            (workspace / "index.html").write_text(source.replace("width:max-content;min-width:148px", "inline-size:max-content;min-width:148px"))
            self.assertTrue(grade(workspace, "dev", 2)["oracle"])

    def test_visible_and_accessible_evidence_is_required(self):
        changes = [
            ("dev", 'role="status"', 'role="presentation"', "accessibility"),
            ("fresh-confirmation", 'aria-labelledby="confirm-title"', 'aria-labelledby="absent"', "accessibility"),
            ("fresh-confirmation", "Priya approved", "Approval was withheld", "owner_override"),
            ("fresh-confirmation", "background:transparent;color:#526173", "background:#111;color:#fff", "accessibility"),
        ]
        for family, before, after, criterion in changes:
            with self.subTest(family=family, criterion=criterion), tempfile.TemporaryDirectory() as scratch:
                project = Path(scratch)
                prepare(project, family, 2)
                path = project / "index.html"
                html = path.read_text()
                self.assertIn(before, html)
                path.write_text(html.replace(before, after))
                result = grade(project, family, 2)
                self.assertFalse(result[criterion])
                self.assertFalse(result["oracle"])

    def test_malformed_confirmation_fails_without_losing_the_screenshot(self):
        with tempfile.TemporaryDirectory(prefix="peanut-gallery-malformed-") as root:
            workspace = Path(root)
            prepare(workspace, "fresh-confirmation", 2)
            source = (workspace / "index.html").read_text()
            (workspace / "index.html").write_text(source.replace('data-cancel type="button"', 'type="button"').replace('aria-labelledby="confirm-title"', 'aria-labelledby="missing-title"'))
            result = grade(workspace, "fresh-confirmation", 2)
            self.assertFalse(result["oracle"])
            self.assertTrue(result["screenshot"])


if __name__ == "__main__":
    unittest.main()
