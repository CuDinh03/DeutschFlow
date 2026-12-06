# deploy/self-host — DeutschFlow trên máy chủ tự quản (không AWS)

Chạy **trên máy chủ** (`/srv/deutschflow/repo`), user `deploy`. Từ 16/11/2026 máy chủ là VPS thuê (alias SSH `deutschflow-vps`); trước đó là VM Hyper-V tại nhà. Tên script vẫn giữ hậu tố `-vm`. Env + secret nằm ngoài repo:
`/srv/deutschflow/env/{backend.env,frontend-build.env,backup.env,backup-age.pub}`, `/home/deploy/secrets/`.
Không bao giờ chép `.env` từ máy dev lên server.

| Script | Việc |
|---|---|
| `install-nginx.sh` | Cài site nginx (`deutschflow.nginx.conf`: chỉ `127.0.0.1:80`, sau Cloudflare Tunnel) + file upstream blue-green |
| `deploy-backend-vm.sh [--rollback]` | Build backend, chạy màu kia (8080 ↔ 8081), health, đổi upstream `df_backend`, xả màu cũ. 0 downtime |
| `deploy-frontend-vm.sh [--rollback]` | Build Next.js (build args từ `frontend-build.env` + JWT public key), màu 3000 ↔ 3001, kiểm cổng vai trò, đổi `df_frontend` |
| `remote-deploy-guard.sh` | Forced command cho khoá SSH của workflow GitHub "Deploy production": chỉ nhận `<backend\|frontend> <deploy\|rollback\|check> <sha>`. Cài ra `/usr/local/sbin/deutschflow-remote-deploy`, xem `docs/QUY_TRINH_PHAT_HANH.md` §5.0 |
| `cleanup-vm.sh` | Dọn image/container an toàn — giữ `:latest`, `:prev`, 3 tag commit gần nhất; không đụng volume |
| `backup-db.sh` | `pg_dump` → mã hoá `age` (khoá công khai) → `/backup/db` (14 bản) → R2 `deutschflow-backup` (xoay vòng qua Object Lifecycle Rule trên R2). Cùng lần chạy: nén `/srv/deutschflow/env` + `/home/deploy/secrets` → mã hoá `age` → `/backup/secrets` (14 bản) → R2 `deutschflow-backup/secrets`; khôi phục bằng `age -d -i <khoá-bí-mật> secrets-<mốc>.tar.age \| tar -xpf - -C /`. Mặc định `REMOTE_PRUNE=0` (chống ransomware xoá backup từ VM; dùng token R2 chỉ ghi). Timer `systemd/deutschflow-backup.timer` 03:00 giờ VN |
| `restore-db.sh <file> <age-key> [--into-scratch\|--into-prod]` | Diễn tập restore vào container tạm (mặc định) hoặc restore đè prod |

Biến: `DEPLOY_BRANCH` (mặc định nhánh hiện tại của repo VM), `SKIP_FETCH=1` (build cây đang có).

Thay cho `deploy-backend.sh` / `cleanup-deploy.sh` ở gốc repo (EC2, đã ngừng dùng).
