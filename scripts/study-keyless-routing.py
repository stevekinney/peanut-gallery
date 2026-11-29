"""Run packaged next-action fallback on fresh public packets and record the native child usage."""

from concurrent.futures import ThreadPoolExecutor
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "plugin/skills/planning/scripts/typed-judgments.ts"


def trial(case, host, folder):
    destination = folder / (case["id"] + "-" + host + ".json")
    with destination.open("x") as receipt, tempfile.TemporaryDirectory() as tmp:
        binpath = Path(tmp)
        meter = binpath / "meter.json"
        real = shutil.which(host)
        if not real:
            raise RuntimeError("missing native host " + host)
        shim = binpath / host
        body = """import json, subprocess, sys
cmd=[REAL,*sys.argv[1:]]
if HOST=='claude':
    cmd.extend(['--max-budget-usd','0.06'])
else:
    cmd.insert(-1,'--json')
child=subprocess.run(cmd,input=sys.stdin.buffer.read(),capture_output=True)
if child.returncode==0:
    data=child.stdout.decode()
    if HOST=='claude':
        result=json.loads(data)
        usage={'usage':result.get('usage'),'usd':result.get('total_cost_usd')}
    else:
        turns=[e for line in data.splitlines() if (e:=json.loads(line)).get('type')=='turn.completed']
        usage={'usage':turns[-1]['usage'] if turns else None}
    with open(METER,'w') as out: json.dump(usage,out)
sys.stdout.buffer.write(child.stdout)
sys.stderr.buffer.write(child.stderr)
sys.exit(child.returncode)
"""
        shim.write_text(
            "#!"
            + sys.executable
            + "\n"
            + body.replace("REAL", repr(real))
            .replace("HOST", repr(host))
            .replace("METER", repr(str(meter)))
        )
        shim.chmod(0o700)
        env = {
            k: v
            for k, v in os.environ.items()
            if k
            in [
                "HOME",
                "USER",
                "PATH",
                "LANG",
                "TMPDIR",
                "CODEX_HOME",
                "CLAUDE_CONFIG_DIR",
                "CLAUDE_CODE_OAUTH_TOKEN",
            ]
        }
        env["PATH"] = str(binpath) + os.pathsep + env["PATH"]
        proc = subprocess.run(
            ["node", str(SCRIPT), "--host", host, "--next-action", "--allow-jev", "--allow-openrouter"],
            env=env,
            input=json.dumps({"state": case["packet"]}),
            capture_output=True,
            text=True,
        )
        result = json.loads(proc.stdout)
        assert proc.stderr == ""
        assert [a["status"] for a in result["attempts"][:2]] == ["skipped", "skipped"]
        measured = json.loads(meter.read_text()) if meter.exists() else {}
        json.dump(
            dict(
                id=case["id"],
                expected=case["reason"],
                host=host,
                exit=proc.returncode,
                receipt=result,
                **measured,
            ),
            receipt,
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--live", required=True, action="store_true")
    args = parser.parse_args()
    args.folder.mkdir(parents=True, exist_ok=True)
    rows = json.loads((ROOT / "evaluations/native-effort-holdouts.json").read_text())
    assert len(rows) == 22
    jobs = [(r, h, args.folder) for r in rows for h in ["claude", "codex"]]
    with ThreadPoolExecutor(3) as workers:
        list(workers.map(lambda job: trial(*job), jobs))
