import { Request, Response, NextFunction } from 'express';
import Analysis from '../models/Analysis';
import Comparison from '../models/Comparison';
import User from '../models/User';
import { AuthRequest } from '../middleware/auth';
import { analyzeWithAI, modifyAnalysisWithAI, chatWithData, compareWithAI, generateEmailDraftContent } from '../services/aiService';
import { generateAnalysisPDF } from '../utils/pdfGenerator';

export async function chatAnalysis(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { question } = req.body;

    if (!question) {
      res.status(400).json({ error: 'Question is required.' });
      return;
    }

    const analysis = await Analysis.findOne({
      _id: req.params.id,
      userId: req.user!.userId,
    });

    if (!analysis) {
      res.status(404).json({ error: 'Analysis not found.' });
      return;
    }

    const analysisContext = {
      summary: analysis.summary,
      detailedReport: analysis.detailedReport,
      responsesTable: analysis.responsesTable,
    };

    const chatHistory = analysis.chatHistory || [];

    const answer = await chatWithData(question, analysisContext, chatHistory as any);

    analysis.chatHistory = [
      ...chatHistory,
      { role: 'user', content: question, createdAt: new Date() },
      { role: 'assistant', content: answer, createdAt: new Date() }
    ];

    await analysis.save();

    res.status(200).json({ answer, chatHistory: analysis.chatHistory });
  } catch (err) {
    next(err);
  }
}

const FREE_ANALYSIS_LIMIT = 3;

export async function modifyAnalysis(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { customPrompt } = req.body;

    if (!customPrompt) {
      res.status(400).json({ error: 'Custom prompt is required.' });
      return;
    }

    const analysis = await Analysis.findOne({
      _id: req.params.id,
      userId: req.user!.userId,
    }).populate('uploadId', 'originalName rowCount columnNames');

    if (!analysis) {
      res.status(404).json({ error: 'Analysis not found.' });
      return;
    }

    if (!analysis.detailedReport || !analysis.responsesTable) {
       res.status(400).json({ error: 'Cannot modify legacy analyses without detailed reports.' });
       return;
    }

    const existingAnalysis = {
      summary: analysis.summary,
      detailedReport: analysis.detailedReport,
      responsesTable: analysis.responsesTable,
      draftedActions: analysis.draftedActions,
      charts: analysis.charts,
    };

    const result = await modifyAnalysisWithAI(existingAnalysis, customPrompt);

    analysis.summary = result.summary;
    analysis.detailedReport = result.detailedReport;
    analysis.responsesTable = result.responsesTable;
    if (result.draftedActions) {
      analysis.draftedActions = result.draftedActions as any;
    }
    if (result.charts) {
      analysis.charts = result.charts as any;
    }
    await analysis.save();

    res.status(200).json({ analysis });
  } catch (err) {
    next(err);
  }
}

export async function analyzeData(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { uploadId, data, customPrompt } = req.body;

    if (!uploadId || !data || !Array.isArray(data) || data.length === 0) {
      res.status(400).json({ error: 'Upload ID and data are required.' });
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

    // Call AI service
    const result = await analyzeWithAI(data, customPrompt, null, user.scoringCriteria);

    // Save analysis
    const analysis = await Analysis.create({
      userId: req.user!.userId,
      uploadId,
      source: 'upload',
      ...result,
    });

    // Increment analysis count
    await User.findByIdAndUpdate(req.user!.userId, {
      $inc: { analysisCount: 1 },
    });

    // Execute Webhook if configured
    if (user.webhookUrl) {
      try {
        await fetch(user.webhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-webhook-secret': user.webhookSecret || '',
          },
          body: JSON.stringify({
            event: 'analysis_completed',
            analysisId: analysis._id,
            summary: analysis.summary,
            urgentActions: analysis.draftedActions?.filter(a => a.sentiment === 'negative').length || 0,
          }),
        });
      } catch (webhookErr) {
        console.error('Failed to execute webhook:', webhookErr);
      }
    }

    res.status(201).json({ analysis });
  } catch (err) {
    next(err);
  }
}

export async function getAnalyses(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analyses = await Analysis.find({ userId: req.user!.userId })
      .populate('uploadId', 'originalName rowCount columnNames')
      .sort({ createdAt: -1 });

    res.json({ analyses });
  } catch (err) {
    next(err);
  }
}

export async function getAnalysis(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysis = await Analysis.findOne({
      _id: req.params.id,
      userId: req.user!.userId,
    }).populate('uploadId', 'originalName rowCount columnNames');

    if (!analysis) {
      res.status(404).json({ error: 'Analysis not found.' });
      return;
    }

    res.json({ analysis });
  } catch (err) {
    next(err);
  }
}

export async function exportAnalysisPDF(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysis = await Analysis.findOne({
      _id: req.params.id,
      userId: req.user!.userId,
    }).populate('uploadId', 'originalName rowCount');

    if (!analysis) {
      res.status(404).json({ error: 'Analysis not found.' });
      return;
    }

    const user = await User.findById(req.user!.userId);
    /*
    if (!user || user.plan !== 'pro') {
      res.status(403).json({ error: 'PDF export is a Pro feature.' });
      return;
    }
    */

    const title = analysis.source === 'google_form' ? 'Google Form Analysis' : ((analysis.uploadId as any)?.originalName || 'Untitled Analysis');
    await generateAnalysisPDF(res, analysis, title);
  } catch (err) {
    next(err);
  }
}

export async function togglePublicStatus(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysis = await Analysis.findOne({
      _id: req.params.id,
      userId: req.user!.userId,
    });

    if (!analysis) {
      res.status(404).json({ error: 'Analysis not found.' });
      return;
    }

    analysis.isPublic = !analysis.isPublic;
    await analysis.save();

    res.json({ isPublic: analysis.isPublic });
  } catch (err) {
    next(err);
  }
}

export async function getPublicAnalysis(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const analysis = await Analysis.findOne({
      _id: req.params.id,
      isPublic: true,
    }).populate('uploadId', 'originalName rowCount columnNames');

    if (!analysis) {
      res.status(404).json({ error: 'Analysis not found or is private.' });
      return;
    }

    res.json({ analysis });
  } catch (err) {
    next(err);
  }
}

export async function compareAnalyses(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { analysisId1, analysisId2 } = req.body;

    if (!analysisId1 || !analysisId2) {
      res.status(400).json({ error: 'Both analysis IDs are required.' });
      return;
    }

    const analysis1 = await Analysis.findOne({ _id: analysisId1, userId: req.user!.userId });
    const analysis2 = await Analysis.findOne({ _id: analysisId2, userId: req.user!.userId });

    if (!analysis1 || !analysis2) {
      res.status(404).json({ error: 'One or both analyses not found.' });
      return;
    }

    const result = await compareWithAI(analysis1, analysis2);

    const comparison = await Comparison.create({
      userId: req.user!.userId,
      analysisId1,
      analysisId2,
      summary: result.summary,
      detailedReport: result.detailedReport,
    });

    res.status(201).json({ comparison });
  } catch (err) {
    next(err);
  }
}

export async function getComparisons(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const comparisons = await Comparison.find({ userId: req.user!.userId })
      .populate('analysisId1', 'uploadId createdAt source')
      .populate('analysisId2', 'uploadId createdAt source')
      .sort({ createdAt: -1 });

    res.json({ comparisons });
  } catch (err) {
    next(err);
  }
}

export async function getComparison(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const comparison = await Comparison.findOne({
      _id: req.params.id,
      userId: req.user!.userId,
    })
      .populate({
        path: 'analysisId1',
        populate: { path: 'uploadId', select: 'originalName rowCount' }
      })
      .populate({
        path: 'analysisId2',
        populate: { path: 'uploadId', select: 'originalName rowCount' }
      });

    if (!comparison) {
      res.status(404).json({ error: 'Comparison not found.' });
      return;
    }

    res.json({ comparison });
  } catch (err) {
    next(err);
  }
}

export async function generateEmailDraft(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { candidateName, candidateHighlight, candidateTakeaway, status } = req.body;

    if (!candidateName) {
      res.status(400).json({ error: 'Candidate details are required.' });
      return;
    }

    const emailDraft = await generateEmailDraftContent(
      candidateName,
      candidateHighlight || '',
      candidateTakeaway || '',
      status || ''
    );

    res.json({ emailDraft });
  } catch (err) {
    next(err);
  }
}
