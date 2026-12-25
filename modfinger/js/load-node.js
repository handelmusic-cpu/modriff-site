// Loads every mõdFïnger script into one MF namespace for Node tests (browser uses <script> tags).
var FILES = ['theory.js', 'clefs.js', 'staff.js', 'instruments.js',
  'data/woodwinds.js', 'data/brass.js', 'data/strings.js', 'data/fretted.js', 'data/keyboards.js',
  'data/packets.js', 'charts.js', 'sheet.js', 'review-core.js', 'appcore.js'];
var path = require('path'), fs = require('fs');
FILES.forEach(function (f) { var p = path.join(__dirname, f); if (fs.existsSync(p)) require(p); });
module.exports = globalThis.MF;
