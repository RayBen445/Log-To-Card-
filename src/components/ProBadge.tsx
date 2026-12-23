import React from 'react';
import { VerifiedBadge } from './VerifiedBadge';

interface ProBadgeProps {
  official?: boolean;
  size?: number;
}

export const ProBadge: React.FC<ProBadgeProps> = ({ official = false, size = 20 }) => (
  <VerifiedBadge size={size} variant={official ? 'official' : 'pro'} />
);
