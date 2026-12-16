# INTAKE-001: Don Prospero — SmartPay 15 / amsoftcartera Remaster (Phase 1 Financial Core)

## 1. Intake Metadata

- **Intake ID**: `INTAKE-001`
- **Project ID**: `don-prospero`
- **Project Name**: `Don Prospero — Field Collections & Microcredit Ledger Platform`
- **Repository**: `https://github.com/valentinflorezarbelaez-ai/Don-Prospero.git` (Private)
- **Status**: `INTAKE_COMPLETE`
- **Date**: `2026-12-16`
- **Owner**: Valentín Flórez Arbeláez

---

## 2. Business Objective & Scope Boundaries

Don Prospero is a clean-room, institutional-grade remaster of the field-collections and microcredit operating model observed in SmartPay 15 / `amsoftcartera` (AMSOFT SAS), elevated to Big Tech financial engineering standards:

1. **Zero Technical Debt & Minimal Dependencies**: Strict TypeScript, modular Clean Architecture, zero runtime dependencies in the financial domain core.
2. **SDD + TDD Discipline**: Formal specifications (`SPEC-001`), architectural ADRs (`PLAN-001`), PostgreSQL schema constraints, and deterministic TDD tests before any UI work.
3. **Absolute Mathematical Precision**: Strictly integer `BIGINT` minor units (COP centavos = pesos × 100); floating-point arithmetic is forbidden for money.
4. **Immutable Double-Entry Ledger (Append-Only)**: Zero `UPDATE` or `DELETE` on financial balances, payments, or cash records; every event balances Debits = Credits; corrections use audited `REVERSAL` transactions.
5. **Offline-First Ready Design**: Event-oriented idempotent transactions (`UUID v7`) and per-route cryptographic SHA-256 hash chaining prepared for Phase 2 local-first outbox synchronization.

### Phase 1 Authorized Scope (Hard Stop Gate)

- Clean Architecture repository skeleton (`src/domain`, `src/application`, `src/infrastructure`, `src/interfaces`, `db/migrations`, `test`).
- Full PostgreSQL schema (`db/migrations/0001_core_schema.sql`) with Row-Level Security (RLS), append-only triggers, deferred double-entry and installment-sum constraint triggers, and closed-session guards, verified against real PostgreSQL semantics via PGlite.
- Pure TypeScript `BigInt` credit origination, installment scheduling, partial/full payment allocation, cross-renewal netting, double-entry ledger, SHA-256 route hash chain, and daily cash reconciliation engine with comprehensive TDD tests.
- **Hard Stop**: Execution stops at the end of Phase 1 for owner review and approval of the financial core before proceeding to Phase 2 (offline outbox sync + application use cases) or Phase 3 (mobile-first collector PWA & admin/auditor web panels).

### Explicitly Out of Scope for Phase 1

- Frontend/UI implementation, Next.js pages, PWA service workers, offline IndexedDB outbox workers, live deployment, WhatsApp/Bre-B integrations, penalties (`Sanción`), installment postponements (`Aplazados`), employee commissions/payroll, approval-code workflows, and Excel import pipelines (scheduled for Phases 2–4).

### Intake Notes

- An audio attachment provided in the user prompt could not be processed (unsupported format and no transcription CLI installed); its contents are not assumed or incorporated into this specification.
- Temporary read-only reconnaissance credentials shared by the owner in chat were used once strictly for read-only structural inspection of the reference system and are never stored in any file, specification, commit, or memory entry.

---

## 3. Sanitized Domain Reconnaissance Summary (SmartPay 15 / amsoftcartera Reference)

Read-only structural inspection of the reference web administration panel revealed the following operational domain architecture (all real customer PII omitted):

1. **Organizational Hierarchy**:
   - `Empresa` -> `País` (`BRASIL`, `COLOMBIA`, `PERU`) -> `Ciudad` (e.g., `MEDELLIN`) -> `Vendedor / Ruta` (`42` routes observed).
   - Each route record defines access code (`Código de Acceso`), expiration date (`Fecha Vencimiento`), maximum loan value (`Valor Venta Máxima`), initial balance (`Saldo Inicial`), country, city, and active status.
2. **Administration Navigation Surface**:
   - **Start Menu (16 modules)**: `Gestión de Vendedores`, `Gestión de Clientes`, `Ingresos`, `Egresos`, `Importar Rutas`, `Gestión de Usuarios`, `Cambio Fechas`, `Facturas`, `Liq. Empleados`, `Cons. Gastos`, `Caja Gral`, `Auditoria`, `Apertura General`, `Crear Cajas`, `Caja Seguros`, `Conceptos Ingr/Gasto`.
   - **Top Tabs**: `Desempeño`, `Liq. Diaria`, `Liq. Periódos`, `Consolidados`.
   - **`Liq. Diaria` Sub-Tabs**: `Vent. Diarios`, `Pagos`, `Vent. Nue.`, `Ing/Egr`, `Clientes`, `Aplazados`, `Enrutar`, `Notas`, `GPS`, `Reportes`.
3. **Roles & Permissions**:
   - Web profiles: `Administradores`, `Monitores`, `Socio Administrador`; field profiles: `Vendedor / Cobrador` (mobile) and `Revisador` (mobile auditor).
4. **Route Policies & Restrictions**:
   - Toggles: GPS capture, No Pagos, Aplazar Cuotas, Auditoría Móvil, Apertura de Caja Manual, Validar Dirección/Documento, Solo Frecuencia Diaria, Permitir Eliminación de Cuotas (replaced in Don Prospero by append-only reversals), Imprimir/Compartir Recibo.
   - Numeric caps & rules: Max sales/expenses/incomes, cross-route client duplicate check, max installments to cancel sale, max installments per day, installment count presets, approval-request mobile number, max renewal value, next-day renewal rule, max renewals per client (`Tope Renovaciones por Cliente`), and 4-char approval codes (`Clave`, `Estado`, `Tipo`, `Vr Solicitado`).
   - Seller compensation configuration: fixed salary, payment period, collection %, sales %, pension, health.
5. **Credit, Interest & Payment Mechanics Observed**:
   - Interest modes: `Interés Fijo` or `Interés Variable` with up to 4 percentage presets.
   - **Observed flat-interest parity**:
     - Principal `600,000` at `20%` over `4` weekly installments -> total `720,000`, installment `180,000`.
     - Principal `300,000` at `20%` over `24` daily installments -> total `360,000`, installment `15,000`.
     - Period aggregate: `Ventas 3,000,000 (Interés 600,000)`.
   - Frequencies: `Diario`, `Semanal`, `Quincenal` (`Día 1`, `Día 2`), `Mensual`.
   - Payment types: `Pago Cuota`, `No pago`, `Pago Valor`; payment methods: `Efectivo`, `Transferencia Bancaria`.
   - Fractional paid installments displayed (e.g., `3.33`), plus `Sanción`, `Aplazados`, `Micro Seguro` (`Num. Seguro`, `Vr. Seguro`), and renewals (`Valor Ant.`, `Renovado Mayor Valor`, `Renovado Menor Valor`).
   - Client audit states: `Sin Verificación`, `Normal`, `Inconsistente`, `Ausente`; cosigner (`Codeudor`) details; GPS map with `Venta` and `Cuota` pins.
6. **Verified Daily & Period Cash Reconciliation Formula**:
   - Exact cash identity observed:
     `Caja Final = Caja Inicial + Recaudo - Ventas - Egresos + Ingresos - Retiros`
   - Verified period example: `2,107,067 + 7,168,953 - 3,000,000 - 5,654,000 + 0 - 0 = 622,020`.
   - Verified daily example: `Caja 577,020 + 45,000 = 622,020`; `Cartera 20,925,980 - 45,000 = 20,880,980`.
   - Note: The reference system's displayed `Ganancia` figure (`1,432,963`) could not be reconciled from visible columns and is explicitly documented as unverified; Don Prospero computes profit strictly from recognized interest income minus operating expenses.
7. **Catalogs & Reports**:
   - `35` expense concepts (including `Descuadre`, `Retiros de caja`, `Transferencia Caja General`, `Pago Supervisor`, `Arriendo`, `Sueldo`) and `6` income concepts (`Apertura de Cuenta`, `Aporte Caja`, `Aporte desde Caja General`, `Otro`, `Préstamo`, `otros`).
   - `10` core reports (`Clientes Activos`, `Inactivos`, `Sin Renovar`, `Atrasados`, `Que Pagaron`, `Créditos Superiores a $`, `Reporte por Interés`, `Vencidos o por Vencer`, `Históricos`, `Cancelados`) and `Liq. Empleados` payroll breakdown.
