# Thimo365 platform v2 — architecture

## Product direction
The supplied presentation `Thimo365 aanpak.pptx` is the primary strategic reference for the intelligent supplier-regie platform. The earlier process/information model remains the source for role boundaries, six process phases, permissions and formal decisions.

## One core, three role-specific workspaces
- Customer workspace: project intake, product choice, requirements, questions, decisions, published status and documents.
- Thimo Team: portfolio, project cockpit, phase gates, object register, revision impact, supplier network, product master, cost control, Flex Engine, Compiler and audit.
- Supplier workspace: own work packages, technical passport, released information, questions, deviations and delivery status.

All three read from the same controlled project records. The API filters data by session role and scope.

## Core information chain
1. Architect / engineering sources (IFC, drawings, specifications and decisions) enter a project with source and revision identity.
2. IFC objects receive stable Thimo IDs and retain their external IFC GlobalIds.
3. Delta Engine compares a proposed revision with the accepted baseline.
4. Differences become impact candidates linked to object, discipline, supplier, production state and schedule.
5. Supplier Portal exposes only relevant, released and version-bound packages.
6. Supplier feedback and passport data return to Thimo365 for review.
7. Flex Engine determines property-specific freeze and decision windows.
8. Thimo Compiler creates a controlled package manifest; human release is mandatory.
9. Production, logistics, assembly and quality events return to the project history.

## Strategic modules
- Object database / Thimo ID
- Delta Engine and impact workflow
- Supplier Passport and Supplier Portal
- Flex Engine / property-level freeze
- Thimo Compiler / controlled supplier packages
- Six functional AI specialisms
- Virtual factory network and supplier capability intelligence

## Technology strategy
Reuse mature tools for generic IFC parsing, CDE/document collaboration, viewer, IDS/BCF and supplier ERP/CAD-CAM interfaces where feasible. Develop Thimo-specific rules for stable identity, impact propagation, property release, supplier package compilation and decision traceability. Start with relational records and explicit links; introduce Neo4j or another graph store only if pilot evidence demonstrates a material benefit.

## Safety and authority
AI is advisory. IFC/IDS/software checks do not replace engineering review. Supplier confirmation is not technical approval. Model acceptance is not production release. The product, design, contract, price, technical and production approvals remain with authorised people.

## Current implementation boundaries
- The v2 frontend is a clean replacement entrypoint and uses role-specific navigation.
- The existing Worker provides the central record API, role filtering, AI chat, object registry and Delta Engine.
- Delta proposals no longer replace the accepted baseline until a staff user explicitly accepts the revision.
- R2 document storage is not configured. Upload is disabled in the UI.
- Demo mode remains on until access codes and production controls are configured.
- Full IFC schema validation, full IDS rule execution, BCF/CDE round trips and live ERP/CAD-CAM integrations are not claimed as complete.
