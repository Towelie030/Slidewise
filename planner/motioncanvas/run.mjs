// Rendert die Motion-Canvas-Szene (src/scenes/flow.tsx) headless: Vite-Server starten, im Browser auf "Render" klicken,
// warten bis output/project.mp4 fertig und stabil ist, aufräumen. Aufruf: node run.mjs  (Daten stehen in src/data.json)
import {spawn} from 'node:child_process';
import {existsSync, rmSync, statSync} from 'node:fs';
import {chromium} from 'playwright';

const OUT = 'output/project.mp4', PORT = 9000;
rmSync('output', {recursive: true, force: true});
const vite = spawn('npx', ['--no-install', 'vite', '--port', String(PORT), '--strictPort'], {stdio: 'ignore'});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let code = 1;
try {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(`http://localhost:${PORT}/`)).ok) break; } catch {} await sleep(500); }
  const b = await chromium.launch();
  const p = await b.newPage({viewport: {width: 1400, height: 900}});
  await p.goto(`http://localhost:${PORT}/`); await sleep(4000);
  await p.locator('button:has-text("Render")').last().click();
  let last = -1, still = 0;
  for (let t = 0; t < 120; t++) {
    await sleep(1000);
    const s = existsSync(OUT) ? statSync(OUT).size : 0;
    if (s > 0 && s === last) { if (++still >= 3) break; } else still = 0;
    last = s;
  }
  await b.close();
  code = existsSync(OUT) && statSync(OUT).size > 0 ? 0 : 1;
} catch (e) { console.error(String(e).slice(0, 300)); }
vite.kill();
process.exit(code);
