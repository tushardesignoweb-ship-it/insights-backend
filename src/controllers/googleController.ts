import { Request, Response, NextFunction } from 'express';
import { google } from 'googleapis';
import jwt from 'jsonwebtoken';
import User from '../models/User';
import { AuthRequest } from '../middleware/auth';
import { analyzeWithAI, chatWithFormGenerator } from '../services/aiService';
import Analysis from '../models/Analysis';
import GeneratedForm from '../models/GeneratedForm';
import { PLANS } from '../config/plans';

const SCOPES = [
  'https://www.googleapis.com/auth/forms.responses.readonly',
  'https://www.googleapis.com/auth/forms.body',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

const REQUIRED_SCOPES = [
  'https://www.googleapis.com/auth/forms.responses.readonly',
  'https://www.googleapis.com/auth/forms.body',
  'https://www.googleapis.com/auth/drive',
];

function generateToken(userId: string, email: string): string {
  return jwt.sign({ userId, email }, process.env.JWT_SECRET as string, {
    expiresIn: '7d',
  });
}

function getOAuth2Client() {
  console.log('DEBUG: Redirect URI being used:', process.env.GOOGLE_REDIRECT_URI);
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
}

export async function getGoogleLoginUrl(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const oauth2Client = getOAuth2Client();
    const url = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: SCOPES,
      prompt: 'consent',
    });
    res.json({ url });
  } catch (err) {
    next(err);
  }
}

export async function googleAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { code } = req.body;
    if (!code) {
      res.status(400).json({ error: 'Code is required' });
      return;
    }

    const oauth2Client = getOAuth2Client();
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
    const userInfo = await oauth2.userinfo.get();

    const email = userInfo.data.email;
    const name = userInfo.data.name;

    if (!email) {
      res.status(400).json({ error: 'Google account must have an email' });
      return;
    }

    let user = await User.findOne({ email: email.toLowerCase() });

    const grantedScopes = tokens.scope?.split(' ') || [];

    const update: any = {
      googleAccessToken: tokens.access_token,
      googleTokenExpiry: tokens.expiry_date,
      googleScopes: grantedScopes,
    };

    if (tokens.refresh_token) {
      update.googleRefreshToken = tokens.refresh_token;
    }

    if (!user) {
      user = await User.create({
        email: email.toLowerCase(),
        name: name || '',
        ...update
      });
    } else {
      user = await User.findByIdAndUpdate(user._id, update, { new: true });
    }

    if (!user) {
        throw new Error("Failed to create or update user");
    }

    const token = generateToken(user._id.toString(), user.email);

    res.json({
      token,
      user: {
        _id: user._id,
        email: user.email,
        name: user.name,
        plan: PLANS[user.plan] || PLANS.free,
        analysisCount: user.analysisCount,
        isGoogleConnected: !!user.googleRefreshToken,
        googleAccessToken: user.googleAccessToken,
        googleScopes: user.googleScopes,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getAuthUrl(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await User.findById(req.user!.userId);
    const oauth2Client = getOAuth2Client();
    
    // Only force consent if we don't have a refresh token OR if scopes are missing
    const hasRequiredScopes = REQUIRED_SCOPES.every(s => user?.googleScopes?.includes(s));
    const prompt = (user?.googleRefreshToken && hasRequiredScopes) ? 'select_account' : 'consent';
    
    const url = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: SCOPES,
      prompt: prompt,
    });
    res.json({ url });
  } catch (err) {
    next(err);
  }
}

export async function handleCallback(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { code } = req.body;
    if (!code) {
      res.status(400).json({ error: 'Code is required' });
      return;
    }

    const oauth2Client = getOAuth2Client();
    const { tokens } = await oauth2Client.getToken(code);
    
    const grantedScopes = tokens.scope?.split(' ') || [];

    const update: any = {
      googleAccessToken: tokens.access_token,
      googleTokenExpiry: tokens.expiry_date,
      googleScopes: grantedScopes,
    };

    if (tokens.refresh_token) {
      update.googleRefreshToken = tokens.refresh_token;
    }

    await User.findByIdAndUpdate(req.user!.userId, update);

    res.json({ success: true, googleScopes: grantedScopes });
  } catch (err) {
    next(err);
  }
}

async function getAuthenticatedClient(userId: string) {
  const user = await User.findById(userId);
  if (!user || (!user.googleAccessToken && !user.googleRefreshToken)) {
    const error: any = new Error('Google account not connected');
    error.statusCode = 401;
    error.code = 'GOOGLE_NOT_CONNECTED';
    throw error;
  }

  // Check for required scopes
  const missingScopes = REQUIRED_SCOPES.filter(s => !user.googleScopes?.includes(s));
  if (missingScopes.length > 0) {
    const error: any = new Error('Missing required Google permissions');
    error.statusCode = 403;
    error.code = 'MISSING_GOOGLE_SCOPES';
    error.missingScopes = missingScopes;
    throw error;
  }

  const client = getOAuth2Client();

  client.setCredentials({
    access_token: user.googleAccessToken,
    refresh_token: user.googleRefreshToken,
    expiry_date: user.googleTokenExpiry,
  });

  client.on('tokens', async (tokens) => {
    const update: any = {};
    if (tokens.access_token) update.googleAccessToken = tokens.access_token;
    if (tokens.refresh_token) update.googleRefreshToken = tokens.refresh_token;
    if (tokens.expiry_date) update.googleTokenExpiry = tokens.expiry_date;
    if (tokens.scope) update.googleScopes = tokens.scope.split(' ');
    
    if (Object.keys(update).length > 0) {
      await User.findByIdAndUpdate(userId, update);
    }
  });

  return client;
}

export async function listForms(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = await getAuthenticatedClient(req.user!.userId);
    const drive = google.drive({ version: 'v3', auth });

    const response = await drive.files.list({
      q: "mimeType='application/vnd.google-apps.form'",
      fields: 'files(id, name, webViewLink, iconLink)',
    });

    res.json({ forms: response.data.files });
  } catch (err) {
    next(err);
  }
}

export async function analyzeForm(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { formId, customPrompt } = req.body;
    if (!formId) {
      res.status(400).json({ error: 'Form ID is required' });
      return;
    }

    const user = await User.findById(req.user!.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const maxAnalyses = user.plan === 'pro' ? 4 : 2;
    if (user.analysisCount >= maxAnalyses) {
      res.status(403).json({
        error: `Your ${user.plan} plan is limited to ${maxAnalyses} analyses.`,
      });
      return;
    }

    const auth = await getAuthenticatedClient(req.user!.userId);
    const forms = google.forms({ version: 'v1', auth });

    const formMetadata = await forms.forms.get({ formId });
    const questions: Record<string, string> = {};
    
    formMetadata.data.items?.forEach((item) => {
      if (item.questionItem) {
        questions[item.questionItem.question?.questionId || ''] = item.title || 'Untitled Question';
      }
    });

    const responsesData = await forms.forms.responses.list({ formId });
    const rawResponses = responsesData.data.responses || [];

    if (rawResponses.length === 0) {
      res.status(400).json({ error: 'This form has no responses yet.' });
      return;
    }

    const formattedData = rawResponses.map((resp) => {
      const row: Record<string, any> = {
        'Response ID': resp.responseId,
        'Submitted At': resp.createTime,
      };

      Object.entries(resp.answers || {}).forEach(([qId, answer]) => {
        const questionTitle = questions[qId] || 'Unknown Question';
        const values = answer.textAnswers?.answers?.map(a => a.value).join(', ');
        row[questionTitle] = values || '';
      });

      return row;
    });

    const result = await analyzeWithAI(formattedData, customPrompt);

    const analysis = await Analysis.create({
      userId: req.user!.userId,
      formId,
      source: 'google_form',
      summary: result.summary,
      detailedReport: result.detailedReport,
      responsesTable: result.responsesTable,
      draftedActions: result.draftedActions,
      charts: result.charts,
    });

    await User.findByIdAndUpdate(req.user!.userId, {
      $inc: { analysisCount: 1 },
    });

    res.status(201).json({ analysis });
  } catch (err) {
    next(err);
  }
}

export async function disconnectGoogle(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await User.findByIdAndUpdate(req.user!.userId, {
      $unset: {
        googleAccessToken: 1,
        googleRefreshToken: 1,
        googleTokenExpiry: 1,
      },
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

export async function handleWebhook(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  console.log('DEBUG: Webhook triggered for User:', req.params.userId, 'Form:', req.params.formId);
  try {
    const userId = req.params.userId as string;
    const formId = req.params.formId as string;
    const secret = (req.query.secret || req.body.secret) as string;

    if (!userId || !formId || !secret) {
      res.status(400).json({ error: 'Missing parameters' });
      return;
    }

    const user = await User.findById(userId);
    if (!user || user.webhookSecret !== secret) {
      res.status(403).json({ error: 'Invalid webhook secret or user' });
      return;
    }

    console.log('DEBUG: Getting authenticated client...');
    const auth = await getAuthenticatedClient(userId);
    console.log('DEBUG: Client authenticated. Fetching form metadata for:', formId);
    const forms = google.forms({ version: 'v1', auth });

    const formMetadata = await forms.forms.get({ formId });
    console.log('DEBUG: Form metadata fetched successfully.');
    const questions: Record<string, string> = {};
    formMetadata.data.items?.forEach((item: any) => {
      if (item.questionItem) {
        questions[item.questionItem.question?.questionId || ''] = item.title || 'Untitled Question';
      }
    });

    console.log('DEBUG: Fetching responses...');
    const responsesData = await forms.forms.responses.list({ formId });
    const rawResponses = responsesData.data.responses || [];
    console.log('DEBUG: Fetched responses. Count:', rawResponses.length);

    if (rawResponses.length === 0) {
      res.status(400).json({ error: 'No responses' });
      return;
    }

    const previousAnalysis = await Analysis.findOne({
      userId: user._id,
      formId
    }).sort({ createdAt: -1 });

    const previousAnalysisDate = previousAnalysis ? new Date((previousAnalysis as any).createdAt) : null;

    const formattedData = rawResponses.map((resp: any) => {
      const respDate = new Date(resp.createTime);
      const isNew = previousAnalysisDate ? (respDate > previousAnalysisDate) : true;

      const row: Record<string, any> = {
        'Response ID': resp.responseId,
        'Submitted At': resp.createTime,
        'Is New Entry': isNew ? 'YES (Highlight this as 🆕 New)' : 'NO',
      };
      Object.entries(resp.answers || {}).forEach(([qId, answer]: [string, any]) => {
        const questionTitle = questions[qId] || 'Unknown Question';
        const values = answer.textAnswers?.answers?.map((a: any) => a.value).join(', ');
        row[questionTitle] = values || '';
      });
      return row;
    });

    console.log('DEBUG: Starting AI analysis...');
    const result = await analyzeWithAI(formattedData, undefined, previousAnalysis || undefined);
    console.log('DEBUG: AI analysis completed. Saving to database...');
    
    await Analysis.create({
      userId: user._id,
      formId,
      source: 'google_form',
      summary: result.summary,
      detailedReport: result.detailedReport,
      responsesTable: result.responsesTable,
      draftedActions: result.draftedActions,
      charts: result.charts,
    });

    await User.findByIdAndUpdate(userId, {
      $inc: { analysisCount: 1 },
    });

    res.json({ success: true, message: 'Instant analysis completed' });
  } catch (err) {
    console.error('DEBUG: Webhook Exception:', err);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
}

export async function generateFormChat(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { question, history } = req.body;
    if (!question) {
      res.status(400).json({ error: 'Question is required' });
      return;
    }

    const response = await chatWithFormGenerator(question, history || []);
    res.json(response);
  } catch (err) {
    next(err);
  }
}

export async function publishForm(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { formDraft, chatHistory, id } = req.body;
    if (!formDraft || !formDraft.title) {
      res.status(400).json({ error: 'Valid formDraft is required' });
      return;
    }

    const auth = await getAuthenticatedClient(req.user!.userId);
    const forms = google.forms({ version: 'v1', auth });

    let formId: string | null = null;
    let existingForm = null;

    if (id) {
      existingForm = await GeneratedForm.findOne({ _id: id, userId: req.user!.userId });
      if (existingForm) {
        formId = existingForm.formId;
      }
    }

    if (!formId) {
      // Create a new form
      const createRes = await forms.forms.create({
        requestBody: {
          info: {
            title: formDraft.title,
            documentTitle: formDraft.title,
          },
        },
      });
      formId = createRes.data.formId as string;
      if (!formId) throw new Error('Failed to create form');
    }

    const requests: any[] = [];

    // If updating, delete existing items first
    if (existingForm) {
      // Fetch existing items to delete them
      try {
        const formMetadata = await forms.forms.get({ formId });
        if (formMetadata.data.items && formMetadata.data.items.length > 0) {
          formMetadata.data.items.forEach(() => {
            requests.push({
              deleteItem: {
                location: {
                  index: 0,
                },
              },
            });
          });
        }
      } catch (err) {
        console.error('Error fetching existing form metadata for update, proceeding with new form items', err);
      }
    }

    // Update form description if provided
    if (formDraft.description || existingForm) {
      requests.push({
        updateFormInfo: {
          info: {
            title: formDraft.title,
            description: formDraft.description || '',
          },
          updateMask: 'title,description',
        },
      });
    }

    // Add new questions
    if (formDraft.questions && formDraft.questions.length > 0) {
      formDraft.questions.forEach((q: any, index: number) => {
        let questionItem: any = {
          question: {
            required: q.required || false,
          },
        };

        if (q.type === 'TEXT') {
          questionItem.question.textQuestion = { paragraph: false };
        } else if (q.type === 'PARAGRAPH_TEXT') {
          questionItem.question.textQuestion = { paragraph: true };
        } else if (['CHOICE', 'CHECKBOX', 'DROPDOWN', 'DROP_DOWN'].includes(q.type)) {
          let choiceType = q.type;
          if (q.type === 'CHOICE') choiceType = 'RADIO';
          if (q.type === 'DROPDOWN') choiceType = 'DROP_DOWN';

          questionItem.question.choiceQuestion = {
            type: choiceType,
            options: (q.options || []).map((opt: string) => ({ value: opt })),
          };
        } else {
          questionItem.question.textQuestion = { paragraph: false };
        }

        requests.push({
          createItem: {
            item: {
              title: q.title,
              questionItem: questionItem,
            },
            location: {
              index: index,
            },
          },
        });
      });
    }

    if (requests.length > 0) {
      await forms.forms.batchUpdate({
        formId,
        requestBody: {
          requests,
        },
      });
    }

    if (existingForm) {
      existingForm.draft = formDraft;
      existingForm.chatHistory = chatHistory || [];
      await existingForm.save();
    } else {
      await GeneratedForm.create({
        userId: req.user!.userId,
        formId,
        draft: formDraft,
        chatHistory: chatHistory || [],
      });
    }

    res.json({ success: true, formId, url: `https://docs.google.com/forms/d/${formId}/edit` });
  } catch (err) {
    next(err);
  }
}

export async function getGeneratedForms(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const forms = await GeneratedForm.find({ userId: req.user!.userId }).sort({ createdAt: -1 });
    res.json({ forms });
  } catch (err) {
    next(err);
  }
}

export async function getGeneratedForm(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const form = await GeneratedForm.findOne({ _id: req.params.id, userId: req.user!.userId });
    if (!form) {
      res.status(404).json({ error: 'Generated form not found' });
      return;
    }
    res.json({ form });
  } catch (err) {
    next(err);
  }
}

export async function deleteGeneratedForm(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const form = await GeneratedForm.findOneAndDelete({ _id: req.params.id, userId: req.user!.userId });
    if (!form) {
      res.status(404).json({ error: 'Generated form not found' });
      return;
    }

    try {
      const auth = await getAuthenticatedClient(req.user!.userId);
      const drive = google.drive({ version: 'v3', auth });
      await drive.files.delete({ fileId: form.formId });
    } catch (googleErr) {
      console.error('Failed to delete from Google Drive:', googleErr);
      // We proceed since it's already deleted from our DB
    }

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

export async function deleteGoogleForm(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { formId } = req.params;
    if (!formId) {
      res.status(400).json({ error: 'Form ID is required' });
      return;
    }

    // Try to delete it from GeneratedForm as well if it exists
    await GeneratedForm.findOneAndDelete({ formId, userId: req.user!.userId });

    const auth = await getAuthenticatedClient(req.user!.userId);
    const drive = google.drive({ version: 'v3', auth });
    
    await drive.files.delete({ fileId: formId as string });

    res.json({ success: true });
  } catch (err) {
    console.error('Failed to delete from Google Drive:', err);
    next(err);
  }
}
