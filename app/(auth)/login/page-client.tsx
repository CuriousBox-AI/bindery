"use client";

import { useRouter, useSearchParams } from "next/navigation";

import { useState } from "react";

import { signIn } from "next-auth/react";
import { toast } from "sonner";
import { z } from "zod";

import { cn } from "@/lib/utils";

import { LastUsed, useLastUsed } from "@/components/hooks/useLastUsed";
import Google from "@/components/shared/icons/google";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, { message: "Please enter a valid email." })
  .email({ message: "Please enter a valid email." });

export default function Login({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams?.get("next") ?? undefined;
  const authError = searchParams?.get("error");

  const [lastUsed, setLastUsed] = useLastUsed();
  const [clickedMethod, setClickedMethod] = useState<
    "email" | "google" | undefined
  >(undefined);
  const [email, setEmail] = useState<string>("");
  const [emailButtonText, setEmailButtonText] = useState<string>(
    "Continue with Email",
  );

  const emailValidation = emailSchema.safeParse(email);
  const callbackOptions = next && next.length > 0 ? { callbackUrl: next } : {};

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-sm rounded-lg border border-gray-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold text-gray-900">
          Sign in to Bindery
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          We&apos;ll email you a sign-in link.
        </p>

        {authError && (
          <p className="mt-4 rounded-[4px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {authError === "AccessDenied"
              ? "This email address is not allowed to sign in."
              : "Sign-in failed. Please try again."}
          </p>
        )}

        <form
          className="mt-6 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!emailValidation.success) {
              toast.error(emailValidation.error.errors[0].message);
              return;
            }

            setClickedMethod("email");
            signIn("email", {
              email: emailValidation.data,
              redirect: false,
              ...callbackOptions,
            }).then((res) => {
              if (res?.ok && !res?.error) {
                setLastUsed("credentials");
                try {
                  sessionStorage.setItem(
                    "pendingVerificationEmail",
                    emailValidation.data,
                  );
                } catch {
                  // sessionStorage not available, verification page will show email input
                }
                router.push("/auth/email");
              } else if (res?.error === "AccessDenied") {
                toast.error(
                  "This email address can't sign in. Ask a team admin for an invitation.",
                );
                setClickedMethod(undefined);
              } else {
                setEmailButtonText("Error sending email - try again?");
                toast.error("Error sending email - try again?");
                setClickedMethod(undefined);
              }
            });
          }}
        >
          <Label className="sr-only" htmlFor="email">
            Email
          </Label>
          <Input
            id="email"
            placeholder="name@example.com"
            type="email"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect="off"
            disabled={clickedMethod === "email"}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={cn(
              "flex h-10 w-full rounded-[4px] border-0 bg-white px-3 py-2 text-sm text-gray-900 ring-1 transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
              email.length > 0 && !emailValidation.success
                ? "ring-red-500"
                : "ring-gray-200",
            )}
          />
          <div className="relative">
            <Button
              type="submit"
              loading={clickedMethod === "email"}
              disabled={!emailValidation.success || !!clickedMethod}
              className="w-full rounded-[4px] bg-black px-4 py-2 text-white hover:bg-gray-900"
            >
              {emailButtonText}
            </Button>
            {lastUsed === "credentials" && <LastUsed />}
          </div>
        </form>

        {googleEnabled && (
          <>
            <p className="py-4 text-center text-sm text-gray-500">or</p>
            <div className="relative">
              <Button
                onClick={() => {
                  setClickedMethod("google");
                  setLastUsed("google");
                  signIn("google", callbackOptions).then(() => {
                    setClickedMethod(undefined);
                  });
                }}
                loading={clickedMethod === "google"}
                disabled={!!clickedMethod && clickedMethod !== "google"}
                className="flex w-full items-center justify-center space-x-2 border border-gray-300 bg-gray-100 font-normal text-gray-900 hover:bg-gray-200"
              >
                <Google className="h-5 w-5" />
                <span>Continue with Google</span>
                {clickedMethod !== "google" && lastUsed === "google" && (
                  <LastUsed />
                )}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
