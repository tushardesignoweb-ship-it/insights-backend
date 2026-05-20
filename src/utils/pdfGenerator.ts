import puppeteer from 'puppeteer';
import { Response } from 'express';
import { marked } from 'marked';

export async function generateAnalysisPDF(
  res: Response,
  analysis: any,
  filename: string
): Promise<void> {
  const isLegacy = !!analysis.markdownReport && !analysis.detailedReport;
  
  let htmlContent = "";
  if (isLegacy) {
    htmlContent = `<div class="main-content" style="padding: 40px 48px;">${marked(analysis.markdownReport || "")}</div>`;
  } else {
    const getCleanHtml = (htmlStr: string) => {
      if (!htmlStr) return "";
      let clean = htmlStr.trim();
      if (clean.startsWith("\`\`\`html")) clean = clean.substring(7).trim();
      else if (clean.startsWith("\`\`\`")) clean = clean.substring(3).trim();
      if (clean.endsWith("\`\`\`")) clean = clean.substring(0, clean.length - 3).trim();
      return clean;
    };

    const cleanDetailed = getCleanHtml(analysis.detailedReport || "");
    const isHtmlReport = cleanDetailed.includes('class="report-header"') || cleanDetailed.includes('class="kpi-grid"');

    const detailedHtml = isHtmlReport 
      ? cleanDetailed 
      : `<div class="main-content" style="padding: 40px 48px;">${marked(analysis.detailedReport || "")}</div>`;

    // For new reports, responsesTable is always markdown.
    const responsesHtml = analysis.responsesTable 
      ? `<div class="main-content" style="padding: 40px 48px;">${marked(analysis.responsesTable)}</div>` 
      : "";
      
    htmlContent = detailedHtml + responsesHtml;
  }

  const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Talent Analysis Report</title>
<link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display:ital@0;1&family=DM+Sans:wght@300;400;500;600&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
<style>
  :root {
    --bg: #0c0f14;
    --surface: #131820;
    --surface2: #1a2130;
    --border: rgba(255,255,255,0.07);
    --accent: #4ade91;
    --accent2: #f5a623;
    --accent3: #e05c6e;
    --accent4: #6eb5ff;
    --text: #e8edf5;
    --muted: #7a8ba0;
    --card-radius: 14px;
  }

  * { margin: 0; padding: 0; box-sizing: border-box; }

  body {
    font-family: 'DM Sans', sans-serif;
    background: var(--bg);
    color: var(--text);
    min-height: 100vh;
    padding: 0 0 60px 0;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .custom-report-theme {
    padding: 0;
    -webkit-font-smoothing: antialiased;
  }

  /* ── HEADER ── */
  .report-header {
    background: linear-gradient(135deg, #0e1620 0%, #111c2a 100%);
    border-bottom: 1px solid var(--border);
    padding: 32px 48px 28px;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 20px;
    flex-wrap: wrap;
  }
  .header-left { display: flex; flex-direction: column; gap: 6px; }
  .header-badge {
    display: inline-flex; align-items: center; gap: 7px;
    background: rgba(74,222,145,0.1); border: 1px solid rgba(74,222,145,0.25);
    color: var(--accent); font-size: 11px; font-weight: 600;
    letter-spacing: 1.2px; text-transform: uppercase;
    padding: 4px 12px; border-radius: 999px; width: fit-content;
  }
  .header-badge::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
  .report-header h1 {
    font-family: 'DM Serif Display', serif;
    font-size: 32px; font-weight: 400; letter-spacing: -0.5px;
    color: #fff;
    margin: 8px 0 0 0;
  }
  .report-header h1 span { color: var(--accent); font-style: italic; }
  .header-meta { font-size: 13px; color: var(--muted); margin-top: 2px; }
  .header-stats {
    display: flex; gap: 12px; align-items: center; flex-wrap: wrap;
  }
  .stat-pill {
    background: var(--surface); border: 1px solid var(--border);
    border-radius: 10px; padding: 10px 18px; text-align: center;
    min-width: 100px;
  }
  .stat-pill .num { font-family: 'JetBrains Mono', monospace; font-size: 22px; font-weight: 600; color: #fff; }
  .stat-pill .lbl { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.8px; margin-top: 2px; }

  /* ── SECTION TITLES ── */
  .section-title {
    display: flex; align-items: center; gap: 10px;
    font-size: 11px; font-weight: 600; letter-spacing: 1.5px;
    text-transform: uppercase; color: var(--muted); margin-bottom: 18px;
    margin-top: 8px;
  }
  .section-title::before {
    content: ''; width: 3px; height: 16px; border-radius: 2px;
    background: var(--accent);
  }

  /* ── KPI GRID ── */
  .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px; }
  .kpi-card {
    background: var(--surface); border: 1px solid var(--border);
    border-radius: var(--card-radius); padding: 20px 18px;
    position: relative; overflow: hidden;
  }
  .kpi-card::after {
    content: ''; position: absolute; top: 0; left: 0; right: 0;
    height: 2px; background: var(--accent-color, var(--accent));
  }
  .kpi-label { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 10px; }
  .kpi-value { font-family: 'JetBrains Mono', monospace; font-size: 24px; font-weight: 600; color: #fff; }
  .kpi-status {
    display: inline-flex; align-items: center; gap: 5px;
    font-size: 11px; font-weight: 500; margin-top: 8px;
    padding: 3px 8px; border-radius: 999px;
  }
  .status-green { background: rgba(74,222,145,0.12); color: var(--accent); }
  .status-amber { background: rgba(245,166,35,0.12); color: var(--accent2); }
  .status-blue  { background: rgba(110,181,255,0.12); color: var(--accent4); }

  /* ── TWO-COLUMN ── */
  .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; page-break-inside: avoid; }
  .three-col { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 24px; page-break-inside: avoid; }

  /* ── CARDS ── */
  .card {
    background: var(--surface); border: 1px solid var(--border);
    border-radius: var(--card-radius); padding: 24px;
    margin: 0;
  }
  .card-title {
    font-size: 13px; font-weight: 600; color: var(--text);
    margin-bottom: 18px; display: flex; align-items: center; gap: 8px;
  }
  .card-icon { width: 28px; height: 28px; border-radius: 8px; display: flex; align-items: center; justify-content: center; font-size: 14px; }

  /* ── INSIGHTS LIST ── */
  .insight-item {
    display: flex; gap: 12px; padding: 14px 0;
    border-bottom: 1px solid var(--border);
  }
  .insight-item:last-child { border-bottom: none; padding-bottom: 0; }
  .insight-dot { width: 8px; height: 8px; border-radius: 50%; margin-top: 5px; flex-shrink: 0; }
  .insight-text { font-size: 13px; line-height: 1.65; color: #c8d4e0; }
  .insight-text strong { color: #fff; font-weight: 600; }
  .insight-tag {
    display: inline-block; font-size: 10px; font-weight: 600;
    letter-spacing: 0.7px; text-transform: uppercase;
    padding: 2px 7px; border-radius: 4px; margin-left: 6px; vertical-align: middle;
  }
  .tag-green { background: rgba(74,222,145,0.15); color: var(--accent); }
  .tag-amber { background: rgba(245,166,35,0.15); color: var(--accent2); }
  .tag-red   { background: rgba(224,92,110,0.15); color: var(--accent3); }
  .tag-blue  { background: rgba(110,181,255,0.15); color: var(--accent4); }

  /* ── CANDIDATES TABLE ── */
  .cand-table { width: 100%; border-collapse: collapse; }
  .cand-table th {
    font-size: 10px; font-weight: 600; letter-spacing: 1px;
    text-transform: uppercase; color: var(--muted);
    padding: 10px 14px; border-bottom: 1px solid var(--border); text-align: left;
  }
  .cand-table td {
    padding: 13px 14px; border-bottom: 1px solid var(--border);
    font-size: 13px; color: #c8d4e0; vertical-align: middle;
  }
  .cand-table tr:last-child td { border-bottom: none; }
  .score-bar { display: flex; align-items: center; gap: 10px; }
  .score-num { font-family: 'JetBrains Mono', monospace; font-size: 13px; color: #fff; width: 38px; }
  .score-track { flex: 1; height: 4px; background: rgba(255,255,255,0.08); border-radius: 999px; overflow: hidden; }
  .score-fill { height: 100%; border-radius: 999px; }
  .cand-name { font-weight: 600; color: #fff; }
  .cand-id { font-size: 11px; color: var(--muted); margin-left: 4px; }

  /* ── SEGMENT CARDS ── */
  .segment-card {
    background: var(--surface2); border: 1px solid var(--border);
    border-radius: var(--card-radius); padding: 20px;
  }
  .seg-label {
    font-size: 11px; font-weight: 700; letter-spacing: 1px;
    text-transform: uppercase; margin-bottom: 6px;
  }
  .seg-name { font-size: 17px; font-weight: 600; color: #fff; margin-bottom: 8px; }
  .seg-desc { font-size: 13px; color: var(--muted); line-height: 1.6; }
  .seg-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
  .seg-chip {
    font-size: 11px; padding: 3px 10px; border-radius: 999px;
    border: 1px solid; font-weight: 500;
  }

  /* ── RISKS ── */
  .risk-item {
    display: flex; gap: 14px; padding: 16px;
    background: rgba(224,92,110,0.06);
    border: 1px solid rgba(224,92,110,0.18);
    border-radius: 10px; margin-bottom: 12px;
  }
  .risk-item:last-child { margin-bottom: 0; }
  .risk-icon { font-size: 18px; flex-shrink: 0; margin-top: 1px; }
  .risk-text { font-size: 13px; line-height: 1.65; color: #c8d4e0; }
  .risk-text strong { color: var(--accent3); }

  /* ── RECO ── */
  .reco-item {
    display: flex; gap: 14px; align-items: flex-start;
    padding: 16px 0; border-bottom: 1px solid var(--border);
  }
  .reco-item:last-child { border-bottom: none; padding-bottom: 0; }
  .reco-num {
    width: 28px; height: 28px; border-radius: 8px;
    background: rgba(74,222,145,0.12); color: var(--accent);
    font-size: 13px; font-weight: 700; display: flex;
    align-items: center; justify-content: center; flex-shrink: 0;
  }
  .reco-content { font-size: 13px; line-height: 1.65; color: #c8d4e0; }
  .reco-content strong { color: #fff; font-size: 14px; display: block; margin-bottom: 3px; }

  /* ── GEMS ── */
  .gem-card {
    background: linear-gradient(135deg, rgba(74,222,145,0.06), rgba(110,181,255,0.06));
    border: 1px solid rgba(74,222,145,0.2); border-radius: var(--card-radius);
    padding: 18px; display: flex; gap: 14px; align-items: flex-start;
    margin-bottom: 12px;
  }
  .gem-card:last-child { margin-bottom: 0; }
  .gem-avatar {
    width: 36px; height: 36px; border-radius: 10px;
    background: linear-gradient(135deg, var(--accent), var(--accent4));
    display: flex; align-items: center; justify-content: center;
    font-size: 14px; font-weight: 700; color: #0c0f14; flex-shrink: 0;
  }
  .gem-name { font-weight: 600; color: #fff; font-size: 14px; }
  .gem-id { font-size: 11px; color: var(--muted); margin-left: 5px; }
  .gem-desc { font-size: 12px; color: #8fa0b5; line-height: 1.6; margin-top: 4px; }

  /* ── NOTICE PIE ── */
  .notice-chart { display: flex; flex-direction: column; gap: 10px; }
  .notice-row { display: flex; align-items: center; gap: 12px; }
  .notice-dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
  .notice-lbl { font-size: 12px; color: var(--muted); flex: 1; }
  .notice-pct { font-family: 'JetBrains Mono', monospace; font-size: 13px; color: #fff; width: 45px; text-align: right; }
  .notice-bar-track { flex: 2; height: 5px; background: rgba(255,255,255,0.06); border-radius: 999px; overflow: hidden; }
  .notice-bar-fill { height: 100%; border-radius: 999px; }

  .main-content {
    padding: 40px 48px;
    display: flex;
    flex-direction: column;
    gap: 32px;
  }

  /* ── FOOTER ── */
  .footer {
    margin: 0 48px; padding-top: 24px; border-top: 1px solid var(--border);
    display: flex; justify-content: space-between; align-items: center;
    font-size: 12px; color: var(--muted);
  }
  .footer-brand { display: flex; align-items: center; gap: 8px; }
  .footer-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); }

  /* Markdown Table Reset for marked output */
  .main-content table:not(.cand-table) { width: 100%; border-collapse: collapse; margin-top: 16px; margin-bottom: 24px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--card-radius); overflow: hidden; }
  .main-content thead:not(.cand-table thead) { background: rgba(255,255,255,0.02); }
  .main-content th:not(.cand-table th) { font-size: 11px; font-weight: 600; letter-spacing: 1px; text-transform: uppercase; color: var(--muted); padding: 12px 16px; border-bottom: 1px solid var(--border); text-align: left; }
  .main-content td:not(.cand-table td) { padding: 14px 16px; border-bottom: 1px solid var(--border); font-size: 13px; color: #c8d4e0; vertical-align: top; line-height: 1.5; }
</style>
</head>
<body>

<div class="custom-report-theme">
  ${htmlContent}
</div>

<div class="footer">
  <div class="footer-brand"><div class="footer-dot"></div>AI Form Insights Platform</div>
  <div>Report generated automatically</div>
</div>

</body>
</html>`;

  console.log(`[PDF Generator] Starting PDF generation for ${filename}...`);
  let browser;
  try {
    console.log(`[PDF Generator] Launching browser...`);
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    });

    console.log(`[PDF Generator] Creating new page...`);
    const page = await browser.newPage();
    
    console.log(`[PDF Generator] Setting HTML content...`);
    await page.setContent(fullHtml, { waitUntil: 'domcontentloaded', timeout: 15000 });

    console.log(`[PDF Generator] Generating PDF buffer...`);
    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: {
        top: '0px',
        right: '0px',
        bottom: '0px',
        left: '0px',
      },
    });

    console.log(`[PDF Generator] PDF generated successfully. Buffer size: ${pdfBuffer.length}`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="Analysis-Report-${filename.replace(/[^a-zA-Z0-9]/g, '_')}.pdf"`
    );

    const buffer = Buffer.from(pdfBuffer);
    res.status(200).send(buffer);
  } catch (error) {
    console.error(`[PDF Generator] Error during PDF generation:`, error);
    throw error;
  } finally {
    if (browser) {
      console.log(`[PDF Generator] Closing browser...`);
      await browser.close();
    }
  }
}

