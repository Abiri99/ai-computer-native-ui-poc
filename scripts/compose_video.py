#!/usr/bin/env python3
"""
Compose the demo video: the simulator recording on the right, and on the left an animated view of the
pipeline (App -> Agent backend -> AI model -> Validator -> publish -> App) driven by the real event
timeline recorded during `npm run demo -- --record`.

    python3 scripts/compose_video.py        # reads demo-out/phone.mov + timeline.json, writes demo-out/demo.mp4
"""
import json
import math
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'demo-out'
W, H, FPS = 1920, 1080, 30
END_CARD = 8.0

# ---------- fonts ----------
def sf(size, weight=400):
    f = ImageFont.truetype('/System/Library/Fonts/SFNS.ttf', size)
    try:
        f.set_variation_by_axes([weight])
    except Exception:
        pass
    return f

def mono(size):
    return ImageFont.truetype('/System/Library/Fonts/SFNSMono.ttf', size)

F_TITLE = sf(30, 700)
F_CAP = sf(38, 700)
F_SUB = sf(22, 400)
F_NODE = sf(21, 650)
F_NODE_S = sf(15, 400)
F_LABEL = sf(15, 600)
F_LOG = mono(17)
F_CODE = mono(15)
F_CHIP = sf(18, 600)

BG = (11, 12, 16)
PANEL = (20, 22, 28)
LINE = (44, 48, 58)
TEXT = (238, 240, 245)
MUTED = (140, 147, 162)
ACCENT = (157, 140, 255)
OK = (74, 222, 128)
AMBER = (251, 191, 36)
NODE_COL = {'app': (96, 165, 250), 'backend': (157, 140, 255), 'ai': (244, 114, 182), 'validator': (74, 222, 128)}

# ---------- timeline ----------
data = json.loads((OUT / 'timeline.json').read_text())
r0 = data['recordStart'] / 1000.0
events = [dict(e, s=e['t'] / 1000.0 - r0) for e in data['timeline']]
probe = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(OUT / 'phone.mov')], capture_output=True, text=True)
PHONE_DUR = float(probe.stdout.strip())
TOTAL = PHONE_DUR + END_CARD

def ev(type_, nth=0, **match):
    hits = [e for e in events if e['type'] == type_ and all(e.get(k) == v for k, v in match.items())]
    return hits[nth] if len(hits) > nth else None

builds = []  # one per agent request
for i, um in enumerate([e for e in events if e['type'] == 'user.message']):
    nxt = [e for e in events if e['type'] == 'user.message' and e['s'] > um['s']]
    end = nxt[0]['s'] if nxt else 1e9
    within = [e for e in events if um['s'] <= e['s'] < end]
    def first(t, **m):
        for e in within:
            if e['type'] == t and all(e.get(k) == v for k, v in m.items()):
                return e
    b = {
        'text': um['text'], 'screen': um.get('screen') or {},
        'start': um['s'],
        'plan': first('step.start', label='Plan the mini app'),
        'plan_done': first('step.done', label='Plan the mini app'),
        'gen': first('ai.generate.start'), 'gen_done': first('ai.generate.done'),
        'val': first('step.start', label='Validate against the spec'), 'val_done': first('validate'),
        'pub': first('publish'), 'applied': first('app.applied'),
        'steps': [e for e in within if e['type'] == 'step.done'],
    }
    builds.append(b)

recipes = ['library.json', 'library-dashboard.json']
code_lines = [(ROOT / 'agent' / 'recipes' / r).read_text().splitlines() for r in recipes]

# ---------- log lines ----------
log = []  # (time, color, text)
def add(t, color, text):
    log.append((t, color, text))
for i, b in enumerate(builds):
    add(b['start'], NODE_COL['app'], f'App  → POST /agent/message  "{b["text"][:46]}…"')
    sc = b['screen']
    if sc:
        add(b['start'] + 0.15, MUTED, f'       screen {sc.get("width")}×{sc.get("height")} pt · {sc.get("platform")}')
    if b['plan_done']:
        add(b['plan_done']['s'], NODE_COL['backend'], 'Agent  plan: ' + b['plan_done'].get('detail', '')[:58])
    if b['gen']:
        add(b['gen']['s'], NODE_COL['ai'], 'AI     generating surface JSON from the spec…')
    if b['gen_done']:
        add(b['gen_done']['s'], NODE_COL['ai'], f'AI     → {b["gen_done"]["bytes"] / 1024:.1f} KB surface "{b["gen_done"]["id"]}"')
    if b['val_done']:
        add(b['val_done']['s'], NODE_COL['validator'], f'Check  {b["val_done"]["nodes"]} nodes · {b["val_done"]["errors"]} errors ✓')
    if b['pub']:
        add(b['pub']['s'], NODE_COL['backend'], 'Agent  published → app picks it up on next poll')
    if b['applied']:
        add(b['applied']['s'], OK, f'App    re-rendered natively · no app release')
for e in events:
    if e['type'] == 'driver.tap' and e.get('note') and not e['id'].startswith('agent.'):
        add(e['s'], MUTED, f'UI     {e["note"]}  (on device, no server call)')
log.sort(key=lambda x: x[0])

# ---------- captions ----------
def caption(t):
    if t >= PHONE_DUR:
        return 'Same JSON, different screens', 'One responsive layout: on iPad the sidebar stays open and the stats reflow.'
    for i, b in enumerate(builds):
        a = b['applied']['s'] if b['applied'] else 1e9
        if i == 0 and t < b['start']:
            return '1 · The user asks the in-app agent', 'Plain language. The app sends the request and its screen size to the backend.'
        if i == 1 and builds[0]['applied'] and builds[0]['applied']['s'] + 6 < t < b['start']:
            return '4 · Ask for a change', 'Same conversation, same pipeline.'
        if b['start'] <= t < a:
            return ('2 · Backend + AI build the UI' if i == 0 else '5 · Backend + AI rebuild it'), 'Plan → generate declarative UI JSON → validate → publish.'
        if a <= t < a + 6:
            return ('3 · The app switches to the new UI' if i == 0 else '6 · New theme, fonts, layout'), ('Rendered with native views. No app release, no WebView.' if i == 0 else 'Your data and progress are kept across the redesign.')
        if i == 0 and a + 6 <= t < builds[1]['start'] - 0 and t < builds[1]['start']:
            pass
    if builds and builds[0]['applied'] and t < builds[-1]['start']:
        return 'Using the generated mini app', 'Navigation, sidebar, menus, dialogs, sheets and inputs all run on device.'
    return 'Using the redesigned app', 'Same data, new UI.'

def current_note(t):
    best = None
    for e in events:
        if e['type'] == 'driver.tap' and e.get('note') and e['s'] <= t < e['s'] + 2.2:
            best = e
    return best['note'] if best else None

# ---------- static background ----------
PH_H = 990
PH_W = round(1178 * PH_H / 2556)
PH_X = W - PH_W - 70
PH_Y = (H - PH_H) // 2

def rounded(draw, box, r, fill=None, outline=None, width=1):
    draw.rounded_rectangle(box, r, fill=fill, outline=outline, width=width)

base = Image.new('RGB', (W, H), BG)
bd = ImageDraw.Draw(base)
# subtle glow behind phone
glow = Image.new('RGB', (W, H), BG)
gd = ImageDraw.Draw(glow)
gd.ellipse((PH_X - 120, PH_Y + 100, PH_X + PH_W + 120, PH_Y + PH_H - 100), fill=(30, 26, 60))
glow = glow.filter(ImageFilter.GaussianBlur(90))
base = Image.blend(base, glow, 0.9)
bd = ImageDraw.Draw(base)
rounded(bd, (PH_X - 14, PH_Y - 14, PH_X + PH_W + 14, PH_Y + PH_H + 14), 70, fill=(28, 30, 36), outline=(58, 62, 72), width=3)
bd.text((PH_X + PH_W / 2, PH_Y + PH_H + 26), 'iPhone 16 simulator · native React Native views', font=F_NODE_S, fill=MUTED, anchor='mm')

# phone mask (rounded corners)
mask = Image.new('L', (PH_W, PH_H), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, PH_W - 1, PH_H - 1), 56, fill=255)
mask.save(OUT / '_mask.png')

# diagram geometry
NODES = {
    'app': (70, 250, 330, 370, 'App', 'native renderer'),
    'backend': (420, 250, 680, 370, 'Agent backend', 'plans · publishes'),
    'ai': (770, 250, 1030, 370, 'AI model', 'writes UI as JSON'),
    'validator': (1100, 250, 1300, 370, 'Validator', 'spec + limits'),
}
def center(n, side='c'):
    x0, y0, x1, y1 = NODES[n][:4]
    return {'c': ((x0 + x1) / 2, (y0 + y1) / 2), 'r': (x1, (y0 + y1) / 2), 'l': (x0, (y0 + y1) / 2),
            'b': ((x0 + x1) / 2, y1), 't': ((x0 + x1) / 2, y0)}[side]

EDGES = {
    'req': [center('app', 'r'), center('backend', 'l')],
    'prompt': [(680, 290), (770, 290)],
    'json': [(770, 330), (680, 330)],
    'val': [(center('backend', 'c')[0] + 60, 250), (center('backend', 'c')[0] + 60, 215), (1200, 215), (1200, 250)],
    'pub': [center('backend', 'b'), (550, 430), (200, 430), center('app', 'b')],
}

def path_point(pts, f):
    segs = [(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
    lens = [math.dist(a, b) for a, b in segs]
    d = f * sum(lens)
    for (a, b), L in zip(segs, lens):
        if d <= L:
            k = d / L if L else 0
            return (a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k)
        d -= L
    return pts[-1]

def ease(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)

# ---------- frame ----------
def frame(t):
    im = base.copy()
    d = ImageDraw.Draw(im, 'RGBA')
    # header
    d.text((70, 52), 'Mana · agent-built native UI', font=F_TITLE, fill=MUTED)
    cap, sub = caption(t)
    d.text((70, 108), cap, font=F_CAP, fill=TEXT)
    d.text((70, 160), sub, font=F_SUB, fill=MUTED)

    if t >= PHONE_DUR:
        end_card(im, d, t - PHONE_DUR)
        return im

    # active state per build
    active = set()
    packets = []
    edge_labels = []
    for i, b in enumerate(builds):
        s = b['start']
        a = b['applied']['s'] if b['applied'] else 1e9
        if s <= t < s + 0.9:
            packets.append(('req', (t - s) / 0.9, NODE_COL['app']))
            edge_labels.append(('req', 'request + screen size'))
        if s + 0.4 <= t < a:
            active.add('backend')
        if b['plan'] and b['gen_done'] and b['plan']['s'] <= t < b['gen_done']['s']:
            active.add('ai')
            if t < b['plan']['s'] + 0.8:
                packets.append(('prompt', (t - b['plan']['s']) / 0.8, NODE_COL['backend']))
        if b['gen_done'] and b['gen_done']['s'] <= t < b['gen_done']['s'] + 0.8:
            packets.append(('json', (t - b['gen_done']['s']) / 0.8, NODE_COL['ai']))
        if b['val'] and b['val_done'] and b['val']['s'] <= t < b['val_done']['s'] + 0.6:
            active.add('validator')
            if t < b['val']['s'] + 0.7:
                packets.append(('val', (t - b['val']['s']) / 0.7, NODE_COL['backend']))
        if b['pub'] and b['pub']['s'] <= t < max(a, b['pub']['s'] + 1.0):
            packets.append(('pub', min(1, (t - b['pub']['s']) / 1.0), NODE_COL['backend']))
            edge_labels.append(('pub', f'surface JSON · {b["gen_done"]["bytes"] / 1024:.0f} KB'))
        if a <= t < a + 2.5:
            active.add('app')
    # app also active while the user is interacting
    if current_note(t):
        active.add('app')

    # edges
    for name, pts in EDGES.items():
        hot = any(p[0] == name for p in packets)
        col = (90, 96, 112) if not hot else (200, 200, 220)
        d.line(pts, fill=col, width=3 if hot else 2, joint='curve')
        ax, ay = pts[-1]
        bx, by = pts[-2]
        ang = math.atan2(ay - by, ax - bx)
        for da in (2.6, -2.6):
            d.line([(ax, ay), (ax + 12 * math.cos(ang + da), ay + 12 * math.sin(ang + da))], fill=col, width=3 if hot else 2)
    d.text((375, 236), 'request', font=F_LABEL, fill=MUTED, anchor='mm')
    d.text((725, 275), 'prompt', font=F_LABEL, fill=MUTED, anchor='mm')
    d.text((725, 348), 'JSON', font=F_LABEL, fill=MUTED, anchor='mm')
    d.text((900, 202), 'validate', font=F_LABEL, fill=MUTED, anchor='mm')
    pub_label = 'publish (surface JSON) → app polls, swaps UI'
    for name, label in edge_labels:
        if name == 'pub':
            pub_label = 'publish · ' + label + ' → app swaps UI'
    d.text((375, 448), pub_label, font=F_LABEL, fill=MUTED if not any(p[0] == 'pub' for p in packets) else TEXT, anchor='mm')

    # nodes
    for n, (x0, y0, x1, y1, title, subt) in NODES.items():
        col = NODE_COL[n]
        on = n in active
        if on:
            pulse = 0.5 + 0.5 * math.sin(t * 6)
            g = int(70 + 60 * pulse)
            d.rounded_rectangle((x0 - 6, y0 - 6, x1 + 6, y1 + 6), 22, outline=col + (g,), width=6)
        d.rounded_rectangle((x0, y0, x1, y1), 18, fill=(30, 32, 40) if on else PANEL, outline=col if on else LINE, width=2)
        d.ellipse((x0 + 18, y0 + 22, x0 + 30, y0 + 34), fill=col if on else (70, 74, 86))
        d.text((x0 + 42, y0 + 16), title, font=F_NODE, fill=TEXT)
        d.text((x0 + 20, y0 + 58), subt, font=F_NODE_S, fill=MUTED)
        if n == 'ai' and on:
            d.text((x0 + 20, y0 + 84), 'Claude (pre-generated)', font=F_NODE_S, fill=(244, 114, 182))
        if n == 'validator':
            for b in builds:
                if b['val_done'] and b['val_done']['s'] <= t < b['val_done']['s'] + 4:
                    d.text((x0 + 20, y0 + 84), f'✓ {b["val_done"]["nodes"]} nodes · valid', font=F_NODE_S, fill=OK)
        if n == 'app':
            for b in builds:
                if b['applied'] and b['applied']['s'] <= t < b['applied']['s'] + 4:
                    lat = b['applied']['s'] - b['pub']['s']
                    d.text((x0 + 20, y0 + 84), f'✓ live {lat:.1f} s after publish', font=F_NODE_S, fill=OK)

    # packets
    for name, f, col in packets:
        x, y = path_point(EDGES[name], ease(f))
        d.ellipse((x - 11, y - 11, x + 11, y + 11), fill=col + (90,))
        d.ellipse((x - 6, y - 6, x + 6, y + 6), fill=col)

    # interaction chip
    note = current_note(t)
    if note:
        w = d.textlength('👆 ' + note, font=F_CHIP)
        d.rounded_rectangle((70, 478, 70 + w + 150, 516), 19, fill=(30, 34, 44), outline=LINE)
        d.text((88, 497), 'On device: ' + note, font=F_CHIP, fill=TEXT, anchor='lm')

    # log panel
    lx0, ly0, lx1, ly1 = 70, 540, 760, 1010
    d.rounded_rectangle((lx0, ly0, lx1, ly1), 18, fill=PANEL, outline=LINE)
    d.text((lx0 + 20, ly0 + 16), 'EVENTS', font=F_LABEL, fill=MUTED)
    shown = [l for l in log if l[0] <= t][-16:]
    y = ly0 + 48
    for (lt, col, text) in shown:
        age = t - lt
        alpha = 255 if age > 0.3 else int(255 * age / 0.3)
        d.text((lx0 + 20, y), f'{lt:5.1f}s', font=F_LOG, fill=(90, 96, 112, alpha))
        d.text((lx0 + 92, y), text if len(text) <= 49 else text[:48] + '…', font=F_LOG, fill=col + (alpha,))
        y += 26

    # JSON panel
    cx0, cy0, cx1, cy1 = 790, 540, 1320, 1010
    d.rounded_rectangle((cx0, cy0, cx1, cy1), 18, fill=PANEL, outline=LINE)
    lines, label, prog = None, 'UI JSON', 0.0
    for i, b in enumerate(builds):
        if b['gen'] and t >= b['gen']['s']:
            lines = code_lines[i]
            g0, g1 = b['gen']['s'], b['gen_done']['s']
            prog = 1.0 if t >= g1 else (t - g0) / max(0.1, g1 - g0)
            label = f'agent/recipes/{recipes[i]}'
    d.text((cx0 + 20, cy0 + 16), 'GENERATED UI · ' + label, font=F_LABEL, fill=MUTED)
    if lines:
        n = max(1, int(prog * min(len(lines), 400)))
        vis = lines[:n][-16:] if prog < 1 else lines[:15]
        y = cy0 + 48
        for ln in vis:
            d.text((cx0 + 20, y), ln[:52], font=F_CODE, fill=(196, 181, 253) if '"type"' in ln else (170, 176, 190))
            y += 24
        if prog >= 1:
            d.text((cx0 + 20, cy1 - 36), f'{len(lines)} lines · declarative, no code', font=F_LABEL, fill=OK)
    else:
        d.text((cx0 + 20, cy0 + 60), 'Waiting for a request…', font=F_LOG, fill=(90, 96, 112))
    return im

ipad = [Image.open(OUT / 'ipad-library.png').convert('RGB'), Image.open(OUT / 'ipad-dashboard.png').convert('RGB')]
def end_card(im, d, t):
    h = 800
    for i, shot in enumerate(ipad):
        w = round(shot.width * h / shot.height)
        s = shot.resize((w, h), Image.LANCZOS)
        m = Image.new('L', (w, h), 0)
        ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), 26, fill=255)
        x = 70 + i * (w + 40)
        a = ease((t - i * 0.4) / 0.6)
        if a <= 0:
            continue
        im.paste(s, (x, 220 + int((1 - a) * 30)), m.point(lambda p: int(p * a)))
        d.text((x + w / 2, 1040), ['iPad · light library', 'iPad · dark dashboard'][i], font=F_NODE_S, fill=MUTED, anchor='mm')

def main():
    frames = int(TOTAL * FPS)
    cmd = [
        'ffmpeg', '-v', 'error', '-y',
        '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
        '-i', str(OUT / 'phone.mov'),
        '-loop', '1', '-i', str(OUT / '_mask.png'),
        '-filter_complex',
        f'[1:v]fps={FPS},scale={PH_W}:{PH_H},tpad=stop_mode=clone:stop_duration={END_CARD},format=rgba[ph];'
        f'[2:v]format=gray,scale={PH_W}:{PH_H}[m];[ph][m]alphamerge[phm];'
        f'[0:v][phm]overlay={PH_X}:{PH_Y}:shortest=1,format=yuv420p[v]',
        '-map', '[v]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-movflags', '+faststart',
        str(OUT / 'demo.mp4'),
    ]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(frames):
        p.stdin.write(frame(i / FPS).tobytes())
        if i % (FPS * 10) == 0:
            print(f'{i / FPS:5.1f}s / {TOTAL:.1f}s', file=sys.stderr)
    p.stdin.close()
    p.wait()
    print(OUT / 'demo.mp4')

if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--still':
        for s in sys.argv[2:]:
            frame(float(s)).save(OUT / f'_still_{s}.png')
    else:
        main()
