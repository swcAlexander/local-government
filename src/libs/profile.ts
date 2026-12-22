export const PROFILE_FIELD_MAX = 150;
export const PASSWORD_MIN = 6;
export const PASSWORD_MAX = 72; // bcrypt ігнорує байти після 72-го

export interface ProfileInput {
  fullName: string;
  position: string;
  settlement: string;
  organization?: string;
  katottg?: string;
  phone?: string;
  edrpou?: string;
  shortName?: string;
}

const clean = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : null;

export function parseProfile(body: unknown): ProfileInput | null {
  if (!body || typeof body !== 'object') return null;
  const source = body as Record<string, unknown>;
  const fullName = clean(source.fullName);
  const position = clean(source.position);
  const settlement = clean(source.settlement);
  if (
    fullName === null || position === null || settlement === null
    || [fullName, position, settlement].some((value) => value.length > PROFILE_FIELD_MAX)
  ) {
    return null;
  }
  const result: ProfileInput = { fullName, position, settlement };
  const optionalFields = ['organization', 'katottg', 'phone', 'edrpou', 'shortName'] as const;
  for (const field of optionalFields) {
    if (!(field in source)) continue;
    const value = clean(source[field]);
    if (value === null || value.length > PROFILE_FIELD_MAX) return null;
    result[field] = value;
  }
  return result;
}

export interface PasswordInput {
  currentPassword: string;
  newPassword: string;
}

export function parsePassword(body: unknown): PasswordInput | null {
  if (!body || typeof body !== 'object') return null;
  const { currentPassword = '', newPassword } = body as Record<string, unknown>;
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') return null;
  if (newPassword.length < PASSWORD_MIN || Buffer.byteLength(newPassword) > PASSWORD_MAX) return null;
  return { currentPassword, newPassword };
}
