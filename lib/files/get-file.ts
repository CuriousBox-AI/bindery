import { DocumentStorageType } from "@prisma/client";
import { match } from "ts-pattern";

export type GetFileOptions = {
  type: DocumentStorageType;
  data: string;
  isDownload?: boolean;
  /** Signed URL lifetime in milliseconds (server-side S3 only, capped at 1 hour) */
  expiresIn?: number;
  /** Override the Content-Disposition returned for this single download. */
  responseContentDisposition?: string;
};

export const getFile = async ({
  type,
  data,
  expiresIn,
  responseContentDisposition,
}: GetFileOptions): Promise<string> => {
  const url = await match(type)
    // Legacy rows store an absolute URL.
    .with(DocumentStorageType.VERCEL_BLOB, () => data)
    .with(DocumentStorageType.S3_PATH, async () =>
      getFileFromS3(data, expiresIn, responseContentDisposition),
    )
    .exhaustive();

  return url;
};

const fetchPresignedUrl = async (
  endpoint: string,
  headers: Record<string, string>,
  key: string,
  expiresIn?: number,
  responseContentDisposition?: string,
): Promise<string> => {
  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      key,
      ...(expiresIn && { expiresIn }),
      ...(responseContentDisposition && { responseContentDisposition }),
    }),
  });

  if (!response.ok) {
    const contentType = response.headers.get("content-type");
    let errorMessage: string;

    if (contentType && contentType.includes("application/json")) {
      try {
        const error = await response.json();
        errorMessage =
          error.message || `Request failed with status ${response.status}`;
      } catch (parseError) {
        const textError = await response.text();
        errorMessage =
          textError || `Request failed with status ${response.status}`;
      }
    } else {
      const textError = await response.text();
      errorMessage =
        textError || `Request failed with status ${response.status}`;
    }

    throw new Error(errorMessage);
  }

  const { url } = (await response.json()) as { url: string };
  return url;
};

const getFileFromS3 = async (
  key: string,
  expiresIn?: number,
  responseContentDisposition?: string,
) => {
  if (typeof window === "undefined") {
    // Server: sign directly, without a round trip through the HTTP API.
    const { presignGetUrl } = await import("@/lib/files/presign");
    return presignGetUrl(key, { expiresIn, responseContentDisposition });
  }

  return fetchPresignedUrl(
    `/api/file/s3/get-presigned-get-url-proxy`,
    {
      "Content-Type": "application/json",
    },
    key,
    undefined,
    responseContentDisposition,
  );
};
