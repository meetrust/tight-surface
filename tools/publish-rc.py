"""Verify the preview run and its actual tarball. Writing requires --publish-once."""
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
VERSION = "3.0.0-rc.1"
REGISTRY = "https://registry.npmjs.org/"
RC = "meetrust-tight-surface-3.0.0-rc.1.tgz"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def github(path):
    return subprocess.check_output(["gh", "api", "--hostname", "github.com", f"repos/{REPO}/{path}"])


def checked_artifact(run_id, local):
    path = f"actions/runs/{run_id}"
    run = json.loads(github(path))
    head = run["head_sha"]
    attempt = run["run_attempt"]
    require(run["event"] == "push" and run["path"] == ".github/workflows/check.yml"
            and run["head_repository"]["full_name"] == REPO and run["head_branch"] == BRANCH
            and run["conclusion"] == "success", "Expected a successful preview push")
    tip = json.loads(github(f"git/ref/heads/{BRANCH}"))
    tree = subprocess.check_output(["git", "rev-parse", "HEAD^{tree}"], text=True).strip()
    require(head == tip["object"]["sha"] and json.loads(github("git/commits/" + head))["tree"]["sha"] == tree,
            "The local tree must match the verified preview tip")
    jobs = json.loads(github(f"{path}/attempts/{attempt}/jobs"))["jobs"]
    require({j["name"]: j["conclusion"] for j in jobs} == {
        "reject / check": "success", "reject / publish": "skipped",
        "candidate / check": "success", "candidate / publish": "success",
    }, "Missing rejection or release approval in this attempt")
    name = f"rc-{head}-{attempt}"
    artifact, = json.loads(github(f"{path}/artifacts?name={name}"))["artifacts"]
    require(artifact["name"] == name and not artifact["expired"], "Missing current artifact")
    data = github(f"actions/artifacts/{artifact['id']}/zip")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        require(archive.namelist() == [RC], "Unexpected artifact members")
        package = archive.read(RC)
    require(package == local.read_bytes(), "Local and checked packages differ")
    print(head, run_id, attempt, artifact["id"], hashlib.sha256(package).hexdigest(), flush=True)
    return package


def check_registry():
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
        require(VERSION not in state["versions"] and "rc" not in state["dist-tags"], "Version or tag in use")
    print(user, NAME, VERSION, REGISTRY, "public", "rc", state.get("dist-tags", {}), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=int)
    parser.add_argument("local", type=Path)
    parser.add_argument("--publish-once", action="store_true")
    args = parser.parse_args()
    subprocess.run(["git", "diff", "--exit-code", "--quiet", "HEAD"], check=True)
    package = checked_artifact(args.run, args.local)
    marker = Path(subprocess.check_output(["git", "rev-parse", "--git-path", RC + ".attempt"], text=True).strip())
    require(not marker.exists(), "A publication was already attempted. Check the registry.")
    check_registry()
    if args.publish_once:
        with tempfile.TemporaryDirectory() as directory:
            (Path(directory) / RC).write_bytes(package)
            with marker.open("x") as record:
                print(args.run, hashlib.sha256(package).hexdigest(), file=record)
            subprocess.run(["npm", "publish", RC, "--ignore-scripts", "--registry", REGISTRY,
                            "--access", "public", "--tag", "rc", "--fetch-retries=0"], cwd=directory, check=True)
