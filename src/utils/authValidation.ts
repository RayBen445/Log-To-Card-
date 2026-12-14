export interface PasswordCheckState {
  minLength: boolean;
  hasMixedCase: boolean;
  hasNumber: boolean;
  matchesConfirm: boolean;
  allValid: boolean;
}

const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'root',
  'support',
  'system',
  'kontyra',
  'logtocard',
  'api',
  'auth',
  'account',
  'dashboard',
  'docs',
  'help',
  'security',
  'staff',
  'official',
]);

export function checkUsernameFormat(raw: string): {
  valid: boolean;
  normalized: string;
  message: string;
} {
  const normalized = raw.trim().replace(/^@/, '').toLowerCase();
  if (!normalized) {
    return { valid: false, normalized: '', message: '' };
  }
  if (!/^[a-z0-9_]{3,24}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      message: '3–24 characters using letters, numbers, or underscores.',
    };
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return {
      valid: false,
      normalized,
      message: 'That username is reserved.',
    };
  }
  return { valid: true, normalized, message: '' };
}

export function evaluatePasswordChecks(
  password: string,
  confirmPassword: string
): PasswordCheckState {
  const minLength = password.length >= 8 && password.length <= 128;
  const hasMixedCase = /[A-Z]/.test(password) && /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const matchesConfirm = Boolean(password) && password === confirmPassword;

  return {
    minLength,
    hasMixedCase,
    hasNumber,
    matchesConfirm,
    allValid: minLength && hasMixedCase && hasNumber && matchesConfirm,
  };
}
