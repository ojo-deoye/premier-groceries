# Premier Groceries — UK-to-Lagos E-Commerce, Conversational Commerce & Operations CMS

> **The UK is now your supermarket.** Your personal shopper in the United Kingdom — search UK retailers, paste product links, upload screenshots with Snap & Shop, or chat with our concierge. Pay in naira, consolidated in London, and delivered to Lagos.

## Overview

Premier Groceries is a full-stack cross-border shopping, conversational commerce, and decoupled fulfilment platform built from **PRD Version 1.0**.

### Customer Storefront & Conversational Commerce
- **Editorial Storefront & Smart Search** (`M&S Food`, `Ocado`, `Waitrose & Partners`, `Boots UK`, `John Lewis`, `Harrods Food Hall`, `Selfridges Foodhall`) with independent-service disclosure, NGN/GBP instant toggle, verified gross weights, and eligibility screening.
- **Personal Shopper Concierge (Conversational Commerce)** — Natural-language shopping workspace: request multi-item lists, curate £60+ baskets, drop UK links directly in chat, ask air-freight eligibility questions, calculate NGN/GBP totals, and add shoppable cards directly to the universal basket.
- **Bulk UK Product-Link Importer** — Paste 1–20+ UK retailer URLs simultaneously with automatic deduplication, partial-failure isolation, and open-retailer routing to Manual Quotation Review.
- **Snap & Shop** — Upload basket screenshots, London supermarket shelf photos, or handwritten lists (plus 3 built-in UK presets). Separates `Exact match`, `Confirm brand/size`, `Similar alternative`, and `Unidentified → Manual Review` without silent substitutions or assuming screenshot prices are live.
- **Physical-Store & Custom Requests** — Source London in-store exclusives (Harrods Knightsbridge, M&S Marble Arch, Selfridges Oxford Street, Fortnum & Mason) inside the same consolidated Lagos order.
- **Universal Multi-Retailer Basket & Checkout** — Enforces the **£50 eligible product subtotal minimum** (excluding pending quotes, fees & freight), calculates the **25% service charge** on product subtotal only, applies **£6.50/kg air freight** with packaging allowances, flags longer-lead items extending the Lagos delivery window, supports Saved Monthly Lists, and offers Paystack NGN Card, Providus Dedicated Virtual Account (DVA) Bank Transfer, and GBP Card checkout.
- **11-Stage Order Tracking & Customer Action Centre** — Approve/decline substitutions (automated partial refund including 25% fee on decline without penalising the £50 minimum), approve completed manual quotations into the basket, and resolve weight adjustments.

### Decoupled 13-Module Operations CMS
Separates **Customer Orders**, **Online & Physical Procurement**, **Park Royal UK Hub Receiving & Packing**, and **International UK–Lagos Shipments**:
1. **Overview** — Real-time GMV, contribution margin, procurement queue by retailer, and next Wednesday/Friday Lagos dispatch readiness.
2. **Orders** — Full lifecycle management, substitution proposals, and audited partial/full refunds.
3. **Requests (Manual Quotation Queue)** — Price unresolved links, Snap & Shop items, eligibility flags, and physical-store requests directly to the customer's Action Centre.
4. **Online Procurement** — Batch multiple customer orders per retailer into a single PO and recognise **retained procurement savings**.
5. **Store Shopping** — Mobile-friendly London runner checklist grouped by store branch.
6. **Receiving** — Inbound UK hub receiving with **Verified Gross Product Weight** capture that upgrades the proprietary product database.
7. **Packing** — Final physical eligibility verification, actual vs volumetric (`L×W×H / 5000`) chargeable weight calculation, and automatic hold + customer approval trigger when freight variance exceeds the £3.25 absorption threshold.
8. **Shipments** — Consolidate verified packages onto UK–Lagos flights with **CSV Customs Manifest export**.
9. **Deliveries** — Lagos zone last-mile rider dispatch and Proof of Delivery capture.
10. **Products & Rules** — Manage catalog provenance and configurable Eligibility Engine rules.
11. **Customers** — Shopper profiles, lifetime spend, saved Lagos zones, and support notes.
12. **Finance & Unit Economics Simulator** — Bank transfer (DVA) reconciliation, order-level contribution margin ledger (GBP & NGN), CSV accounting export, and the interactive PRD §5 Unit Economics Simulator.
13. **Settings & Audit Log** — Live configurable commercial parameters (£50 min, 25% fee, £6.50/kg freight, FX rate & spread, absorption tolerances, dispatch days) and immutable audit trail.

## Tech Stack
- **Frontend:** React 19, TypeScript, Vite, bespoke Vanilla CSS design system (`Fraunces`, `Plus Jakarta Sans`, `JetBrains Mono`)
- **Backend:** Node.js 22, Express 5, built-in `node:sqlite` persistent relational database (`data/premier-groceries.db`), `multer` image uploads

## Quickstart

```bash
# 1. Install dependencies
npm install

# 2. Run API (port 8080) + Vite dev server (port 5173)
npm run dev

# Or build and run production server on http://localhost:8080
npm run build
npm start

# Reset and re-seed the SQLite database anytime
npm run seed
```
