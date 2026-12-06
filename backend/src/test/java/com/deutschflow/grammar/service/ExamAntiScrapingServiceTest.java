package com.deutschflow.grammar.service;

import com.deutschflow.common.exception.RateLimitExceededException;
import com.deutschflow.user.entity.User;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

@DisplayName("ExamAntiScrapingService — chặn cào kho đề theo userId")
class ExamAntiScrapingServiceTest {

    @Test
    @DisplayName("học viên mở lại chính đề đang làm không bị tính thêm lượt, vượt ngưỡng đề khác nhau bị chặn 429")
    void blocksStudentExceedingDistinctExamQuotaButAllowsReopeningSameExam() {
        ExamAntiScrapingService svc = new ExamAntiScrapingService(3, 5);
        User student = User.builder().id(42L).email("hv@df.vn").role(User.Role.STUDENT).build();

        assertDoesNotThrow(() -> svc.checkExamAccess(42L, 101L, student));
        assertDoesNotThrow(() -> svc.checkExamAccess(42L, 101L, student));
        assertDoesNotThrow(() -> svc.checkExamAccess(42L, 102L, student));
        assertDoesNotThrow(() -> svc.checkExamAccess(42L, 103L, student));
        // Mở lại đề 102 vẫn được phép dù đã chạm trần 3 đề/15m
        assertDoesNotThrow(() -> svc.checkExamAccess(42L, 102L, student));
        // Đề thứ 4 khác biệt trong 15m bị chặn
        assertThrows(RateLimitExceededException.class, () -> svc.checkExamAccess(42L, 104L, student));
    }

    @Test
    @DisplayName("tài khoản ADMIN và TEACHER được miễn trừ để kiểm duyệt kho đề")
    void exemptsAdminAndTeacher() {
        ExamAntiScrapingService svc = new ExamAntiScrapingService(2, 2);
        User admin = User.builder().id(1L).email("owner@df.vn").role(User.Role.ADMIN).build();

        for (long examId = 1; examId <= 10; examId++) {
            long id = examId;
            assertDoesNotThrow(() -> svc.checkExamAccess(1L, id, admin));
        }
    }
}
