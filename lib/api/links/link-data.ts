import {
  ItemType,
  LinkAudienceType,
  LinkType,
  PermissionGroupAccessControls,
  Prisma,
  ViewerGroupAccessControls,
} from "@prisma/client";

import prisma from "@/lib/prisma";
import { sortItemsByIndexAndName } from "@/lib/utils/sort-items-by-index-name";

// ============================================================================
// Types
// ============================================================================

type LinkFetchStatus = "ok" | "not_found" | "archived" | "deleted" | "expired";

/** Metadata used for the public link page (title, social preview, favicon). */
export type ResolvedPublicLinkMeta = {
  enableCustomMetatag: boolean;
  metaTitle: string | null;
  metaDescription: string | null;
  metaImage: string | null;
  metaFavicon: string;
};

export type LinkFetchResult =
  | {
      status: "ok";
      linkType: LinkType;
      link: any;
      publicMeta: ResolvedPublicLinkMeta;
      /** Server-only resolved flag for dataroom visitor views (not serialized onto link). */
      dataroomIndexEnabledForViewer?: boolean;
    }
  | {
      status: Exclude<LinkFetchStatus, "ok">;
    };

// Common select object for link queries
const linkSelect = {
  id: true,
  expiresAt: true,
  emailProtected: true,
  emailAuthenticated: true,
  allowDownload: true,
  enableFeedback: true,
  enableScreenshotProtection: true,
  password: true,
  isArchived: true,
  deletedAt: true,
  enableIndexFile: true,
  enableCustomMetatag: true,
  metaTitle: true,
  metaDescription: true,
  metaImage: true,
  metaFavicon: true,
  welcomeMessage: true,
  enableQuestion: true,
  linkType: true,
  feedback: {
    select: {
      id: true,
      data: true,
    },
  },
  enableAgreement: true,
  agreement: true,
  showBanner: true,
  enableWatermark: true,
  watermarkConfig: true,
  groupId: true,
  permissionGroupId: true,
  audienceType: true,
  dataroomId: true,
  teamId: true,
  team: {
    select: {
      globalBlockList: true,
    },
  },
  customFields: {
    select: {
      id: true,
      type: true,
      identifier: true,
      label: true,
      placeholder: true,
      required: true,
      disabled: true,
      orderIndex: true,
    },
    orderBy: {
      orderIndex: "asc" as const,
    },
  },
} satisfies Prisma.LinkSelect;

// Type for the link record returned by the common select query
type LinkRecord = Prisma.LinkGetPayload<{ select: typeof linkSelect }>;

// ============================================================================
// Internal Helpers
// ============================================================================

// Helper function to get all parent folder IDs for given folder IDs
async function getAllParentFolderIds(
  folderIds: string[],
  dataroomId: string,
): Promise<string[]> {
  if (folderIds.length === 0) return [];

  const allRequiredFolderIds = new Set(folderIds);

  // Get all folders in the dataroom to build the hierarchy
  const allFolders = await prisma.dataroomFolder.findMany({
    where: { dataroomId },
    select: { id: true, parentId: true },
  });

  // Use Map for O(1) parent lookup: folderId -> parentId
  // This is more efficient than Set because we need key-value relationship for traversal
  const folderMap = new Map(
    allFolders.map((folder) => [folder.id, folder.parentId]),
  );

  // For each accessible folder, traverse up to find all parent folders
  for (const folderId of folderIds) {
    let currentId: string | null = folderId;
    while (currentId) {
      allRequiredFolderIds.add(currentId);
      currentId = folderMap.get(currentId) || null;
    }
  }

  return Array.from(allRequiredFolderIds);
}

// ============================================================================
// Data Fetchers (used by both API routes and getStaticProps)
// ============================================================================

export async function fetchDataroomLinkData({
  linkId,
  dataroomId,
  teamId,
  groupId,
  permissionGroupId,
}: {
  linkId: string;
  dataroomId: string | null;
  teamId: string;
  groupId?: string;
  permissionGroupId?: string;
}) {
  let groupPermissions:
    | ViewerGroupAccessControls[]
    | PermissionGroupAccessControls[] = [];
  let documentIds: string[] = [];
  let folderIds: string[] = [];
  let allRequiredFolderIds: string[] = [];

  const effectiveGroupId = groupId || permissionGroupId;

  if (effectiveGroupId) {
    // Check if this is a ViewerGroup (legacy) or PermissionGroup
    // First try to find ViewerGroup permissions (for backwards compatibility)
    if (groupId) {
      // This is a ViewerGroup (legacy behavior)
      groupPermissions = await prisma.viewerGroupAccessControls.findMany({
        where: {
          groupId: groupId,
          OR: [{ canView: true }, { canDownload: true }],
        },
      });
    } else if (permissionGroupId) {
      // This is a PermissionGroup (new behavior)
      groupPermissions = await prisma.permissionGroupAccessControls.findMany({
        where: {
          groupId: permissionGroupId,
          OR: [{ canView: true }, { canDownload: true }],
        },
      });
    }

    documentIds = groupPermissions
      .filter(
        (permission) => permission.itemType === ItemType.DATAROOM_DOCUMENT,
      )
      .map((permission) => permission.itemId);
    folderIds = groupPermissions
      .filter((permission) => permission.itemType === ItemType.DATAROOM_FOLDER)
      .map((permission) => permission.itemId);

    // Include parent folders if we have group permissions and they're actually being applied
    // This ensures that if a group has access to a subfolder, all parent folders
    // are also included to maintain proper hierarchy (even without explicit permissions)
    allRequiredFolderIds = folderIds;
    if (dataroomId && folderIds.length > 0) {
      allRequiredFolderIds = await getAllParentFolderIds(folderIds, dataroomId);
    }
  }

  const linkData = await prisma.link.findUnique({
    where: { id: linkId, teamId },
    select: {
      dataroom: {
        select: {
          id: true,
          name: true,
          description: true,
          teamId: true,
          allowBulkDownload: true,
          showLastUpdated: true,
          introductionEnabled: true,
          introductionContent: true,
          createdAt: true,
          documents: {
            where:
              groupPermissions.length > 0 || effectiveGroupId
                ? { id: { in: documentIds } }
                : undefined,
            select: {
              id: true,
              folderId: true,
              updatedAt: true,
              orderIndex: true,
              hierarchicalIndex: true,
              document: {
                select: {
                  id: true,
                  name: true,
                  downloadOnly: true,
                  versions: {
                    where: { isPrimary: true },
                    select: {
                      id: true,
                      versionNumber: true,
                      type: true,
                      hasPages: true,
                      file: true,
                      isVertical: true,
                      updatedAt: true,
                    },
                    take: 1,
                  },
                },
              },
            },
            orderBy: [
              { orderIndex: "asc" },
              {
                document: { name: "asc" },
              },
            ],
          },
          folders: {
            where:
              groupPermissions.length > 0 || effectiveGroupId
                ? { id: { in: allRequiredFolderIds } }
                : undefined,
            select: {
              id: true,
              name: true,
              path: true,
              parentId: true,
              dataroomId: true,
              orderIndex: true,
              hierarchicalIndex: true,
              icon: true,
              color: true,
              createdAt: true,
              updatedAt: true,
            },
            orderBy: [{ orderIndex: "asc" }, { name: "asc" }],
          },
        },
      },
      group: {
        select: {
          accessControls: true,
        },
      },
      permissionGroup: {
        select: {
          accessControls: true,
        },
      },
    },
  });

  if (!linkData?.dataroom || linkData.dataroom.teamId !== teamId) {
    throw new Error("Dataroom not found");
  }

  // Sort documents by index or name
  linkData.dataroom.documents = sortItemsByIndexAndName(
    linkData.dataroom.documents,
  );


  // Extract access controls from either ViewerGroup or PermissionGroup
  const accessControls =
    linkData.group?.accessControls ||
    linkData.permissionGroup?.accessControls ||
    [];

  return { linkData, accessControls };
}

export async function fetchDataroomDocumentLinkData({
  linkId,
  teamId,
  dataroomDocumentId,
  groupId,
  permissionGroupId,
}: {
  linkId: string;
  teamId: string;
  dataroomDocumentId: string;
  groupId?: string;
  permissionGroupId?: string;
}) {
  let groupPermissions:
    | ViewerGroupAccessControls[]
    | PermissionGroupAccessControls[] = [];

  const effectiveGroupId = groupId || permissionGroupId;

  if (effectiveGroupId) {
    let hasAccess = false;

    if (groupId) {
      // This is a ViewerGroup (legacy behavior)
      groupPermissions = await prisma.viewerGroupAccessControls.findMany({
        where: {
          groupId: groupId,
          itemId: dataroomDocumentId,
          itemType: ItemType.DATAROOM_DOCUMENT,
          OR: [{ canView: true }, { canDownload: true }],
        },
      });
      hasAccess = groupPermissions.length > 0;
    } else if (permissionGroupId) {
      // This is a PermissionGroup (new behavior)
      groupPermissions = await prisma.permissionGroupAccessControls.findMany({
        where: {
          groupId: permissionGroupId,
          itemId: dataroomDocumentId,
          itemType: ItemType.DATAROOM_DOCUMENT,
          OR: [{ canView: true }, { canDownload: true }],
        },
      });
      hasAccess = groupPermissions.length > 0;
    }

    if (!hasAccess) {
      throw new Error("Document not found in group");
    }
  }

  const linkData = await prisma.link.findUnique({
    where: { id: linkId, teamId, linkType: "DATAROOM_LINK", deletedAt: null },
    select: {
      dataroom: {
        select: {
          id: true,
          name: true,
          description: true,
          teamId: true,
          allowBulkDownload: true,
          showLastUpdated: true,
          documents: {
            where: { id: dataroomDocumentId },
            select: {
              id: true,
              updatedAt: true,
              orderIndex: true,
              hierarchicalIndex: true,
              document: {
                select: {
                  id: true,
                  name: true,
                  downloadOnly: true,
                  versions: {
                    where: { isPrimary: true },
                    select: {
                      id: true,
                      versionNumber: true,
                      type: true,
                      hasPages: true,
                      file: true,
                      isVertical: true,
                    },
                    take: 1,
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!linkData?.dataroom || linkData.dataroom.teamId !== teamId) {
    throw new Error("Dataroom not found");
  }


  return { linkData };
}

export async function fetchDocumentLinkData({
  linkId,
  teamId,
}: {
  linkId: string;
  teamId: string;
}) {
  const linkData = await prisma.link.findUnique({
    where: { id: linkId, teamId, deletedAt: null },
    select: {
      document: {
        select: {
          id: true,
          name: true,
          downloadOnly: true,
          teamId: true,
          ownerId: true,
          versions: {
            where: { isPrimary: true },
            select: {
              id: true,
              versionNumber: true,
              type: true,
              hasPages: true,
              file: true,
              isVertical: true,
            },
            take: 1,
          },
        },
      },
    },
  });

  if (!linkData?.document || linkData.document.teamId !== teamId) {
    throw new Error("Document not found");
  }

  return { linkData };
}

// ============================================================================
// Unified Link Data Fetcher for getStaticProps
// ============================================================================

function defaultLinkTitle(name?: string | null) {
  return name ? `${name} | Shared with Bindery` : "Shared link | Bindery";
}

/**
 * Core function to process link data after fetching the link record.
 * Handles DOCUMENT_LINK and DATAROOM_LINK.
 */
async function processLinkData(
  link: LinkRecord,
  options: { dataroomDocumentId?: string } = {},
): Promise<LinkFetchResult> {
  const { dataroomDocumentId } = options;
  const linkType = link.linkType;

  if (
    !link.teamId ||
    (linkType !== "DOCUMENT_LINK" && linkType !== "DATAROOM_LINK")
  ) {
    return { status: "not_found" };
  }

  let linkData: any;

  if (linkType === "DOCUMENT_LINK") {
    try {
      const data = await fetchDocumentLinkData({
        linkId: link.id,
        teamId: link.teamId,
      });
      linkData = data.linkData;
    } catch {
      return { status: "not_found" };
    }
  } else if (dataroomDocumentId) {
    // Fetching specific document within dataroom
    try {
      const data = await fetchDataroomDocumentLinkData({
        linkId: link.id,
        teamId: link.teamId,
        dataroomDocumentId: dataroomDocumentId,
        permissionGroupId: link.permissionGroupId || undefined,
        ...(link.audienceType === LinkAudienceType.GROUP &&
          link.groupId && {
            groupId: link.groupId,
          }),
      });
      linkData = data.linkData;
    } catch {
      return { status: "not_found" };
    }
  } else {
    // Fetching full dataroom
    try {
      const data = await fetchDataroomLinkData({
        linkId: link.id,
        dataroomId: link.dataroomId,
        teamId: link.teamId,
        permissionGroupId: link.permissionGroupId || undefined,
        ...(link.audienceType === LinkAudienceType.GROUP &&
          link.groupId && {
            groupId: link.groupId,
          }),
      });
      linkData = data.linkData;
      linkData.accessControls = data.accessControls;
    } catch {
      return { status: "not_found" };
    }
  }

  const sanitizedAgreement =
    link.enableAgreement && link.agreement
      ? {
          id: link.agreement.id,
          name: link.agreement.name,
          content: link.agreement.content,
          contentType: link.agreement.contentType,
          requireName: link.agreement.requireName,
        }
      : null;

  // Sanitize document - keep fields needed by getStaticProps
  const sanitizedDocument = linkData?.document
    ? {
        id: linkData.document.id,
        name: linkData.document.name,
        teamId: linkData.document.teamId,
        downloadOnly: linkData.document.downloadOnly,
        versions: linkData.document.versions,
      }
    : undefined;

  // Sanitize link for return - remove sensitive/internal data
  const sanitizedLink = {
    ...link,
    // Remove team object (contains globalBlockList) but keep teamId
    team: undefined,
    deletedAt: undefined,
    document: undefined,
    dataroom: undefined,
    password: link.password ? "protected" : null,
    agreement: sanitizedAgreement,
  };

  const returnLink = {
    ...sanitizedLink,
    ...linkData,
    document: sanitizedDocument,
    // Keep dataroomId for DATAROOM_LINK types (needed for session verification and API calls)
    dataroomId:
      linkType === "DATAROOM_LINK"
        ? link.dataroomId || linkData?.dataroom?.id
        : undefined,
    dataroomDocument: linkData?.dataroom?.documents?.[0] || undefined,
  };

  const targetName =
    linkType === "DOCUMENT_LINK"
      ? linkData?.document?.name
      : (linkData?.dataroom?.documents?.[0]?.document?.name ??
        linkData?.dataroom?.name);

  const publicMeta: ResolvedPublicLinkMeta = link.enableCustomMetatag
    ? {
        enableCustomMetatag: true,
        metaTitle: link.metaTitle || defaultLinkTitle(targetName),
        metaDescription: link.metaDescription,
        metaImage: link.metaImage,
        metaFavicon: link.metaFavicon || "/favicon.svg",
      }
    : {
        enableCustomMetatag: false,
        metaTitle: defaultLinkTitle(targetName),
        metaDescription: null,
        metaImage: null,
        metaFavicon: "/favicon.svg",
      };

  return {
    status: "ok",
    linkType,
    // Serialize to convert Date objects to strings (required for Next.js getStaticProps)
    link: stripVersionStorageKeys(JSON.parse(JSON.stringify(returnLink))),
    publicMeta,
    ...(linkType === "DATAROOM_LINK" && { dataroomIndexEnabledForViewer: true }),
  };
}

/**
 * Remove raw storage keys (`file`, `originalFile`) from every document
 * version in the public link payload. These props are served before any
 * access checks (e.g. via /_next/data), and viewers receive signed file URLs
 * from the views APIs after authentication instead.
 */
function stripVersionStorageKeys(link: any) {
  const strip = (document: any) => {
    if (!Array.isArray(document?.versions)) return;
    document.versions = document.versions.map(
      ({ file: _file, originalFile: _originalFile, ...version }: any) =>
        version,
    );
  };

  strip(link?.document);
  strip(link?.dataroomDocument?.document);
  if (Array.isArray(link?.dataroom?.documents)) {
    for (const dataroomDocument of link.dataroom.documents) {
      strip(dataroomDocument?.document);
    }
  }
  return link;
}

/**
 * Fetch link data by linkId (for /view/[linkId] routes)
 */
export async function fetchLinkDataById({
  linkId,
  dataroomDocumentId,
}: {
  linkId: string;
  dataroomDocumentId?: string;
}): Promise<LinkFetchResult> {
  const link = await prisma.link.findUnique({
    where: { id: linkId },
    select: linkSelect,
  });

  if (!link) {
    return { status: "not_found" };
  }

  if (link.deletedAt) {
    return { status: "deleted" };
  }

  if (link.isArchived) {
    return { status: "archived" };
  }

  if (link.expiresAt && new Date(link.expiresAt) < new Date()) {
    return { status: "expired" };
  }

  return processLinkData(link, { dataroomDocumentId });
}
