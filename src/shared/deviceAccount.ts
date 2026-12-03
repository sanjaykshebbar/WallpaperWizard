export const DEVICE_ADMIN = "ithelpdesk";

export function isDeviceAdminUsername(value: unknown): boolean {
  return value === DEVICE_ADMIN ||
    (typeof value === "string" && value.toLowerCase() === `.\\${DEVICE_ADMIN}`);
}
