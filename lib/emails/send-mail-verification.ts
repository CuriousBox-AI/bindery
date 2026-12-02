import ConfirmEmailChange from "@/components/emails/verification-email-change";

import { sendEmail } from "@/lib/email";

export const sendEmailChangeVerificationRequestEmail = async (params: {
  email: string;
  url: string;
  newEmail: string;
}) => {
  const { url, email, newEmail } = params;

  const emailTemplate = ConfirmEmailChange({
    confirmUrl: url,
    email,
    newEmail,
  });

  try {
    await sendEmail({
      to: email,
      subject: "Confirm your email address change for Bindery!",
      react: emailTemplate,
    });
  } catch (e) {
    console.error(e);
  }
};
