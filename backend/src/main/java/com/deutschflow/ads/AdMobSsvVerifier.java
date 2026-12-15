package com.deutschflow.ads;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

/**
 * Xác thực chữ ký ECDSA ({@code SHA256withECDSA}) của Google AdMob Server-Side Verification (SSV).
 *
 * <p>Theo đặc tả Google AdMob: chuỗi cần kiểm tra là toàn bộ phần raw query string đứng TRƯỚC
 * {@code &signature=} (UTF-8), chữ ký được mã hoá Base64URL (DER), và khóa công khai lấy từ
 * {@code https://www.gstatic.com/admob/reward/verifier-keys.json} theo {@code key_id} (cache 24h).
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AdMobSsvVerifier {

    private static final Duration KEY_CACHE_TTL = Duration.ofHours(24);

    private final AdsProperties props;
    private final ObjectMapper objectMapper;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();

    private volatile Map<String, PublicKey> cachedKeys = Collections.emptyMap();
    private volatile Instant cachedAt = Instant.EPOCH;

    /**
     * Xác thực toàn bộ callback AdMob SSV.
     *
     * @param rawQueryString {@code request.getQueryString()} nguyên bản chưa decode lại thứ tự
     * @param keyId          tham số {@code key_id}
     * @param signature      tham số {@code signature} (Base64URL)
     */
    public boolean verifyCallback(String rawQueryString, String keyId, String signature) {
        if (rawQueryString == null || keyId == null || keyId.isBlank() || signature == null || signature.isBlank()) {
            return false;
        }
        String payload = extractSignedPayload(rawQueryString);
        if (payload == null) {
            return false;
        }
        PublicKey key = resolvePublicKey(keyId);
        if (key == null) {
            return false;
        }
        return verifySignature(payload.getBytes(StandardCharsets.UTF_8), signature, key);
    }

    /** Trích phần query string đứng trước {@code &signature=} theo đặc tả Google AdMob SSV. */
    public static String extractSignedPayload(String rawQueryString) {
        if (rawQueryString == null) return null;
        int idx = rawQueryString.indexOf("&signature=");
        if (idx <= 0) return null;
        return rawQueryString.substring(0, idx);
    }

    /** Hàm thuần kiểm tra chữ ký {@code SHA256withECDSA} (dùng Base64URL hoặc Base64 chuẩn). */
    public static boolean verifySignature(byte[] content, String signatureBase64Url, PublicKey publicKey) {
        if (content == null || content.length == 0 || signatureBase64Url == null || publicKey == null) {
            return false;
        }
        try {
            byte[] sigBytes = decodeBase64Flexible(signatureBase64Url);
            Signature ecdsa = Signature.getInstance("SHA256withECDSA");
            ecdsa.initVerify(publicKey);
            ecdsa.update(content);
            return ecdsa.verify(sigBytes);
        } catch (Exception e) {
            return false;
        }
    }

    static PublicKey parseX509EcPublicKey(String base64Der) throws Exception {
        byte[] keyBytes = Base64.getDecoder().decode(base64Der.trim());
        return KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(keyBytes));
    }

    private PublicKey resolvePublicKey(String keyId) {
        Instant now = Instant.now();
        if (cachedKeys.isEmpty() || Duration.between(cachedAt, now).compareTo(KEY_CACHE_TTL) > 0) {
            refreshKeys();
        }
        PublicKey key = cachedKeys.get(keyId);
        if (key == null) {
            // Key rotation: thử làm mới 1 lần nếu không khớp keyId.
            refreshKeys();
            key = cachedKeys.get(keyId);
        }
        return key;
    }

    private synchronized void refreshKeys() {
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(props.getAdmobVerifierKeysUrl()))
                    .timeout(Duration.ofSeconds(5))
                    .GET()
                    .build();
            HttpResponse<String> res = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() != 200) {
                log.warn("[AdMob SSV] Không tải được verifier-keys.json: status={}", res.statusCode());
                return;
            }
            JsonNode root = objectMapper.readTree(res.body());
            JsonNode keysNode = root.path("keys");
            if (!keysNode.isArray()) return;

            Map<String, PublicKey> parsed = new HashMap<>();
            for (JsonNode item : keysNode) {
                String id = item.path("keyId").asText(null);
                String base64 = item.path("base64").asText(null);
                if (id != null && base64 != null && !base64.isBlank()) {
                    try {
                        parsed.put(id, parseX509EcPublicKey(base64));
                    } catch (Exception e) {
                        log.warn("[AdMob SSV] Bỏ qua keyId={} lỗi giải mã: {}", id, e.getMessage());
                    }
                }
            }
            if (!parsed.isEmpty()) {
                cachedKeys = Collections.unmodifiableMap(parsed);
                cachedAt = Instant.now();
            }
        } catch (Exception e) {
            log.warn("[AdMob SSV] Lỗi nạp bộ khóa xác thực Google: {}", e.getMessage());
        }
    }

    private static byte[] decodeBase64Flexible(String raw) {
        String s = raw.trim();
        if (s.indexOf('-') >= 0 || s.indexOf('_') >= 0) {
            return Base64.getUrlDecoder().decode(s);
        }
        return Base64.getDecoder().decode(s);
    }
}
