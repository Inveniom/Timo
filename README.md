# Thimo365 — Supply Chain Intelligence Platform

Thimo365 is being rebuilt around one controlled project information chain. The three role environments are views over the same project data, not separate applications with copied data.

## New platform entrypoint
- Frontend: `platform-v2.js` + `platform-v2.css`
- Site entry: `index.html`
- API: existing Cloudflare Worker in `ai-backend/worker.js`
- Structured data: SQLite-backed Cloudflare Durable Object
- BIM modules: `ifc-import.js`, `ifc-viewer.js`, `ids-validator.js`, `bcf-exchange.js`

The previous `new-app.js` frontend is no longer the entrypoint. The v2 interface is a clean replacement with role-specific navigation and workflows.

## Three environments
### Customer
Project intake, product selection, project assumptions, questions, published decisions/documents and Thimo design-advisor chat.

### Thimo Team
Project portfolio and cockpit, phase gates, task planning, object register, IFC Delta Engine, supplier network and passports, Flex Engine, production package compiler, product library, document control, AI specialisms and audit history.

### Supplier
Assigned work packages, supplier passport, questions/deviations, delivery notifications, released information and Partnercoach.

## Strategy from the supplied presentation
The platform is structured around:
1. Object database with stable Thimo IDs and IFC GlobalIds.
2. Delta Engine for comparing IFC revisions and creating a reviewable impact report.
3. Supplier Passport and Supplier Portal with version-bound scope.
4. Flex Engine for property-level decision windows and freeze points.
5. Thimo Compiler for controlled, supplier-specific information manifests.
6. Six functional AI specialisms: IFC Intelligence, Ketenagent, Quality Agent, Planning Agent, Design Agent and Supplier Assistant.
7. A virtual factory network: customer/architect, engineering, independent producers, logistics and assembly connected by Thimo365 Core.

The technology approach is hybrid: reuse mature IFC/CDE/viewer/IDS/BCF and ERP/CAD-CAM functions where possible; develop Thimo-specific identity, impact, decision, release and supplier-regie logic. Start with relational storage; add a graph database only when proven relationship complexity requires it.

## Important workflow controls
- An IFC comparison is stored as a proposal. It does **not** overwrite the accepted object baseline.
- A staff user must explicitly accept a model revision after review.
- Accepting a model revision is not a technical approval or production release.
- Supplier-confirmed passport data is not automatically technically validated.
- Compiler output is a JSON concept manifest, not a machine-ready DSTV, Unitechnik or BVBS file.
- AI proposes and explains. Software validates. An authorised human makes binding technical, contractual and production decisions.
- Internal cost data and other suppliers' data are excluded from customer and supplier views.

## Database compatibility

The Cloudflare Durable Object SQLite schema is upgraded in place. Older `records` tables receive the nullable `project_id` column before the project index is created; older `sessions` tables receive the customer and supplier scope columns. The migration is additive and preserves existing records. It ignores only SQLite duplicate-column errors and propagates other migration failures.

## Demo and production status
The current deployment remains a clearly marked demo environment (`DEMO_MODE=true`) until real access codes and production settings have been configured. Demo project/product/supplier data is fictional or unvalidated.

Central document file storage is not yet enabled because the Cloudflare R2 `DOCUMENTS` binding is not configured. The UI therefore disables upload rather than pretending browser-local files are centrally shared.

The IFC browser acceptance test loads a real sample IFC, builds geometry in the 3D viewer, compares the revision and accepts it through the real local Worker in CI. Full schema validation, complete IDS rule execution, large production-model performance, and production CDE/ERP/CAD-CAM integrations remain separate acceptance tasks.

See:
- `docs/PLATFORM_V2.md`
- `docs/GEGEVENSMODEL.md`
- `docs/PRODUCTION_READINESS.md`
