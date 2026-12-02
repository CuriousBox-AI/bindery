import { sendEmail } from "@/lib/email";

import OtpEmailVerification from "@/components/emails/otp-verification";

export const sendOtpVerificationEmail = async (
  email: string,
  code: string,
  isDataroom: boolean = false,
) => {
  try {
    await sendEmail({
      to: email,
      subject: `${code} is your verification code`,
      react: OtpEmailVerification({ email, code, isDataroom }),
    });
  } catch (e) {
    console.error(e);
  }
};
