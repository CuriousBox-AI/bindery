import { NextApiRequest, NextApiResponse } from "next";

import { authOptions } from "@/pages/api/auth/[...nextauth]";
import { getServerSession } from "next-auth/next";

import { presignGetUrl } from "@/lib/files/presign";
import { cancelJob } from "@/lib/jobs";
import { jobStore } from "@/lib/redis-job-store";
import { CustomUser } from "@/lib/types";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const session = await getServerSession(req, res, authOptions);
  if (!session) {
    return res.status(401).end("Unauthorized");
  }

  const { teamId, exportId } = req.query as {
    teamId: string;
    exportId: string;
  };
  const userId = (session.user as CustomUser).id;

  if (req.method === "GET") {
    try {
      // Get export job details
      const exportJob = await jobStore.getJob(exportId);

      if (
        !exportJob ||
        exportJob.teamId !== teamId ||
        exportJob.userId !== userId
      ) {
        return res.status(404).json({ error: "Export job not found" });
      }

      // Check if client wants to download the CSV
      const { download } = req.query;
      if (
        download === "true" &&
        exportJob.status === "COMPLETED" &&
        exportJob.result
      ) {
        // Legacy rows stored an absolute URL; new ones store a storage key.
        const url = exportJob.result.startsWith("http")
          ? exportJob.result
          : await presignGetUrl(exportJob.result, { expiresIn: 5 * 60 * 1000 });
        return res.redirect(302, url);
      }

      // Return job status
      return res.status(200).json({
        id: exportJob.id,
        type: exportJob.type,
        status: exportJob.status,
        resourceId: exportJob.resourceId,
        resourceName: exportJob.resourceName,
        groupId: exportJob.groupId,
        error: exportJob.error,
        createdAt: exportJob.createdAt,
        updatedAt: exportJob.updatedAt,
        completedAt: exportJob.completedAt,
        isReady: exportJob.status === "COMPLETED" && !!exportJob.result,
      });
    } catch (error) {
      console.error("Error fetching export job:", error);
      return res.status(500).json({ error: "Failed to fetch export job" });
    }
  }

  if (req.method === "PATCH") {
    try {
      // Get the job first to verify ownership
      const exportJob = await jobStore.getJob(exportId);

      if (
        !exportJob ||
        exportJob.teamId !== teamId ||
        exportJob.userId !== userId
      ) {
        return res.status(404).json({ error: "Export job not found" });
      }

      // Check if job can be cancelled
      if (!["PENDING", "PROCESSING"].includes(exportJob.status)) {
        return res.status(400).json({ 
          error: "Export job cannot be cancelled in current state" 
        });
      }

      // Drop the queued job if it hasn't started yet
      if (exportJob.queueJobRef) {
        try {
          await cancelJob(exportJob.queueJobRef);
        } catch (error) {
          console.error("Failed to cancel export job:", error);
          // Continue with local cancellation
        }
      }

      // Update job status to cancelled
      const updatedJob = await jobStore.updateJob(exportId, { 
        status: "FAILED",
        error: "Export cancelled by user"
      });

      return res.status(200).json({
        message: "Export job cancelled successfully",
        job: updatedJob
      });
    } catch (error) {
      console.error("Error cancelling export job:", error);
      return res.status(500).json({ error: "Failed to cancel export job" });
    }
  }

  if (req.method === "DELETE") {
    try {
      // Get the job first to verify ownership
      const exportJob = await jobStore.getJob(exportId);

      if (
        !exportJob ||
        exportJob.teamId !== teamId ||
        exportJob.userId !== userId
      ) {
        return res.status(404).json({ error: "Export job not found" });
      }

      // Delete export job
      await jobStore.deleteJob(exportId);

      return res
        .status(200)
        .json({ message: "Export job deleted successfully" });
    } catch (error) {
      console.error("Error deleting export job:", error);
      return res.status(500).json({ error: "Failed to delete export job" });
    }
  }

  res.setHeader("Allow", ["GET", "PATCH", "DELETE"]);
  return res.status(405).end(`Method ${req.method} Not Allowed`);
}
