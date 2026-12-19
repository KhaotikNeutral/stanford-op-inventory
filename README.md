# Stanford Health Care — O&P Central Inventory

A standalone, self-hosted inventory management application built for **Orthotics & Prosthetics (O&P)** operations across **Stanford Health Care's 5 Bay Area clinical hubs**. Inspired by the POPS SharePoint/PowerApps workflow (`On-hand Quantity`, `Par / Re-order Limit`, `Maximum Quantity`, `Unit of Issue`, `Type of Brace`, `Bin Location`, `Vendor`, `EmailSent` anti-spam tracking), this application runs completely independently of SharePoint, PowerApps, and Microsoft Authenticator.

## Live Phone-Scannable Web App (GitHub Pages)

- **Live Web Portal:** `https://khaotikneutral.github.io/stanford-op-inventory/`
- **Direct Phone QR Scan URL format:** `https://khaotikneutral.github.io/stanford-op-inventory/#/scan/<QR_CODE>` (e.g. `https://khaotikneutral.github.io/stanford-op-inventory/#/scan/OP-PAL-0004`)

When running in **GitHub Pages static mode**, changes persist in the phone/browser's local storage so staff can scan real QR codes right away with no server setup. When deploying the **self-hosted central server** (Node.js 22 or Docker), all phones and desktop portals share one live centralized SQLite database with real SMTP alert delivery.

## Stanford Health Care — 5 Clinical Hubs

| Code | Facility | Address | Default Par Alert Email |
| :--- | :--- | :--- | :--- |
| **PAL** | Stanford Hospital — Palo Alto | 500 Pasteur Dr, Stanford, CA 94305 | `paloalto-op-supply@stanfordhealthcare.org` |
| **RWC** | Stanford Medicine Outpatient Center — Redwood City | 450 Broadway St, Redwood City, CA 94063 | `redwoodcity-op-supply@stanfordhealthcare.org` |
| **EMV** | Stanford Health Care — Emeryville | 6121 Hollis St, Ste 900, Emeryville, CA 94608 | `emeryville-op-supply@stanfordhealthcare.org` |
| **LGT** | Stanford Health Care — Los Gatos | 555 Knowles Dr, Ste 201, Los Gatos, CA 95032 | `losgatos-op-supply@stanfordhealthcare.org` |
| **PLV** | Stanford Health Care Tri-Valley — Pleasanton | 5725 W Las Positas Blvd, Ste 200, Pleasanton, CA 94588 | `trivalley-op-supply@stanfordhealthcare.org` |

## Key Capabilities

- **Central Server & Multi-Site Logistics**: Node.js 22 (Express + TypeScript) + built-in SQLite (`node:sqlite` in WAL mode — zero external database installation required).
- **Centralized Order Approval Website (`/orders`)**:
  - Automatically queues a **Pending Reorder Request** (`Max Qty − On-hand Qty`) whenever any line item hits or drops below its par limit.
  - Approvers & Admins can **Approve** (with editable quantity & notes) or **Disapprove** (with reason) in one click.
  - Approved orders progress through **Mark Ordered** (tracks Vendor PO # & updates `Re-order Date`) and **Receive & Restock** (automatically increments `On-hand Quantity`, records `Last Re-stock Date`, and resets the low-stock email flag once replenished above par).
- **Unique QR Code per Line Item & Printable Label Sheets (`/labels`)**:
  - Every line item receives a unique QR code (e.g., `OP-PAL-0001`) with high-contrast black-on-white printing and a 4-module quiet zone for fast phone camera scanning, plus legacy SharePoint barcode lookup (`Barcode Maker.xlsx`).
- **Simplified Standalone QR Stock Updates (`/scan`, `/scan/:code`)**:
  - Employees scan any bin QR label with their phone's native camera app OR search the full inventory list across all 5 SHC hubs at `/scan` (built-in camera reader via `html5-qrcode` + hub filter pills).
  - Opens a locked-down, single-purpose stock update page with a thumb-friendly `+` / `-` stepper and quick delta chips — **no sign-in, no PIN, and no links to the rest of the inventory management system** (automated low-stock email alerts and pending reorders still fire in the background).
- **Automated Low-Stock Par-Limit Email Alerts (`/alerts`, `/settings`)**:
  - Per-item email override → Hub default email → Global fallback email.
  - Sends rich HTML + plain-text emails via standard SMTP (Office 365, Gmail, or internal relay) and deduplicates alerts (`alert_email_sent`) until restocked above par.
- **SharePoint / Excel Migration**: Built-in CSV Import and CSV Export in the Inventory Catalog.

---

## Default Seeded Accounts (Demo & Testing)

| Role | Email | Password | 4-Digit Mobile PIN | Hub |
| :--- | :--- | :--- | :---: | :--- |
| **Admin** | `admin@stanfordhealthcare.org` | `admin123` | `1001` | PAL |
| **Approver** | `approver@stanfordhealthcare.org` | `approve123` | `2002` | RWC |
| **CPO Staff** | `staff@stanfordhealthcare.org` | `staff123` | `3003` | PAL |
| **RWC Tech** | `rwc.tech@stanfordhealthcare.org` | `staff123` | `4004` | RWC |
| **East Bay Tech** | `emeryville.tech@stanfordhealthcare.org` | `staff123` | `5005` | EMV |

> **Security note:** Change default passwords, PINs, and `JWT_SECRET` before deploying to production.

---

## Quick Start

### Option 1: Docker (Recommended for Central Server Deployment)

```bash
docker compose up -d --build
```

The standalone central server and web UI will be available at `http://<server-ip>:4000`.
Update `PUBLIC_BASE_URL` in `docker-compose.yml` (or in **Admin Settings → SMTP & QR URL Settings**) to your server's LAN IP or HTTPS domain so printed QR labels open directly on employee phones.

### Option 2: Run Directly with Node.js 22+

```bash
# 1. Install dependencies
npm run install:all

# 2. Build both client and server
npm run build

# 3. Start the standalone central server (serves API + Web App on port 4000)
npm start
```

### Build Static GitHub Pages Site (`/docs`)

```bash
npm --prefix client run build:pages
```

### Development Mode (Hot Reload)

```bash
# Terminal 1 — Express API Server (port 4000)
npm run dev:server

# Terminal 2 — Vite React Dev Server (port 5173, proxies /api to 4000)
npm run dev:client
```

---

## Configuring Live Email Alerts (SMTP)

Configure SMTP via environment variables (see `server/.env.example`) or directly in the web app under **Sites, Users & SMTP**:

- **Microsoft 365 / Office 365**: `SMTP_HOST=smtp.office365.com`, `SMTP_PORT=587`, `SMTP_SECURE=false`
- **Google Workspace / Gmail**: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_SECURE=false` (with App Password)
- **Internal Hospital SMTP Relay**: Enter your internal relay hostname and port (leave username/password blank if IP-allowlisted).
