import { Router } from 'express';
import { signup, login, getProfile, updateProfile, changePassword, deleteAccount } from '../controllers/authController';
import authenticate from '../middleware/auth';

const router = Router();

router.post('/signup', signup);
router.post('/login', login);
router.get('/profile', authenticate, getProfile);
router.put('/update-profile', authenticate, updateProfile);
router.put('/change-password', authenticate, changePassword);
router.delete('/delete-account', authenticate, deleteAccount);

export default router;

