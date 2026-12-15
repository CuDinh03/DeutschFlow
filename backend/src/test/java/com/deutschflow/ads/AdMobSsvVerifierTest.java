package com.deutschflow.ads;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;

class AdMobSsvVerifierTest {

    @Test
    @DisplayName("extractSignedPayload tách đúng phần query trước &signature=")
    void extractSignedPayload_works() {
        String raw = "ad_network=5450213213286189855&ad_unit=123&custom_data=abc&transaction_id=tx1&user_id=42&signature=MEQCIA&key_id=1";
        assertThat(AdMobSsvVerifier.extractSignedPayload(raw))
                .isEqualTo("ad_network=5450213213286189855&ad_unit=123&custom_data=abc&transaction_id=tx1&user_id=42");
        assertThat(AdMobSsvVerifier.extractSignedPayload("no_sig_here=1")).isNull();
    }

    @Test
    @DisplayName("verifySignature chấp nhận chữ ký ECDSA P-256 hợp lệ và từ chối chữ ký giả / bị sửa payload")
    void verifySignature_validatesEcdsa() throws Exception {
        KeyPairGenerator kpg = KeyPairGenerator.getInstance("EC");
        kpg.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair kp = kpg.generateKeyPair();

        String payload = "custom_data=550e8400-e29b-41d4-a716-446655440000&transaction_id=tx-999&user_id=7";
        Signature signer = Signature.getInstance("SHA256withECDSA");
        signer.initSign(kp.getPrivate());
        signer.update(payload.getBytes(StandardCharsets.UTF_8));
        String sigUrl = Base64.getUrlEncoder().withoutPadding().encodeToString(signer.sign());

        assertThat(AdMobSsvVerifier.verifySignature(payload.getBytes(StandardCharsets.UTF_8), sigUrl, kp.getPublic()))
                .isTrue();

        String tampered = payload.replace("user_id=7", "user_id=8");
        assertThat(AdMobSsvVerifier.verifySignature(tampered.getBytes(StandardCharsets.UTF_8), sigUrl, kp.getPublic()))
                .isFalse();
        assertThat(AdMobSsvVerifier.verifySignature(payload.getBytes(StandardCharsets.UTF_8), "bad-sig", kp.getPublic()))
                .isFalse();
    }
}
