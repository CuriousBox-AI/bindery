/** Public URL of a share link. */
export function constructLinkUrl(link: { id: string }) {
  return `${process.env.NEXT_PUBLIC_BASE_URL}/view/${link.id}`;
}
