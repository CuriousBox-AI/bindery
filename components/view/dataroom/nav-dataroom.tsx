import React, { useEffect, useMemo, useState } from "react";

import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { formatDateLocalized } from "@/lib/i18n/format";
import { DEFAULT_LOCALE, asSupportedLocale } from "@/lib/i18n/locales";

import {
  DataroomTrailingActions,
  VIEWER_OPEN_DOWNLOAD_EVENT,
} from "./dataroom-trailing-actions";
import { ViewerDownloadProgressModal } from "./viewer-download-progress-modal";

/** Matches dataroom viewer main column padding so headers align with the
 *  document area below (see dataroom-viewer.tsx main content padding). */
const DATAROOM_NAV_PAGE_FRAME = "mx-auto w-full px-3 md:px-6 lg:px-8 xl:px-14";

export default function DataroomNav({
  allowDownload,
  allowBulkDownload,
  viewId,
  linkId,
  dataroom,
  isPreview,
  dataroomId,
  viewerEmail,
  isTeamMember,
}: {
  allowDownload?: boolean;
  allowBulkDownload?: boolean;
  viewId?: string;
  linkId?: string;
  dataroom?: any;
  isPreview?: boolean;
  dataroomId?: string;
  viewerId?: string;
  viewerEmail?: string | null;
  isTeamMember?: boolean;
}) {
  const { t, i18n } = useTranslation("dataroom");
  // Lock the formatter to the active i18next language so dates re-render when
  // the visitor uses the language switcher without forcing a full page reload.
  const activeLocale = asSupportedLocale(i18n.language) ?? DEFAULT_LOCALE;
  const [showDownloadModal, setShowDownloadModal] = useState<boolean>(false);
  const [downloadModalJobId, setDownloadModalJobId] = useState<string | null>(
    null,
  );
  const [downloadFolderId, setDownloadFolderId] = useState<string | null>(null);
  const [downloadFolderName, setDownloadFolderName] = useState<string | null>(
    null,
  );

  // Derive downloads page URL from current path (/view/<linkId>/downloads).
  const downloadsPageUrl = useMemo(() => {
    if (typeof window === "undefined") return "/downloads";
    const path = window.location.pathname.replace(/\/+$/, "");
    return `${path}/downloads`;
  }, []);

  // Folder cards open the download modal for a single folder via this event.
  useEffect(() => {
    const handler = (
      e: CustomEvent<{
        jobId?: string;
        folderId?: string;
        folderName?: string;
      }>,
    ) => {
      setDownloadModalJobId(e.detail?.jobId ?? null);
      setDownloadFolderId(e.detail?.folderId ?? null);
      setDownloadFolderName(e.detail?.folderName ?? null);
      setShowDownloadModal(true);
    };
    window.addEventListener(
      VIEWER_OPEN_DOWNLOAD_EVENT as any,
      handler as EventListener,
    );
    return () =>
      window.removeEventListener(
        VIEWER_OPEN_DOWNLOAD_EVENT as any,
        handler as EventListener,
      );
  }, []);

  const openDownloadModal = () => {
    if (isPreview) {
      toast.error(
        t(
          "navToasts.cannotDownloadPreview",
          "You cannot download datarooms in preview mode.",
        ),
      );
      return;
    }
    if (!allowDownload || !allowBulkDownload) return;
    if (!viewerEmail) {
      toast.error(
        t(
          "navToasts.enterEmailFirst",
          "Enter your email in the dataroom to download.",
        ),
      );
      return;
    }
    setDownloadModalJobId(null);
    setDownloadFolderId(null);
    setDownloadFolderName(null);
    setShowDownloadModal(true);
  };

  return (
    <nav className="bg-black text-white">
      <div data-viewer-top-bar className={DATAROOM_NAV_PAGE_FRAME}>
        <div className="flex min-h-16 items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            {dataroom?.name ? (
              <div className="truncate text-xl font-semibold">
                {dataroom.name}
              </div>
            ) : null}
            {dataroom?.showLastUpdated && dataroom?.lastUpdatedAt ? (
              <time
                className="block text-sm text-gray-400"
                dateTime={new Date(dataroom.lastUpdatedAt).toISOString()}
              >
                {t("shell.lastUpdated", "Last updated {{date}}", {
                  date: formatDateLocalized(
                    dataroom.lastUpdatedAt,
                    activeLocale,
                  ),
                })}
              </time>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center space-x-4">
            <DataroomTrailingActions
              isTeamMember={isTeamMember}
              allowDownload={allowDownload}
              allowBulkDownload={allowBulkDownload}
              viewerEmail={viewerEmail}
              isPreview={isPreview}
              onOpenDownload={openDownloadModal}
            />
          </div>
        </div>
      </div>

      {linkId && viewId && viewerEmail && (
        <ViewerDownloadProgressModal
          isOpen={showDownloadModal}
          onClose={() => {
            setShowDownloadModal(false);
            setDownloadModalJobId(null);
            setDownloadFolderId(null);
            setDownloadFolderName(null);
          }}
          linkId={linkId}
          viewId={viewId}
          viewerEmail={viewerEmail}
          dataroomName={dataroom?.name ?? ""}
          dataroomId={dataroomId}
          downloadsPageUrl={downloadsPageUrl}
          initialJobId={downloadModalJobId ?? undefined}
          folderId={downloadFolderId}
          folderName={downloadFolderName}
        />
      )}
    </nav>
  );
}
