import { Metadata } from "next";

import EmailVerificationClient from "./page-client";

export const metadata: Metadata = {
  title: "Verify login | Bindery",
  description: "Verify your login to Bindery",
};

export default async function EmailVerificationPage() {
  return <EmailVerificationClient />;
}
