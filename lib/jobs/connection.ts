import IORedis from "ioredis";

/**
 * Redis connection for BullMQ. BullMQ needs `maxRetriesPerRequest: null`
 * (blocking commands), so it can't share the general-purpose client in
 * `lib/redis.ts`.
 */
const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";

const globalForJobs = globalThis as unknown as {
  __jobsRedis?: IORedis;
};

export function getJobsConnection(): IORedis {
  if (!globalForJobs.__jobsRedis) {
    globalForJobs.__jobsRedis = new IORedis(REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
  }
  return globalForJobs.__jobsRedis;
}

/** A fresh connection (BullMQ workers each need their own blocking client). */
export function createJobsConnection(): IORedis {
  return new IORedis(REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });
}
