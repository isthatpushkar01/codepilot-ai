import React from 'react';
import { GlobalLoader } from '../common/GlobalLoader';

export function SkeletonBox({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-lg bg-surface-container-high/70 dark:bg-surface-container-high ${className}`}
    />
  );
}

export function PageSkeleton({ message = 'Loading CodePilot AI workspace...' }: { message?: string }) {
  return (
    <div className="py-4" aria-label={message}>
      <GlobalLoader variant="section" minHeight="340px" message={message} />
    </div>
  );
}
