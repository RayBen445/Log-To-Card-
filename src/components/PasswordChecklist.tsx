import React from 'react';
import { Check, Circle } from 'lucide-react';
import { evaluatePasswordChecks } from '../utils/authValidation';

interface PasswordChecklistProps {
  password: string;
  confirmPassword: string;
}

export const PasswordChecklist: React.FC<PasswordChecklistProps> = ({
  password,
  confirmPassword,
}) => {
  if (!password && !confirmPassword) return null;

  const checks = evaluatePasswordChecks(password, confirmPassword);
  const items = [
    { ok: checks.minLength, label: 'At least 8 characters' },
    { ok: checks.hasMixedCase, label: 'Uppercase & lowercase letter' },
    { ok: checks.hasNumber, label: 'At least one number' },
    {
      ok: checks.matchesConfirm,
      label:
        confirmPassword && !checks.matchesConfirm
          ? 'Passwords do not match'
          : 'Passwords match',
    },
  ];

  return (
    <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 dark:border-[#27272A] dark:bg-[#09090B]">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {items.map((item) => (
          <div
            key={item.label}
            className={`flex items-center gap-1.5 text-[11px] ${
              item.ok
                ? 'font-medium text-zinc-950 dark:text-white'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            {item.ok ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-zinc-950 dark:text-white" />
            ) : (
              <Circle className="h-3 w-3 shrink-0 text-zinc-400 dark:text-zinc-600" />
            )}
            <span>{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
