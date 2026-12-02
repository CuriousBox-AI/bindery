import { CircleHelpIcon } from "lucide-react";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BadgeTooltip } from "@/components/ui/tooltip";

import { DEFAULT_LINK_TYPE } from ".";

type EmailAccessLevel = "none" | "email" | "verified";

const SEGMENTS: {
  value: EmailAccessLevel;
  label: string;
  tooltip: string;
}[] = [
  {
    value: "none",
    label: "No email",
    tooltip: "Data room visitors can open the link without entering an email.",
  },
  {
    value: "email",
    label: "Email",
    tooltip: "Data room visitors must enter their email before viewing.",
  },
  {
    value: "verified",
    label: "Verified email",
    tooltip:
      "Data room visitors must enter their email and confirm it with a one-time verification code.",
  },
];

export default function EmailAccessSection({
  data,
  setData,
}: {
  data: DEFAULT_LINK_TYPE;
  setData: React.Dispatch<React.SetStateAction<DEFAULT_LINK_TYPE>>;
}) {
  const level: EmailAccessLevel = data.emailAuthenticated
    ? "verified"
    : data.emailProtected
      ? "email"
      : "none";

  const handleSelect = (next: EmailAccessLevel) => {
    if (next === level) return;

    setData((prev) => {
      if (next === "none") {
        return {
          ...prev,
          emailProtected: false,
          emailAuthenticated: false,
          enableAgreement: false,
          allowList: [],
          denyList: [],
        };
      }

      if (next === "email") {
        return {
          ...prev,
          emailProtected: true,
          emailAuthenticated: false,
        };
      }

      // verified
      return {
        ...prev,
        emailProtected: true,
        emailAuthenticated: true,
      };
    });
  };

  return (
    <div className="pb-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
        <h2 className="flex flex-1 flex-row items-center gap-2 text-sm font-medium leading-6 text-foreground">
          <span>Identity verification</span>
          <BadgeTooltip
            content="Control whether data room visitors must enter an email, and whether it must be verified with a one-time code."
            key="email_access_tooltip"
          >
            <CircleHelpIcon className="h-4 w-4 shrink-0 text-muted-foreground hover:text-foreground" />
          </BadgeTooltip>
        </h2>

        <Tabs
          value={level}
          onValueChange={(value) => handleSelect(value as EmailAccessLevel)}
        >
          <TabsList className="px-1">
            {SEGMENTS.map((segment) => {
              return (
                <BadgeTooltip content={segment.tooltip} key={segment.value}>
                  <span className="inline-flex">
                    <TabsTrigger value={segment.value} className="gap-1 px-6">
                      <span>{segment.label}</span>
                    </TabsTrigger>
                  </span>
                </BadgeTooltip>
              );
            })}
          </TabsList>
        </Tabs>
      </div>
    </div>
  );
}
