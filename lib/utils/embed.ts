export function getEmbedUrl({
  linkId,
  baseUrl = process.env.NEXT_PUBLIC_BASE_URL,
}: {
  linkId: string;
  baseUrl?: string;
}): string {
  return `${baseUrl}/view/${linkId}/embed`;
}
