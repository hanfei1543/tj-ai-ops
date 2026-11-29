#!/usr/bin/env python3
"""Paste one PAD subflow body into the V2 Designer, with full verification.

Usage: python3 pad_paste.py <SUBFLOW_NAME> <LOCAL_FILE> <EXPECTED_ACTIONS> [--paste-only]
Exit codes: 0 ok, 2 verification failure, 3 bridge failure.
"""
import sys, json, re, hashlib, time
sys.path.insert(0, '/home/hermes/projects/TJ-AI-Ops/scratch')
import br

WID = 'w-10424066'
OUTBOX = r'C:\Users\Administrator\Downloads\TJ-Hermes-Exchange\Outbox'
WIN_BODY = OUTBOX + r'\v2body.txt'


def snap():
    r = br.ad('snapshot', '--window-id', WID, '--timeout-ms', '20000')
    if not r['ok']:
        raise RuntimeError('snapshot failed: %s %s' % (r['code'], r['err']))
    d = (r['inner'] or {}).get('data') or {}
    return d.get('tree')


def flat(tree):
    out = []
    def w(n, depth=0):
        out.append((depth, n))
        for c in n.get('children') or []:
            w(c, depth + 1)
    if tree:
        w(tree)
    return out


def find_tab(tree, name):
    for d, n in flat(tree):
        if n.get('role') == 'tab' and (n.get('name') or '') == name:
            return n
    return None


def find_listbox(tree):
    for d, n in flat(tree):
        nid = n.get('native_id') or {}
        if isinstance(nid, dict) and 'ProgramItemsListBox' in str(nid.get('value')):
            return n
    return None


def status_lines(tree):
    res = []
    for d, n in flat(tree):
        if n.get('role') != 'statictext':
            continue
        nm = (n.get('name') or '').strip()
        if re.match(r'^\d+\s+Actions?$', nm) or re.match(r'^\d+\s+Selected actions?$', nm):
            res.append(nm)
    return res


def status_counts(tree):
    acts = set()
    sel = set()
    for s in status_lines(tree):
        m = re.match(r'^(\d+)\s+Actions?$', s)
        if m:
            acts.add(int(m.group(1)))
        m = re.match(r'^(\d+)\s+Selected actions?$', s)
        if m:
            sel.add(int(m.group(1)))
    return acts, sel


def option_count(tree):
    lb = find_listbox(tree)
    if not lb:
        return None, 0, 0
    kids = [c for c in (lb.get('children') or []) if c.get('role') == 'option']
    selected = [c for c in kids if 'selected' in (c.get('states') or [])]
    return lb, len(kids), len(selected)


def status_stable(expected, tries=8, delay=1.2):
    """Poll snapshots until status bar shows expected count (settling lag)."""
    seen = []
    for i in range(tries):
        t = snap()
        acts, sel = status_counts(t)
        seen.append((sorted(acts), len(find_listbox(t).get('children') or []) if find_listbox(t) else -1))
        if expected in acts:
            return t, acts, True
        time.sleep(delay)
    return snap(), status_counts(snap())[0], False


def main():
    sub = sys.argv[1]
    local = sys.argv[2]
    expected = int(sys.argv[3])
    body = open(local, 'rb').read()
    local_sha = hashlib.sha256(body).hexdigest()
    log = {}
    print('[%s] local bytes=%d sha=%s expected=%d' % (sub, len(body), local_sha[:16], expected))

    # step 1: write body to Windows
    w = br.write_file(WIN_BODY, body)
    print('write_file ->', json.dumps(w, ensure_ascii=False)[:300])
    if not w.get('ok') or int(w.get('size') or 0) != len(body):
        print('FAIL write_file'); return 3

    # step 2: switch tab
    t = snap()
    tab = find_tab(t, sub)
    if not tab:
        print('FAIL tab not found'); return 2
    print('tab ref', tab.get('ref_id'), 'states', tab.get('states'))
    c = br.ad('click', tab['ref_id'])
    print('click tab ->', c.get('ok'), c.get('err'))
    time.sleep(1.5)

    t = snap()
    # verify we are on the right tab (selected state) and listbox present
    tab2 = find_tab(t, sub)
    sel_tabs = [n.get('name') for d, n in flat(t) if n.get('role') == 'tab' and 'selected' in (n.get('states') or [])]
    lb, nopt, nsel = option_count(t)
    acts, selc = status_counts(t)
    print('after tab click: selected_tabs=%s listbox=%s options=%d status_actions=%s' % (
        sel_tabs, lb.get('ref_id') if lb else None, nopt, sorted(acts)))
    if not lb:
        print('FAIL no listbox'); return 2

    # step 4: focus listbox
    f = br.ad('focus', lb['ref_id'], '--headed')
    print('focus ->', f.get('ok'), f.get('code'), f.get('err'))

    # step 5: ctrl+a
    p = br.ad('press', 'ctrl+a')
    print('press ctrl+a ->', p.get('ok'), p.get('err'))
    time.sleep(1.2)
    t = snap()
    lb, nopt, nsel = option_count(t)
    acts, selc = status_counts(t)
    print('after ctrl+a: options=%d selected=%d status_actions=%s selected_status=%s' % (
        nopt, nsel, sorted(acts), sorted(selc)))
    if nsel == 0:
        print('FAIL ctrl+a selected nothing'); return 2

    # step 6: ctrl+x
    p = br.ad('press', 'ctrl+x')
    print('press ctrl+x ->', p.get('ok'), p.get('err'))
    empty = False
    for i in range(8):
        time.sleep(1.2)
        t = snap()
        lb, nopt, nsel = option_count(t)
        acts, selc = status_counts(t)
        print('  clear poll %d: options=%d status_actions=%s' % (i, nopt, sorted(acts)))
        if nopt == 0 and (0 in acts):
            empty = True
            break
    if not empty:
        print('FAIL canvas not confirmed empty'); return 2

    # step 7: clip_set (AFTER clearing) -- must come from Outbox whitelist
    cs = br.post({'args': ['clip_set', WIN_BODY]})
    print('clip_set ->', json.dumps(cs, ensure_ascii=False)[:400])
    if not cs.get('ok'):
        print('FAIL clip_set: %s' % cs.get('error')); return 3
    remote_sha = (cs.get('sha256') or '').lower()
    if remote_sha != local_sha:
        print('FAIL clip sha mismatch remote=%s local=%s' % (remote_sha, local_sha)); return 2
    if int(cs.get('bytes') or 0) != len(body):
        print('FAIL clip bytes mismatch'); return 2
    print('clip ok sha=%s bytes=%s' % (remote_sha[:16], cs.get('bytes')))

    # step 8: ctrl+v
    p = br.ad('press', 'ctrl+v')
    print('press ctrl+v ->', p.get('ok'), p.get('err'))

    # step 9: verify count
    t, acts, ok = status_stable(expected, tries=12, delay=1.5)
    lb, nopt, nsel = option_count(t)
    print('after paste: status_actions=%s options=%d expected=%d' % (sorted(acts), nopt, expected))
    if not ok:
        print('FAIL action count mismatch (wanted %d, saw %s)' % (expected, sorted(acts)))
        return 2
    print('OK %s verified=%d' % (sub, expected))
    return 0


if __name__ == '__main__':
    sys.exit(main())
