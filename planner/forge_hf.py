"""Autoforge Animation: baut aus dem Szenenplan eine HyperFrames-Komposition (HTML + GSAP) und rendert sie.

Kein KI-Aufruf hier: Das Script liefert pro Szene Bewegung ("motion"), Text-Effekt ("fx") und Übergang ("trans"),
dieser Baukasten setzt sie in feste, getestete Animationen um. Kosten pro Video: 0.
Format: 1080x1920 (9:16), Vollbild, durchgehender Hintergrund ohne Balken.
"""
import html
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

W, H = 1080, 1920
HF = Path(__file__).resolve().parent / "hyperframes"
MOTIONS = ["push_in", "pull_out", "pan_left", "pan_right", "drift_up", "drift_down"]
FX = ["pop", "slide", "stamp", "rise", "split"]
TRANS = ["fade", "flash", "wipe", "zoom"]
PHYSICS = {   # matter.js: (Anzahl, Größe min/max, Rückprall)
    "pile": (18, 70, 120, 0.25), "bounce": (8, 100, 150, 0.85), "rain": (34, 45, 80, 0.35)}
PAL = ["#ff5d73", "#ffb347", "#ffe14a", "#5fd38d", "#4db8ff", "#a78bfa", "#ff8ad8"]


def _physics(sid, kind, st, d, seed):
    """Cartoon-Objekte fallen und stapeln sich (matter.js). Die Simulation läuft einmal beim Laden mit festem Zeitschritt
    und eigenem Zufall (immer gleiches Ergebnis), jede Position wird als GSAP-Keyframe gesetzt, damit das Rendern
    beliebig springen kann. Gibt (html, js) zurück."""
    n, lo, hi, rest = PHYSICS[kind]
    frames = int(d * 30) + 1
    html_ = f'<div id="{sid}p" class="abs phys"></div>'
    js = f"""(function(){{
 var M=Matter,seed={seed},rnd=function(){{seed|=0;seed=seed+0x6D2B79F5|0;var t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}};
 var eng=M.Engine.create();eng.gravity.y=1.1;var FL=1230,W2={W};
 M.World.add(eng.world,[M.Bodies.rectangle(W2/2,FL+60,W2*3,120,{{isStatic:true}}),M.Bodies.rectangle(-60,900,120,4000,{{isStatic:true}}),M.Bodies.rectangle(W2+60,900,120,4000,{{isStatic:true}})]);
 var pal={json.dumps(PAL)},root=document.getElementById("{sid}p"),bs=[];
 for(var i=0;i<{n};i++){{var sz={lo}+rnd()*({hi}-{lo}),x=120+rnd()*(W2-240),y=-120-i*{900 if kind == "rain" else 260}/{n}*{(n / 6) if kind != "rain" else 1}-rnd()*80,c=pal[Math.floor(rnd()*pal.length)],circ=rnd()<.55,
  b=circ?M.Bodies.circle(x,y,sz/2,{{restitution:{rest},friction:.3}}):M.Bodies.rectangle(x,y,sz,sz*(.7+rnd()*.5),{{restitution:{rest},friction:.3,chamfer:{{radius:sz*.22}}}});
  M.Body.setAngle(b,rnd()*6.28);M.World.add(eng.world,b);
  var e=document.createElement("div");e.className="pb";e.style.cssText="width:"+sz+"px;height:"+(circ?sz:sz*.9)+"px;background:"+c+";border-radius:"+(circ?"50%":"22%");
  e.innerHTML='<i></i><u></u><u></u>';root.appendChild(e);gsap.set(e,{{xPercent:-50,yPercent:-50,x:x,y:y}});bs.push({{b:b,e:e,k:[]}});}}
 for(var f=0;f<{frames};f++){{M.Engine.update(eng,1000/30);bs.forEach(function(o){{o.k.push({{x:o.b.position.x,y:o.b.position.y,rotation:o.b.angle*57.2958,duration:1/30,ease:"none"}})}})}}
 bs.forEach(function(o){{tl.to(o.e,{{keyframes:o.k}},{st:.3f})}});
}})();"""
    return html_, js


def _hsl(hexcol, dh=0, s=1.0, l=1.0):
    h = (hexcol or "#3d7bf0").lstrip("#")
    n = int(h if len(h) == 6 else "3d7bf0", 16)
    r, g, b = (n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255
    mx, mn = max(r, g, b), min(r, g, b)
    li, hue, sat = (mx + mn) / 2, 0.0, 0.0
    if mx != mn:
        d = mx - mn
        sat = d / (2 - mx - mn) if li > 0.5 else d / (mx + mn)
        hue = ((g - b) / d + (6 if g < b else 0)) if mx == r else ((b - r) / d + 2 if mx == g else (r - g) / d + 4)
        hue *= 60
    return f"hsl({(hue + dh) % 360:.0f},{min(100, sat * 100 * s):.0f}%,{min(100, li * 100 * l):.0f}%)"


def _e(t):
    return html.escape(str(t), quote=True)


def _blocks(words):
    """Untertitel-Blöcke à 3-4 Wörter."""
    out, cur = [], []
    for w in words:
        cur.append(w)
        if len(cur) >= 4 or re.search(r"[.!?]$", w["w"]):
            out.append(cur); cur = []
    if cur: out.append(cur)
    return out


def build(props, dest):
    """props: {color,duration,voice(Dateiname),watermark{text,logo},scenes[{text,image,start,dur,motion,fx,trans}],words[{w,start,end}]}
    Schreibt dest/index.html. Medien liegen schon in dest."""
    dest = Path(dest)
    c = props["color"]; dur = props["duration"]
    parts, js = [], []

    # durchgehender Hintergrund (Verlauf + wandernde Lichtflecken), füllt das ganze Bild
    parts.append(f'<div id="bg" class="abs"></div><div id="glow1" class="abs glow"></div><div id="glow2" class="abs glow"></div>')
    js.append(f'tl.to("#bg",{{backgroundPosition:"0% 100%",duration:{dur},ease:"none"}},0);'
              f'tl.fromTo("#glow1",{{x:-200,y:200}},{{x:300,y:-300,duration:{dur},ease:"sine.inOut"}},0);'
              f'tl.fromTo("#glow2",{{x:300,y:-100}},{{x:-250,y:400,duration:{dur},ease:"sine.inOut"}},0);')

    for i, s in enumerate(props["scenes"]):
        st, d = s["start"], s["dur"]
        motion = s.get("motion") if s.get("motion") in MOTIONS else MOTIONS[i % len(MOTIONS)]
        fx = s.get("fx") if s.get("fx") in FX else FX[i % len(FX)]
        tr = s.get("trans") if s.get("trans") in TRANS else TRANS[i % len(TRANS)]
        sid = f"sc{i}"
        img = f'<img id="{sid}i" class="abs" src="{_e(s["image"])}" alt="">' if s.get("image") else \
            f'<div id="{sid}i" class="abs shapes"><i></i><i></i><i></i></div>'
        text = s.get("text", "").strip()
        ph = s.get("physics") if s.get("physics") in PHYSICS else ""
        card = s.get("card") or ""
        phh = phj = cardh = ""
        if card:
            cs = st + 0.35; cd = max(0.5, min(d - 0.35, s.get("card_dur") or 99))
            cardh = (f'<video id="{sid}c" class="clip card" src="{_e(card)}" muted playsinline data-start="{cs:.3f}" '
                    f'data-duration="{cd:.3f}" data-track-index="{50 + i}"></video>')
            phj += (f'tl.fromTo("#{sid}c",{{opacity:0,scale:.6,y:60}},{{opacity:1,scale:1,y:0,duration:0.4,ease:"back.out(1.8)"}},{cs:.3f});'
                    f'tl.to("#{sid}c",{{opacity:0,duration:0.12}},{st + d - 0.12:.3f});')
        if ph:
            a, b = _physics(sid, ph, st, d, 1000 + i * 77); phh += a; phj += b
        words = "".join(f'<span class="w">{_e(w)}</span> ' for w in text.split())
        parts.append(
            f'<div id="{sid}" class="clip abs scene" data-start="{st:.3f}" data-duration="{d:.3f}" data-track-index="{i + 1}">'
            f'{img}<div class="abs shade"></div>{phh}'
            f'<div id="{sid}w" class="abs wipe"></div>'
            f'<div id="{sid}t" class="stext {fx}">{words}</div></div>{cardh}')
        if phj: js.append(phj)
        # Kamerabewegung: langsame Fahrt über die ganze Szene
        z0, z1, x0, x1, y0, y1 = {
            "push_in": (1.05, 1.22, 0, 0, 0, 0), "pull_out": (1.25, 1.06, 0, 0, 0, 0),
            "pan_left": (1.18, 1.18, 50, -50, 0, 0), "pan_right": (1.18, 1.18, -50, 50, 0, 0),
            "drift_up": (1.16, 1.16, 0, 0, 50, -50), "drift_down": (1.16, 1.16, 0, 0, -50, 50)}[motion]
        js.append(f'tl.fromTo("#{sid}i",{{scale:{z0},x:{x0},y:{y0}}},{{scale:{z1},x:{x1},y:{y1},duration:{d:.3f},ease:"none"}},{st:.3f});')
        # Übergang rein/raus
        fi = 0.22
        if tr == "flash":
            js.append(f'tl.fromTo("#{sid}",{{opacity:0,filter:"brightness(2.4)"}},{{opacity:1,filter:"brightness(1)",duration:{fi},ease:"power2.out"}},{st:.3f});')
        elif tr == "zoom":
            js.append(f'tl.fromTo("#{sid}",{{opacity:0,scale:1.25}},{{opacity:1,scale:1,duration:{fi + .1:.2f},ease:"power3.out"}},{st:.3f});')
        elif tr == "wipe":
            js.append(f'tl.fromTo("#{sid}",{{opacity:1,clipPath:"inset(0 100% 0 0)"}},{{clipPath:"inset(0 0% 0 0)",duration:{fi + .1:.2f},ease:"power3.inOut"}},{st:.3f});')
        else:
            js.append(f'tl.fromTo("#{sid}",{{opacity:0}},{{opacity:1,duration:{fi},ease:"power1.out"}},{st:.3f});')
        if i < len(props["scenes"]) - 1:
            js.append(f'tl.to("#{sid}",{{opacity:0,duration:0.12,ease:"power1.in"}},{st + d - 0.12:.3f});')
        # Text-Effekt, Wort für Wort versetzt
        if text:
            t0 = st + 0.12
            sel = f"#{sid}t .w"
            if fx == "pop":
                js.append(f'tl.fromTo("{sel}",{{opacity:0,scale:0.3,y:40}},{{opacity:1,scale:1,y:0,duration:0.38,ease:"back.out(2.2)",stagger:0.09}},{t0:.3f});')
            elif fx == "slide":
                js.append(f'tl.fromTo("{sel}",{{opacity:0,x:-120}},{{opacity:1,x:0,duration:0.4,ease:"power3.out",stagger:0.08}},{t0:.3f});')
            elif fx == "stamp":
                js.append(f'tl.fromTo("#{sid}t",{{opacity:0,scale:2.4,rotation:-6}},{{opacity:1,scale:1,rotation:-2,duration:0.28,ease:"power4.in"}},{t0:.3f});'
                          f'tl.to("#{sid}t",{{x:6,duration:0.05,yoyo:true,repeat:3}},{t0 + .28:.3f});')
            elif fx == "rise":
                js.append(f'tl.fromTo("{sel}",{{opacity:0,y:90,filter:"blur(12px)"}},{{opacity:1,y:0,filter:"blur(0px)",duration:0.5,ease:"power3.out",stagger:0.1}},{t0:.3f});')
            else:   # split: Wörter kommen abwechselnd von links und rechts
                n = len(text.split())
                for k in range(n):
                    js.append(f'tl.fromTo("#{sid}t .w:nth-child({k + 1})",{{opacity:0,x:{-300 if k % 2 == 0 else 300}}},{{opacity:1,x:0,duration:0.4,ease:"power3.out"}},{t0 + k * 0.1:.3f});')

    # Untertitel Wort für Wort, aktuelles Wort gelb und größer
    blks = _blocks(props.get("words") or [])
    for bi, blk in enumerate(blks):
        b0, b1 = max(0, blk[0]["start"] - 0.05), min(dur, blk[-1]["end"] + 0.35)
        if bi + 1 < len(blks): b1 = min(b1, blks[bi + 1][0]["start"] - 0.07)
        spans = "".join(f'<span class="sw" id="sw{bi}_{k}">{_e(w["w"])}</span> ' for k, w in enumerate(blk))
        parts.append(f'<div id="sb{bi}" class="clip abs subs" data-start="{b0:.3f}" data-duration="{max(0.2, b1 - b0):.3f}" data-track-index="30">{spans}</div>')
        js.append(f'tl.fromTo("#sb{bi}",{{opacity:0,y:30}},{{opacity:1,y:0,duration:0.12,ease:"power2.out"}},{b0:.3f});')
        for k, w in enumerate(blk):
            js.append(f'tl.fromTo("#sw{bi}_{k}",{{scale:1,color:"#fff"}},{{scale:1.14,color:"#ffe14a",duration:0.08,ease:"power2.out"}},{w["start"]:.3f});'
                      f'tl.to("#sw{bi}_{k}",{{scale:1,color:"#fff",duration:0.1}},{max(w["end"], w["start"] + .12):.3f});')

    # Fortschrittsbalken ganz oben (ruhige Bewegung durchs ganze Video)
    parts.append(f'<div id="prog" class="abs"></div>')
    js.append(f'tl.fromTo("#prog",{{scaleX:0}},{{scaleX:1,duration:{dur},ease:"none"}},0);')

    wm = props.get("watermark") or {}
    if wm.get("text") or wm.get("logo"):
        logo = f'<img src="{_e(wm["logo"])}" alt="">' if wm.get("logo") else ""
        parts.append(f'<div id="wm" class="abs">{logo}<span>{_e(wm.get("text", ""))}</span></div>')

    audio = f'<audio id="vo" src="{_e(props["voice"])}" data-start="0" data-duration="{dur:.3f}" data-track-index="40" data-volume="1"></audio>' if props.get("voice") else ""

    doc = f"""<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width={W}, height={H}">
<script src="gsap.min.js"></script>
<script src="matter.min.js"></script>
<style>
*{{margin:0;padding:0;box-sizing:border-box}}
html,body{{width:{W}px;height:{H}px;overflow:hidden;background:#000}}
#root{{position:relative;width:{W}px;height:{H}px;overflow:hidden;font-family:Inter,'Helvetica Neue',Arial,sans-serif}}
.abs{{position:absolute;left:0;top:0;width:100%;height:100%}}
#bg{{background:linear-gradient(160deg,{_hsl(c,0,.9,.45)},{_hsl(c,40,.8,.28)} 35%,{_hsl(c,-40,.9,.2)} 65%,{_hsl(c,20,.9,.4)});background-size:100% 300%;background-position:0% 0%}}
.glow{{background:radial-gradient(circle at 50% 50%,rgba(255,255,255,.22),transparent 45%);width:140%;height:70%;left:-20%;top:15%}}
.scene{{overflow:hidden}}
.scene img{{object-fit:cover}}
.shapes i{{position:absolute;border-radius:50%;background:rgba(255,255,255,.12)}}
.shapes i:nth-child(1){{width:700px;height:700px;left:-150px;top:250px}}
.shapes i:nth-child(2){{width:500px;height:500px;right:-100px;top:900px;background:rgba(255,255,255,.08)}}
.shapes i:nth-child(3){{width:300px;height:300px;left:350px;top:1300px;background:rgba(255,255,255,.16)}}
.shade{{background:linear-gradient(180deg,rgba(0,0,0,.45),rgba(0,0,0,.06) 32%,rgba(0,0,0,.06) 55%,rgba(0,0,0,.6))}}
.stext{{position:absolute;left:70px;right:70px;top:300px;text-align:center;font:900 100px/1.04 Inter,'Helvetica Neue',Arial,sans-serif;
 color:#fff;text-transform:uppercase;letter-spacing:-2px;text-shadow:0 8px 34px rgba(0,0,0,.6)}}
.stext .w{{display:inline-block}}
.phys{{pointer-events:none}}
.card{{position:absolute;left:150px;top:600px;width:780px;height:780px;border:9px solid #1d1530;border-radius:48px;object-fit:cover;box-shadow:0 18px 0 rgba(0,0,0,.3)}}
.pb{{position:absolute;left:0;top:0;border:7px solid #1d1530;box-shadow:0 10px 0 rgba(0,0,0,.28)}}
.pb i{{position:absolute;left:18%;top:14%;width:26%;height:16%;border-radius:50%;background:rgba(255,255,255,.55)}}
.pb u{{position:absolute;top:44%;width:11%;height:15%;border-radius:50%;background:#1d1530}}
.pb u:nth-of-type(1){{left:30%}}.pb u:nth-of-type(2){{right:30%}}
.subs{{display:flex;flex-wrap:wrap;gap:6px 30px;justify-content:center;align-content:flex-end;padding:0 60px 400px;
 font:800 78px/1.15 Inter,Arial,sans-serif;text-shadow:0 4px 24px rgba(0,0,0,.85)}}
.sw{{display:inline-block;margin:0 6px;color:#fff;-webkit-text-stroke:3px rgba(0,0,0,.35);paint-order:stroke fill}}
#prog{{height:10px;background:rgba(255,255,255,.85);transform-origin:left center;opacity:.8}}
#wm{{width:auto;height:auto;left:44px;top:auto;bottom:150px;display:flex;align-items:center;gap:12px;opacity:.55}}
#wm img{{height:50px;width:auto}}
#wm span{{font:700 34px Inter,Arial,sans-serif;color:#fff;text-shadow:0 2px 10px rgba(0,0,0,.6)}}
</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{dur:.3f}" data-width="{W}" data-height="{H}">
{''.join(parts)}
{audio}
</div>
<script>
const tl = gsap.timeline({{ paused: true }});
{chr(10).join(js)}
window.__timelines["main"] = tl;
tl.seek(0);
</script></body></html>"""
    (dest / "index.html").write_text(doc, encoding="utf-8")


def gsap_file():
    """gsap.min.js liegt lokal (npm ci in planner/hyperframes), damit das Rendern ohne CDN klappt."""
    p = HF / "node_modules" / "gsap" / "dist" / "gsap.min.js"
    if not p.exists(): raise RuntimeError("gsap fehlt: npm ci in planner/hyperframes")
    return p


def render(job, out, log=print):
    """Rendert job/index.html zu out (MP4). Gibt bei Fehler die letzten Zeilen als RuntimeError."""
    cmd = ["npx", "--no-install", "hyperframes", "render", "-o", str(out), "-q", "standard", "-w", "2"]
    p = subprocess.run(cmd, cwd=job, capture_output=True, text=True)
    if p.returncode != 0 or not Path(out).exists():
        tail = " | ".join((p.stdout + p.stderr).strip().splitlines()[-6:])
        raise RuntimeError("HyperFrames: " + tail[-250:])


def matter_file():
    p = HF / "node_modules" / "matter-js" / "build" / "matter.min.js"
    if not p.exists(): raise RuntimeError("matter-js fehlt: npm ci in planner/hyperframes")
    return p
