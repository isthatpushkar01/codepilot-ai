import React, { useId } from 'react';
import styled, { keyframes } from 'styled-components';
import { useTheme } from '../../context/ThemeContext';

export interface AnimatedTextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  helperText?: string;
  errorText?: string;
  containerClassName?: string;
}

const gradientFlow = keyframes`
  0% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
  100% { background-position: 0% 50%; }
`;

const FieldShell = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
`;

const LabelRow = styled.label<{ $isDark: boolean }>`
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 0.6875rem;
  font-weight: 500;
  margin-bottom: 0.375rem;
  color: ${({ $isDark }) => ($isDark ? '#B3B9CE' : '#4B4666')};
`;

const GradientBorder = styled.div<{ $isDark: boolean; $hasError: boolean }>`
  border-radius: 0.75rem;
  padding: 1.5px;
  background: ${({ $isDark, $hasError }) =>
    $hasError
      ? 'linear-gradient(120deg, #ef4444, #f97316, #ef4444)'
      : $isDark
      ? 'linear-gradient(120deg, rgba(152, 87, 255, 0.35), rgba(53, 198, 232, 0.25), rgba(236, 72, 153, 0.35))'
      : 'linear-gradient(120deg, rgba(101, 56, 215, 0.26), rgba(14, 116, 144, 0.22), rgba(152, 87, 255, 0.26))'};
  background-size: 220% 220%;
  transition: box-shadow 0.22s ease;

  &:focus-within {
    background: linear-gradient(120deg, #9857ff, #ec4899, #35c6e8, #9857ff);
    background-size: 250% 250%;
    animation: ${gradientFlow} 4s ease infinite;
    box-shadow: ${({ $isDark }) =>
      $isDark
        ? '0 0 18px rgba(152, 87, 255, 0.25)'
        : '0 0 14px rgba(101, 56, 215, 0.16)'};
  }

  @media (prefers-reduced-motion: reduce) {
    &:focus-within {
      animation: none;
    }
  }
`;

const StyledTextarea = styled.textarea<{ $isDark: boolean }>`
  display: block;
  width: 100%;
  border: none;
  outline: none;
  border-radius: calc(0.75rem - 1.5px);
  padding: 0.65rem 0.85rem;
  font-size: 0.8125rem;
  line-height: 1.5;
  background: ${({ $isDark }) => ($isDark ? '#151824' : '#FFFFFF')};
  color: ${({ $isDark }) => ($isDark ? '#FFFFFF' : '#17132D')};
  resize: vertical;

  &::placeholder {
    color: ${({ $isDark }) => ($isDark ? '#6D7592' : '#8A84A3')};
  }
`;

export const AnimatedTextarea = React.forwardRef<HTMLTextAreaElement, AnimatedTextareaProps>(
  ({ label, helperText, errorText, containerClassName = '', className = '', id, ...rest }, ref) => {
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
          <StyledTextarea
            ref={ref}
            id={fieldId}
            $isDark={isDark}
            className={className}
            aria-invalid={Boolean(errorText) || undefined}
            {...rest}
          />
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

AnimatedTextarea.displayName = 'AnimatedTextarea';
export default AnimatedTextarea;
