import { BadgeInfoIcon, Download } from "lucide-react";
import { useTranslation } from "react-i18next";

import { ButtonTooltip } from "@/components/ui/tooltip";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import { Button } from "../../ui/button";

/** Trailing action buttons in the dataroom navbar (team-member badge, bulk download). */
export function DataroomTrailingActions({
  isTeamMember,
  allowDownload,
  allowBulkDownload,
  viewerEmail,
  isPreview,
  onOpenDownload,
}: {
  isTeamMember?: boolean;
  allowDownload?: boolean;
  allowBulkDownload?: boolean;
  viewerEmail?: string | null;
  isPreview?: boolean;
  onOpenDownload: () => void;
}) {
  const { t } = useTranslation("dataroom");
  const chip =
    "border border-transparent bg-gray-900 text-white hover:bg-gray-900/80";

  return (
    <>
      {isTeamMember ? (
        <TooltipProvider delayDuration={100}>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button className={`size-8 sm:size-10 ${chip}`} size="icon">
                <BadgeInfoIcon className="h-5 w-5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p className="max-w-xs text-wrap text-center">
                {t(
                  "trailingActions.teamMemberTooltip",
                  "Skipped verification because you are a team member; no analytics will be collected",
                )}
              </p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : null}
      {allowDownload && allowBulkDownload && (viewerEmail || isPreview) ? (
        <ButtonTooltip
          content={t("trailingActions.downloadDataroom", "Download Dataroom")}
        >
          <Button
            onClick={onOpenDownload}
            className={`m-1 size-9 sm:size-10 ${chip}`}
            size="icon"
          >
            <Download className="h-5 w-5" />
          </Button>
        </ButtonTooltip>
      ) : null}
    </>
  );
}

/** Dispatched by folder cards to open the nav-owned download modal. */
export const VIEWER_OPEN_DOWNLOAD_EVENT = "viewer-download-modal-open";
