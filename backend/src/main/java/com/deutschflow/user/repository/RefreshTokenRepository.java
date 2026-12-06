package com.deutschflow.user.repository;

import com.deutschflow.user.entity.RefreshToken;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, Long> {
    Optional<RefreshToken> findByToken(String token);

    @Query("SELECT r FROM RefreshToken r WHERE r.user.id = :userId AND r.revoked = false")
    List<RefreshToken> findActiveByUserId(@Param("userId") Long userId);

    @Query("SELECT r FROM RefreshToken r WHERE r.user.id = :userId AND r.slot = :slot AND r.revoked = false")
    List<RefreshToken> findActiveByUserIdAndSlot(@Param("userId") Long userId, @Param("slot") String slot);

    /**
     * Thu hồi MỌI refresh token còn sống của một người (đổi mật khẩu, thu hồi khẩn cấp, phát hiện đánh cắp token).
     */
    @Modifying
    @Query("UPDATE RefreshToken r SET r.revoked = true, r.revokeReason = 'SECURITY' WHERE r.user.id = :userId AND r.revoked = false")
    int revokeAllByUserId(@Param("userId") Long userId);

    /**
     * Thu hồi chỉ các refresh token còn sống thuộc đúng một khe ({@code WEB} hoặc {@code MOBILE})
     * mà KHÔNG đụng tới khe thiết bị còn lại.
     */
    @Modifying
    @Query("UPDATE RefreshToken r SET r.revoked = true, r.revokeReason = :reason WHERE r.user.id = :userId AND r.slot = :slot AND r.revoked = false")
    int revokeActiveByUserIdAndSlot(@Param("userId") Long userId,
                                    @Param("slot") String slot,
                                    @Param("reason") String reason);
}
