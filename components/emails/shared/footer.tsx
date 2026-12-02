import React from "react";

import { Hr, Section, Text } from "react-email";

export const Footer = ({
  footerText = "You received this email because of activity on your Bindery account.",
}: {
  withAddress?: boolean;
  marketing?: boolean;
  footerText?: string | React.ReactNode;
}) => {
  return (
    <>
      <Hr />
      <Section className="text-gray-400">
        <Text className="text-xs">Sent by Bindery.</Text>
        <Text className="text-xs">{footerText}</Text>
      </Section>
    </>
  );
};
