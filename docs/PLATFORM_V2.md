# Thimo365 v2 — functionele uitwerking

## Leidende aanpak
Gebaseerd op de aangeleverde presentatie *Thimo365 aanpak.pptx*. De centrale gedachte: Thimo365 hoeft geen eigen fabriek te bezitten; het moet de intelligentie bezitten waarmee zelfstandige producenten als één digitaal aangestuurd netwerk samenwerken.

## 1. Objectdatabase en Thimo-ID
Elk bouwdeel wordt als zelfstandig object geregistreerd met stabiele Thimo-ID, IFC GlobalId, type, naam, discipline, verdieping, eigenschappen, bronmodel, revisie, status en wijzigingshistorie. GlobalId is een externe sleutel en niet de enige interne identiteit.

## 2. Delta Engine
Vergelijking tussen twee IFC-revisies levert toegevoegde, gewijzigde en verwijderde objecten op. Eigenschapsverschillen worden als impactkandidaten geclassificeerd (techniek, geometrie/logistiek, commercieel/planning of informeren). De analyse is geen technische beoordeling. Een voorgestelde revisie wordt eerst als snapshot opgeslagen. De bestaande modelstand wordt alleen na expliciete menselijke acceptatie vervangen.

## 3. Knowledge Graph / relaties
Objecten kunnen gekoppeld worden aan aansluitingen, constructie, sparingen, isolatie, prestaties, leverancier, productiecapaciteit, planning, transport en montage. De eerste implementatie gebruikt relationele records en expliciete links. Een graphdatabase wordt pas toegevoegd als pilotdata aantonen dat de relatiecomplexiteit dit rechtvaardigt.

## 4. Supplier Passport en Portal
Per leverancier worden maakgrenzen, materiaal, toleranties, meetmethode, capaciteit, levertijd, wijzigingsdeadline, bestandsformaten, certificaten, duurzaamheid/EPD, prijsgrondslagen en contactinformatie vastgelegd. De leverancier bevestigt zijn eigen gegevens. Thimo Team valideert ze afzonderlijk. Het portaal toont uitsluitend toegewezen werkpakketten en vrijgegeven bronversies.

## 5. Flex Engine
Per eigenschap (bijvoorbeeld hoofdconstructie, gevelmaatvoering, sparingen, installatieposities, kleur/afwerking en losse inrichting) wordt vastgelegd wanneer informatie open is, getoetst moet worden, vaststaat, binnen opties vrij is of een nieuwe vrijgave vereist. Deadlines en freeze-points moeten met engineer, producent en planning worden gevalideerd.

Wijzigingsroutes:
- A Vrij: binnen vooraf overeengekomen opties en vóór de deadline.
- B Beheersbaar: impact op techniek, kosten, interfaces en planning beoordelen.
- C Ingrijpend: formele herbeoordeling en nieuwe vrijgave.

## 6. Thimo Compiler
De compiler selecteert objecten en aangrenzende context, koppelt bronrevisie, eisen, IDS-resultaten, BCF-issues, leverancierspaspoort en opmerkingen aan een leverancierspakket. De huidige implementatie maakt een JSON-conceptmanifest. Productiebestanden zoals DSTV, Unitechnik en BVBS vereisen gevalideerde productie-engineering en een leveranciersspecifieke koppeling. Geen autonome machineaansturing.

## 7. Zes functionele AI-agenten
IFC Intelligence, Ketenagent, Quality Agent, Planning Agent, Design Agent en Supplier Assistant. Dit zijn zes afzonderlijke specialistische instructieprofielen op één gedeelde AI-service, niet zes los gedeployde autonome modellen. IFC Intelligence ontvangt object-, revisie- en IDS-context; Ketenagent ontvangt objectrelaties en leveranciersimpact; Quality Agent ontvangt eisen en controles; Planning Agent ontvangt taken, afhankelijkheden en capaciteit; Design Agent ontvangt project- en terreinuitgangspunten; Supplier Assistant ontvangt uitsluitend de eigen leveranciersscope. Gesprekken worden per specialisme afzonderlijk opgeslagen. AI adviseert en verklaart; software vergelijkt en valideert; bevoegde mensen beoordelen en geven vrij. Bronverwijzing, onzekerheid, autorisatie en logging zijn verplicht.

## 8. Informatiestandaard per fase
SO/VO: functie, configuratie en hoofdmaatvoering. DO/TO: prestaties, interfaces en maakbare details. Vrijgave: productiemodel, toleranties en expliciet akkoord. Productie: voortgang, afwijkingen, revisiegegevens, kwaliteit en oplevering. Per eigenschap blijven bron, revisie, verantwoordelijke en validatiestatus herleidbaar.

## 9. Virtuele fabriek
Klant en architect → configuratie → engineering → gevalideerde interfaces → zelfstandige fabrieken → logistiek en montage → status en kwaliteit. Productbibliotheek en projecthistorie voeden toekomstige maakbare alternatieven. Een ontwerpmarktplaats kan later technisch passende varianten vergelijken op prijs, capaciteit, levertijd en CO₂; reserveringen vereisen contractvoorwaarden.

## 10. Hybride techniekstrategie
Gebruik bestaande software voor generieke functies: IFC-uitlezen en vergelijken (bijv. IfcOpenShell/IfcDiff), CDE/viewer/BCF, IDS-controle (bijv. Solibri/BIMcollab), ERP en CAD/CAM per leverancier. Ontwikkel Thimo-specifieke regielogica: objectidentiteit, impactregels, paspoorten, vrijgave per eigenschap en productiepakketten. Data en haalbaarheid moeten in de pilot worden getoetst.

## 11. Pilotroute en meetcriteria
- Week 1–2: eisen vastleggen en leverancierspaspoorten valideren.
- Week 3–6: twee IFC-revisies, objectdatabase en Delta Engine testen.
- Week 7–12: leveranciersportaal en impactanalyse testen.
- Maand 4–6: Flex Engine en koppelingen integreren.

Voorgestelde streefwaarden uit de presentatie: 100% relevante wijzigingen herkend, minimaal 70% minder vergelijkingstijd, minimaal 50% minder tijd voor leverancierspakket, 100% herleidbaarheid en nul gemiste kritieke wijzigingen of onbevoegde vrijgaven. Dit zijn pilotdoelen, geen gemeten prestaties of garanties.

## 12. Huidige implementatiestatus
De nieuwe v2-interface en de kernstromen voor rollen, projectregie, planning, objectregistratie, revisievergelijking, leverancierspaspoort, Flex Engine en conceptmanifest zijn gebouwd. De IFC-browseracceptatie test daadwerkelijke mesh-rendering met een samplebestand. De huidige Worker staat nog in demo-modus; R2-bestandsopslag en volledige IFC/IDS-validatie zijn nog niet ingericht. Zie `docs/PRODUCTION_READINESS.md`.
