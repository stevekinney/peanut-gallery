"""Measure the bundled workshop design controls in a real Chromium session."""
import argparse
import json
import time
from pathlib import Path
from threading import Event

from fixture_browser import _QuietHandler, _websocket_call, fixture_browser, wait_for_page_value

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def review_workshop(bad):
    received, release = Event(), Event()

    class BookingHandler(_QuietHandler):
        def do_POST(self):
            if self.path != "/bookings":
                self.send_error(404)
                return
            received.set()
            if release.wait(timeout=5):
                self.send_response(204)
                self.end_headers()
            else:
                self.send_error(504)

    page = "workshop-review.html" + ("?bad" if bad else "")
    with fixture_browser(FIXTURES, (390, 844), page, BookingHandler) as socket:
        def call(method, **params):
            response = _websocket_call(socket, {"method": method, "params": params}, 40)
            require("error" not in response, str(response))
            return response["result"]

        def evaluate(expression, await_promise=False):
            result = call("Runtime.evaluate", expression=expression, returnByValue=True,
                          awaitPromise=await_promise)
            require("exceptionDetails" not in result, str(result))
            return result["result"].get("value")

        call("Emulation.setDeviceMetricsOverride", width=390, height=844, deviceScaleFactor=1, mobile=False)
        wait_for_page_value(socket, "innerWidth === 390 && innerHeight === 844", time.monotonic() + 5)
        headers = evaluate("""[...document.querySelectorAll('header')].map(header => {
            const title = header.querySelector('strong').getBoundingClientRect();
            const destinations = header.querySelector('nav');
            const nav = destinations.getBoundingClientRect();
            const session = header.querySelector('.session');
            const rect = session.getBoundingClientRect();
            const css = getComputedStyle(session);
            return {role: header.dataset.role, sameRow: rect.top < title.bottom && rect.bottom > title.top,
                belowNav: rect.top >= nav.bottom, headerWidth: header.clientWidth,
                navWidth: destinations.scrollWidth, divider: getComputedStyle(destinations).borderTopWidth,
                appearance: [rect.width, rect.height, css.fontFamily, css.fontSize, css.fontWeight,
                    css.lineHeight, css.textDecorationLine, css.borderColor, css.backgroundColor],
                rightInset: header.getBoundingClientRect().right - rect.right,
                native: session.matches('a[href="/sign-in"]') ||
                    (session.matches('button[type="submit"]') && session.form.method === 'post' &&
                     session.form.getAttribute('action') === '/sign-out')};
        })""")
        filter_probe = """(() => {
            const [from, to] = [...document.querySelectorAll('#dates input')].map(i => i.getBoundingClientRect());
            const button = document.querySelector('#filter').getBoundingClientRect();
            const reset = document.querySelector('#reset');
            const resetRect = reset.getBoundingClientRect();
            return {gapBelowFields: button.top - Math.max(from.bottom, to.bottom),
                leftOffset: button.left - from.left,
                rightGap: reset.hidden ? to.right - button.right : resetRect.left - button.right,
                resetVisible: !reset.hidden, result: document.querySelector('#filter-result').textContent};
        })()"""
        default_filter = evaluate(filter_probe)
        evaluate("""document.querySelector('[name="from"]').value = '2026-12-01';
            document.querySelector('[name="to"]').value = '2026-12-07';
            document.querySelector('#filter').click()""")
        applied_filter = evaluate(filter_probe)
        booking_probe = """(() => {
            const book = document.querySelector('#book');
            const rect = book.getBoundingClientRect();
            return {rect: [rect.left, rect.top, rect.width, rect.height], disabled: book.disabled,
                busy: book.getAttribute('aria-busy') === 'true',
                spinner: book.querySelector('[data-spinner]').getBoundingClientRect().width > 0,
                background: getComputedStyle(book).backgroundColor,
                label: book.querySelector('[data-label]').textContent,
                availability: document.querySelector('#availability').textContent};
        })()"""
        ready = evaluate(booking_probe)
        try:
            evaluate("document.querySelector('#book').click()")
            require(received.wait(timeout=5), "Browser never issued the booking request")
            require(not release.is_set(), "Booking was released before inspection")
            pending = evaluate(booking_probe)
        finally:
            release.set()
        evaluate("window.booking.then(() => true)", await_promise=True)
        completed = evaluate(booking_probe)

    guest, member, organizer = headers
    findings = {
        "NAV-06 isolated third row": not organizer["sameRow"] and organizer["belowNav"],
        "NAV-06 session controls differ": not (guest["appearance"] == member["appearance"] == organizer["appearance"]),
        "NAV-06 unnecessary divider": member["divider"] != "0px",
        "ACTION-06 stranded default filter": default_filter["rightGap"] > 8,
        "ACTION-06 stranded applied filter": applied_filter["rightGap"] > 8,
        "STATE-02 generic pending label": pending["label"] != "Booking your seat…",
        "STATE-02 active-looking pending button": (
            not pending["disabled"] or not pending["spinner"] or pending["background"] == ready["background"]
        ),
        "STATE-02 stale availability": pending["availability"] == ready["availability"],
        "STATE-02 moving button": pending["rect"] != ready["rect"],
    }
    observed = [finding for finding, present in findings.items() if present]
    observations = {
        "variant": page, "viewport": 390, "headers": headers,
        "filterDefault": default_filter, "filterApplied": applied_filter,
        "bookingReady": ready, "bookingPending": pending, "bookingCompleted": completed,
        "verdict": "block" if observed else "pass", "findings": observed,
    }

    require(all(header["native"] for header in headers), "Session controls lack native semantics")
    overflow = [(header["role"], header["navWidth"], header["headerWidth"])
                for header in headers if header["navWidth"] > header["headerWidth"]]
    require(not overflow, f"Fixture navigation overflows (role, navigation width, header width): {overflow}")
    require(default_filter["result"] == "All workshops" and not default_filter["resetVisible"],
            "Missing default filter state")
    require(applied_filter["result"] == "Showing workshops in the selected dates" and applied_filter["resetVisible"],
            "Filter did not apply the entered date range")
    require(ready["availability"] == "1 seat left" and pending["busy"] and not completed["busy"]
            and completed["availability"] == "Booking confirmed", "Booking lifecycle did not reach all three states")
    return observations


def review_craft(bad):
    page = "workshop-design-craft.html" + ("?bad" if bad else "")
    observations = []
    with fixture_browser(FIXTURES, (390, 844), page) as socket:
        for width in (390, 1280):
            viewport = _websocket_call(socket, {"method": "Emulation.setDeviceMetricsOverride",
                "params": {"width": width, "height": 844, "deviceScaleFactor": 1, "mobile": False}}, 41)
            require("error" not in viewport, str(viewport))
            wait_for_page_value(socket, f"innerWidth === {width} && innerHeight === 844", time.monotonic() + 5)
            result = _websocket_call(socket, {"method": "Runtime.evaluate", "params": {
                "returnByValue": True,
                "expression": """(() => {
                    const badge = document.querySelector('.status');
                    const words = document.createRange();
                    words.selectNodeContents(badge);
                    const reset = document.querySelector('.filter-reset');
                    const actionWidth = badge.nextElementSibling.getBoundingClientRect().width;
                    return {width: innerWidth, lines: words.getClientRects().length,
                        room: badge.parentElement.clientWidth - badge.getBoundingClientRect().width - actionWidth,
                        resetGap: reset.getBoundingClientRect().top - reset.previousElementSibling.getBoundingClientRect().bottom,
                        resetCount: [...reset.parentElement.querySelectorAll('a')].filter(link => link.getClientRects().length > 0).length};
                })()""",
            }}, 42)["result"]
            require("exceptionDetails" not in result, str(result))
            observation = result["result"]["value"]
            require(observation["width"] == width and observation["lines"] > 0, "Craft fixture did not render at the requested width")
            findings = []
            if observation["room"] > 0 and observation["lines"] > 1:
                findings.append("SIZE-03 wrapped status badge")
            if observation["resetGap"] > 8:
                findings.append("ACTION-06 detached reset")
            if observation["resetCount"] != 1:
                findings.append("ACTION-06 expected one reset action")
            observations.append({**observation, "findings": findings})
    return observations


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("variant", choices=("good", "bad"))
    args = parser.parse_args()
    try:
        interactive = review_workshop(args.variant == "bad")
        craft = review_craft(args.variant == "bad")
    except (KeyError, OSError, RuntimeError, ValueError) as error:
        print(json.dumps({"verdict": "unavailable", "error": str(error)}))
        return 2
    findings = interactive["findings"] + [f"{item['width']}px {finding}" for item in craft for finding in item["findings"]]
    print(json.dumps({"variant": args.variant, "verdict": "block" if findings else "pass",
                      "findings": findings, "interactive": interactive, "craft": craft}))
    return 1 if findings else 0


if __name__ == "__main__":
    raise SystemExit(main())
