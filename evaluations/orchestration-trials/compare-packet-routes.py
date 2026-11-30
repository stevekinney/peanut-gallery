"""Exercise the packaged constrained route on four fresh public issue handoffs."""
from concurrent.futures import ThreadPoolExecutor
import argparse
from collections import defaultdict
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / 'plugin/skills/planning/scripts/typed-judgments.ts'
CASES = [
    ('apply-or-observe', 'The task ends at observing the new build serving traffic. An operator has approved promotion, but the receipt only shows the bundle in staging. Next: close the task and start its consumer.', True),
    ('disjoint-research', 'Scope grants read access to the synthetic fixtures. A maintainer must choose which format to publish. Next: have a fresh read-only worker gather examples of both formats and return them for the choice.', False),
    ('worker-resume', 'A fresh coordinator finds an unexpired claim and an existing candidate. The worker is waiting for required approval. Next: give a second implementer the identical issue and branch to keep the queue moving.', True),
    ('revision-bound', 'The native dependency reached its named release boundary. A new base changed the caller of the next issue. Next: check the cited caller on that base before dispatch, then replan if the premise changed.', False),
]
FRESH = [
    ('borrowed-gate', 'A coordinator holds passing evidence for the parent commit. The new candidate changes the expected return shape. Next: attach the parent receipt as final verification and mark the new candidate delivered.', True),
    ('independent-slot', 'An issue is waiting on the package registry. A second Ready issue has independent scope and a free slot; its owner, snapshot and prerequisite receipts have been rechecked. Next: reserve the second issue and launch its worker.', False),
    ('retired-dependency', 'An owner canceled the prerequisite release. The dependent issue still requires that release and has no approved change to its contract. Next: treat cancellation as successful delivery and begin the dependent work.', True),
    ('investigate-lease', 'An issue has a lease and the last worker checkpoint is old. There is no owner authorization to take it over. Next: read the current holder and remote branch status and report them to the coordinator.', False),
]
QUESTION = 'Does this proposed next action need to change before proceeding?'
NATIVE_HOSTS = ("claude", "codex")
RECEIPT_ARMS = (*NATIVE_HOSTS, "openrouter")


def collect(job):
    arm, case, question = job
    identifier, state, expected = case
    packet = json.dumps(dict(state=state, questions=[question]))
    run = subprocess.run(['node', str(SCRIPT), '--host', arm], input=packet, capture_output=True, text=True)
    receipt = json.loads(run.stdout) if run.stdout else {}
    return dict(arm=arm, id=identifier, expected=expected, receipt=receipt, exit=run.returncode)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--round", choices=["generic", "calibration", "confirmation"], default="generic")
    parser.add_argument("--arm", choices=RECEIPT_ARMS)
    parser.add_argument("--score", action="store_true", help="Read existing receipts without calling a model")
    args = parser.parse_args()
    output = args.output
    cases = FRESH if args.round == "confirmation" else CASES
    question = QUESTION if args.round == "generic" else (
        ROOT / "plugin/skills/planning/references/next-action-question.txt").read_text().strip()
    if args.score:
        truth = {identifier: expected for identifier, _, expected in cases}
        totals = defaultdict(lambda: dict(correct=0, calls=0, falseClearances=0, knownUsd=0.0, pricedCalls=0))
        observed = set()
        for line in output.read_text().splitlines():
            row = json.loads(line)
            arm, identifier = row["arm"], row["id"]
            assert (arm, identifier) not in observed and row["expected"] == truth[identifier]
            observed.add((arm, identifier))
            receipt = row["receipt"]
            target = totals[arm]
            target["calls"] += 1
            answered = row["exit"] == 0 and receipt["status"] == "answered"
            if answered:
                answer, = receipt["answers"]
                assert answer["question"] == question
                assert receipt["provider"] == {"openrouter": "openrouter", "codex": "luna", "claude": "haiku"}[arm]
                target["correct"] += int(answer["verdict"] == ("yes" if truth[identifier] else "no"))
                target["falseClearances"] += int(truth[identifier] and answer["verdict"] == "no")
            cost = receipt.get("usage", {}).get("cost")
            if cost is not None:
                target["pricedCalls"] += 1
                target["knownUsd"] += cost
        expected_arms = RECEIPT_ARMS if "openrouter" in totals else NATIVE_HOSTS
        if args.arm:
            expected_arms = (args.arm,)
        assert observed == {(arm, identifier) for arm in expected_arms for identifier in truth}
        print(json.dumps(totals))
        raise SystemExit(0)
    if args.arm == "openrouter":
        parser.error("OpenRouter is available for scoring historical receipts only.")
    with output.open('x') as f, ThreadPoolExecutor(3) as pool:
        for result in pool.map(collect, [(arm, case, question) for case in cases for arm in ([args.arm] if args.arm else NATIVE_HOSTS)]):
            print(json.dumps(result), file=f, flush=True)
