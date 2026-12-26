// ينسخ ملفات التشغيل إلى desktop/app حتى تدخل app.asar فعلًا.
// ملفات ../ خارج مجلد desktop يستبعدها electron-builder صامتًا، فكان EXE فارغًا.
const fs = require('fs'), path = require('path');
const { FILES } = require('../build-public.js');
const out = path.join(__dirname, 'app');
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(out)) fs.rmSync(path.join(out, f), { recursive: true, force: true });
for (const f of FILES) fs.copyFileSync(path.join(__dirname, '..', f), path.join(out, f));
console.log('desktop/app:', FILES.join(' '));
