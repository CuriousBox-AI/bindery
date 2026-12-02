"use client";

import { useRouter } from "next/router";

import * as React from "react";

import { TeamContextType, initialState, useTeam } from "@/context/team-context";
import {
  CogIcon,
  ContactIcon,
  FolderIcon,
  HouseIcon,
  Loader,
  ServerIcon,
} from "lucide-react";

import { useSelfMembership } from "@/lib/hooks/use-self-membership";
import useDataroomsSimple from "@/lib/swr/use-datarooms-simple";

import { NavMain } from "@/components/sidebar/nav-main";
import { TeamSwitcher } from "@/components/sidebar/team-switcher";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
} from "@/components/ui/sidebar";

export function AppSidebarContent() {
  const router = useRouter();
  const { currentTeam, teams, setCurrentTeam, isLoading }: TeamContextType =
    useTeam() || initialState;

  // Dataroom-scoped members only ever see their assigned datarooms.
  const { isDataroomMember } = useSelfMembership();

  // Fetch datarooms for the current team (simple mode - no filters or extra data)
  // For scoped members the API already restricts this to their assigned rooms.
  const { datarooms } = useDataroomsSimple();

  // Prepare datarooms items for sidebar (limit to first 5, sorted by most recent)
  const dataroomItems =
    datarooms && datarooms.length > 0
      ? datarooms.slice(0, 5).map((dataroom) => ({
          title: dataroom.internalName || dataroom.name,
          url: `/datarooms/${dataroom.id}/documents`,
          current:
            router.pathname.includes("/datarooms/[id]") &&
            String(router.query.id) === String(dataroom.id),
        }))
      : undefined;

  const data = {
    navMain: [
      {
        title: "Dashboard",
        url: "/dashboard",
        icon: HouseIcon,
        current: router.pathname.includes("dashboard"),
      },
      {
        title: "All Documents",
        url: "/documents",
        icon: FolderIcon,
        current:
          router.pathname.includes("documents") &&
          !router.pathname.includes("datarooms"),
      },
      {
        title: "All Datarooms",
        url: "/datarooms",
        icon: ServerIcon,
        current: router.pathname === "/datarooms",
        isActive: router.pathname.includes("datarooms"),
        items: dataroomItems,
      },
      {
        title: "Visitors",
        url: "/visitors",
        icon: ContactIcon,
        current: router.pathname.includes("visitors"),
      },
      {
        title: "General Settings",
        url: "/settings/general",
        icon: CogIcon,
        isActive:
          router.pathname.includes("settings") &&
          !router.pathname.includes("datarooms") &&
          !router.pathname.includes("documents"),
        items: [
          {
            title: "General",
            url: "/settings/general",
            current: router.pathname.includes("settings/general"),
          },
          {
            title: "Team",
            url: "/settings/people",
            current: router.pathname.includes("settings/people"),
          },
          {
            title: "Notifications",
            url: "/settings/notifications",
            current: router.pathname.includes("settings/notifications"),
          },
          {
            title: "Webhooks",
            url: "/settings/webhooks",
            current: router.pathname.includes("settings/webhooks"),
          },
        ],
      },
    ],
  };

  let filteredNavMain = data.navMain;

  // Dataroom-scoped members get a single Datarooms section listing only their
  // assigned rooms. Dashboard, All Documents, Visitors and Settings are hidden — they have no access to those areas.
  if (isDataroomMember) {
    const scopedDataroomItems =
      datarooms && datarooms.length > 0
        ? datarooms.map((dataroom) => ({
            title: dataroom.internalName || dataroom.name,
            url: `/datarooms/${dataroom.id}/documents`,
            current:
              router.pathname.includes("/datarooms/[id]") &&
              String(router.query.id) === String(dataroom.id),
          }))
        : undefined;

    filteredNavMain = [
      {
        title: "Data Rooms",
        url: "/datarooms",
        icon: ServerIcon,
        current: router.pathname === "/datarooms",
        isActive: router.pathname.includes("datarooms"),
        items: scopedDataroomItems,
      },
    ] as typeof filteredNavMain;
  }

  return (
    <>
      <SidebarHeader className="gap-y-0 pt-0">
        {isLoading ? (
          <div className="flex items-center gap-2 text-sm">
            <Loader className="h-5 w-5 animate-spin" /> Loading teams...
          </div>
        ) : (
          <TeamSwitcher
            currentTeam={currentTeam}
            teams={teams}
            setCurrentTeam={setCurrentTeam}
          />
        )}
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={filteredNavMain} />
      </SidebarContent>
    </>
  );
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  return (
    <Sidebar
      className="bg-gray-50 dark:bg-black"
      sidebarClassName="bg-gray-50 dark:bg-black"
      side="left"
      variant="inset"
      collapsible="icon"
      {...props}
    >
      <AppSidebarContent />
    </Sidebar>
  );
}
