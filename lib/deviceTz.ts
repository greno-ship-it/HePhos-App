// Device IANA timezone (e.g. "America/New_York"). Sent with /sync/packet and clock-in so
// "today"/the week window and punch attribution are the user's LOCAL day, not server UTC
// (field-confirmed: at 11:47 PM EDT the packet's "today" showed the next UTC day).
// Returns undefined when the runtime can't resolve it — the backend then falls back to the
// company default_timezone.
export function deviceTimeZone(): string | undefined {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && tz.length > 0 ? tz : undefined;
  } catch {
    return undefined;
  }
}
