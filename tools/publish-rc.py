"""Verify a release tarball from the preview run. Only the RC has write authorization."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import subprocess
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
            and [p["sha"] for p in commit["parents"]] == ["512c4447e12a91027617c36f2a4f78df9afdad4d"],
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
    return package


def check_registry():
    require(subprocess.check_output(["npm", "config", "get", "@meetrust:registry"], text=True).strip()
            in ("undefined", REGISTRY), "Unexpected @meetrust registry")

    def npm(*args):
        return json.loads(subprocess.check_output(["npm", *args, "--registry", REGISTRY, "--json"]))

    def access(*args):
        return subprocess.check_output(["npm", "access", "list", *args, "--registry", REGISTRY, "--no-json"],
                                       text=True).strip()

    user = subprocess.check_output(["npm", "whoami", "--registry", REGISTRY], text=True).strip()
    require(user == "meetrust" or npm("org", "ls", "meetrust", user).get(user) == "owner",
            "The authenticated user must control @meetrust")
    view = subprocess.run(["npm", "view", NAME, "versions", "dist-tags", "--registry", REGISTRY, "--json"],
                          stdout=subprocess.PIPE)
    state = json.loads(view.stdout)
    if view.returncode:
        require(state["error"]["code"] == "E404" and not access("packages", "meetrust", NAME),
                "Cannot establish package availability")
    else:
        require(npm("access", "get", "status", NAME)[NAME] == "public"
                and access("collaborators", NAME, user) == f"{user}: read-write",
                "Existing package must be public and writable")
        require(RC not in state["versions"] and "rc" not in state["dist-tags"], "Version or tag in use")
    print(user, NAME, RC, REGISTRY, "public", "rc", state.get("dist-tags", {}), flush=True)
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
    package = checked_artifact(args.run, args.local, version)
    require(version == RC, "Stable package verified. Separate release authorization required.")
    filename = PACKAGES[version]
    marker = Path(subprocess.check_output(["git", "rev-parse", "--git-path", filename + ".attempt"], text=True).strip())
    require(not marker.exists(), "A publication was already attempted. Check the registry.")
    check_registry()
    if args.publish_once:
        with tempfile.TemporaryDirectory() as directory:
            (Path(directory) / filename).write_bytes(package)
            with marker.open("x") as record:
                print(args.run, hashlib.sha256(package).hexdigest(), file=record)
            subprocess.run(["npm", "publish", filename, "--ignore-scripts", "--registry", REGISTRY,
                            "--access", "public", "--tag", "rc", "--fetch-retries=0", "--logs-max=0"],
                           cwd=directory, check=True)
