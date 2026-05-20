import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import User from '../models/User';
import { AuthRequest } from '../middleware/auth';
import {
  createCustomer,
  createSubscription,
  cancelSubscription as cancelRazorpaySubscription,
  verifyWebhookSignature,
} from '../services/razorpayService';

import { PLANS } from '../config/plans';

export async function createCheckout(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await User.findById(req.user!.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    // Create Razorpay customer if not exists
    if (!user.razorpayCustomerId) {
      const customer = await createCustomer(user.name || 'User', user.email);
      user.razorpayCustomerId = customer.id;
      await user.save();
    }

    const subscription = (await createSubscription(
      user.razorpayCustomerId,
      process.env.RAZORPAY_PLAN_ID as string
    )) as any;

    res.json({
      subscriptionId: subscription.id,
      keyId: process.env.RAZORPAY_KEY_ID,
      amount: subscription.amount, // if applicable
      name: 'Pro Plan',
      description: 'Monthly Unlimited Subscription',
      prefill: {
        name: user.name,
        email: user.email,
      },
    });
  } catch (err: any) {
    console.error('Razorpay Create Checkout Error:', err);
    next(err);
  }
}

export async function webhook(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const signature = req.headers['x-razorpay-signature'] as string;
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET as string;
    
    // Razorpay webhook body verification using raw body
    const isValid = verifyWebhookSignature(
      (req as any).rawBody.toString(),
      signature,
      secret
    );

    if (!isValid) {
      res.status(400).json({ error: 'Invalid signature' });
      return;
    }

    const event = req.body.event;
    const payload = req.body.payload;

    switch (event) {
      case 'subscription.authenticated':
      case 'subscription.activated':
      case 'subscription.charged': {
        const subscription = payload.subscription.entity;
        console.log(`Verified Payment Success for Subscription: ${subscription.id}`);
        await User.findOneAndUpdate(
          { razorpayCustomerId: subscription.customer_id },
          {
            plan: 'pro',
            razorpaySubscriptionId: subscription.id,
          }
        );
        break;
      }
      case 'subscription.pending':
      case 'subscription.halted':
      case 'subscription.cancelled':
      case 'subscription.expired': {
        const subscription = payload.subscription.entity;
        console.log(`Subscription status updated to ${event}: ${subscription.id}`);
        await User.findOneAndUpdate(
          { razorpayCustomerId: subscription.customer_id },
          {
            plan: 'free',
            razorpaySubscriptionId: undefined,
          }
        );
        break;
      }
    }

    res.json({ received: true });
  } catch (err) {
    next(err);
  }
}

export async function getSubscription(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await User.findById(req.user!.userId).select(
      'plan razorpaySubscriptionId analysisCount'
    );
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const currentPlan = PLANS[user.plan] || PLANS.free;
    const availablePlans = Object.values(PLANS).filter(p => p.id !== user.plan);

    res.json({
      currentPlan: {
        ...currentPlan,
        usage: {
          analysisCount: user.analysisCount,
          limit: currentPlan.limits.analysisCount,
        },
        subscriptionId: user.razorpaySubscriptionId,
      },
      availablePlans,
    });
  } catch (err) {
    next(err);
  }
}

// Razorpay doesn't have a hosted portal like Stripe, 
// usually you manage this via your own UI or Razorpay API
export async function cancelSubscription(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await User.findById(req.user!.userId);
    if (!user || !user.razorpaySubscriptionId) {
      res.status(400).json({ error: 'No active subscription found.' });
      return;
    }

    await cancelRazorpaySubscription(user.razorpaySubscriptionId);

    user.plan = 'free';
    user.razorpaySubscriptionId = undefined;
    await user.save();

    res.json({ message: 'Subscription cancelled successfully.' });
  } catch (err) {
    next(err);
  }
}

export async function verifySubscription(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { razorpay_payment_id, razorpay_subscription_id, razorpay_signature } =
      req.body;

    const secret = process.env.RAZORPAY_KEY_SECRET as string;
    const body = razorpay_payment_id + '|' + razorpay_subscription_id;

    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(body)
      .digest('hex');

    if (expectedSignature === razorpay_signature) {
      await User.findByIdAndUpdate(req.user!.userId, {
        plan: 'pro',
        razorpaySubscriptionId: razorpay_subscription_id,
      });
      res.json({ success: true, message: 'Subscription verified and updated.' });
    } else {
      res.status(400).json({ error: 'Invalid signature. Payment verification failed.' });
    }
  } catch (err) {
    console.error('Razorpay Verify Subscription Error:', err);
    next(err);
  }
}
