import { z } from "zod";

import {
  SUPPORTED_DOCUMENT_MIME_TYPES,
  SUPPORTED_DOCUMENT_SIMPLE_TYPES,
} from "@/lib/constants";
import { isPublicHostnameLiteral } from "@/lib/utils/ssrf-protection";
import { getSupportedContentType } from "@/lib/utils/get-content-type";
import { sanitizePlainText } from "@/lib/utils/sanitize-html";

/**
 * Validates basic security aspects of paths and URLs
 * Prevents directory traversal, null byte injection, and double encoding attacks
 */
export const validatePathSecurity = (pathOrUrl: string): boolean => {
  // Prevent directory traversal attacks
  if (pathOrUrl.includes("../") || pathOrUrl.includes("..\\")) {
    return false;
  }

  // Prevent null byte attacks
  if (pathOrUrl.includes("\0")) {
    return false;
  }

  // Prevent double encoding attacks
  if (pathOrUrl.includes("%2E%2E") || pathOrUrl.includes("%2F%2F")) {
    return false;
  }

  return true;
};

/**
 * Validates URL for SSRF protection
 * Blocks internal/private IP ranges, localhost, and link-local addresses
 */
export const validateUrlSSRFProtection = (url: string): boolean => {
  try {
    const urlObj = new URL(url);
    if (urlObj.username || urlObj.password) {
      return false;
    }

    // Synchronous validation only catches literal hosts. Network fetchers must
    // resolve DNS and re-check redirect targets before connecting.
    return isPublicHostnameLiteral(urlObj.hostname);
  } catch {
    return false;
  }
};

/**
 * Comprehensive security validation for URLs
 * Combines path security and SSRF protection
 */
export const validateUrlSecurity = (url: string): boolean => {
  return validatePathSecurity(url) && validateUrlSSRFProtection(url);
};

// Object keys in the storage bucket: <teamId>/doc_<id>/<name>.<ext>
const STORAGE_PATH_PATTERN =
  /^[a-zA-Z0-9_-]+\/doc_[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+\.[a-zA-Z0-9]+$/;

/** Whether `path` is a storage key inside `teamId`'s own prefix. */
export const isTeamStoragePath = (path: string, teamId: string): boolean =>
  !!teamId &&
  STORAGE_PATH_PATTERN.test(path) &&
  path.startsWith(`${teamId}/`) &&
  validatePathSecurity(path);

// File path validation schema
export const filePathSchema = z
  .string()
  .min(1, "File path is required")
  .refine((path) => STORAGE_PATH_PATTERN.test(path), {
    message: "File path must be a file storage path",
  })
  .refine((path) => validatePathSecurity(path), {
    message: "File path contains invalid or malicious characters",
  });

// Document upload validation schema with comprehensive type and content validation
export const documentUploadSchema = z
  .object({
    name: z
      .string()
      .max(10000, "Document name too long")
      .transform((value) => sanitizePlainText(value))
      .pipe(
        z
          .string()
          .min(1, "Document name is required")
          .max(255, "Document name too long"),
      ),
    url: z.string().min(1, "URL is required"), // Use string for now, will validate based on type
    storageType: z
      .enum(["S3_PATH", "VERCEL_BLOB"], {
        errorMap: () => ({ message: "Invalid storage type" }),
      })
      .default("S3_PATH")
      .optional(),
    numPages: z.number().int().positive().optional(),
    type: z.enum(
      SUPPORTED_DOCUMENT_SIMPLE_TYPES as unknown as readonly [
        string,
        ...string[],
      ],
      {
        errorMap: () => ({
          message: `File type must be one of: ${SUPPORTED_DOCUMENT_SIMPLE_TYPES.join(", ")}`,
        }),
      },
    ),
    folderPathName: z.string().optional(),
    contentType: z
      .enum(
        SUPPORTED_DOCUMENT_MIME_TYPES as unknown as readonly [
          string,
          ...string[],
        ],
        {
          errorMap: () => ({ message: "Unsupported content type" }),
        },
      )
      .nullish(), // Make contentType optional for links
    createLink: z.boolean().optional(),
    fileSize: z.number().int().positive().optional(),
  })
  .refine(
    async (data) => {
      // For link type, validate URL format and security
      if (data.type === "link") {
        if (!data.url.startsWith("https://")) {
          return false;
        }
        try {
          new URL(data.url); // Validate URL format
          return validateUrlSecurity(data.url);
        } catch {
          return false;
        }
      }
      // For other types, use the file path validator
      return await filePathSchema.safeParseAsync(data.url).then((r) => r.success);
    },
    {
      message: "URL must be a valid HTTPS URL for link type, or a valid file path for other types",
      path: ["url"],
    },
  )
  .refine(
    (data) => {
      // Skip content type validation if it's not provided (links)
      if (!data.contentType) {
        return data.type === "link";
      }

      // For link type, content type is optional
      if (data.type === "link") {
        return true;
      }

      // Validate that content type matches the declared file type
      const expectedType = getSupportedContentType(data.contentType);

      return expectedType === data.type;
    },
    {
      message: "Content type does not match the declared file type",
      path: ["contentType"], // This will highlight the contentType field in errors
    },
  )
  .refine(
    async (data) => {
      // For link type, storage type is not required and URL validation is handled elsewhere
      if (data.type === "link") {
        return true;
      }

      // Uploaded files live in the S3-compatible bucket.
      return data.storageType === "S3_PATH" && STORAGE_PATH_PATTERN.test(data.url);
    },
    {
      message:
        "Storage type does not match the file path format",
      path: ["storageType"],
    },
  );

// Link URL update validation schema
export const linkUrlUpdateSchema = z
  .string()
  .url("Invalid URL format")
  .refine((url) => url.startsWith("https://"), {
    message: "Link URL must use HTTPS",
  })
  .refine(
    (url) => {
      // Security validation including SSRF protection
      return validateUrlSecurity(url);
    },
    {
      message: "URL contains invalid characters or targets internal resources",
    },
  );

// Webhook file URL validator - only allows trusted external sources for webhooks
export const webhookFileUrlSchema = z
  .string()
  .url("Invalid URL format")
  .refine(
    (url) => {
      // Must use HTTPS
      return url.startsWith("https://");
    },
    {
      message: "Webhook file URL must use HTTPS protocol",
    },
  )
  .refine(
    (url) => {
      // Comprehensive security validation including SSRF protection
      return validateUrlSecurity(url);
    },
    {
      message:
        "Webhook file URL contains invalid characters or targets internal resources",
    },
  );
