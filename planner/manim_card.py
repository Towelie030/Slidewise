"""Manim-Szene für Autoforge: animiertes Diagramm-Kärtchen (Balken, Linie, Zähler) im Cartoon-Look.
Daten kommen als JSON in der Umgebungsvariable MANIM_CHART. Kein LaTeX nötig (nur Text), rendert 900x900."""
import json
import os

from manim import (BLACK, DOWN, LEFT, ORIGIN, RIGHT, UP, Create, FadeIn, FadeOut, Line, Rectangle, RoundedRectangle,
                   Scene, Text, VGroup, ValueTracker, Write, always_redraw, config, rate_functions, smooth, Dot, VMobject,
                   ManimColor, Transform, AnimationGroup, GrowFromEdge, LaggedStart)
import numpy as np

CFG = json.loads(os.environ["MANIM_CHART"])
INK = ManimColor("#1d1530")
PAL = ["#ff5d73", "#ffb347", "#ffe14a", "#5fd38d", "#4db8ff", "#a78bfa", "#ff8ad8"]
config.background_color = ManimColor("#fff6e0")
config.frame_width, config.frame_height = 9.0, 9.0


def fmt(v):
    return f"{v:,.0f}" if abs(v) >= 100 else (f"{v:.1f}".rstrip("0").rstrip(".") if v != int(v) else str(int(v)))


class Card(Scene):
    def construct(self):
        kind = CFG.get("kind", "bars")
        labels = [str(x) for x in CFG.get("labels", [])][:6]
        vals = [float(x) for x in CFG.get("values", [])][: len(labels)] or [1.0]
        labels = labels[: len(vals)]
        title = Text(CFG.get("title", ""), font_size=44, color=INK, weight="BOLD").to_edge(UP, buff=0.5)
        title.scale_to_fit_width(min(title.width, 8.0))
        self.play(Write(title), run_time=0.6)
        if kind == "counter":
            self.counter(vals[-1], labels[-1] if labels else "")
        elif kind == "line" and len(vals) >= 2:
            self.line(labels, vals)
        else:
            self.bars(labels, vals)
        self.wait(float(CFG.get("hold", 1.0)))

    def bars(self, labels, vals):
        n, mx = len(vals), max(max(vals), 1e-9)
        W, H, base = 7.4, 5.2, -3.3
        bw = W / n * 0.62
        group, tags = VGroup(), VGroup()
        for i, (l, v) in enumerate(zip(labels, vals)):
            x = -W / 2 + W / n * (i + 0.5)
            h = max(0.15, H * v / mx)
            r = RoundedRectangle(corner_radius=0.18, width=bw, height=h, fill_color=ManimColor(PAL[i % len(PAL)]), fill_opacity=1,
                                 stroke_color=INK, stroke_width=7)
            r.move_to([x, base + h / 2, 0])
            group.add(r)
            lab = Text(l, font_size=28, color=INK, weight="BOLD").scale_to_fit_width(min(bw * 1.4, 1.5)) if len(l) > 6 else Text(l, font_size=28, color=INK, weight="BOLD")
            lab.next_to(r, DOWN, buff=0.12).set_y(base - 0.3)
            val = Text(fmt(v), font_size=32, color=INK, weight="BOLD").next_to(r, UP, buff=0.12)
            tags.add(VGroup(lab, val))
        floor = Line([-4.1, base, 0], [4.1, base, 0], color=INK, stroke_width=8)
        self.play(Create(floor), run_time=0.3)
        self.play(LaggedStart(*[GrowFromEdge(r, DOWN) for r in group], lag_ratio=0.25), run_time=1.6, rate_func=smooth)
        self.play(LaggedStart(*[FadeIn(t, shift=UP * 0.2) for t in tags], lag_ratio=0.15), run_time=0.8)

    def line(self, labels, vals):
        n, lo, hi = len(vals), min(vals), max(vals)
        span = (hi - lo) or 1.0
        pts = [np.array([-3.5 + 7.0 * i / (n - 1), -2.6 + 4.6 * (v - lo) / span, 0]) for i, v in enumerate(vals)]
        axis = Line([-4, -3.3, 0], [4, -3.3, 0], color=INK, stroke_width=8)
        path = VMobject(color=ManimColor(PAL[0]), stroke_width=14).set_points_as_corners(pts)
        self.play(Create(axis), run_time=0.3)
        self.play(Create(path), run_time=1.8, rate_func=rate_functions.ease_in_out_sine)
        dots = VGroup(*[Dot(p, radius=0.17, color=ManimColor(PAL[2]), stroke_color=INK, stroke_width=6) for p in pts])
        tags = VGroup(*[Text(labels[i], font_size=26, color=INK, weight="BOLD").move_to([pts[i][0], -3.7, 0]) for i in range(min(n, len(labels)))])
        self.play(LaggedStart(*[FadeIn(d, scale=0.3) for d in dots], lag_ratio=0.15), FadeIn(tags), run_time=0.9)
        end = Text(fmt(vals[-1]), font_size=44, color=INK, weight="BOLD").next_to(pts[-1], UP, buff=0.3)
        self.play(FadeIn(end, shift=UP * 0.2), run_time=0.4)

    def counter(self, v, unit):
        t = ValueTracker(0)
        num = always_redraw(lambda: Text(fmt(t.get_value()), font_size=170, color=ManimColor(PAL[0]), weight="BOLD").move_to(ORIGIN + UP * 0.2))
        if num.width > 8: num.scale_to_fit_width(8)
        lab = Text(unit, font_size=44, color=INK, weight="BOLD").move_to(DOWN * 2.2)
        self.add(num)
        self.play(t.animate.set_value(v), run_time=1.8, rate_func=rate_functions.ease_out_cubic)
        self.play(FadeIn(lab, shift=UP * 0.3), run_time=0.5)
