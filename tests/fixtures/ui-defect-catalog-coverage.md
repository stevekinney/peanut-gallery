# The UI Defect Catalog coverage

[The UI Defect Catalog](ui-defect-catalog.html) preserves all 160 broken and corrected specimens under their original UI IDs. To view the specimens, serve this directory on loopback with `python3 -m http.server --bind 127.0.0.1 --directory tests/fixtures 8765` from the repository root, then open [the gallery](http://127.0.0.1:8765/ui-defect-catalog.html). The gallery uses system font fallbacks and loads no remote resources.

The gallery is a visual review reference. Some cards simulate a keyboard, screen-reader announcement, media player, async operation, or browser chrome. Judge those illustrations as visual examples. Collect real browser, assistive technology, or device evidence when verifying those behaviors in a product. For rules that depend on a product contract, use the product's own content and requirements to decide whether an observation is a defect.

## New executable pairs

Chromium runs these independent counterexamples and controls at 390 and 1280 CSS pixels. Use `python3 -B tests/interface-flow-fixtures.test.py InterfaceFlowFixturesTest.test_paired_ui_antipatterns InterfaceFlowFixturesTest.test_ui_defect_catalog_visual_pairs`. The first test asserts behavior and geometry. The second checks that all 160 pairs render and that category filtering and search find the intended specimen.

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

All other cards remain in the visual review reference. The gallery smoke test confirms that their paired examples render.
