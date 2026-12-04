// Remove files the app never needs to shrink the package.
const fs = require('fs');
const path = require('path');
exports.default = async ctx => {
  for (const f of ['LICENSES.chromium.html']) {
    fs.rmSync(path.join(ctx.appOutDir, f), { force: true });
  }
};
