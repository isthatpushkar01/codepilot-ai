import React, { useId } from 'react';
import styled, { keyframes } from 'styled-components';
import { useTheme } from '../../context/ThemeContext';

export interface AnimatedInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  helperText?: string;
  errorText?: string;
  leftIcon?: React.ReactNode;
  rightElement?: React.ReactNode;
  containerClassName?: string;
  compact?: boolean;
}

const gradientFlow = keyframes`
  0% {
    background-position: 0% 50%;
  }
  50% {
    background-position: 100% 50%;
  }
  100% {
    background-position: 0% 50%;
  }
`;

const FieldShell = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
`;

const LabelRow = styled.label<{ $isDark: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 0.6875rem;
  font-weight: 500;
  margin-bottom: 0.375rem;
  color: ${({ $isDark }) => ($isDark ? '#B3B9CE' : '#4B4666')};
`;

const GradientBorder = styled.div<{
  $isDark: boolean;
  $hasError: boolean;
  $disabled: boolean;
}>`
  position: relative;
  border-radius: 0.75rem;
  padding: 1.5px;
  background: ${({ $isDark, $hasError }) =>
    $hasError
      ? 'linear-gradient(120deg, #ef4444, #f97316, #ef4444)'
      : $isDark
      ? 'linear-gradient(120deg, rgba(152, 87, 255, 0.35), rgba(53, 198, 232, 0.25), rgba(236, 72, 153, 0.35))'
      : 'linear-gradient(120deg, rgba(101, 56, 215, 0.26), rgba(14, 116, 144, 0.22), rgba(152, 87, 255, 0.26))'};
  background-size: 220% 220%;
  transition: box-shadow 0.22s ease, transform 0.18s ease, background 0.22s ease;
  opacity: ${({ $disabled }) => ($disabled ? 0.6 : 1)};

  &:hover:not(:focus-within) {
    background: ${({ $hasError }) =>
      $hasError
        ? 'linear-gradient(120deg, #ef4444, #f97316, #ef4444)'
        : 'linear-gradient(120deg, #7047d7, #ec4899, #35c6e8)'};
    background-size: 220% 220%;
  }

  &:focus-within {
    background: ${({ $hasError }) =>
      $hasError
        ? 'linear-gradient(120deg, #ef4444, #f97316, #ef4444)'
        : 'linear-gradient(120deg, #9857ff, #ec4899, #35c6e8, #9857ff)'};
    background-size: 250% 250%;
    animation: ${gradientFlow} 4s ease infinite;
    box-shadow: ${({ $isDark, $hasError }) =>
      $hasError
        ? '0 0 0 3px rgba(239, 68, 68, 0.18)'
        : $isDark
        ? '0 0 18px rgba(152, 87, 255, 0.28), 0 0 0 2px rgba(53, 198, 232, 0.16)'
        : '0 0 14px rgba(101, 56, 215, 0.18), 0 0 0 2px rgba(101, 56, 215, 0.12)'};
  }

  @media (prefers-reduced-motion: reduce) {
    &:focus-within {
      animation: none;
    }
  }
`;

const InnerSurface = styled.div<{ $isDark: boolean; $compact: boolean }>`
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  height: ${({ $compact }) => ($compact ? '2.15rem' : '2.5rem')};
  border-radius: calc(0.75rem - 1.5px);
  background: ${({ $isDark }) => ($isDark ? '#151824' : '#FFFFFF')};
  overflow: hidden;
`;

const LeftSlot = styled.span<{ $isDark: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding-left: 0.75rem;
  color: ${({ $isDark }) => ($isDark ? '#9BA3BE' : '#645D80')};
  pointer-events: none;
  flex-shrink: 0;
`;

const StyledInput = styled.input<{
  $isDark: boolean;
  $hasLeft: boolean;
  $hasRight: boolean;
  $compact: boolean;
}>`
  width: 100%;
  height: 100%;
  border: none;
  outline: none;
  background: transparent;
  font-size: ${({ $compact }) => ($compact ? '0.75rem' : '0.8125rem')};
  color: ${({ $isDark }) => ($isDark ? '#FFFFFF' : '#17132D')};
  padding-left: ${({ $hasLeft }) => ($hasLeft ? '0.5rem' : '0.85rem')};
  padding-right: ${({ $hasRight }) => ($hasRight ? '0.5rem' : '0.85rem')};

  &::placeholder {
    color: ${({ $isDark }) => ($isDark ? '#6D7592' : '#8A84A3')};
  }

  &:read-only {
    opacity: 0.85;
    cursor: default;
  }
`;

const RightSlot = styled.div`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding-right: 0.5rem;
  flex-shrink: 0;
`;

const HelperLine = styled.span<{ $isError: boolean; $isDark: boolean }>`
  margin-top: 0.35rem;
  font-size: 0.6875rem;
  color: ${({ $isError, $isDark }) =>
    $isError ? ($isDark ? '#FF8A80' : '#DC2626') : $isDark ? '#9BA3BE' : '#5E5879'};
`;

export const AnimatedInput = React.forwardRef<HTMLInputElement, AnimatedInputProps>(
  (
    {
      label,
      helperText,
      errorText,
      leftIcon,
      rightElement,
      containerClassName = '',
      className = '',
      compact = false,
      id,
      disabled = false,
      ...rest
    },
    ref
  ) => {
    const generatedId = useId();
    const inputId = id || generatedId;
    const { theme } = useTheme();
    const isDark = theme === 'dark';

    return (
      <FieldShell className={containerClassName}>
        {label && (
          <LabelRow htmlFor={inputId} $isDark={isDark}>
            <span>{label}</span>
          </LabelRow>
        )}
        <GradientBorder $isDark={isDark} $hasError={Boolean(errorText)} $disabled={disabled}>
          <InnerSurface $isDark={isDark} $compact={compact}>
            {leftIcon && <LeftSlot $isDark={isDark}>{leftIcon}</LeftSlot>}
            <StyledInput
              ref={ref}
              id={inputId}
              disabled={disabled}
              $isDark={isDark}
              $hasLeft={Boolean(leftIcon)}
              $hasRight={Boolean(rightElement)}
              $compact={compact}
              className={className}
              aria-invalid={Boolean(errorText) || undefined}
              {...rest}
            />
            {rightElement && <RightSlot>{rightElement}</RightSlot>}
          </InnerSurface>
        </GradientBorder>
        {(errorText || helperText) && (
          <HelperLine $isError={Boolean(errorText)} $isDark={isDark}>
            {errorText || helperText}
          </HelperLine>
        )}
      </FieldShell>
    );
  }
);

AnimatedInput.displayName = 'AnimatedInput';
export default AnimatedInput;
