package com.deutschflow.user.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

@Entity
@Table(
        name = "user_trusted_devices",
        uniqueConstraints = @UniqueConstraint(name = "uq_user_trusted_devices_user_device", columnNames = {"user_id", "device_id"})
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserTrustedDevice {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "device_id", nullable = false, length = 64)
    private String deviceId;

    @Column(name = "slot", nullable = false, length = 16)
    private String slot;

    @Column(name = "device_label", length = 120)
    private String deviceLabel;

    @Column(name = "last_ip", length = 64)
    private String lastIp;

    @Column(name = "first_trusted_at", nullable = false)
    private LocalDateTime firstTrustedAt;

    @Column(name = "last_seen_at", nullable = false)
    private LocalDateTime lastSeenAt;
}
