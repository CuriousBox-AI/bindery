import { useTeam } from "@/context/team-context";

import { DocumentPreviewData } from "@/lib/types/document-preview";
import { HTML_DOCUMENT_IFRAME_SANDBOX } from "@/lib/utils/html-document";

import { PreviewImageViewer } from "./preview-image-viewer";
import { PreviewPagesViewer } from "./preview-pages-viewer";

interface PreviewViewerProps {
  documentData: DocumentPreviewData;
  onClose: () => void;
  initialPage?: number;
}

export function PreviewViewer({
  documentData,
  onClose,
  initialPage,
}: PreviewViewerProps) {
  const { currentTeamId } = useTeam();

  const previewPagesEndpoint = currentTeamId
    ? `/api/teams/${currentTeamId}/documents/${documentData.documentId}/preview-pages`
    : undefined;

  const renderViewer = () => {
    // Documents with pages (PDFs, docs, slides)
    if (documentData.pages && documentData.pages.length > 0) {
      return (
        <PreviewPagesViewer
          documentData={documentData}
          onClose={onClose}
          pagesApiEndpoint={previewPagesEndpoint}
          initialPage={initialPage}
        />
      );
    }

    // Single image files
    if (documentData.fileType === "image" && documentData.file) {
      return (
        <PreviewImageViewer documentData={documentData} onClose={onClose} />
      );
    }

    // Spreadsheets have no owner-side preview
    if (documentData.fileType === "sheet") {
      return (
        <div className="flex h-full w-full items-center justify-center">
          <div className="text-center">
            <p className="text-gray-400">
              Preview is not available for spreadsheets.
            </p>
          </div>
        </div>
      );
    }

    if (documentData.fileType === "html" && documentData.htmlContent) {
      return (
        <iframe
          srcDoc={documentData.htmlContent}
          title={documentData.documentName || "HTML document"}
          className="h-full w-full rounded-lg border-0 bg-white"
          sandbox={HTML_DOCUMENT_IFRAME_SANDBOX}
          referrerPolicy="no-referrer"
          allow=""
        />
      );
    }

    // Notion documents (not fully supported yet)
    if (documentData.fileType === "notion") {
      return (
        <div className="flex h-full w-full items-center justify-center">
          <div className="text-center">
            <p className="text-gray-400">Notion document preview coming soon</p>
          </div>
        </div>
      );
    }

    // Fallback for unsupported types
    return (
      <div className="flex h-full w-full items-center justify-center">
        <div className="text-center">
          <p className="text-gray-400">
            Preview not available for this document type
          </p>
        </div>
      </div>
    );
  };

  return (
    <div className="relative h-full w-full rounded-lg bg-gray-900">
      {renderViewer()}
    </div>
  );
}
