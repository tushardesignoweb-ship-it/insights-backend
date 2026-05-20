const mongoose = require('mongoose');
const dotenv = require('dotenv');
dotenv.config({ path: '.env' });
const { generateAnalysisPDF } = require('./dist/utils/pdfGenerator');

(async () => {
  try {
    const res = {
      setHeader: console.log,
      end: (buf) => console.log('Buffer received, length:', buf.length),
    };
    const mockAnalysis = {
      markdownReport: '### Test',
    };
    await generateAnalysisPDF(res, mockAnalysis, 'Test Title');
  } catch (e) {
    console.error('Error:', e);
  }
})();
