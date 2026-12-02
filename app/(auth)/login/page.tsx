import { Metadata } from "next";

import LoginClient from "./page-client";

// Read auth provider configuration at request time, not build time.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Login | Bindery",
  description: "Sign in to Bindery",
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <LoginClient
      googleEnabled={
        !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET
      }
    />
  );
}
