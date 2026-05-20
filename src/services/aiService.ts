import { GoogleGenerativeAI } from '@google/generative-ai';

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY as string);
const model = genAI.getGenerativeModel({
  model: 'gemini-flash-latest',
  generationConfig: {
    responseMimeType: 'application/json',
  },
});

export interface AnalysisResult {
  summary: string;
  detailedReport: string;
  responsesTable: string;
  draftedActions?: Array<{
    email: string;
    sentiment: 'positive' | 'negative' | 'neutral';
    draft: string;
    reason: string;
  }>;
  charts?: {
    sentiment: { label: string; value: number }[];
  };
}

function repairJSON(jsonStr: string): string {
  // A basic best-effort fix for truncated JSON responses from LLM
  let repaired = jsonStr.trim();
  
  if (!repaired.endsWith('}')) {
    // If it doesn't end with a curly brace, it might have been cut off.
    // Try to find the last complete JSON structure by stripping from the end.
    let lastValidIdx = repaired.lastIndexOf('}');
    if (lastValidIdx !== -1) {
      // Just take up to the last closing brace and hope it's well-formed
      // This happens if the model appended some garbage at the end.
      const candidate = repaired.substring(0, lastValidIdx + 1);
      try {
        JSON.parse(candidate);
        return candidate;
      } catch (e) {
        // Fallthrough to manual repair
      }
    }

    // Manual repair for truncated output
    const lastQuote = repaired.lastIndexOf('"');
    const lastColon = repaired.lastIndexOf(':');
    const lastComma = repaired.lastIndexOf(',');

    if (lastQuote > Math.max(lastColon, lastComma)) {
      // It likely ended inside a string value
      repaired += '"}';
    } else {
      // It likely ended after a key or a colon but before a string could start, or outside a string entirely
      repaired = repaired.replace(/,\s*$/, ''); // Remove trailing comma if present
      repaired += '}';
    }
  }
  return repaired;
}

export async function modifyAnalysisWithAI(
  existingAnalysis: AnalysisResult,
  customPrompt: string
): Promise<AnalysisResult> {
  const prompt = `You are an expert Data Analyst and Professional Report Writer.

I have an existing analysis report. I need you to modify it according to the following new instructions.

EXISTING REPORT SUMMARY:
${existingAnalysis.summary}

EXISTING DETAILED REPORT (HTML):
${existingAnalysis.detailedReport}

EXISTING RESPONSES TABLE (Markdown):
${existingAnalysis.responsesTable}

USER CUSTOM MODIFICATION INSTRUCTIONS:
${customPrompt}

Please strictly follow the above instructions to update and modify the existing analysis.

### GUIDELINES:
1. Maintain the EXACT HTML structure (classes like report-header, main-content, kpi-grid, etc.) and layout.
2. If the user asks for new sections, follow the established visual patterns (two-col cards, tables, gems).
3. Do NOT output plain markdown for the detailed report. Output the raw HTML structure.

Output MUST be valid JSON with this exact structure:
{
  "summary": "A short 1-2 sentence summary of the report to be used in a sidebar history list.",
  "detailedReport": "The COMPLETE professional markdown report containing the Detailed Analytical Report.",
  "responsesTable": "The modified markdown TABLE containing exactly 5 columns: | Status | Candidate Name | Key Takeaway | Highlight | Resume URL |",
  "draftedActions": [],
  "charts": { "sentiment": [] }
}
Ensure strictly valid JSON without any markdown formatting wrappers outside the JSON block. Do NOT include trailing text. Do NOT truncate the response. Ensure all strings inside the JSON are properly escaped.`;

  const result = await model.generateContent(prompt);
  const response = result.response;
  const content = response.text();

  if (!content) {
    throw new Error('No response from AI service');
  }

  let parsedResult: AnalysisResult;
  try {
    let cleanContent = content.trim();
    
    // Sometimes the model outputs conversational text before or after the JSON block.
    // We strictly extract the JSON block by finding the first '{' and the last '}'.
    const firstBrace = cleanContent.indexOf('{');
    const lastBrace = cleanContent.lastIndexOf('}');
    
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      cleanContent = cleanContent.substring(firstBrace, lastBrace + 1);
    } else {
      // Fallback to our basic repair logic if no complete object is found
      cleanContent = repairJSON(cleanContent);
    }
    
    parsedResult = JSON.parse(cleanContent);
  } catch (err) {
    console.error('JSON Parse Error:', err);
    console.error('Raw content:', content);
    throw new Error('AI returned invalid JSON');
  }

  return parsedResult;
}

export async function analyzeWithAI(
  data: Record<string, unknown>[],
  customPrompt?: string,
  previousAnalysis?: any,
  scoringCriteria?: string
): Promise<AnalysisResult> {
  const sampleSize = Math.min(data.length, 100);
  const sample = data.slice(0, sampleSize);
  const columns = Object.keys(data[0] || {});

  const formattedData = sample
    .map((row, i) => {
      const entries = Object.entries(row)
        .map(([key, val]) => `${key}: ${val}`)
        .join(', ');
      return `Response ${i + 1}: ${entries}`;
    })
    .join('\n');

  let previousContext = '';
  if (previousAnalysis) {
    previousContext = `
PREVIOUS ANALYSIS CONTEXT:
Previous Summary: ${previousAnalysis.summary}
Previous Table Content (Old data): ${previousAnalysis.responsesTable}
`;
  }

  const prompt = `You are a Senior Data Scientist and Professional Business Analyst. Your goal is to transform raw data into a highly compact, data-dense, visually stunning intelligence report using specific HTML UI components.

I have a dataset of form responses to analyze.
${previousContext}

CSV DATA:
Columns: ${columns.join(', ')}
${formattedData}

${customPrompt ? `USER CUSTOM INSTRUCTIONS (High Priority):
${customPrompt}` : ''}

### CRITICAL INSTRUCTION FOR "detailedReport"
You MUST output the "detailedReport" as **RAW HTML** with the EXACT hierarchy and styles specified below. DO NOT use plain Markdown for the detailed report.

**0. Header Section (\`<div class="report-header">\`)**
- Badge: AI Form Insights · Live Report
- Title: \`<h1>FirstWord <span>MainFocusWord</span> Remainder</h1>\`. Example: \`<h1>Frontend <span>Applicants</span> Analysis</h1>\`
- Meta: "filename &nbsp;·&nbsp; Generated Date &nbsp;·&nbsp; X responses analyzed"
- Header Stats: Generate 4 \`stat-pill\` elements for key metrics (e.g., Total, Percentage of a key category, Average of a numeric column).

**1. Key Metrics Section (\`<div class="main-content">\`)**
- Title: \`KEY METRICS\`
- Grid: \`<div class="kpi-grid">\` with 5 \`kpi-card\` elements.
- Each card needs: \`kpi-label\`, \`kpi-value\` (with unit in \`<span style="font-size:14px;color:var(--muted)">\`), and \`kpi-status\` (status-green, status-amber, or status-blue).

**2. Two-Column Layout for Insights and Charts**
- Left Card: "Key Insights & Patterns". Use \`insight-item\` with \`insight-dot\` (colors: var(--accent), var(--accent2), var(--accent4)). Include \`insight-tag\` (tag-green, tag-amber, tag-red, tag-blue).
- Right Card: "Distribution Analysis" or "Notice Period Distribution". Use \`notice-chart\` with rows containing \`notice-bar-fill\`.
  - Color Palette for bars: Immediate (var(--accent)), Short (var(--accent4)), Medium (var(--accent2)), Long/Friction (var(--accent3)).

**3. Segmentation Section**
- Title: \`CANDIDATE SEGMENTATION\`
- Grid: \`<div class="three-col">\` with 3 \`segment-card\` elements. One card (the best ROI one) should have \`style="border-color:rgba(74,222,145,0.25)"\`.

**4. Two-Column Layout for Standouts & Gems**
- Left Card: "Top Performers / Best Fits". Use \`cand-table\` with \`score-bar\`.
- Right Card: "Hidden Gems". Use \`gem-card\` with \`gem-avatar\` (initials) and tags.

**5. Two-Column Layout for Risks & Recommendations**
- Left Card: "Risks & Areas of Concern". Use \`risk-item\` with icons.
- Right Card: "Strategic Recommendations". Use \`reco-item\` with numbered badges.

### Structure for "responsesTable":
Create a highly compact Markdown TABLE (Not HTML) for all responses.
The table MUST have exactly these 5 columns: | Status | Candidate Name | Key Takeaway | Highlight | Resume URL |
If a resume or CV URL is available in the data, put the raw URL in the "Resume URL" column. If not, leave it blank or put "-".

Output MUST be valid JSON:
{
  "summary": "Summary text.",
  "detailedReport": "The COMPLETE HTML report using EXACTLY the structures and classes above.",
  "responsesTable": "The clean markdown summary table of all responses. Use \\n for any newlines inside this string.",
  "draftedActions": [
    {
      "email": "user@example.com (extract if present in data, otherwise leave empty string)",
      "sentiment": "positive",
      "draft": "Dear User, thank you for the glowing feedback...",
      "reason": "They loved the new feature."
    }
  ],
  "charts": {
    "sentiment": [
      { "label": "Positive", "value": 60 },
      { "label": "Neutral", "value": 30 },
      { "label": "Negative", "value": 10 }
    ]
  }
}

Requirements:
- Output ONLY the JSON object.
- DO NOT wrap the JSON in markdown code blocks.
- Map the dataset's insights into these specific HTML blocks with real data from the CSV. Do NOT truncate the response.
- Ensure all strings inside the JSON are properly escaped. CRITICAL: Any newlines in the markdown table MUST be escaped as \\n, otherwise JSON parsing will fail!
- If there are no emails or obvious actions, return an empty array for draftedActions.`;

  const result = await model.generateContent(prompt);
  const response = result.response;
  const content = response.text();

  if (!content) {
    throw new Error('No response from AI service');
  }

  let parsedResult: AnalysisResult;
  try {
    let cleanContent = content.trim();
    
    // Sometimes the model outputs conversational text before or after the JSON block.
    // We strictly extract the JSON block by finding the first '{' and the last '}'.
    const firstBrace = cleanContent.indexOf('{');
    const lastBrace = cleanContent.lastIndexOf('}');
    
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      cleanContent = cleanContent.substring(firstBrace, lastBrace + 1);
    } else {
      // Fallback to our basic repair logic if no complete object is found
      cleanContent = repairJSON(cleanContent);
    }
    
    parsedResult = JSON.parse(cleanContent);
  } catch (err) {
    console.error('JSON Parse Error:', err);
    console.error('Raw content:', content);
    throw new Error('AI returned invalid JSON');
  }

  return parsedResult;
}

export async function chatWithData(
  question: string,
  analysisContext: { summary: string; detailedReport?: string; responsesTable?: string },
  chatHistory: Array<{ role: string; content: string }> = []
): Promise<string> {
  const chatModel = genAI.getGenerativeModel({
    model: 'gemini-flash-latest',
  });

  const prompt = `You are a helpful AI assistant analyzing a dataset of form responses for a user.
Answer the user's question accurately based ONLY on the context provided below. If you don't know the answer based on the context, say so. Do not make up information.

--- CONTEXT (ANALYSIS REPORT) ---
SUMMARY:
${analysisContext.summary}

DETAILED REPORT:
${analysisContext.detailedReport || 'Not provided'}

RESPONSES TABLE:
${analysisContext.responsesTable || 'Not provided'}
---------------------------------

--- CHAT HISTORY ---
${chatHistory.map(msg => `${msg.role === 'user' ? 'USER' : 'ASSISTANT'}: ${msg.content}`).join('\n')}
---------------------------------

USER QUESTION: ${question}

Provide a clear, helpful, and concise response in Markdown format.`;

  const result = await chatModel.generateContent(prompt);
  const response = 
result.response;
  const content = response.text();

  if (!content) {
    throw new Error('No response from AI service');
  }

  return content;
}

export async function compareWithAI(
  analysis1: any,
  analysis2: any
): Promise<{ summary: string; detailedReport: string }> {
  const prompt = `You are an expert Data Analyst specializing in comparative analysis.
I have two separate analysis reports generated from form responses. I need you to compare them, identify trends, and highlight significant shifts between the two datasets.

--- DATASET 1 (Older/Baseline) ---
SUMMARY: ${analysis1.summary}
REPORT: ${analysis1.detailedReport}

--- DATASET 2 (Newer/Current) ---
SUMMARY: ${analysis2.summary}
REPORT: ${analysis2.detailedReport}

Please generate a Comparative Analysis Report.
Focus on:
1. **Key Shifts**: What changed the most between the two datasets?
2. **Sentiment Delta**: Did overall sentiment improve or degrade?
3. **Emerging Trends**: What new topics appeared in Dataset 2 that weren't in Dataset 1?
4. **Resolved Issues**: What complaints from Dataset 1 seem to have disappeared in Dataset 2?

Output MUST be valid JSON with this exact structure:
{
  "summary": "A 1-sentence TL;DR of the comparison.",
  "detailedReport": "The professional markdown comparative report containing headers, bullet points, and trend analysis."
}

Requirements:
- Output ONLY the JSON object.
- Ensure the markdown inside JSON strings is properly escaped.`;

  const result = await model.generateContent(prompt);
  const response = result.response;
  const content = response.text();

  if (!content) {
    throw new Error('No response from AI service');
  }

  let parsedResult;
  try {
    parsedResult = JSON.parse(content);
  } catch (err) {
    throw new Error('AI returned invalid JSON');
  }

  return parsedResult;
}

export async function generateEmailDraftContent(candidateName: string, candidateHighlight: string, candidateTakeaway: string, status: string): Promise<string> {
  const prompt = `You are a professional HR associate. Write a concise, personalized email to a candidate named "${candidateName}".
Their current status is: "${status}".
Key Takeaway from their assessment: "${candidateTakeaway}".
Highlight: "${candidateHighlight}".

If their status is positive (e.g., "Advance", "Shortlist", "Hire", "🌟", "⭐"), draft an interview invitation.
If their status is negative (e.g., "Reject", "Pass", "Archive", "❌", "👎"), draft a polite rejection.
Otherwise, draft an appropriate follow-up email.

Keep the email professional, relatively short, and include placeholders like [Your Name] or [Company Name] where appropriate.
Return ONLY the raw text of the email draft, no JSON, no markdown formatting wrappers.`;

  const modelForText = genAI.getGenerativeModel({
    model: 'gemini-flash-latest',
  });
  
  const result = await modelForText.generateContent(prompt);
  return result.response.text();
}

export async function chatWithFormGenerator(
  question: string,
  chatHistory: Array<{ role: string; content: string }> = []
): Promise<{ text: string; formDraft?: any }> {
  const chatModel = genAI.getGenerativeModel({
    model: 'gemini-flash-latest',
  });

  const prompt = `You are an expert form creator assistant. 
The user wants to create a Google Form. You must help them design it by asking questions and confirming details.
When the user gives enough details (or asks you to generate the form), output a valid JSON block containing the form draft inside a \`\`\`json block.

The JSON MUST have this structure:
{
  "title": "Form Title",
  "description": "Form description",
  "questions": [
    {
      "title": "Question Title",
      "type": "TEXT" | "PARAGRAPH_TEXT" | "CHOICE" | "CHECKBOX" | "DROP_DOWN",
      "options": ["Option 1", "Option 2"], // only for CHOICE/CHECKBOX/DROP_DOWN
      "required": true
    }
  ]
}

If you are just chatting and asking clarifying questions, do NOT include the JSON block. ONLY include it when you are proposing a draft or updating an existing one.

--- CHAT HISTORY ---
${chatHistory.map(msg => `${msg.role === 'user' ? 'USER' : 'ASSISTANT'}: ${msg.content}`).join('\n')}
---------------------------------

USER MESSAGE: ${question}

Provide your response in Markdown format. If providing a form draft, include it inside a \`\`\`json block.`;

  const result = await chatModel.generateContent(prompt);
  const content = result.response.text();

  if (!content) {
    throw new Error('No response from AI service');
  }

  let formDraft;
  const jsonMatch = content.match(/```json\n([\s\S]*?)\n```/);
  if (jsonMatch) {
    try {
      formDraft = JSON.parse(jsonMatch[1]);
    } catch (e) {
      console.error("Failed to parse form draft JSON:", e);
    }
  }

  return { text: content, formDraft };
}

