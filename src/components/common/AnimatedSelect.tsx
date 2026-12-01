import React, { useId } from 'react';
import styled, { keyframes } from 'styled-components';
import { ChevronDown } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

export interface AnimatedSelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  helperText?: string;
  errorText?: string;
  containerClassName?: string;
  compact?: boolean;
}

const gradientFlow = keyframes`
  0% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
  100% { background-position: 0% 50%; }
`;

const FieldShell = styled.div`
  display: inline-flex;
  flex-direction: column;
`;

const LabelRow = styled.label<{ $isDark: boolean }>`
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 0.6875rem;
  font-weight: 500;
  margin-bottom: 0.375rem;
  color: ${({ $isDark }) => ($isDark ? '#B3B9CE' : '#4B4666')};
`;

const GradientBorder = styled.div<{ $isDark: boolean; $hasError: boolean }>`
  position: relative;
  border-radius: 0.625rem;
  padding: 1.5px;
  background: ${({ $isDark, $hasError }) =>
    $hasError
      ? 'linear-gradient(120deg, #ef4444, #f97316, #ef4444)'
      : $isDark
      ? 'linear-gradient(120deg, rgba(152, 87, 255, 0.35), rgba(53, 198, 232, 0.25), rgba(236, 72, 153, 0.35))'
      : 'linear-gradient(120deg, rgba(101, 56, 215, 0.26), rgba(14, 116, 144, 0.22), rgba(152, 87, 255, 0.26))'};
  background-size: 220% 220%;
  transition: box-shadow 0.22s ease;

  &:hover:not(:focus-within) {
    background: linear-gradient(120deg, #7047d7, #ec4899, #35c6e8);
    background-size: 220% 220%;
  }

  &:focus-within {
    background: linear-gradient(120deg, #9857ff, #ec4899, #35c6e8, #9857ff);
    background-size: 250% 250%;
    animation: ${gradientFlow} 4s ease infinite;
    box-shadow: ${({ $isDark }) =>
      $isDark
        ? '0 0 16px rgba(152, 87, 255, 0.25)'
        : '0 0 12px rgba(101, 56, 215, 0.16)'};
  }

  @media (prefers-reduced-motion: reduce) {
    &:focus-within {
      animation: none;
    }
  }
`;

const InnerSelectWrap = styled.div<{ $isDark: boolean; $compact: boolean }>`
  position: relative;
  display: flex;
  align-items: center;
  height: ${({ $compact }) => ($compact ? '2.1rem' : '2.35rem')};
  border-radius: calc(0.625rem - 1.5px);
  background: ${({ $isDark }) => ($isDark ? '#151824' : '#FFFFFF')};
`;

const StyledSelect = styled.select<{ $isDark: boolean }>`
  appearance: none;
  width: 100%;
  height: 100%;
  border: none;
  outline: none;
  background: transparent;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 0.75rem;
  font-weight: 500;
  color: ${({ $isDark }) => ($isDark ? '#FFFFFF' : '#17132D')};
  padding: 0 2rem 0 0.75rem;
  cursor: pointer;

  option {
    background: ${({ $isDark }) => ($isDark ? '#191D2B' : '#FFFFFF')};
    color: ${({ $isDark }) => ($isDark ? '#FFFFFF' : '#17132D')};
  }
`;

const CaretIcon = styled.span<{ $isDark: boolean }>`
  position: absolute;
  right: 0.6rem;
  pointer-events: none;
  display: inline-flex;
  color: ${({ $isDark }) => ($isDark ? '#B3B9CE' : '#4B4666')};
`;

export const AnimatedSelect = React.forwardRef<HTMLSelectElement, AnimatedSelectProps>(
  (
    {
      label,
      helperText,
      errorText,
      containerClassName = '',
      className = '',
      compact = false,
      id,
      children,
      ...rest
    },
    ref
  ) => {
    const generatedId = useId();
    const fieldId = id || generatedId;
    const { theme } = useTheme();
    const isDark = theme === 'dark';

    return (
      <FieldShell className={containerClassName}>
        {label && (
          <LabelRow htmlFor={fieldId} $isDark={isDark}>
            {label}
          </LabelRow>
        )}
        <GradientBorder $isDark={isDark} $hasError={Boolean(errorText)}>
          <InnerSelectWrap $isDark={isDark} $compact={compact}>
            <StyledSelect
              ref={ref}
              id={fieldId}
              $isDark={isDark}
              className={className}
              aria-invalid={Boolean(errorText) || undefined}
              {...rest}
            >
              {children}
            </StyledSelect>
            <CaretIcon $isDark={isDark} aria-hidden="true">
              <ChevronDown size={14} />
            </CaretIcon>
          </InnerSelectWrap>
        </GradientBorder>
        {(errorText || helperText) && (
          <span className={`mt-1 text-[11px] ${errorText ? 'text-error' : 'text-on-surface-variant'}`}>
            {errorText || helperText}
          </span>
        )}
      </FieldShell>
    );
  }
);

AnimatedSelect.displayName = 'AnimatedSelect';
export default AnimatedSelect;
