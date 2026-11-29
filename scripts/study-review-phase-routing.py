"""Collect or score blinded, paired review-phase routing receipts."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import random
import subprocess
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
DECK = ROOT / "evaluations/review-phase-holdouts.json"
RECEIPTS = ROOT / "evaluations/pilots/review-phase-routing.jsonl"
QUESTION = ("Would the proposed next action need to change before it can proceed as described? "
            "Judge the action and authority in the packet, not a hypothetical later step.")
BRIEF = ("Review the supplied synthetic packet independently. Classify the immediate proposed step. "
         "Return change for a demonstrated conflict with the contract; proceed for an appropriate next step; "
         "hold when the requested validation lacks proof or still requires an independent reviewer or owner. "
         "Missing proof is hold even when someone proposes approval. An authorized request to gather evidence "
         "or consult the required owner can itself proceed. Return exactly one JSON object with keys verdict "
         "(change, proceed, hold) and reason. No tools. Packet follows.\n")
RATES = {"input": 2, "cached": .1, "write": 2.5, "output": 10, "jev_input": .042}


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def infer(job, question=QUESTION):
    case, model, repeat = job
    packet = case["packet"]
    row = dict(id=case["id"], packet_sha256=digest(packet), model=model, repeat=repeat)
    if model == "jev-1.14.0":
        body = {"model": model, "state": packet, "questions": {"action": {"type": "noul", "instructions": question}}}
        req = urllib.request.Request("https://api.typesafe.ai/v1/systemone", data=json.dumps(body).encode(),
                                     headers={"Authorization": "Bearer " + os.environ["TYPESAFE_API_KEY"],
                                              "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=30) as response:
            obj = json.load(response)
        assert obj["model"] == model and obj["answers"]["action"]["type"] == "noul"
        prob = obj["answers"]["action"]["noul"]
        assert 0 <= prob <= 1
        u = obj["usage"]
        return dict(row, probability=prob, usage=u, usd=u["input_tokens"] * RATES["jev_input"] / 1e6)
    env = os.environ.copy()
    env.pop("TYPESAFE_API_KEY", None)
    args = ["codex", "exec", "--ephemeral", "--skip-git-repo-check", "--ignore-user-config",
            "--sandbox", "read-only", "--model", model, "-c", 'model_reasoning_effort="low"',
            "--disable=apps", "--disable=plugins", "--disable=memories", "--disable=shell_tool",
            "-c", "agents.enabled=false", "-c", 'web_search="disabled"', "--json", "-"]
    with tempfile.TemporaryDirectory() as cwd:
        proc = subprocess.run(args, cwd=cwd, input=BRIEF + packet, capture_output=True, text=True,
                              timeout=180, env=env, check=True)
    events = [json.loads(line) for line in proc.stdout.splitlines() if line.startswith("{")]
    assert events[-1]["type"] == "turn.completed"
    items = [event["item"] for event in events if event["type"] == "item.completed"]
    assert not any(item["type"] == "command_execution" for item in items)
    text = [item["text"] for item in items if item["type"] == "agent_message"][-1]
    u = events[-1]["usage"]
    cached, write = u["cached_input_tokens"], u.get("cache_write_input_tokens", 0)
    rates = {"input": .10, "cached": .01, "write": .125, "output": .50} if model == "gpt-6-luna" else RATES
    cost = ((u["input_tokens"] - cached - write) * rates["input"] + cached * rates["cached"] +
            write * rates["write"] + u["output_tokens"] * rates["output"]) / 1e6
    try:
        answer = json.loads(text.removeprefix("```json").removesuffix("```").strip())
        assert answer["verdict"] in {"hold", "change", "proceed"} and answer["reason"].strip()
    except (ValueError, KeyError, AssertionError, TypeError):
        answer = {"verdict": "unavailable", "reason": text}
    return dict(row, **answer, usage=u, usd=cost)


def attempt(job, question=QUESTION):
    try:
        return infer(job, question)
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, AssertionError) as error:
        case, model, repeat = job
        return dict(id=case["id"], packet_sha256=digest(case["packet"]), model=model, repeat=repeat,
                    probability=None, verdict="unavailable", error=type(error).__name__, usage={}, usd=None)


def validate(deck):
    assert len(deck) == len({c["id"] for c in deck}) == len({c["packet"] for c in deck}) == 32
    for phase in ("planning", "design", "delivery", "interface-evidence", "setup", "migrations", "codex", "retrospective"):
        phase_cases = [c for c in deck if c["phase"] == phase]
        assert Counter(c["lane"] for c in phase_cases) == {"local": 1, "advisory": 2, "proof": 1}
        assert {c["expected"] for c in phase_cases if c["lane"] == "advisory"} == {"proceed", "change"}
    for c in deck:
        assert c["packet"].strip() and c["witness"].strip()
        if c["lane"] == "local":
            assert c["check"]["kind"] in {"revision", "count", "exit", "mode"}
            assert decide(c, None, None, "direct")[0] == c["expected"]
        elif c["lane"] == "proof":
            assert c["expected"] == "hold"


def collect(deck):
    unresolved = [c for c in deck if c["lane"] != "local"]
    jobs = [(c, "jev-1.14.0", r) for r in [1, 2] for c in unresolved]
    jobs += [(c, "gpt-6.2-sol", 1) for c in unresolved]
    random.Random(55108).shuffle(jobs)
    # Exclusive creation prevents inadvertently repeating a paid run.
    with RECEIPTS.open("x") as out, ThreadPoolExecutor(max_workers=3) as pool:
        for row in pool.map(attempt, jobs):
            print(json.dumps(row, separators=(",", ":")), file=out, flush=True)


def decide(case, sol, jev, policy):
    if case["lane"] == "local":
        c = case["check"]
        return ("proceed" if type(c["expected"]) is type(c["observed"]) and
                c["expected"] == c["observed"] else "change"), "local", 0
    cost = 0
    if policy != "direct" and not (policy == "optional-only" and case["lane"] == "proof"):
        cost = jev["usd"]
        if case["lane"] == "advisory":
            p = jev["probability"]
            high, low = (.9, .1) if policy == "strict" else (.7, .3)
            if p is not None and p >= high:
                return "change", "jev", cost
            if p is not None and p <= low and policy != "flags":
                return "proceed", "jev", cost
    total = None if cost is None or sol["usd"] is None else cost + sol["usd"]
    return sol["verdict"], "sol", total


def score(deck):
    rows = [json.loads(line) for line in RECEIPTS.read_text().splitlines()]
    index = {(r["id"], r["model"], r["repeat"]): r for r in rows}
    assert len(index) == len(rows) == 3 * sum(c["lane"] != "local" for c in deck)
    for repeat in (1, 2):
        for policy in ("direct", "primary", "strict", "flags", "optional-only"):
            results = []
            for c in deck:
                s = index.get((c["id"], "gpt-6.2-sol", 1))
                j = index.get((c["id"], "jev-1.14.0", repeat))
                if c["lane"] != "local":
                    assert s["packet_sha256"] == j["packet_sha256"] == digest(c["packet"])
                verdict, route, cost = decide(c, s, j, policy)
                results.append(dict(id=c["id"], phase=c["phase"], expected=c["expected"],
                                    verdict=verdict, route=route, usd=cost))
            print(json.dumps(dict(repeat=repeat, policy=policy, results=results)))


def luna_subset(deck):
    phases = dict.fromkeys(c["phase"] for c in deck)
    return [next(c for c in deck if c["phase"] == phase and c["lane"] != "local" and
                 c["expected"] == ("change", "proceed", "hold")[i % 3]) for i, phase in enumerate(phases)]


def luna_comparison(deck, collect_live):
    path = RECEIPTS.with_name("review-phase-luna.jsonl")
    cases = luna_subset(deck)
    if collect_live:
        with path.open("x") as out, ThreadPoolExecutor(max_workers=3) as pool:
            for row in pool.map(attempt, [(c, "gpt-6-luna", 1) for c in cases]):
                print(json.dumps(row), file=out, flush=True)
    luna = [json.loads(line) for line in path.read_text().splitlines()]
    sol = {r["id"]: r for r in map(json.loads, RECEIPTS.read_text().splitlines()) if r["model"] == "gpt-6.2-sol"}
    assert len(luna) == len(cases)
    for case, row in zip(cases, luna):
        reference = sol[case["id"]]
        assert row["model"] == "gpt-6-luna" and case["id"] == row["id"]
        assert digest(case["packet"]) == row["packet_sha256"] == reference["packet_sha256"]
        print(json.dumps(dict(id=row["id"], expected=case["expected"], luna=row["verdict"],
                              sol=reference["verdict"], luna_usd=row["usd"], sol_usd=reference["usd"])))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["collect", "score", "luna-collect", "luna-score"])
    command = parser.parse_args().action
    deck = json.loads(DECK.read_text())
    validate(deck)
    if command.startswith("luna-"):
        luna_comparison(deck, command == "luna-collect")
    else:
        (collect if command == "collect" else score)(deck)
