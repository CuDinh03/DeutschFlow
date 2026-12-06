package com.deutschflow.user.service;

import com.deutschflow.common.exception.BadRequestException;
import com.deutschflow.media.service.S3StorageService;
import com.deutschflow.user.entity.User;
import com.deutschflow.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;

/**
 * Ảnh đại diện tự tải lên của user (mọi role — trang /v2/profile dùng chung).
 *
 * <p>Tách khỏi {@link com.deutschflow.media.service.MediaAssetService} có chủ đích: avatar thuộc
 * sở hữu user và sống trên {@code users.avatar_url}, KHÔNG tạo bản ghi {@code media_assets} —
 * tránh làm rác thư viện media của admin/teacher và tránh nới quyền upload media chung cho STUDENT.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class UserAvatarService {

    /** Cùng allowlist với MediaAssetService (audit SEC-9: không SVG — nguy cơ stored XSS trên bucket public-read). */
    private static final List<String> ALLOWED_CONTENT_TYPES = List.of(
            "image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"
    );
    private static final long MAX_AVATAR_BYTES = 5L * 1024 * 1024;
    /** Cạnh tối đa (px) khi chuẩn hoá ảnh đại diện — nét trên Retina 3x ở khung 34–72px và sạch toàn bộ EXIF. */
    static final int MAX_AVATAR_DIMENSION_PX = 256;
    /** S3StorageService.uploadFile(category="avatar") sinh key dạng avatar/{uuid}.{ext}. */
    private static final String AVATAR_KEY_PREFIX = "avatar/";

    /**
     * Tuổi thọ URL xem ảnh. Bucket media là PRIVATE (đo 17/09/2026: GET thẳng
     * {@code https://<bucket>.s3.amazonaws.com/avatar/…} trả 403), nên URL lưu trong
     * {@code users.avatar_url} không xem được từ trình duyệt/app — phải ký khi đọc. Dưới trần 7 ngày
     * của SigV4; client nạp lại {@code /auth/me} mỗi lần mở app/trang nên URL hết hạn không ai thấy.
     */
    static final Duration VIEW_URL_TTL = Duration.ofDays(6);

    private final S3StorageService s3StorageService;
    private final UserRepository userRepository;

    /**
     * URL để CLIENT hiển thị ảnh — ký sẵn từ URL đang lưu.
     *
     * <p>Cột {@code users.avatar_url} giữ URL public dạng chuẩn (để {@link #removeAvatar} còn suy ra
     * key mà xoá), nhưng bucket không public-read nên mọi chỗ trả {@code avatarUrl} cho client
     * ({@code /auth/me}, {@code GET /profile/me}, {@code POST /profile/me/avatar}) phải đi qua đây.
     * URL không phải của bucket mình (di trú cũ, giá trị lạ) trả nguyên; ký hỏng thì trả nguyên và
     * ghi log — ảnh không hiện chứ không làm hỏng đăng nhập.
     */
    public String viewUrl(String storedUrl) {
        if (storedUrl == null || storedUrl.isBlank()) {
            return null;
        }
        String key = s3StorageService.objectKeyFromOwnUrl(storedUrl);
        if (key == null || !key.startsWith(AVATAR_KEY_PREFIX)) {
            return storedUrl;
        }
        try {
            return s3StorageService.presignedGetUrl(key, VIEW_URL_TTL);
        } catch (RuntimeException e) {
            log.warn("Failed to presign avatar {}: {}", key, e.getMessage());
            return storedUrl;
        }
    }

    /**
     * Upload ảnh mới, gán vào {@code users.avatar_url} và xoá object cũ (nếu là object của mình).
     *
     * @return URL public của ảnh mới
     */
    @Transactional
    public String updateAvatar(User user, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("File cannot be empty");
        }
        String contentType = file.getContentType();
        if (contentType == null || !ALLOWED_CONTENT_TYPES.contains(contentType.toLowerCase())) {
            throw new BadRequestException("Invalid file type. Only standard image files are allowed.");
        }
        if (file.getSize() > MAX_AVATAR_BYTES) {
            throw new BadRequestException("File size exceeds the limit of 5MB");
        }

        String previousUrl = user.getAvatarUrl();
        S3StorageService.S3UploadResult uploaded;
        try {
            MultipartFile normalized = normalizeAvatarIfRaster(file, contentType);
            uploaded = s3StorageService.uploadFile(normalized, "avatar");
        } catch (IOException e) {
            log.error("Failed to upload avatar to S3 for user {}", user.getId(), e);
            throw new RuntimeException("Could not upload avatar: " + e.getMessage());
        }

        user.setAvatarUrl(uploaded.getUrl());
        userRepository.save(user);
        // Xoá SAU khi đã lưu URL mới: nếu delete lỗi thì chỉ orphan 1 file cũ, không mất avatar mới.
        deleteOwnAvatarObject(previousUrl);
        return uploaded.getUrl();
    }

    /** Gỡ avatar: xoá object trên S3 (nếu là của mình) và set {@code avatar_url = null}. */
    @Transactional
    public void removeAvatar(User user) {
        String previousUrl = user.getAvatarUrl();
        if (previousUrl == null) {
            return;
        }
        user.setAvatarUrl(null);
        userRepository.save(user);
        deleteOwnAvatarObject(previousUrl);
    }

    /**
     * Chỉ xoá khi URL trỏ về bucket của mình VÀ key nằm dưới prefix avatar/ — giá trị cột là dữ liệu
     * lịch sử nên phải coi như untrusted (xem javadoc {@code objectKeyFromOwnUrl}); tuyệt đối không
     * để một URL lạ/di trú cũ khiến ta xoá nhầm object ngoài phạm vi avatar.
     */
    private void deleteOwnAvatarObject(String url) {
        String key = s3StorageService.objectKeyFromOwnUrl(url);
        if (key == null || !key.startsWith(AVATAR_KEY_PREFIX)) {
            return;
        }
        try {
            s3StorageService.deleteFile(key);
        } catch (RuntimeException e) {
            // Không chặn luồng chính vì file rác: log để dọn tay nếu tích tụ.
            log.warn("Failed to delete previous avatar object {}: {}", key, e.getMessage());
        }
    }

    /**
     * Cắt vuông tâm, thu gọn tối đa {@value #MAX_AVATAR_DIMENSION_PX}×{@value #MAX_AVATAR_DIMENSION_PX}
     * và vẽ sang {@link BufferedImage} mới (loại bỏ hoàn toàn EXIF/GPS/IPTC metadata).
     *
     * <p>Nếu định dạng không có codec raster chuẩn trong JDK ({@code image/webp}, {@code image/avif}, {@code image/gif} động,
     * hoặc dữ liệu giả lập trong unit test), trả nguyên {@code file} để luồng tải lên không bị gãy.
     */
    MultipartFile normalizeAvatarIfRaster(MultipartFile file, String contentType) {
        String lowerType = contentType.toLowerCase();
        if ("image/gif".equals(lowerType) || "image/webp".equals(lowerType) || "image/avif".equals(lowerType)) {
            return file;
        }
        try {
            byte[] rawBytes = file.getBytes();
            BufferedImage src = ImageIO.read(new ByteArrayInputStream(rawBytes));
            if (src == null || src.getWidth() <= 0 || src.getHeight() <= 0) {
                return file;
            }
            int side = Math.min(src.getWidth(), src.getHeight());
            int sx = (src.getWidth() - side) / 2;
            int sy = (src.getHeight() - side) / 2;
            int targetEdge = Math.min(side, MAX_AVATAR_DIMENSION_PX);

            boolean isPng = "image/png".equals(lowerType);
            int imgType = isPng ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB;
            BufferedImage out = new BufferedImage(targetEdge, targetEdge, imgType);
            Graphics2D g = out.createGraphics();
            try {
                g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
                g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
                g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
                g.drawImage(src, 0, 0, targetEdge, targetEdge, sx, sy, sx + side, sy + side, null);
            } finally {
                g.dispose();
            }

            String format = isPng ? "png" : "jpg";
            String outContentType = isPng ? "image/png" : "image/jpeg";
            ByteArrayOutputStream baos = new ByteArrayOutputStream(16 * 1024);
            if (!ImageIO.write(out, format, baos)) {
                return file;
            }
            byte[] encoded = baos.toByteArray();
            String outName = "avatar." + format;
            return new InMemoryMultipartFile(file.getName(), outName, outContentType, encoded);
        } catch (Exception e) {
            log.debug("Avatar raster normalization skipped, keeping original upload: {}", e.getMessage());
            return file;
        }
    }

    private record InMemoryMultipartFile(String name, String originalFilename, String contentType, byte[] bytes)
            implements MultipartFile {
        @Override public String getName() { return name; }
        @Override public String getOriginalFilename() { return originalFilename; }
        @Override public String getContentType() { return contentType; }
        @Override public boolean isEmpty() { return bytes == null || bytes.length == 0; }
        @Override public long getSize() { return bytes == null ? 0 : bytes.length; }
        @Override public byte[] getBytes() { return bytes.clone(); }
        @Override public InputStream getInputStream() { return new ByteArrayInputStream(bytes); }
        @Override public void transferTo(java.io.File dest) throws IOException { Files.write(dest.toPath(), bytes); }
        @Override public void transferTo(Path dest) throws IOException { Files.write(dest, bytes); }
    }
}
