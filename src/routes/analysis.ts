import { Router } from 'express';
import {
  analyzeData,
  getAnalyses,
  getAnalysis,
  exportAnalysisPDF,
  modifyAnalysis,
  chatAnalysis,
  togglePublicStatus,
  getPublicAnalysis,
  compareAnalyses,
  getComparisons,
  getComparison,
  generateEmailDraft,
} from '../controllers/analysisController';
import authMiddleware from '../middleware/auth';

const router = Router();

// Public route must come before /:id to avoid matching :id = 'public'
router.get('/public/:id', getPublicAnalysis);

// Compare routes must come before /:id to avoid matching :id = 'compare'
router.post('/compare', authMiddleware, compareAnalyses);
router.get('/compare/history', authMiddleware, getComparisons);
router.get('/compare/:id', authMiddleware, getComparison);

router.post('/', authMiddleware, analyzeData);
router.get('/', authMiddleware, getAnalyses);
router.get('/:id', authMiddleware, getAnalysis);
router.put('/:id', authMiddleware, modifyAnalysis);
router.get('/:id/export', authMiddleware, exportAnalysisPDF);
router.post('/:id/chat', authMiddleware, chatAnalysis);
router.put('/:id/public', authMiddleware, togglePublicStatus);
router.post('/:id/email-draft', authMiddleware, generateEmailDraft);

export default router;
