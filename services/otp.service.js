import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { OTPVerification } from '../models/index.js';
import { sendSmsOtp } from './sms.provider.js';

const OTP_EXPIRY_MINUTES = parseInt(process.env.OTP_EXPIRY_MINUTES) || 5;
const OTP_RESEND_COOLDOWN_SECONDS = 30;

export const generateNumericOTP = (length = 6) => {
  // Generate a random 6-digit number
  let otp = '';
  for (let i = 0; i < length; i++) {
    otp += crypto.randomInt(0, 10).toString();
  }
  return otp;
};

/**
 * Requests an OTP for a given mobile number and purpose.
 */
export const requestOtp = async (mobile, purpose, metadata = null) => {
  // Check if there's an existing unverified OTP for this purpose
  const existingRecord = await OTPVerification.findOne({
    where: { mobile_number: mobile, purpose, verified_at: null },
    order: [['created_at', 'DESC']]
  });

  const now = new Date();

  // Rate limiting for resend
  if (existingRecord && existingRecord.last_sent_at) {
    const diffSeconds = (now.getTime() - existingRecord.last_sent_at.getTime()) / 1000;
    if (diffSeconds < OTP_RESEND_COOLDOWN_SECONDS) {
      throw { statusCode: 429, message: `Please wait ${Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - diffSeconds)} seconds before requesting a new OTP.` };
    }
  }

  // Generate new OTP
  const plainOtp = generateNumericOTP(6);
  const otpHash = await bcrypt.hash(plainOtp, 10);
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MINUTES * 60000);

  let record;

  if (existingRecord && existingRecord.expires_at > now) {
    // Reuse record if still valid, just update OTP hash and counts
    existingRecord.otp_hash = otpHash;
    existingRecord.expires_at = expiresAt; // Extend expiration
    existingRecord.resend_count += 1;
    existingRecord.last_sent_at = now;
    existingRecord.attempt_count = 0; // Reset attempts on new OTP request
    if (metadata !== null) existingRecord.metadata = metadata;
    await existingRecord.save();
    record = existingRecord;
  } else {
    // Create new record
    record = await OTPVerification.create({
      mobile_number: mobile,
      purpose,
      otp_hash: otpHash,
      expires_at: expiresAt,
      last_sent_at: now,
      metadata: metadata,
    });
  }

  // Send the SMS
  await sendSmsOtp(mobile, plainOtp, purpose);

  return { success: true, message: 'OTP sent successfully.', otp: plainOtp };
};

/**
 * Verifies an OTP.
 */
export const verifyOtp = async (mobile, plainOtp, purpose) => {
  const record = await OTPVerification.findOne({
    where: { mobile_number: mobile, purpose, verified_at: null },
    order: [['created_at', 'DESC']]
  });

  if (!record) {
    throw { statusCode: 400, message: 'No pending OTP verification found. Please request a new OTP.' };
  }

  const now = new Date();

  // Check Expiration
  if (now > record.expires_at) {
    throw { statusCode: 400, message: 'This OTP has expired. Please request a new OTP.' };
  }

  // Check max attempts
  if (record.attempt_count >= record.max_attempts) {
    throw { statusCode: 400, message: 'Too many attempts. Please request a new OTP.' };
  }

  // Verify hash
  const isValid = await bcrypt.compare(plainOtp, record.otp_hash);

  if (!isValid) {
    record.attempt_count += 1;
    await record.save();
    throw { statusCode: 400, message: 'Incorrect OTP. Please try again.' };
  }

  // Success
  record.verified_at = now;
  await record.save();

  return record;
};

export const normalizeMobile = (mobile) => {
  if (!mobile) return null;
  let cleaned = String(mobile).replace(/\D/g, '');
  cleaned = cleaned.replace(/^0+/, '');
  if (cleaned.length === 12 && cleaned.startsWith('91')) {
    cleaned = cleaned.substring(2);
  }
  if (cleaned.length > 10) {
    cleaned = cleaned.slice(-10);
  }
  return cleaned;
};
