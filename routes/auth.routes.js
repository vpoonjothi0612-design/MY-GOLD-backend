import express from 'express';
import { register, login, logout, getMe, updatePreferences } from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';

const router = express.Router();

// Public auth endpoints (Legacy)
router.post('/register', register);
router.post('/login', login);
router.post('/logout', logout);

// Protected auth endpoints
router.get('/me', authenticate, getMe);
router.patch('/preferences', authenticate, updatePreferences);

// ============================================
// NEW OTP AUTH FLOW
// ============================================

import {
  requestRegisterOtp,
  verifyRegisterOtp,
  requestLoginOtp,
  verifyLoginOtp,
  requestForgotUsernameOtp,
  verifyForgotUsernameOtp,
  requestChangeMobileOtp,
  verifyChangeMobileOtp,
} from '../controllers/auth.controller.js';

// Registration
router.post('/register/request-otp', requestRegisterOtp);
router.post('/register/verify-otp', verifyRegisterOtp);

// Login
router.post('/login/request-otp', requestLoginOtp);
router.post('/login/verify-otp', verifyLoginOtp);

// Forgot Username
router.post('/forgot-username/request-otp', requestForgotUsernameOtp);
router.post('/forgot-username/verify-otp', verifyForgotUsernameOtp);

// Change Mobile (Protected)
router.post('/mobile/change/request-otp', authenticate, requestChangeMobileOtp);
router.post('/mobile/change/verify-otp', authenticate, verifyChangeMobileOtp);

export default router;
