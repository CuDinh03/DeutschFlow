package com.deutschflow.speaking.ai;

import com.deutschflow.ai.tier.TierSpec;
import com.deutschflow.common.security.AiPiiRedactor;
import com.deutschflow.common.security.support.SupportSessionContextHolder;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

/**
 * Bọc client chat {@code @Primary}:
 * <ol>
 *   <li>Mọi lời gọi trên một thread đang trong phiên hỗ trợ chỉ-đọc bị chặn
 *       ({@code SupportSessionReadOnlyException} → 403 {@code SUPPORT_SESSION_READ_ONLY}) TRƯỚC khi chạm provider.</li>
 *   <li>Ẩn danh dữ liệu cá nhân thật (SĐT, email thật, IBAN, CCCD, thẻ thanh toán) trên các tin nhắn {@code role=user}
 *       qua {@link AiPiiRedactor} trước khi gửi ra đối tác AI bên ngoài (Groq / Fireworks / OpenAI / 9Router).</li>
 * </ol>
 */
public class GuardedOpenAiChatClient implements OpenAiChatClient {

    private final OpenAiChatClient delegate;
    private final AiPiiRedactor piiRedactor;

    public GuardedOpenAiChatClient(OpenAiChatClient delegate) {
        this(delegate, new AiPiiRedactor(true));
    }

    public GuardedOpenAiChatClient(OpenAiChatClient delegate, AiPiiRedactor piiRedactor) {
        this.delegate = delegate;
        this.piiRedactor = piiRedactor;
    }

    /** Client thật bên dưới (test / chẩn đoán). */
    public OpenAiChatClient delegate() {
        return delegate;
    }

    private static void guard() {
        SupportSessionContextHolder.assertNotSupportSession("chat");
    }

    private List<ChatMessage> sanitizeUserMessages(List<ChatMessage> messages) {
        if (messages == null || messages.isEmpty() || piiRedactor == null || !piiRedactor.isEnabled()) {
            return messages;
        }
        List<ChatMessage> copy = null;
        for (int i = 0; i < messages.size(); i++) {
            ChatMessage msg = messages.get(i);
            if (msg != null && "user".equalsIgnoreCase(msg.role()) && msg.content() != null) {
                String redacted = piiRedactor.redact(msg.content());
                if (!redacted.equals(msg.content())) {
                    if (copy == null) {
                        copy = new ArrayList<>(messages);
                    }
                    copy.set(i, new ChatMessage(msg.role(), redacted));
                }
            }
        }
        return copy != null ? List.copyOf(copy) : messages;
    }

    @Override
    public AiChatCompletionResult chatCompletion(List<ChatMessage> messages, String model, double temperature,
                                                 Integer maxTokens, boolean forceJson) {
        guard();
        return delegate.chatCompletion(sanitizeUserMessages(messages), model, temperature, maxTokens, forceJson);
    }

    @Override
    public AiChatCompletionResult chatCompletion(List<ChatMessage> messages, String model, double temperature,
                                                 Integer maxTokens) {
        guard();
        return delegate.chatCompletion(sanitizeUserMessages(messages), model, temperature, maxTokens);
    }

    @Override
    public boolean chatCompletionStream(List<ChatMessage> messages, String model, double temperature,
                                        Integer maxTokens, Consumer<String> onToken,
                                        Consumer<AiChatCompletionResult> onComplete, AtomicBoolean cancelled) {
        guard();
        return delegate.chatCompletionStream(sanitizeUserMessages(messages), model, temperature, maxTokens, onToken, onComplete, cancelled);
    }

    @Override
    public AiChatCompletionResult chatCompletionForTier(List<ChatMessage> messages, TierSpec tier,
                                                        double temperature, Integer maxTokens) {
        guard();
        return delegate.chatCompletionForTier(sanitizeUserMessages(messages), tier, temperature, maxTokens);
    }

    @Override
    public AiChatCompletionResult chatCompletionForTier(List<ChatMessage> messages, TierSpec tier,
                                                        double temperature, Integer maxTokens, boolean forceJson) {
        guard();
        return delegate.chatCompletionForTier(sanitizeUserMessages(messages), tier, temperature, maxTokens, forceJson);
    }

    @Override
    public boolean chatCompletionStreamForTier(List<ChatMessage> messages, TierSpec tier, double temperature,
                                               Integer maxTokens, Consumer<String> onToken,
                                               Consumer<AiChatCompletionResult> onComplete, AtomicBoolean cancelled) {
        guard();
        return delegate.chatCompletionStreamForTier(sanitizeUserMessages(messages), tier, temperature, maxTokens, onToken, onComplete,
                cancelled);
    }
}
