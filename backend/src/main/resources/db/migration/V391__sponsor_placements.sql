-- ============================================================
-- V391: Direct Sponsor / Native Partner Placements (Wave 2 — Tự Nuôi App)
--
-- Lưu các chiến dịch tài trợ ngữ cảnh (trung tâm luyện thi, đối tác du học nghề Đức,
-- dịch vụ tài khoản phong toả/bảo hiểm) hiển thị trên trang công khai chọn lọc
-- (/cam-nang/*, /hoc-nghe/, /phong-van/*) và slot đáy màn Hôm nay của học viên
-- gói Miễn phí (DEFAULT, hết trial, KHÔNG thuộc ORG).
--
-- Không seed đối tác giả; khi chưa có chiến dịch active, endpoint trả 204 và UI tự ẩn.
-- ============================================================

CREATE TABLE IF NOT EXISTS sponsor_placements (
    id              BIGSERIAL    PRIMARY KEY,
    slug            VARCHAR(80)  NOT NULL UNIQUE,
    sponsor_name    VARCHAR(120) NOT NULL,
    badge_label     VARCHAR(40)  NOT NULL DEFAULT 'Đối tác tài trợ',
    headline        VARCHAR(160) NOT NULL,
    body            VARCHAR(320) NOT NULL,
    cta_label       VARCHAR(60)  NOT NULL,
    target_url      VARCHAR(512) NOT NULL,
    surfaces        TEXT         NOT NULL,
    occupation_tags TEXT,
    priority        INT          NOT NULL DEFAULT 100,
    is_house_ad     BOOLEAN      NOT NULL DEFAULT FALSE,
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    starts_at       TIMESTAMPTZ,
    ends_at         TIMESTAMPTZ,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sponsor_placements_active
    ON sponsor_placements (is_active, is_house_ad, priority, id);

CREATE TABLE IF NOT EXISTS sponsor_events (
    id              BIGSERIAL   PRIMARY KEY,
    placement_id    BIGINT      NOT NULL REFERENCES sponsor_placements(id) ON DELETE CASCADE,
    event_type      VARCHAR(16) NOT NULL,
    surface         VARCHAR(32) NOT NULL,
    occupation_code VARCHAR(64),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_sponsor_event_type CHECK (event_type IN ('IMPRESSION', 'CLICK'))
);

CREATE INDEX IF NOT EXISTS idx_sponsor_events_placement_time
    ON sponsor_events (placement_id, event_type, created_at);
