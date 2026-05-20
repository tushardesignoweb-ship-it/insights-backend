const fs = require('fs');
let content = fs.readFileSync('c:/Users/Designoweb/Downloads/ai-form-insights/backend/src/services/aiService.ts', 'utf8');

// Strip out the corrupted content (anything after the last valid brace of compareWithAI)
const idx = content.indexOf('export async function compareWithAI');
if (idx !== -1) {
    const validEnd = content.indexOf('  return parsedResult;\n}', idx) + 24;
    if (validEnd > 24) {
        content = content.substring(0, validEnd);
    }
}

const newFunc = `

export async function generateEmailDraftContent(candidateName: string, candidateHighlight: string, candidateTakeaway: string, status: string): Promise<string> {
  const prompt = \`You are a professional HR associate. Write a concise, personalized email to a candidate named "\${candidateName}".
Their current status is: "\${status}".
Key Takeaway from their assessment: "\${candidateTakeaway}".
Highlight: "\${candidateHighlight}".

If their status is positive (e.g., "Advance", "Shortlist", "Hire", "🌟", "⭐"), draft an interview invitation.
If their status is negative (e.g., "Reject", "Pass", "Archive", "❌", "👎"), draft a polite rejection.
Otherwise, draft an appropriate follow-up email.

Keep the email professional, relatively short, and include placeholders like [Your Name] or [Company Name] where appropriate.
Return ONLY the raw text of the email draft, no JSON, no markdown formatting wrappers.\`;

  const modelForText = genAI.getGenerativeModel({
    model: 'gemini-3-flash-preview',
  });
  
  const result = await modelForText.generateContent(prompt);
  return result.response.text();
}
`;

fs.writeFileSync('c:/Users/Designoweb/Downloads/ai-form-insights/backend/src/services/aiService.ts', content + newFunc, 'utf8');
console.log('Fixed for real');
