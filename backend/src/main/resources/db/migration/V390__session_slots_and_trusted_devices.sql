-- ============================================================================
-- V390: Chống dùng chung tài khoản — tách khe 1 Web + 1 Mobile, quản lý tối đa
--       3 thiết bị tin cậy / 30 ngày (vượt ngưỡng xác minh OTP Email) và lưu jti
--       để cắt tức thời 0 giây phiên cùng khe khi đổi máy.
-- Tương thích ngược 100% cho Blue-Green deploy (chỉ thêm cột có DEFAULT/NULL và bảng mới).
-- ============================================================================

ALTER TABLE refresh_tokens
    ADD COLUMN IF NOT EXISTS slot VARCHAR(16) NOT NULL DEFAULT 'WEB',
    ADD COLUMN IF NOT EXISTS device_id VARCHAR(64),
    ADD COLUMN IF NOT EXISTS last_access_jti VARCHAR(64),
    ADD COLUMN IF NOT EXISTS revoke_reason VARCHAR(32);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_slot_active
    ON refresh_tokens (user_id, slot)
    WHERE revoked = false;

CREATE TABLE IF NOT EXISTS user_trusted_devices (
    id               BIGSERIAL PRIMARY KEY,
    user_id          BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id        VARCHAR(64)  NOT NULL,
    slot             VARCHAR(16)  NOT NULL,
    device_label     VARCHAR(120),
    last_ip          VARCHAR(64),
    first_trusted_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_trusted_devices_user_device UNIQUE (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_user_trusted_devices_user_seen
    ON user_trusted_devices (user_id, last_seen_at DESC);
