// Builds ONE self-contained HTML file (no server needed): dist/z-rights-360.html
// Run: node build-phone.js
const fs = require('fs'), path = require('path');
const P = (f) => fs.readFileSync(path.join(__dirname, 'public', f), 'utf8');
let html = P('index.html');
html = html.replace('<link rel="stylesheet" href="styles.css" />', `<style>\n${P('styles.css')}\n</style>`);
html = html.replace(/<script src="([\w.-]+)"><\/script>/g, (_, f) => `<script>\n${P(f).replace(/<\/script/gi, '<\\/script')}\n</script>`);
html = html.replace('<script>', '<script>window.ZR_ARTIFACT = true;</script>\n<script>');
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'z-rights-360.html'), html);
// GitHub Pages serves docs/index.html as a free public website
fs.mkdirSync(path.join(__dirname, 'docs'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'docs', 'index.html'), html);
console.log('Built dist/z-rights-360.html (' + Math.round(html.length / 1024) + ' KB) — open it directly in any browser.');
