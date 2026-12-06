package com.deutschflow.grammar.service;

import com.deutschflow.common.exception.RateLimitExceededException;
import com.deutschflow.user.entity.User;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Service;

import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * Chống cào tự động kho đề thi ({@code mock_exams}) theo định danh {@code userId}.
 *
 * <p>Khác với {@code limit_req} theo IP của Nginx (vốn phải mở rộng cho cả một lớp trung tâm ngồi chung
 * một địa chỉ NAT), bộ đếm này khóa theo {@code userId} để chặn kịch bản dùng 1 tài khoản lặp qua
 * {@code /api/mock-exams/1..N/questions} hút toàn bộ đề.
 *
 * <p>Miễn trừ hoàn toàn cho {@code ADMIN} và {@code TEACHER}.
 */
@Slf4j
@Service
public class ExamAntiScrapingService {

    private final int maxDistinctShortWindow;
    private final int maxDistinctDailyWindow;

    private final Cache<Long, Set<Long>> shortWindowExams = Caffeine.newBuilder()
            .expireAfterWrite(15, TimeUnit.MINUTES)
            .maximumSize(50_000)
            .build();

    private final Cache<Long, Set<Long>> dailyWindowExams = Caffeine.newBuilder()
            .expireAfterWrite(24, TimeUnit.HOURS)
            .maximumSize(50_000)
            .build();

    public ExamAntiScrapingService(
            @Value("${app.security.exam-scrape.max-per-15m:8}") int maxDistinctShortWindow,
            @Value("${app.security.exam-scrape.max-per-24h:20}") int maxDistinctDailyWindow) {
        this.maxDistinctShortWindow = Math.max(2, maxDistinctShortWindow);
        this.maxDistinctDailyWindow = Math.max(this.maxDistinctShortWindow, maxDistinctDailyWindow);
    }

    public void checkExamAccess(long userId, long examId, UserDetails principal) {
        if (isStaff(principal)) {
            return;
        }

        Set<Long> recent = shortWindowExams.get(userId, k -> ConcurrentHashMap.newKeySet());
        Set<Long> daily = dailyWindowExams.get(userId, k -> ConcurrentHashMap.newKeySet());

        // Mở lại chính đề đang làm dở trong cửa sổ hiện tại không tính thêm lượt đề mới.
        if (recent.contains(examId) && daily.contains(examId)) {
            return;
        }

        if (!recent.contains(examId) && recent.size() >= maxDistinctShortWindow) {
            log.warn("[SECURITY] EXAM_SCRAPE_BLOCKED_15M userId={} attemptedExamId={} distinct15m={}",
                    userId, examId, recent.size());
            throw new RateLimitExceededException(
                    "Bạn đang mở quá nhiều đề khác nhau trong thời gian ngắn. Vui lòng hoàn thành đề hiện tại trước khi mở đề tiếp theo.",
                    900);
        }

        if (!daily.contains(examId) && daily.size() >= maxDistinctDailyWindow) {
            log.warn("[SECURITY] EXAM_SCRAPE_BLOCKED_24H userId={} attemptedExamId={} distinct24h={}",
                    userId, examId, daily.size());
            throw new RateLimitExceededException(
                    "Bạn đã đạt giới hạn số đề mở mới trong ngày. Vui lòng quay lại vào ngày mai.",
                    3600);
        }

        recent.add(examId);
        daily.add(examId);
    }

    private static boolean isStaff(UserDetails principal) {
        if (principal instanceof User u) {
            return u.getRole() == User.Role.ADMIN || u.getRole() == User.Role.TEACHER
                    || u.getRole() == User.Role.OWNER || u.getRole() == User.Role.MANAGER;
        }
        if (principal == null || principal.getAuthorities() == null) return false;
        for (GrantedAuthority ga : principal.getAuthorities()) {
            String auth = ga.getAuthority();
            if ("ROLE_ADMIN".equals(auth) || "ROLE_TEACHER".equals(auth)
                    || "ROLE_OWNER".equals(auth) || "ROLE_MANAGER".equals(auth)) {
                return true;
            }
        }
        return false;
    }
}
