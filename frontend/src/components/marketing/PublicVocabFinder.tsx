'use client'

import * as React from 'react'
import Link from 'next/link'
import { ArrowRight, Eye, EyeOff, Search } from 'lucide-react'

export type GermanArticle = 'der' | 'die' | 'das' | 'other'

export interface PublicVocabEntry {
  id: string
  de: string
  vi: string
  article: GermanArticle
  occupationCode: string
  occupationLabel: string
  guideSlug: string
}

export function detectArticle(de: string): GermanArticle {
  const first = de.trim().toLowerCase().split(/[\s/]+/)[0]
  if (first === 'der' || first === 'die' || first === 'das') return first
  return 'other'
}

const ARTICLE_STYLES: Record<GermanArticle, string> = {
  der: 'border-ga-navy bg-ga-blue-soft text-ga-navy',
  die: 'border-ga-red bg-ga-red-soft text-ga-red',
  das: 'border-ga-green bg-ga-green-soft text-ga-green',
  other: 'border-ga-border bg-ga-surface-2 text-ga-muted',
}

function fold(s: string): string {
  return s
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
}

export function PublicVocabFinder({
  entries,
  occupations,
}: {
  entries: PublicVocabEntry[]
  occupations: { code: string; label: string }[]
}) {
  const [query, setQuery] = React.useState('')
  const [article, setArticle] = React.useState<'all' | 'der' | 'die' | 'das'>('all')
  const [occupation, setOccupation] = React.useState<string>('all')
  const [hideMeaning, setHideMeaning] = React.useState(false)
  const [revealedIds, setRevealedIds] = React.useState<Record<string, boolean>>({})

  const filtered = React.useMemo(() => {
    const q = fold(query.trim())
    return entries.filter((item) => {
      if (article !== 'all' && item.article !== article) return false
      if (occupation !== 'all' && item.occupationCode !== occupation) return false
      if (!q) return true
      return fold(item.de).includes(q) || fold(item.vi).includes(q) || fold(item.occupationLabel).includes(q)
    })
  }, [entries, query, article, occupation])

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <section aria-label="Bộ lọc và danh sách từ vựng nghề">
      {/* Thanh tìm kiếm & lọc */}
      <div className="rounded-ga-xl border border-ga-border-strong bg-ga-card p-5 shadow-ga-sm sm:p-6">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="relative">
            <label htmlFor="public-vocab-search" className="sr-only">
              Tìm từ tiếng Đức hoặc nghĩa tiếng Việt
            </label>
            <Search
              size={16}
              aria-hidden
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ga-muted"
            />
            <input
              id="public-vocab-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Gõ từ tiếng Đức (vd: Schicht, Befund, Teig) hoặc nghĩa tiếng Việt…"
              className="min-h-11 w-full rounded-ga-sm border border-ga-line bg-ga-bg pl-10 pr-4 text-ga-small text-ga-ink outline-none placeholder:text-ga-subtle focus:border-ga-ink focus:ring-2 focus:ring-ga-focus"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setHideMeaning((v) => !v)
              setRevealedIds({})
            }}
            aria-pressed={hideMeaning}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-ga-pill border border-ga-border-strong bg-ga-surface-2 px-4 text-ga-small font-semibold text-ga-ink transition-colors hover:border-ga-ink"
          >
            {hideMeaning ? <Eye size={15} aria-hidden /> : <EyeOff size={15} aria-hidden />}
            {hideMeaning ? 'Hiện tất cả nghĩa' : 'Chế độ tự nhẩm'}
          </button>
        </div>

        {/* Lọc mạo từ der / die / das */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-ga-caption font-semibold text-ga-muted">Mạo từ:</span>
          {(['all', 'der', 'die', 'das'] as const).map((a) => {
            const active = article === a
            return (
              <button
                key={a}
                type="button"
                onClick={() => setArticle(a)}
                aria-pressed={active}
                className={`min-h-9 rounded-ga-pill border px-3.5 text-ga-caption font-semibold transition-colors ${
                  active
                    ? 'border-ga-ink bg-ga-ink text-ga-bg'
                    : 'border-ga-border bg-ga-bg text-ga-ink hover:border-ga-ink'
                }`}
              >
                {a === 'all' ? 'Tất cả' : a}
              </button>
            )
          })}
        </div>

        {/* Lọc theo nghề */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-ga-caption font-semibold text-ga-muted">Nghề:</span>
          <button
            type="button"
            onClick={() => setOccupation('all')}
            aria-pressed={occupation === 'all'}
            className={`min-h-9 rounded-ga-pill border px-3.5 text-ga-caption font-semibold transition-colors ${
              occupation === 'all'
                ? 'border-ga-ink bg-ga-yellow text-ga-ink'
                : 'border-ga-border bg-ga-bg text-ga-ink hover:border-ga-ink'
            }`}
          >
            Tất cả ({entries.length})
          </button>
          {occupations.map((o) => {
            const active = occupation === o.code
            return (
              <button
                key={o.code}
                type="button"
                onClick={() => setOccupation(o.code)}
                aria-pressed={active}
                className={`min-h-9 rounded-ga-pill border px-3.5 text-ga-caption font-semibold transition-colors ${
                  active
                    ? 'border-ga-ink bg-ga-yellow text-ga-ink'
                    : 'border-ga-border bg-ga-bg text-ga-ink hover:border-ga-ink'
                }`}
              >
                {o.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Kết quả */}
      <p className="mt-5 text-ga-small text-ga-muted">
        Đang hiển thị <span className="font-semibold text-ga-ink">{filtered.length}</span> / {entries.length} từ vựng nghề đã duyệt.
      </p>

      {filtered.length === 0 ? (
        <div className="mt-4 rounded-ga-lg border border-ga-border bg-ga-card p-8 text-center">
          <p className="text-ga-body font-semibold text-ga-ink">Không tìm thấy từ nào khớp bộ lọc.</p>
          <p className="mt-1 text-ga-small text-ga-muted">Thử xóa từ khóa tìm kiếm hoặc chọn lại “Tất cả”.</p>
        </div>
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const isHidden = hideMeaning && !revealedIds[item.id]
            return (
              <li
                key={item.id}
                className="flex flex-col justify-between rounded-ga-lg border border-ga-border bg-ga-card p-4 shadow-ga-sm"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-ga-pill border px-2.5 py-0.5 text-ga-eyebrow font-bold ${ARTICLE_STYLES[item.article]}`}
                    >
                      {item.article === 'other' ? 'cụm từ' : item.article}
                    </span>
                    <Link
                      href={`/cam-nang/${item.guideSlug}/`}
                      className="text-ga-caption text-ga-muted underline decoration-ga-yellow decoration-2 underline-offset-4 hover:text-ga-ink"
                    >
                      {item.occupationLabel}
                    </Link>
                  </div>
                  <p lang="de" className="mt-3 font-ga-display text-ga-h3 text-ga-ink">
                    {item.de}
                  </p>
                  {isHidden ? (
                    <button
                      type="button"
                      onClick={() => toggleReveal(item.id)}
                      className="mt-2 inline-flex min-h-8 items-center rounded-ga-sm border border-dashed border-ga-border-strong bg-ga-surface-2 px-3 text-ga-caption font-medium text-ga-muted hover:text-ga-ink"
                    >
                      Bấm để xem nghĩa tiếng Việt
                    </button>
                  ) : (
                    <p className="mt-1.5 text-ga-small text-ga-muted">{item.vi}</p>
                  )}
                </div>

                <div className="mt-4 border-t border-ga-border pt-3">
                  <Link
                    href={`/phong-van/${item.occupationCode}/`}
                    className="inline-flex items-center gap-1 text-ga-caption font-semibold text-ga-navy hover:underline"
                  >
                    Luyện phỏng vấn nghề này <ArrowRight size={12} aria-hidden />
                  </Link>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
