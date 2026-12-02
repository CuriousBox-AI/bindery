import { JSXElementConstructor, ReactElement } from "react";

import sgMail from "@sendgrid/mail";
import { render, toPlainText } from "react-email";

import { log, nanoid } from "@/lib/utils";

/**
 * Transactional email via SendGrid.
 *
 * Required env:
 *   SENDGRID_API_KEY  – API key with "Mail Send" permission
 *   EMAIL_FROM        – verified sender, e.g. "Bindery <no-reply@example.com>"
 * Optional:
 *   EMAIL_REPLY_TO    – default reply-to address
 */

const apiKey = process.env.SENDGRID_API_KEY;
if (apiKey) sgMail.setApiKey(apiKey);

export const isEmailConfigured = () => !!apiKey && !!process.env.EMAIL_FROM;

function parseAddress(value: string): { email: string; name?: string } {
  const match = value.match(/^\s*(.*?)\s*<\s*([^>]+)\s*>\s*$/);
  if (match) return { name: match[1] || undefined, email: match[2] };
  return { email: value.trim() };
}

export const sendEmail = async ({
  to,
  subject,
  react,
  from,
  cc,
  replyTo,
  unsubscribeUrl,
  idempotencyKey,
}: {
  to: string;
  subject: string;
  react: ReactElement<any, string | JSXElementConstructor<any>>;
  from?: string;
  cc?: string | string[];
  replyTo?: string;
  unsubscribeUrl?: string;
  idempotencyKey?: string;
}) => {
  const html = await render(react);
  const text = toPlainText(html);

  if (!isEmailConfigured()) {
    // Without SendGrid configured, print the mail so local setups still work
    // (e.g. to grab a login link from the logs).
    console.warn(
      `[email] SENDGRID_API_KEY/EMAIL_FROM not set — not sending "${subject}" to ${to}.\n${text}`,
    );
    return null;
  }

  const fromAddress = parseAddress(from ?? (process.env.EMAIL_FROM as string));
  const reply = replyTo ?? process.env.EMAIL_REPLY_TO;

  try {
    const [response] = await sgMail.send({
      to,
      cc,
      from: fromAddress,
      replyTo: reply ? parseAddress(reply) : undefined,
      subject,
      html,
      text,
      headers: {
        "X-Entity-Ref-ID": idempotencyKey ?? nanoid(),
        ...(unsubscribeUrl
          ? {
              "List-Unsubscribe": `<${unsubscribeUrl}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            }
          : {}),
      },
      // Transactional mail: don't rewrite links or add tracking pixels.
      trackingSettings: {
        clickTracking: { enable: false, enableText: false },
        openTracking: { enable: false },
      },
    });
    return { id: response.headers["x-message-id"] as string | undefined };
  } catch (error: any) {
    const details = error?.response?.body
      ? JSON.stringify(error.response.body)
      : String(error);
    log({
      message: `SendGrid error when sending "${subject}": ${details}`,
      type: "error",
    });
    throw error;
  }
};
