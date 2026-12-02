import Link from "next/link";
import { useRouter } from "next/router";

import { useEffect, useRef, useState } from "react";

import { useTeam } from "@/context/team-context";
import { Document, DocumentVersion } from "@prisma/client";
import {
  ArchiveXIcon,
  ArrowRightIcon,
  BetweenHorizontalStartIcon,
  ChevronRight,
  CloudDownloadIcon,
  DownloadIcon,
  FileDownIcon,
  FileSpreadsheetIcon,
  FolderIcon,
  FolderInputIcon,
  ServerIcon,
  TrashIcon,
  ViewIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { mutate } from "swr";

import { getFile } from "@/lib/files/get-file";
import { useSelfMembership } from "@/lib/hooks/use-self-membership";
import useDataroomsSimple from "@/lib/swr/use-datarooms-simple";
import {
  DocumentWithLinksAndLinkCountAndViewCount,
  DocumentWithVersion,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  ensureFileExtension,
} from "@/lib/utils/get-content-type";
import { fileIcon } from "@/lib/utils/get-file-icon";

import FileUp from "@/components/shared/icons/file-up";
import MoreVertical from "@/components/shared/icons/more-vertical";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";

import PortraitLandscape from "../shared/icons/portrait-landscape";
import LoadingSpinner from "../ui/loading-spinner";
import { ButtonTooltip } from "../ui/tooltip";
import { AddDocumentModal } from "./add-document-modal";
import { AddToDataroomModal } from "./add-document-to-dataroom-modal";
import AlertBanner from "./alert";
import { ExportVisitsModal } from "./export-visits-modal";
import { MoveToFolderModal } from "./move-folder-modal";

export default function DocumentHeader({
  prismaDocument,
  primaryVersion,
  teamId,
  actions,
  onBulkImportLinks,
  dataroomId,
  dataroomDocumentId,
}: {
  prismaDocument: DocumentWithVersion;
  primaryVersion: DocumentVersion;
  teamId: string;
  actions?: React.ReactNode[];
  onBulkImportLinks?: () => void;
  /**
   * When the header is rendered inside a data room (the dataroom document
   * page), these identify the DataroomDocument so dataroom members can remove
   * it from the room instead of deleting the underlying document.
   */
  dataroomId?: string;
  dataroomDocumentId?: string;
}) {
  const router = useRouter();
  const teamInfo = useTeam();
  const { datarooms } = useDataroomsSimple();
  const { isDataroomMember } = useSelfMembership();
  // Data room members may only remove a document from the room, never delete
  // the underlying document. Requires the dataroom context to be provided.
  const canRemoveFromDataroom = Boolean(dataroomId && dataroomDocumentId);
  const showRemoveFromDataroom = isDataroomMember && canRemoveFromDataroom;
  const { theme, systemTheme } = useTheme();
  const isLight =
    theme === "light" || (theme === "system" && systemTheme === "light");
  const [isEditingName, setIsEditingName] = useState<boolean>(false);
  const [nameDraft, setNameDraft] = useState<string>("");
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [isFirstClick, setIsFirstClick] = useState<boolean>(false);
  const [orientationLoading, setOrientationLoading] = useState<boolean>(false);
  const [addDataRoomOpen, setAddDataRoomOpen] = useState<boolean>(false);
  const [moveFolderOpen, setMoveFolderOpen] = useState<boolean>(false);
  const [addDocumentVersion, setAddDocumentVersion] = useState<boolean>(false);
  const [openAddDocModal, setOpenAddDocModal] = useState<boolean>(false);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const skipNameSubmitRef = useRef<boolean>(false);
  const savingNameRef = useRef<boolean>(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const actionRows: React.ReactNode[][] = [];

  if (actions) {
    for (let i = 0; i < actions.length; i += 3) {
      actionRows.push(actions.slice(i, i + 3));
    }
  }

  // Check if document is in any datarooms
  const dataroomCount = prismaDocument.datarooms?.length || 0;

  const handleCloseAlert = (id: string) => {
    const alert = document.getElementById(id);
    if (alert) {
      alert.style.display = "none";
    }
  };

  const currentTime = new Date();
  const formattedTime =
    currentTime.getFullYear() +
    "-" +
    String(currentTime.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(currentTime.getDate()).padStart(2, "0") +
    "_" +
    String(currentTime.getHours()).padStart(2, "0") +
    "-" +
    String(currentTime.getMinutes()).padStart(2, "0");
  "-" + String(currentTime.getSeconds()).padStart(2, "0");

  // https://github.com/radix-ui/primitives/issues/1241#issuecomment-1888232392
  useEffect(() => {
    if (!addDataRoomOpen || !addDocumentVersion) {
      setTimeout(() => {
        document.body.style.pointerEvents = "";
      });
    }
  }, [addDataRoomOpen, addDocumentVersion]);

  const startEditingName = () => {
    skipNameSubmitRef.current = false;
    setNameDraft(prismaDocument.name);
    setIsEditingName(true);
  };

  const refreshDocumentNameCaches = (newName: string) => {
    const encodedDocumentId = encodeURIComponent(prismaDocument.id);

    mutate(
      `/api/teams/${teamId}/documents/${encodedDocumentId}`,
      (current: DocumentWithVersion | undefined) =>
        current ? { ...current, name: newName } : current,
      { revalidate: true },
    );
    mutate(
      `/api/teams/${teamId}/documents/${encodedDocumentId}/overview`,
      (current: { document?: DocumentWithVersion } | undefined) =>
        current?.document
          ? {
              ...current,
              document: { ...current.document, name: newName },
            }
          : current,
      { revalidate: true },
    );

    if (dataroomId && dataroomDocumentId) {
      mutate(
        `/api/teams/${teamId}/datarooms/${dataroomId}/documents/${encodeURIComponent(
          dataroomDocumentId,
        )}/overview`,
        (
          current:
            | {
                document?: DocumentWithVersion;
              }
            | undefined,
        ) =>
          current?.document
            ? {
                ...current,
                document: { ...current.document, name: newName },
              }
            : current,
        { revalidate: true },
      );
    }
  };

  const parseErrorMessage = async (response: Response) => {
    const fallback = "Failed to update document name";
    const raw = await response.text();
    if (!raw) return fallback;

    try {
      const data = JSON.parse(raw) as { error?: string; message?: string };
      return data.error || data.message || fallback;
    } catch {
      return raw;
    }
  };

  const handleNameSubmit = async () => {
    if (!isEditingName || savingNameRef.current) return;

    const newName = nameDraft.trim();
    if (!newName) {
      setNameDraft(prismaDocument.name);
      setIsEditingName(false);
      toast.error("Document name is required");
      return;
    }

    if (newName === prismaDocument.name) {
      setIsEditingName(false);
      return;
    }

    savingNameRef.current = true;
    setIsEditingName(false);

    try {
      const response = await fetch(
        `/api/teams/${teamId}/documents/${prismaDocument.id}/update-name`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: newName,
          }),
        },
      );

      if (response.ok) {
        let message = "Document name updated!";
        try {
          const data = (await response.json()) as { message?: string };
          if (data.message) message = data.message;
        } catch {
          // keep fallback success message
        }
        toast.success(message);
        refreshDocumentNameCaches(newName);
      } else {
        toast.error(await parseErrorMessage(response));
        setNameDraft(prismaDocument.name);
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to update document name",
      );
      setNameDraft(prismaDocument.name);
    } finally {
      savingNameRef.current = false;
    }
  };

  const handleNameBlur = () => {
    if (skipNameSubmitRef.current) {
      skipNameSubmitRef.current = false;
      return;
    }
    void handleNameSubmit();
  };

  const handleNameKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      if (event.nativeEvent.isComposing) return;
      event.preventDefault();
      void handleNameSubmit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      skipNameSubmitRef.current = true;
      setNameDraft(prismaDocument.name);
      setIsEditingName(false);
    }
  };

  const changeDocumentOrientation = async () => {
    setOrientationLoading(true);
    try {
      const response = await fetch(
        "/api/teams/" +
          teamId +
          "/documents/" +
          prismaDocument.id +
          "/change-orientation",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            versionId: primaryVersion.id,
            isVertical: primaryVersion.isVertical ? false : true,
          }),
        },
      );

      if (response.ok) {
        const { message } = await response.json();
        toast.success(message);

        mutate(`/api/teams/${teamId}/documents/${prismaDocument.id}`);
      } else {
        const { message } = await response.json();
        toast.error(message);
      }
    } catch (error) {
      console.error("Error:", error);
      toast.error("An error occurred. Please try again.");
    } finally {
      setOrientationLoading(false);
    }
  };

  // export method to fetch the visits data and convert to csv.
  const exportVisitCounts = (document: Document) => {
    setExportModalOpen(true);
  };

  // Make a document download only or viewable
  const toggleDownloadOnly = async () => {
    toast.promise(
      fetch(
        `/api/teams/${teamId}/documents/${prismaDocument.id}/toggle-download-only`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            downloadOnly: !prismaDocument.downloadOnly,
          }),
        },
      ).then(() => {
        mutate(`/api/teams/${teamId}/documents/${prismaDocument.id}`);
      }),
      {
        loading: "Updating document...",
        success: `Document is now ${
          !prismaDocument.downloadOnly ? "download only" : "viewable"
        }`,
        error: "Failed to update document",
      },
    );
  };

  useEffect(() => {
    function handleClickOutside(event: { target: any }) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setMenuOpen(false);
        setIsFirstClick(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handleDeleteDocument = async (documentId: string) => {
    // Prevent the first click from deleting the document
    if (!isFirstClick) {
      setIsFirstClick(true);
      return;
    }

    toast.promise(
      fetch(`/api/teams/${teamId}/documents/${documentId}`, {
        method: "DELETE",
      }).then(async (res) => {
        if (!res.ok) {
          const error = await res.json();
          throw new Error(error.message || "Failed to delete document");
        }
        mutate(`/api/teams/${teamInfo?.currentTeam?.id}/documents`, null, {
          populateCache: (_, docs) => {
            return docs.filter(
              (doc: DocumentWithLinksAndLinkCountAndViewCount) =>
                doc.id !== documentId,
            );
          },
          revalidate: false,
        });
        setIsFirstClick(false);
        setMenuOpen(false);
        router.push("/documents");
      }),
      {
        loading: "Deleting document...",
        success: "Document deleted successfully.",
        error: (err) => err.message || "Failed to delete document. Try again.",
      },
    );
  };

  const handleRemoveFromDataroom = async () => {
    if (!dataroomId || !dataroomDocumentId) return;

    toast.promise(
      fetch(
        `/api/teams/${teamId}/datarooms/${dataroomId}/documents/${dataroomDocumentId}`,
        {
          method: "DELETE",
        },
      ).then(async (res) => {
        if (!res.ok) {
          const error = await res.json().catch(() => ({}));
          throw new Error(error.message || "Failed to remove document");
        }
        setIsFirstClick(false);
        setMenuOpen(false);
        router.push(`/datarooms/${dataroomId}/documents`);
      }),
      {
        loading: "Removing document...",
        success: "Document removed from data room.",
        error: (err) => err.message || "Failed to remove document. Try again.",
      },
    );
  };

  const handleRemoveButtonClick = (event: any) => {
    event.stopPropagation();
    event.preventDefault();

    if (isFirstClick) {
      handleRemoveFromDataroom();
      setIsFirstClick(false);
      setMenuOpen(false);
    } else {
      setIsFirstClick(true);
    }
  };

  const handleMenuStateChange = (open: boolean) => {
    if (isFirstClick) {
      setMenuOpen(true); // Keep the dropdown open on the first click
      return;
    }

    // If the menu is closed, reset the isFirstClick state
    if (!open) {
      setIsFirstClick(false);
      setMenuOpen(false); // Ensure the dropdown is closed
    } else {
      setMenuOpen(true); // Open the dropdown
    }
  };

  const handleButtonClick = (event: any, documentId: string) => {
    event.stopPropagation();
    event.preventDefault();

    if (isFirstClick) {
      handleDeleteDocument(documentId);
      setIsFirstClick(false);
      setMenuOpen(false); // Close the dropdown after deleting
    } else {
      setIsFirstClick(true);
    }
  };

  const downloadDocument = async (documentVersion: DocumentVersion) => {
    toast.promise(
      (async () => {
        const downloadUrl = await getFile({
          type: documentVersion.storageType,
          data: documentVersion.originalFile ?? documentVersion.file,
          isDownload: true,
        });

        // Fetch the file from the S3 URL and create blob
        const response = await fetch(downloadUrl);
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = ensureFileExtension({
          name: prismaDocument.name,
          contentType: documentVersion.contentType,
          type: documentVersion.type,
        });
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      })(),
      {
        loading: "Downloading document...",
        success: "Document downloaded successfully",
        error: "Failed to download document",
      },
    );
  };

  return (
    <header className="flex flex-col gap-y-4">
      <div className="flex items-center justify-between gap-x-2 sm:gap-x-8">
        <div className="flex min-w-0 items-center space-x-2">
          {fileIcon({
            fileType: prismaDocument.type ?? "",
            className: "size-7 shrink-0 sm:size-8",
            isLight,
          })}

          <div className="mt-1 flex min-w-0 flex-col lg:mt-0">
            {isEditingName ? (
              <>
                <Input
                  autoFocus
                  value={nameDraft}
                  onChange={(event) => setNameDraft(event.target.value)}
                  onFocus={(event) => event.currentTarget.select()}
                  onBlur={handleNameBlur}
                  onKeyDown={handleNameKeyDown}
                  aria-label="Document name"
                  className="h-auto truncate rounded-md border border-border px-1 py-0.5 text-base font-semibold tracking-tight text-foreground sm:text-lg lg:px-3 lg:py-1 lg:text-xl xl:text-2xl"
                />
                <span className="mt-1 text-xs text-muted-foreground">
                  Press Enter to save, Esc to cancel.
                </span>
              </>
            ) : (
              <h2 className="min-w-0">
                <button
                  type="button"
                  onClick={startEditingName}
                  title="Click to edit"
                  aria-label={`Rename ${prismaDocument.name}`}
                  className="w-full truncate rounded-md border border-transparent px-1 py-0.5 text-left text-base font-semibold tracking-tight text-foreground duration-200 hover:cursor-text hover:border hover:border-border sm:text-lg lg:px-3 lg:py-1 lg:text-xl xl:text-2xl"
                >
                  {prismaDocument.name}
                </button>
              </h2>
            )}
          </div>

          {prismaDocument.downloadOnly && (
            <ButtonTooltip content="Download only">
              <span className="text-xs">
                <CloudDownloadIcon className="h-6 w-6" />
                <span className="sr-only">This document is download only</span>
              </span>
            </ButtonTooltip>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-x-1 sm:gap-x-4 md:gap-x-2">
          {primaryVersion.type !== "link" &&
            primaryVersion.type !== "sheet" &&
            primaryVersion.type !== "zip" &&
            primaryVersion.type !== "video" &&
            (!orientationLoading ? (
              <ButtonTooltip content="Change orientation">
                <Button
                  variant="outline"
                  size="icon"
                  className="hidden size-8 sm:flex lg:size-9"
                  onClick={changeDocumentOrientation}
                  title={`Change document orientation to ${primaryVersion.isVertical ? "landscape" : "portrait"}`}
                >
                  <PortraitLandscape
                    className={cn(
                      "h-6 w-6",
                      !primaryVersion.isVertical && "-rotate-90 transform",
                    )}
                  />
                </Button>
              </ButtonTooltip>
            ) : (
              <div className="hidden md:flex">
                <LoadingSpinner className="h-6 w-6" />
              </div>
            ))}

          {primaryVersion.type !== "link" && (
            <AddDocumentModal
              newVersion
              documentId={prismaDocument.id}
              openModal={openAddDocModal}
              setAddDocumentModalOpen={setOpenAddDocModal}
            >
              <ButtonTooltip content="Upload new version">
                <Button
                  variant="outline"
                  size="icon"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenAddDocModal(true);
                  }}
                  className="hidden size-8 md:flex lg:size-9"
                >
                  <FileUp className="h-6 w-6" />
                </Button>
              </ButtonTooltip>
            </AddDocumentModal>
          )}

          <div className="flex items-center gap-x-1">
            {actionRows.map((row, i) => (
              <ul
                key={i.toString()}
                className="flex flex-wrap items-center justify-end gap-x-2 md:flex-nowrap md:gap-x-1"
              >
                {row.map((action, i) => (
                  <li key={i}>{action}</li>
                ))}
              </ul>
            ))}
          </div>

          <DropdownMenu open={menuOpen} onOpenChange={handleMenuStateChange}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                className="h-8 w-8 bg-transparent p-0 lg:h-9 lg:w-9"
              >
                <span className="sr-only">Open menu</span>
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-[240px]"
              ref={dropdownRef}
            >
              <DropdownMenuLabel>Actions</DropdownMenuLabel>
              <DropdownMenuGroup className="block md:hidden">
                {primaryVersion.type !== "video" && (
                  <DropdownMenuItem>
                    <AddDocumentModal
                      newVersion
                      documentId={prismaDocument.id}
                      setAddDocumentModalOpen={setAddDocumentVersion}
                    >
                      <button
                        title="Add a new version"
                        className="flex items-center"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAddDocumentVersion(true);
                        }}
                      >
                        <FileUp className="mr-2 h-4 w-4" /> Add new version
                      </button>
                    </AddDocumentModal>
                  </DropdownMenuItem>
                )}

                <DropdownMenuSeparator />
              </DropdownMenuGroup>
              {!dataroomId && !isDataroomMember && (
                <DropdownMenuItem
                  onClick={() => {
                    setIsFirstClick(false);
                    setMenuOpen(false);
                    setMoveFolderOpen(true);
                  }}
                >
                  <FolderInputIcon className="mr-2 h-4 w-4" />
                  Move to folder
                </DropdownMenuItem>
              )}

              {datarooms && datarooms.length !== 0 && (
                <DropdownMenuItem onClick={() => setAddDataRoomOpen(true)}>
                  <BetweenHorizontalStartIcon className="mr-2 h-4 w-4" />
                  Add to dataroom
                </DropdownMenuItem>
              )}

              {onBulkImportLinks && (
                <DropdownMenuItem
                  onClick={() => {
                    onBulkImportLinks();
                    setMenuOpen(false);
                  }}
                >
                  <FileSpreadsheetIcon className="mr-2 h-4 w-4" />
                  Bulk import links from CSV
                </DropdownMenuItem>
              )}

              {primaryVersion.type !== "link" &&
                primaryVersion.type !== "zip" &&
                primaryVersion.type !== "map" &&
                primaryVersion.type !== "email" && (
                  <DropdownMenuItem onClick={() => toggleDownloadOnly()}>
                    {prismaDocument.downloadOnly ? (
                      <>
                        <ViewIcon className="mr-2 h-4 w-4" />
                        Set viewable
                      </>
                    ) : (
                      <>
                        <CloudDownloadIcon className="mr-2 h-4 w-4" />
                        Set download only
                      </>
                    )}
                  </DropdownMenuItem>
                )}

              <DropdownMenuSeparator />

              {/* Export views in CSV */}
              <DropdownMenuItem
                onClick={() => exportVisitCounts(prismaDocument)}
              >
                <FileDownIcon className="mr-2 h-4 w-4" />
                Export views
              </DropdownMenuItem>

              {/* Download latest version */}
              {primaryVersion.type !== "link" && (
                <DropdownMenuItem
                  onClick={() => downloadDocument(primaryVersion)}
                >
                  <DownloadIcon className="mr-2 h-4 w-4" />
                  Download latest version
                </DropdownMenuItem>
              )}

              <DropdownMenuSeparator />

              {isDataroomMember ? (
                // Data room members can only remove a document from the room,
                // never delete the underlying document for the whole team.
                showRemoveFromDataroom ? (
                  <DropdownMenuItem
                    className="text-destructive focus:bg-destructive focus:text-destructive-foreground"
                    onClick={handleRemoveButtonClick}
                  >
                    <ArchiveXIcon className="mr-2 h-4 w-4" />
                    {isFirstClick ? "Really remove?" : "Remove from data room"}
                  </DropdownMenuItem>
                ) : null
              ) : (
                <DropdownMenuItem
                  className="text-destructive focus:bg-destructive focus:text-destructive-foreground"
                  onClick={(event) =>
                    handleButtonClick(event, prismaDocument.id)
                  }
                >
                  <TrashIcon className="mr-2 h-4 w-4" />
                  {isFirstClick ? "Really delete?" : "Delete document"}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Datarooms collapsible section */}
      {dataroomCount > 0 && (
        <div className="mb-2">
          <Collapsible className="w-full">
            <CollapsibleTrigger className="flex w-full items-center text-sm font-medium">
              <div className="flex items-center space-x-2 [&[data-state=open]>svg.chevron]:rotate-180">
                <ChevronRight className="h-4 w-4 transition-transform duration-200" />
                <ServerIcon className="h-4 w-4 text-[#fb7a00]" />
                <span>
                  In {dataroomCount} dataroom{dataroomCount > 1 ? "s" : ""}
                </span>
              </div>
            </CollapsibleTrigger>
            <CollapsibleContent className="pl-6 pt-2">
              <ul className="space-y-1">
                {prismaDocument.datarooms?.map((item) => (
                  <li
                    key={item.dataroom.id}
                    className="flex items-center space-x-2 text-sm"
                  >
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                    <Link
                      href={`/datarooms/${item.dataroom.id}/documents`}
                      className="hover:underline"
                    >
                      {item.dataroom.name}
                    </Link>
                    {item.folder ? (
                      <Link
                        href={`/datarooms/${item.dataroom.id}/documents/${item.folder.path}`}
                        className="flex flex-row items-center space-x-2 hover:underline"
                        title={`Folder: ${item.folder.name}`}
                      >
                        <ArrowRightIcon className="h-3.5 w-3.5" />
                        <FolderIcon className="mr-1 h-4 w-4" />
                        <span className="ml-1 truncate">
                          {item.folder.name}
                        </span>
                      </Link>
                    ) : (
                      <Link
                        href={`/datarooms/${item.dataroom.id}/documents`}
                        className="flex flex-row items-center space-x-2 hover:underline"
                        title="Home"
                      >
                        <ArrowRightIcon className="h-3.5 w-3.5" />
                        <FolderIcon className="mr-1 h-4 w-4" />
                        <span className="ml-1 truncate">Home</span>
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        </div>
      )}

      {addDataRoomOpen ? (
        <AddToDataroomModal
          open={addDataRoomOpen}
          setOpen={setAddDataRoomOpen}
          documentId={prismaDocument.id}
          documentName={prismaDocument.name}
        />
      ) : null}

      {moveFolderOpen ? (
        <MoveToFolderModal
          open={moveFolderOpen}
          setOpen={setMoveFolderOpen}
          documentIds={[prismaDocument.id]}
          itemName={prismaDocument.name}
          folderParentId={prismaDocument.folderId!}
        />
      ) : null}

      {exportModalOpen && (
        <ExportVisitsModal
          document={prismaDocument}
          teamId={teamId}
          onClose={() => setExportModalOpen(false)}
        />
      )}
    </header>
  );
}
