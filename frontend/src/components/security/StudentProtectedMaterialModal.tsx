'use client'

import * as React from 'react'
import type { Material } from '@/lib/materialApi'
import { TkModal, GaBtn } from '@/components/ui-v2'
import { currentUiLocale } from '@/lib/i18n/clientLocale'
import type { UiLocale } from '@/lib/i18n/format'
import { ContentProtectionBoundary } from './ContentProtectionBoundary'

const LABELS: Record<UiLocale, { close: string }> = {
  vi: { close: 'Đóng' },
  en: { close: 'Close' },
  de: { close: 'Schließen' },
}

function pdfNoToolbarUrl(rawUrl: string): string {
  const base = rawUrl.split('#')[0]
  return `${base}#toolbar=0&navpanes=0&scrollbar=1`
}

export function canPreviewInlineProtected(kind: Material['kind']): boolean {
  return kind === 'PDF' || kind === 'IMAGE' || kind === 'AUDIO' || kind === 'VIDEO'
}

export function StudentProtectedMaterialModal({
  material,
  resolvedUrl,
  onClose,
}: {
  material: Material | null
  resolvedUrl: string | null
  onClose: () => void
}) {
  const open = Boolean(material && resolvedUrl)
  const copy = LABELS[currentUiLocale()]

  return (
    <TkModal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      size="lg"
      title={material?.title}
      footer={
        <GaBtn variant="ink" onClick={onClose}>
          {copy.close}
        </GaBtn>
      }
    >
      {material && resolvedUrl && (
        <ContentProtectionBoundary mode="strict" watermarkContext={`Material #${material.id}`}>
          <div className="select-none" onContextMenu={(e) => e.preventDefault()}>
            {material.kind === 'PDF' && (
              <iframe
                src={pdfNoToolbarUrl(resolvedUrl)}
                title={material.title}
                className="h-[68vh] w-full rounded-ga border border-ga-line bg-ga-surface"
              />
            )}
            {material.kind === 'IMAGE' && (
              // eslint-disable-next-line @next/next/no-img-element -- URL presigned R2 ngắn hạn
              <img
                src={resolvedUrl}
                alt={material.title}
                draggable={false}
                className="mx-auto max-h-[68vh] w-auto max-w-full select-none rounded-ga"
              />
            )}
            {material.kind === 'AUDIO' && (
              <audio
                src={resolvedUrl}
                controls
                controlsList="nodownload noplaybackrate"
                onContextMenu={(e) => e.preventDefault()}
                className="w-full"
              />
            )}
            {material.kind === 'VIDEO' && (
              <video
                src={resolvedUrl}
                controls
                controlsList="nodownload noplaybackrate"
                disablePictureInPicture
                onContextMenu={(e) => e.preventDefault()}
                className="max-h-[68vh] w-full rounded-ga bg-ga-ink"
              />
            )}
          </div>
        </ContentProtectionBoundary>
      )}
    </TkModal>
  )
}
