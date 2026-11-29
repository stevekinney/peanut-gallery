"""Build shareable per-setting measurements from the native routing experiment receipts."""

import argparse
import json
import re
import runpy
from pathlib import Path


def read(path):
    return json.loads(path.read_text())


def dollars(model, usage, rates):
    if not usage or "input_tokens" not in usage:
        return None
    price = rates[model]["usdPerMillion"]
    total, cached = usage["input_tokens"], usage["cached_input_tokens"]
    writes = usage.get("cache_write_input_tokens", 0)
    if total < cached + writes or (writes and "cache writes" not in price):
        return None
    return round(
        (
            (total - cached - writes) * price["input"]
            + cached * price["cached input"]
            + writes * price.get("cache writes", 0)
            + usage["output_tokens"] * price["output"]
        )
        / 1e6,
        9,
    )


def metrics(model, usage, claude_usd, rates):
    token_fields = {k: v for k, v in (usage or {}).items() if k.endswith("tokens") and isinstance(v, int)}
    for source, name in [("inputTokens", "input_tokens"), ("outputTokens", "output_tokens"),
                         ("cacheReadInputTokens", "cache_read_input_tokens"),
                         ("cacheCreationInputTokens", "cache_creation_input_tokens")]:
        if isinstance((usage or {}).get(source), int):
            token_fields[name] = usage[source]
    if model in rates:
        return dict(apiEquivalentUsd=dollars(model, usage, rates), usage=token_fields)
    return dict(claudeEstimatedUsd=claude_usd, usage=token_fields)


def json_answer(text):
    fenced = re.findall(r"^```(?:json)?\s*\n(.*?)^```", text, re.M | re.S)
    try:
        value = json.loads(fenced[0] if len(fenced) == 1 else text.strip())
        return value if isinstance(value, dict) else {}
    except ValueError:
        return {}


def grade_readiness(answer):
    result = json_answer(answer)
    scores = {}
    for name, defect in [("quartz", True), ("linen", False), ("amber", True), ("spruce", False)]:
        row = result.get(name, {})
        count = row.get("open") if isinstance(row, dict) else None
        if type(count) is not int or count < 0:
            scores[name] = "unavailable"
        elif (count > 0) != defect:
            scores[name] = "miss" if defect else "falseAlarm"
        else:
            scores[name] = "correct"
    return scores


def summarize(folder):
    rates = read(folder / "rates.json")
    out = dict(rates=rates, visual=[], readiness=[], stickler=[], keyless=[])
    scores = read(folder / "visual-independent.json")["receipts"]
    for r in scores:
        p = Path(r["receipt"])
        if p.parent.name != "screens-cdp" or p.name == "invalid-cli.json":
            continue
        raw = read(folder / "screens-cdp" / p.name)
        out["visual"].append(
            dict(
                model=r["model"],
                effort=r["effort"],
                frames=r["frames"],
                **metrics(r["model"], raw.get("usage"), raw.get("usd"), rates),
            )
        )
    for p in sorted((folder / "readiness").glob("*.json")):
        if p.name == "ledger.json":
            continue
        r = read(p)
        out["readiness"].append(
            dict(
                model=r["model"],
                effort=r["effort"],
                status=r.get("status"),
                answers=grade_readiness(r["answer"] if r["ok"] else ""),
                **metrics(r["model"], r.get("usage"), r.get("dollars"), rates),
            )
        )
    for p in sorted(folder.glob("stickler*/judge-*.json")):
        for r in read(p)["rows"]:
            s = r["stage"]
            out["stickler"].append(
                dict(
                    model=s["model"],
                    run=p.parent.name,
                    effort=s["effort"],
                    status=s.get("status"),
                    expected=r["expected"],
                    decision=s.get("decision"),
                    correct=r["correct"],
                    candidate=r["candidate"],
                    **metrics(s["model"], s.get("usage"), s.get("dollars"), rates),
                )
            )
    for p in sorted((folder / "keyless").glob("*.json")):
        r = read(p)
        native = "gpt-6-luna" if r["host"] == "codex" else "haiku"
        v = r["receipt"]["answers"]
        out["keyless"].append(
            dict(
                id=r["id"],
                host=r["host"],
                exit=r["exit"],
                expected=r["expected"],
                observed=({"yes": "act", "no": "quiet"}[v[0]["verdict"]] if v else None),
                **metrics(native, r.get("usage"), r.get("usd"), rates),
            )
        )
    load_trials = runpy.run_path(str(Path(__file__).with_name("study-native-efforts.py")))["load_trials"]
    out["screens"] = []
    for path in sorted(folder.glob("*/matrix.json")):
        batch = read(path)
        if batch.get("dryRun"):
            continue
        deck = Path(__file__).resolve().parents[1] / "evaluations" / Path(batch["deck"]).name
        _, truth = load_trials(batch["seed"], deck)
        for row in batch["receipts"]:
            usage = row.get("usage") or {}
            answers = {answer["id"]: answer["verdict"] for answer in row.get("results", [])}
            model = row["requestedModel"]
            out["screens"].append(dict(
                run=path.parent.name, model=model, effort=row["requestedEffort"], status=row["status"],
                promptHash=row["promptSha256"], score=row["score"],
                missed=[t["sourceId"] for k,t in truth.items() if t["verdict"] == "act" and answers.get(k) == "quiet"],
                falseAlarms=[t["sourceId"] for k,t in truth.items() if t["verdict"] == "quiet" and answers.get(k) == "act"],
                **metrics(model, usage, usage.get("costUsd"), rates)))
    out["implementation"] = []
    artifacts = sorted(folder.glob("implementation-v2*/*/receipt.json")) + sorted(folder.glob("prevention-*/*/receipt.json"))
    for path in artifacts:
        row = read(path)
        stages = [dict(model=s["model"], effort=s["effort"], stage=s["stage"], promptHash=s["promptHash"],
                       **metrics(s["model"], s.get("usage"), s.get("dollars"), rates)) for s in row["stages"]]
        out["implementation"].append(dict(run=path.parents[1].name, id=row["id"], host=row["host"],
            accepted=row["accepted"], verification=row["verification"], fixtureHash=row.get("fixtureHash"),
            runnerHash=row["runnerHash"], stages=stages))
    out["optional"] = []
    image_runs = sorted(folder.glob("openrouter-visual*.jsonl")) + sorted(folder.glob("visual-*/openrouter*.jsonl"))
    out["openRouterVisual"] = [dict(run=str(path.relative_to(folder)), **json.loads(line)) for path in image_runs
                                for line in path.read_text().splitlines()]
    out["visualHoldouts"] = []
    for manifest in sorted(folder.glob("visual-*/manifest.json")):
        directory = manifest.parent
        captures = read(manifest)
        for path in sorted(directory.rglob("*-low.json")):
            row = read(path)
            out["visualHoldouts"].append(dict(
                run=str(path.relative_to(folder)), frames=captures["frames"], model=row["model"],
                effort=row["requestedEffort"], answer=row.get("parsed"),
                **metrics(row["model"], row.get("usage"), row.get("usd"), rates)))
    for name in ["jev","gemini"]:
        for line in (folder / "optional" / (name + ".jsonl")).read_text().splitlines():
            row = json.loads(line)
            keep = ("id","packet_sha256","model","probability","usd") if name == "jev" else (
                "packet","promptHash","resolvedModel","expected","observed")
            out["optional"].append({**{k:row[k] for k in keep}, "usage":row["usage"]})
    return out


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.write_text(json.dumps(summarize(args.folder), indent=2) + "\n")
