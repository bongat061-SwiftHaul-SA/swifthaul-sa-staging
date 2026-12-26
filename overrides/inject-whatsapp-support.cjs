const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'source', 'dist');
const cssFile = 'whatsapp-support.css?v=whatsapp-support-20261226-v1';
const jsFile = 'whatsapp-support.js?v=whatsapp-support-20261226-v1';

function inject(file, base, platform) {
  if (!fs.existsSync(file)) throw new Error('WhatsApp support target missing: ' + file);
  let html = fs.readFileSync(file, 'utf8');
  const css = '<link rel="stylesheet" href="' + base + cssFile + '">';
  const script = '<script defer src="' + base + jsFile + '" data-platform="' + platform + '"></script>';
  if (!html.includes('whatsapp-support.css')) {
    if (!html.includes('</head>')) throw new Error('Missing </head> in ' + file);
    html = html.replace('</head>', css + '</head>');
  }
  if (!html.includes('whatsapp-support.js')) {
    if (!html.includes('</body>')) throw new Error('Missing </body> in ' + file);
    html = html.replace('</body>', script + '</body>');
  }
  fs.writeFileSync(file, html);
  const saved = fs.readFileSync(file, 'utf8');
  if (!saved.includes('whatsapp-support.css') || !saved.includes('whatsapp-support.js')) throw new Error('WhatsApp support injection failed: ' + file);
}

inject(path.join(root, 'index.html'), './public/', 'website');
inject(path.join(root, 'support', 'index.html'), '../public/', 'support');
inject(path.join(dist, 'index.html'), './public/', 'website');
inject(path.join(dist, 'support', 'index.html'), '../public/', 'support');
for (const app of ['customer', 'driver', 'company', 'admin']) {
  const directory = path.join(dist, app);
  const entries = app === 'customer' ? ['index.html', 'customer.html'] : ['index.html'];
  for (const entry of entries) inject(path.join(directory, entry), '../public/', app === 'admin' ? 'company' : app);
}
console.log('WhatsApp support popup injected into landing page, Support Centre, Customer, Driver and Company Admin apps.');
