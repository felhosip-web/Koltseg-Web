/**
 * Stable identity of the single authorized Koltseg-Web owner.
 * Authorization is enforced by Supabase RLS; these values are an additional client-side guard.
 */
export const OWNER_EMAIL = 'felhosip@gmail.com';
export const OWNER_USER_ID = '10a6f030-ed87-4e7a-971c-53785e0be9aa';

export function isOwnerAccount(user) {
    return Boolean(
        user?.id === OWNER_USER_ID &&
        String(user?.email || '').trim().toLowerCase() === OWNER_EMAIL
    );
}
