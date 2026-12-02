import localFont from "next/font/local";

// Inter (SIL Open Font License), bundled so builds need no network access.
export const inter = localFont({
  src: "../styles/fonts/inter-latin-wght-normal.woff2",
  weight: "100 900",
  display: "swap",
});
