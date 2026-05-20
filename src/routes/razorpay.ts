import express, { Router } from 'express';
import {
  createCheckout,
  webhook,
  getSubscription,
  cancelSubscription,
  verifySubscription,
} from '../controllers/razorpayController';
import authMiddleware from '../middleware/auth';

const router = Router();

// Webhook for Razorpay - capture raw body for signature verification
router.post(
  '/webhook',
  express.json({
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  }),
  webhook
);

// Protected routes
router.post('/create-checkout', authMiddleware, createCheckout);
router.post('/verify-subscription', authMiddleware, verifySubscription);
router.get('/subscription', authMiddleware, getSubscription);
router.post('/cancel-subscription', authMiddleware, cancelSubscription);

export default router;
