package com.deutschflow.ads;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * Cấu hình server-driven cho cơ chế quảng cáo tự nuôi app (Wave 3).
 *
 * <p>Mặc định {@code enabled = false} (tắt hoàn toàn) cho tới khi ứng dụng đạt ngưỡng DAU Free
 * và có bản native mobile tích hợp SDK quảng cáo + UMP/ATT. Toàn bộ thông số quy đổi token và
 * trần ngày có thể chỉnh qua env/config mà không cần build lại app.
 */
@Getter
@Setter
@Component
@ConfigurationProperties(prefix = "app.ads")
public class AdsProperties {

    /** Kill-switch tổng: false = tắt hoàn toàn Rewarded & Interstitial trên mọi client. */
    private boolean enabled = false;

    /** Số token AI thưởng cho mỗi lượt xem Rewarded Video (mặc định 8.000 — giữ biên gộp >= 40%). */
    private long rewardTokensPerView = 8_000L;

    /** Trần số lượt xem Rewarded Video mỗi ngày (theo lịch VN) để bảo vệ giá trị gói PRO. */
    private int rewardDailyCap = 5;

    /** TTL (phút) của một session nonce cấp trước khi mở quảng cáo. */
    private int sessionTtlMinutes = 10;

    /** Bật/tắt Interstitial (GĐ 2 sau khi Rewarded ổn định). */
    private boolean interstitialEnabled = false;

    /** Thời gian chờ tối thiểu giữa 2 lần hiện Interstitial (giây, mặc định 15 phút). */
    private int interstitialCooldownSec = 900;

    /** Trần số Interstitial mỗi ngày. */
    private int interstitialDailyCap = 3;

    /** Endpoint public key chính thức của Google AdMob SSV. */
    private String admobVerifierKeysUrl = "https://www.gstatic.com/admob/reward/verifier-keys.json";

    /** Unit IDs phân phát từ server (rỗng = client dùng Test IDs hoặc không mở). */
    private String iosRewardedUnitId = "";
    private String androidRewardedUnitId = "";
    private String iosInterstitialUnitId = "";
    private String androidInterstitialUnitId = "";
}
