import prisma from "@/lib/prisma";

export const normalizeSignerEmail = (email?: string | null) => {
  if (typeof email !== "string") return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
};

export const normalizeSignerName = (name?: string | null) => {
  if (typeof name !== "string") return null;
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed : null;
};

export class AgreementRequiredError extends Error {}

type AgreementInput = {
  agreement: { id: string; requireName?: boolean | null };
  hasConfirmedAgreement?: boolean | null;
  signerName?: string | null;
};

/**
 * Validate that a visitor accepted a link's click-through agreement (NDA).
 * Throws AgreementRequiredError otherwise.
 */
export function assertAgreementAccepted({
  agreement,
  hasConfirmedAgreement,
  signerName,
}: AgreementInput) {
  if (!hasConfirmedAgreement) {
    throw new AgreementRequiredError("Agreement to NDA is required.");
  }
  if (agreement.requireName && !normalizeSignerName(signerName)) {
    throw new AgreementRequiredError(
      "Your name is required to accept the agreement.",
    );
  }
}

/** Persist an accepted agreement, attached to the view it unlocked. */
export async function recordAgreementAcceptance({
  agreementId,
  linkId,
  viewId,
  signerEmail,
  signerName,
}: {
  agreementId: string;
  linkId: string;
  viewId: string;
  signerEmail?: string | null;
  signerName?: string | null;
}) {
  const now = new Date();
  return prisma.agreementResponse.create({
    data: {
      agreementId,
      linkId,
      viewId,
      signerEmail: normalizeSignerEmail(signerEmail),
      signerName: normalizeSignerName(signerName),
      signingStatus: "SIGNED",
      signedAt: now,
      completedAt: now,
    },
  });
}
