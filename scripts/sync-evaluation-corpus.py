"""Mirror the private Agentic Engineering research into the ignored local corpus."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import sys
import tarfile
import tempfile

REPOSITORY = Path(__file__).resolve().parents[1]
DESTINATION = REPOSITORY / "evaluations/corpus"
SKIP = {".git", ".Trash", ".DS_Store", "Thumbs.db", "__MACOSX", "node_modules", "__pycache__"}


def excluded(path):
    return any(part in SKIP or part.startswith("._") for part in path.parts)


def stage_snapshot(source, stage):
    paths = set()
    archives = []

    def add(relative, stream):
        if relative in paths:
            raise ValueError(f"duplicate source path {relative}")
        target = stage / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("xb") as handle:
            shutil.copyfileobj(stream, handle)
        paths.add(relative)

    def visit(directory):
        for item in sorted(directory.iterdir()):
            relative = item.relative_to(source)
            if excluded(relative):
                continue
            if item.is_symlink():
                raise ValueError(f"unexpected symbolic link {relative}")
            if item.is_dir():
                visit(item)
            elif item.is_file():
                with item.open("rb") as stream:
                    add(relative, stream)
                if item.name.endswith((".tar.gz", ".tgz")):
                    archives.append(relative)
            else:
                raise ValueError(f"unsupported source entry {relative}")

    visit(source)
    originals = len(paths)
    for archive in archives:
        expanded = Path("archives") / archive.parent / archive.name.removesuffix(".tar.gz").removesuffix(".tgz")
        with tarfile.open(stage / archive, "r:gz") as source_archive:
            for entry in source_archive:
                relative = PurePosixPath(entry.name)
                if relative.is_absolute() or ".." in relative.parts or "\\" in entry.name:
                    raise ValueError("unsafe archive path")
                if not entry.isdir() and not entry.isfile():
                    raise ValueError("unsupported archive member type")
                if entry.isdir() or excluded(relative):
                    continue
                with source_archive.extractfile(entry) as stream:
                    add(expanded / relative, stream)
    return paths, originals, len(archives)


def sync(source, check):
    if DESTINATION.resolve() != DESTINATION:
        raise ValueError("the corpus must be a local directory without symbolic links")
    subprocess.run(["git", "check-ignore", "--no-index", "-q", "evaluations/corpus/probe"],
                   cwd=REPOSITORY, check=True)
    if subprocess.check_output(["git", "ls-files", "-z", "--", "evaluations/corpus"], cwd=REPOSITORY):
        raise ValueError("the private corpus has tracked files")
    if (not (source / "Archive/Research").is_dir()
            or not (source / "Design Review Examples and Antipatterns").is_dir()
            or source == DESTINATION or source in DESTINATION.parents or DESTINATION in source.parents):
        raise ValueError("supply the separate Agentic Engineering research directory")
    with tempfile.TemporaryDirectory(prefix="peanut-gallery-import-") as temporary:
        stage = Path(temporary)
        paths, originals, archives = stage_snapshot(source, stage)
        missing = []
        fingerprint = hashlib.sha256()
        parents = set()
        for relative in sorted(paths):
            target = DESTINATION / relative
            if target.parent not in parents:
                if target.parent.resolve() != target.parent:
                    raise ValueError(f"symbolic link in destination path {relative}")
                parents.add(target.parent)
            if target.is_symlink():
                raise ValueError(f"unexpected destination link {relative}")
            contents = (stage / relative).read_bytes()
            fingerprint.update(os.fsencode(relative) + b"\0" + hashlib.sha256(contents).digest())
            if not target.exists():
                missing.append(relative)
            elif not target.is_file() or target.read_bytes() != contents:
                raise ValueError(f"local copy differs: {relative}. Save the existing copy before refreshing.")
        if check and missing:
            raise ValueError(f"missing {len(missing)} corpus files")
        if missing:
            DESTINATION.mkdir(mode=0o700, parents=True, exist_ok=True)
        for relative in missing:
            target = DESTINATION / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            # Link a fully written file atomically without replacing an existing local edit.
            with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as handle:
                temporary_file = Path(handle.name)
                try:
                    with (stage / relative).open("rb") as data:
                        shutil.copyfileobj(data, handle)
                    handle.flush()
                    os.link(temporary_file, target)
                finally:
                    temporary_file.unlink(missing_ok=True)
        print(json.dumps({"source_files": originals, "expanded_files": len(paths) - originals,
                          "images": sum(p.suffix.lower() in (".png", ".jpg", ".jpeg", ".gif", ".webp") for p in paths),
                          "archives": archives, "sha256": fingerprint.hexdigest()}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--check", action="store_true", help="compare every source and archive member without writing")
    args = parser.parse_args()
    sync(args.source.resolve(strict=True), args.check)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, tarfile.TarError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
