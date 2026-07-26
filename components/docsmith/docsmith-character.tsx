'use client'

import type { CSSProperties } from 'react'
import type { DocsmithVoiceStatus } from '@/lib/realtime/docsmith-realtime'
import styles from './docsmith-character.module.css'

type DocsmithCharacterProps = {
  status: DocsmithVoiceStatus
  audioLevel: number
  className?: string
  title?: string
}

const STATUS_LABELS: Record<DocsmithVoiceStatus, string> = {
  idle: 'Ready',
  connecting: 'Connecting',
  reconnecting: 'Reconnecting',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
  working: 'Editing',
  muted: 'Muted',
  interrupted: 'Interrupted',
  error: 'Needs attention',
}

export function DocsmithPaperclipMark({
  className = 'size-5',
}: {
  className?: string
}) {
  return (
    <svg
      viewBox="0 0 36 42"
      className={className}
      aria-hidden="true"
      fill="none"
    >
      <defs>
        <linearGradient id="docsmith-mark-metal" x1="5" y1="2" x2="31" y2="39">
          <stop stopColor="#f8fbff" />
          <stop offset=".38" stopColor="#aebdcb" />
          <stop offset=".72" stopColor="#eef5fa" />
          <stop offset="1" stopColor="#718293" />
        </linearGradient>
      </defs>
      <path
        d="M23.4 7.2c5.9 1.4 8.6 7.8 6.5 14.7L25.6 35c-1.2 3.8-5.2 6-9.1 4.8-3.7-1.1-5.9-5-4.8-8.8l4.5-14.3c.6-1.9 2.6-3 4.5-2.4 2 .6 3.1 2.7 2.5 4.6l-4 12.7"
        stroke="url(#docsmith-mark-metal)"
        strokeWidth="5.8"
        strokeLinecap="round"
      />
      <ellipse cx="14.2" cy="8.2" rx="5.4" ry="6.1" fill="white" stroke="#516170" />
      <ellipse cx="23.4" cy="9.2" rx="5.2" ry="6" fill="white" stroke="#516170" />
      <circle cx="15.2" cy="9.3" r="1.8" fill="#17212b" />
      <circle cx="22.3" cy="10.2" r="1.8" fill="#17212b" />
      <path d="M15 17.4c2.3 1.8 5 1.9 7.2.2" stroke="#17212b" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}

export function DocsmithCharacter({
  status,
  audioLevel,
  className = 'h-44 w-44',
  title,
}: DocsmithCharacterProps) {
  const speaking = status === 'speaking'
  const mouthFrame = speaking
    ? audioLevel > 0.72
      ? 4
      : audioLevel > 0.48
        ? 3
        : audioLevel > 0.24
          ? 2
          : audioLevel > 0.07
            ? 1
            : 0
    : status === 'interrupted'
      ? 3
      : 0
  const moodClass = styles[status] || styles.idle
  const accessibleTitle = title || `Docsmith is ${STATUS_LABELS[status].toLowerCase()}`

  return (
    <div
      className={`${styles.stage} ${moodClass} ${className}`}
      style={{ '--docsmith-level': audioLevel } as CSSProperties}
      role="img"
      aria-label={accessibleTitle}
    >
      <span className={`${styles.halo} ${styles.haloOne}`} aria-hidden />
      <span className={`${styles.halo} ${styles.haloTwo}`} aria-hidden />
      <svg
        viewBox="0 0 240 240"
        className={styles.character}
        aria-hidden="true"
        fill="none"
      >
        <defs>
          <linearGradient id="docsmith-metal" x1="53" y1="24" x2="189" y2="216">
            <stop stopColor="#fbfdff" />
            <stop offset=".18" stopColor="#a6b5c2" />
            <stop offset=".38" stopColor="#edf4f8" />
            <stop offset=".57" stopColor="#8798a6" />
            <stop offset=".78" stopColor="#f6fafc" />
            <stop offset="1" stopColor="#71818f" />
          </linearGradient>
          <linearGradient id="docsmith-metal-shine" x1="61" y1="26" x2="160" y2="206">
            <stop stopColor="white" stopOpacity=".96" />
            <stop offset=".48" stopColor="#dbe6ec" stopOpacity=".25" />
            <stop offset="1" stopColor="#50606f" stopOpacity=".5" />
          </linearGradient>
          <radialGradient id="docsmith-eye" cx=".36" cy=".28" r=".82">
            <stop stopColor="white" />
            <stop offset=".72" stopColor="#f8fbfd" />
            <stop offset="1" stopColor="#cbd6de" />
          </radialGradient>
          <linearGradient id="docsmith-glove" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#fff" />
            <stop offset="1" stopColor="#d4dde5" />
          </linearGradient>
        </defs>

        <ellipse
          className={styles.shadow}
          cx="120"
          cy="217"
          rx="58"
          ry="9"
          fill="#26394c"
        />

        <g opacity=".85">
          <path
            className={`${styles.sparkle} ${styles.sparkleOne}`}
            d="M30 64l3.1 8.2L41 75l-7.9 3L30 86l-3-8-8-3 8-2.8L30 64Z"
            fill="#f5c84b"
          />
          <path
            className={`${styles.sparkle} ${styles.sparkleTwo}`}
            d="M207 91l2.1 5.4 5.4 2-5.4 2.1-2.1 5.5-2-5.5-5.5-2.1 5.5-2 2-5.4Z"
            fill="#5aa9f7"
          />
        </g>

        {/* Classic paperclip loop: two nested, polished wire strokes. */}
        <path
          d="M143 29c39 7 59 44 47 81l-24 76c-8 26-35 41-61 33-26-8-41-35-33-61l27-86c5-17 23-27 40-22 18 6 28 24 22 42l-25 79c-2 8-11 13-19 10-8-2-13-11-10-19l21-66"
          stroke="#526270"
          strokeWidth="24"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M143 29c39 7 59 44 47 81l-24 76c-8 26-35 41-61 33-26-8-41-35-33-61l27-86c5-17 23-27 40-22 18 6 28 24 22 42l-25 79c-2 8-11 13-19 10-8-2-13-11-10-19l21-66"
          stroke="url(#docsmith-metal)"
          strokeWidth="18"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M143 34c33 7 49 39 39 73l-23 75c-6 20-27 32-47 27"
          stroke="url(#docsmith-metal-shine)"
          strokeWidth="4.5"
          strokeLinecap="round"
          opacity=".85"
        />

        {/* Flexible wire arms and white cartoon gloves. */}
        <path d="M77 118c-17-2-25 4-33 15" stroke="#7d8d9a" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M177 124c15 2 23 10 29 22" stroke="#7d8d9a" strokeWidth="5.5" strokeLinecap="round" />
        <g className={`${styles.hand} ${styles.handLeft}`}>
          <path
            d="M48 127c-5-6-12-5-15-1-3 3-2 8 1 11-5-2-9 0-10 4-2 5 2 10 8 12 9 3 19-3 21-12 1-5-1-10-5-14Z"
            fill="url(#docsmith-glove)"
            stroke="#596a78"
            strokeWidth="2.5"
          />
        </g>
        <g className={`${styles.hand} ${styles.handRight}`}>
          <path
            d="M201 141c4-7 11-8 15-4 3 3 3 7 1 11 4-3 9-1 10 3 2 5-1 10-7 13-9 4-19-1-22-10-2-5 0-10 3-13Z"
            fill="url(#docsmith-glove)"
            stroke="#596a78"
            strokeWidth="2.5"
          />
        </g>

        {/* Eyebrows, dimensional eyes, and pupils. */}
        <path
          className={`${styles.brow} ${styles.browLeft}`}
          d="M94 48c8-8 18-10 27-5"
          stroke="#313d47"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          className={`${styles.brow} ${styles.browRight}`}
          d="M134 43c9-4 19-1 24 7"
          stroke="#313d47"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <g className={styles.eye}>
          <ellipse cx="110" cy="65" rx="20" ry="23" fill="url(#docsmith-eye)" stroke="#596b79" strokeWidth="2.5" />
          <ellipse cx="145" cy="67" rx="19" ry="22" fill="url(#docsmith-eye)" stroke="#596b79" strokeWidth="2.5" />
          <g className={styles.pupil}>
            <ellipse cx="115" cy="69" rx="6.5" ry="8.5" fill="#1c2730" />
            <circle cx="117" cy="66" r="2" fill="white" />
          </g>
          <g className={styles.pupil}>
            <ellipse cx="140" cy="71" rx="6.5" ry="8.5" fill="#1c2730" />
            <circle cx="142" cy="68" r="2" fill="white" />
          </g>
        </g>

        {/* Five amplitude-selected mouth frames produce real lip sync. */}
        <g className={styles.mouth}>
          {mouthFrame === 0 && (
            <path d="M116 94c8 6 18 7 27 1" stroke="#28333c" strokeWidth="4" strokeLinecap="round" />
          )}
          {mouthFrame === 1 && (
            <ellipse cx="130" cy="97" rx="8" ry="5" fill="#5b2730" stroke="#28333c" strokeWidth="2.5" />
          )}
          {mouthFrame === 2 && (
            <path d="M117 94c6-4 20-4 27 1 0 9-6 14-14 14-8 0-13-6-13-15Z" fill="#69313b" stroke="#28333c" strokeWidth="2.5" />
          )}
          {mouthFrame === 3 && (
            <ellipse cx="130" cy="100" rx="14" ry="12" fill="#5b2730" stroke="#28333c" strokeWidth="2.5" />
          )}
          {mouthFrame === 4 && (
            <path d="M111 95c10-8 29-7 38 2-2 15-9 22-20 21-11-1-17-9-18-23Z" fill="#55232c" stroke="#28333c" strokeWidth="2.5" />
          )}
          {mouthFrame >= 2 && (
            <>
              <path d="M119 95c7-3 17-3 24 1-1 4-5 6-12 6-6 0-10-2-12-7Z" fill="white" opacity=".92" />
              <path d="M122 109c5-3 12-3 17 1-3 4-6 5-9 5-4 0-7-2-8-6Z" fill="#e97883" opacity=".85" />
            </>
          )}
        </g>
      </svg>
    </div>
  )
}

export function docsmithStatusLabel(status: DocsmithVoiceStatus) {
  return STATUS_LABELS[status]
}
