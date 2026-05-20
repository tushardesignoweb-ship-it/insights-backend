import { Router } from 'express';
import {
  getAuthUrl,
  handleCallback,
  listForms,
  analyzeForm,
  disconnectGoogle,
  handleWebhook,
  generateFormChat,
  publishForm,
  getGeneratedForms,
  getGeneratedForm,
  deleteGeneratedForm,
  deleteGoogleForm,
  getGoogleLoginUrl,
  googleAuth
} from '../controllers/googleController';
import authMiddleware from '../middleware/auth';

const router = Router();

router.get('/login-url', getGoogleLoginUrl);
router.post('/auth', googleAuth);

router.get('/auth-url', authMiddleware, getAuthUrl);
router.post('/callback', authMiddleware, handleCallback);
router.get('/forms', authMiddleware, listForms);
router.delete('/forms/:formId', authMiddleware, deleteGoogleForm);
router.post('/analyze', authMiddleware, analyzeForm);
router.post('/disconnect', authMiddleware, disconnectGoogle);
router.post('/webhook/:userId/:formId', handleWebhook);
router.post('/generate-chat', authMiddleware, generateFormChat);
router.post('/publish', authMiddleware, publishForm);

// Generated Forms CRUD
router.get('/generated-forms', authMiddleware, getGeneratedForms);
router.get('/generated-forms/:id', authMiddleware, getGeneratedForm);
router.delete('/generated-forms/:id', authMiddleware, deleteGeneratedForm);

export default router;