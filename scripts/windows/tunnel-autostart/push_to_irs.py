#!/usr/bin/env python3
"""Push the autostart drafts to the IRS machine through the read-only-narrowed bridge.

Only uses the bridge's `write` channel, and only into C:\\TJ_STAGE29\\worker, which is
inside the bridge write whitelist (bridge.js v3.12 WRITE_ALLOW). No C:\\irs write, no
worker_ctl action, no task creation: this script only copies files.

Usage:
  python3 push_to_irs.py            # dry run, prints what would be sent
  python3 push_to_irs.py --confirm  # actually writes the files

After a successful push, someone on the IRS box runs (once):
  C:\\TJ_STAGE29\\worker\\INSTALL.bat
"""
import base64
import json
import os
import sys
import urllib.request

BRIDGE = "http://127.0.0.1:9000"
REMOTE_DIR = "C:\\TJ_STAGE29\\worker"
HERE = os.path.dirname(os.path.abspath(__file__))
FILES = [
    "tunnel-supervisor.ps1",
    "tunnel-watchdog.ps1",
    "tj-tunnel-hidden.vbs",
    "tj-tunnel-watchdog-hidden.vbs",
    "install-tj-autostart.ps1",
    "rollback-tj-autostart.ps1",
    "status-tj-autostart.ps1",
    "INSTALL.bat",
    "README.md",
]


def post(payload, timeout=60):
    req = urllib.request.Request(
        BRIDGE, data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


def main():
    confirm = "--confirm" in sys.argv
    ok = True
    for name in FILES:
        path = os.path.join(HERE, name)
        if not os.path.isfile(path):
            print("MISSING local", path)
            ok = False
            continue
        raw = open(path, "rb").read()
        target = REMOTE_DIR + "\\" + name
        print(f"{'WRITE' if confirm else 'DRY  '} {target} ({len(raw)}B)")
        if confirm:
            res = post({"write": {"path": target, "b64": base64.b64encode(raw).decode()}})
            print("   ->", res)
            if not res.get("ok"):
                ok = False
    if not ok:
        sys.exit(1)
    if confirm:
        print("\nFiles pushed. On the IRS box run once (elevated):")
        print("   C:\\TJ_STAGE29\\worker\\INSTALL.bat")
    else:
        print("\nDry run only. Re-run with --confirm to write.")


if __name__ == "__main__":
    main()
