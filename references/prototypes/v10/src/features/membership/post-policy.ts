export function hiddenCommercialPost(
  id: string,
  owner: string,
  isDevice: boolean,
  hidden: readonly string[],
) {
  return (
    hidden.includes(id) ||
    (isDevice && hidden.includes("device:" + owner + ":" + id))
  );
}
export function inFeaturedScope(
  post: { country: string; area: string },
  country: string,
  area: string,
) {
  return (
    (!country || post.country === country) && (!area || post.area === area)
  );
}
