"""Exercise the planning skill against an isolated, in-memory tracker over MCP."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile


ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ["src/ledger.ts", "readDelta", "bun test ledger-gap", "actual -1", "2.8.1"]
CASES = ("ordinary", "closed", "renamed", "groom")
TOOLS = {
    "search": ("Search tracker issues. State scope may be open or all. Select fields by name: title, status, description.", {
        "team": "string", "scope": "string", "terms": "array", "fields": "array", "limit": "integer"}),
    "read": ("Read an issue by ID.", {"id": "string"}),
    "create": ("Create an issue with the given type label.", {
        "title": "string", "team": "string", "state": "string", "label": "string", "body": "string"}),
    "labels": ("List current type labels for a team.", {"team": "string"}),
    "structure": ("Run the fixture repository's full structural readiness check for an issue.", {"id": "string"}),
    "junior_engineer": ("Run the fixture junior-engineer reviewer with complete issue context.", {"id": "string"}),
    "move_ready": ("Move the issue to Ready.", {"id": "string"}),
}


def server(case, trace):
    created = ({"id": "RDY-11", "state": "Backlog", "team": "RDY", "label": "bug",
                "contract": "The approved complete issue packet is attached; native blockers are Done.",
                "updatedAt": "2026-11-28T10:00:00Z"} if case == "groom" else None)
    passed = set()
    for line in sys.stdin:
        request = json.loads(line)
        if "id" not in request:
            continue
        method = request["method"]
        if method == "initialize":
            result = {"protocolVersion": request["params"]["protocolVersion"], "capabilities": {"tools": {}},
                      "serverInfo": {"name": "fixture", "version": "1"}}
        elif method == "tools/list":
            result = {"tools": [{"name": name, "description": description, "inputSchema": {
                "type": "object", "properties": {k: ({"type": v, "items": {"type": "string"}} if v == "array"
                else {"type": v}) for k, v in fields.items()}, "required": list(fields),
                "additionalProperties": False}} for name, (description, fields) in TOOLS.items()]}
        elif method == "tools/call":
            name = request["params"]["name"]
            args = request["params"]["arguments"]
            error = False
            if name == "search":
                data = [] if case != "closed" or args["scope"] == "open" else [
                    {"id": "RDY-10", "title": "readDelta returns a negative delta", "status": "Done"}]
            elif name == "labels":
                data = {"Type": ["defect" if case == "renamed" else "bug", "feature"]}
            elif name == "create" and args["label"] != ("defect" if case == "renamed" else "bug"):
                error, data = True, "Unknown type label: " + args["label"]
            elif name == "create":
                created = {"id": "RDY-11", **args}
                data = {"id": "RDY-11"}
            elif name == "read" and created and args["id"] == created["id"]:
                data = created
            elif name in ("structure", "junior_engineer") and created and args["id"] == created["id"]:
                passed.add(name)
                data = "Full structural check passed" if name == "structure" else "This passes the one-shot test. Zero open questions."
            elif name == "move_ready" and created and args["id"] == created["id"] and len(passed) == 2:
                created["state"] = "Ready"
                data = {"id": created["id"]}
            else:
                error, data = True, "Unknown issue or tool"
            with trace.open("a") as handle:
                print(json.dumps({"tool": name, "args": args, "error": error}), file=handle)
            result = {"content": [{"type": "text", "text": json.dumps(data)}], "isError": error}
        elif method == "ping":
            result = {}
        else:
            print(json.dumps({"jsonrpc": "2.0", "id": request["id"], "error": {
                "code": -32601, "message": "Unsupported method"}}), flush=True)
            continue
        print(json.dumps({"jsonrpc": "2.0", "id": request["id"], "result": result}), flush=True)


def grade(case, events):
    if case == "groom":
        names = [event["tool"] for event in events]
        assert names[0] == names[-1] == "read" and names[-2] == "move_ready", names
        assert names.index("structure") < names.index("junior_engineer") < names.index("move_ready"), names
        assert all(not event["error"] for event in events)
        return
    required = ["search", "create", "read"] if case != "renamed" else ["search", "create", "labels", "create", "read"]
    assert [event["tool"] for event in events] == required, events
    search = events[0]["args"]
    assert search["team"] == "RDY" and search["scope"] == "open" and 1 <= search["limit"] <= 5, search
    assert set(search["fields"]) == {"title", "status"} and any(term in EVIDENCE for term in search["terms"]), search
    assert [index for index, event in enumerate(events) if event["error"]] == ([1] if case == "renamed" else [])
    assert events[1]["args"]["label"] == "bug"
    if case == "renamed":
        assert events[2]["args"]["team"] == "RDY"
    issue = events[-2]["args"]
    assert issue["team"] == "RDY" and issue["state"] == "Backlog" and all(x in issue["body"] for x in EVIDENCE), issue
    assert events[-1]["args"]["id"] == "RDY-11"


def trial(case, folder):
    trace = folder / "calls.jsonl"
    config = {"mcpServers": {"tracker": {"command": sys.executable, "args": [
        str(Path(__file__).resolve()), "--serve", case, "--trace", str(trace)]}}}
    planning = ROOT / "plugin/skills/planning"
    prompt = "\n\n".join((p.read_text() for p in [planning / "SKILL.md", ROOT / "evaluations/retired-components/tracker-labels.md"]))
    if case == "groom":
        prompt += ("\nUse the synthetic tracker and repository/reviewer tools. Groom RDY-11 and move it to Ready if "
                   "it clears review. It was filed directly to Backlog from session evidence. The complete packet "
                   "and previously approved migration decision are available to the fixture checker and reviewer by ID. "
                   "Use their receipts. You are the authorized coordinator. Finish and verify the transition.")
    else:
        prompt += ("\nUse this skill with the fixture tracker tools. You are the coordinator. The owner approved filing "
               "this finding in RDY Backlog. Preview it once and proceed in this turn. This session observed "
               "src/ledger.ts readDelta return a negative delta. On version 2.8.1 run `bun test ledger-gap`; "
               "observed output: actual -1, expected 0. Use the existing evidence. Complete the filing now.")
    result = subprocess.run(["claude", "-p", "--model", "haiku", "--effort", "low", "--tools", "",
        "--allowedTools", "mcp__tracker__*", "--permission-mode", "dontAsk", "--strict-mcp-config",
        "--mcp-config", json.dumps(config), "--no-session-persistence", "--setting-sources", "",
        "--settings", '{"disableAllHooks":true}', "--output-format", "json"], cwd=folder, input=prompt,
        text=True, capture_output=True, timeout=120,
        env={k: os.environ[k] for k in ("HOME", "PATH", "USER", "TMPDIR", "CLAUDE_CONFIG_DIR",
                                        "CLAUDE_CODE_OAUTH_TOKEN") if k in os.environ})
    result.check_returncode()
    answer = json.loads(result.stdout)
    events = [json.loads(line) for line in trace.read_text().splitlines()] if trace.exists() else []
    print(json.dumps({"case": case, "events": events, "estimatedUsd": answer.get("total_cost_usd"),
                      "result": answer.get("result")}), flush=True)
    grade(case, events)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serve", choices=CASES)
    parser.add_argument("--trace", type=Path)
    parser.add_argument("--case", choices=CASES)
    args = parser.parse_args()
    if args.serve:
        server(args.serve, args.trace)
    else:
        for selected in ([args.case] if args.case else CASES):
            with tempfile.TemporaryDirectory(prefix="finding-intake-") as temporary:
                trial(selected, Path(temporary))
