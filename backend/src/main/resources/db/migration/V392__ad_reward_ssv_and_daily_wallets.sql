-- ============================================================
-- V392: Hạ tầng Rewarded Ad + Server-Side Verification (SSV) & Ví Ad theo ngày VN (Wave 3)
--
-- Tách biệt hoàn toàn khỏi user_ai_token_wallets (ví PRO/ULTRA):
--   1) ad_reward_sessions: cấp nonce UUID trước khi phát Rewarded Video (TTL 10 phút).
--   2) ad_reward_ledger: sổ cái bất biến với network_transaction_id UNIQUE chống replay SSV.
--   3) user_ad_daily_wallets: ví năng lượng quảng cáo theo (user_id, vn_day) — sang 00:00 giờ VN
--      tự làm mới về 0, không tích trữ vô hạn để không ăn mòn giá trị gói PRO.
--
-- Tắt mặc định qua app.ads.enabled=false cho tới khi DAU đạt ngưỡng & bản native có SDK quảng cáo.
-- ============================================================

CREATE TABLE IF NOT EXISTS ad_reward_sessions (
    id            UUID         PRIMARY KEY,
    user_id       BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    placement     VARCHAR(40)  NOT NULL,
    platform      VARCHAR(16)  NOT NULL,
    reward_type   VARCHAR(24)  NOT NULL DEFAULT 'AI_TOKENS',
    reward_tokens BIGINT       NOT NULL,
    status        VARCHAR(16)  NOT NULL DEFAULT 'ISSUED',
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    expires_at    TIMESTAMPTZ  NOT NULL,
    granted_at    TIMESTAMPTZ,
    CONSTRAINT chk_ad_session_status CHECK (status IN ('ISSUED', 'GRANTED', 'EXPIRED', 'REJECTED')),
    CONSTRAINT chk_ad_session_tokens CHECK (reward_tokens > 0)
);

CREATE INDEX IF NOT EXISTS idx_ad_reward_sessions_user_created
    ON ad_reward_sessions (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ad_reward_ledger (
    id                     BIGSERIAL    PRIMARY KEY,
    ad_network             VARCHAR(24)  NOT NULL DEFAULT 'ADMOB',
    network_transaction_id VARCHAR(128) NOT NULL UNIQUE,
    session_id             UUID         NOT NULL UNIQUE REFERENCES ad_reward_sessions(id) ON DELETE CASCADE,
    user_id                BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    vn_day                 DATE         NOT NULL,
    reward_type            VARCHAR(24)  NOT NULL DEFAULT 'AI_TOKENS',
    reward_tokens          BIGINT       NOT NULL,
    ad_unit_id             VARCHAR(128),
    ssv_key_id             VARCHAR(64),
    verified_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ad_reward_ledger_user_day
    ON ad_reward_ledger (user_id, vn_day);

CREATE TABLE IF NOT EXISTS user_ad_daily_wallets (
    user_id        BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    vn_day         DATE        NOT NULL,
    granted_tokens BIGINT      NOT NULL DEFAULT 0,
    spent_tokens   BIGINT      NOT NULL DEFAULT 0,
    reward_count   INT         NOT NULL DEFAULT 0,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, vn_day),
    CONSTRAINT chk_ad_wallet_nonneg CHECK (granted_tokens >= 0 AND spent_tokens >= 0 AND reward_count >= 0)
);
