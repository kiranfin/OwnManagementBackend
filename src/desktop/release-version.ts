/** Versions of the Windows app are plain `MAJOR.MINOR.PATCH`. The pattern also keeps a version safe as part of a file name. */
export const RELEASE_VERSION_PATTERN = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;

/** Compares two versions part by part: negative when `left` is older, positive when it is newer, 0 when equal. */
export function compareVersions(left: string, right: string) {
  const a = left.split(".").map(Number);
  const b = right.split(".").map(Number);
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}
