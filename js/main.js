import { initRoles } from './roles.js';
import { initPeek } from './peek.js';
import { initEcs } from './ecs.js';
import { initPerf } from './perf.js';
import { initAgents } from './agents.js';
import { initWork } from './work.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

// 3D labels are drawn to canvases, so the web fonts must be ready first.
await Promise.race([
  Promise.all(['600 40px Inter', '500 40px Inter', '500 40px "JetBrains Mono"'].map(f => document.fonts.load(f))),
  new Promise(r => setTimeout(r, 2000)),
]);

initRoles($('#roles'), $('#roles-legend'));
initWork($('#work-stage'), $('#work-readout'));
initPeek($('#peek-stage'), $$('.tabs button'), $$('[data-caption]'), $('#peek-readout'));
initEcs($('#ecs-stage'), $('#ecs-code'), $('#ecs-model'), $('#ecs-ops'));
initPerf($('#perf-stage'), $('#perf-code'), $('#perf-ops'), $('#perf-big'));
initAgents($('#agents-stage'), $('#agents-log'), $('#agents-count'), $('#agents-runs'));
