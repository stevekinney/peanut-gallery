# Portable design-rule seed

This seed preserves one row for each house pattern row, in source order. `confirmed` means a linked actual case carries the owner-confirmed marker; `proposed` means no linked case carries that marker. All rows start as defaults. A project ledger can record an override. Confirmation describes the source evidence. A new project decides which defaults to adopt.

## Edges and alignment

- `EDGE-01` `proposed` · Start item text, detail headers, and status words on shared leading edges and top lines.
- `EDGE-02` `confirmed` · Align a page title with the content below it; title and content share the same left edge.
- `EDGE-03` `proposed` · Keep page-edge text on the page edge; only text inside a surface takes that surface's inset.
- `EDGE-04` `confirmed` · At phone width, give a stacked list one surface. Separate its groups with labels, spacing or light row rules. Check both populated and empty groups for redundant panel frames.
- `EDGE-05` `confirmed` · Align callouts and alerts with the heading and table edges around them.
- `EDGE-06` `confirmed` · Put an empty state on the page's left edge as a framed empty list with a next step, and align its action with its text.
- `EDGE-07` `confirmed` · Center glyphs and chevrons on their row and on the text they follow, including two-line rows.
- `EDGE-08` `confirmed` · Align mixed-height row items on text center or baseline, never on bottom edges; check in a real browser.
- `EDGE-09` `confirmed` · Keep focus rings and hover fills clear of neighboring separators.

## Spacing and grouping

- `SPACE-01` `proposed` · Use one spacing scale for sibling gaps so evenly pitched rows remain even.
- `SPACE-02` `proposed` · Keep top-level sections one section step apart and let one layer own the gap.
- `SPACE-03` `confirmed` · Keep captions and footnotes one consistent gap below a table, list, or card.
- `SPACE-04` `proposed` · Keep descriptions 4–8px below controls; keep a control nearer its target than unrelated content, with unrelated gaps at least twice as large.
- `SPACE-05` `proposed` · Keep a control group and its action together, place the action directly after the controls, use one control per action, and explain an empty group.
- `SPACE-06` `proposed` · Separate multi-line rows enough that detail cannot read as the next row's title.
- `SPACE-07` `confirmed` · Separate surfaces by tone rather than hairlines; a group label is muted page text, and a filled band belongs to a surface holding its rows.
- `SPACE-08` `proposed` · Assign borders by role; avoid stark or heavy rules, rules inside groups, left accent stripes, and tinted blocks over text.
- `SPACE-09` `proposed` · Give matching elements matching insets, including a notice icon and its text.

## Sizing, wrapping, and measure

- `SIZE-01` `proposed` · Give sibling controls in a row one height; segmented controls do not stretch to their container or wrap.
- `SIZE-02` `proposed` · Size short table columns to content and give prose the remaining width; do not wrap or truncate while another column has room.
- `SIZE-03` `proposed` · Keep a label and value on one line when they fit. Let short status badges size to their text when the row has room. Compare the longest ordinary status at phone and desktop widths before constraining badge width.
- `SIZE-04` `proposed` · Keep related items together at narrow widths: badges with titles and banner actions beside their text.
- `SIZE-05` `proposed` · Use one type scale by role—body, message, metadata, and heading—not ad hoc sizes.
- `SIZE-06` `proposed` · Keep prose at a readable measure of about 60–90 characters.
- `SIZE-07` `confirmed` · Break code, URLs, and paths only at separators, never mid-token.
- `SIZE-08` `proposed` · Check 320, 375, 768, and 1280px; prevent phone horizontal scroll, keep long values reachable, use at least 44px coarse-pointer targets, and avoid giant phone controls.

## Hierarchy and actions

- `ACTION-01` `proposed` · Use one primary action per region and give the safe path more emphasis than the risky one. Put the facts needed for an action and its current outcome before long background copy. Keep destructive management actions after the ordinary work, in a named group beside their consequence text.
- `ACTION-02` `confirmed` · Make the primary the heaviest control; use a solid danger face for destructive primaries and mark irreversible actions as dangerous.
- `ACTION-03` `proposed` · End trailing action rows with the primary; put the primary first in a vertical stack.
- `ACTION-04` `proposed` · Keep action rows to actions; field badges and captions stay with their field, not beside submit.
- `ACTION-05` `proposed` · Put a callout action beside the text it affects, not at a distant edge.
- `ACTION-06` `proposed` · Keep primary filters visible. Align Apply with the inputs when they fit, or put it in an attached action row. Group Reset with those controls when filters are applied. Give the empty result one clear reset action and check the default, applied, and empty states at phone width.
- `ACTION-07` `proposed` · Make secondary actions icon-only with an accessible name and tooltip; close panels with an X; drop meaningless icons.
- `ACTION-08` `proposed` · Make a title outrank its body copy.
- `ACTION-09` `proposed` · Keep chrome quiet and remove headers, side panels, cards, and intro prose that do not earn their space.

## Navigation, menus, and controls

- `NAV-01` `confirmed` · Show only navigation applicable at the current level; omit pages that cannot open rather than listing disabled rows.
- `NAV-02` `confirmed` · State a shared reason once and make a row that cannot open visibly disabled.
- `NAV-03` `confirmed` · Show a hover state for a row with a hover tooltip and anchor the tooltip beside that row.
- `NAV-04` `confirmed` · Keep dropdowns free of reserved check gutters and item dividers, with a plainly visible hover fill.
- `NAV-05` `confirmed` · Use compact scope controls rather than labeled form fields; show a caret on a segment that opens a menu.
- `NAV-06` `proposed` · Make a control look like what it does and keep it next to what it affects. At phone width, compare guest and signed-in headers with the longest role label. Keep destinations together and give account actions a stable slot so they do not fall onto a row alone. Give paired session controls matching typography, dimensions, and emphasis while preserving native link and form semantics. Separate related rows with spacing and reserve dividers for meaningful boundaries.
- `NAV-07` `proposed` · Keep content that fits inline inline; do not move it to a modal, tab, or separate page.
- `NAV-08` `proposed` · Keep disabled controls legible: at least 4.5:1 text contrast and 3:1 non-text contrast without opacity fade.

## Lists and detail

- `LIST-01` `confirmed` · Open record detail beside the list, in a drawer/sheet, or on its own page—not as a form expanded inside a row; selection marks a row, and an open view does not offer its opener again.
- `LIST-02` `proposed` · Highlight the selected row and make the detail read as its child.
- `LIST-03` `proposed` · Represent row children as a count or link to their own list, never stacked inside a cell.
- `LIST-04` `proposed` · Use one key-value pattern per page and one shared list/detail component per job.
- `LIST-05` `proposed` · Show what lists, pickers, and chip rows do at one hundred items.

## Loading, empty, and failing

- `STATE-01` `confirmed` · Shape loading placeholders like the content coming; never use a bare text line.
- `STATE-02` `confirmed` · Keep existing content in place as data arrives. Hold a real request when verifying a pending state. Name the operation, make its control visibly busy and unavailable, and keep its bounds stable. Qualify or replace any status that the request is rechecking.
- `STATE-03` `confirmed` · Design loading, empty, error, and offline states and give each empty state a next step. Distinguish a person's existing outcome from general availability. Lead with the state that governs their next action and give them a management or recovery link when one exists.
- `STATE-04` `proposed` · Lead an error with plain words; keep any status code quiet and secondary.

## Identifiers and copy

- `COPY-01` `proposed` · Give a standalone identifier its kind and make a back item say where it goes.
- `COPY-02` `confirmed` · Show a name when one exists and use monospace with separator breaks when a raw identifier is necessary. Represent missing data explicitly. Check unset dates so an epoch or placeholder does not appear as a real appointment.
- `COPY-03` `proposed` · Put a file path on its own monospace line and shorten the home directory to `~`.
- `COPY-04` `proposed` · Write titles as plain sentences.
- `COPY-05` `proposed` · Say a shared caveat once instead of repeating it for every item.
- `COPY-06` `proposed` · Use local time formatting. When the zone affects an appointment or deadline, make it explicit in plain language, once per group when possible. Keep the same zone wording in the view, editor, and activity history.
- `COPY-07` `proposed` · Use short, plain labels and one term and casing per concept. Avoid internal vocabulary and middle-dot separators. Use normal singular and plural forms for counts. Read representative zero, one and many values at phone width.

An image cannot establish accessible names, action semantics, focus order, other states, or sample-data correctness; assign those to browser or accessibility evidence.
