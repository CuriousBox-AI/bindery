import DataroomNotification from "@/components/emails/dataroom-notification";

import { sendEmail } from "@/lib/email";

export const sendDataroomNotification = async ({
  dataroomName,
  documentName,
  senderEmail,
  to,
  url,
  unsubscribeUrl,
}: {
  dataroomName: string;
  documentName: string | undefined;
  senderEmail: string | null;
  to: string;
  url: string;
  unsubscribeUrl: string;
}) => {
  try {
    await sendEmail({
      to: to,
      subject: `New document available in ${dataroomName}`,
      react: DataroomNotification({
        senderEmail,
        dataroomName,
        documentName,
        url,
        unsubscribeUrl,
      }),
      unsubscribeUrl,
    });
  } catch (e) {
    console.error(e);
  }
};
