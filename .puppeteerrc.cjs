const { join } = require('path');

/**
 * @type {import("puppeteer").Configuration}
 */
module.exports = {
  // Changes the cache location for Puppeteer.
  cacheDirectory: join(__dirname, '.cache', 'puppeteer'),
  chrome: {
    // The Chrome version bundled with this puppeteer release. Test snapshots
    // depend on the browser version; CI reads this value to install the
    // same Chrome build.
    version: '158.0.8127.91',
  },
  'chrome-headless-shell': {
    // Tests run Chrome in (new) headless mode, so the shell is not needed.
    skipDownload: true,
  },
};
