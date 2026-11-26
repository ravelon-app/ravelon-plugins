> Moved from ravelon-app (`docs/superpowers/specs/calagopus-ux.md`) when Calagopus
> became the official plugin `app.ravelon.calagopus` (2026-11-26). The brief
> describes the former built-in extension; as a plugin, Settings → Plugins
> turns it on, the key is a secret slot Ravelon keeps, consoles use
> `ravelon.net.socket`, and dragging servers into the workspace is not
> available (see `README.md`).

# Calagopus-Erweiterung — UI/UX-Designbriefing

> Ziel: Umsetzbares UI/UX-Briefing für die mitgelieferte, standardmäßig deaktivierte Calagopus-Erweiterung in Ravelon Desktop.
> Basis: `AGENTS.md`, `docs/agents/repository-guide.md`, `docs/agents/ui-checklist.md`, `docs/superpowers/specs/2026-10-31-design-system.md`, bestehende Flows (`RavelonPluginsTab`, `Rail`, `LibraryRail`, `HostsPage`, `MonitoringPage`, `WorkspacePage`, `FilesPage`/`FilesLeaf`).

## Umsetzungsstand (2026-11-25)

Umgesetzt (Code in `src-tauri/src/calagopus`, `src/calagopus`): Abschnitt
**Mitgeliefert** in Einstellungen → Plugins (aus per Vault, Policy-Sperre),
Rail-Seite **Gameserver** nur bei aktivem Schalter (Seitenleiste, App-Menü,
Befehlspalette mit Servern), Panels mit Status-Punkt, Alle/Favoriten, Suche
und Statusfilter, Panel-Dialog mit Freigabe im Browser oder kopiertem
Schlüssel (Schlüssel nie in React), eigener Pane-Typ `calagopus` mit
Status-/Power-Maschine (§4.3, Kill mit Bestätigung, Rechte-abhängig
deaktiviert), Live-Konsole mit expliziter Befehlszeile und Verlauf,
Dateien (Ordner, Textdateien im Ravelon-Editor mit Konfliktabfrage),
Backups (Liste, Erstellen, Fortschritt per Websocket), Node-SSH-Verknüpfung
mit Vorschlag und `HostPicker`, Panel-Links für seltene Aufgaben,
Fehler-/Offline-Zustände (§8) über typisierte Probleme.

Hoster-Ansicht (2026-11-25, PR #524): Eintrag **Nodes** in der
Seitenleiste ab einem bekannten Node (auch ein einzelner zeigt Ort, SFTP-Adresse und Verknüpfung),
Node-Liste mit Panel, Ort, Wartung, Problemen, Zahl sichtbarer Server und
SSH-Verknüpfung (öffnen, verknüpfen, verwaiste Verknüpfung neu setzen);
ein Node zeigt seine Server mit Kopfzeile. Identität = Panel + Node-UUID
(Name nur ohne UUID), gleiche Namen in einem Panel zeigen die kürzeste
eindeutige ID. Die Client-API kennt keine Node-Liste: Hinweis „Nodes, auf
denen Server laufen, die du sehen kannst“, Zähler bei unvollständiger
Liste „mindestens“. Große Bestände: native Liste seitenweise
(`calagopus_servers(page)`, 100 je Seite), erste Seite sofort, weitere
nacheinander bis 200 Seiten ohne Nachfrage, „Server werden geladen … X von
Y“, *Laden stoppen*/*Mehr laden*, fehlgeschlagene Folgeseite als Hinweis
mit *Weiter*; jede Ladung hat eine Nummer, veraltete Seiten (Aktualisieren,
Stopp, Vault-Wechsel, Panel entfernt) werden verworfen, doppelte Server
beim Verschieben der Seiten nie gezeigt. Liste mit `useRowWindow` ab
`VIRTUALIZE_FROM`, eine Zeile im Tab-Fokus, ↑/↓/Bild↑/Bild↓/Pos1/Ende,
Shift+F10/Kontextmenü, ↑/↓ und Enter aus dem Suchfeld, `aria-setsize`/
`aria-posinset`. Suche: lokal sofort, solange Seiten fehlen zusätzlich
Panel-Suche (250 ms entprellt, Antworten älterer Eingaben verworfen),
Treffer zusammengeführt. Befehlspalette ab 500 Servern nur Favoriten und
die ersten Treffer. Evidenz: Browser-Fixture `hoster.example.com`
(10.000 Server, 26 Nodes), kein echtes großes Panel.

Übersicht und Benutzer (2026-11-25, PR #524): Zeile mit Spieladresse
(Alias oder IP:Port, Kopieren), Limits CPU/RAM/Disk und „Geteilt“ bzw.
Eigentümername; Server-Tab **Übersicht** mit Adresse, allen Ports
(`allocations.read`), Limits neben aktueller Auslastung (offene Konsole,
sonst eine Abfrage, offline keine Werte), Node mit Ort/SFTP und – nur mit
Admin-Schlüssel – Kapazität, sowie Benutzern (hinzufügen per E-Mail,
Rechte bearbeiten, entfernen; nur eigene Rechte wählbar). Seite
**Benutzer**: Personen mit ihren Servern, Unterbenutzer in 40er-Schüben
nacheinander gelesen; Admin-Schlüssel zusätzlich alle Panel-Konten,
Eigentümer je Server und Eigentümerwechsel mit Bestätigung. Erweiterte
Rechte nur per Häkchen beim Verbinden (*Server-Benutzer verwalten*,
*Panel-Verwaltung*, *Server-Eigentümer ändern*), nie automatisch; ohne
Recht steht „nicht erlaubt“ statt eines Werts. Workspace-Seitenleiste
**Gameserver**: Suche über Panels, Favoriten zuerst, Klick/Enter nach
*Öffnen in*, Ziehen auf Tab-Leiste, leeren Workspace oder Bereich (Mitte
ersetzt, Rand teilt) mit eigenem Drag-Typ, der nur aus diesem Fenster und
im selben Vault öffnet. Evidenz: Browser-Fixture `game.example.net`
(acht Server auf `game01`), kein echtes Panel.

Vollseitige Panel-Bedienung & Plugin-Grenze (2026-11-25, PR #524):
Plugin-eigener Einstieg über Dashboard/Serverliste mit Hoster-Ansichten
(*Nodes* und *Benutzer* eindeutig auf Panel-Ebene). Klick auf einen Server
navigiert innerhalb des Plugins in die vollseitige Server-Ansicht mit
kontextueller Sidebar (`ServerSidebar`), Status-/Power-Karte, Bereichen
(*Konsole* mit Ressourcenleiste, *Übersicht*, *Dateien*, *Backups*,
*Benutzer*, *Netzwerk*), durchsuchbarem *Serverwechsler* (`ServerSwitcher`,
behält den aktuellen Bereich bei) und Zurück-Navigation mit
wiederhergestelltem Listen-, Filter-, Such-, Auswahl- und Scroll-Zustand.
Explizites *Im Workspace öffnen* bewahrt Workspace-Picker, Tabs, Splits und
Drag-and-drop ohne doppelte Konsolen-Streams (ref-counted in `registry.ts`).
Zusätzlich bewusst bedienbares *Webpanel in Ravelon öffnen* über die
bestehende isolierte Browser-Pane-Infrastruktur (`browser_view.rs`): nur
validierte Panel-URL ohne Schlüsselübertragung, separate Webanmeldung, keine
Tauri-IPC, keine CSP-/iframe-Ausnahmen. Einheitliche Registrierung unter
Einstellungen → Plugins → Integriert (`src/calagopus/plugin.ts`) mit sauberem
Lifecycle-Abbau bei Aus/Policy/Vault-Sperre (keine verdeckten Daten, offene
Calagopus-Panes und Konsolen werden geschlossen).

Bewusste Abweichungen: nur HTTPS (HTTP allein für `localhost`), statt
Warnung und Bestätigung; Admin-Rechte nur auf ausdrückliche Wahl, kein „Produktiv“-Marker.

Offen gegenüber diesem Briefing: Server-Inspector, Nodes aufgeklappt
unter jedem Panel in der Seitenleiste, Spalten-Tabelle mit Sortierung,
Node-Live-Status (Wings-Systemdaten), Upload/Umbenennen/Löschen/Archive/Rechte im
Dateibereich, Wiederherstellen/Herunterladen/Schützen von Backups in
Ravelon (heute Panel-Link), FindBar und Kontextmenü in der Konsole,
Calagopus im Workspace-Werkzeugpanel und eigenes Tab-Icon, „Neuen
SSH-Host anlegen“ aus dem Verknüpfungsdialog.

---

## 1. Produkt-Einordnung & Architekturgrenzen

- **Erweiterungstyp:** Mitgelieferte First-Party-Erweiterung (nativ in Ravelon integriert, **kein** Drittanbieter-`iframe`-Panel aus `docs/plugins.md`, da dieses strikt `connect-src 'none'` und keinen Vault-/Netzwerkzugriff hat).
- **Standardzustand:** **Aus** (pro aktivem Vault gespeichert; ein neuer oder anderer Vault startet ebenfalls mit **Aus**).
- **Zero-Footprint wenn deaktiviert:** Kein Eintrag in `Rail`, kein Tool in `WorkspacePage`, keine Calagopus-Treffer in `CommandPalette` (Ausnahme: Settings-Suche `searchSettings` findet „Calagopus“ unter *Einstellungen → Plugins*).
- **Sicherheits-Invarianten:**
  - API-Schlüssel (persönlicher Schlüssel) liegen ausschließlich verschlüsselt im Rust-Vault. React erhält nur redigierte Metadaten (z. B. `hasClientKey`).
  - Kein stilles TLS-Fallback, keine Umgehung von Zertifikatsprüfungen.
  - Konsolen-WebSockets (Wings) und laufende Transfers leben in einer eigenen Registry außerhalb des React-View-Lifecycles (analog `src/terminal/registry.ts`), damit Seitenwechsel, Splits und Tab-Wechsel keine Sitzungen abbrechen.
  - Bei Vault-Sperre oder Vault-Wechsel werden laufende Anfragen, WebSockets und Caches sofort über `onVaultBoundWorkCancelled` beendet.

---

## 2. Aktivierung & Vault-Onboarding

### 2.1 Aktivierung in `Settings → Plugins` (`RavelonPluginsTab`)

Oberhalb des bestehenden Abschnitts **Installiert** (`customize.plugins.installed`) kommt ein Abschnitt **Mitgelieferte Erweiterungen** (`Section` + `Row` aus `src/components/settings.tsx`):

| Element | Komponente / Token | Verhalten |
| --- | --- | --- |
| Zeile **Calagopus** | `Row` mit `IconServer` / Calagopus-Icon, Badge „Mitgeliefert“ (`--surface-raised`, `--fg-secondary`) | Ein-Satz-Beschreibung: „Spielserver-Panels, Konsolen, Dateien und Backups in Ravelon verwalten.“ |
| Schalter | `Switch` | Schaltet für den aktiven Vault ein/aus. Kein Drittanbieter-Fingerprint-Review nötig. |
| Schnellaktion (wenn aktiv) | `Button size="sm" variant="ghost"` „Öffnen“ | Navigiert direkt zur Calagopus-Seite. |
| Machine Policy | `<ManagedBadge />` + `Note` | Wenn Plugins/Calagopus per `policy.json` gesperrt sind: Schalter deaktiviert, klarer Policy-Hinweis. |

- **Nach dem Einschalten:** `Rail` zeigt den Eintrag **Calagopus** (sortierbar via `railOrder` analog `src/lib/railOrder.ts`); Toast mit Aktion „Öffnen“ (`useToast`).
- **Nach dem Ausschalten:** Laufende Calagopus-WebSockets werden getrennt, offene Calagopus-Panes sauber geschlossen (mit Hinweis bei ungespeicherten Datei-Editoren über bestehenden `closeGuard`), bestehende Panel-Konfigurationen im Vault bleiben erhalten (nicht gelöscht).

### 2.2 Erstzustand & Panel-Onboarding (pro Vault)

Beim ersten Öffnen der Calagopus-Seite ohne konfiguriertes Panel erscheint ein ruhiger `Empty`-Zustand (`src/components/ui.tsx`):
- Titel: „Noch kein Panel verbunden“
- Text: „Verbinde ein Calagopus-Panel, um Server, Konsole, Dateien und Backups zu verwalten.“
- Primärbutton (`variant="primary"`): **Panel hinzufügen**

#### Modal „Panel hinzufügen“ / „Panel bearbeiten“ (`Modal`)

| Feld | Komponente | Regeln & Progressive Offenlegung |
| --- | --- | --- |
| Panel-URL | `Field` + `Input` (`rv-mono`) | Pflichtfeld, z. B. `https://panel.example.com`. Normalisiert abschließende `/` und `/api/...`. `http://` zeigt Inline-Warnung (`--status-warning`): „Unverschlüsselte Verbindung – nur für lokale Netze empfohlen“ + explizite Bestätigung vor dem Speichern. |
| Name | `Field` + `Input` | Optional; leer übernimmt den Hostnamen der URL. |
| Persönlicher API-Schlüssel | Native, von Rust verwaltete Geheimniseingabe | Beim Anlegen erfassen. React zeigt nur den Speicherstatus und die Aktion „Ersetzen“. |
| Umgebung (optional) | `Switch` „Produktiv“ | Optionaler Marker (`--env-prod` / `--env-prod-soft`) für zusätzliche Bestätigung bei Stopp/Neustart. |
| **Erweitert (Hoster / Admin)** | Aufklappbar (`<details>`) | Für die erste Version genügt der persönliche Schlüssel. Zusätzliche Betreiberansichten setzen geprüfte API-Fähigkeiten und passende Rechte voraus. Ein eigener Admin-Schlüssel ist kein Bestandteil des Onboardings. |
| **Verbindung testen** | `Button size="sm"` im Footer links | Rust testet die URL mit dem im Vault hinterlegten Schlüssel. Ergebnis inline: `StatusDot` (`success`/`danger`) + z. B. „Verbunden als `alex` · 4 Server · Client-Zugriff“ oder konkrete Fehlerursache. |
| Speichern | `Button variant="primary"` | Speichert verschlüsselt im aktiven Vault. |

- **Post-Onboarding:**
  - Genau **1 Server** erreichbar → Server automatisch selektiert (Inspector offen, direkter Primärbutton **Konsole öffnen**).
  - **Mehrere Server** → Serverliste mit Fokus auf Suchfeld.

---

## 3. Informationsarchitektur: Einzelserver vs. Hoster

Die Calagopus-Seite nutzt das bewährte Drei-Spalten-Layout von `HostsPage` (`.rv-hosts-page`):

```text
+---------------+---------------------------------------------------+------------------------+
| LibraryRail   | PageBar (heading, Trail, Primäraktion)            | Server-Inspector       |
| (--library-w) | ------------------------------------------------- | (optional, ein-/aus-   |
|               | Toolbar: Suche (--collection-search-w), Status-   |  klappbar; ≤1280px als |
| Alle Server   | Segmented, Sortier-Select, Aktualisieren          |  Overlay-Drawer)       |
| Angepinnt     | ------------------------------------------------- |                        |
| Aufmerksamkeit| Serverliste (virtualisiert ab VIRTUALIZE_FROM)    | StatusDot + Name       |
|               |                                                   | Allocation (Copy)      |
| Panels        | [●] survival-01   198.51.100.10:25565  eu-01 ...  | [Konsole öffnen]       |
|  ▾ Main Panel | [○] staging-mc    198.51.100.11:25566  eu-01 ...  | [Dateien] [Backups]    |
|    eu-node-01 | [!] proxy-edge    198.51.100.12:25577  eu-02 ...  | [Node-SSH] [Web-Panel] |
|    eu-node-02 |                                                   | Metriken, Details,     |
|               |                                                   | Berechtigungen         |
| [+ Panel]     |                                                   |                        |
+---------------+---------------------------------------------------+------------------------+
```

### 3.1 Anpassung an die Betriebsgröße

| Kriterium | Einzelserver / Kleines Setup (1 Panel, ≤ 10 Server, kein Admin-Key) | Hoster / Großes Setup (mehrere Panels, Nodes, 50–1000+ Server) |
| --- | --- | --- |
| `LibraryRail` | Schlank: *Alle Server*, *Angepinnt*, *Panels* (1 Eintrag). Keine leeren Node-/Admin-Abschnitte. | Vollständig: *Alle Server*, *Angepinnt*, *Aufmerksamkeit nötig* (Fehler/Gesperrt/Überlast), *Panels* (aufklappbar mit *Nodes* + Node-StatusDot + Serverzähler + SSH-Indikator), optional `LibraryTags` (Eier/Tags). |
| Liste | Ruhige Zeilen (`--row-h-two-line` oder `--row-h-default`), sofortige Übersicht ohne Spaltenüberladung. | Virtualisierte Tabelle (`useRowWindow`, `TableColumnHeader`, `useColumnWidths`): Spalten **Server** (StatusDot + Name + Short-ID), **Adresse** (Mono `IP:Port`), **Node** (Name + SSH-Badge), **Auslastung** (CPU % · RAM), **Aktionen**. |
| Suche & Filter | Client-seitiger Sofortfilter über Name, Short-ID, Allocation. | Debounced (250 ms) Server-Suche über Panel-API (Name, UUID, Allocation, Node, Besitzer im Admin-Modus) + `Segmented` (`Alle \| Läuft \| Gestoppt \| Problem`) + `Select` Sortierung + Pagination/Nachladen mit Zähler „Zeige X von Y“. |
| Panel-Verwaltung | Kontextmenü auf Panel-Eintrag (*Bearbeiten*, *Aktualisieren*, *Entfernen*). | Zusätzlich Health-Dot pro Panel in `LibraryRail`, partieller Ausfall isoliert auf das betroffene Panel. |
| Footer in `LibraryRail` | `.rv-library-footer` mit Button **Panel hinzufügen**. | Identisch; bei mehreren Panels zusätzlich Aktualisieren-Aktion in `PageBar`. |

### 3.2 Responsive Verhalten (Pflichtbreiten: 1440 / 1024 / 760 px)

- **1440 px:** `Rail` + `LibraryRail` (`--library-w`, `LibraryResizer`) + Liste + `Server-Inspector` sichtbar.
- **1024 px (`≤ 1280 px`):** `Server-Inspector` standardmäßig eingeklappt, per `PageBar`-Button **Details** als rechter Drawer öffenbar (exakt wie `HostsPage`). Spalte *Auslastung* bleibt kompakt (`CPU · RAM`).
- **760 px (`≤ 1000 px`):** `LibraryRail` wird zum linken Filter-Drawer (`data-open`, Trigger-Button **Filter** in der Toolbar); Tabelle blendet nachrangige Spalten (*Node*, *Auslastung*) zugunsten von *Server* + *Adresse* + *Status* aus (alle Details bleiben im Inspector erreichbar).

---

## 4. Workspace-Integration, Konsole, Status & Power

### 4.1 Einbettung in `WorkspacePage`

- **Eigener Pane-Typ (`kind: "calagopus"`):** Ein Calagopus-Server öffnet sich als regulärer Workspace-Tab oder Split-Pane (`PaneView`), sodass Betreiber z. B. links die Spielserver-Konsole und rechts per SSH den zugrunde liegenden Node (`journalctl` / `docker stats`) parallel bedienen können.
- **Platzierung:** Respektiert Ravelons bestehendes Placement-Modell (`New tab`, `Split right`, `Split below`, `Replace active pane`) per Doppelklick, Kontextmenü oder Drag-and-Drop aus der Liste / aus dem Workspace-Toolpanel.
- **Workspace-Toolpanel („Verbindungen & Werkzeuge“):** Wenn Calagopus aktiv ist, erscheint **Calagopus** als Eintrag im Tool-`Select` der rechten Workspace-Seitenleiste (kompakte Server-Suchliste zum schnellen Öffnen/Splitten per Klick oder Drag-and-Drop).
- **Tab-Icon:** Eigenes Calagopus-/Server-Icon im `WorkspaceTab`, inkl. Aufmerksamkeits-Punkt (`AttentionDot`) bei getrenntem Stream oder fehlgeschlagener Power-Aktion.

### 4.2 Aufbau des Server-Panes

```text
+---------------------------------------------------------------------------------+
| [● Läuft] survival-01 · eu-node-01   CPU 34% · RAM 3,2/8 GiB   [▶][↻][■][⋮]    |
| [ Konsole | Dateien | Backups ]                   [Node-SSH] [Split] [Zoom] [×] |
+---------------------------------------------------------------------------------+
| (Optionaler Zustandsbanner: Stream getrennt / Server gesperrt / Wiederherstellung)|
+---------------------------------------------------------------------------------+
| 14:22:01 [Server thread/INFO]: Done (4.21s)! For help, type "help"              |
| 14:22:18 [Server thread/INFO]: Player joined the game                           |
|                                                         [↓ Zum Ende springen]   |
+---------------------------------------------------------------------------------+
| > say Wartung in 5 Minuten                                              [Senden]|
+---------------------------------------------------------------------------------+
```

- **Header (`.rv-pane-chrome`):**
  - Links: `StatusDot` + Textlabel + Servername (klickbar für kurzes Server-Info-Popover mit Allocation-Copy & Panel-Name).
  - Mitte: Live-Telemetrie in `rv-t-data` (`tabular-nums`): `CPU`, `RAM` (aktuell/Limit), `Disk` (auf schmalen Panes `< 560 px` nur `CPU · RAM`, Disk & Netzwerk-I/O im Tooltip/Inspector). Bei Ressourcen-Schwellenwert ≥ 85 % `--status-warning`, ≥ 95 % `--status-danger`.
  - Rechts: **Power-Leiste**, **Node-SSH**-IconButton (wenn verknüpft oder zum Verknüpfen), Standard-Pane-Aktionen (`SplitH`, `SplitV`, `Zoom`, `Close`).
- **Sub-Navigation im Pane:** `Segmented` oder kompakte Tab-Leiste (`role="tablist"`): **Konsole**, **Dateien**, **Backups**.
  - Wechsel zwischen *Konsole*, *Dateien* und *Backups* trennt den Konsolen-WebSocket **nicht** (Registry hält Stream und Scrollback aktiv).
  - Auf Wunsch können *Dateien* eines Servers auch als eigener Split-Pane daneben geöffnet werden („Dateien im Split öffnen“).
- **Konsolen-Ausgabe:**
  - Verwendet `--terminal-bg`, `--terminal-fg`, `--terminal-selection` und `--font-mono` (ANSI-Farben aus dem aktiven Ravelon-Terminal-Theme).
  - Unterstützt `FindBar` (`Mod+F`), Textauswahl/Kopieren, Autoscroll-Pause beim Hochscrollen mit schwebendem Chip „Zum Ende“, Kontextmenü (*Kopieren*, *Alles auswählen*, *Ansicht leeren*, *Ausgabe speichern …*).
- **Befehlszeile:**
  - Einzeiliges Mono-Feld am unteren Rand (`>`-Prefix), Befehlshistorie (`↑`/`↓`, pro Server im Arbeitsspeicher), `Enter` sendet den Befehl an Wings.
  - Wenn `status === "offline"` oder Recht `control.console` fehlt: Eingabefeld deaktiviert mit ruhigem Platzhalter („Server starten, um Befehle zu senden“ bzw. „Nur Lesezugriff auf Konsole“).

### 4.3 Status- & Power-Zustandsmaschine

Status wird **immer** über `StatusDot` + Text dargestellt (niemals Farbe allein):

| Server-Status | `StatusDot` | Label (DE / EN) | Erlaubte Power-Aktionen |
| --- | --- | --- | --- |
| `running` | `success` | Läuft / Running | **Neustarten**, **Stoppen**; *Erzwingen (Kill)* nur im `⋮`-Menü |
| `starting` | `warning` | Startet … / Starting… | **Stoppen**; *Erzwingen (Kill)* im `⋮`-Menü |
| `stopping` | `warning` | Stoppt … / Stopping… | **Erzwingen (Kill)** als `danger`-Button sichtbar |
| `offline` | `idle` | Gestoppt / Offline | **Starten** (primäre Aktion) |
| `installing` | `info` | Installiert … / Installing… | Alle Power-Aktionen deaktiviert + Info-Banner |
| `restoring` | `info` | Wird wiederhergestellt … / Restoring… | Alle Power-Aktionen deaktiviert + Info-Banner |
| `suspended` | `danger` | Gesperrt / Suspended | Alle Power-Aktionen deaktiviert + Hinweis-Banner |
| `unreachable` | `danger` | Nicht erreichbar / Unreachable | **Erneut verbinden**; Power deaktiviert |

- **Schutz vor Fehlbedienung:**
  - **Erzwingen (Kill):** Immer `useConfirm({ danger: true })` mit Hinweis auf möglichen Datenverlust.
  - **Produktiv-Schutz:** Ist das Panel als *Produktiv* markiert (`--env-prod` Badge im Header), fragen auch **Stoppen** und **Neustarten** über `useConfirm` nach.
  - Während eine Power-Anfrage läuft, sperren die Power-Buttons gegen Doppelklicks (Spinner im ausgelösten Button).

---

## 5. Dateien & Backups (Progressive Offenlegung)

Beide Bereiche folgen einer klaren 3-Stufen-Offenlegung: **Stufe 1** = häufige Aufgabe sofort sichtbar, **Stufe 2** = Kontextmenü/Toolbar-Menü, **Stufe 3** = Aufklapp-Bereich oder Bestätigungs-Modal.

### 5.1 Dateien (Parität zu `FilesLeaf` / `FilesPage`)

- **Stufe 1 (Standard-Ansicht):**
  - Kopfzeile: Breadcrumb-Pfad (klickbare Segmente + Klick zum direkten Bearbeiten des Pfads), **Ebene hoch**, **Aktualisieren**, Inline-Filter im Ordner, Primär-Aktionen **Hochladen** und **Neu** (Menü: *Neue Datei*, *Neuer Ordner*).
  - Tabelle (`TableColumnHeader`, `useRowWindow`, `rv-t-data` für Größe/Zeit): Spalten **Name**, **Größe**, **Geändert**.
  - Doppelklick / `Enter` auf Ordner navigiert hinein; auf Text-/Config-Dateien (`server.properties`, `.yml`, `.json`, `.toml`, `.cfg`, `.log`, `.txt`, `.sh`) öffnet im bestehenden Ravelon-`EditorLeaf` (mit `Mod+S` direkt zurück an die Calagopus-File-API und Unsaved-Guard).
  - Drag-and-Drop lokaler Dateien vom Desktop direkt in die Dateiliste startet Upload; kompakte Transfer-Fußleiste (`TransferRow`-Muster) zeigt Fortschritt und Abbrechen-Button.
- **Stufe 2 (Kontextmenü / `⋮`-Menü pro Zeile oder Mehrfachauswahl):**
  - *Im Editor öffnen*, *Herunterladen*, *Umbenennen*, *Duplizieren*, *Verschieben …*, *Komprimieren (.tar.gz)*, *Entpacken* (nur bei Archiven), *Berechtigungen …* (wiederverwendetes `PermissionsDialog`-Muster), *Versteckte Dateien anzeigen* (Toggle in Toolbar-`⋮`), *Löschen* (`danger: true`, `useConfirm` mit Namen/Anzahl).
- **Stufe 3 (Schutzgrenzen & Sonderfälle):**
  - Dateien über Text-Größenlimit (z. B. > 5 MiB) oder Binärdateien öffnen sich nicht im Editor, sondern bieten **Herunterladen** statt UI-Blockade.
  - Namenskonflikte beim Upload nutzen das `TransferConflictDialog`-Muster (*Ersetzen*, *Überspringen*, *Abbrechen*).

### 5.2 Backups

- **Stufe 1 (Standard-Ansicht):**
  - Kopfzeile: Kontingent-Anzeige (`3 / 5 Backups` + kleiner Fortschrittsbalken; bei Limit `0`: ruhiger Hinweis „Backups sind für diesen Server nicht aktiviert“) + Primärbutton **Backup erstellen** (deaktiviert bei vollem Limit oder aktivem Backup/Restore).
  - Liste (`--row-h-two-line`): Name, Status (`StatusDot` + *Fertig*, *Wird erstellt …*, *Fehlgeschlagen*, Schloss-Symbol bei *Geschützt*), Erstellungszeit, Größe (`rv-t-data`).
  - Sichtbare Hauptaktionen je Zeile (bei Auswahl/Fokus stets sichtbar, nie nur per Hover): **Herunterladen**, **Wiederherstellen**, `⋮`-Menü.
- **Stufe 2 (Zeilen-Details & Menü):**
  - Aufklappbare Zeile / Inspector-Sektion zeigt Prüfsumme (mit Copy-Button), genaue Uhrzeit und ignorierte Pfade.
  - `⋮`-Menü: *Schützen / Schutz aufheben* (Lock-Toggle), *Prüfsumme kopieren*, *Löschen* (`danger: true`; bei geschütztem Backup deaktiviert mit Tooltip „Geschütztes Backup zuerst entsperren“).
- **Stufe 3 (Modals):**
  - **Backup erstellen (`Modal`):** Standardmäßig nur optionales Feld **Name** + Button **Backup erstellen**. Darunter aufklappbares `<details>` **Erweitert**: *Schutz vor Löschen aktivieren* (`Switch`) und *Ignorierte Dateien/Ordner* (`Textarea`, ein Muster pro Zeile).
  - **Backup wiederherstellen (`Modal`, destruktiv):** Zeigt Backup-Name & Zeitstempel, weist auf Unterbrechung des Servers hin. Optionale Checkbox **Vorhandene Dateien vorher löschen** ist standardmäßig **aus** (Aktivierung zeigt Warnhinweis `--status-warning`). Primärbutton `variant="danger"`: **Wiederherstellen**.

---

## 6. Node-SSH-Verknüpfung

Verbindet Calagopus-Nodes mit bestehenden SSH-Hosts im selben Vault (nur Referenz `hostId`, keine doppelten Zugangsdaten):

1. **Einstiegspunkte:**
   - **Server-Pane-Header** (Button **Node-SSH**),
   - **Server-Inspector** (Zeile *Node* mit Aktion),
   - **LibraryRail** (Admin-Modus: Node-Zeile mit kleinem SSH-Indikator + Kontextmenü *SSH öffnen* / *SSH verknüpfen*).
2. **Fall A — Node bereits verknüpft:**
   - Klick auf **Node-SSH öffnen** ruft Ravelons regulären SSH-Flow `requestConnect(hostId, "split-right")` auf (mit vollem Host-Key-Pinning, Agent/1Password/Passphrase-Prompt).
   - Sekundäraktionen im Menü: *In neuem Tab öffnen*, *Dateien (SFTP) öffnen*, *Verknüpfung ändern*, *Verknüpfung lösen*.
3. **Fall B — Node noch nicht verknüpft:**
   - Öffnet kompaktes Verknüpfungs-`Modal` für `(Panel, Node-Name / FQDN)`:
     - **Automatischer Vorschlag** (falls ein SSH-Host im aktiven Vault denselben Hostnamen/FQDN oder dieselbe IP hat): ein Klick auf **„`eu-node-01` verknüpfen“**.
     - **Manuelle Auswahl** über bestehenden `HostPicker` (`src/components/HostPicker.tsx`).
     - **Neu anlegen:** Button **Neuen SSH-Host anlegen** öffnet `HostEditor` vorbefüllt mit Node-Label und FQDN/IP; nach `onSaved` wird der neue Host direkt mit dem Node verknüpft.
4. **Fall C — Verwaiste Verknüpfung:**
   - Verknüpfter Host wurde gelöscht → Hinweis „Verknüpfter SSH-Host nicht gefunden“ mit Direktaktionen **Neu verknüpfen** und **Verknüpfung lösen**.

---

## 7. Rechte- & Rollenmodell im UI

Calagopus/Pterodactyl liefert pro Server feingranulare Berechtigungen (`control.*`, `file.*`, `backup.*`, `websocket.connect`) sowie Panel-weit Client- vs. Admin-Zugriff.

| Situation | UI-Verhalten |
| --- | --- |
| Fehlendes Leserecht für ganzen Bereich (z. B. `backup.read`, `file.read`, `websocket.connect`) | Sub-Tab (*Konsole / Dateien / Backups*) bleibt an fester Position (kein Springen der Navigation), zeigt bei Auswahl `Empty` mit klarem Grund: „Kein Zugriff auf Backups“ + fehlender Berechtigung in `rv-t-meta`. |
| Fehlendes Schreib-/Aktionsrecht (z. B. `control.stop`, `file.delete`, `backup.create`, `backup.restore`) | Betroffener Button bzw. Menüeintrag bleibt sichtbar aber `disabled`, mit `tipProps`-Tooltip „Keine Berechtigung: …“. |
| Nur Lesezugriff auf Dateien (`file.read-content` ohne `file.update`) | Datei öffnet im `EditorLeaf` mit ruhigem Badge „Schreibgeschützt“; Speichern deaktiviert. |
| Nur Client-Schlüssel (kein Admin-Schlüssel) | Admin-/Node-Verwaltungsansichten werden nicht angezeigt; Client-Oberfläche wirkt vollständig und eigenständig. |
| Eingeschränkter Subuser | Im Server-Inspector erscheint unter aufklappbarem **Berechtigungen** eine kompakte Zusammenfassung (z. B. „Eingeschränkt · 7 Berechtigungen“ + Liste der erlaubten Gruppen). |

---

## 8. Fehler-, Offline- & Edge-States

Alle Fehlermeldungen folgen `docs/agents/repository-guide.md#ui-and-copy`: neutral, kurz, sagen **was** fehlgeschlagen ist und **was zu tun ist**.

| Fehlerklasse | Darstellung | Nutzeraktion |
| --- | --- | --- |
| **401 Authentifizierung fehlgeschlagen** | Inline-Banner (`--status-danger-soft`, `--status-danger`) auf Panel-Ebene. Kein Endlos-Polling. | **Schlüssel aktualisieren** (öffnet Panel-Modal auf Token-Feld). |
| **403 Server-Recht live entzogen** | Toast (`err`) + sofortiger Refresh der Server-Berechtigungen. | Aktualisierte Disabled-Zustände im UI. |
| **404 Server entfernt/transferiert** | `Empty`/Hinweis im Pane: „Dieser Server ist im Panel nicht mehr vorhanden.“ | **Tab schließen** / **Liste aktualisieren**. |
| **409 Konflikt (Installiert / Restore / Transfer)** | Ruhiger Info-Banner (`--status-info-soft`) oberhalb der Ansicht. | Konfliktierende Power-/Datei-Aktionen deaktiviert bis Abschluss. |
| **429 Rate Limit** | Ruhiger Warn-Banner mit Cooldown-Hinweis („Zu viele Anfragen. Erneuter Versuch in X s.“). | Manueller Retry nach Ablauf, kein Toast-Spam. |
| **TLS- / Zertifikatsfehler** | Fehlerkarte mit Klartext-Ursache. **Kein** „Trotzdem verbinden“-Bypass. | **Panel bearbeiten** / **Erneut versuchen**. |
| **Panel nicht erreichbar (Timeout/DNS)** | Partiell pro Panel: `StatusDot` `danger` in `LibraryRail`, andere Panels bleiben nutzbar. | **Erneut versuchen** / **Panel bearbeiten**. |
| **Wings-WebSocket getrennt** | Konsolen-Scrollback bleibt lesbar; schmaler Banner über der Befehlszeile mit Backoff-Status. | **Jetzt verbinden** + (wenn verknüpft) **Node via SSH prüfen**. |
| **Datei-Upload / Download fehlgeschlagen** | Fehlerstatus direkt an der `TransferRow` (wie `FilesPage`), bestehende Ansicht bleibt intakt. | **Erneut versuchen** / **Verwerfen**. |

---

## 9. Tastatur, Fokus & Barrierefreiheit

Keine neuen Standard-Chords, die bestehende `src/lib/keymap.ts`-Bindings (`Mod+1..9`, `Mod+K`, `Mod+F`, Terminal-Ctrl-Chords) überschreiben.

| Kontext | Taste(n) | Aktion |
| --- | --- | --- |
| Global | `Mod+K` | `CommandPalette`: findet Seite „Calagopus“, verbundene Server (nach Name/Short-ID/Node) und Aktionen (*Konsole öffnen*, *Dateien*, *Backups*, *Node-SSH*). |
| Global (optional) | Konfigurierbar in *Einstellungen → Tastenkürzel* | `page.calagopus` standardmäßig ohne festen Konflikt-Chord (frei belegbar). |
| Serverliste | `/` oder `Mod+F` | Fokus ins Suchfeld. |
| Serverliste | `↑` / `↓` | Zeilenauswahl bewegen (auch aus dem Suchfeld heraus, analog `HostsPage`). |
| Serverliste | `Enter` / `Shift+Enter` | Konsole öffnen (Standard-Placement / Split rechts). |
| Serverliste | `Shift+F10` / `ContextMenu` | Kontextmenü der selektierten Zeile öffnen. |
| Serverliste | `Escape` | Suche leeren bzw. offenen Drawer/Inspector schließen (Fokus zurück auf Trigger). |
| Server-Pane | `←` / `→`, `Home` / `End` | Wechsel im `tablist` (*Konsole* / *Dateien* / *Backups*). |
| Konsole | `Enter`, `↑` / `↓` | Befehl senden; Befehlshistorie blättern. |
| Konsole | `Mod+F` | Bestehende `FindBar` für Konsolen-Scrollback öffnen. |
| Konsole / Power | *Bewusst keine Einzeltasten* | Power-Aktionen (Stopp/Neustart/Kill) nie über ungeschützte Einzeltasten, nur per Button, Menü oder `CommandPalette`. |
| Dateiliste | `↑`/`↓`, `Enter`, `Backspace`/`Alt+↑`, `F2`, `Delete`, `Mod+R` | Navigation, Öffnen, Ebene hoch, Umbenennen, Löschen (bestätigt), Aktualisieren (analog `FilesLeaf`). |

- **Fokus-Regeln (`2026-10-31-design-system.md` §6):** Sichtbarer `--focus-ring` (`--focus-width`) bei `:focus-visible`, Inset-Ring in Tabellen/Listen/Menüs, Fokus-Rückgabe beim Schließen von Modals/Drawern, vollständige Unterstützung für `data-contrast="more"`, `data-density="compact"|"cozy"` und `--ui-scale`.

---

## 10. Komponenten- & Token-Mapping für die Entwicklung

| Fläche | Wiederverwenden | Tokens / Klassen |
| --- | --- | --- |
| Aktivierung | `Section`, `Row`, `Note`, `ManagedBadge` (`src/components/settings.tsx`), `Switch`, `Button` | `.rv-settings-section`, `.rv-setting-row` |
| Seitenrahmen | `Rail` (konditionaler Eintrag), `PageBar` (`heading`), `LibraryRail` (`LibraryHeader`, `SideItem`, `LibraryResizer`, `LibraryTags`) | `--surface-chrome`, `--surface-canvas`, `--library-w` |
| Listen & Suche | `SearchField`, `Segmented`, `Select`, `TableColumnHeader`, `useColumnWidths`, `useRowWindow`, `ContextMenu`, `Menu` | `--collection-search-w`, `--row-h-default`, `--row-h-two-line`, `--state-selected` |
| Status & Metriken | `StatusDot`, `UsageMeter`-Muster aus `MonitoringPage`, `Tag` | `--status-success/warning/danger/info` (+ `-soft`), `--env-prod`, `rv-t-data` (`tabular-nums`) |
| Modals & Feedback | `Modal`, `Field`, `Input`, `PasswordInput`, `Textarea`, `useConfirm`, `usePrompt`, `useToast`, `Empty` | `--surface-overlay`, `--corner-lg`, `--shadow-lg` |
| Konsole & Workspace | `PaneView` (neuer Leaf-Kind), `FindBar`, `IconButton`, `Tooltip` (`tipProps`) | `--terminal-bg`, `--terminal-fg`, `--font-mono`, `.rv-pane-chrome` |
| Dateien & Editor | `EditorLeaf`, `PermissionsDialog`, `TransferConflictDialog`, `TransferRow`-Muster | `--row-h-dense`, `rv-t-data` |
| Node-SSH | `HostPicker`, `HostEditor` (`onSaved`), `useUI.requestConnect` | Bestehende SSH-Connect-Dialoge unverändert |

---

## 11. Copy-, i18n- & Abnahme-Checkliste

- **Copy-Regeln:** Kurze Substantive für Titel/Tabs (*Konsole*, *Dateien*, *Backups*, *Panels*, *Nodes*), einheitliche Verben (*Verbinden*, *Aktualisieren*, *Erneut versuchen*, *Abbrechen*, *Speichern*, *Öffnen*), kein Marketing-Sprech, keine Ausrufezeichen, keine internen Implementierungshinweise im UI-Text.
- **Lokalisierung:** Alle sichtbaren Strings unter neuem Namespace `calagopus.*` (+ `backend.*` für Rust-Fehler) in **allen** Katalogen unter `src/locales/` (`en.json` Quelle, `de.json` manuell geprüft, Rest per `npm run i18n:missing` / `i18n:merge`, Abschluss mit `npm run i18n:check`).
- **UI-Abnahme (`docs/agents/ui-checklist.md`):**
  - Verifikation in **1440 px**, **1024 px** und **760 px** in Ravelon Night, Ravelon Day, einem Custom-Theme sowie `compact`-Dichte und Zoom ≠ 100 %.
  - Geprüfte Zustände: deaktiviert (Zero-Footprint), leer (Onboarding), 1 Server, > 50 Server (Hoster/Nodes), laufende Konsole + Split neben Node-SSH, Read-only-Berechtigungen, 401-Token-Fehler, getrennter WebSocket, destruktive Bestätigungen (*Kill*, *Backup wiederherstellen*, *Datei löschen*).
