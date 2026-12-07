// The UWClubs team, who can review reports. A comma-separated list in ADMIN_EMAILS.
const ADMIN_EMAILS = new Set(
  (process.env.ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
);

export const isAdmin = (email) => ADMIN_EMAILS.has(email);

export const adminEmails = [...ADMIN_EMAILS];
