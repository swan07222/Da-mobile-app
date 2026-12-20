// Only Android 13+ needs an explicit runtime request here. JPush handles iOS.
export async function allowNotifications(): Promise<boolean> {
  return true;
}
