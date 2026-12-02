import type { AppProps } from "next/app";
import Head from "next/head";

import { TeamProvider } from "@/context/team-context";
import { UploadProgressProvider } from "@/context/upload-progress-context";
import type { Session } from "next-auth";
import { SessionProvider } from "next-auth/react";
import { NuqsAdapter } from "nuqs/adapters/next/pages";

import { EXCLUDED_PATHS } from "@/lib/constants";
import { inter } from "@/lib/fonts";
import { useTrackLastVisited } from "@/lib/hooks/use-last-visited";

import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

import "@/styles/globals.css";

function LastVisitedTracker() {
  useTrackLastVisited();
  return null;
}

export default function App({
  Component,
  pageProps: { session, ...pageProps },
  router,
}: AppProps<{ session: Session }>) {
  return (
    <>
      <Head>
        <title>Bindery</title>
        <meta name="theme-color" content="#000000" key="theme-color" />
        <meta
          name="description"
          content="Self-hosted document and video sharing with link analytics."
          key="description"
        />
        <meta property="og:title" content="Bindery" key="og-title" />
        <meta
          property="og:description"
          content="Self-hosted document and video sharing with link analytics."
          key="og-description"
        />
        <meta property="og:type" content="website" />
        <link rel="icon" href="/favicon.svg" key="favicon" />
      </Head>
      <SessionProvider session={session}>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
          <NuqsAdapter>
            <main className={inter.className}>
              <Toaster closeButton />
              <TooltipProvider delayDuration={100}>
                {EXCLUDED_PATHS.includes(router.pathname) ? (
                  <Component {...pageProps} />
                ) : (
                  <TeamProvider>
                    <LastVisitedTracker />
                    <UploadProgressProvider>
                      <Component {...pageProps} />
                    </UploadProgressProvider>
                  </TeamProvider>
                )}
              </TooltipProvider>
            </main>
          </NuqsAdapter>
        </ThemeProvider>
      </SessionProvider>
    </>
  );
}
