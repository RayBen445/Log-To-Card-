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

export interface FriendlyAuthErrorResult {
  message: string;
  isCancellation: boolean;
}

export function formatUserFacingAuthError(
  err: unknown,
  fallback = 'Authentication could not be completed. Please try again.'
): FriendlyAuthErrorResult {
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : '';
  const explicitCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const embeddedCodeMatch = rawMessage.match(/auth\/[a-z0-9-]+/i);
  const code = (explicitCode || embeddedCodeMatch?.[0] || '').toLowerCase();

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      message: 'Google sign-in was canceled before finishing. Tap Google whenever you want to try again.',
      isCancellation: true,
    };
  }
  if (code === 'auth/popup-blocked') {
    return {
      message: 'Your browser blocked the Google sign-in window. Allow popups for this site and tap Google again.',
      isCancellation: false,
    };
  }
  if (code === 'auth/unauthorized-domain') {
    return {
      message: 'Google sign-in is not available on this address right now. Use Kontyra or email instead.',
      isCancellation: false,
    };
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return {
      message: 'An account with this email already exists using a different sign-in method.',
      isCancellation: false,
    };
  }
  if (code === 'auth/network-request-failed') {
    return {
      message: 'Unable to reach the sign-in service. Check your connection and try again.',
      isCancellation: false,
    };
  }
  if (code === 'auth/user-disabled') {
    return {
      message: 'This account has been disabled. Contact support if you need help.',
      isCancellation: false,
    };
  }
  if (code === 'auth/too-many-requests') {
    return {
      message: 'Too many sign-in attempts. Wait a moment and try again.',
      isCancellation: false,
    };
  }
  if (code === 'auth/operation-not-allowed') {
    return {
      message: 'This sign-in method is currently unavailable. Please use Kontyra or email instead.',
      isCancellation: false,
    };
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return {
      message: 'Invalid email or password.',
      isCancellation: false,
    };
  }

  if (
    code.startsWith('auth/') ||
    /firebase:|auth\/|firestore|econnrefused|<!doctype/i.test(rawMessage)
  ) {
    return {
      message: fallback,
      isCancellation: false,
    };
  }

  return {
    message: rawMessage.trim() || fallback,
    isCancellation: false,
  };
}

