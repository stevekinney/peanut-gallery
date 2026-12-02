# The UI Defect Catalog coverage

[The UI Defect Catalog](ui-defect-catalog.html) contains 263 broken and corrected pairs and preserves the IDs of the original 160. To view the specimens, serve this directory on loopback with `python3 -m http.server --bind 127.0.0.1 --directory tests/fixtures 8765` from the repository root, then open [the gallery](http://127.0.0.1:8765/ui-defect-catalog.html). The gallery uses system font fallbacks and loads no remote resources.

The gallery is a visual review reference. Some cards simulate a keyboard, screen-reader announcement, media player, async operation, or browser chrome. Judge those illustrations as visual examples. Collect real browser, assistive technology, or device evidence when verifying those behaviors in a product. For rules that depend on a product contract, use the product's own content and requirements to decide whether an observation is a defect.

## Catalog regression checks

Run `python3 -B tests/interface-flow-fixtures.test.py InterfaceFlowFixturesTest.test_ui_defect_catalog_visual_pairs InterfaceFlowFixturesTest.test_ui_defect_catalog_executable_pairs`. The gallery test checks IDs, category and recipe inventories, filtering, search, and the correspondence between all 30 judgment IDs and the packaged design guidance. The executable test runs every registered broken and corrected case in Chromium at 390 and 1280 CSS pixels. Its coverage check accounts for all 233 IDs outside the judgment tier, including earlier tests listed below. Every added ID outside the judgment tier has its own registered pair. Set `PEANUT_GALLERY_CATALOG_CASES` to a space-separated list of IDs when diagnosing a specific failure.

The replay modules use either the gallery's interactive controls or a small stateful fixture when the card illustrates a state without reproducing its transition. Fixtures can supply a controlled response, clock, or stored record so the same observation rejects the defect and accepts the correction. Tests that use an emulated browser setting, injected event, or simulated service support claims about the behavior that setup observes. In product review, use the real delivery path, device, or assistive technology when the criterion depends on it.

## Earlier executable pairs

These additional or overlapping observations live in the earlier test fixture. Run `python3 -B tests/interface-flow-fixtures.test.py InterfaceFlowFixturesTest.test_paired_ui_antipatterns`.

| Catalog | Replay case | Observation |
| --- | --- | --- |
| UI-002, UI-131 | `translated-action-clips` | A longer German control label fits within its usable container. |
| UI-049 | `checkbox-label-is-inert` | Clicking the visible label changes the checkbox state. |
| UI-050 | `validation-interrupts-typing` | Incomplete input stays quiet while typing and reports the error on blur. |
| UI-063 | `late-image-shifts-content` | Content keeps the same position before and after a delayed image decodes. |
| UI-069 | `slow-widget-blocks-page` | An unrelated invoice action works while the chart remains busy. |
| UI-097 | `disabled-action-no-reason` | A disabled invitation control has a visible and associated reason. |
| UI-112 | `pointer-only-button` | Tab and Space trigger the same action offered to a pointer user. |
| UI-115 | `ignores-reduced-motion` | Ordinary animation stops when reduced motion is requested. |
| UI-116 | `skipped-heading-level` | Heading levels match the page, section, and subsection. |
| UI-133 | `rtl-uses-physical-edges` | An Arabic label starts at the right with the intended logical inset. |
| UI-134 | `single-name-rejected` | The form accepts and submits one name. |
| UI-140 | `accented-name-sorts-last` | French names render in locale-aware order. |

## Related existing replays

These fixtures cover the named observation for the same defect family. The matched gallery specimen may illustrate additional symptoms.

| Catalog | Existing replay |
| --- | --- |
| UI-001, UI-005, UI-009, UI-010 | Container and document overflow |
| UI-003, UI-004, UI-085 | Clipped essential text |
| UI-006, UI-079 | Menu action clipping and hit-testing |
| UI-011, UI-012, UI-019, UI-022 | Mixed-control alignment, card inset, image distortion, and line spacing |
| UI-031, UI-033, UI-039, UI-040 | Text contrast, color-only outcomes, visible focus, and unavailable action activation |
| UI-041, UI-042, UI-043, UI-047 | Label, error, required-field, and persistent hint contracts |
| UI-052, UI-054, UI-059 | Target size and overlap, icon names, and pending duplicate actions |
| UI-061, UI-067, UI-068 | Empty-state next step and completion status |
| UI-071, UI-076 | Current page, and reachability under sticky chrome |
| UI-082, UI-089, UI-090 | Units, zero versus missing data, and sort-state accuracy |
| UI-092, UI-100 | Optional consent and password paste |
| UI-102, UI-103, UI-104, UI-106 | Modal dismissal, draft retention, focus on open, and covered actions |
| UI-111, UI-114, UI-117, UI-118, UI-120 | Icon names, live status, link names, keyboard order, and skip-to-content focus |
| UI-124 | Numeric input mode |

The design skill's catalog judgment section covers the human-review tier. A gallery rendering alone only establishes that the illustrative case appears.
