/**
 * SMS Provider Adapter
 * This acts as an abstraction layer for the actual SMS service.
 * Currently uses mock/development behavior as the production provider is pending.
 */

// If SMS_ENABLED=true but no real provider is connected yet, we can throw an error or handle gracefully.
// For development, OTP_MODE=development will print the OTP.

export const sendSmsOtp = async (mobile, otp, context) => {
  const isEnabled = process.env.SMS_ENABLED === 'true';
  const mode = process.env.OTP_MODE || 'development';

  if (mode === 'development') {
    // In development mode, we log the OTP to the console.
    // NEVER DO THIS IN PRODUCTION.
    console.log(`\n==============================================`);
    console.log(`[DEVELOPMENT SMS]`);
    console.log(`To: ${mobile}`);
    console.log(`Context: ${context}`);
    console.log(`OTP: ${otp}`);
    console.log(`==============================================\n`);
    
    // Simulate slight network delay
    await new Promise(resolve => setTimeout(resolve, 500));
    return true;
  }

  if (!isEnabled) {
    throw new Error('SMS service is currently disabled in production environment.');
  }

  // TODO: Implement actual SMS provider logic here when API is provided.
  // const payload = { ... }
  // const response = await axios.post(process.env.SMS_API_URL, payload, { ... });
  
  throw new Error('Real SMS provider is not yet configured. Please configure SMS_PROVIDER settings.');
};
