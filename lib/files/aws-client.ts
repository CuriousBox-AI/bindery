import { S3Client } from "@aws-sdk/client-s3";

import {
  type StorageConfig,
  getStorageConfig,
  getTeamStorageConfigById,
  s3CompatibilityOptions,
} from "@/lib/storage/config";

export function createS3Client(config: StorageConfig = getStorageConfig()) {
  return new S3Client({
    ...s3CompatibilityOptions,
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

let sharedClient: S3Client | null = null;

export const getS3Client = () => {
  if (!sharedClient) sharedClient = createS3Client();
  return sharedClient;
};

export const getS3ClientForTeam = async (_teamId: string) => getS3Client();

/** Gets both the S3 client and storage config for a team in a single call. */
export const getTeamS3ClientAndConfig = async (teamId: string) => {
  const config = await getTeamStorageConfigById(teamId);
  return { client: getS3Client(), config };
};
