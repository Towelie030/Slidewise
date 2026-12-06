import React from "react";
import {AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from "remotion";

export type Word = {w: string; start: number; end: number};          // Sekunden
export type Scene = {text: string; image: string; start: number; frames: number};
export type Props = {
  fps: number; frames: number; color: string; title: string; voice: string;
  watermark: {text: string; logo: string}; scenes: Scene[]; words: Word[];
};

const hsl = (hex: string, dh = 0, s = 1, l = 1) => {
  const n = parseInt(hex.replace("#", "") || "3d7bf0", 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, sat = 0; const li = (mx + mn) / 2;
  if (mx !== mn) { const d = mx - mn; sat = li > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  return `hsl(${(h + dh + 360) % 360}, ${Math.round(Math.min(100, sat * 100 * s))}%, ${Math.round(Math.min(100, li * 100 * l))}%)`;
};

// Durchgehender Hintergrund: fließender Verlauf, füllt das ganze Bild, nie Balken.
const Flow: React.FC<{color: string}> = ({color}) => {
  const f = useCurrentFrame(), a = (f / 4) % 360;
  return (
    <AbsoluteFill style={{background: `linear-gradient(${a}deg, ${hsl(color, 0, 0.9, 0.45)}, ${hsl(color, 40, 0.8, 0.28)} 55%, ${hsl(color, -40, 0.9, 0.2)})`}}>
      <AbsoluteFill style={{background: `radial-gradient(circle at ${50 + 30 * Math.sin(f / 50)}% ${40 + 25 * Math.cos(f / 70)}%, rgba(255,255,255,0.18), transparent 55%)`}} />
    </AbsoluteFill>
  );
};

const SceneBg: React.FC<{scene: Scene; i: number}> = ({scene, i}) => {
  const f = useCurrentFrame();
  const fade = Math.min(10, scene.frames / 4);
  const op = interpolate(f, [0, fade, scene.frames - fade, scene.frames], [0, 1, 1, 0], {extrapolateLeft: "clamp", extrapolateRight: "clamp"});
  const z = 1.06 + (f / scene.frames) * 0.12, dir = i % 2 ? -1 : 1;
  return scene.image ? (
    <AbsoluteFill style={{opacity: op}}>
      <Img src={staticFile(scene.image)} style={{width: "100%", height: "100%", objectFit: "cover", transform: `scale(${z}) translateX(${dir * (f / scene.frames - 0.5) * 40}px)`}} />
    </AbsoluteFill>
  ) : null;
};

const SceneText: React.FC<{scene: Scene}> = ({scene}) => {
  const f = useCurrentFrame(), {fps} = useVideoConfig();
  const sp = spring({frame: f, fps, config: {damping: 14, stiffness: 120}});
  const out = interpolate(f, [scene.frames - 8, scene.frames], [1, 0], {extrapolateLeft: "clamp", extrapolateRight: "clamp"});
  return (
    <AbsoluteFill style={{justifyContent: "flex-start", alignItems: "center", paddingTop: 330, opacity: out}}>
      <div style={{transform: `translateY(${(1 - sp) * 60}px) scale(${0.9 + sp * 0.1})`, opacity: sp, maxWidth: 900, textAlign: "center",
        font: "900 92px/1.05 Inter, 'Helvetica Neue', Arial, sans-serif", color: "#fff", textTransform: "uppercase", letterSpacing: -1,
        textShadow: "0 6px 30px rgba(0,0,0,.55)"}}>{scene.text}</div>
    </AbsoluteFill>
  );
};

// Untertitel Wort für Wort: 3-4 Wörter pro Block, aktuelles Wort hervorgehoben.
const Subs: React.FC<{words: Word[]; color: string}> = ({words, color}) => {
  const f = useCurrentFrame(), {fps} = useVideoConfig(), t = f / fps;
  if (!words.length) return null;
  const blocks: Word[][] = []; let cur: Word[] = [];
  words.forEach(w => { cur.push(w); if (cur.length >= 4 || /[.!?]$/.test(w.w)) { blocks.push(cur); cur = []; } });
  if (cur.length) blocks.push(cur);
  const bi = blocks.findIndex((b, i) => t >= b[0].start - 0.05 && t < (blocks[i + 1]?.[0].start ?? 1e9) - 0.02);
  const blk = blocks[bi]; if (!blk || t > blk[blk.length - 1].end + 0.6) return null;
  return (
    <AbsoluteFill style={{justifyContent: "flex-end", alignItems: "center", paddingBottom: 380}}>
      <div style={{display: "flex", flexWrap: "wrap", gap: "6px 18px", justifyContent: "center", maxWidth: 960, font: "800 74px/1.15 Inter, Arial, sans-serif", textShadow: "0 4px 22px rgba(0,0,0,.8)"}}>
        {blk.map((w, i) => { const on = t >= w.start && t < w.end + 0.05;
          return <span key={i} style={{color: on ? "#ffe14a" : "#fff", transform: `scale(${on ? 1.12 : 1})`, display: "inline-block", WebkitTextStroke: "3px rgba(0,0,0,.35)", paintOrder: "stroke fill"}}>{w.w}</span>; })}
      </div>
    </AbsoluteFill>
  );
};

// Wasserzeichen: immer am selben Platz (oben links am Rand), klein, ca. 55 % deckend.
const Mark: React.FC<{wm: Props["watermark"]}> = ({wm}) => (!wm.text && !wm.logo) ? null : (
  <AbsoluteFill style={{justifyContent: "flex-start", alignItems: "flex-start", padding: "52px 0 0 44px", opacity: 0.55}}>
    <div style={{display: "flex", alignItems: "center", gap: 12}}>
      {wm.logo ? <Img src={staticFile(wm.logo)} style={{height: 50, width: "auto"}} /> : null}
      {wm.text ? <span style={{font: "700 34px Inter, Arial, sans-serif", color: "#fff", textShadow: "0 2px 10px rgba(0,0,0,.6)"}}>{wm.text}</span> : null}
    </div>
  </AbsoluteFill>
);

export const Main: React.FC<Props> = p => (
  <AbsoluteFill style={{background: "#000"}}>
    <Flow color={p.color} />
    {p.scenes.map((s, i) => <Sequence key={i} from={s.start} durationInFrames={s.frames}><SceneBg scene={s} i={i} /></Sequence>)}
    <AbsoluteFill style={{background: "linear-gradient(180deg, rgba(0,0,0,.35), rgba(0,0,0,.05) 35%, rgba(0,0,0,.05) 60%, rgba(0,0,0,.5))"}} />
    {p.scenes.map((s, i) => <Sequence key={"t" + i} from={s.start} durationInFrames={s.frames}><SceneText scene={s} /></Sequence>)}
    <Subs words={p.words} color={p.color} />
    <Mark wm={p.watermark} />
    {p.voice ? <Audio src={staticFile(p.voice)} /> : null}
  </AbsoluteFill>
);
