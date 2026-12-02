import {
  DefaultPermissionStrategy,
  ItemType,
  RootItemAccess,
} from "@prisma/client";

import { revalidateLinksForDataroom } from "@/lib/api/links/revalidate";
import {
  type PermissionEntryInput,
  applyDataroomPermissions,
} from "@/lib/dataroom/apply-permissions";
import type { AccessControlTable } from "@/lib/dataroom/permissions-sql";
import { resolveRootItemAccessFlags } from "@/lib/dataroom/root-item-access";
import prisma from "@/lib/prisma";

type DataroomDocumentRef = { id: string; folderId: string | null };

/**
 * Work out the access rows one group should get for a set of dataroom
 * documents under the given default strategy.
 *
 * - INHERIT_FROM_PARENT: a document in a folder copies the group's access to
 *   that folder (no row on the folder means the document stays hidden); a
 *   root-level document gets the dataroom's root-item default.
 * - HIDDEN_BY_DEFAULT: the documents are explicitly hidden.
 * - ASK_EVERY_TIME: nothing is written; the uploader picks access in the UI.
 */
function entriesForGroup({
  documents,
  strategy,
  rootItemAccess,
  folderAccess,
}: {
  documents: DataroomDocumentRef[];
  strategy: DefaultPermissionStrategy;
  rootItemAccess: RootItemAccess;
  folderAccess: Map<string, { canView: boolean; canDownload: boolean }>;
}): PermissionEntryInput[] {
  switch (strategy) {
    case DefaultPermissionStrategy.ASK_EVERY_TIME:
      return [];
    case DefaultPermissionStrategy.HIDDEN_BY_DEFAULT:
      return documents.map((doc) => ({
        itemId: doc.id,
        itemType: ItemType.DATAROOM_DOCUMENT,
        canView: false,
        canDownload: false,
      }));
    case DefaultPermissionStrategy.INHERIT_FROM_PARENT: {
      const rootFlags = resolveRootItemAccessFlags(rootItemAccess);
      const entries: PermissionEntryInput[] = [];
      for (const doc of documents) {
        const flags = doc.folderId ? folderAccess.get(doc.folderId) : rootFlags;
        if (!flags) continue;
        entries.push({
          itemId: doc.id,
          itemType: ItemType.DATAROOM_DOCUMENT,
          canView: flags.canView,
          canDownload: flags.canDownload,
        });
      }
      return entries;
    }
    default: {
      const _exhaustive: never = strategy;
      throw new Error(`Unhandled permission strategy: ${_exhaustive}`);
    }
  }
}

async function applyToGroups({
  table,
  dataroomId,
  documents,
  strategy,
  rootItemAccess,
}: {
  table: AccessControlTable;
  dataroomId: string;
  documents: DataroomDocumentRef[];
  strategy: DefaultPermissionStrategy;
  rootItemAccess: RootItemAccess;
}) {
  if (strategy === DefaultPermissionStrategy.ASK_EVERY_TIME) return;

  const folderIds = Array.from(
    new Set(documents.map((d) => d.folderId).filter((id): id is string => !!id)),
  );

  const groups =
    table === "ViewerGroupAccessControls"
      ? await prisma.viewerGroup.findMany({
          where: { dataroomId },
          select: {
            id: true,
            accessControls: {
              where: { itemId: { in: folderIds } },
              select: { itemId: true, canView: true, canDownload: true },
            },
          },
        })
      : await prisma.permissionGroup.findMany({
          where: { dataroomId },
          select: {
            id: true,
            accessControls: {
              where: { itemId: { in: folderIds } },
              select: { itemId: true, canView: true, canDownload: true },
            },
          },
        });

  for (const group of groups) {
    const folderAccess = new Map(
      group.accessControls.map((ac) => [
        ac.itemId,
        { canView: ac.canView, canDownload: ac.canDownload },
      ]),
    );
    const entries = entriesForGroup({
      documents,
      strategy,
      rootItemAccess,
      folderAccess,
    });
    if (entries.length === 0) continue;

    await applyDataroomPermissions({
      target: { table, resolveGroupId: async () => group.id },
      dataroomId,
      entries,
      mode: "delta",
    });
  }
}

/**
 * Apply default access for dataroom documents to every viewer group (group
 * strategy) and every per-link permission group (link strategy).
 */
export async function applyDataroomDocumentPermissionDefaults({
  dataroomId,
  dataroomDocuments,
  groupStrategy,
  groupRootItemAccess,
  linkStrategy,
  linkRootItemAccess,
}: {
  dataroomId: string;
  dataroomDocuments: DataroomDocumentRef[];
  groupStrategy: DefaultPermissionStrategy;
  groupRootItemAccess: RootItemAccess;
  linkStrategy: DefaultPermissionStrategy;
  linkRootItemAccess: RootItemAccess;
}) {
  if (dataroomDocuments.length === 0) return;

  await applyToGroups({
    table: "ViewerGroupAccessControls",
    dataroomId,
    documents: dataroomDocuments,
    strategy: groupStrategy,
    rootItemAccess: groupRootItemAccess,
  });
  await applyToGroups({
    table: "PermissionGroupAccessControls",
    dataroomId,
    documents: dataroomDocuments,
    strategy: linkStrategy,
    rootItemAccess: linkRootItemAccess,
  });
}

/**
 * Hook for routes that attach documents to a dataroom: applies the
 * dataroom's stored default strategies, then schedules revalidation of the
 * public link pages so visitors see the change.
 */
export async function onDataroomDocumentsAttached({
  dataroomId,
  dataroomDocuments,
  schedule,
}: {
  dataroomId: string;
  dataroomDocuments: DataroomDocumentRef[];
  schedule: (promise: Promise<unknown>) => void;
}) {
  const dataroom = await prisma.dataroom.findUnique({
    where: { id: dataroomId },
    select: {
      defaultPermissionStrategy: true,
      defaultGroupPermissionStrategy: true,
      defaultRootItemAccess: true,
      defaultGroupRootItemAccess: true,
    },
  });
  if (!dataroom) return;

  await applyDataroomDocumentPermissionDefaults({
    dataroomId,
    dataroomDocuments,
    groupStrategy: dataroom.defaultGroupPermissionStrategy,
    groupRootItemAccess: dataroom.defaultGroupRootItemAccess,
    linkStrategy: dataroom.defaultPermissionStrategy,
    linkRootItemAccess: dataroom.defaultRootItemAccess,
  });

  schedule(revalidateLinksForDataroom(dataroomId));
}
