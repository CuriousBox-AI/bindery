import { BarChart } from "@tremor/react";
import { motion } from "motion/react";

import { STAGGER_CHILD_VARIANTS } from "@/lib/constants";

import { timeFormatter } from "../charts/utils";

function formatTotalDuration(totalDuration: number | null | undefined): string {
  if (totalDuration == null) {
    return "0 minutes"; // Default value if total_duration is null
  } else if (totalDuration < 60000) {
    return "< 1 minute";
  } else {
    const minutes = Math.ceil(totalDuration / 60000);
    return `${minutes} minutes`;
  }
}

function sumDurationsAndFormat(
  pages: {
    pageNumber: number;
    duration: number;
  }[],
): string {
  const totalDuration = pages.reduce((sum, page) => sum + page.duration, 0);
  return formatTotalDuration(totalDuration);
}

/** Shown to a visitor after the last page: how long they spent per page. */
export default function ViewDurationSummary({
  viewedPages,
}: {
  linkId?: string;
  viewedPages: { pageNumber: number; duration: number }[];
  viewerEmail?: string;
}) {
  return (
    <motion.div
      className="flex h-full w-full flex-col items-center justify-center space-y-10 text-center"
      variants={{
        hidden: { opacity: 0, scale: 0.95 },
        show: {
          opacity: 1,
          scale: 1,
          transition: {
            staggerChildren: 0.2,
          },
        },
      }}
      initial="hidden"
      animate="show"
      exit="hidden"
      transition={{ duration: 0.3, type: "spring" }}
    >
      <motion.div
        variants={STAGGER_CHILD_VARIANTS}
        className="mx-5 h-fit w-full max-w-md overflow-hidden rounded-md bg-white py-6 sm:mx-0"
      >
        <div className="flex flex-col items-center justify-center space-y-3 px-4 py-6 pt-8 text-center sm:px-16">
          <div className="text-balance text-base text-muted-foreground">
            You spent {sumDurationsAndFormat(viewedPages)} on this document.
          </div>
          <BarChart
            className="h-40"
            data={viewedPages}
            index="pageNumber"
            categories={["duration"]}
            colors={["emerald"]}
            valueFormatter={(v) => timeFormatter(v)}
            showYAxis={false}
            showGridLines={true}
            showLegend={false}
          />
        </div>
      </motion.div>
    </motion.div>
  );
}
