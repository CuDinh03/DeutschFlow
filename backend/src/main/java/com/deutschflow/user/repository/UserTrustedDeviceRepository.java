package com.deutschflow.user.repository;

import com.deutschflow.user.entity.UserTrustedDevice;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface UserTrustedDeviceRepository extends JpaRepository<UserTrustedDevice, Long> {

    Optional<UserTrustedDevice> findByUserIdAndDeviceId(Long userId, String deviceId);

    @Query("SELECT d FROM UserTrustedDevice d WHERE d.userId = :userId AND d.lastSeenAt >= :since ORDER BY d.lastSeenAt ASC")
    List<UserTrustedDevice> findActiveInWindowOrderByOldest(@Param("userId") Long userId,
                                                            @Param("since") LocalDateTime since);
}
