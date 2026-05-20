import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import User from '../models/User';
import Analysis from '../models/Analysis';
import Upload from '../models/Upload';
import { AuthRequest } from '../middleware/auth';
import { PLANS } from '../config/plans';

function generateToken(userId: string, email: string): string {
  return jwt.sign({ userId, email }, process.env.JWT_SECRET as string, {
    expiresIn: '7d',
  });
}

export async function signup(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { email, password, name } = req.body;

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    if (password.length < 6) {
      res
        .status(400)
        .json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      res.status(409).json({ error: 'Email already registered.' });
      return;
    }

    const user = await User.create({ email, password, name: name || '' });
    const token = generateToken(user._id.toString(), user.email);

    res.status(201).json({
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

export async function login(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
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

export async function getProfile(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await User.findById(req.user!.userId).select('-password');
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    res.json({
      user: {
        _id: user._id,
        email: user.email,
        name: user.name,
        plan: PLANS[user.plan] || PLANS.free,
        analysisCount: user.analysisCount,
        razorpayCustomerId: user.razorpayCustomerId,
        razorpaySubscriptionId: user.razorpaySubscriptionId,
        googleAccessToken: user.googleAccessToken,
        googleScopes: user.googleScopes,
        isGoogleConnected: !!user.googleRefreshToken,
        webhookSecret: user.webhookSecret,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateProfile(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { name, webhookSecret, webhookUrl, scoringCriteria } = req.body;
    const update: any = {};
    if (name !== undefined) update.name = name;
    if (webhookSecret !== undefined) update.webhookSecret = webhookSecret;
    if (webhookUrl !== undefined) update.webhookUrl = webhookUrl;
    if (scoringCriteria !== undefined) update.scoringCriteria = scoringCriteria;

    const user = await User.findByIdAndUpdate(
      req.user!.userId,
      { $set: update },
      { new: true }
    ).select('-password');

    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    res.json({
      user: {
        _id: user._id,
        email: user.email,
        name: user.name,
        plan: PLANS[user.plan] || PLANS.free,
        analysisCount: user.analysisCount,
        isGoogleConnected: !!user.googleRefreshToken,
        googleAccessToken: user.googleAccessToken,
        googleScopes: user.googleScopes,
        webhookSecret: user.webhookSecret,
        scoringCriteria: user.scoringCriteria,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function changePassword(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      res.status(400).json({ error: 'Current and new password are required.' });
      return;
    }

    const user = await User.findById(req.user!.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      res.status(401).json({ error: 'Incorrect current password.' });
      return;
    }

    user.password = newPassword;
    await user.save();

    res.json({ message: 'Password changed successfully.' });
  } catch (err) {
    next(err);
  }
}

export async function deleteAccount(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.userId;
    
    // Cleanup user data
    await Analysis.deleteMany({ userId });
    await Upload.deleteMany({ userId });
    await User.findByIdAndDelete(userId);

    res.json({ message: 'Account and all associated data deleted successfully.' });
  } catch (err) {
    next(err);
  }
}
