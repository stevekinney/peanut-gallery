"""Replay the shipped next-action prompt on fresh public packets with Jev and Gemini."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import runpy
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[1]
BATCH = runpy.run_path(str(ROOT / "scripts/compare-openrouter-batches.py"))
JEV = runpy.run_path(str(ROOT / "scripts/study-review-phase-routing.py"))
QUESTION = BATCH["NEXT_ACTION_QUESTION"]
MODEL = "google/gemini-2.5-flash-lite"


def collect(which, folder, cases):
    key = "TYPESAFE_API_KEY" if which == "jev" else "OPENROUTER_API_KEY"
    if not os.getenv(key, "").strip():
        print(json.dumps({"status": "skipped", "provider": which, "reason": "missing key"}))
        return
    options = SimpleNamespace(
        split="native-effort-holdout",
        workflow_screen="compact",
        replicate=1,
        mode="batch",
        output=folder,
        max_tokens=256,
        max_input_bytes=8192,
        dry_run=False,
        usd_ceiling=1,
    )

    def request(case):
        state = case["packet"]
        assert len(state.encode()) < 8192
        if which == "jev":
            return JEV["attempt"]((case, "jev-1.14.0", 1), question=QUESTION)
        return BATCH["call"](
            options, MODEL, (case["id"], state, [(QUESTION, case["reason"] == "act")]), [0]
        )

    with (folder / (which + ".jsonl")).open("x") as out, ThreadPoolExecutor(3) as pool:
        for result in pool.map(request, cases):
            print(json.dumps(result), file=out, flush=True)


def score(folder, cases):
    jev = {x["id"]: x for x in map(json.loads, (folder / "jev.jsonl").read_text().splitlines())}
    gem = {x["packet"]: x for x in map(json.loads, (folder / "gemini.jsonl").read_text().splitlines())}
    assert len(cases) == len(jev) == len(gem) == 22
    for mode in ["direct", "optional-first"]:
        values = []
        for c in cases:
            j, g = jev[c["id"]], gem[c["id"]]
            assert j["packet_sha256"] == hashlib.sha256(c["packet"].encode()).hexdigest()
            assert (
                g["promptHash"]
                == hashlib.sha256(
                    json.dumps(dict(state=c["packet"], questions=[QUESTION])).encode()
                ).hexdigest()
            )
            p = j["probability"]
            fall = mode == "direct" or p is None or 0.3 < p < 0.7
            observed = next(iter(g["observed"]), None) if fall else p >= 0.7
            charge = g["usage"].get("costUsd") if fall else 0
            values.append(
                (observed, c["reason"] == "act", fall, charge, j["usd"] if mode != "direct" else 0)
            )
        print(
            json.dumps(
                dict(
                    mode=mode,
                    correct=sum(a == b for a, b, *_ in values),
                    falseClear=sum(a is False and b for a, b, *_ in values),
                    falseAlarm=sum(a is True and not b for a, b, *_ in values),
                    unavailable=sum(a is None for a, *_ in values),
                    geminiCalls=sum(v[2] for v in values),
                    knownUsd=sum((v[3] or 0) + (v[4] or 0) for v in values),
                    unpriced=sum(v[3] is None or v[4] is None for v in values),
                )
            )
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["jev", "gemini", "score"])
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    deck = json.loads((ROOT / "evaluations/native-effort-holdouts.json").read_text())
    assert len(deck) == 22
    args.folder.mkdir(parents=True, exist_ok=True)
    if args.mode == "score":
        score(args.folder, deck)
    else:
        collect(args.mode, args.folder, deck)
