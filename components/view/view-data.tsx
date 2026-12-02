import dynamic from "next/dynamic";

import { useMemo } from "react";

import { Document, DocumentVersion } from "@prisma/client";

import { useLazyPages } from "@/lib/hooks/use-lazy-pages";
import {
  LinkWithDataroomDocument,
  LinkWithDocument,
  WatermarkConfig,
} from "@/lib/types";
import { useMediaQuery } from "@/lib/utils/use-media-query";

import { DEFAULT_DOCUMENT_VIEW_TYPE } from "@/components/view/document-view";
import PDFViewer from "@/components/view/viewer/pdf-default-viewer";

import { DEFAULT_DATAROOM_DOCUMENT_VIEW_TYPE } from "./dataroom/dataroom-document-view";
import LinkPreview from "./link-preview";
import { TNavData } from "./nav";
import DownloadOnlyViewer from "./viewer/download-only-viewer";
import HtmlViewer from "./viewer/html-viewer";
import ImageViewer from "./viewer/image-viewer";
import PagesHorizontalViewer from "./viewer/pages-horizontal-viewer";
import PagesVerticalViewer from "./viewer/pages-vertical-viewer";
import VideoViewer from "./viewer/video-viewer";

const ExcelViewer = dynamic(
  () => import("@/components/view/viewer/excel-viewer"),
  { ssr: false },
);

export type TViewDocumentData = Document & {
  versions: DocumentVersion[];
};

const EMPTY_PAGES: never[] = [];

const isDownloadAllowed = (
  canDownload: boolean | undefined,
  linkAllowDownload: boolean | undefined,
): boolean => {
  if (canDownload === false) return false;
  return !!linkAllowDownload;
};

export default function ViewData({
  viewData,
  link,
  document,
  showPoweredByBanner,
  showAccountCreationSlide,
  viewerEmail,
  dataroomId,
  canDownload,
  annotationsEnabled,
  textSelectionEnabled,
  previewToken,
}: {
  viewData: DEFAULT_DOCUMENT_VIEW_TYPE | DEFAULT_DATAROOM_DOCUMENT_VIEW_TYPE;
  link: LinkWithDocument | LinkWithDataroomDocument;
  document: TViewDocumentData;
  showPoweredByBanner?: boolean;
  showAccountCreationSlide?: boolean;
  viewerEmail?: string;
  dataroomId?: string;
  canDownload?: boolean;
  annotationsEnabled?: boolean;
  textSelectionEnabled?: boolean;
  previewToken?: string;
}) {
  const { isMobile } = useMediaQuery();

  const documentVersionId = document.versions[0]?.id;

  const { pages: lazyPages, ensurePagesLoaded } = useLazyPages({
    initialPages: viewData.pages ?? EMPTY_PAGES,
    viewId: viewData.viewId,
    previewToken: viewData.isPreview ? previewToken : undefined,
    linkId: viewData.isPreview ? link.id : undefined,
    documentVersionId: documentVersionId,
  });

  const viewerId = "viewerId" in viewData ? viewData.viewerId : undefined;
  const allowDownload =
    document.downloadOnly ||
    isDownloadAllowed(canDownload, link.allowDownload ?? false);

  // Determine dataroom name if applicable
  const dataroomName =
    dataroomId && "dataroomName" in viewData
      ? viewData.dataroomName
      : undefined;

  const navData: TNavData = useMemo(
    () => ({
      viewId: viewData.viewId,
      isPreview: viewData.isPreview,
      linkId: link.id,
      viewerId,
      isMobile: isMobile,
      isDataroom: !!dataroomId,
      documentId: document.id,
      documentName: document.name,
      dataroomId: dataroomId,
      dataroomName: dataroomName,
      allowDownload,
      isTeamMember: viewData.isTeamMember,
      annotationsFeatureEnabled: annotationsEnabled,
    }),
    [
      viewData.viewId,
      viewData.isPreview,
      viewData.isTeamMember,
      link.id,
      viewerId,
      isMobile,
      dataroomId,
      document.id,
      document.name,
      dataroomName,
      allowDownload,
      annotationsEnabled,
    ],
  );

  return (
    <>
      {viewData.fileType === "link" ? (
        <LinkPreview
          linkUrl={viewData.file || document.versions[0]?.file || ""}
          linkName={document.name}
          versionNumber={document.versions[0]?.versionNumber || 1}
          isEmbeddable={viewData.isEmbeddable ?? false}
          navData={navData}
        />
      ) : document.downloadOnly ? (
        <DownloadOnlyViewer
          versionNumber={document.versions[0].versionNumber}
          documentName={document.name}
          navData={navData}
        />
      ) : viewData.fileType === "html" && viewData.htmlContent ? (
        <HtmlViewer
          htmlContent={viewData.htmlContent}
          documentName={document.name}
          versionNumber={document.versions[0].versionNumber}
          screenshotProtectionEnabled={link.enableScreenshotProtection!}
          navData={navData}
        />
      ) : viewData.fileType === "sheet" && viewData.sheetData ? (
        <ExcelViewer
          versionNumber={document.versions[0].versionNumber}
          sheetData={viewData.sheetData}
          screenshotProtectionEnabled={link.enableScreenshotProtection!}
          navData={navData}
        />
      ) : viewData.fileType === "image" ? (
        <ImageViewer
          file={viewData.file!}
          screenshotProtectionEnabled={link.enableScreenshotProtection!}
          versionNumber={document.versions[0].versionNumber}
          showPoweredByBanner={showPoweredByBanner}
          viewerEmail={viewerEmail}
          watermarkConfig={
            link.enableWatermark
              ? (link.watermarkConfig as WatermarkConfig)
              : null
          }
          ipAddress={viewData.ipAddress}
          linkName={link.name ?? `Link #${link.id.slice(-5)}`}
          navData={navData}
        />
      ) : viewData.pages && !document.versions[0].isVertical ? (
        <PagesHorizontalViewer
          pages={lazyPages}
          feedbackEnabled={link.enableFeedback!}
          screenshotProtectionEnabled={link.enableScreenshotProtection!}
          versionNumber={document.versions[0].versionNumber}
          showPoweredByBanner={showPoweredByBanner}
          showAccountCreationSlide={showAccountCreationSlide}
          enableQuestion={link.enableQuestion}
          feedback={link.feedback}
          viewerEmail={viewerEmail}
          watermarkConfig={
            link.enableWatermark
              ? (link.watermarkConfig as WatermarkConfig)
              : null
          }
          ipAddress={viewData.ipAddress}
          linkName={link.name ?? `Link #${link.id.slice(-5)}`}
          navData={navData}
          ensurePagesLoaded={ensurePagesLoaded}
        />
      ) : viewData.pages && document.versions[0].isVertical ? (
        <PagesVerticalViewer
          pages={lazyPages}
          feedbackEnabled={link.enableFeedback!}
          screenshotProtectionEnabled={link.enableScreenshotProtection!}
          versionNumber={document.versions[0].versionNumber}
          showPoweredByBanner={showPoweredByBanner}
          enableQuestion={link.enableQuestion}
          feedback={link.feedback}
          viewerEmail={viewerEmail}
          watermarkConfig={
            link.enableWatermark
              ? (link.watermarkConfig as WatermarkConfig)
              : null
          }
          ipAddress={viewData.ipAddress}
          linkName={link.name ?? `Link #${link.id.slice(-5)}`}
          navData={navData}
          ensurePagesLoaded={ensurePagesLoaded}
        />
      ) : viewData.fileType === "video" ? (
        <VideoViewer
          file={viewData.file!}
          screenshotProtectionEnabled={link.enableScreenshotProtection!}
          versionNumber={document.versions[0].versionNumber}
          navData={navData}
        />
      ) : (
        <PDFViewer
          file={viewData.file}
          name={document.name}
          versionNumber={document.versions[0].versionNumber}
          navData={navData}
        />
      )}
    </>
  );
}
