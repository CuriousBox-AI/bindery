import { useState } from "react";

import { useTeam } from "@/context/team-context";
import { formatDistanceToNow } from "date-fns";
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  HashIcon,
  SendIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import { toast } from "sonner";
import useSWR from "swr";

import {
  SLACK_EVENTS,
  SLACK_EVENT_LABELS,
  type SlackEvent,
} from "@/lib/slack/events";
import { fetcher } from "@/lib/utils";

import AppLayout from "@/components/layouts/app";
import { SettingsHeader } from "@/components/settings/settings-header";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

type SlackWebhook = {
  id: string;
  name: string;
  maskedUrl: string;
  events: SlackEvent[];
  enabled: boolean;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
  createdAt: string;
};

async function api(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return res.status === 204 ? null : res.json();
}

export default function SlackSettings() {
  const teamInfo = useTeam();
  const teamId = teamInfo?.currentTeam?.id;
  const endpoint = teamId ? `/api/teams/${teamId}/slack` : null;
  const { data, error, isLoading, mutate } = useSWR<SlackWebhook[]>(
    endpoint,
    fetcher,
  );
  const [adding, setAdding] = useState(false);

  return (
    <AppLayout>
      <main className="relative mx-2 mb-10 mt-4 space-y-8 overflow-hidden px-1 sm:mx-3 md:mx-5 md:mt-5 lg:mx-7 lg:mt-8 xl:mx-10">
        <SettingsHeader />

        <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <h3 className="text-lg font-semibold tracking-tight text-foreground">
              Slack
            </h3>
            <p className="text-sm text-muted-foreground">
              Post notifications to Slack channels. Each member still chooses
              their own email notifications under Notifications.
            </p>
          </div>
          {!adding && data && !error ? (
            <Button onClick={() => setAdding(true)}>Add Slack channel</Button>
          ) : null}
        </div>

        <SetupGuide defaultOpen={!!data && data.length === 0} />

        {adding && endpoint ? (
          <AddChannelForm
            endpoint={endpoint}
            onDone={() => {
              setAdding(false);
              mutate();
            }}
          />
        ) : null}

        {isLoading ? (
          <div className="h-24 w-full animate-pulse rounded-lg bg-muted" />
        ) : error ? (
          <p className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
            {error.status === 403
              ? "Only team admins and managers can manage Slack."
              : "Failed to load Slack channels."}
          </p>
        ) : data && data.length > 0 ? (
          <div className="space-y-3">
            {data.map((webhook) => (
              <ChannelCard
                key={webhook.id}
                webhook={webhook}
                endpoint={`${endpoint}/${webhook.id}`}
                onChange={() => mutate()}
              />
            ))}
          </div>
        ) : !adding ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-12 text-center">
            <HashIcon className="h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-medium">No Slack channels yet</p>
            <p className="text-sm text-muted-foreground">
              Follow the steps above, then add the webhook URL here.
            </p>
          </div>
        ) : null}
      </main>
    </AppLayout>
  );
}

function SetupGuide({ defaultOpen }: { defaultOpen: boolean }) {
  return (
    <details
      className="group rounded-lg border bg-muted/30 px-4 py-3 text-sm"
      open={defaultOpen || undefined}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between font-medium">
        How to get a Slack webhook URL (about 2 minutes)
        <ChevronDownIcon className="h-4 w-4 transition-transform group-open:rotate-180" />
      </summary>
      <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-muted-foreground">
        <li>
          Open{" "}
          <a
            href="https://api.slack.com/apps?new_app=1"
            target="_blank"
            rel="noopener noreferrer"
            className="text-foreground underline underline-offset-2"
          >
            api.slack.com/apps
          </a>{" "}
          and choose <b>Create New App → From scratch</b>. Name it
          &quot;Bindery&quot; and pick your workspace.
        </li>
        <li>
          In the app, open <b>Incoming Webhooks</b> and turn it on.
        </li>
        <li>
          Click <b>Add New Webhook to Workspace</b>, choose the channel, and
          allow it.
        </li>
        <li>
          Copy the webhook URL (it starts with{" "}
          <code className="rounded bg-muted px-1">
            https://hooks.slack.com/services/
          </code>
          ) and add it here. Repeat step 3 for each extra channel.
        </li>
      </ol>
      <p className="mt-3 text-xs text-muted-foreground">
        Bindery only sends messages to Slack; nothing in Slack needs to reach
        your server. Treat the URL like a password: anyone with it can post to
        that channel.
      </p>
    </details>
  );
}

function EventPicker({
  value,
  onChange,
}: {
  value: SlackEvent[];
  onChange: (events: SlackEvent[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-2">
      {SLACK_EVENTS.map((event) => (
        <label
          key={event}
          className="flex cursor-pointer items-center gap-2 text-sm"
        >
          <Checkbox
            checked={value.includes(event)}
            onCheckedChange={(checked) =>
              onChange(
                checked
                  ? [...value, event]
                  : value.filter((e) => e !== event),
              )
            }
          />
          {SLACK_EVENT_LABELS[event]}
        </label>
      ))}
    </div>
  );
}

function AddChannelForm({
  endpoint,
  onDone,
}: {
  endpoint: string;
  onDone: () => void;
}) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<SlackEvent[]>([...SLACK_EVENTS]);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await api(endpoint, "POST", { name, url, events });
      try {
        await api(`${endpoint}/${created.id}/test`, "POST");
        toast.success("Connected. A test message was posted to Slack.");
      } catch (error) {
        toast.error(`Saved, but the test message failed: ${(error as Error).message}`);
      }
      onDone();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-lg border p-4 sm:p-5"
    >
      <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
        <div className="space-y-1.5">
          <Label htmlFor="slack-name">Name</Label>
          <Input
            id="slack-name"
            placeholder="#deal-room"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="slack-url">Webhook URL</Label>
          <Input
            id="slack-url"
            placeholder="https://hooks.slack.com/services/T…/B…/…"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            required
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label>Post when</Label>
        <EventPicker value={events} onChange={setEvents} />
      </div>
      <div className="flex gap-2">
        <Button type="submit" loading={saving} disabled={!name || !url}>
          Save and send test
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function ChannelCard({
  webhook,
  endpoint,
  onChange,
}: {
  webhook: SlackWebhook;
  endpoint: string;
  onChange: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [newUrl, setNewUrl] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
      onChange();
    }
  };

  const update = (body: Record<string, unknown>, message: string) =>
    run("update", async () => {
      await api(endpoint, "PATCH", body);
      toast.success(message);
    });

  const failing =
    webhook.lastErrorAt &&
    (!webhook.lastSuccessAt ||
      new Date(webhook.lastErrorAt) > new Date(webhook.lastSuccessAt));

  return (
    <div className="space-y-3 rounded-lg border p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className="flex items-center gap-1.5 font-medium">
            <HashIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{webhook.name.replace(/^#/, "")}</span>
          </p>
          <p className="truncate font-mono text-xs text-muted-foreground">
            {webhook.maskedUrl}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {webhook.enabled ? "On" : "Off"}
          </span>
          <Switch
            checked={webhook.enabled}
            disabled={busy !== null}
            onCheckedChange={(enabled) =>
              update({ enabled }, enabled ? "Slack channel on" : "Slack channel paused")
            }
          />
        </div>
      </div>

      <EventPicker
        value={webhook.events}
        onChange={(events) => update({ events }, "Saved")}
      />

      {failing ? (
        <p className="flex items-start gap-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">
          <TriangleAlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Last delivery failed{" "}
            {formatDistanceToNow(new Date(webhook.lastErrorAt!), {
              addSuffix: true,
            })}
            : {webhook.lastError}
          </span>
        </p>
      ) : webhook.lastSuccessAt ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <CheckCircle2Icon className="h-3.5 w-3.5 text-green-600" />
          Last message delivered{" "}
          {formatDistanceToNow(new Date(webhook.lastSuccessAt), {
            addSuffix: true,
          })}
        </p>
      ) : null}

      {newUrl !== null ? (
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            run("url", async () => {
              await api(endpoint, "PATCH", { url: newUrl });
              setNewUrl(null);
              toast.success("Webhook URL replaced");
            });
          }}
        >
          <Input
            autoFocus
            placeholder="New https://hooks.slack.com/services/… URL"
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={busy === "url"}>
              Save
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setNewUrl(null)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      <div className="flex flex-wrap gap-2 border-t pt-3">
        <Button
          size="sm"
          variant="outline"
          loading={busy === "test"}
          disabled={busy !== null}
          onClick={() =>
            run("test", async () => {
              await api(`${endpoint}/test`, "POST");
              toast.success("Test message posted to Slack");
            })
          }
        >
          <SendIcon className="mr-1.5 h-3.5 w-3.5" />
          Send test message
        </Button>
        {newUrl === null ? (
          <Button
            size="sm"
            variant="outline"
            disabled={busy !== null}
            onClick={() => setNewUrl("")}
          >
            Replace URL
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          className="text-red-600 hover:text-red-700"
          loading={busy === "delete"}
          disabled={busy !== null}
          onClick={() => {
            if (!confirm(`Remove ${webhook.name} from Bindery?`)) return;
            run("delete", async () => {
              await api(endpoint, "DELETE");
              toast.success("Slack channel removed");
            });
          }}
        >
          <Trash2Icon className="mr-1.5 h-3.5 w-3.5" />
          Remove
        </Button>
      </div>
    </div>
  );
}
