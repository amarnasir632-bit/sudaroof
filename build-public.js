// يبني public/ بقائمة سماح فقط: ما يُنشر على Cloudflare Pages هو ملفات التشغيل،
// لا الاختبارات ولا المستندات ولا ملفات سطح المكتب ولا الشعارات التجريبية.
const fs = require('fs'), path = require('path');
const FILES = ['index.html', 'app.js', 'logic.js', 'seed.js', 'sync-core.js', 'sync.js',
  'fonts.css', 'logo.svg', 'manifest.json', 'sw.js', '_headers'];
function buildPublic(dir) {
  const out = path.join(dir, 'public');
  fs.mkdirSync(out, { recursive: true });
  for (const f of fs.readdirSync(out)) fs.rmSync(path.join(out, f), { recursive: true, force: true });
  for (const f of FILES) fs.copyFileSync(path.join(dir, f), path.join(out, f));
  return FILES;
}
if (require.main === module) console.log('public:', buildPublic(__dirname).join(' '));
module.exports = { FILES, buildPublic };
