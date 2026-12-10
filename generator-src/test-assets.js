const fs = require('fs');
const path = require('path');
const vm = require('vm');

const generatorPath = path.join(__dirname, '..', 'gallery-generator.html');
const generatorHtml = fs.readFileSync(generatorPath, 'utf8');
const payload = generatorHtml.match(/<script>\s*(window\.SITE_CSS[\s\S]*?)<\/script>/);

if (!payload) throw new Error('Could not find embedded site assets in gallery-generator.html');

const window = {};
vm.runInNewContext(payload[1], { window });

module.exports = {
  template: window.SITE_TEMPLATE,
  css: window.SITE_CSS,
  js: window.SITE_JS
};