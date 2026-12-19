# Panduan Deployment DPE Food pada Armbian ARM64 (RAM 2 GB)

Panduan ringkas instalasi, optimasi memori, konfigurasi Nginx/systemd/aaPanel, serta backup/restore PostgreSQL untuk **DPE Food Production & Sales Dashboard**.

## 1. Spesifikasi & Pembagian Penyimpanan
- **OS & Aplikasi**: `/opt/dpe-food` pada eMMC 8 GB.
- **Backup PostgreSQL & Arsip Log**: `/mnt/sdcard/dpe-backups` pada SD Card 16 GB agar eMMC tidak penuh.

## 2. Optimasi Memori PostgreSQL (`/etc/postgresql/*/main/postgresql.conf`)
```ini
shared_buffers = 256MB
effective_cache_size = 768MB
work_mem = 4MB
maintenance_work_mem = 64MB
max_connections = 25
wal_buffers = 8MB
```
Muat ulang layanan:
```bash
sudo systemctl restart postgresql
```

## 3. Build & Jalankan Backend via Systemd
```bash
cd /opt/dpe-food
npm install
npm run build
```

Buat `/etc/systemd/system/dpe-food.service`:
```ini
[Unit]
Description=DPE Food Production & Sales Dashboard
After=network.target postgresql.service

[Service]
Type=simple
WorkingDirectory=/opt/dpe-food
EnvironmentFile=/opt/dpe-food/.env
ExecStart=/usr/bin/npx tsx server.ts
Restart=always
RestartSec=5
MemoryMax=350M

[Install]
WantedBy=multi-user.target
```

Aktifkan layanan:
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now dpe-food
```

## 4. Konfigurasi Nginx Reverse Proxy / aaPanel
```nginx
server {
    listen 80;
    server_name dpefood.local;

    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;

    location /assets/ {
        alias /opt/dpe-food/dist/assets/;
        expires 30d;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## 5. Backup & Restore Harian PostgreSQL (SD Card)
Simpan ke `/usr/local/bin/dpe-backup.sh`:
```bash
#!/usr/bin/env bash
set -euo pipefail
mkdir -p /mnt/sdcard/dpe-backups
STAMP=$(date +%Y%m%d_%H%M%S)
pg_dump -U dpe_app_user -h /var/run/postgresql dpe_food_db | gzip > /mnt/sdcard/dpe-backups/dpe_${STAMP}.sql.gz
find /mnt/sdcard/dpe-backups -name "dpe_*.sql.gz" -mtime +14 -delete
```

Restore:
```bash
gunzip -c /mnt/sdcard/dpe-backups/dpe_YYYYMMDD_HHMMSS.sql.gz | psql -U dpe_admin_user -h /var/run/postgresql dpe_food_db
```

## 6. Pemetaan Migrasi Opsional ke Python FastAPI
Seluruh endpoint `/api/v1/*` bersifat REST standar dan 18 tabel PostgreSQL di `src/db/schema.ts` tidak bergantung pada ORM spesifik. Bila diperlukan migrasi backend ke Python FastAPI + SQLAlchemy + Alembic, kontrak endpoint berikut dapat langsung direplikasi:
- `GET /api/v1/auth/me`, `POST /api/v1/auth/logout`
- `GET/POST/PUT/DELETE /api/v1/master/{entity}`
- `GET /api/v1/production/{targets|actuals}/lookup`, `PUT /api/v1/production/{targets|actuals}`
- `GET /api/v1/sales/{forecasts|actuals}/lookup`, `PUT /api/v1/sales/{forecasts|actuals}`
- `GET /api/v1/stock/records/lookup`, `PUT /api/v1/stock/records/replace`
- `GET /api/v1/dashboards/{production|sales|stock}`
- `GET /api/v1/settings/dashboard`, `PUT /api/v1/settings/dashboard/{scope}`
- `GET/POST/PATCH /api/v1/users`, `GET /api/v1/audit-logs`, `GET /api/v1/reports/export/{module}`
