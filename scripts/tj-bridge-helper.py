#!/usr/bin/env python3
"""TJ bridge 客户端（agent-desktop 透传），供 delegate_task 子代理经桥操作 IRS 目标机。
桥 = http://127.0.0.1:9000，POST {"args": [...]}，返回双层信封 {"ok","code","out","err"}，
其中 out 是内层 JSON 字符串，需二次 json.loads。所有命令走 agent-desktop argv 透传（无前缀）。
"""
import json, urllib.request

BRIDGE = "http://127.0.0.1:9000"


def _post(body, timeout=90):
    req = urllib.request.Request(BRIDGE, data=json.dumps(body).encode(),
                                 headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.loads(res.read().decode('utf-8'))


def ad(*args):
    """执行一条 agent-desktop 命令，返回内层解析后的 data（dict 或 list）。"""
    r = _post({"args": list(args)})
    if not r.get('ok'):
        return {"_err": r.get('error') or r.get('err')}
    out = r.get('out') or '{}'
    try:
        return json.loads(out)
    except Exception:
        return {"_raw_out": out}


def list_windows(app=None):
    a = ["list-windows"]
    if app:
        a += ["--app", app]
    return ad(*a)


def list_apps():
    return ad("list-apps")


def snapshot(app=None, timeout_ms=None):
    a = ["snapshot"]
    if app:
        a += ["--app", app]
    if timeout_ms:
        a += ["--timeout-ms", str(timeout_ms)]
    return ad(*a)


def find(app=None, role=None, name=None):
    a = ["find"]
    if app:
        a += ["--app", app]
    if role:
        a += ["--role", role]
    if name:
        a += ["--name", name]
    return ad(*a)


def click(ref, **kw):
    return ad("click", ref, **{f"--{k}": str(v) for k, v in kw.items()})


def press(key, **kw):
    return ad("press", key, **{f"--{k}": str(v) for k, v in kw.items()})


def type_text(ref, text, **kw):
    return ad("type", ref, text, **{f"--{k}": str(v) for k, v in kw.items()})


def focus_window(app=None, window_id=None):
    a = ["focus-window"]
    if app:
        a += ["--app", app]
    if window_id:
        a += ["--window-id", window_id]
    return ad(*a)


def get(ref, prop="text"):
    return ad("get", ref, "--property", prop)


def sql(mode, *args):
    return ad("sql", mode, *args)


if __name__ == "__main__":
    import sys
    print(json.dumps(ad(*sys.argv[1:]), ensure_ascii=False, indent=2))
