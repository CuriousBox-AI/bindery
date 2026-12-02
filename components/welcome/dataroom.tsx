import { useRouter } from "next/router";

import { useState } from "react";

import { useTeam } from "@/context/team-context";
import { motion } from "motion/react";
import { toast } from "sonner";
import { mutate } from "swr";

import { STAGGER_CHILD_VARIANTS } from "@/lib/constants";

import { Button } from "../ui/button";
import { Input } from "../ui/input";

export default function Dataroom() {
  const router = useRouter();
  const teamId = useTeam()?.currentTeam?.id;
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!teamId) return;
    if (name.trim().length < 3) {
      toast.error("Please provide a dataroom name with at least 3 characters.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`/api/teams/${teamId}/datarooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      if (!response.ok) {
        const { message } = await response.json();
        toast.error(message || "Error creating dataroom. Please try again.");
        return;
      }
      const { dataroom } = await response.json();
      mutate(`/api/teams/${teamId}/datarooms`);
      router.push({
        pathname: "/welcome",
        query: { type: "dataroom-upload", dataroomId: dataroom.id },
      });
    } catch (error) {
      toast.error("Error creating dataroom. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div
      className="z-10 mx-5 flex flex-col items-center space-y-10 text-center sm:mx-auto"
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
        className="flex flex-col items-center space-y-10 text-center"
      >
        <p className="text-2xl font-bold tracking-tighter text-foreground">
          Bindery
        </p>
        <h1 className="font-display max-w-xl text-3xl font-semibold transition-colors sm:text-4xl">
          Name your data room
        </h1>
      </motion.div>
      <motion.form
        variants={STAGGER_CHILD_VARIANTS}
        onSubmit={handleSubmit}
        className="flex w-full max-w-sm flex-col gap-4"
      >
        <Input
          placeholder="ACME Acquisition"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
        <Button type="submit" className="w-full" loading={loading}>
          Create data room
        </Button>
      </motion.form>
    </motion.div>
  );
}
