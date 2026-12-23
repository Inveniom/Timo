# Thimo365 v2 — production readiness

## Current state
The v2 frontend is implemented on a clean replacement entrypoint. The deployment remains in demo mode and must not be used for confidential customer, supplier or financial information.

## Required before real production use
1. Set `DEMO_MODE=false` only after configuring `STAFF_ACCESS_CODE`, `CLIENT_ACCESS_CODES_JSON` and `SUPPLIER_ACCESS_CODES_JSON` in Cloudflare.
2. Verify origin, session expiry, account lifecycle, password/access-code rotation and audit retention.
3. Configure private Cloudflare R2 bucket `DOCUMENTS`, bind it as `DOCUMENTS`, and test upload/download, versioning, size limits, content types, retention and role/project access.
4. Configure and test a production AI key/model. AI is advisory and must remain role- and project-scoped.
5. Validate product master data, dimensions, tolerances, supplier records, prices, roles, project phases and decision mandates with Thimo.
6. Complete IFC schema validation and test representative customer production IFC files, including large and complex geometry.
7. Complete full IDS rule execution against approved IDS files; test BCF topic import/export round trips and issue/object linking. The current IDS parser supports an initial subset and must not be treated as full IDS certification.
8. Pilot Delta Engine object matching, including missing/changed GlobalIds. Ambiguous matches must be resolved by a person.
9. Validate Flex Engine rules with engineers, suppliers and planning.
10. Validate supplier-specific production package mappings and formats. No machine-ready output is enabled until each integration is certified and accepted.
11. Complete a pilot comparing manual and assisted workflows. The targets in the presentation are goals, not measured results.

## Storage
Structured project data uses the existing SQLite-backed Cloudflare Durable Object. File storage is not enabled until the R2 bucket and binding exist. The UI explicitly reports this and does not use browser IndexedDB as a shared document store.

## IFC and Delta Engine
The browser test loads a real sample IFC and checks that geometry meshes are rendered, not merely that a canvas exists. The Worker stores each comparison as a proposal snapshot. It does not update the accepted object baseline until an authorised staff user calls the explicit accept action. This action records a new model baseline only; it is not technical or production approval.

## Deployment controls
The branch must pass JavaScript syntax, Worker bundle, API/security, object registry/Delta Engine and three-role Playwright browser acceptance before merging. GitHub Pages and the Worker deploy from main after merge.

## Current honest limitations
- Demo mode is still enabled in the current Worker config.
- No R2 document bucket is bound.
- IFC/IDS preflight is structural only; complete schema/rule validation is not yet present.
- The viewer has sample-model acceptance coverage that verifies a positive mesh count; production-model compatibility and performance still require customer IFC files. The terrain plan is dimension-scaled from entered values but is not yet georeferenced to cadastral/GIS coordinates.
- ERP, CAD/CAM, CDE and production-machine integrations are not connected.
