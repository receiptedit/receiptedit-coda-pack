// Renders the listing images with Playwright's bundled Chromium (never the everyday Chrome).
// node assets/src/shoot.cjs
const path = require('path');
// Set PLAYWRIGHT_MODULE to the path of a playwright package if it is not installed here.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');


const jobs = [
  { html: 'cover.html', out: 'cover-1200x630.png', width: 1200, height: 630 },
  { html: 'shot-1-sales-tax.html', out: 'screenshot-1-sales-tax.png', width: 1280, height: 800 },
  { html: 'shot-2-totals.html', out: 'screenshot-2-invoice-totals.png', width: 1280, height: 800 },
  { html: 'shot-3-create-invoice.html', out: 'screenshot-3-create-invoice.png', width: 1280, height: 800 },
  { html: 'go-square.html', out: 'go-image-1200x1200.png', width: 1200, height: 1200 },
];

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const job of jobs) {
      const page = await browser.newPage({ viewport: { width: job.width, height: job.height } });
      await page.goto('file://' + path.join(__dirname, job.html));
      await page.waitForLoadState('networkidle');
      await page.screenshot({ path: path.join(__dirname, '..', job.out) });
      await page.close();
      console.log('wrote', job.out);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
