const puppeteer = require('puppeteer');
(async () => {
  try {
    const browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    const page = await browser.newPage();
    await page.setContent('<h1>Test</h1>', { waitUntil: 'networkidle0' });
    const pdf = await page.pdf();
    console.log('PDF generated, size:', pdf.length);
    await browser.close();
  } catch (e) {
    console.error('Error:', e);
  }
})();
