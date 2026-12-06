'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { apiMessage, problemCode } from '@/lib/api'
import { deviceOtpApi, type DeviceOtpChallenge } from '@/lib/deviceOtpApi'
import type { AuthSession } from '@/lib/mfaApi'
import { GaBtn, GaCap } from '@/components/ui-v2'
import { AuthErrorBanner, GaOtpField } from '../authShared'

const RESEND_COOLDOWN_SEC = 45

export function DeviceOtpStep({
  challenge,
  onSession,
  onRestart,
}: {
  challenge: DeviceOtpChallenge
  onSession: (session: AuthSession) => Promise<void>
  onRestart: () => void
}) {
  const t = useTranslations('v2.auth.deviceOtp')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SEC)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setInterval(() => {
      setCooldown((s) => (s > 0 ? s - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldown])

  const submit = async (overrideCode?: string) => {
    const clean = (overrideCode ?? code).replace(/\s+/g, '')
    if (busy || clean.length !== 6) return
    setBusy(true)
    setError('')
    setInfo('')
    try {
      const session = await deviceOtpApi.verify(challenge.challengeToken, clean)
      await onSession(session)
    } catch (e: unknown) {
      const pCode = problemCode(e)
      if (pCode === 'DEVICE_OTP_EXPIRED') {
        setError(t('expired'))
      } else if (pCode === 'DEVICE_OTP_INVALID') {
        setError(t('invalid'))
      } else {
        setError(apiMessage(e))
      }
      setBusy(false)
    }
  }

  const handleResend = async () => {
    if (busy || cooldown > 0) return
    setBusy(true)
    setError('')
    setInfo('')
    try {
      await deviceOtpApi.resend(challenge.challengeToken)
      setInfo(t('resent', { email: challenge.emailHint }))
      setCooldown(RESEND_COOLDOWN_SEC)
    } catch (e: unknown) {
      setError(apiMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <GaCap className="mb-2.5 block">{t('cap')}</GaCap>
      <h1 className="m-0 mb-2 font-ga-display text-ga-m-h1-m font-semibold text-ga-ink sm:text-ga-m-h1-t">
        {t('title')}
      </h1>
      <p className="m-0 mb-6 text-ga-body-lg text-ga-muted">
        {t('desc', { limit: challenge.trustedDeviceLimit, email: challenge.emailHint })}
      </p>

      {error && (
        <AuthErrorBanner>
          <strong>{error}</strong>
        </AuthErrorBanner>
      )}

      {info && !error && (
        <div
          className="mb-4 rounded-ga border px-4 py-3 text-ga-small text-ga-ink"
          style={{ background: 'var(--ga-yellow-soft)', borderColor: 'var(--ga-gold)' }}
          role="status"
        >
          {info}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
        noValidate
      >
        <div className="mb-5">
          <GaOtpField
            label={t('codeLabel')}
            value={code}
            onChange={(val) => {
              setCode(val)
              setError('')
            }}
            onComplete={(val) => {
              void submit(val)
            }}
            autoFocus
            disabled={busy}
          />
        </div>

        <GaBtn
          type="submit"
          variant="yellow"
          size="lg"
          className="ga-btn-gleam mb-3 w-full"
          loading={busy}
          disabled={busy || code.replace(/\s+/g, '').length !== 6}
        >
          {busy ? t('submitting') : t('submit')}
        </GaBtn>
      </form>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-ga-small">
        <button
          type="button"
          onClick={() => void handleResend()}
          disabled={busy || cooldown > 0}
          className="ga-ui font-semibold text-ga-ink underline disabled:cursor-not-allowed disabled:no-underline disabled:opacity-50"
        >
          {cooldown > 0 ? t('resendIn', { seconds: cooldown }) : t('resend')}
        </button>

        <button
          type="button"
          onClick={onRestart}
          disabled={busy}
          className="ga-ui text-ga-muted underline hover:text-ga-ink"
        >
          {t('backToLogin')}
        </button>
      </div>
    </div>
  )
}
