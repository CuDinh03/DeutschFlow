/**
 * Hằng số dùng chung giữa Edge Middleware (`src/middleware.ts`) và Server Component gốc (`src/app/layout.tsx`)
 * để xác thực quyền chụp/quay màn hình & chỉnh sửa giao diện duy nhất của Chủ dự án (ADMIN đã qua 2FA).
 */
export const OWNER_CAPTURE_COOKIE = 'df_owner_capture'
export const OWNER_CAPTURE_HEADER = 'x-df-owner-capture'
