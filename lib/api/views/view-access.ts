import prisma from "@/lib/prisma";

/**
 * Returns true when `viewId` is a view of the given document or dataroom and
 * that document/dataroom belongs to `teamId`. Analytics routes must call this
 * before reading per-view data, so a team member cannot read another team's
 * visitor analytics by guessing a view id.
 */
export async function isViewInTeam({
  viewId,
  teamId,
  documentId,
  dataroomId,
}: {
  viewId: string;
  teamId: string;
  documentId?: string;
  dataroomId?: string;
}): Promise<boolean> {
  if (!viewId || (!documentId && !dataroomId)) return false;

  const view = await prisma.view.findFirst({
    where: {
      id: viewId,
      ...(documentId
        ? { documentId, document: { teamId } }
        : { dataroomId, dataroom: { teamId } }),
    },
    select: { id: true },
  });

  return !!view;
}
