import {
  registerUser,
  loginUser,
  getUserById,
  updateUserLocationPreferences,
} from '../services/auth.service.js';

export const register = async (req, res, next) => {
  try {
    const { username, email, password } = req.body;
    const result = await registerUser({ username, email, password });

    return res.status(201).json({
      success: true,
      message: 'Account created successfully 🎉',
      data: result,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({
      success: false,
      message: error.message || 'Registration failed.',
    });
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const result = await loginUser({ email, password });

    return res.status(200).json({
      success: true,
      message: 'Login successful.',
      data: result,
    });
  } catch (error) {
    const statusCode = error.statusCode || 401;
    return res.status(statusCode).json({
      success: false,
      message: error.message || 'Invalid email or password.',
    });
  }
};

export const logout = async (req, res) => {
  return res.status(200).json({
    success: true,
    message: 'Logged out successfully.',
  });
};

export const getMe = async (req, res, next) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({
        success: false,
        message: 'Unauthenticated.',
      });
    }

    const user = await getUserById(req.user.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        user,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const updatePreferences = async (req, res, next) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({
        success: false,
        message: 'Unauthenticated.',
      });
    }

    const { city, state, country } = req.body;
    const updatedUser = await updateUserLocationPreferences(req.user.id, { city, state, country });

    return res.status(200).json({
      success: true,
      message: `Preferred location set to ${updatedUser.preferred_city}.`,
      data: {
        user: updatedUser,
      },
    });
  } catch (error) {
    const statusCode = error.statusCode || 400;
    return res.status(statusCode).json({
      success: false,
      message: error.message || 'Failed to update preferences.',
    });
  }
};

// ============================================
// NEW OTP AUTHENTICATION FLOW CONTROLLERS
// ============================================

import { requestOtp, verifyOtp, normalizeMobile } from '../services/otp.service.js';
import { User } from '../models/index.js';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import sequelize from '../config/database.js';

// Helpers
const generateToken = (userId) => {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET || 'aurum_vault_super_secret_gold_key_2026', {
    expiresIn: process.env.JWT_EXPIRES_IN || '30d',
  });
};

// --- REGISTRATION ---
export const requestRegisterOtp = async (req, res, next) => {
  try {
    const { username, mobile } = req.body;
    if (!username || !mobile) {
      return res.status(400).json({ success: false, message: 'Username and mobile number are required.' });
    }

    const normMobile = normalizeMobile(mobile);

    // Check if username is taken
    const existingUser = await User.findOne({ where: { username } });
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'Username is already taken.' });
    }

    // Check if mobile is already registered
    const existingMobileUser = await User.findOne({ where: { phone: normMobile } });
    if (existingMobileUser) {
      return res.status(400).json({ success: false, message: 'This mobile number is already registered. Please log in instead.' });
    }

    await requestOtp(normMobile, 'REGISTRATION');
    return res.status(200).json({ success: true, message: 'OTP sent successfully.' });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({ success: false, message: error.message || 'Failed to request OTP.' });
  }
};

export const verifyRegisterOtp = async (req, res, next) => {
  try {
    const { username, email, password, mobile, otp } = req.body;
    if (!username || !mobile || !otp) {
      return res.status(400).json({ success: false, message: 'Username, mobile, and OTP are required.' });
    }

    const normMobile = normalizeMobile(mobile);
    await verifyOtp(normMobile, otp, 'REGISTRATION');

    let passwordHash = undefined;
    if (password) {
      passwordHash = await bcrypt.hash(password, 10);
    }

    // Create user on success
    const newUser = await User.create({
      username,
      email: email || undefined,
      password_hash: passwordHash,
      phone: normMobile,
      mobile_verified: true,
      plan: 'free'
    });

    const token = generateToken(newUser.id);
    newUser.last_login_at = new Date();
    await newUser.save();

    res.cookie('jwt', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });

    return res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      data: { user: newUser.toSafeObject(), token }
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({ success: false, message: error.message || 'OTP verification failed.' });
  }
};

// --- LOGIN ---
export const requestLoginOtp = async (req, res, next) => {
  try {
    const { username, mobile } = req.body;
    if (!username || !mobile) {
      return res.status(400).json({ success: false, message: 'Username and mobile number are required.' });
    }

    const normMobile = normalizeMobile(mobile);

    // Validate combination (case-insensitive username)
    const user = await User.findOne({ 
      where: sequelize.where(sequelize.fn('lower', sequelize.col('username')), username.toLowerCase()) 
    });
    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid username or mobile number.' });
    }

    // LEGACY FALLBACK: If user has NO phone on file, allow them to link it during login
    if (!user.phone) {
      // Check if this mobile is taken by someone else
      const taken = await User.findOne({ where: { phone: normMobile } });
      if (taken && taken.id !== user.id) {
        return res.status(400).json({ success: false, message: 'This mobile number is linked to another account.' });
      }
    } else if (user.phone !== normMobile) {
      return res.status(400).json({ success: false, message: 'Invalid username or mobile number.' });
    }

    await requestOtp(normMobile, 'LOGIN');
    return res.status(200).json({ success: true, message: 'OTP sent successfully.' });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({ success: false, message: error.message || 'Failed to request OTP.' });
  }
};

export const verifyLoginOtp = async (req, res, next) => {
  try {
    const { username, mobile, otp } = req.body;
    const normMobile = normalizeMobile(mobile);

    await verifyOtp(normMobile, otp, 'LOGIN');

    const user = await User.findOne({ 
      where: sequelize.where(sequelize.fn('lower', sequelize.col('username')), username.toLowerCase()) 
    });
    
    // Fallback save for legacy users logging in with new phone
    if (!user.phone) {
      user.phone = normMobile;
    }
    user.mobile_verified = true;
    user.last_login_at = new Date();
    await user.save();

    const token = generateToken(user.id);
    res.cookie('jwt', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });

    return res.status(200).json({
      success: true,
      message: 'Login successful.',
      data: { user: user.toSafeObject(), token }
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({ success: false, message: error.message || 'OTP verification failed.' });
  }
};

// --- FORGOT USERNAME ---
export const requestForgotUsernameOtp = async (req, res, next) => {
  try {
    const { mobile } = req.body;
    const normMobile = normalizeMobile(mobile);

    const user = await User.findOne({ where: { phone: normMobile } });
    if (!user) {
      // Don't leak whether number exists or not? Actually the prompt says:
      // "Do not reveal account information before successful verification."
      // But sending OTP to an unregistered number doesn't make sense.
      // So we just say OTP sent to prevent enumeration, or we fail gracefully.
      return res.status(400).json({ success: false, message: 'If this mobile is registered, an OTP has been sent.' });
    }

    await requestOtp(normMobile, 'FORGOT_USERNAME');
    return res.status(200).json({ success: true, message: 'If this mobile is registered, an OTP has been sent.' });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({ success: false, message: error.message || 'Failed to request OTP.' });
  }
};

export const verifyForgotUsernameOtp = async (req, res, next) => {
  try {
    const { mobile, otp } = req.body;
    const normMobile = normalizeMobile(mobile);

    await verifyOtp(normMobile, otp, 'FORGOT_USERNAME');

    const user = await User.findOne({ where: { phone: normMobile } });
    if (!user) {
      return res.status(404).json({ success: false, message: 'No account found.' });
    }

    return res.status(200).json({
      success: true,
      message: 'Username recovered.',
      data: { username: user.username }
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({ success: false, message: error.message || 'OTP verification failed.' });
  }
};

// --- CHANGE MOBILE ---
export const requestChangeMobileOtp = async (req, res, next) => {
  try {
    const { newMobile } = req.body;
    const normMobile = normalizeMobile(newMobile);

    const existing = await User.findOne({ where: { phone: normMobile } });
    if (existing && existing.id !== req.user.id) {
      return res.status(400).json({ success: false, message: 'Mobile number already registered.' });
    }

    await requestOtp(normMobile, 'CHANGE_MOBILE');
    return res.status(200).json({ success: true, message: 'OTP sent to new mobile.' });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({ success: false, message: error.message || 'Failed to request OTP.' });
  }
};

export const verifyChangeMobileOtp = async (req, res, next) => {
  try {
    const { newMobile, otp } = req.body;
    const normMobile = normalizeMobile(newMobile);

    await verifyOtp(normMobile, otp, 'CHANGE_MOBILE');

    const user = await User.findByPk(req.user.id);
    user.phone = normMobile;
    user.mobile_verified = true;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Mobile number updated successfully.',
      data: { user: user.toSafeObject() }
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({ success: false, message: error.message || 'OTP verification failed.' });
  }
};
