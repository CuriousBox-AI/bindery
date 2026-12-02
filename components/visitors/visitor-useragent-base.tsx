import { COUNTRIES } from "@/lib/constants";

import UAIcon from "../user-agent-icon";

function decodeCity(city: string) {
  try {
    return decodeURIComponent(city);
  } catch (e) {
    // If decoding fails, return the original string
    return city;
  }
}

/** Flag emoji from a two-letter country code (no external images). */
function countryFlag(code: string) {
  if (!/^[A-Za-z]{2}$/.test(code)) return "";
  return String.fromCodePoint(
    ...code.toUpperCase().split("").map((c) => 0x1f1e6 + c.charCodeAt(0) - 65),
  );
}

const known = (value?: string) =>
  value && value !== "Unknown" ? value : undefined;

export default function VisitorUserAgentBase({
  userAgent,
}: {
  userAgent: {
    device: string;
    browser: string;
    os: string;
    country?: string;
    city?: string;
  };
}) {
  const { device, browser, os } = userAgent;
  const country = known(userAgent.country);
  const city = known(userAgent.city);

  return (
    <div>
      <div className="pb-0.5 pl-0.5 md:pb-1 md:pl-1">
        {country ? (
          <div className="flex items-center">
            <div className="flex items-center gap-x-1 px-1">
              <span aria-hidden="true">{countryFlag(country)}</span>
              {city ? <span>{decodeCity(city)},</span> : null}
              <span>{COUNTRIES[country] ?? country}</span>
              <a
                href="https://db-ip.com"
                target="_blank"
                rel="noopener noreferrer"
                title="IP geolocation by DB-IP (approximate)"
                className="text-[10px] text-muted-foreground hover:underline"
              >
                DB-IP
              </a>
            </div>
          </div>
        ) : null}
      </div>
      <div className="pb-0.5 pl-0.5 md:pb-1 md:pl-1">
        <div className="flex items-center">
          <div className="flex items-center gap-x-1 px-1">
            <UAIcon display={device} type="devices" className="size-4" />{" "}
            {device},
          </div>
          <div className="flex items-center gap-x-1 px-1">
            <UAIcon display={browser} type="browsers" className="size-4" />{" "}
            {browser},
          </div>
          <div className="flex items-center gap-x-1 px-1">
            <UAIcon display={os} type="os" className="size-4" /> {os}
          </div>
        </div>
      </div>
    </div>
  );
}
