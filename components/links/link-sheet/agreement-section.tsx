import { useEffect, useMemo, useState } from "react";

import { Agreement } from "@prisma/client";
import { PlusIcon } from "lucide-react";
import { motion } from "motion/react";

import { FADE_IN_ANIMATION_SETTINGS } from "@/lib/constants";
import { useAgreements } from "@/lib/swr/use-agreements";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { DEFAULT_LINK_TYPE } from ".";
import AgreementSheet from "./agreement-panel";
import LinkItem from "./link-item";

export default function AgreementSection({
  data,
  setData,
}: {
  data: DEFAULT_LINK_TYPE;
  setData: React.Dispatch<React.SetStateAction<DEFAULT_LINK_TYPE>>;
}) {
  const { agreements } = useAgreements();
  const { enableAgreement, agreementId, emailProtected } = data;
  const [enabled, setEnabled] = useState<boolean>(false);
  const [isAgreementSheetVisible, setIsAgreementSheetVisible] =
    useState<boolean>(false);
  const [editAgreement, setEditAgreement] = useState<Agreement | null>(null);
  const [isAgreementSelectOpen, setIsAgreementSelectOpen] = useState(false);

  const filteredAgreements = useMemo(
    () =>
      agreements.filter(
        (agreement: Agreement) =>
          !agreement.deletedAt || agreement.id === agreementId,
      ),
    [agreements, agreementId],
  );

  useEffect(() => {
    setEnabled(enableAgreement!);
  }, [enableAgreement]);

  const handleAgreement = async () => {
    const updatedAgreement = !enabled;

    setData({
      ...data,
      enableAgreement: updatedAgreement,
      emailProtected: updatedAgreement ? true : emailProtected,
    });
    setEnabled(updatedAgreement);
  };

  const handleAgreementChange = (value: string) => {
    setData({ ...data, agreementId: value });
  };

  const handleAgreementSaved = (agreement: Agreement) => {
    setData((prev) => ({ ...prev, agreementId: agreement.id }));
  };

  const handleAddAgreement = () => {
    setEditAgreement(null);
    setIsAgreementSheetVisible(true);
  };

  const handleAgreementSheetClose = () => {
    setEditAgreement(null);
  };

  return (
    <div className="pb-5">
      <LinkItem
        title="NDA agreement"
        tooltipContent="Users must acknowledge an agreement to access the content."
        enabled={enabled}
        action={handleAgreement}
      />

      {enabled && (
        <motion.div
          className="relative mt-4 space-y-3"
          {...FADE_IN_ANIMATION_SETTINGS}
        >
          <div className="flex w-full flex-col items-start gap-3 overflow-x-visible pb-4 pt-0">
            <div className="flex w-full flex-wrap items-center gap-2">
              <Select
                open={isAgreementSelectOpen}
                onOpenChange={setIsAgreementSelectOpen}
                value={agreementId ?? ""}
                onValueChange={handleAgreementChange}
              >
                <SelectTrigger className="focus:ring-offset-3 flex min-w-[220px] flex-1 rounded-md border-0 bg-background py-1.5 text-foreground shadow-sm ring-1 ring-inset ring-input placeholder:text-muted-foreground focus:ring-2 focus:ring-gray-400 sm:text-sm sm:leading-6">
                  <SelectValue placeholder="Select an agreement" />
                </SelectTrigger>
                <SelectContent>
                  {filteredAgreements && filteredAgreements.length > 0 ? (
                    filteredAgreements.map((agreement) => (
                      <SelectItem key={agreement.id} value={agreement.id}>
                        {agreement.name}
                      </SelectItem>
                    ))
                  ) : (
                    <div className="px-2 py-1.5 text-sm text-muted-foreground">
                      No agreements yet
                    </div>
                  )}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 shrink-0"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleAddAgreement();
                }}
              >
                <PlusIcon className="mr-2 h-4 w-4" />
                Add agreement
              </Button>
            </div>
          </div>
        </motion.div>
      )}

      <AgreementSheet
        editAgreement={editAgreement}
        isOpen={isAgreementSheetVisible}
        setIsOpen={setIsAgreementSheetVisible}
        onClose={handleAgreementSheetClose}
        onSaved={handleAgreementSaved}
      />
    </div>
  );
}
