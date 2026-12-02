import { NextApiRequest, NextApiResponse } from "next";

import { waitUntil } from "@/lib/utils/background";

import { withTeamApi } from "@/lib/api/auth/with-session-team";
import { assertDocumentAccess } from "@/lib/api/rbac/entitlements";
import { isDataroomScopedRole } from "@/lib/api/rbac/permissions";
import { onDataroomDocumentsAttached } from "@/lib/dataroom/apply-default-permissions";
import { errorhandler } from "@/lib/errorHandler";
import prisma from "@/lib/prisma";
import { scheduleDataroomChangeNotification } from "@/lib/jobs/dataroom-notifications";
import { log, serializeFileSize } from "@/lib/utils";
import { sortItemsByIndexAndName } from "@/lib/utils/sort-items-by-index-name";

// GET /api/teams/:teamId/datarooms/:id/documents
const getHandler = withTeamApi(
  async ({ req, res }) => {
    const { id: dataroomId } = req.query as { id: string };

    try {
      const documents = await prisma.dataroomDocument.findMany({
        where: {
          dataroomId: dataroomId,
          folderId: null,
        },
        orderBy: [
          { orderIndex: "asc" },
          {
            document: {
              name: "asc",
            },
          },
        ],
        select: {
          id: true,
          dataroomId: true,
          folderId: true,
          orderIndex: true,
          hierarchicalIndex: true,
          createdAt: true,
          updatedAt: true,
          document: {
            select: {
              id: true,
              name: true,
              type: true,
              versions: {
                select: { id: true, hasPages: true },
              },
              _count: {
                select: {
                  views: { where: { dataroomId } },
                  versions: true,
                },
              },
            },
          },
        },
      });

      const sortedDocuments = sortItemsByIndexAndName(documents);

      return res.status(200).json(sortedDocuments);
    } catch (error) {
      console.error("Request error", error);
      return res
        .status(500)
        .json({ error: "Error fetching documents from dataroom" });
    }
  },
  { requiredPermissions: ["datarooms.read"], dataroomParam: "id" },
);

// POST /api/teams/:teamId/datarooms/:id/documents
const postHandler = withTeamApi(
  async ({ req, res, teamId, userId, role, allowedDataroomIds }) => {
    const { id: dataroomId } = req.query as { id: string };

    // Assuming data is an object with `name` and `description` properties
    const { documentId, folderPathName } = req.body as {
      documentId: string;
      folderPathName?: string;
    };

    try {
      // For dataroom-scoped members, the document being attached must either be
      // owned by them (a fresh upload) or already live in one of their assigned
      // rooms — otherwise an arbitrary team document could be pulled into the
      // room and viewed.
      if (isDataroomScopedRole(role)) {
        const document = await prisma.document.findFirst({
          where: { id: documentId, teamId },
          select: { ownerId: true },
        });
        if (!document) {
          return res.status(404).json({ error: "Document not found" });
        }
        const ownsDocument = document.ownerId === userId;
        const hasRoomAccess =
          ownsDocument ||
          (await assertDocumentAccess({
            role,
            userId,
            teamId,
            documentId,
            allowedIds: allowedDataroomIds,
          }));
        if (!hasRoomAccess) {
          return res
            .status(403)
            .json({ error: "You cannot add this document to a data room." });
        }
      }

      const dataroom = await prisma.dataroom.findUnique({
        where: { id: dataroomId, teamId },
        select: { id: true },
      });
      if (!dataroom) {
        return res.status(404).json({ error: "Data room not found" });
      }

      const folder = await prisma.dataroomFolder.findUnique({
        where: {
          dataroomId_path: {
            dataroomId,
            path: "/" + folderPathName,
          },
        },
        select: {
          id: true,
        },
      });

      const dataroomDocument = await prisma.dataroomDocument.create({
        data: {
          documentId,
          dataroomId,
          folderId: folder?.id,
        },
        include: {
          document: {
            include: {
              versions: {
                where: { isPrimary: true },
                take: 1,
              },
            },
          },
          dataroom: {
            select: {
              teamId: true,
              name: true,
              enableChangeNotifications: true,
              links: {
                select: { id: true },
                orderBy: { createdAt: "desc" },
                take: 1,
              },
            },
          },
        },
      });

      await onDataroomDocumentsAttached({
        dataroomId,
        dataroomDocuments: [
          {
            id: dataroomDocument.id,
            folderId: dataroomDocument.folderId,
          },
        ],
        schedule: waitUntil,
      });

      // Check if the team has the dataroom change notification enabled
      if (dataroomDocument.dataroom.enableChangeNotifications) {
        waitUntil(
          scheduleDataroomChangeNotification({
            dataroomId,
            dataroomDocumentId: dataroomDocument.id,
            senderUserId: userId,
            teamId,
          }),
        );
      }

      return res.status(201).json(serializeFileSize(dataroomDocument));
    } catch (error) {
      log({
        message: `Failed to create dataroom document. \n\n*teamId*: _${teamId}_, \n\n*dataroomId*: ${dataroomId} \n\n ${error}`,
        type: "error",
      });
      errorhandler(error, res);
    }
  },
  { requiredPermissions: ["documents.write"], dataroomParam: "id" },
);

export default async function handle(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method === "GET") {
    return getHandler(req, res);
  } else if (req.method === "POST") {
    return postHandler(req, res);
  } else {
    res.setHeader("Allow", ["GET", "POST"]);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }
}
