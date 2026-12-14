// The rule that keeps the rework safe: src/sim/ imports only from src/sim/ (no DOM, no Three.js, no UI).
import fs from 'fs';
import path from 'path';
const dir = 'src/sim';
let bad = 0;
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
  const src = fs.readFileSync(path.join(dir, f), 'utf8');
  for (const m of src.matchAll(/^import .* from '([^']+)'/gm)) if (!m[1].startsWith('./')) { console.error(`${dir}/${f} imports ${m[1]}`); bad++; }
  for (const word of ['document.', 'window.', '$(']) if (src.includes(word)) { console.error(`${dir}/${f} uses ${word}`); bad++; }
}
if (bad) process.exit(1);
console.log('sim/ is free of UI, DOM and rendering imports');
