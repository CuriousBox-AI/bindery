"use client";

import { Dispatch, SetStateAction, useEffect, useMemo, useState } from "react";

import { useTeam } from "@/context/team-context";
import { ItemType } from "@prisma/client";
import { ChevronRightIcon, FileIcon, FolderIcon } from "lucide-react";
import { toast } from "sonner";
import useSWR, { mutate } from "swr";

import {
  DataroomFolderWithDocuments,
  useDataroomFoldersTree,
} from "@/lib/swr/use-dataroom";
import { LinkWithViews } from "@/lib/types";
import { cn, fetcher } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import LinkSheet, { DEFAULT_LINK_TYPE } from ".";

/**
 * Per-item access for a dataroom link, keyed by DataroomDocument / DataroomFolder id.
 * This is the payload format accepted by the permission-groups API.
 */
export type ItemPermission = Record<
  string,
  { view: boolean; download: boolean; itemType: ItemType }
>;

type TreeNode = {
  id: string;
  name: string;
  itemType: ItemType;
  children: TreeNode[];
};

type AccessControl = {
  itemId: string;
  itemType: ItemType;
  canView: boolean;
  canDownload: boolean;
};

/** Turn the flat folder list returned by the folders API into a tree. */
function buildTree(entries: any[] | undefined): TreeNode[] {
  if (!entries) return [];

  const rootDocs: TreeNode[] = [];
  const folders = new Map<string, TreeNode & { parentId: string | null }>();

  for (const entry of entries) {
    if (entry.document) {
      // Root-level dataroom document
      rootDocs.push({
        id: entry.id,
        name: entry.document.name,
        itemType: ItemType.DATAROOM_DOCUMENT,
        children: [],
      });
      continue;
    }
    const folder = entry as DataroomFolderWithDocuments;
    folders.set(folder.id, {
      id: folder.id,
      name: folder.name,
      itemType: ItemType.DATAROOM_FOLDER,
      parentId: folder.parentId ?? null,
      children: (folder.documents ?? []).map((doc) => ({
        id: doc.id,
        name: doc.document.name,
        itemType: ItemType.DATAROOM_DOCUMENT,
        children: [],
      })),
    });
  }

  const rootFolders: TreeNode[] = [];
  for (const folder of Array.from(folders.values())) {
    const parent = folder.parentId ? folders.get(folder.parentId) : undefined;
    if (parent) {
      // Folders first, then documents
      const firstDoc = parent.children.findIndex(
        (c) => c.itemType === ItemType.DATAROOM_DOCUMENT,
      );
      if (firstDoc === -1) parent.children.push(folder);
      else parent.children.splice(firstDoc, 0, folder);
    } else {
      rootFolders.push(folder);
    }
  }

  return [...rootFolders, ...rootDocs];
}

function collectIds(node: TreeNode, out: TreeNode[] = []): TreeNode[] {
  out.push(node);
  node.children.forEach((child) => collectIds(child, out));
  return out;
}

function TreeRow({
  node,
  depth,
  permissions,
  onChange,
}: {
  node: TreeNode;
  depth: number;
  permissions: ItemPermission;
  onChange: (node: TreeNode, field: "view" | "download", value: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(depth === 0);
  const current = permissions[node.id] ?? {
    view: false,
    download: false,
    itemType: node.itemType,
  };
  const isFolder = node.itemType === ItemType.DATAROOM_FOLDER;

  return (
    <>
      <div
        className="grid grid-cols-[1fr_64px_80px] items-center gap-2 border-b py-2 text-sm"
        style={{ paddingLeft: depth * 16 }}
      >
        <button
          type="button"
          className="flex min-w-0 items-center gap-1.5 text-left"
          onClick={() => isFolder && setExpanded((e) => !e)}
        >
          {isFolder ? (
            <ChevronRightIcon
              className={cn(
                "h-4 w-4 shrink-0 transition-transform",
                expanded && "rotate-90",
                node.children.length === 0 && "opacity-0",
              )}
            />
          ) : (
            <span className="w-4 shrink-0" />
          )}
          {isFolder ? (
            <FolderIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
          ) : (
            <FileIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
          )}
          <span className="truncate">{node.name}</span>
        </button>
        <div className="flex justify-center">
          <Checkbox
            checked={current.view}
            onCheckedChange={(v) => onChange(node, "view", v === true)}
            aria-label={`Allow viewing ${node.name}`}
          />
        </div>
        <div className="flex justify-center">
          <Checkbox
            checked={current.download}
            onCheckedChange={(v) => onChange(node, "download", v === true)}
            aria-label={`Allow downloading ${node.name}`}
          />
        </div>
      </div>
      {isFolder &&
        expanded &&
        node.children.map((child) => (
          <TreeRow
            key={child.id}
            node={child}
            depth={depth + 1}
            permissions={permissions}
            onChange={onChange}
          />
        ))}
    </>
  );
}

/**
 * Lets the owner choose which folders and documents of a dataroom a single
 * link can see and download. A link without a permission group sees everything.
 */
export function LinkFileAccessDialog({
  open,
  setOpen,
  dataroomId,
  link,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  dataroomId: string;
  link: { id: string; permissionGroupId?: string | null };
}) {
  const teamId = useTeam()?.currentTeam?.id;
  const { folders, loading } = useDataroomFoldersTree({
    dataroomId,
    include_documents: true,
  });
  const tree = useMemo(() => buildTree(folders as any[]), [folders]);
  const allNodes = useMemo(
    () => tree.flatMap((node) => collectIds(node)),
    [tree],
  );

  const { data: groupData } = useSWR<{
    permissionGroup: { accessControls: AccessControl[] };
  }>(
    open && teamId && link.permissionGroupId
      ? `/api/teams/${teamId}/datarooms/${dataroomId}/permission-groups/${link.permissionGroupId}`
      : null,
    fetcher,
  );

  const [permissions, setPermissions] = useState<ItemPermission>({});
  const [saving, setSaving] = useState(false);

  // Initialise state: existing access controls, or "everything visible".
  useEffect(() => {
    if (!open || allNodes.length === 0) return;
    if (link.permissionGroupId && !groupData) return;

    const next: ItemPermission = {};
    if (groupData) {
      const byId = new Map(
        groupData.permissionGroup.accessControls.map((ac) => [ac.itemId, ac]),
      );
      for (const node of allNodes) {
        const ac = byId.get(node.id);
        next[node.id] = {
          view: ac?.canView ?? false,
          download: ac?.canDownload ?? false,
          itemType: node.itemType,
        };
      }
    } else {
      for (const node of allNodes) {
        next[node.id] = { view: true, download: false, itemType: node.itemType };
      }
    }
    setPermissions(next);
  }, [open, allNodes, groupData, link.permissionGroupId]);

  const handleChange = (
    node: TreeNode,
    field: "view" | "download",
    value: boolean,
  ) => {
    setPermissions((prev) => {
      const next = { ...prev };
      // Changing a folder applies the same choice to everything inside it.
      for (const item of collectIds(node)) {
        const cur = next[item.id] ?? {
          view: false,
          download: false,
          itemType: item.itemType,
        };
        const updated = { ...cur, [field]: value };
        // Download implies view; removing view removes download.
        if (field === "download" && value) updated.view = true;
        if (field === "view" && !value) updated.download = false;
        next[item.id] = updated;
      }
      return next;
    });
  };

  const setAll = (view: boolean) => {
    const next: ItemPermission = {};
    for (const node of allNodes) {
      next[node.id] = {
        view,
        download: view ? (permissions[node.id]?.download ?? false) : false,
        itemType: node.itemType,
      };
    }
    setPermissions(next);
  };

  const handleSave = async () => {
    if (!teamId) return;
    setSaving(true);
    try {
      const base = `/api/teams/${teamId}/datarooms/${dataroomId}/permission-groups`;
      const res = link.permissionGroupId
        ? await fetch(`${base}/${link.permissionGroupId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ permissions }),
          })
        : await fetch(base, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ permissions, linkId: link.id }),
          });
      if (!res.ok) throw new Error(await res.text());

      await Promise.all([
        mutate(`/api/teams/${teamId}/datarooms/${dataroomId}/links`),
        link.permissionGroupId &&
          mutate(`${base}/${link.permissionGroupId}`),
      ]);
      toast.success("File access updated");
      setOpen(false);
    } catch (error) {
      console.error(error);
      toast.error("Could not save file access");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>File access</DialogTitle>
          <DialogDescription>
            Choose which folders and documents visitors of this link can view
            and download.
          </DialogDescription>
        </DialogHeader>

        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setAll(true)}>
            Show all
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAll(false)}>
            Hide all
          </Button>
        </div>

        <div className="max-h-[50vh] overflow-y-auto">
          <div className="sticky top-0 grid grid-cols-[1fr_64px_80px] gap-2 border-b bg-background py-2 text-xs font-medium text-muted-foreground">
            <span>Name</span>
            <span className="text-center">View</span>
            <span className="text-center">Download</span>
          </div>
          {loading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Loading…
            </p>
          ) : tree.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              This dataroom is empty.
            </p>
          ) : (
            tree.map((node) => (
              <TreeRow
                key={node.id}
                node={node}
                depth={0}
                permissions={permissions}
                onChange={handleChange}
              />
            ))
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving} disabled={loading}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Link sheet for dataroom links. Link settings are edited in the regular
 * LinkSheet; `initialView="files"` opens the file-access dialog for an
 * existing link instead.
 */
export function DataroomLinkSheet({
  isOpen,
  setIsOpen,
  linkType,
  currentLink,
  existingLinks,
  linkTargetId,
  initialView,
}: {
  isOpen: boolean;
  setIsOpen: Dispatch<SetStateAction<boolean>> | ((open: boolean) => void);
  linkType: string;
  currentLink?: DEFAULT_LINK_TYPE;
  existingLinks?: LinkWithViews[];
  linkTargetId?: string | null;
  initialView?: "files";
}) {
  if (initialView === "files" && currentLink?.id && linkTargetId) {
    return (
      <LinkFileAccessDialog
        open={isOpen}
        setOpen={(open) => (setIsOpen as (open: boolean) => void)(open)}
        dataroomId={linkTargetId}
        link={{
          id: currentLink.id,
          permissionGroupId: currentLink.permissionGroupId,
        }}
      />
    );
  }

  return (
    <LinkSheet
      isOpen={isOpen}
      setIsOpen={setIsOpen as Dispatch<SetStateAction<boolean>>}
      linkType={linkType as any}
      currentLink={currentLink}
      existingLinks={existingLinks}
      linkTargetId={linkTargetId}
    />
  );
}
