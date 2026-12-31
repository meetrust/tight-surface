"""Verify preview artifacts. Stable publication requires independent acceptance and one-time owner approval."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
import zipfile

REPO = "meetrust/tight-surface"
BRANCH = "v3.0.0-preview"
NAME = "@meetrust/tight-surface"
REGISTRY = "https://registry.npmjs.org/"
RC = "3.0.0-rc.1"
STABLE = "3.0.0"
PACKAGES = {v: f"meetrust-tight-surface-{v}.tgz" for v in (RC, STABLE)}


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def github(path):
    return subprocess.check_output(["gh", "api", "--hostname", "github.com", f"repos/{REPO}/{path}"])


def checked_artifact(run_id, local, version):
    path = f"actions/runs/{run_id}"
    run = json.loads(github(path))
    head = run["head_sha"]
    attempt = run["run_attempt"]
    require(run["id"] == run_id and run["event"] == "push" and run["path"] == ".github/workflows/check.yml"
            and run["head_repository"]["full_name"] == REPO and run["head_branch"] == BRANCH
            and run["conclusion"] == "success", "Expected a successful preview push")
    tip = json.loads(github(f"git/ref/heads/{BRANCH}"))
    tree = subprocess.check_output(["git", "rev-parse", "HEAD^{tree}"], text=True).strip()
    commit = json.loads(github("git/commits/" + head))
    require(head == tip["object"]["sha"] and commit["tree"]["sha"] == tree
            and [p["sha"] for p in commit["parents"]] == ["325763118e96ea3bf3e00bacaee46556dd9d48ab"],
            "Expected the verified preview child with the local tree")
    jobs = json.loads(github(f"{path}/attempts/{attempt}/jobs"))["jobs"]
    require({j["name"]: j["conclusion"] for j in jobs} == {
        "reject / check": "success", "reject / publish": "skipped",
        "candidate / check": "success", "candidate / publish": "success",
    }, "Missing rejection or release approval in this attempt")
    name = f"packages-{head}-{attempt}"
    artifact, = json.loads(github(f"{path}/artifacts?name={name}"))["artifacts"]
    source = artifact["workflow_run"]
    require(artifact["name"] == name and not artifact["expired"] and source["id"] == run_id
            and source["head_sha"] == head, "Missing current artifact")
    approval = next(j for j in jobs if j["name"] == "candidate / publish")
    require(any(s["name"] == f"Verify artifact {artifact['id']}" and s["conclusion"] == "success"
                for s in approval["steps"]), "This artifact was not approved")
    data = github(f"actions/artifacts/{artifact['id']}/zip")
    require(artifact["digest"] == "sha256:" + hashlib.sha256(data).hexdigest(), "Artifact digest mismatch")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        require(sorted(archive.namelist()) == sorted(PACKAGES.values()), "Unexpected artifact members")
        package = archive.read(PACKAGES[version])
    require(package == local.read_bytes(), "Local and checked packages differ")
    print("Verified", head, tree, run_id, attempt, artifact["id"], NAME, version,
          hashlib.sha256(package).hexdigest(), flush=True)
    return package, artifact["id"]


def check_registry():
    require(subprocess.check_output(["npm", "--version"], text=True).strip() == "11.21.3",
            "Use the npm version checked for directory metadata")
    require(subprocess.check_output(["npm", "config", "get", "@meetrust:registry"], text=True).strip()
            in ("undefined", REGISTRY), "Unexpected @meetrust registry")

    def npm(*args):
        return json.loads(subprocess.check_output(["npm", *args, "--registry", REGISTRY, "--json"]))

    user = subprocess.check_output(["npm", "whoami", "--registry", REGISTRY], text=True).strip()
    require(user == "meetrust", "Expected the @meetrust owner")
    require(npm("access", "get", "status", NAME)[NAME] == "public"
            and npm("access", "list", "collaborators", NAME, user).get(user) == "read-write",
            "Existing package must be public and writable")
    state = npm("view", NAME, "versions", "dist-tags", "--prefer-online")
    require(STABLE not in state["versions"], "Stable version already in use")
    require(RC in state["versions"] and state["dist-tags"] == {"rc": RC, "latest": RC},
            "Expected the existing rc and latest to point to the public RC")
    require(npm("view", f"{NAME}@{RC}", "dist.integrity", "--prefer-online") ==
            "sha512-ELZ+YaJZW8jDJvXfkT8JD17yTuIfCG6hZzRIQbtOfczrC+G7h8M0+YskX/FrBIXT3cElNAgvkxbKyl8R1VLKuA==",
            "Public RC integrity changed")
    mode = subprocess.check_output(["npm", "profile", "get", "two-factor auth", "--no-json",
                                    "--registry", REGISTRY], text=True).strip()
    require(mode in ("auth-and-writes", "auth-only"), "Enable npm two-factor authentication before publishing")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=int)
    parser.add_argument("local", type=Path)
    parser.add_argument("--stable", action="store_true", help="Verify 3.0.0 up to its authorization boundary")
    parser.add_argument("--publish-once", action="store_true")
    args = parser.parse_args()
    subprocess.run(["git", "diff", "--exit-code", "--quiet", "HEAD"], check=True)
    version = STABLE if args.stable else RC
    package, artifact_id = checked_artifact(args.run, args.local, version)
    require(version == STABLE, "The RC is a comparison build only. Its version is already published.")
    filename = PACKAGES[version]
    marker = Path(subprocess.check_output(["git", "rev-parse", "--git-path", filename + ".attempt"], text=True).strip())
    require(not marker.exists(), "A publication was already attempted. Check the registry.")
    check_registry()
    with tempfile.TemporaryDirectory() as directory:
        # A TGZ argument leaks the local _resolved path into registry metadata.
        with tarfile.open(fileobj=io.BytesIO(package), mode="r:gz") as archive:
            archive.extractall(directory, filter="data")
        subprocess.run(["npm", "pack", "./package", "--offline", "--ignore-scripts", "--silent"],
                       cwd=directory, check=True)
        require((Path(directory) / filename).read_bytes() == package, "Repacked bytes differ from approved artifact")
        target = f"{NAME}@{STABLE} latest {args.run} {artifact_id} {hashlib.sha256(package).hexdigest()}"
        print("Preflight passed:", REGISTRY, "public", target, "retaining rc", RC, flush=True)
        require(args.publish_once and sys.stdin.isatty(),
                "Stopped before publication. Independent acceptance and separate owner authorization required.")
        approval = input("Owner only, after independent acceptance. Enter the authorized release statement: ")
        require(approval == "APPROVE " + target, "Release authorization missing or mismatched")
        with marker.open("x") as record:
            print(approval, file=record)
        subprocess.run(["npm", "publish", "./package", "--ignore-scripts", "--registry", REGISTRY,
                        "--access", "public", "--tag", "latest", "--fetch-retries=0", "--logs-max=0"],
                       cwd=directory, check=True)
