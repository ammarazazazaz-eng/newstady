import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PageRoute } from '../types/studymate';
import { useThemeAndI18n } from '../contexts/ThemeAndI18nContext';
import { assetUrl } from '../lib/runtimeConfig';

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

const PARTICLES = [
  { id: 'p1', left: '8%', top: '72%', size: 4, delay: '0s', duration: '15s', tone: 'purple' },
  { id: 'p2', left: '16%', top: '84%', size: 3, delay: '-3s', duration: '18s', tone: 'cyan' },
  { id: 'p3', left: '25%', top: '65%', size: 5, delay: '-7s', duration: '21s', tone: 'amber' },
  { id: 'p4', left: '34%', top: '88%', size: 3, delay: '-2s', duration: '16s', tone: 'purple' },
  { id: 'p5', left: '46%', top: '76%', size: 4, delay: '-11s', duration: '19s', tone: 'cyan' },
  { id: 'p6', left: '58%', top: '82%', size: 5, delay: '-5s', duration: '17s', tone: 'purple' },
  { id: 'p7', left: '67%', top: '68%', size: 3, delay: '-9s', duration: '20s', tone: 'amber' },
  { id: 'p8', left: '76%', top: '86%', size: 4, delay: '-4s', duration: '16s', tone: 'cyan' },
  { id: 'p9', left: '85%', top: '74%', size: 4, delay: '-13s', duration: '22s', tone: 'purple' },
  { id: 'p10', left: '92%', top: '81%', size: 3, delay: '-6s', duration: '18s', tone: 'cyan' },
] as const;

export function AnimatedBackground({ variant = 'dashboard' }: { variant?: PageRoute | 'auth' }) {
  const { reducedMotion } = useThemeAndI18n();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [videoReady, setVideoReady] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [isMobileOrConstrained, setIsMobileOrConstrained] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const narrow = window.innerWidth <= 767;
    const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
    const constrained = Boolean(conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g');
    return narrow || constrained;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => {
      const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
      const constrained = Boolean(conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g');
      setIsMobileOrConstrained(mq.matches || constrained);
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Pause background video cleanly when tab is hidden or reducedMotion is active
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const syncPlayback = () => {
      if (reducedMotion || document.hidden) {
        video.pause();
      } else {
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            // Autoplay blocked by strict browser policy; poster remains visible cleanly
          });
        }
      }
    };

    syncPlayback();
    document.addEventListener('visibilitychange', syncPlayback);
    return () => {
      document.removeEventListener('visibilitychange', syncPlayback);
    };
  }, [reducedMotion, isMobileOrConstrained]);

  const posterSrc = assetUrl('videos/study-poster.jpg');
  const desktopMp4 = assetUrl('videos/study-background.mp4');
  const desktopWebm = assetUrl('videos/study-background.webm');
  const mobileMp4 = assetUrl('videos/study-background-mobile.mp4');

  const ambientAccent = useMemo(() => {
    if (variant === 'ai') {
      return {
        primaryGlow: 'rgba(114, 92, 255, 0.30)',
        secondaryGlow: 'rgba(35, 198, 183, 0.26)',
      };
    }
    if (variant === 'room') {
      return {
        primaryGlow: 'rgba(35, 198, 183, 0.26)',
        secondaryGlow: 'rgba(255, 184, 107, 0.22)',
      };
    }
    if (variant === 'achievements' || variant === 'leaderboard') {
      return {
        primaryGlow: 'rgba(255, 184, 107, 0.22)',
        secondaryGlow: 'rgba(114, 92, 255, 0.28)',
      };
    }
    return {
      primaryGlow: 'rgba(114, 92, 255, 0.26)',
      secondaryGlow: 'rgba(56, 189, 248, 0.22)',
    };
  }, [variant]);

  return (
    <div aria-hidden="true" className="sm-video-stage pointer-events-none fixed inset-0 overflow-hidden z-0">
      {/* Fallback still poster + smooth dark base before video frames decode */}
      <div
        className="sm-video-poster"
        style={{
          backgroundImage: `url(${posterSrc})`,
        }}
      />

      {/* Real looping HTML5 study library video */}
      {!reducedMotion && !videoError && (
        <video
          ref={videoRef}
          key={isMobileOrConstrained ? 'mobile-vid' : 'desktop-vid'}
          className={`sm-bg-video ${videoReady ? 'opacity-100' : 'opacity-0'}`}
          autoPlay
          muted
          loop
          playsInline
          preload={isMobileOrConstrained ? 'metadata' : 'auto'}
          poster={posterSrc}
          onCanPlay={() => setVideoReady(true)}
          onLoadedData={() => setVideoReady(true)}
          onError={() => setVideoError(true)}
        >
          {isMobileOrConstrained ? (
            <source src={mobileMp4} type="video/mp4" />
          ) : (
            <>
              <source src={desktopWebm} type="video/webm" />
              <source src={desktopMp4} type="video/mp4" />
            </>
          )}
        </video>
      )}

      {/* Theme-aware dark/frosted atmospheric scrim preserving readability */}
      <div className="sm-video-scrim" />

      {/* Soft purple, blue & cyan ambient lighting + animated gradient sweep */}
      <div
        className={`sm-ambient-gradient ${reducedMotion ? '' : 'sm-ambient-animate'}`}
        style={{
          backgroundImage: `
            radial-gradient(circle at 18% 20%, ${ambientAccent.primaryGlow} 0%, transparent 48%),
            radial-gradient(circle at 82% 78%, ${ambientAccent.secondaryGlow} 0%, transparent 50%),
            radial-gradient(circle at 52% 48%, rgba(99, 102, 241, 0.14) 0%, transparent 62%)
          `,
        }}
      />

      {/* Subtle floating bokeh light particles (hidden on mobile & reduced-motion) */}
      {!reducedMotion && !isMobileOrConstrained && (
        <div className="sm-particles-layer">
          {PARTICLES.map((p, idx) => (
            <span
              key={p.id}
              className={`sm-floating-particle sm-particle-${p.tone} ${idx >= 4 ? 'sm-particle-desktop-only' : ''}`}
              style={{
                left: p.left,
                top: p.top,
                width: `${p.size}px`,
                height: `${p.size}px`,
                animationDelay: p.delay,
                animationDuration: p.duration,
              }}
            />
          ))}
        </div>
      )}

      {/* Subtle radial edge vignette */}
      <div className="sm-video-vignette" />
    </div>
  );
}
