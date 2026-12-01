import React from 'react';
import styled, { css, keyframes } from 'styled-components';
import { useTheme } from '../../context/ThemeContext';

export interface GlobalLoaderProps {
  variant?: 'fullscreen' | 'section' | 'inline';
  message?: string;
  minHeight?: string;
  contained?: boolean;
  className?: string;
}

const pathTriangle = keyframes`
  33% {
    stroke-dashoffset: 74;
  }
  66% {
    stroke-dashoffset: 147;
  }
  100% {
    stroke-dashoffset: 221;
  }
`;

const dotTriangle = keyframes`
  33% {
    transform: translate(0, 0);
  }
  66% {
    transform: translate(10px, -18px);
  }
  100% {
    transform: translate(-10px, -18px);
  }
`;

const pathRect = keyframes`
  25% {
    stroke-dashoffset: 64;
  }
  50% {
    stroke-dashoffset: 128;
  }
  75% {
    stroke-dashoffset: 192;
  }
  100% {
    stroke-dashoffset: 256;
  }
`;

const dotRect = keyframes`
  25% {
    transform: translate(0, 0);
  }
  50% {
    transform: translate(18px, -18px);
  }
  75% {
    transform: translate(0, -36px);
  }
  100% {
    transform: translate(-18px, -18px);
  }
`;

const pathCircle = keyframes`
  25% {
    stroke-dashoffset: 125;
  }
  50% {
    stroke-dashoffset: 175;
  }
  75% {
    stroke-dashoffset: 225;
  }
  100% {
    stroke-dashoffset: 275;
  }
`;

const FullscreenBackdrop = styled.div<{ $isDark: boolean }>`
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
  backdrop-filter: blur(8px);
  background: ${({ $isDark }) =>
    $isDark ? 'rgba(16, 18, 28, 0.86)' : 'rgba(247, 248, 252, 0.88)'};
  color: ${({ $isDark }) => ($isDark ? '#F1F0FA' : '#17132D')};
`;

const SectionWrapper = styled.div<{
  $isDark: boolean;
  $minHeight: string;
  $contained: boolean;
}>`
  width: 100%;
  min-height: ${({ $minHeight }) => $minHeight};
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 1.5rem 1rem;
  border-radius: 1rem;
  color: ${({ $isDark }) => ($isDark ? '#F1F0FA' : '#17132D')};
  ${({ $contained, $isDark }) =>
    $contained &&
    css`
      background: ${$isDark ? 'rgba(25, 29, 43, 0.82)' : 'rgba(255, 255, 255, 0.92)'};
      border: 1px solid ${$isDark ? 'rgba(152, 87, 255, 0.25)' : 'rgba(101, 56, 215, 0.2)'};
      box-shadow: ${$isDark
        ? '0 12px 32px rgba(0, 0, 0, 0.35)'
        : '0 8px 24px rgba(23, 19, 45, 0.08)'};
    `}
`;

const InlineWrapper = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  vertical-align: middle;
  line-height: 1;
`;

const InlineShapesViewport = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 50px;
  height: 18px;
  position: relative;
  overflow: visible;
  flex-shrink: 0;

  & > div {
    transform: scale(0.32);
    transform-origin: center center;
    white-space: nowrap;
  }
`;

const ShapesRow = styled.div<{ $isDark: boolean; $inlineCurrentColor?: boolean }>`
  --path: ${({ $isDark, $inlineCurrentColor }) =>
    $inlineCurrentColor ? 'currentColor' : $isDark ? '#9857FF' : '#6538D7'};
  --dot: #35C6E8;
  --duration: 3s;

  display: inline-flex;
  align-items: center;
  justify-content: center;

  .loader {
    width: 44px;
    height: 44px;
    position: relative;
    display: inline-block;
    margin: 0 12px;

    &::before {
      content: '';
      width: 6px;
      height: 6px;
      border-radius: 50%;
      position: absolute;
      display: block;
      background: var(--dot);
      top: 37px;
      left: 19px;
      transform: translate(-18px, -18px);
      animation: ${dotRect} var(--duration) cubic-bezier(0.785, 0.135, 0.15, 0.86) infinite;
      box-shadow: 0 0 8px var(--dot);
    }

    svg {
      display: block;
      width: 100%;
      height: 100%;

      rect,
      polygon,
      circle {
        fill: none;
        stroke: var(--path);
        stroke-width: 10px;
        stroke-linejoin: round;
        stroke-linecap: round;
      }

      polygon {
        stroke-dasharray: 145 76 145 76;
        stroke-dashoffset: 0;
        animation: ${pathTriangle} var(--duration) cubic-bezier(0.785, 0.135, 0.15, 0.86) infinite;
      }

      rect {
        stroke-dasharray: 192 64 192 64;
        stroke-dashoffset: 0;
        animation: ${pathRect} var(--duration) cubic-bezier(0.785, 0.135, 0.15, 0.86) infinite;
      }

      circle {
        stroke-dasharray: 150 50 150 50;
        stroke-dashoffset: 75;
        animation: ${pathCircle} var(--duration) cubic-bezier(0.785, 0.135, 0.15, 0.86) infinite;
      }
    }

    &.triangle {
      width: 48px;

      &::before {
        left: 21px;
        transform: translate(-10px, -18px);
        animation: ${dotTriangle} var(--duration) cubic-bezier(0.785, 0.135, 0.15, 0.86) infinite;
      }
    }
  }

  @media (max-width: 480px) {
    .loader {
      margin: 0 8px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .loader,
    .loader::before,
    .loader svg rect,
    .loader svg polygon,
    .loader svg circle {
      animation: none !important;
    }
  }
`;

const MessageText = styled.p<{ $isDark: boolean }>`
  margin-top: 1.15rem;
  font-size: 0.8125rem;
  font-weight: 500;
  letter-spacing: 0.01em;
  text-align: center;
  max-width: 24rem;
  line-height: 1.5;
  color: ${({ $isDark }) => ($isDark ? '#D5D2EB' : '#3F3B5B')};
`;

function ThreeShapeSvgRow({ isDark, inlineCurrentColor }: { isDark: boolean; inlineCurrentColor?: boolean }) {
  return (
    <ShapesRow $isDark={isDark} $inlineCurrentColor={inlineCurrentColor} aria-hidden="true">
      <div className="loader">
        <svg viewBox="0 0 80 80">
          <circle cx="40" cy="40" r="32" />
        </svg>
      </div>
      <div className="loader triangle">
        <svg viewBox="0 0 86 80">
          <polygon points="43 8 79 72 7 72" />
        </svg>
      </div>
      <div className="loader">
        <svg viewBox="0 0 80 80">
          <rect x="8" y="8" width="64" height="64" />
        </svg>
      </div>
    </ShapesRow>
  );
}

export const GlobalLoader: React.FC<GlobalLoaderProps> = ({
  variant = 'section',
  message,
  minHeight = '260px',
  contained = true,
  className = '',
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const label = message || 'Loading CodePilot AI...';

  if (variant === 'inline') {
    return (
      <InlineWrapper
        role="status"
        aria-live="polite"
        aria-busy="true"
        aria-label={label}
        className={className}
      >
        <InlineShapesViewport>
          <ThreeShapeSvgRow isDark={isDark} inlineCurrentColor />
        </InlineShapesViewport>
        {message && <span>{message}</span>}
      </InlineWrapper>
    );
  }

  if (variant === 'fullscreen') {
    return (
      <FullscreenBackdrop
        $isDark={isDark}
        role="status"
        aria-live="polite"
        aria-busy="true"
        aria-label={label}
        className={className}
      >
        <ThreeShapeSvgRow isDark={isDark} />
        <MessageText $isDark={isDark}>{label}</MessageText>
      </FullscreenBackdrop>
    );
  }

  return (
    <SectionWrapper
      $isDark={isDark}
      $minHeight={minHeight}
      $contained={contained}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={label}
      className={className}
    >
      <ThreeShapeSvgRow isDark={isDark} />
      {message && <MessageText $isDark={isDark}>{message}</MessageText>}
    </SectionWrapper>
  );
};

export default GlobalLoader;
