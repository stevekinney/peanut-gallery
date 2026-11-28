"""Compare separate and grouped candidate checks on the same public fixture in local Git."""
import json
from pathlib import Path
import subprocess
import tempfile


def command(root, *args):
    return subprocess.check_output(args, cwd=root, text=True).strip()


def commit(root, paths, title):
    command(root, "git", "add", "--", *paths)
    command(root, "git", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
            "commit", "--quiet", "-m", title)
    return command(root, "git", "rev-parse", "HEAD")


def compare(groups):
    with tempfile.TemporaryDirectory() as temporary:
        root = Path(temporary)
        command(root, "git", "init", "-q")
        names = ["left", "right", "separate"]
        for name in names:
            (root / name).write_text("old")
        commit(root, names, "Initial fixture")
        receipts = []
        integrated = set()
        for group in groups:
            for name in group:
                (root / name).write_text("new")
            head = commit(root, group, "Candidate " + " ".join(group))
            integrated.update(group)
            # The full gate opens all blobs by candidate SHA. Every issue retains its own assertion.
            for name in names:
                assert command(root, "git", "show", head + ":" + name) == ("new" if name in integrated else "old")
            receipts.append({"issues": group, "criteria": len(group), "fullGateInvocations": 1})
        return command(root, "git", "rev-parse", "HEAD^{tree}"), receipts


if __name__ == "__main__":
    individual, baseline = compare([["left"], ["right"], ["separate"]])
    combined, batched = compare([["left", "right"], ["separate"]])
    assert individual == combined
    print(json.dumps({"sameFinalTree": individual, "individual": baseline, "compatibleBatch": batched}))
