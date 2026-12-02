import {
  Dispatch,
  FormEvent,
  SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { useTeam } from "@/context/team-context";
import { Agreement } from "@prisma/client";
import { toast } from "sonner";
import { mutate } from "swr";
import { z } from "zod";

import {
  DocumentData,
  createAgreementDocument,
} from "@/lib/documents/create-document";
import { putFile } from "@/lib/files/put-file";
import { getSupportedContentType } from "@/lib/utils/get-content-type";

import DocumentUpload from "@/components/document-upload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";

import LinkItem from "../link-item";

const agreementUrlSchema = z
  .string()
  .min(1, "URL is required")
  .url("Please enter a valid URL")
  .refine((url) => url.startsWith("https://") || url.startsWith("http://"), {
    message: "URL must start with https:// or http://",
  });

const initialData = {
  name: "",
  link: "",
  textContent: "",
  contentType: "LINK",
  requireName: true,
};

type AgreementFormState = typeof initialData;

export default function AgreementSheet({
  defaultData,
  editAgreement,
  isOpen,
  setIsOpen,
  isOnlyView = false,
  onClose,
  onSaved,
}: {
  defaultData?: {
    name: string;
    link: string;
    requireName: boolean;
    contentType?: string;
    textContent?: string;
  } | null;
  editAgreement?: Agreement | null;
  isOpen: boolean;
  setIsOpen: Dispatch<SetStateAction<boolean>>;
  isOnlyView?: boolean;
  onClose?: () => void;
  onSaved?: (agreement: Agreement) => void;
}) {
  const teamInfo = useTeam();
  const teamId = teamInfo?.currentTeam?.id;
  const isEditing = !!editAgreement;
  const [data, setData] = useState<AgreementFormState>(initialData);
  const [isLoading, setIsLoading] = useState(false);
  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [urlError, setUrlError] = useState("");
  const [isUrlValid, setIsUrlValid] = useState(true);

  useEffect(() => {
    if (editAgreement) {
      const contentType =
        editAgreement.contentType === "TEXT" ? "TEXT" : "LINK";
      setData({
        name: editAgreement.name || "",
        link: contentType === "LINK" ? editAgreement.content || "" : "",
        textContent: contentType === "TEXT" ? editAgreement.content || "" : "",
        contentType,
        requireName: editAgreement.requireName ?? true,
      });
    } else if (defaultData) {
      setData({
        name: defaultData.name || "",
        link: defaultData.link || "",
        textContent: defaultData.textContent || "",
        contentType: defaultData.contentType === "TEXT" ? "TEXT" : "LINK",
        requireName: defaultData.requireName ?? true,
      });
    }
  }, [defaultData, editAgreement]);

  const resetState = () => {
    setData(initialData);
    setCurrentFile(null);
    setIsLoading(false);
    setUrlError("");
    setIsUrlValid(true);
  };

  const handleClose = (open: boolean) => {
    setIsOpen(open);

    if (!open) {
      resetState();
      onClose?.();
    }
  };

  const validateUrl = (url: string) => {
    if (!url.trim()) {
      setUrlError("");
      setIsUrlValid(true);
      return;
    }

    try {
      agreementUrlSchema.parse(url);
      setUrlError("");
      setIsUrlValid(true);
    } catch (error) {
      if (error instanceof z.ZodError) {
        setUrlError(error.errors[0]?.message || "Invalid URL");
        setIsUrlValid(false);
      }
    }
  };

  // Uploading a file turns it into a document with its own view link, which
  // becomes the agreement's link.
  const uploadBrowserFile = useCallback(
    async (file: File) => {
      if (isOnlyView) {
        setIsOpen(false);
        toast.error("Cannot upload file in view mode!");
        return;
      }

      if (!teamId) {
        toast.error("Team context is not ready yet. Please try again.");
        return;
      }

      try {
        setIsLoading(true);

        const contentType = file.type;
        const supportedFileType = getSupportedContentType(contentType);

        if (
          !supportedFileType ||
          (supportedFileType !== "pdf" && supportedFileType !== "docs")
        ) {
          toast.error(
            "Unsupported file format. Please upload a PDF or Word file.",
          );
          return;
        }

        const { type, data, numPages, fileSize } = await putFile({
          file,
          teamId,
        });

        const documentData: DocumentData = {
          name: file.name,
          key: data!,
          storageType: type!,
          contentType,
          supportedFileType,
          fileSize,
        };

        const response = await createAgreementDocument({
          documentData,
          teamId,
          numPages,
        });

        if (response) {
          const document = await response.json();
          const linkId = document.links[0].id;
          setData((prevData) => ({
            ...prevData,
            link: `${process.env.NEXT_PUBLIC_BASE_URL}/view/${linkId}`,
          }));
        }
      } catch (error) {
        console.error("An error occurred while uploading the file: ", error);
      } finally {
        setCurrentFile(null);
        setIsLoading(false);
      }
    },
    [isOnlyView, setIsOpen, teamId],
  );

  // Trigger uploads from the file-picker event via a setter wrapper (not an
  // effect on `currentFile`) to avoid re-runs on unrelated dependency changes.
  const contentTypeRef = useRef(data.contentType);
  contentTypeRef.current = data.contentType;

  const setCurrentFileForLinkUpload = useCallback<
    Dispatch<SetStateAction<File | null>>
  >(
    (value) => {
      setCurrentFile(value);

      if (
        typeof value !== "function" &&
        value &&
        contentTypeRef.current === "LINK"
      ) {
        void uploadBrowserFile(value);
      }
    },
    [uploadBrowserFile],
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();

    if (isOnlyView) {
      handleClose(false);
      toast.error("Agreement cannot be created in view mode");
      return;
    }

    if (!teamId) {
      toast.error("Missing team context");
      return;
    }

    if (data.contentType === "LINK") {
      try {
        agreementUrlSchema.parse(data.link);
      } catch (error) {
        if (error instanceof z.ZodError) {
          toast.error(error.errors[0]?.message || "Please enter a valid URL");
          return;
        }
      }
    }

    if (data.contentType === "TEXT" && !data.textContent.trim()) {
      toast.error("Please enter agreement text content");
      return;
    }

    const content = data.contentType === "LINK" ? data.link : data.textContent;

    setIsLoading(true);

    try {
      if (isEditing && editAgreement) {
        const response = await fetch(
          `/api/teams/${teamId}/agreements/${editAgreement.id}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: data.name,
              requireName: data.requireName,
              content,
            }),
          },
        );

        if (!response.ok) {
          const result = await response.json().catch(() => null);
          toast.error(result?.error || "Error updating agreement");
          return;
        }

        const updated = (await response.json()) as Agreement;
        mutate(`/api/teams/${teamId}/agreements`);
        onSaved?.(updated);
        toast.success("Agreement updated");
        handleClose(false);
        return;
      }

      const response = await fetch(`/api/teams/${teamId}/agreements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: data.name,
          contentType: data.contentType,
          content,
          requireName: data.requireName,
        }),
      });

      if (!response.ok) {
        const result = await response.json().catch(() => null);
        toast.error(result?.error || "Error creating agreement");
        return;
      }

      const agreement = (await response.json()) as Agreement;
      mutate(`/api/teams/${teamId}/agreements`);
      onSaved?.(agreement);
      toast.success("Agreement created");
      handleClose(false);
    } catch (error) {
      console.error(error);
      toast.error("An error occurred. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Sheet open={isOpen} onOpenChange={handleClose}>
      <SheetContent className="flex h-full w-[85%] flex-col justify-between bg-background px-4 text-foreground sm:w-[500px] md:px-5">
        <SheetHeader className="text-start">
          <SheetTitle>
            {isOnlyView
              ? "View Agreement"
              : isEditing
                ? "Edit agreement"
                : "Create a new agreement"}
          </SheetTitle>
          <SheetDescription>
            {isOnlyView
              ? "View the details of this agreement."
              : isEditing
                ? "Update the display name, requirements, and content of this agreement."
                : "Create an agreement that visitors must accept before they can access your link."}
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="flex-1">
          <form className="flex grow flex-col" onSubmit={handleSubmit}>
            <div className="flex-grow space-y-6 pt-2">
              <div className="w-full space-y-2">
                <Label htmlFor="name">Display name</Label>
                <Input
                  className="flex w-full rounded-md border-0 bg-background py-1.5 text-foreground shadow-sm ring-1 ring-inset ring-input placeholder:text-muted-foreground focus:ring-2 focus:ring-inset focus:ring-gray-400 sm:text-sm sm:leading-6"
                  id="name"
                  type="text"
                  name="name"
                  required
                  autoComplete="off"
                  data-1p-ignore
                  placeholder="Standard NDA"
                  value={data.name}
                  onChange={(event) =>
                    setData((prev) => ({ ...prev, name: event.target.value }))
                  }
                  disabled={isOnlyView}
                />
              </div>

              <div>
                <LinkItem
                  title="Require viewer's name"
                  enabled={data.requireName}
                  action={() =>
                    setData((prev) => ({
                      ...prev,
                      requireName: !prev.requireName,
                    }))
                  }
                />
              </div>

              <div className="space-y-4">
                <div className="w-full space-y-2">
                  <Label>Agreement Type</Label>
                  <RadioGroup
                    value={data.contentType}
                    onValueChange={(value) =>
                      setData((prev) => ({ ...prev, contentType: value }))
                    }
                    disabled={isOnlyView || isEditing}
                    className="flex flex-col space-y-2"
                  >
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="LINK" id="link-type" />
                      <Label htmlFor="link-type">Link to a document</Label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <RadioGroupItem value="TEXT" id="text-type" />
                      <Label htmlFor="text-type">Text content</Label>
                    </div>
                  </RadioGroup>
                  {isEditing ? (
                    <p className="text-xs text-muted-foreground">
                      The agreement type cannot be changed after creation.
                    </p>
                  ) : null}
                </div>

                {data.contentType === "LINK" ? (
                  <div className="w-full space-y-2">
                    <Label htmlFor="link">Link to an agreement</Label>
                    <Input
                      className={`flex w-full rounded-md border-0 bg-background py-1.5 text-foreground shadow-sm ring-1 ring-inset placeholder:text-muted-foreground focus:ring-2 focus:ring-inset sm:text-sm sm:leading-6 ${
                        !isUrlValid
                          ? "ring-red-500 focus:ring-red-500"
                          : "ring-input focus:ring-gray-400"
                      }`}
                      id="link"
                      type="text"
                      name="link"
                      required
                      autoComplete="off"
                      data-1p-ignore
                      placeholder="https://example.com/nda"
                      value={data.link}
                      onChange={(event) => {
                        const newValue = event.target.value;
                        setData((prev) => ({ ...prev, link: newValue }));
                        validateUrl(newValue);
                      }}
                      onBlur={(event) => validateUrl(event.target.value)}
                      disabled={isOnlyView}
                    />
                    {urlError ? (
                      <p className="mt-1 text-sm text-red-500">{urlError}</p>
                    ) : null}

                    {!isOnlyView ? (
                      <div className="space-y-2 pb-6">
                        <Label>Or upload an agreement</Label>
                        <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                          <DocumentUpload
                            currentFile={currentFile}
                            setCurrentFile={setCurrentFileForLinkUpload}
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {data.contentType === "TEXT" ? (
                  <div className="w-full space-y-2">
                    <Label htmlFor="textContent">Agreement Text</Label>
                    <Textarea
                      className="flex w-full rounded-md border-0 bg-background py-1.5 text-foreground shadow-sm ring-1 ring-inset ring-input placeholder:text-muted-foreground focus:ring-2 focus:ring-inset focus:ring-gray-400 sm:text-sm sm:leading-6"
                      id="textContent"
                      name="textContent"
                      required
                      placeholder="By accessing this document, you agree to maintain confidentiality of all information contained herein and not to share, copy, or distribute any content without prior written consent..."
                      value={data.textContent}
                      onChange={(event) =>
                        setData((prev) => ({
                          ...prev,
                          textContent: event.target.value,
                        }))
                      }
                      disabled={isOnlyView}
                      rows={6}
                      maxLength={3000}
                    />
                    <div className="flex justify-between text-xs">
                      <p className="text-muted-foreground">
                        This text is shown to visitors as an agreement before
                        they can access the content.
                      </p>
                      <p
                        className={`${
                          data.textContent.length > 2900
                            ? "text-orange-500"
                            : "text-muted-foreground"
                        } ${
                          data.textContent.length >= 3000
                            ? "font-semibold text-red-500"
                            : ""
                        }`}
                      >
                        {data.textContent.length}/3000
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            <SheetFooter
              className={`flex-shrink-0 ${isOnlyView ? "mt-6" : ""}`}
            >
              <div className="flex items-center">
                {isOnlyView ? (
                  <Button type="button" onClick={() => handleClose(false)}>
                    Close
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    loading={isLoading}
                    disabled={
                      (data.contentType === "LINK" &&
                        !isUrlValid &&
                        data.link.trim() !== "") ||
                      (data.contentType === "TEXT" &&
                        !data.textContent.trim()) ||
                      !data.name.trim()
                    }
                  >
                    {isEditing ? "Save changes" : "Create Agreement"}
                  </Button>
                )}
              </div>
            </SheetFooter>
          </form>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
