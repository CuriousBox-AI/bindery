import { redirect } from "next/navigation";

// Accounts are created on first sign-in, so registration is the login page.
export default function RegisterPage() {
  redirect("/login");
}
