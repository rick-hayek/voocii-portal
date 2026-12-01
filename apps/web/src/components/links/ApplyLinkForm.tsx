'use client';

import {
  AlertCircle,
  ArrowUpRight,
  Check,
  FileText,
  RotateCw,
  Rss,
  Send,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type React from 'react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { trpc } from '@/lib/api/client';

interface ApplyLinkFormProps {
  secondaryActions?: React.ReactNode;
}

const INPUT_CLASS =
  'w-full min-w-0 rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-bg)] px-3 py-2 text-xs text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)] user-invalid:border-red-500/70 transition-all';

function parseRawLinkText(text: string) {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  let parsedName = '';
  let parsedUrl = '';
  let parsedDesc = '';
  let parsedAvatar = '';
  let parsedScreenshot = '';
  let parsedRss = '';

  for (const line of lines) {
    const match = line.match(
      /^(name|title|url|link|website|desc|description|bio|avatar|logo|icon|screenshot|screen|image|rss|feed)\s*[:：=]\s*(.+)$/i,
    );
    if (match) {
      const key = match[1].toLowerCase();
      const val = match[2].trim();
      if (['name', 'title'].includes(key)) parsedName = val;
      else if (['url', 'link', 'website'].includes(key)) parsedUrl = val;
      else if (['desc', 'description', 'bio'].includes(key)) parsedDesc = val;
      else if (['avatar', 'logo', 'icon'].includes(key)) parsedAvatar = val;
      else if (['screenshot', 'screen', 'image'].includes(key)) parsedScreenshot = val;
      else if (['rss', 'feed'].includes(key)) parsedRss = val;
    }
  }

  if (!parsedName || !parsedUrl) {
    const urlLines = lines.filter((l) => /^https?:\/\//i.test(l));
    const nonUrlLines = lines.filter((l) => !/^https?:\/\//i.test(l));

    if (!parsedName && nonUrlLines.length > 0) {
      parsedName = nonUrlLines[0];
    }
    if (!parsedUrl && urlLines.length > 0) {
      parsedUrl = urlLines[0];
    }
    if (!parsedDesc && nonUrlLines.length > 1) {
      parsedDesc = nonUrlLines.slice(1).join(' ');
    }
  }

  const isValidUrl = /^https?:\/\//i.test(parsedUrl);
  const isValidName = parsedName.trim().length > 0;
  const isValidDesc = parsedDesc.trim().length > 0;

  if (!isValidName || !isValidUrl || !isValidDesc) {
    return {
      name: isValidName
        ? parsedName.trim().slice(0, 50)
        : `申请站点-${Math.random().toString(36).slice(2, 7)}`,
      url: isValidUrl ? parsedUrl.trim().slice(0, 255) : 'https://pending-parse.local',
      description: text.trim().slice(0, 1000),
      avatar: parsedAvatar ? parsedAvatar.slice(0, 255) : undefined,
      screenshot: parsedScreenshot ? parsedScreenshot.slice(0, 255) : undefined,
      rss: parsedRss ? parsedRss.slice(0, 255) : undefined,
    };
  }

  return {
    name: parsedName.trim().slice(0, 50),
    url: parsedUrl.trim().slice(0, 255),
    description: parsedDesc.trim().slice(0, 1000),
    avatar: parsedAvatar ? parsedAvatar.slice(0, 255) : undefined,
    screenshot: parsedScreenshot ? parsedScreenshot.slice(0, 255) : undefined,
    rss: parsedRss ? parsedRss.slice(0, 255) : undefined,
  };
}

export function ApplyLinkForm({ secondaryActions }: ApplyLinkFormProps) {
  const t = useTranslations('Links');
  const locale = useLocale();
  const baseId = useId();

  const headingId = `${baseId}-heading`;
  const nameId = `${baseId}-name`;
  const urlId = `${baseId}-url`;
  const descId = `${baseId}-desc`;
  const avatarId = `${baseId}-avatar`;
  const screenshotId = `${baseId}-screenshot`;
  const rssId = `${baseId}-rss`;
  const emailId = `${baseId}-email`;
  const rawTextId = `${baseId}-raw`;
  const captchaId = `${baseId}-captcha`;
  const honeypotId = `${baseId}-hp`;

  // Form state
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [avatar, setAvatar] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('friend');
  const [rss, setRss] = useState('');
  const [screenshot, setScreenshot] = useState('');
  const [email, setEmail] = useState('');

  // Raw paste mode state
  const [isRawMode, setIsRawMode] = useState(false);
  const [rawText, setRawText] = useState('');

  // Math Captcha state (deterministic initial values for SSR hydration, randomized on mount)
  const [captcha, setCaptcha] = useState<{ a: number; b: number }>({ a: 3, b: 4 });
  const [captchaInput, setCaptchaInput] = useState('');

  const refreshCaptcha = useCallback(() => {
    setCaptcha({
      a: Math.floor(Math.random() * 9) + 1,
      b: Math.floor(Math.random() * 9) + 1,
    });
    setCaptchaInput('');
  }, []);

  // Honeypot for bots (must stay empty)
  const [honeypot, setHoneypot] = useState('');
  const timingTokenRef = useRef<number>(0);

  // Status & Feedback
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{ action: string } | null>(null);
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  const applyMutation = trpc.link.applyLink.useMutation();

  useEffect(() => {
    timingTokenRef.current = Date.now();
    refreshCaptcha();
  }, [refreshCaptcha]);

  const handleAvatarChange = (value: string) => {
    setAvatar(value);
    setAvatarLoadError(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    let submitName = name.trim();
    let submitUrl = url.trim();
    let submitDesc = description.trim();
    let submitAvatar = avatar.trim() || undefined;
    let submitScreenshot = screenshot.trim() || undefined;
    let submitRss = rss.trim() || undefined;

    if (isRawMode) {
      if (!rawText.trim()) {
        setErrorMessage(t('applyModal.errors.descRequired'));
        return;
      }
      const parsed = parseRawLinkText(rawText);
      submitName = parsed.name;
      submitUrl = parsed.url;
      submitDesc = parsed.description;
      submitAvatar = parsed.avatar;
      submitScreenshot = parsed.screenshot;
      submitRss = parsed.rss;
    } else {
      if (!submitName) {
        setErrorMessage(t('applyModal.errors.nameRequired'));
        return;
      }
      if (!submitUrl) {
        setErrorMessage(t('applyModal.errors.urlRequired'));
        return;
      }
      if (!/^https?:\/\//i.test(submitUrl)) {
        setErrorMessage(t('applyModal.errors.invalidUrl'));
        return;
      }
      if (!submitDesc) {
        setErrorMessage(t('applyModal.errors.descRequired'));
        return;
      }
    }

    const answer = Number.parseInt(captchaInput.trim(), 10);
    const expected = captcha.a + captcha.b;
    if (Number.isNaN(answer) || answer !== expected) {
      setErrorMessage(t('applyModal.errors.invalidCaptcha'));
      refreshCaptcha();
      return;
    }

    try {
      const res = await applyMutation.mutateAsync({
        name: submitName,
        url: submitUrl,
        avatar: submitAvatar,
        description: submitDesc,
        category,
        rss: submitRss,
        screenshot: submitScreenshot,
        email: email.trim() || undefined,
        locale,
        captchaAnswer: answer,
        captchaExpected: expected,
        honeypot,
        timingToken: timingTokenRef.current,
      });

      if (!res.success) {
        if (res.error === 'INVALID_CAPTCHA') {
          setErrorMessage(t('applyModal.errors.invalidCaptcha'));
          refreshCaptcha();
        } else if (res.error === 'BOT_DETECTED') {
          setErrorMessage(t('applyModal.errors.botDetected'));
        } else if (res.error === 'SUBMISSION_TOO_FAST') {
          setErrorMessage(t('applyModal.errors.submissionTooFast'));
        } else if (res.error === 'RATE_LIMIT_EXCEEDED') {
          setErrorMessage(t('applyModal.errors.rateLimitExceeded'));
        } else {
          setErrorMessage(t('applyModal.errors.default'));
        }
        return;
      }

      setSuccessInfo({ action: res.action });
    } catch {
      setErrorMessage(t('applyModal.errors.default'));
    }
  };

  const handleReset = () => {
    setName('');
    setUrl('');
    setAvatar('');
    setAvatarLoadError(false);
    setDescription('');
    setCategory('friend');
    setRss('');
    setScreenshot('');
    setEmail('');
    setRawText('');
    setIsRawMode(false);
    setHoneypot('');
    setErrorMessage(null);
    setSuccessInfo(null);
    timingTokenRef.current = Date.now();
    refreshCaptcha();
  };

  const validPreviewAvatar = /^https?:\/\/.+\..+/i.test(avatar.trim()) && !avatarLoadError;

  return (
    <div className="border-t border-compat pt-6 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[rgba(107,142,201,0.1)] text-[var(--portal-color-primary)]">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3
                id={headingId}
                className="text-base sm:text-lg font-bold text-[var(--portal-color-text)]"
              >
                {t('applyModal.title')}
              </h3>
              <button
                type="button"
                aria-pressed={isRawMode}
                onClick={() => {
                  setIsRawMode(!isRawMode);
                  setErrorMessage(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--portal-color-primary)]/30 bg-[var(--portal-color-primary-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--portal-color-primary)] hover:bg-[var(--portal-color-primary)] hover:text-white transition-all cursor-pointer select-none"
              >
                {isRawMode ? (
                  <FileText className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Zap className="h-3 w-3" aria-hidden="true" />
                )}
                <span>
                  {isRawMode ? t('applyModal.standardFormMode') : t('applyModal.rawModeToggle')}
                </span>
              </button>
            </div>
            <p className="text-xs text-[var(--portal-color-text-secondary)]">
              {t('applyModal.subtitle')}
            </p>
          </div>
        </div>
      </div>

      {/* Success View */}
      {successInfo ? (
        <output aria-live="polite" className="block py-6 sm:py-8 text-center space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-500">
            <Check className="h-8 w-8" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h4 className="text-lg font-bold text-[var(--portal-color-text)]">
              {t('applyModal.successTitle')}
            </h4>
            <p className="text-xs sm:text-sm text-[var(--portal-color-text-secondary)] max-w-md mx-auto leading-relaxed">
              {successInfo.action === 'updated'
                ? t('applyModal.updateSuccessDesc')
                : t('applyModal.successDesc')}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center justify-center rounded-xl bg-[var(--portal-color-primary)] text-white px-6 py-2.5 text-xs sm:text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer shadow-xs"
            >
              {t('applyModal.applyAgain')}
            </button>
            {secondaryActions}
          </div>
        </output>
      ) : (
        /* Inline Form View */
        <form onSubmit={handleSubmit} aria-labelledby={headingId} className="space-y-4">
          {/* Error banner */}
          {errorMessage && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl bg-red-500/10 border border-red-500/20 p-3 text-xs text-red-600 dark:text-red-400"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1 leading-snug">{errorMessage}</span>
            </div>
          )}

          {/* Honeypot hidden input for anti-bot trap */}
          <div className="hidden" aria-hidden="true">
            <label htmlFor={honeypotId}>Leave this empty</label>
            <input
              id={honeypotId}
              name="website_url_hp"
              type="text"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
            />
          </div>

          {isRawMode ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor={rawTextId} className="sr-only">
                  {t('applyModal.rawModeToggle')}
                </label>
                <div className="relative">
                  <textarea
                    id={rawTextId}
                    name="rawText"
                    rows={8}
                    required
                    maxLength={2000}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder={t('applyModal.rawPastePlaceholder')}
                    className="w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-bg)] p-3 pb-6 text-xs font-mono text-[var(--portal-color-text)] outline-none focus:border-[var(--portal-color-primary)] user-invalid:border-red-500/70 transition-all resize-y leading-relaxed"
                  />
                  <span className="absolute right-3 bottom-2.5 text-[10px] text-[var(--portal-color-text-tertiary)] font-mono pointer-events-none select-none">
                    {rawText.length}/2000
                  </span>
                </div>
              </div>

              {/* Submitter Email & Math Captcha (2 columns on desktop) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label htmlFor={emailId} className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--portal-color-text)] shrink-0 whitespace-nowrap">
                    {t('applyModal.email')}
                  </span>
                  <input
                    id={emailId}
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    maxLength={100}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t('applyModal.emailPlaceholder')}
                    className={INPUT_CLASS}
                  />
                </label>

                <div className="flex items-center gap-2">
                  <label
                    htmlFor={captchaId}
                    className="text-xs font-semibold text-[var(--portal-color-text)] shrink-0 whitespace-nowrap"
                  >
                    {t('applyModal.captcha')}{' '}
                    <span className="text-red-500" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <div className="flex flex-1 items-center gap-2 rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-bg)] px-3 py-2 text-xs font-mono text-[var(--portal-color-text)] outline-none focus-within:border-[var(--portal-color-primary)] transition-all">
                    <span className="text-xs font-mono font-bold text-[var(--portal-color-primary)] select-none shrink-0 tracking-wider">
                      {captcha.a} + {captcha.b} =
                    </span>
                    <input
                      id={captchaId}
                      name="captcha"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      autoComplete="off"
                      enterKeyHint="done"
                      required
                      value={captchaInput}
                      onChange={(e) => setCaptchaInput(e.target.value)}
                      placeholder={t('applyModal.captchaPlaceholder')}
                      className="min-w-0 flex-1 bg-transparent border-0 p-0 text-xs font-mono text-[var(--portal-color-text)] placeholder:text-[var(--portal-color-text-tertiary)] outline-none"
                    />
                    <button
                      type="button"
                      onClick={refreshCaptcha}
                      className="inline-flex items-center gap-1 text-[10px] text-[var(--portal-color-text-tertiary)] hover:text-[var(--portal-color-primary)] transition-colors cursor-pointer shrink-0 ml-auto"
                      title={t('applyModal.refreshCaptchaTitle')}
                    >
                      <RotateCw className="h-3 w-3" aria-hidden="true" />
                      <span>{t('applyModal.refreshCaptcha')}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Site Name (Required) */}
                <label htmlFor={nameId} className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--portal-color-text)] shrink-0 w-14 sm:w-16">
                    {t('selfFields.name')}{' '}
                    <span className="text-red-500" aria-hidden="true">
                      *
                    </span>
                  </span>
                  <div className="relative flex-1 min-w-0">
                    <input
                      id={nameId}
                      name="name"
                      type="text"
                      required
                      enterKeyHint="next"
                      maxLength={50}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={t('applyModal.namePlaceholder')}
                      className={`${INPUT_CLASS} pr-11`}
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-[var(--portal-color-text-tertiary)] font-mono pointer-events-none">
                      {name.length}/50
                    </span>
                  </div>
                </label>

                {/* Site URL (Required) */}
                <label htmlFor={urlId} className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--portal-color-text)] shrink-0 w-14 sm:w-16">
                    {t('selfFields.url')}{' '}
                    <span className="text-red-500" aria-hidden="true">
                      *
                    </span>
                  </span>
                  <input
                    id={urlId}
                    name="url"
                    type="url"
                    inputMode="url"
                    autoComplete="url"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    required
                    maxLength={255}
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://yourdomain.com"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
              </div>

              {/* Description (Required) */}
              <label htmlFor={descId} className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[var(--portal-color-text)] shrink-0 w-14 sm:w-16">
                  {t('selfFields.desc')}{' '}
                  <span className="text-red-500" aria-hidden="true">
                    *
                  </span>
                </span>
                <div className="relative flex-1 min-w-0">
                  <input
                    id={descId}
                    name="description"
                    type="text"
                    required
                    enterKeyHint="next"
                    maxLength={200}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t('applyModal.descPlaceholder')}
                    className={`${INPUT_CLASS} pr-14`}
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-[var(--portal-color-text-tertiary)] font-mono pointer-events-none">
                    {description.length}/200
                  </span>
                </div>
              </label>

              {/* Avatar URL & Screenshot URL (2 columns, inline label) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label htmlFor={avatarId} className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--portal-color-text)] shrink-0 w-14 sm:w-16">
                    {t('selfFields.avatar')}
                  </span>
                  <input
                    id={avatarId}
                    name="avatar"
                    type="url"
                    inputMode="url"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    maxLength={255}
                    value={avatar}
                    onChange={(e) => handleAvatarChange(e.target.value)}
                    placeholder="https://yourdomain.com/avatar.png"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>

                <label htmlFor={screenshotId} className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--portal-color-text)] shrink-0 w-14 sm:w-16">
                    {t('selfFields.screenshot')}
                  </span>
                  <input
                    id={screenshotId}
                    name="screenshot"
                    type="url"
                    inputMode="url"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    maxLength={255}
                    value={screenshot}
                    onChange={(e) => setScreenshot(e.target.value)}
                    placeholder="https://yourdomain.com/screenshot.png"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
              </div>

              {/* RSS & Email (2 columns, inline label) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label htmlFor={rssId} className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--portal-color-text)] shrink-0 w-14 sm:w-16">
                    {t('selfFields.rss')}
                  </span>
                  <input
                    id={rssId}
                    name="rss"
                    type="url"
                    inputMode="url"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    maxLength={255}
                    value={rss}
                    onChange={(e) => setRss(e.target.value)}
                    placeholder="https://yourdomain.com/feed.xml"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>

                <label htmlFor={emailId} className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--portal-color-text)] shrink-0 w-14 sm:w-16">
                    {t('applyModal.email')}
                  </span>
                  <input
                    id={emailId}
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    maxLength={100}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="your-email@example.com"
                    className={INPUT_CLASS}
                  />
                </label>
              </div>

              {/* Live Preview & Math Captcha Section (always rendered to avoid CLS) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2">
                {/* Left: Live Preview Card */}
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-semibold text-[var(--portal-color-text-tertiary)] uppercase tracking-wider">
                    {t('applyModal.previewTitle')}
                  </span>
                  <div className="flex items-center gap-3.5 rounded-2xl border border-compat bg-[var(--portal-color-bg)] p-3.5 shadow-2xs h-[72px]">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--portal-color-primary-soft)] border border-compat text-[var(--portal-color-primary)] font-bold text-xs">
                      {validPreviewAvatar ? (
                        <img
                          src={avatar.trim()}
                          alt={name || t('applyModal.previewDefaultName')}
                          onError={() => setAvatarLoadError(true)}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span>{name ? name.slice(0, 2).toUpperCase() : '?'}</span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-semibold text-xs sm:text-sm text-[var(--portal-color-text)] truncate">
                          {name || t('applyModal.previewDefaultName')}
                        </h4>
                        {rss.trim() ? (
                          <div
                            title={`RSS: ${rss.trim()}`}
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-500/10 text-orange-500"
                          >
                            <Rss className="h-3 w-3" aria-hidden="true" />
                          </div>
                        ) : (
                          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--portal-color-surface)] text-[var(--portal-color-text-tertiary)]">
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--portal-color-text-secondary)] truncate mt-0.5">
                        {description || t('applyModal.previewDefaultDesc')}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Right: Math Captcha Anti-bot Challenge */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor={captchaId}
                      className="block text-[11px] font-semibold text-[var(--portal-color-text-tertiary)] uppercase tracking-wider"
                    >
                      {t('applyModal.captcha')}{' '}
                      <span className="text-red-500" aria-hidden="true">
                        *
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={refreshCaptcha}
                      className="inline-flex items-center gap-1 text-[10px] text-[var(--portal-color-text-tertiary)] hover:text-[var(--portal-color-primary)] transition-colors cursor-pointer"
                      title={t('applyModal.refreshCaptchaTitle')}
                    >
                      <RotateCw className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>{t('applyModal.refreshCaptcha')}</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-3 rounded-2xl border border-compat bg-[var(--portal-color-bg)] px-4 py-3.5 shadow-2xs h-[72px] focus-within:border-[var(--portal-color-primary)] transition-colors">
                    <span className="text-sm font-mono font-bold text-[var(--portal-color-primary)] select-none shrink-0 tracking-wider">
                      {captcha.a} + {captcha.b} =
                    </span>
                    <input
                      id={captchaId}
                      name="captcha"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      autoComplete="off"
                      enterKeyHint="done"
                      required
                      value={captchaInput}
                      onChange={(e) => setCaptchaInput(e.target.value)}
                      placeholder={t('applyModal.captchaPlaceholder')}
                      className="w-full bg-transparent border-0 p-0 text-xs font-mono text-[var(--portal-color-text)] placeholder:text-[var(--portal-color-text-tertiary)] outline-none"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Bottom Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-compat">
            {secondaryActions ? (
              <div className="flex flex-wrap items-center gap-3">{secondaryActions}</div>
            ) : (
              <div />
            )}
            <button
              type="submit"
              disabled={applyMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--portal-color-primary)] text-white px-5 py-2.5 text-xs sm:text-sm font-semibold hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-xs cursor-pointer ml-auto"
            >
              {applyMutation.isPending ? (
                <span>{t('applyModal.submitting')}</span>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('applyModal.submit')}</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
