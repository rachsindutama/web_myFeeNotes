export const ADMIN_EMAIL = 'rachsindutama@gmail.com';

export function isAdminUser(user) {
  return Boolean(user?.email && user.email.trim().toLowerCase() === ADMIN_EMAIL);
}

