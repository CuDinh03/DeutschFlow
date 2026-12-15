import { buildLlmsFullTxt } from '@/lib/llmsTxt'

/** `/llms-full.txt` — bản markdown mở rộng phục vụ AI Citation (Wave 1, W1-5). */
export const dynamic = 'force-static'

export function GET(): Response {
  return new Response(buildLlmsFullTxt(), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  })
}
