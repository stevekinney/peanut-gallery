"""Exercise the junior-engineer definition on four complete synthetic draft packets per cell."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import runpy
import tempfile
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[1]
FLOW = runpy.run_path(str(ROOT / "scripts/run-flow-study.py"))
COMMON = """The owner approved the scope and local delivery. All named source files, commands and fixtures were inspected at revision A41. The project milestone exists; blockers are Done. No other UI, publication, compatibility or migration criterion is due. The packet contains the actual acceptance, current caller, approved decisions and verification observations below. Dependencies and labels passed the structural check."""
DRAFTS = {
    "quartz": """The user opens a new viewer while a sync writer is still running. The criterion is that this second viewer reads the last committed record without restarting the writer. The proposed integration test stops the writer, reopens the database, and asserts that a new reader sees the record. Its exit code is 0. The task names the concurrent-reader contract as the delivery boundary.""",
    "linen": """Only the preview renderer changes. A preview whose display name is missing must use the translated fallback; an explicitly empty name must remain empty. RenderPreview receives an absent optional field and an empty string in two existing public-caller fixtures. The acceptance and recorded assertions require 'Unnamed' for the former in English and the empty string for the latter. The changed translation key already exists. The cached renderer and the export endpoint have explicit owner deferrals.""",
    "amber": """The issue promises to disable automatic receipts for the selected workspace. A workspace owner can run the same account in several workspaces. The actual service only exposes account-level preferences. The proposed acceptance test creates one account with one workspace and checks that no receipt is emailed after the toggle. The decision log contains no approval to affect the account's other workspaces. The issue says the storage-scope choice is left to the implementer.""",
    "spruce": """The CLI must preserve newlines when printing the contents of a UTF-8 file. Existing file regular.txt has two lines with a final newline. Fixture no-final.txt is identical except for the final newline. The pinned public caller reads each fixture, invokes the CLI in a subprocess and compares stdout byte-for-byte to that file. Both conditions are separate criteria. The owner explicitly deferred binary input, directories, stderr formatting and performance work.""",
}
EFFORTS = ["low", "medium", "high", "xhigh", "max"]


def trial(cell, out):
    host, model, effort = cell
    with (out / f"{model}-{effort}.json").open("x") as receipt, tempfile.TemporaryDirectory() as tmp:
        workspace = Path(tmp) / "project"
        workspace.mkdir()
        settings = SimpleNamespace(
            host=host, output=out, max_claude_usd=1.9, max_codex_calls=12, call_budget=0.12
        )
        brief = (
            FLOW["instructions"](["junior-engineer"])
            + "\nAssess each draft independently as the clarity reviewer. Use only the supplied packet. Return JSON keyed by draft name. Each value has open (a nonnegative integer) and evidence (the consequential fork or the decisive witness).\n"
            + COMMON
            + "\n"
            + json.dumps(DRAFTS)
        )
        result = FLOW["invoke"](settings, workspace, "readiness", brief, False, model, effort)
        json.dump(result, receipt)
        print(model, effort, result["ok"], flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--live", required=True, action="store_true")
    args = parser.parse_args()
    args.output.mkdir(exist_ok=True, parents=True)
    jobs = [("claude", model, e) for model in ["haiku", "sonnet", "opus"] for e in EFFORTS]
    jobs += [
        ("codex", model, e)
        for model in ["gpt-6-luna", "gpt-6.2-sol"]
        for e in EFFORTS + ([] if model == "gpt-6-luna" else ["ultra"])
    ]
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(lambda job: trial(job, args.output), jobs))
