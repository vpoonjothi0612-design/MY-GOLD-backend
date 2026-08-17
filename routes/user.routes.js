import express from 'express';
import { updatePreferences, getMe } from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';

const router = express.Router();

// Enforce JWT authentication
router.use(authenticate);

router.get('/profile', getMe);
router.patch('/preferences', updatePreferences);

export default router;
