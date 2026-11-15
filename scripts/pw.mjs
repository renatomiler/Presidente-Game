// Carrega o Playwright instalado localmente ou globalmente (CommonJS via NODE_PATH).
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require('/opt/node-tools/node_modules/playwright'); }
export const { chromium, webkit, devices } = pw;
