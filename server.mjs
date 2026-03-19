import http from 'http';
import fs from 'fs';
import puppeteer from 'puppeteer';
import { fileURLToPath } from 'url';
import path from 'path';
import os from 'os';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 4001;

let browser;
async function getBrowser() {
  if (!browser || !browser.connected) {
    browser = await puppeteer.launch({
      headless: true,
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });
  }
  return browser;
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '')) {
    const html = fs.readFileSync(path.join(__dirname, 'eid.html'), 'utf-8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }

  if (req.method === 'POST' && req.url === '/render-eid') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', async () => {
      try {
        const { theme } = JSON.parse(body);
        const designId = theme || 'd1';

        let eidSrc = fs.readFileSync(path.join(__dirname, 'eid.html'), 'utf-8');
        eidSrc = eidSrc.replace(
          'init();',
          `currentDesign = '${designId}'; init(); document.querySelectorAll('.controls,.picker,.dl-row,.dl-btn,.page-title,.page-sub').forEach(e=>e.remove()); document.body.style.padding='0'; document.querySelector('.card-frame').style.boxShadow='none'; document.querySelector('.card-frame').style.borderRadius='0';`
        );
        const tmpFile = path.join(os.tmpdir(), `eid_render_${Date.now()}.html`);
        fs.writeFileSync(tmpFile, eidSrc, 'utf-8');

        const b = await getBrowser();
        const page = await b.newPage();
        await page.setViewport({ width: 800, height: 800, deviceScaleFactor: 6 });
        await page.goto('file://' + tmpFile, { waitUntil: 'networkidle0' });
        await page.waitForFunction(() => document.fonts.ready);
        await new Promise(r => setTimeout(r, 3000));

        const el = await page.$('.card');
        const buf = Buffer.from(await el.screenshot({ type: 'png' }));
        await page.close();
        try { fs.unlinkSync(tmpFile); } catch (_) {}

        const base64 = buf.toString('base64');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ image: base64 }));
      } catch (err) {
        console.error('RENDER ERROR:', err);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message || 'render failed' }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`Eid Greeting Card running at http://localhost:${PORT}`);
});
