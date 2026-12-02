import { useState } from "react";

import { useTeam } from "@/context/team-context";
import { DocumentVersion } from "@prisma/client";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  BadgeCheckIcon,
  BadgeInfoIcon,
  DownloadCloudIcon,
  FileBadgeIcon,
  FileDigitIcon,
  MoreHorizontalIcon,
  ServerIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from "lucide-react";
import { toast } from "sonner";
import { mutate } from "swr";

import { useDocumentVisits } from "@/lib/swr/use-document";
import { durationFormat, timeAgo } from "@/lib/utils";

import ChevronDown from "@/components/shared/icons/chevron-down";
import { Badge } from "@/components/ui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Gauge } from "@/components/ui/gauge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TimestampTooltip } from "@/components/ui/timestamp-tooltip";
import { BadgeTooltip } from "@/components/ui/tooltip";

import { Pagination } from "../documents/pagination";
import { Button } from "../ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { VisitorAvatar } from "./visitor-avatar";
import VisitorChart from "./visitor-chart";
import VisitorClicks from "./visitor-clicks";
import VisitorCustomFields from "./visitor-custom-fields";
import VisitorUserAgent from "./visitor-useragent";
import VisitorVideoChart from "./visitor-video-chart";

export default function VisitorsTable({
  primaryVersion,
  isVideo = false,
  documentId,
  dataroomId,
  viewScope = "all",
  title = "All visitors",
  emptyMessage = "No views yet. Try sharing a link.",
  hideWhenEmpty = false,
}: {
  primaryVersion: DocumentVersion;
  isVideo?: boolean;
  /**
   * Explicit document id. Defaults to router.query.id when omitted. Pass this
   * on the dataroom-scoped document page where router.query.id is the dataroom
   * id, not the document id.
   */
  documentId?: string;
  /**
   * Scope the visits to a single data room. Required for `viewScope` to take
   * effect. Passed on the dataroom-scoped document page.
   */
  dataroomId?: string;
  /**
   * `dataroom` → only this room's visits; `other` → only the document's
   * direct-link visits; `all` → every visit (default). Only `dataroom`/`other`
   * require `dataroomId`.
   */
  viewScope?: "all" | "dataroom" | "other";
  /** Heading shown above the table. */
  title?: string;
  /** Message rendered when there are no visits to show. */
  emptyMessage?: string;
  /**
   * When true, the whole section is hidden (renders nothing) while loading or
   * when there are no visits. Used for the optional "other visits" section.
   */
  hideWhenEmpty?: boolean;
}) {
  const teamInfo = useTeam();
  const teamId = teamInfo?.currentTeam?.id;
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  const { views, mutate: mutateViews } = useDocumentVisits(
    currentPage,
    pageSize,
    documentId,
    dataroomId && viewScope !== "all"
      ? { dataroomId, scope: viewScope }
      : undefined,
  );

  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handlePageSizeChange = (newSize: number) => {
    setPageSize(newSize);
    setCurrentPage(1);
  };

  const handleArchiveView = async (
    viewId: string,
    targetId: string,
    isArchived: boolean,
  ) => {
    setIsLoading(true);

    const response = await fetch(
      `/api/teams/${teamId}/views/${viewId}/archive`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          isArchived: !isArchived,
        }),
      },
    );

    if (!response.ok) {
      toast.error("Failed to archive view");
      return;
    }

    // mutate the views on the current page
    mutateViews();
    // mutate the stats (covers both the plain and dataroom-scoped stats keys)
    const statsKeyPrefix = `/api/teams/${teamId}/documents/${encodeURIComponent(
      targetId,
    )}/stats`;
    mutate(
      (key) => typeof key === "string" && key.startsWith(statsKeyPrefix),
      undefined,
      { revalidate: true },
    );

    toast.success(
      !isArchived
        ? "View successfully archived"
        : "View successfully unarchived",
    );
    setIsLoading(false);
  };

  const hasNoViews = !!views && views.viewsWithDuration.length === 0;

  // Optional sections (e.g. "other visits from document link") hide themselves
  // entirely while loading or when empty, so no empty header is shown.
  if (hideWhenEmpty && (!views || hasNoViews)) {
    return null;
  }

  return (
    <div className="w-full">
      <div className="mb-2 flex items-center gap-2 md:mb-4">
        <h2>{title}</h2>
        {views && views.totalViews > 0 && (
          <Badge variant="outline" className="text-muted-foreground">
            {views.totalViews}
          </Badge>
        )}
      </div>
      <div className="overflow-x-auto rounded-md border">
        <Table className="min-w-[700px]">
          <TableHeader>
            <TableRow className="*:whitespace-nowrap *:font-medium hover:bg-transparent">
              <TableHead>Name</TableHead>
              <TableHead>View Duration</TableHead>
              <TableHead>View Completion</TableHead>
              <TableHead>Last Viewed</TableHead>
              <TableHead className="text-center sm:text-right"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {views?.viewsWithDuration.length === 0 && (
              <TableRow>
                <TableCell colSpan={5}>
                  <div className="flex h-40 w-full items-center justify-center">
                    <p>{emptyMessage}</p>
                  </div>
                </TableCell>
              </TableRow>
            )}
            {views?.viewsWithDuration ? (
              views.viewsWithDuration.map((view) => {
                if (view.isArchived) {
                  return (
                    <TableRow
                      key={view.id}
                      className="group/row opacity-50 grayscale"
                    >
                      {/* Name */}
                      <TableCell>
                        <div className="flex items-center overflow-visible sm:space-x-3">
                          <VisitorAvatar
                            viewerEmail={view.viewerEmail}
                            isArchived
                          />
                          <div className="min-w-0 flex-1">
                            <div className="focus:outline-none">
                              <p className="flex items-center gap-x-2 overflow-visible text-sm font-medium text-gray-800 dark:text-gray-200">
                                {view.viewerEmail ? (
                                  <>{view.viewerName || view.viewerEmail}</>
                                ) : (
                                  "Anonymous"
                                )}
                              </p>
                              {view.viewerName && view.viewerEmail && (
                                <p className="text-xs text-muted-foreground/60">
                                  {view.viewerEmail}
                                </p>
                              )}
                              <p className="text-xs text-muted-foreground/60 sm:text-sm">
                                {view.link && view.link.name
                                  ? view.link.name
                                  : view.linkId}
                              </p>
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      {/* Duration */}
                      <TableCell className="">
                        <div className="text-sm text-muted-foreground">
                          {durationFormat(view.totalDuration)}
                        </div>
                      </TableCell>
                      {/* Completion */}
                      <TableCell className="flex justify-start">
                        <div className="text-sm text-muted-foreground">
                          <Gauge
                            value={view.completionRate}
                            size={"small"}
                            showValue={true}
                          />
                        </div>
                      </TableCell>
                      {/* Last Viewed */}
                      <TableCell className="text-sm text-muted-foreground">
                        <TimestampTooltip
                          timestamp={view.viewedAt}
                          side="right"
                          rows={["local", "utc", "unix"]}
                        >
                          <time
                            className="select-none"
                            dateTime={new Date(view.viewedAt).toISOString()}
                          >
                            {timeAgo(view.viewedAt)}
                          </time>
                        </TimestampTooltip>
                      </TableCell>

                      {/* Actions */}
                      <TableCell className="text-center sm:text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              className="h-8 w-8 p-0 group-hover/row:ring-1 group-hover/row:ring-gray-200 group-hover/row:dark:ring-gray-700"
                              onClick={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                              }}
                            >
                              <span className="sr-only">Open menu</span>
                              <MoreHorizontalIcon className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuLabel>Actions</DropdownMenuLabel>

                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-destructive focus:bg-destructive focus:text-destructive-foreground"
                              onClick={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                handleArchiveView(
                                  view.id,
                                  view.documentId ?? "",
                                  view.isArchived,
                                );
                              }}
                              disabled={isLoading}
                            >
                              <ArchiveRestoreIcon className="mr-2 h-4 w-4" />
                              Restore
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                }
                return (
                  <Collapsible key={view.id} asChild>
                    <>
                      <CollapsibleTrigger asChild>
                        <TableRow
                          key={view.id}
                          className="group/row cursor-pointer [&[data-state=open]_.chevron]:rotate-180"
                        >
                          {/* Name */}
                          <TableCell>
                            <div className="flex items-center overflow-visible sm:space-x-3">
                              <VisitorAvatar viewerEmail={view.viewerEmail} />
                              <div className="min-w-0 flex-1">
                                <div className="focus:outline-none">
                                  <p className="flex items-center gap-x-2 overflow-visible text-sm font-medium text-gray-800 dark:text-gray-200">
                                    {view.viewerEmail ? (
                                      <>
                                        {view.viewerName || view.viewerEmail}{" "}
                                        {view.verified && (
                                          <BadgeTooltip
                                            content="Verified visitor"
                                            key={`verified-${view.id}`}
                                          >
                                            <BadgeCheckIcon className="h-4 w-4 text-emerald-500 hover:text-emerald-600" />
                                          </BadgeTooltip>
                                        )}
                                        {view.internal && (
                                          <BadgeTooltip
                                            content="Internal visitor"
                                            key={`internal-${view.id}`}
                                          >
                                            <BadgeInfoIcon className="h-4 w-4 text-blue-500 hover:text-blue-600" />
                                          </BadgeTooltip>
                                        )}
                                        {view.agreementResponse && (
                                          <BadgeTooltip
                                            content={`Agreed to ${view.agreementResponse.agreement.name}`}
                                            key={`agreement-${view.id}`}
                                          >
                                            <FileBadgeIcon className="h-4 w-4 text-emerald-500 hover:text-emerald-600" />
                                          </BadgeTooltip>
                                        )}
                                        {view.downloadedAt && (
                                          <BadgeTooltip
                                            content={`Downloaded ${timeAgo(view.downloadedAt)}`}
                                            key={`download-${view.id}`}
                                          >
                                            <DownloadCloudIcon className="h-4 w-4 text-cyan-500 hover:text-cyan-600" />
                                          </BadgeTooltip>
                                        )}
                                        {view.dataroomId && (
                                          <BadgeTooltip
                                            content={`Dataroom Visitor`}
                                            key={`dataroom-${view.id}`}
                                          >
                                            <ServerIcon className="h-4 w-4 text-[#fb7a00] hover:text-[#fb7a00]/90" />
                                          </BadgeTooltip>
                                        )}
                                        {view.feedbackResponse && (
                                          <BadgeTooltip
                                            content={`${view.feedbackResponse.data.question}: ${view.feedbackResponse.data.answer}`}
                                            key={`feedback-${view.id}`}
                                          >
                                            {view.feedbackResponse.data
                                              .answer === "yes" ? (
                                              <ThumbsUpIcon className="h-4 w-4 text-gray-500 hover:text-gray-600" />
                                            ) : (
                                              <ThumbsDownIcon className="h-4 w-4 text-gray-500 hover:text-gray-600" />
                                            )}
                                          </BadgeTooltip>
                                        )}
                                      </>
                                    ) : (
                                      "Anonymous"
                                    )}
                                  </p>
                                  {view.viewerName && view.viewerEmail && (
                                    <p className="text-xs text-muted-foreground/60">
                                      {view.viewerEmail}
                                    </p>
                                  )}
                                  <p className="text-xs text-muted-foreground/60 sm:text-sm">
                                    {view.link && view.link.name
                                      ? view.link.name
                                      : view.linkId}
                                  </p>
                                </div>
                              </div>
                            </div>
                          </TableCell>
                          {/* Duration */}
                          <TableCell className="">
                            <div className="flex items-center space-x-1 text-sm text-muted-foreground">
                              <span>{durationFormat(view.totalDuration)}</span>
                              <ChevronDown className="chevron h-4 w-4 shrink-0 transition-transform duration-200" />
                            </div>
                          </TableCell>
                          {/* Completion */}
                          <TableCell className="flex justify-start">
                            <div className="text-sm text-muted-foreground">
                              <Gauge
                                value={view.completionRate}
                                size={"small"}
                                showValue={true}
                              />
                            </div>
                          </TableCell>
                          {/* Last Viewed */}
                          <TableCell className="text-sm text-muted-foreground">
                            <TimestampTooltip
                              timestamp={view.viewedAt}
                              side="right"
                              rows={["local", "utc", "unix"]}
                            >
                              <time
                                className="select-none"
                                dateTime={new Date(view.viewedAt).toISOString()}
                              >
                                {timeAgo(view.viewedAt)}
                              </time>
                            </TimestampTooltip>
                          </TableCell>

                          {/* Actions */}
                          <TableCell className="text-center sm:text-right">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  className="h-8 w-8 p-0 group-hover/row:ring-1 group-hover/row:ring-gray-200 group-hover/row:dark:ring-gray-700"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    e.preventDefault();
                                  }}
                                >
                                  <span className="sr-only">Open menu</span>
                                  <MoreHorizontalIcon className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuLabel>Actions</DropdownMenuLabel>

                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="text-destructive focus:bg-destructive focus:text-destructive-foreground"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    e.preventDefault();
                                    handleArchiveView(
                                      view.id,
                                      view.documentId ?? "",
                                      view.isArchived,
                                    );
                                  }}
                                  disabled={isLoading}
                                >
                                  <ArchiveIcon className="mr-2 h-4 w-4" />
                                  Archive
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      </CollapsibleTrigger>

                      <CollapsibleContent asChild>
                        <>
                          <TableRow className="hover:bg-transparent">
                            <TableCell colSpan={5}>
                              <VisitorCustomFields
                                viewId={view.id}
                                teamId={view.teamId!}
                                documentId={view.documentId!}
                              />
                              <VisitorUserAgent
                                viewId={view.id}
                                documentId={view.documentId ?? undefined}
                              />

                              <div className="pb-0.5 pl-0.5 md:pb-1 md:pl-1">
                                <div className="flex items-center gap-x-1 px-1">
                                  <FileDigitIcon className="size-4" /> Document
                                  Version {view.versionNumber}
                                </div>
                              </div>

                              {isVideo ? (
                                <VisitorVideoChart
                                  documentId={view.documentId!}
                                  viewId={view.id}
                                  teamId={view.teamId ?? teamId}
                                />
                              ) : (
                                <VisitorChart
                                  documentId={view.documentId!}
                                  viewId={view.id}
                                  totalPages={view.versionNumPages}
                                  versionNumber={view.versionNumber}
                                  downloadType={view.downloadType}
                                  downloadMetadata={
                                    view.downloadMetadata as any
                                  }
                                />
                              )}
                              {primaryVersion.type === "pdf" ||
                              primaryVersion.type === "link" ? (
                                <VisitorClicks
                                  teamId={view.teamId!}
                                  documentId={view.documentId!}
                                  viewId={view.id}
                                />
                              ) : null}
                            </TableCell>
                          </TableRow>
                        </>
                      </CollapsibleContent>
                    </>
                  </Collapsible>
                );
              })
            ) : (
              <TableRow>
                <TableCell className="min-w-[100px]">
                  <Skeleton className="h-6 w-full" />
                </TableCell>
                <TableCell className="min-w-[450px]">
                  <Skeleton className="h-6 w-full" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-6 w-24" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-6 w-24" />
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <Pagination
        itemName="visits"
        currentPage={currentPage}
        pageSize={pageSize}
        totalItems={views?.totalViews || 0}
        totalPages={
          views?.totalViews ? Math.ceil(views.totalViews / pageSize) : 0
        }
        onPageChange={setCurrentPage}
        onPageSizeChange={handlePageSizeChange}
        totalShownItems={
          views?.totalViews
            ? Math.min(
                pageSize,
                views.totalViews - (currentPage - 1) * pageSize,
              )
            : 0
        }
      />
    </div>
  );
}
