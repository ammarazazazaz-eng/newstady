import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import confetti from 'canvas-confetti';
import { Lottie } from 'lottie-react';
import { STUDY_FOCUS_LOTTIE } from '../lib/lottiePresets';
import { useThemeAndI18n } from '../contexts/ThemeAndI18nContext';

export function triggerCelebrationConfetti(reducedMotion = false) {
  if (reducedMotion) return;
  try {
    confetti({
      particleCount: 75,
      spread: 72,
      origin: { y: 0.62 },
      colors: ['#725CFF', '#23C6B7', '#FFB86B', '#2ECC91'],
    });
  } catch {
    // Ignore canvas confetti failure in headless contexts
  }
}

export function AnimatedCounter({
  value,
  decimals = 0,
  suffix = '',
  className = '',
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  className?: string;
}) {
  const { reducedMotion, language } = useThemeAndI18n();
  const [displayValue, setDisplayValue] = useState(value);

  useEffect(() => {
    if (reducedMotion) {
      setDisplayValue(value);
      return;
    }
    let rafId = 0;
    const startVal = displayValue;
    const diff = value - startVal;
    if (Math.abs(diff) < 0.001) {
      setDisplayValue(value);
      return;
    }
    const duration = 550;
    const startTime = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(startVal + diff * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setDisplayValue(value);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value, reducedMotion]);

  const locale = language === 'ar' ? 'ar-EG' : language === 'fr' ? 'fr-FR' : 'en-US';
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(decimals === 0 ? Math.round(displayValue) : displayValue);

  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {formatted}
      {suffix}
    </span>
  );
}

export function MotionCard({
  children,
  className = '',
  delay = 0,
  interactive = false,
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  interactive?: boolean;
  onClick?: () => void;
}) {
  const { reducedMotion } = useThemeAndI18n();
  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 12, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={
        reducedMotion
          ? { duration: 0.01 }
          : { type: 'spring', stiffness: 280, damping: 24, delay }
      }
      whileHover={
        interactive && !reducedMotion
          ? { y: -3, scale: 1.008, transition: { type: 'spring', stiffness: 420, damping: 26 } }
          : undefined
      }
      onClick={onClick}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function MotionButton({
  children,
  className = '',
  disabled,
  type = 'button',
  onClick,
  title,
  ariaLabel,
}: {
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  title?: string;
  ariaLabel?: string;
}) {
  const { reducedMotion } = useThemeAndI18n();
  return (
    <motion.button
      type={type}
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-label={ariaLabel}
      whileHover={!disabled && !reducedMotion ? { scale: 1.02, y: -1 } : undefined}
      whileTap={!disabled && !reducedMotion ? { scale: 0.97 } : undefined}
      transition={{ type: 'spring', stiffness: 460, damping: 26 }}
      className={className}
    >
      {children}
    </motion.button>
  );
}

export function MotionProgressBar({
  percent,
  className = 'h-2 rounded-full bg-slate-200/70 dark:bg-slate-800/80 overflow-hidden',
  barClassName = 'h-full bg-gradient-to-r from-[#725CFF] to-[#23C6B7]',
}: {
  percent: number;
  className?: string;
  barClassName?: string;
}) {
  const { reducedMotion } = useThemeAndI18n();
  const clamped = Math.max(0, Math.min(100, percent));

  return (
    <div className={className}>
      <motion.div
        initial={reducedMotion ? false : { width: 0 }}
        animate={{ width: `${clamped}%` }}
        transition={reducedMotion ? { duration: 0.01 } : { type: 'spring', stiffness: 140, damping: 22 }}
        className={barClassName}
      />
    </div>
  );
}

export function MotionAvatar({
  src,
  alt,
  className = 'w-10 h-10 rounded-xl object-cover',
  highlight = false,
}: {
  src: string;
  alt: string;
  className?: string;
  highlight?: boolean;
}) {
  const { reducedMotion } = useThemeAndI18n();
  return (
    <motion.img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      whileHover={reducedMotion ? undefined : { scale: 1.06 }}
      transition={{ type: 'spring', stiffness: 420, damping: 22 }}
      className={`${className} ${highlight ? 'ring-2 ring-[#23C6B7]/70 shadow-sm shadow-[#23C6B7]/30' : ''}`}
    />
  );
}

export function MotionModal({
  open,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
}: {
  open: boolean;
  onClose?: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  const { reducedMotion } = useThemeAndI18n();
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${maxWidthClass} sm-glass-modal rounded-2xl p-6 max-h-[90vh] overflow-y-auto`}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="rounded-2xl sm-glass-card p-5 space-y-3 overflow-hidden relative">
      <div className="h-4 w-2/5 rounded-lg bg-slate-200/70 dark:bg-slate-700/60 animate-shimmer" />
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className={`h-3 rounded-lg bg-slate-200/50 dark:bg-slate-800/60 animate-shimmer ${
            idx === lines - 1 ? 'w-3/5' : 'w-full'
          }`}
        />
      ))}
    </div>
  );
}

export function AnimatedEmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  const { reducedMotion } = useThemeAndI18n();
  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 280, damping: 24 }}
      className="rounded-2xl border border-dashed border-slate-300/80 dark:border-slate-700/70 sm-glass-card p-8 text-center flex flex-col items-center justify-center gap-3"
    >
      {icon ? (
        <div className="w-14 h-14 rounded-2xl bg-[#725CFF]/15 text-[#725CFF] dark:text-[#a89aff] flex items-center justify-center shadow-sm shadow-[#725CFF]/20">
          {icon}
        </div>
      ) : (
        <div className="w-20 h-20">
          <Lottie src={STUDY_FOCUS_LOTTIE} autoplay={!reducedMotion} loop={!reducedMotion} className="w-20 h-20" />
        </div>
      )}
      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{title}</h3>
      {description && <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md">{description}</p>}
      {action && <div className="pt-1">{action}</div>}
    </motion.div>
  );
}
