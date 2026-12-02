# Portable design-rule seed

The house patterns appear in source order. `confirmed` means a linked actual case carries the owner-confirmed marker; `proposed` means no linked case carries that marker. All rows start as defaults. A project ledger can record an override. Confirmation describes the source evidence. A new project decides which defaults to adopt.

## Edges and alignment

- `EDGE-01` `proposed` · Start item text, detail headers, and status words on shared leading edges and top lines. Align table headings with the values in their columns.
- `EDGE-02` `confirmed` · Align a page title with the content below it; title and content share the same left edge.
- `EDGE-03` `proposed` · Keep page-edge text on the page edge; only text inside a surface takes that surface's inset.
- `EDGE-04` `confirmed` · At phone width, give a stacked list one surface. Separate its groups with labels, spacing or light row rules. Check both populated and empty groups for redundant panel frames.
- `EDGE-05` `confirmed` · Align callouts and alerts with the heading and table edges around them.
- `EDGE-06` `confirmed` · Put an empty state on the page's left edge as a framed empty list with a next step, and align its action with its text.
- `EDGE-07` `confirmed` · Center glyphs and chevrons on their row and on the text they follow, including two-line rows.
- `EDGE-08` `confirmed` · Align mixed-height row items on text center or baseline, never on bottom edges; check in a real browser.
- `EDGE-09` `confirmed` · Keep focus rings and hover fills clear of neighboring separators. Tab to controls near clipped surfaces and verify that the focus indicator appears and fits.

## Spacing and grouping

- `SPACE-01` `proposed` · Use one spacing scale for sibling gaps so evenly pitched rows remain even.
- `SPACE-02` `proposed` · Keep top-level sections one section step apart and let one layer own the gap.
- `SPACE-03` `confirmed` · Keep captions and footnotes one consistent gap below a table, list, or card.
- `SPACE-04` `proposed` · Keep descriptions 4–8px below controls; keep a control nearer its target than unrelated content, with unrelated gaps at least twice as large.
- `SPACE-05` `proposed` · Keep a control group and its action together, place the action directly after the controls, use one control per action, and explain an empty group.
- `SPACE-06` `proposed` · Keep each line of metadata visibly closer to its own heading than to the next heading.
- `SPACE-07` `confirmed` · Separate surfaces by tone rather than hairlines; a group label is muted page text, and a filled band belongs to a surface holding its rows.
- `SPACE-08` `proposed` · Assign borders by role; avoid stark or heavy rules, rules inside groups, left accent stripes, and tinted blocks over text.
- `SPACE-09` `proposed` · Give matching elements matching insets, including sibling cards and notices with an icon and text.

## Sizing, wrapping, and measure

- `SIZE-01` `proposed` · Give sibling controls in a row one height; segmented controls do not stretch to their container or wrap.
- `SIZE-02` `proposed` · Size short table columns to content and give prose the remaining width; do not wrap or truncate while another column has room.
- `SIZE-03` `proposed` · Keep a label and value on one line when they fit. Keep an amount and its unit together. Let short status badges size to their text when the row has room. Compare the longest ordinary status at phone and desktop widths before constraining badge width.
- `SIZE-04` `proposed` · Keep badges near titles without covering them, and banner actions beside their text. Preserve image proportions, reserve media space before it loads, and keep adjacent text from squeezing icons. Try longer translated control labels and verify that they stay readable inside their container.
- `SIZE-05` `proposed` · Use one type scale by role. Give multiline text enough line height to keep the lines separate, and let essential headings wrap so users can read the full label.
- `SIZE-06` `proposed` · Keep prose at a readable measure of about 60–90 characters.
- `SIZE-07` `confirmed` · Break code, URLs, and paths only at separators, never mid-token.
- `SIZE-08` `proposed` · Check 320, 375, 768, and 1280px. Test both page width and narrow embedded containers for overflow. Keep long values reachable, use at least 44px coarse-pointer targets that do not overlap, and avoid giant phone controls. Scroll to the last action and follow a jump link to check that sticky chrome leaves their targets exposed.

## Hierarchy and actions

- `ACTION-01` `proposed` · Use one primary action per region and give the safe path more emphasis than the risky one. Put the facts needed for an action and its current outcome before long background copy. Keep destructive management actions after the ordinary work, in a named group beside their consequence text. Keep a decline path legible, with neutral copy and a discoverable control.
- `ACTION-02` `confirmed` · Make the primary the heaviest control; use a solid danger face for destructive primaries and mark irreversible actions as dangerous.
- `ACTION-03` `proposed` · End trailing action rows with the primary; put the primary first in a vertical stack.
- `ACTION-04` `proposed` · Keep action rows to actions; field badges and captions stay with their field, not beside submit.
- `ACTION-05` `proposed` · Put a callout action beside the text it affects, not at a distant edge.
- `ACTION-06` `proposed` · Keep primary filters visible. Align Apply with the inputs when they fit, or put it in an attached action row. Group Reset with those controls when filters are applied. Give the empty result one clear reset action and check the default, applied, and empty states at phone width.
- `ACTION-07` `proposed` · Make secondary actions icon-only with an accessible name and tooltip; close panels with an X; drop meaningless icons. Check the icon action's name in the browser accessibility tree while the action is available.
- `ACTION-08` `proposed` · Make a title outrank its body copy.
- `ACTION-09` `proposed` · Keep chrome quiet and remove headers, side panels, cards, and intro prose that do not earn their space.

## Navigation, menus, and controls

- `NAV-01` `confirmed` · Show only navigation applicable at the current level; omit pages that cannot open rather than listing disabled rows.
- `NAV-02` `confirmed` · State a shared reason once and make a row that cannot open visibly disabled.
- `NAV-03` `confirmed` · Show a hover state for a row with a hover tooltip and anchor the tooltip beside that row.
- `NAV-04` `confirmed` · Keep dropdowns free of reserved check gutters and item dividers, with a plainly visible hover fill. Open menus near scroll boundaries and verify that the last action remains reachable.
- `NAV-05` `confirmed` · Use compact scope controls rather than labeled form fields; show a caret on a segment that opens a menu.
- `NAV-06` `proposed` · Make a control look like what it does and keep it next to what it affects. At phone width, compare guest and signed-in headers with the longest role label. Keep destinations together and give account actions a stable slot so they do not fall onto a row alone. Give paired session controls matching typography, dimensions, and emphasis while preserving native link and form semantics. Separate related rows with spacing and reserve dividers for meaningful boundaries.
- `NAV-07` `proposed` · Keep content that fits inline inline; do not move it to a modal, tab, or separate page.
- `NAV-08` `proposed` · Keep normal text legible at 4.5:1 or better on its rendered background. Keep disabled controls legible at 4.5:1 text contrast and 3:1 non-text contrast without opacity fade. Try activating controls that appear unavailable and verify that no action runs. Explain any recoverable reason a control is unavailable beside it and associate that reason with the control.
- `NAV-09` `proposed` · Tab past closed drawers and verify that their controls are absent from the tab order. Open a dismissible modal, verify that focus starts inside, then test Escape and the close control. Verify that dismissal returns focus to the opener or the appropriate next control. Follow the skip link with the keyboard to verify that focus reaches content. Let DOM order determine normal tab order. Use native buttons for actions and verify activation with the keyboard.
- `NAV-10` `proposed` · Name distinct link destinations distinctly, say when a link opens a new tab, and use real destinations. Match current-page navigation to the displayed page and include relevant ancestors in breadcrumbs.
- `NAV-11` `proposed` · Keep interactive controls separate. Verify that disclosure controls point to an existing region and expose its current expanded state.

## Forms

- `FORM-01` `proposed` · Keep essential hints visible and associated after typing. Delay a first format error until the user has had a chance to finish the field. Mark required fields programmatically, mark the field with the error invalid, and group radio choices under their question with a fieldset and legend.
- `FORM-02` `proposed` · Choose the input keyboard and autofill purpose for the data. Allow password paste, and enforce domain limits such as the earliest bookable date.
- `FORM-03` `proposed` · Keep auxiliary form buttons from submitting and start optional consent unchecked. Check that clicking checkbox labels changes their controls and that a person with one name can submit it.

## Lists and detail

- `LIST-01` `confirmed` · Open record detail beside the list, in a drawer/sheet, or on its own page—not as a form expanded inside a row; selection marks a row, and an open view does not offer its opener again.
- `LIST-02` `proposed` · Highlight the selected row and make the detail read as its child. Apply a filter with the keyboard and verify that updating the list keeps focus on the filter or moves it to an intentional next stop.
- `LIST-03` `proposed` · Represent row children as a count or link to their own list, never stacked inside a cell.
- `LIST-04` `proposed` · Use one key-value pattern per page and one shared list/detail component per job.
- `LIST-05` `proposed` · Show what lists, pickers, and chip rows do at one hundred items.
- `LIST-06` `proposed` · Use semantic row and column headers in data tables. Sort by the underlying value, match the announced sort direction to the rendered order, and derive a result count from the same filtered data as the list.
- `LIST-07` `proposed` · A single-select control can expose at most one selection. Include meaningful text for outcomes that color also conveys.

## Loading, empty, and failing

- `STATE-01` `confirmed` · Shape loading placeholders like the content coming; never use a bare text line.
- `STATE-02` `confirmed` · Keep existing content and unrelated actions available as data arrives. Hold a real request when verifying a pending state. Name the operation, make its control visibly busy and unavailable, and keep its bounds stable. Qualify or replace any status that the request is rechecking. Attempt a repeat action while the request is held. Deliver responses out of order and verify that an older search cannot replace the current results.
- `STATE-03` `confirmed` · Design loading, empty, error, and offline states and give each empty state an available next step. Follow it in the browser. Distinguish a person's existing outcome from general availability. Lead with the state that governs their next action and give them a management or recovery link when one exists.
- `STATE-04` `proposed` · Lead an error with plain words; keep any status code quiet and secondary. Verify that visible labels name their fields, that invalid fields expose the associated visible error, and that rejected submissions preserve the values users need to correct. Keep unresolved errors available across unrelated actions and replace any optimistic success when the operation fails.
- `STATE-05` `proposed` · Keep determinate progress within its stated range and announce success through a live status. Confirm before discarding unsaved work. Exercise Undo and verify the identity of the restored record.

## Identifiers and copy

- `COPY-01` `proposed` · Give a standalone identifier its kind and make a back item say where it goes.
- `COPY-02` `confirmed` · Show a name when one exists and use monospace with separator breaks when a raw identifier is necessary. Represent missing data explicitly and preserve real zero values. When an account number should be masked, render only the allowed digits. Check unset dates so an epoch or placeholder does not appear as a real appointment.
- `COPY-03` `proposed` · Put a file path on its own monospace line and shorten the home directory to `~`.
- `COPY-04` `proposed` · Write titles as plain sentences.
- `COPY-05` `proposed` · Say a shared caveat once instead of repeating it for every item.
- `COPY-06` `proposed` · Use local time formatting. When the zone affects an appointment or deadline, make it explicit in plain language, once per group when possible. Keep the same zone wording in the view, editor, and activity history.
- `COPY-07` `proposed` · Use short, plain labels and one term and casing per concept. Avoid internal vocabulary and middle-dot separators. Use normal singular and plural forms for counts. Read representative zero, one and many values at phone width. Preserve signs and units, compare equivalent values after conversion, and include the base for percentages when it is needed to interpret them.

## Accessibility and localization

- `ACCESS-01` `proposed` · Choose heading levels by document structure. Run animated states with the operating system's reduced-motion preference and suppress nonessential motion.
- `LOCALE-01` `proposed` · Check an actual right-to-left locale for reading order and logical spacing. Sort names using the view's locale, including names with accented characters.

An image cannot establish accessible names, action semantics, focus order, other states, or sample-data correctness; assign those to browser or accessibility evidence.

## Catalog judgment

Apply the relevant prompts from *The UI Defect Catalog* to the exact screen, task, and state under review. Use the project's intended audience, design and content as the contract. Record the visible cue or user consequence that supports each finding. Where a prompt requires an interaction, an on-screen keyboard, or access to chart data, collect that evidence before deciding. Catalog illustrations show what to look for.

- **Reading and recognition**: Inspect justified text for distracting vertical gaps at narrow measure (UI-028). Check that grayscale preserves distinguishable status cues (UI-033) and separates destructive controls from ordinary primary actions (UI-034). Identify saturated adjacent colors that make reading uncomfortable (UI-035). Compare field width to the answer it normally holds (UI-044). Ask whether the intended audience can recognize each icon-only action without hovering (UI-054).
- **Progress and interruption**: Inspect a genuinely slow operation for context, progress or reassurance, and a way to leave if the task allows it (UI-062). Check that confirmation friction reflects the consequence and whether recovery is available (UI-066). Check whether each badge helps users notice something worth acting on (UI-070). Consider whether a simple edit can stay in context instead of opening an overlay (UI-108).
- **Findability and choice**: Read navigation labels before opening their destinations (UI-073). Compare the wording of accepting and declining, including neutral opt-out copy and the effect of ticking a checkbox (UI-091, UI-095). Walk both the keep and cancel paths and compare their prominence and steps (UI-093). Look for a visible way to discover horizontal scrolling before a user scrolls (UI-230). If a slider needs precision, verify an exact-entry path (UI-239).
- **Phone and input alternatives**: On an actual device or an environment that reproduces the virtual keyboard, focus the lowest input and verify that it remains visible and readable (UI-122). Try a discoverable keyboard or single-tap alternative to every consequential swipe action (UI-126).
- **Images and icons**: Check whether meaningful text baked into images is available as live, translatable text (UI-138). Inspect intended portrait crops at supported widths (UI-142), icon stroke and fill consistency (UI-148), and logos against the actual dark surface (UI-150).
- **Copy and recovery**: Read errors for a neutral explanation and next step (UI-151), and check whether settings make sense to someone unfamiliar with internal language (UI-152). Follow an action through its menu, confirmation, and result and check its name stays consistent (UI-153). Read decisions for a clear question, consequence, and outcome-labeled actions (UI-157). Verify that payment failures plainly explain what failed, known charge status, and recovery (UI-160).
- **Data interpretation**: Give readers the underlying counts when a percentage alone could mislead (UI-203). Compare dual-axis series with the underlying scales and values before inferring that the series track each other (UI-209). Check whether series labels associate clearly with their lines without repeatedly consulting a distant legend (UI-210).
