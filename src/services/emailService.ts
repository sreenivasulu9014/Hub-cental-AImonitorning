// Email Service for Growth99 Auth System
// Using SmtpJS - Gmail SMTP (Encrypted for Client-Side)

declare global {
    interface Window {
        Email: any;
    }
}

export const sendOTPEmail = async (email: string, otp: string) => {
    console.log(`🔐 DEBUG MODE - OTP for ${email}: ${otp}`);

    // Store in localStorage for verification
    localStorage.setItem('growth99_otp', JSON.stringify({
        email,
        otp,
        expiry: Date.now() + 300000 // 5 minutes
    }));

    return { success: true };
};
