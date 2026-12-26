// يبني الملف الواحد المستقل من المصدر: CSS/JS/seed وخط Cairo داخله بلا مراجع خارجية
const fs = require('fs'), path = require('path');
const dir = __dirname;
let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
html = html.replace('<link rel="manifest" href="manifest.json">\n', '');
// تضمين خط Cairo (fonts.css بصيغة data URI) داخل الملف الواحد ليعمل دون اتصال
const fontsCss = fs.readFileSync(path.join(dir, 'fonts.css'), 'utf8');
html = html.replace(/<link rel="stylesheet" href="fonts\.css(\?v=[^"]*)?">/, '<style>\n' + fontsCss + '</style>');
for (const f of ['logic.js', 'seed.js', 'sync-core.js', 'sync.js', 'app.js']) {
  const code = fs.readFileSync(path.join(dir, f), 'utf8');
  html = html.replace(new RegExp('<script src="' + f.replace('.', '\\.') + '(\\?v=[^"]*)?"></script>'), () => '<script>\n' + code + '\n</script>');
}
const out = path.join(dir, '..', 'your_files', 'sudaroof.html');
fs.writeFileSync(out, html);
fs.writeFileSync(path.join(dir, 'sudaroof.html'), html); // نسخة المستودع تبقى حديثة
console.log('built', out, html.length, 'bytes');
