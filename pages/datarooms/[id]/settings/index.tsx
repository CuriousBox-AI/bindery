import { useState } from "react";

import { useTeam } from "@/context/team-context";
import { Check, CircleHelpIcon, Copy } from "lucide-react";
import { toast } from "sonner";
import { mutate } from "swr";

import { useSelfMembership } from "@/lib/hooks/use-self-membership";
import { useDataroom } from "@/lib/swr/use-dataroom";

import DataroomTagSection from "@/components/datarooms/settings/dataroom-tag-section";
import DuplicateDataroom from "@/components/datarooms/settings/duplicate-dataroom";
import AppLayout from "@/components/layouts/app";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { BadgeTooltip } from "@/components/ui/tooltip";

export default function Settings() {
  const { dataroom } = useDataroom();
  const teamInfo = useTeam();
  const teamId = teamInfo?.currentTeam?.id;
  const { isDataroomMember } = useSelfMembership();
  const [isCopied, setIsCopied] = useState(false);

  if (!dataroom) {
    return <div>Loading...</div>;
  }

  return (
    <AppLayout>
      <main className="relative mx-2 mb-10 mt-4 space-y-8 overflow-hidden px-1 sm:mx-3 md:mx-5 md:mt-5 lg:mx-7 lg:mt-8 xl:mx-10">
        <div className="space-y-1">
          <h3 className="text-2xl font-semibold tracking-tight text-foreground">
            Data Room Settings
          </h3>
          <p className="flex flex-row items-center gap-2 text-sm text-muted-foreground">
            Configure your data room settings.
            <BadgeTooltip
              content="Learn about data room configuration options."
              key="settings"
            >
              <CircleHelpIcon className="h-4 w-4 shrink-0 text-muted-foreground hover:text-foreground" />
            </BadgeTooltip>
          </p>
        </div>

        <div className="grid gap-6">
          <Form
            title="Dataroom Name"
            description="This is the public name of your data room visible to all viewers."
            inputAttrs={{
              name: "name",
              placeholder: "My Dataroom",
              maxLength: 156,
            }}
            defaultValue={dataroom.name}
            helpText="Max 156 characters"
            handleSubmit={(updateData) =>
              fetch(`/api/teams/${teamId}/datarooms/${dataroom.id}`, {
                method: "PATCH",
                headers: {
                  "Content-Type": "application/json",
                },
                body: JSON.stringify(updateData),
              }).then(async (res) => {
                if (res.status === 200) {
                  await Promise.all([
                    mutate(`/api/teams/${teamId}/datarooms`),
                    mutate(`/api/teams/${teamId}/datarooms?simple=true`),
                    mutate(`/api/teams/${teamId}/datarooms/${dataroom.id}`),
                  ]);
                  toast.success("Successfully updated dataroom name!");
                } else {
                  const { error } = await res.json();
                  toast.error(error.message);
                }
              })
            }
          />
          <Form
            title="Internal Name"
            description="A private name only visible to you. Useful for distinguishing multiple data rooms with the same public name."
            inputAttrs={{
              name: "internalName",
              placeholder: "e.g., Series A - Sequoia, Buyer Group A",
              maxLength: 156,
            }}
            defaultValue={dataroom.internalName ?? ""}
            helpText="Max 156 characters. Leave empty to remove."
            handleSubmit={(updateData) =>
              fetch(`/api/teams/${teamId}/datarooms/${dataroom.id}`, {
                method: "PATCH",
                headers: {
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  internalName: updateData.internalName || null,
                }),
              }).then(async (res) => {
                if (res.status === 200) {
                  await Promise.all([
                    mutate(`/api/teams/${teamId}/datarooms`),
                    mutate(`/api/teams/${teamId}/datarooms/${dataroom.id}`),
                  ]);
                  toast.success("Successfully updated internal name!");
                } else {
                  const { error } = await res.json();
                  toast.error(error.message);
                }
              })
            }
          />
          <Form
            title="Show Last Updated"
            description="Display the last updated date on your dataroom banner."
            inputAttrs={{
              name: "showLastUpdated",
              type: "checkbox",
              placeholder: "Show last updated date",
            }}
            defaultValue={String(dataroom.showLastUpdated ?? true)}
            helpText="When enabled, visitors will see when the dataroom was last updated."
            handleSubmit={(updateData) =>
              fetch(`/api/teams/${teamId}/datarooms/${dataroom.id}`, {
                method: "PATCH",
                headers: {
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  showLastUpdated: updateData.showLastUpdated === "true",
                }),
              }).then(async (res) => {
                if (res.status === 200) {
                  await Promise.all([
                    mutate(`/api/teams/${teamId}/datarooms`),
                    mutate(`/api/teams/${teamId}/datarooms?simple=true`),
                    mutate(`/api/teams/${teamId}/datarooms/${dataroom.id}`),
                  ]);
                  toast.success("Successfully updated display settings!");
                } else {
                  const { error } = await res.json();
                  toast.error(error.message);
                }
              })
            }
          />
          <DataroomTagSection
            dataroomId={dataroom.id}
            teamId={teamId!}
            initialTags={dataroom.tags}
          />

          {!isDataroomMember && (
            <DuplicateDataroom dataroomId={dataroom.id} teamId={teamId} />
          )}
          <Card className="bg-transparent">
            <CardHeader>
              <CardTitle>Dataroom ID</CardTitle>
              <CardDescription>Unique ID of your dataroom.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center space-x-2">
                <div className="relative w-full max-w-md">
                  <Input
                    value={dataroom.id}
                    className="pr-10 font-mono"
                    readOnly
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                    onClick={() => {
                      navigator.clipboard.writeText(dataroom.id);
                      toast.success("Dataroom ID copied to clipboard");
                      setIsCopied(true);
                      setTimeout(() => setIsCopied(false), 2000);
                    }}
                  >
                    {isCopied ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </div>
            </CardContent>
            <CardFooter className="flex items-center justify-between rounded-b-lg border-t bg-muted px-6 py-6">
              <p className="text-sm text-muted-foreground transition-colors">
                Used to identify your dataroom in URLs and webhooks.
              </p>
            </CardFooter>
          </Card>
        </div>
      </main>
    </AppLayout>
  );
}
