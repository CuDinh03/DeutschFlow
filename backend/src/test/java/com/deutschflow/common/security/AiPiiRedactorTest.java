package com.deutschflow.common.security;

import com.deutschflow.speaking.ai.AiChatCompletionResult;
import com.deutschflow.speaking.ai.ChatMessage;
import com.deutschflow.speaking.ai.GuardedOpenAiChatClient;
import com.deutschflow.speaking.ai.OpenAiChatClient;
import com.deutschflow.speaking.ai.TokenUsage;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@DisplayName("AiPiiRedactor & GuardedOpenAiChatClient — ẩn danh PII trước khi gọi LLM")
class AiPiiRedactorTest {

    private final AiPiiRedactor redactor = new AiPiiRedactor(true);

    @Test
    @DisplayName("ẩn danh email thật, SĐT Việt Nam/Đức, IBAN, CCCD 12 số và thẻ thanh toán hợp lệ Luhn")
    void redactsRealPersonalIdentifiers() {
        String essay = """
                Sehr geehrte Damen und Herren,
                meine E-Mail ist nguyen.van.an99@gmail.com und meine Handynummer in Vietnam ist 0987 654 321
                (oder +49 176 12345678 in Berlin).
                Bitte überweisen Sie die Kaution zurück auf DE89 3704 0044 0532 0130 00.
                Meine Ausweisnummer ist 001201012345 und Karte 4532 0151 1283 0366.
                """;

        String cleaned = redactor.redact(essay);

        assertThat(cleaned)
                .doesNotContain("nguyen.van.an99@gmail.com")
                .doesNotContain("0987 654 321")
                .doesNotContain("176 12345678")
                .doesNotContain("DE89 3704 0044 0532 0130 00")
                .doesNotContain("001201012345")
                .doesNotContain("4532 0151 1283 0366")
                .contains(AiPiiRedactor.SAFE_EMAIL)
                .contains(AiPiiRedactor.SAFE_PHONE)
                .contains(AiPiiRedactor.SAFE_IBAN)
                .contains(AiPiiRedactor.SAFE_ID)
                .contains(AiPiiRedactor.SAFE_CARD);
    }

    @Test
    @DisplayName("giữ nguyên ngày tháng, giờ, số tiền, mã bưu điện Đức 5 số và email mẫu @beispiel.de trong đề bài")
    void preservesGermanDatesPricesPostalCodesAndTextbookEmails() {
        String germanText = "Am 15.08.2026 um 14:30 Uhr zahle ich 350 Euro für die Wohnung in 10115 Berlin. "
                + "Schreiben Sie an info@beispiel.de oder kontakt@muster.de.";

        assertThat(redactor.redact(germanText)).isEqualTo(germanText);
    }

    @Test
    @DisplayName("GuardedOpenAiChatClient chỉ ẩn danh tin nhắn role=user, giữ nguyên system prompt và cấu trúc JSON")
    @SuppressWarnings("unchecked")
    void guardedClientRedactsUserTurnsOnly() {
        OpenAiChatClient delegate = mock(OpenAiChatClient.class);
        when(delegate.chatCompletion(anyList(), any(), anyDouble(), any(), anyBoolean()))
                .thenReturn(new AiChatCompletionResult("{\"ok\":true}", new TokenUsage(10, 5, 15, false), "groq", "m"));
        GuardedOpenAiChatClient guarded = new GuardedOpenAiChatClient(delegate, redactor);

        List<ChatMessage> input = List.of(
                new ChatMessage("system", "System rule with admin@internal-spec.org must stay untouched"),
                new ChatMessage("user", "Kontaktieren Sie mich unter minh@yahoo.com oder +84 912 345 678.")
        );

        guarded.chatCompletion(input, "llama", 0.2, 200, true);

        ArgumentCaptor<List<ChatMessage>> captor = ArgumentCaptor.forClass(List.class);
        verify(delegate).chatCompletion(captor.capture(), any(), anyDouble(), any(), anyBoolean());
        List<ChatMessage> sent = captor.getValue();
        assertThat(sent.get(0).content()).contains("admin@internal-spec.org");
        assertThat(sent.get(1).content())
                .doesNotContain("minh@yahoo.com")
                .doesNotContain("912 345 678")
                .contains(AiPiiRedactor.SAFE_EMAIL)
                .contains(AiPiiRedactor.SAFE_PHONE);
    }
}
