// يبني الملف الواحد المستقل من المصدر: CSS/JS/seed داخله بلا مراجع خارجية
const fs = require('fs'), path = require('path');
const dir = __dirname;
let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
html = html.replace('<link rel="manifest" href="manifest.json">\n', '');
for (const f of ['logic.js', 'seed.js', 'app.js']) {
  const code = fs.readFileSync(path.join(dir, f), 'utf8');
  html = html.replace(`<script src="${f}"></script>`, '<script>\n' + code + '\n</script>');
}
const out = path.join(dir, '..', 'your_files', 'sudaroof.html');
fs.writeFileSync(out, html);
console.log('built', out, html.length, 'bytes');
