import { GetStaticPropsContext } from "next";
import { useRouter } from "next/router";

import React, { useEffect, useState } from "react";

import Cookies from "js-cookie";
import { useSession } from "next-auth/react";
import z from "zod";

import { fetchLinkDataById } from "@/lib/api/links/link-data";
import { getFeatureFlags } from "@/lib/featureFlags";
import { useUrlPasscode } from "@/lib/hooks/use-url-passcode";
import {
  type ViewerI18nPageProps,
  buildViewerI18nPageProps,
} from "@/lib/i18n/viewer-page-props";
import { CustomUser, LinkWithDataroomDocument } from "@/lib/types";

import LoadingSpinner from "@/components/ui/loading-spinner";
import CustomMetaTag from "@/components/view/custom-metatag";
import DataroomDocumentView from "@/components/view/dataroom/dataroom-document-view";
import { ViewerI18nProvider } from "@/components/view/viewer-i18n-provider";
import { ViewerNotFound } from "@/components/view/viewer-not-found";

type DataroomDocumentLinkData = {
  linkType: "DATAROOM_LINK";
  link: LinkWithDataroomDocument;
};

type DataroomDocumentProps = Partial<ViewerI18nPageProps> & {
  linkData: DataroomDocumentLinkData;
  meta: {
    enableCustomMetatag: boolean;
    metaTitle: string | null;
    metaDescription: string | null;
    metaImage: string | null;
    metaFavicon: string;
    metaUrl: string;
  };
  showPoweredByBanner: boolean;
  showAccountCreationSlide: boolean;
  hideFooterOnAccessForm: boolean;
  textSelectionEnabled?: boolean;
  error?: boolean;
};

function DataroomDocumentViewPageInner({
  linkData,
  meta,
  showPoweredByBanner,
  showAccountCreationSlide,
  hideFooterOnAccessForm,
  textSelectionEnabled,
  error,
}: DataroomDocumentProps) {
  const router = useRouter();
  const { data: session, status } = useSession();
  const [storedToken, setStoredToken] = useState<string | undefined>(undefined);
  const [storedEmail, setStoredEmail] = useState<string | undefined>(undefined);
  const urlPasscode = useUrlPasscode();

  useEffect(() => {
    // Retrieve token from cookie on component mount
    const cookieToken = Cookies.get(`pm_drs_flag_${router.query.linkId}`);
    const storedEmail = window.localStorage.getItem("bindery.email");
    if (cookieToken) {
      setStoredToken(cookieToken);
      if (storedEmail) {
        setStoredEmail(storedEmail.toLowerCase());
      }
    }
  }, [router.query.linkId]);

  if (router.isFallback) {
    return (
      <div className="flex h-screen items-center justify-center bg-black">
        <LoadingSpinner className="h-20 w-20" />
      </div>
    );
  }

  if (error) {
    return <ViewerNotFound reason="loadErrorRetry" />;
  }

  const {
    email: verifiedEmail,
    d: disableEditEmail,
    previewToken,
    preview,
  } = router.query as {
    email: string;
    d: string;
    previewToken?: string;
    preview?: string;
  };
  const disableEditPassword = !!disableEditEmail && !!urlPasscode;
  const { link } = linkData;

  // Render the document view for DATAROOM_LINK
  if (!linkData || status === "loading" || router.isFallback) {
    return (
      <>
        <CustomMetaTag
          favicon={meta.metaFavicon}
          enableBranding={meta.enableCustomMetatag ?? false}
          title={meta.metaTitle ?? `${link?.dataroomDocument?.document?.name}`}
          description={meta.metaDescription ?? null}
          imageUrl={meta.metaImage ?? null}
          url={meta.metaUrl ?? ""}
        />
        <div className="flex h-screen items-center justify-center">
          <LoadingSpinner className="h-20 w-20" />
        </div>
      </>
    );
  }

  const {
    expiresAt,
    emailProtected,
    emailAuthenticated,
    password: linkPassword,
    enableAgreement,
    isArchived,
  } = link;

  const { email: userEmail, id: userId } = (session?.user as CustomUser) || {};

  // Check if the link is expired
  if (expiresAt && new Date(expiresAt) < new Date()) {
    return <ViewerNotFound reason="expired" />;
  }

  // Check if the link is archived
  if (isArchived) {
    return <ViewerNotFound reason="archived" />;
  }

  return (
    <>
      <CustomMetaTag
        favicon={meta.metaFavicon}
        enableBranding={meta.enableCustomMetatag ?? false}
        title={meta.metaTitle ?? `${link?.dataroomDocument?.document?.name}`}
        description={meta.metaDescription ?? null}
        imageUrl={meta.metaImage ?? null}
        url={meta.metaUrl ?? ""}
      />
      <DataroomDocumentView
        link={link}
        userEmail={verifiedEmail ?? storedEmail ?? userEmail}
        userId={userId}
        isProtected={!!(emailProtected || linkPassword || enableAgreement)}
        previewToken={previewToken}
        disableEditEmail={!!disableEditEmail}
        urlPasscode={urlPasscode}
        disableEditPassword={disableEditPassword}
        hideFooterOnAccessForm={hideFooterOnAccessForm}
        token={storedToken}
        verifiedEmail={verifiedEmail}
        preview={!!preview}
        textSelectionEnabled={textSelectionEnabled}
      />
    </>
  );
}

export default function DataroomDocumentViewPage(props: DataroomDocumentProps) {
  const locale = props.i18n?.locale ?? "en";
  const resources = props.i18n?.resources ?? {};
  return (
    <ViewerI18nProvider locale={locale} resources={resources}>
      <DataroomDocumentViewPageInner {...props} />
    </ViewerI18nProvider>
  );
}

export async function getStaticProps(context: GetStaticPropsContext) {
  const { linkId: linkIdParam, documentId: documentIdParam } =
    context.params as {
      linkId: string;
      documentId: string;
    };

  try {
    const linkId = z.string().cuid().parse(linkIdParam);
    const documentId = z.string().cuid().parse(documentIdParam);

    // Fetch link data directly from database to avoid internal HTTP fetch
    // which can be blocked by Vercel's edge protection (403 errors)
    const result = await fetchLinkDataById({
      linkId,
      dataroomDocumentId: documentId,
    });

    if (result.status !== "ok") {
      return { notFound: true };
    }

    const { linkType, link, publicMeta } = result;

    if (!link || !linkType) {
      return { notFound: true };
    }

    if (linkType !== "DATAROOM_LINK") {
      return { notFound: true };
    }

    const {
      type: _type,
      file: _file,
      ...versionWithoutTypeAndFile
    } = link.dataroomDocument.document.versions[0];

    const { teamId, team: _team, ...linkData } = link;

    const linkDocument = linkData.dataroomDocument.document;

    // Check feature flags
    const featureFlags = await getFeatureFlags({ teamId: teamId || undefined });
    const textSelectionEnabled = featureFlags.textSelection;
    const hideFooterOnAccessFormEnabled = featureFlags.hideFooterOnAccessForm;

    const i18nProps = await buildViewerI18nPageProps(null);

    return {
      props: {
        linkData: {
          linkType: "DATAROOM_LINK",
          link: {
            ...linkData,
            teamId: teamId,
            dataroomDocument: {
              ...linkData.dataroomDocument,
              document: {
                ...linkDocument,
                versions: [versionWithoutTypeAndFile],
              },
            },
          },
        },
        meta: {
          enableCustomMetatag: publicMeta.enableCustomMetatag,
          metaTitle: publicMeta.metaTitle,
          metaDescription: publicMeta.metaDescription,
          metaImage: publicMeta.metaImage,
          metaFavicon: publicMeta.metaFavicon,
          metaUrl: `${process.env.NEXT_PUBLIC_BASE_URL}/view/${linkId}`,
        },
        showPoweredByBanner: false,
        showAccountCreationSlide: false,
        hideFooterOnAccessForm: hideFooterOnAccessFormEnabled,
        textSelectionEnabled,
        ...i18nProps,
      },
      revalidate: 60,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Fetching error:", message);
    return { props: { error: true }, revalidate: 30 };
  }
}

export async function getStaticPaths() {
  return {
    paths: [],
    fallback: true,
  };
}
