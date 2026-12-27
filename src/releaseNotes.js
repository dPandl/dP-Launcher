export const releaseNotes = [
  {
    version: '1.0.7',
    date: '27.12.2026',
    title: 'Steuerung mit dPController',
    whatsNew: [
      'Steuerung: Der Launcher unterstützt jetzt die Mod dPController, mit den fertigen Belegungen „Legacy“ und „Modern“',
      'Steuerung: Auswahlräder lassen sich je Situation einstellen, zum Beispiel ein eigenes Rad fürs Auto',
      'Ressourcenpaket-Presets: Eigene Bilder aus dem Icon-Ordner werden an die Spieler mitgeschickt'
    ],
    bugFixes: [
      'Server-Admin: „Einmal überschreiben“, „Bei allen aktivieren“ und Grafik-Vorgaben kommen jetzt bei den Spielern an'
    ],
    adjustments: [
      'Steuerung: dPController ersetzt Controlify. Vorgaben für Controlify werden nicht übernommen'
    ]
  },
  {
    version: '1.0.6',
    date: '25.12.2026',
    title: 'Neue Mod-Version ersetzt die alte',
    whatsNew: [
      'Instanzen: Fügst du eine neue Version einer Mod hinzu, erkennt der Launcher das und ersetzt die alte nach Rückfrage',
      'Instanzen: Ist die gewählte Datei älter als die installierte, warnt dich der Launcher vorher'
    ],
    bugFixes: [
      'Instanzen: Eine von Hand hinzugefügte Mod liegt nach der Installation aus dem Store nicht mehr doppelt im Ordner'
    ],
    adjustments: [
      'Instanzen: Liegt eine Mod doppelt im Ordner, sagt dir der Launcher das vor dem Start'
    ]
  },
  {
    version: '1.0.5',
    date: '25.12.2026',
    title: 'Eigene Mods einfach hinzufügen',
    whatsNew: [
      'Mods: Mit „Eigene Mods hinzufügen“ nimmst du eigene .jar-Dateien in deine Instanzen und bei Servern dazu',
      'Mods: Fehlende Mods wie Fabric API lädt der Launcher beim Hinzufügen automatisch mit',
      'Instanzen: Vor dem Start prüft der Launcher, ob Mods fehlen, und sagt dir, welche gebraucht werden',
      'Steam Deck und TV-Modus: Eigene Dateiauswahl im Launcher, die du mit dem Controller bedienst'
    ],
    bugFixes: [
      'Steam Deck: Dateien lassen sich auswählen, auch wenn das Fenster des Systems nicht reagiert',
      'Mods: Eine selbst installierte Mod geht nach einem Update nicht mehr verloren'
    ],
    adjustments: [
      'Spielstart: Minecraft startet mit den Java-Vorgaben von Mojang, das kann gegen Abstürze helfen',
      'Steam Deck und TV-Modus: Gespeicherte Dateien landen direkt im Ordner Downloads'
    ]
  },
  {
    version: '1.0.4',
    date: '23.12.2026',
    title: 'Preset-Bilder bleiben erhalten',
    whatsNew: [
      'Ressourcenpaket-Presets: Der Launcher zeigt auch Bilder aus Paketen und aus dem Icon-Ordner von dPPresets an',
      'Ressourcenpaket-Presets: Mit „Bild entfernen“ nimmst du das Bild eines Presets wieder weg'
    ],
    bugFixes: [
      'Ressourcenpaket-Presets: Das Bild geht beim Bearbeiten oder Kopieren nicht mehr verloren'
    ],
    adjustments: [
      'Ressourcenpaket-Presets: Ist ein Bild zu groß oder unbrauchbar, sagt der Launcher das jetzt'
    ]
  },
  {
    version: '1.0.3',
    date: '22.12.2026',
    title: 'Sieh, wer gerade online ist',
    whatsNew: [
      'Server und Spielen: Neben „Online“ stehen die Köpfe der Spieler, der Name erscheint beim Drüberfahren',
      'Handy und TV-Modus: Die Namen stehen direkt neben den Köpfen',
      'Modpack: Du siehst jetzt, welche Version du installiert hast und welche neu ist'
    ],
    bugFixes: [
      'Modpack: Bei mehreren Servern merkt sich der Launcher die installierte Version für jeden Server einzeln',
      'Server: Nach dem Wechsel des Servers wird nicht mehr der Status des vorigen angezeigt'
    ],
    adjustments: []
  },
  {
    version: '1.0.2',
    date: '20.12.2026',
    title: 'Controller und Grafik bleiben, wie du sie einstellst',
    whatsNew: [
      'Grafik: Neue Spieler bekommen automatisch die Standard-Voreinstellung des Servers',
      'Controller: Lang drücken, Doppelbelegungen und Kombinationen aus Controlify 4 werden angezeigt',
      'Server-Admin: Festlegen, welche Grafik-Voreinstellung neue Spieler bekommen'
    ],
    bugFixes: [
      'Controller: Tasten, Auswahlrad und andere Einstellungen werden mit Controlify 4.1 nicht mehr zurückgesetzt',
      'Controller: Dadurch verlorene Einstellungen holt der Launcher aus der Sicherung zurück, wenn sie noch da ist',
      'Grafik: Eine Voreinstellung wirkt auch, wenn du sie vor dem ersten Spielstart oder nach dem Zurücksetzen auswählst'
    ],
    adjustments: [
      'Grafik: Der Launcher zeigt an, wenn Werte erst beim nächsten Spielstart angewendet werden'
    ]
  },
  {
    version: '1.0.1',
    date: '20.12.2026',
    title: 'Steuerung zeigt, was wirklich gilt',
    whatsNew: [
      'Server-Admin: Die Steuerung zeigt, ob alle Vorgaben hochgeladen sind oder wie viele Änderungen noch fehlen',
      'Server-Admin: Weicht eine Vorgabe von der eingestellten Taste ab, steht das rot daneben und lässt sich übernehmen'
    ],
    bugFixes: [
      'Steuerung: Eine belegte Taste wird nicht mehr als leer angezeigt, wenn noch eine Suche oder ein Filter aktiv ist'
    ],
    adjustments: [
      'Server-Admin: Vor dem Hochladen der Steuerung nennt der Launcher abweichende Vorgaben'
    ]
  },
  {
    version: '1.0.0',
    date: '19.12.2026',
    title: 'Die erste Vollversion',
    whatsNew: [
      'dP Launcher ist jetzt Version 1.0: Modpack, Updates, Grafik, Server-Admin, Handy und TV-Modus in einer App',
      'Server-Admin und Handy: Mehrere eigene Mods (.jar) auf einmal auswählen und hinzufügen'
    ],
    bugFixes: [],
    adjustments: [
      'Server-Admin: Passt eine eigene Mod nicht, steht bei ihr der Grund, die anderen werden trotzdem hinzugefügt'
    ]
  },
  {
    version: '0.4.1',
    date: '19.12.2026',
    title: 'Shader-Einstellungen für alle Shader und zuverlässige Voreinstellungen',
    whatsNew: [
      'Grafik: Im Reiter „Shader“ lässt sich jeder installierte Shader einstellen, nicht nur der aktive',
      'Grafik: Voreinstellungen enthalten die Werte aller installierten Shader'
    ],
    bugFixes: [
      'Grafik: Nach „Anwenden“ zeigen alle Reiter sofort die Werte der Voreinstellung',
      'Grafik: Eine neue Voreinstellung übernimmt auch noch nicht gespeicherte Änderungen',
      'Grafik: Shader-Änderungen gehen beim Wechseln des Reiters nicht mehr verloren'
    ],
    adjustments: [
      'Server-Admin: Hochladen klappt auch, wenn die Serverdatei auf GitHub größer als 1 MB ist'
    ]
  },
  {
    version: '0.4.0',
    date: '18.12.2026',
    title: 'Grafik-Voreinstellungen, Shader-Einstellungen und Leistungsanzeige',
    whatsNew: [
      'Grafik: Voreinstellungen vom Server auswählen oder den eigenen Stand als Voreinstellung speichern',
      'Grafik: Shader direkt im Launcher einstellen, mit den Menüseiten und Profilen des Shaders',
      'Grafik: Jede wichtige Einstellung zeigt ihren Einfluss auf die Leistung und ob der gewählte Wert leicht, mittel oder schwer ist',
      'Grafik: Filter „Nur Einstellungen mit starkem Einfluss“',
      'Grafik: Neuer Reiter „dP-Mods“ für dPSeasons, dPArcade, dPDecorations, dreamPay und dPAutomobility',
      'Server-Admin: Eigene Grafik-Voreinstellungen anlegen und an die Spieler hochladen',
      'Server-Admin: Veröffentlichte Grafikwerte mit „Von GitHub laden“ in die Testinstanz holen'
    ],
    bugFixes: [],
    adjustments: [
      'Schieberegler bei Grafikeinstellungen zeigen mit einem Farbverlauf, ab wann ein Wert viel Leistung kostet',
      'Geht ein Mod-Update nicht, nennt die Meldung den genauen Grund',
      'Shader-Auswahl und An/Aus stehen jetzt im Reiter „Iris“'
    ]
  },
  {
    version: '0.3.3',
    date: '09.12.2026',
    title: 'Mod-Prüfung erkennt mitgelieferte Platzhalter',
    whatsNew: [],
    bugFixes: [
      'Mods mit eingebettetem Platzhalter (z. B. Voxy mit „Sodium 0.9.4“) werden nicht mehr auf eine unpassende Sodium-Version installiert, die Reparatur setzt sie auf eine passende Version zurück'
    ],
    adjustments: []
  },
  {
    version: '0.3.2',
    date: '09.12.2026',
    title: 'Mod-Updates verständlich, gesammelt und rückgängig',
    whatsNew: [
      'Server-Admin: Updates werden gleich geprüft. Rot heißt, das Update geht gerade nicht, ein Klick zeigt warum',
      'Server-Admin: Blockiert eine andere Mod ein Update, bietet der Launcher an, sie mitzuaktualisieren, und prüft vorher alles zusammen',
      'Server-Admin, Mods & Addons und Handy: „Alle aktualisieren“ und „Letzte Updates zurücksetzen“',
      'Handy: Installierte Dateien zeigen verfügbare Updates und lassen sich direkt aktualisieren'
    ],
    bugFixes: [
      'Universal-Mods für Fabric und NeoForge (z. B. Zoomify) verlangen keine Abhängigkeiten des anderen Loaders mehr',
      'Quilt findet auch Fabric-Versionen, NeoForge scheitert nicht mehr an Angaben aus Fabric-Dateien',
      '„Nur Updates“ und die Scrollposition bleiben nach dem Zurückkommen von einer Mod-Seite erhalten',
      'Lange Listen in Dialogen sind scrollbar, Titel und Knöpfe bleiben sichtbar'
    ],
    adjustments: [
      'Geht ein Update nicht, steht in einem Dialog Schritt für Schritt, welche Mod blockiert und warum',
      'Versionsnummern werden kürzer angezeigt, ohne Minecraft- und Loader-Zusätze'
    ]
  },
  {
    version: '0.3.1',
    date: '05.12.2026',
    title: 'TV-Modus mit Controller verbessert, Auswahlrad als Vorgabe',
    whatsNew: [
      'Server-Admin: Das Auswahlrad lässt sich an Spieler senden, beim ersten Mal oder immer'
    ],
    bugFixes: [
      'Die Liste der Controller-Tasten stimmt besser: Aktionen, die es im Spiel nicht gibt, sind weg, fehlende Tasten von Mods wie dem Sprachchat sind da',
      'TV-Modus: In der Steuerung sieht man, wo man gerade ist, und die Titelleiste nimmt keinen Platz mehr weg',
      'TV-Modus: Nur noch ein Zurück-Knopf, schwebende Knöpfe springen beim Anwählen nicht mehr',
      'TV-Modus: Das Scrollen mit dem Stick wird bei stärkerem Ausschlag nicht mehr langsamer',
      'Der Wechsel in den Vollbildmodus aus einem maximierten Fenster ist überarbeitet'
    ],
    adjustments: [
      'TV-Modus: Der linke Stick bewegt die Maus, der rechte scrollt, geklickt wird mit RT oder L3. Die Maus ist etwas langsamer',
      'TV-Modus: „Steuerung“ zeigt ein Controller-Symbol und öffnet direkt die Controller-Ansicht',
      'TV-Modus: Der KI-Knopf ist ausgeblendet'
    ]
  },
  {
    version: '0.3.0',
    date: '05.12.2026',
    title: 'Grafikeinstellungen, Pack-Presets, Datei-Explorer und alles auch am Handy',
    whatsNew: [
      'Grafikeinstellungen direkt im Launcher: neben „Spielen“ unter „Einstellungen“ und bei eigenen Instanzen. Je nach installierten Mods gibt es Reiter für Shader, Minecraft, Fernsicht, Auflösung, Sodium und Licht. Ein Shader, der das Spiel abstürzen lässt, ist damit schnell ausgeschaltet',
      'Resourcepack-Presets mit der Mod dPPresets: im Launcher anlegen, mit Vorschaubildern sortieren und aktivieren, ohne das Spiel zu starten',
      'Server-Admin: Presets und die Grafikwerte einzelner Reiter lassen sich an Spieler senden, beim ersten Mal, einmal überschreibend oder immer. Tasten und alle anderen Einstellungen bleiben dabei',
      'Spieler können die Grafik auf die Vorgaben des Modpacks zurücksetzen',
      'Server-Admin: Bei Configs gibt es neben „Immer überschreiben“ jetzt „Einmal überschreiben“. Neue Configs gehen von selbst mit',
      'Datei-Explorer für Instanzen, Testinstanz und Server, mit sichtbarem Papierkorb zum Wiederherstellen',
      'Server-Admin: Configs verwaister Mods aufräumen, Server-Configs als ZIP herunterladen, Beschreibung und Bild des Servers ändern',
      'Tasten in Anleitungen: Platzhalter zeigen bei jedem Spieler seine eigene Belegung',
      'Handy: Instanzen, Server, Skins, Grafik, Steuerung und mehr lassen sich jetzt auch am Handy verwalten'
    ],
    bugFixes: [
      'Gelöschte Configs tauchen nicht mehr wieder in der Liste auf',
      '.properties-Dateien werden nicht mehr als eine einzige Einstellung angezeigt',
      'Handy: Nichts ragt mehr aus dem Bildschirm, die Verbindung stellt sich zuverlässiger wieder her'
    ],
    adjustments: [
      'Handy: „Zurück“ sitzt immer unten links'
    ]
  },
  {
    version: '0.2.3',
    date: '04.12.2026',
    title: 'Steuerung mit Controller-Bild und eigenem Auswahlrad',
    whatsNew: [
      'Die Steuerung zeigt jetzt ein Bild deines Controllers: Xbox, PlayStation, Switch, Steam Deck und Steam Controller. Ein Klick auf eine Taste zeigt, was sie im Spiel macht. Die Beschriftungen passen zum gewählten Controller, zum Beispiel „Kreuz“ und „L1“ bei PlayStation',
      'Der Launcher erkennt den angeschlossenen Controller selbst und zeigt das passende Bild. Er meldet sich, sobald du einmal eine Taste darauf drückst',
      'Das Auswahlrad von Controlify lässt sich im Launcher einstellen: Aktionen hinzufügen, ersetzen, verschieben und herausnehmen. Neben den Controlify-Aktionen stehen auch die Tasten der anderen Mods zur Wahl, mit Suche und Filter nach Mod',
      'Bei Tastatur & Maus gibt es jetzt auch eine Maus mit allen fünf Tasten',
      'Die Steuerung öffnet sich als große Ansicht über dem ganzen Fenster, der Zurück-Knopf unten links bringt dich wieder zurück'
    ],
    bugFixes: [
      'Server-Admin: Wird eine eigene Mod oder eine Modrinth-Mod aktualisiert, bleibt sie Pflicht. Vorher war das Schloss danach wieder offen',
      'Die falschen Fahrtasten „Fahren (Momentum)“ sind weg. Bremsen und Driften laufen bei dPAutomobility über Rückwärts und Springen'
    ],
    adjustments: []
  },
  {
    version: '0.2.2',
    date: '04.12.2026',
    title: 'Einführungstour, schnellere Mod-Liste und stabilere Anmeldung',
    whatsNew: [
      'Beim ersten Start führt eine kurze Tour durch den Launcher. Kommt später ein neuer Bereich dazu, wird nur dieser einmal erklärt. In den Einstellungen lässt sich die Tour erneut ansehen',
      'Bei allen Configs steht jetzt, zu welcher Mod sie gehören, mit dem Icon der Mod',
      'Mods lassen sich nach Pflicht sortieren',
      '„Chat & Karte“ und „Anleitungen“ erscheinen nur, wenn ein Server sie auch hat. Hat ein Server nur Chat oder nur Karte, zeigt die Seite nur das'
    ],
    bugFixes: [
      'Die Anmeldung bleibt nach einem Neustart erhalten. Vorher konnte das Verlassen der Einstellungen sie wieder löschen',
      'Seltener „Sitzung abgelaufen“ im Spiel: Beim Start prüft der Launcher die Sitzung bei Mojang und erneuert sie, wenn sie in den nächsten Stunden abläuft',
      'Nach einem Skin-Wechsel zeigt die 3D-Ansicht sofort den neuen Skin',
      'Beim Start blitzt das Fenster nicht mehr weiß auf',
      'Die Mod-Liste öffnet deutlich schneller und ruckelt beim Scrollen nicht mehr',
      'Hinweisfelder wie „_info“ in JSON-Configs erscheinen als Infotext statt als Eingabefeld',
      'Gespeicherte Datumszeilen in .properties-Configs werden nicht mehr als Beschreibung angezeigt'
    ],
    adjustments: [
      'Der Design-Kasten unten in der Seitenleiste ist weg, das aktive Design steht in der Titelleiste',
      'Server-Admin: Die Liste vor dem Veröffentlichen zeigt, ob eine Mod Pflicht wurde oder die Seite gewechselt hat, statt einer gleichen Version'
    ]
  },
  {
    version: '0.2.1',
    date: '04.12.2026',
    title: 'Server auf Standard zurücksetzen',
    whatsNew: [
      'Neuer Knopf „Auf Standard zurücksetzen“ auf der Server-Seite: Einstellungen und Configs, Mods sowie Resourcepacks und Shader lassen sich einzeln zurücksetzen, ohne den Server zu löschen. Welten, Screenshots und Serverliste bleiben, Entferntes landet im Papierkorb'
    ],
    bugFixes: [
      'Tasten, die der Admin in der Modpack-Steuerung ändert, werden jetzt auch hochgeladen. Sie gelten beim ersten Start, danach gehören sie dem Spieler'
    ],
    adjustments: [
      'Ohne Vorgaben zeigt „Jetzt hochladen“ einen Hinweis, statt 0 Vorgaben hochzuladen'
    ]
  },
  {
    version: '0.2.0',
    date: '03.12.2026',
    title: 'Handy-Verbindung im TV-Modus und zuverlässigere Updates',
    whatsNew: [
      'Im TV-Modus gibt es unten in der Seitenleiste neben deinem Konto einen Handy-Knopf. Er öffnet die Handy-Anbindung mit dem QR-Code'
    ],
    bugFixes: [
      'Der Launcher meldet ein Update erst, wenn die Datei dafür fertig hochgeladen ist',
      'Installierte Windows-Versionen laden für Updates nur noch das Setup'
    ],
    adjustments: []
  },
  {
    version: '0.1.27',
    date: '03.12.2026',
    title: 'KI-Assistent für alle Spieler',
    whatsNew: [
      'Den KI-Assistenten kann jetzt jeder mit eigenem Key nutzen: für Configs der eigenen Instanzen und Server und zum Erklären von Abstürzen. Modpack-Configs und „Mit KI schreiben“ bleiben im Admin-Modus',
      'Neuer Bereich „KI-Assistent“ in den Einstellungen: API-Key und Modell eintragen und den KI-Knopf ein- oder ausblenden',
      'In der Config-Hilfe wählst du, um welche Instanz oder welchen Server es geht. Ein Vorschlag öffnet dort die passende Datei'
    ],
    bugFixes: [
      'Beim Wechseln der Instanz auf der Mods-Seite lädt der Config-Editor erst, wenn das neue Ziel gesetzt ist'
    ],
    adjustments: [
      'Die KI-Einstellungen sind aus dem Chatfenster in die App-Einstellungen gewandert, auf der Einstellungsseite ist der KI-Knopf ausgeblendet'
    ]
  },
  {
    version: '0.1.26',
    date: '03.12.2026',
    title: 'KI-Hilfe bei Abstürzen und Anleitungen',
    whatsNew: [
      'Der KI-Assistent hat einen neuen Modus „Absturz“: Frag zum Beispiel „Warum ist mein Spiel abgestürzt?“. Er liest latest.log und den Crash-Report, nennt verdächtige Mods, Lösungsschritte und die passenden Zeilen aus dem Log',
      'Im Anleitungs-Editor gibt es „Mit KI schreiben“: aus Stichpunkten einen Text erstellen oder einen vorhandenen überarbeiten. Erst siehst du eine Vorschau, dann ersetzt du den Text oder hängst ihn an. Bilder bleiben beim Ersetzen erhalten',
      'Beides geht auch vom Handy und ist nur für Server-Admins mit eigenem KI-Key sichtbar'
    ],
    bugFixes: [],
    adjustments: [
      'Vor dem Senden an die KI werden Tokens, Windows- und Spielername, E-Mail-Adressen, UUIDs und IP-Adressen aus den Logs entfernt'
    ]
  },
  {
    version: '0.1.25',
    date: '03.12.2026',
    title: 'Steuerung für Tastatur und Controller',
    whatsNew: [
      'Neue Ansicht „Steuerung“ als Reiter auf der Mods-Seite und als Knopf bei Instanzen und Server: Eine grafische Tastatur mit Maus zeigt, welche Taste was macht. Belegungen änderst du direkt im Launcher, Driften und Bremsen aus der Momentum-Mod sind dabei',
      'Mit der Mod Controlify gibt es eine Controller-Ansicht mit Symbolen für Xbox, PlayStation, Switch und Steam Deck, nach Bereichen sortiert und kurz erklärt. Das geht auch ohne TV-Modus und ohne angeschlossenen Controller',
      'Bei jeder Aktion siehst du, von welcher Mod sie kommt',
      'Server-Admins können Tasten- und Controller-Belegungen ans Modpack hängen: nur beim ersten Start vorgeben oder immer überschreiben'
    ],
    bugFixes: [],
    adjustments: [
      'Doppelbelegungen werden nur markiert, wenn sich die Aktionen wirklich in die Quere kommen können',
      'Bei neuen Spielern greifen Controller- und Momentum-Vorgaben ab dem zweiten Start, weil die Mods ihre Dateien erst beim ersten Start anlegen'
    ]
  },
  {
    version: '0.1.24',
    date: '03.12.2026',
    title: 'Configs aufräumen und Teilen direkt in der Datei',
    whatsNew: [
      'Neuer Knopf „Aufräumen“ bei den Configs (eigene, Modpack und Server): Er listet Configs auf, die sich keiner Mod zuordnen lassen. Gelöscht wird nur, was du selbst anhakst. Eigene Configs kommen in den Papierkorb, auf dem Server werden sie nach config-entfernt verschoben',
      'Im Server-Admin werden Configs jetzt von selbst mit den Spielern geteilt, auch neue. Private Einstellungen und Dateien mit Passwörtern oder Tokens bleiben aus, bis du sie anhakst',
      'In der geöffneten Config stellst du direkt „Wird geteilt“ und „Immer überschreiben“ ein. In der Dateiliste zeigen Symbole bei Dateien und Ordnern, was geteilt wird'
    ],
    bugFixes: [
      'Auf dem Handy funktionieren „Eigene Mod hinzufügen“ und der Mod-Upload auf den Server: Die .jar wählst du direkt am Handy aus',
      'Die ausgewählte Config ist in der Theme-Farbe hinterlegt statt in Orange'
    ],
    adjustments: [
      'Die Handy-Verbindung nimmt keine Dateipfade vom PC mehr für den Server-Upload an, nur die Datei vom Handy'
    ]
  },
  {
    version: '0.1.23',
    date: '02.12.2026',
    title: 'Screenshots-Seite für Launcher und Handy',
    whatsNew: [
      'Neue Seite „Screenshots“ in der Seitenleiste: alle Bilder deiner Server und Instanzen, umschaltbar zwischen „Alle Bilder“ und „Instanzen“ (jede Instanz als Album)',
      'Suche, Sortierung nach Datum, Name oder Größe, mehrere Bilder auswählen und löschen (kommen in den Papierkorb)',
      'Große Ansicht mit Blättern und Zoomen, Bild in die Zwischenablage kopieren (z. B. für WhatsApp am PC) oder im Ordner zeigen. Neue Screenshots aus dem Spiel erscheinen von selbst',
      'Auf dem Handy unter Mehr > Screenshots: ansehen, auf dem Handy speichern und löschen'
    ],
    bugFixes: [],
    adjustments: []
  },
  {
    version: '0.1.22',
    date: '02.12.2026',
    title: 'KI-Assistent für Configs und Configs auf dem Handy',
    whatsNew: [
      'KI-Assistent für Server-Admins: Über den runden Knopf unten rechts beschreibst du, was du einstellen willst (z. B. „Schnee soll im Winter nicht liegen bleiben“). Der Assistent sucht die passende Einstellung, öffnet die Datei und hebt das Feld mit einem Vorschlag hervor. Ändern tust du selbst. Er nutzt die Gemini-API mit deinem eigenen, kostenlosen Key aus Google AI Studio, der verschlüsselt nur auf deinem PC liegt',
      'Der Assistent sagt bei jedem Vorschlag, ob er auf dem Server oder bei den Spielern wirkt, und bringt dich zur richtigen Datei: Server-Einstellungen öffnet er direkt in den Server-Configs auf BisectHosting',
      'Den Assistenten gibt es auch auf dem Handy (im Admin-Modus). Der Chat bleibt offen, ein Tippen auf einen Vorschlag bringt dich zum Feld',
      'Auf dem Handy gibt es unter Mods jetzt „Configs“: Jeder Spieler kann seine eigenen Configs dort ansehen, ändern und löschen'
    ],
    bugFixes: [
      'Die Server-Configs zeigen jetzt dieselbe übersichtliche Ansicht wie die anderen Config-Editoren (Gruppen, Listen, lesbare Namen), und .json5- und .jsonc-Dateien vom Server fehlen nicht mehr in der Liste',
      'Bei schmalem Fenster erschienen im Config-Editor Dateiliste und Editor untereinander statt abwechselnd'
    ],
    adjustments: [
      'Ist ein KI-Modell überlastet, versucht es der Assistent noch einmal und weicht dann auf ein anderes Modell aus. Für die Dateisuche nimmt er das schnellere Flash-Lite und zeigt an, woran er gerade arbeitet'
    ]
  },
  {
    version: '0.1.21',
    date: '01.12.2026',
    title: 'Launcher vom Handy steuern, Pflicht-Mods und besserer Config-Editor',
    whatsNew: [
      'Handy-Anbindung: Über das Handy-Symbol oben in der Titelleiste schaltest du sie ein und scannst den QR-Code. Auf dem Handy gibt es dann denselben Launcher im WLAN: Server oder Instanz wählen, starten und stoppen, synchronisieren, Mods, Resourcepacks und Shader verwalten und von Modrinth installieren, Anleitungen, Chat und Karte, Einstellungen mit Themes und Effekten',
      'Server-Admins haben auf dem Handy den ganzen Admin-Bereich: Konsole, Entwurf, Mods entdecken, Changelog, Testen und Veröffentlichen sowie Anleitungen schreiben (mit Bildern aus der Galerie)',
      'Pflicht-Mods: Der Admin markiert im Modpack-Editor mit dem Schloss Mods, die jeder Spieler braucht. Schaltet ein Spieler eine Pflicht-Mod ab, ist sie beim nächsten Start wieder an, löscht er sie, wird sie neu geladen. Normale Mods, die ein Spieler abschaltet oder löscht, bleiben so. Neue Mods kommen trotzdem, und Updates bleiben aus, wenn die Mod vorher aus war',
      'Anleitungen schreibst du jetzt direkt in der fertigen Ansicht (fett, Überschriften, Listen, Bilder an der Cursor-Stelle), ohne ## oder lange Bild-Adressen. Neu sind Spoiler wie bei Modrinth: Markierter Text und Bilder werden zu einem aufklappbaren Bereich',
      'Anleitungen lassen sich durchsuchen und sortieren',
      'Configs lassen sich löschen, für Spieler unter Mods > Configs und für Admins im Entwurf. Die Datei kommt in den Papierkorb'
    ],
    bugFixes: [
      'Der Config-Editor zeigt jetzt alle Optionen: verschachtelte Gruppen (z. B. bei Sodium), Listen, Kommentare im Format /* */ und YAML-Gruppen. Dateien mit .json5 und .jsonc fehlten vorher ganz in der Liste',
      'Eine abgeschaltete Mod liegt nach dem Abgleich beim Start nicht mehr doppelt im Mods-Ordner (abgeschaltet und neu geladen)'
    ],
    adjustments: [
      'Der Config-Editor zeigt lesbare Namen („Hidden fluid culling“ statt hidden_fluid_culling), Listen als Einträge zum Entfernen und Hinzufügen und eine Auswahl, wo die Mod die erlaubten Werte nennt',
      'Pflicht-Mods sind auf der Mods-Seite mit einem Schloss gekennzeichnet und lassen sich dort nicht abschalten oder löschen'
    ]
  },
  {
    version: '0.1.20',
    date: '29.11.2026',
    title: 'Java-Argumente funktionieren, kein doppelter Start mehr',
    whatsNew: [
      'Das komplette Spiel-Log wird bei jedem Start zusätzlich in die Datei logs/launcher-game.log im Launcher-Ordner geschrieben. Das Log im Fenster zeigt jetzt die letzten 3000 statt 150 Zeilen'
    ],
    bugFixes: [
      'Java-Argumente wurden falsch an Minecraft übergeben: Sie wurden an jedem Buchstaben „s“ getrennt, dadurch fehlten oder brachen Argumente wie -XX:UseAVX=2. Jetzt kommen sie vollständig an',
      'Minecraft konnte beim Klick auf „Spielen“ zweimal gleichzeitig starten. Ein zweiter Start wird jetzt abgewiesen, solange der erste noch vorbereitet wird'
    ],
    adjustments: [
      'Das Zugangstoken des Microsoft-Kontos wird in der Startzeile im Spiel-Log nicht mehr im Klartext angezeigt'
    ]
  },
  {
    version: '0.1.19',
    date: '28.11.2026',
    title: 'Java-Argumente einstellen und Anleitungen mehrfach löschen',
    whatsNew: [
      'Neues Feld „Java-Argumente“ in den Einstellungen, bei jeder Instanz und bei jedem Server (z. B. -XX:UseAVX=2 gegen Abstürze der Java-Laufzeit). Eigene Argumente einer Instanz oder eines Servers ersetzen die globalen',
      'In der Anleitungen-Liste kann der Admin mehrere Anleitungen auswählen und auf einmal löschen'
    ],
    bugFixes: [],
    adjustments: []
  },
  {
    version: '0.1.18',
    date: '23.11.2026',
    title: 'Mods passen zusammen: Konflikte werden automatisch gelöst',
    whatsNew: [
      'Im Modpack-Editor wählt der Launcher beim Hinzufügen und Aktualisieren einer Mod selbst die neueste Version, die zu den anderen Mods im Entwurf passt. Er liest dafür die Mod-Dateien und prüft Ausschlüsse („breaks“) und Versionsangaben der Abhängigkeiten. Passt die neueste Version nicht, nimmt er die nächstältere und erklärt, warum',
      '„Lokal testen“ repariert Konflikte im Entwurf vor dem Start selbst und speichert die passenden Versionen im Entwurf. Beispiel: Sodium 0.9.3 ist nicht mit Iris 1.11.7 und Fusion 1.3.16 kompatibel, der Launcher setzt Sodium auf 0.9.2'
    ],
    bugFixes: [
      'Der Start zeigt bei Mods, die sich ausschließen oder deren Versionen nicht passen, eine verständliche Meldung statt des Fabric-Fehlerdialogs'
    ],
    adjustments: [
      'Beim Aktualisieren im Editor bleibt eine deaktivierte Mod deaktiviert, und Abhängigkeiten, die nur diese Mod brauchte, werden mitaktualisiert'
    ]
  },
  {
    version: '0.1.17',
    date: '15.11.2026',
    title: 'Anleitungen kommen wieder bei allen Spielern an',
    whatsNew: [],
    bugFixes: [
      'Die Anleitungen des Servers werden bei Spielern wieder geladen und unter „Anleitungen“ angezeigt. Bisher scheiterte der Abruf ohne GitHub-Token'
    ],
    adjustments: []
  },
  {
    version: '0.1.16',
    date: '15.11.2026',
    title: 'Eigener Farbwähler, auch im TV-Modus bedienbar',
    whatsNew: [
      'Neuer Farbwähler im Theme-Studio mit Farbfläche, Reglern für Farbton, Sättigung und Helligkeit, Hex-Feld und Schnellfarben. Er funktioniert mit Maus, Tastatur und im TV-Modus mit Controller und virtuellem Zeiger'
    ],
    bugFixes: [],
    adjustments: []
  },
  {
    version: '0.1.15',
    date: '15.11.2026',
    title: 'TV-Modus: R3 klickt, Systemtastatur bleibt zu',
    whatsNew: [
      'Im TV-Modus löst ein Druck auf den rechten Stick (R3) den linken Mausklick aus, wie der rechte Trigger'
    ],
    bugFixes: [
      'Die Tastatur des Steam Decks öffnet sich nicht mehr zusätzlich, solange die Bildschirmtastatur des Launchers an ist. Eingaben gehen weiter über die Bildschirmtastatur und eine angeschlossene Tastatur'
    ],
    adjustments: []
  },
  {
    version: '0.1.14',
    date: '15.11.2026',
    title: 'TV-Modus: Zeiger und Tastatur über den Dialogen, keine doppelte Tastatur',
    whatsNew: [],
    bugFixes: [
      'Im TV-Modus liegen der virtuelle Mauszeiger und die Bildschirmtastatur jetzt über allen Dialogen und nicht mehr darunter',
      'Ist die Bildschirmtastatur des Launchers an, öffnet sich die Tastatur des Systems (zum Beispiel am Steam Deck) nicht mehr zusätzlich'
    ],
    adjustments: []
  },
  {
    version: '0.1.13',
    date: '15.11.2026',
    title: 'Zu Steam hinzufügen: Launcher als Nicht-Steam-Spiel mit Bildern',
    whatsNew: [
      'Auf dem Steam Deck fragt der Launcher beim ersten Start, ob er zu Steam hinzugefügt werden soll, mit Poster, Grid, Banner, Icon und Logo',
      'In den Einstellungen gibt es dafür den neuen Abschnitt „Steam“, unter Windows und Linux. Danach Steam einmal neu starten'
    ],
    bugFixes: [],
    adjustments: []
  },
  {
    version: '0.1.12',
    date: '15.11.2026',
    title: 'TV-Modus: der ganze Launcher mit Controller und Steam Deck bedienbar',
    whatsNew: [
      'Neuer TV-Modus (Knopf oben in der Titelleiste, Start oder Select am Controller): Vollbild, größere Oberfläche, ohne Titelleiste. Beenden mit Esc oder Start',
      'Der ganze Launcher lässt sich mit Steuerkreuz, Stick, Tastatur und Controller bedienen: A wählt, B geht zurück, LB und RB wechseln den Reiter',
      'Virtuelle Maus: Der rechte Stick bewegt den Zeiger, der rechte Trigger klickt, mit dem linken Trigger und dem rechten Stick wird gescrollt. Unter Windows folgt der Mauszeiger dem Controller',
      'Die Server-Karte (BlueMap) wird nach einem Klick mit dem Controller gesteuert: linker Stick WASD, RT Linksklick, LT Rechtsklick, A Leertaste, B Shift, LB und RB scrollen, im Vollbild dreht der rechte Stick die Kamera. Start, Select oder Esc führen zurück',
      'Bildschirmtastatur für Eingabefelder, mit dem Controller bedienbar und in den Einstellungen abschaltbar. Sie öffnet sich nur beim Anklicken oder mit A',
      'Tastenhinweise mit den Symbolen deines Controllers (Xbox, PlayStation, Switch, Steam Deck oder Tastatur): Select halten blendet sie ein',
      'Dialoge, Auswahlfelder und Schieberegler lassen sich mit dem Controller bedienen'
    ],
    bugFixes: [],
    adjustments: [
      'Im TV-Modus ist der Speichern-Knopf der Einstellungen ausgeblendet, gespeichert wird beim Verlassen des Reiters',
      'Der Auswahl-Rahmen im TV-Modus hat die Themefarbe und ist auch auf bunten Knöpfen gut zu sehen'
    ]
  },
  {
    version: '0.1.11',
    date: '14.11.2026',
    title: 'Steam Deck: Absturz im Desktop-Modus behoben',
    whatsNew: [],
    bugFixes: [
      'Auf dem Steam Deck startet der Launcher im Desktop-Modus wieder (Version 0.1.10 stürzte dort beim Start ab)',
      'Doppelte Zeichen bei der Steam-Tastatur werden jetzt direkt in den Eingabefeldern herausgefiltert',
      'Nach einem Update unter Linux bleibt die Startdatei garantiert ausführbar'
    ],
    adjustments: []
  },
  {
    version: '0.1.10',
    date: '14.11.2026',
    title: 'Updates automatisch finden, Skin-Anzeige und Steam Deck',
    whatsNew: [
      'Der Launcher sucht alle paar Minuten nach Updates, nicht nur beim Start',
      'Im Changelog gibt es den Knopf „Nach Updates suchen“ mit Statusanzeige'
    ],
    bugFixes: [
      'Nach einem Skin-Wechsel zeigen die Seitenleiste und das Profil sofort den neuen Skin und holen ihn direkt von Mojang',
      'Auf dem Steam Deck werden Eingaben über die Steam-Tastatur nicht mehr doppelt geschrieben',
      'Die Erfolgs- und Fehlermeldungen im Mod-Store sind im Dark Mode wieder lesbar und nicht mehr zu hell'
    ],
    adjustments: []
  },
  {
    version: '0.1.9',
    date: '14.11.2026',
    title: 'Starteinstellungen für RAM und Fenster, bessere Anleitungen',
    whatsNew: [
      'Neben „Spielen“ öffnet ein Knopf die Starteinstellungen des Servers: Arbeitsspeicher per Slider und Fenster (Standard, eigene Größe, Vollbild)',
      'RAM und Fenster lassen sich auch global in den Einstellungen und pro Instanz festlegen, eigene Werte gehen vor den globalen',
      'Der RAM-Slider richtet sich nach dem Arbeitsspeicher des PCs, das letzte Drittel ist rot und warnt',
      'Anleitungen gehören zum gewählten Server, mit Server-Auswahl auf der Seite',
      'Admins können Anleitungen als JSON exportieren und importieren, auch einzelne',
      'Mod-Auswahl für Anleitungen und Kapitel mit Mehrfachauswahl, Anzahl der Anleitungen pro Mod, Filter „Ohne Anleitung“ und Sortierung',
      'Allgemeine Anleitungen, deren Kapitel mit Mods verknüpft sind, und Kapitel lassen sich per Pfeile umsortieren',
      'Neue und aktualisierte Anleitungen sind hervorgehoben, bis du sie gesehen hast, und lassen sich nach „zuletzt aktualisiert“ sortieren',
      'Nach „Backup erstellen & Testen“ fragt der Launcher, ob der Server neu gestartet werden soll'
    ],
    bugFixes: [
      'Die Beispiel-Anleitungen erscheinen nicht mehr im Launcher',
      'Beim Zurückgehen in der Anleitungs-Bearbeitung kommt die Verwerfen-Frage sofort und „Bearbeiten“ öffnet nicht mehr die erste Anleitung'
    ],
    adjustments: [
      'Der Theme-Verlauf färbt jetzt das aktive Menü-Icon und die Fortschrittsbalken'
    ]
  },
  {
    version: '0.1.8',
    date: '13.11.2026',
    title: 'Genauere Config-Anzeige beim Veröffentlichen',
    whatsNew: [],
    bugFixes: [
      'Beim Veröffentlichen gelten Configs nicht mehr als geändert, wenn sich nur Zeitstempel-Kommentare oder Zeilenenden unterscheiden (zum Beispiel iris.properties)'
    ],
    adjustments: []
  },
  {
    version: '0.1.7',
    date: '13.11.2026',
    title: 'Configs, Shader und Ressourcenpakete kommen bei Spielern an',
    whatsNew: [
      'Configs gelten bei den Spielern nur beim ersten Start, einzelne Dateien lassen sich mit „Immer überschreiben“ bei jedem Start erzwingen',
      'Im Server-Admin lassen sich Configs mit „Jetzt hochladen“ ohne neue Modpack-Version und ohne Changelog aktualisieren',
      'Die Veröffentlichen-Karte zeigt geänderte Configs an, und der Knopf ist auch bei reinen Config-Änderungen frei',
      'Alle, Keine und Empfohlene in der Config-Auswahl, dazu ein Umschalter für „Immer überschreiben“',
      'Neuer Knopf „Configs zurücksetzen“ in der Testinstanz'
    ],
    bugFixes: [
      'Ressourcenpakete, Shader, Standard-Shader und Configs des Modpacks kommen jetzt tatsächlich bei den Spielern an',
      'Die Testinstanz überschreibt deine Config-Änderungen nicht mehr bei jedem Start',
      'Auf Linux heißt die Startdatei dP-Launcher'
    ],
    adjustments: []
  },
  {
    version: '0.1.6',
    date: '13.11.2026',
    title: 'Eigene Mods im Modpack',
    whatsNew: [
      'Im Server-Admin-Entwurf lassen sich eigene Mods (.jar) hinzufügen, die nicht von Modrinth kommen',
      'Für eigene Mods stellst du ein, ob sie für Client, Server oder beide gelten',
      'Eigene Mods für den Client werden beim Veröffentlichen automatisch an alle Spieler verteilt, Mods für den Server gehen aufs Panel'
    ],
    bugFixes: [],
    adjustments: [
      'Die Update-Prüfung überspringt eigene Mods, sie sind im Entwurf mit „Eigene Mod“ gekennzeichnet'
    ]
  },
  {
    version: '0.1.5',
    date: '13.11.2026',
    title: 'Updates auf einen Blick, Skin-Bibliothek und Server neu starten',
    whatsNew: [
      'Bei Mods, Ressourcenpaketen und Shadern siehst du jetzt, ob ein Update verfügbar ist, und kannst es direkt installieren, auch im Server-Admin-Entwurf',
      'Ein Filter zeigt nur die Einträge mit verfügbarem Update',
      'Eigene Skins: hochladen, benennen, in 3D ansehen und direkt wechseln',
      'Saisonale Skins pro Jahreszeit und eine neue Kategorie Gaming',
      'Im Server-Admin gibt es unter „Auf Server anwenden“ die Knöpfe „Server neu starten“ und „Server-Konsole öffnen“',
      'Der Reiter „Server-Chat“ heißt jetzt „Chat & Karte“'
    ],
    bugFixes: [
      'Slim- und Classic-Skins werden zuverlässig erkannt',
      'Der Zurück-Knopf auf der Detailseite führt wieder zu den installierten Mods oder zum Entwurf',
      'Änderungen an Ressourcenpaketen und Shadern erscheinen im Veröffentlichen-Schritt und im Spieler-Changelog',
      'Im Server-Admin steht nicht mehr fälschlich „Verbinde zuerst deinen BisectHosting-Server“'
    ],
    adjustments: [
      'Die Config-Liste im Server-Admin lädt deutlich schneller',
      'Das Backup vor dem Aufspielen sichert nur noch Mods, die ersetzt oder entfernt werden',
      'Die 3D-Vorschau der Skins dreht sich langsamer'
    ]
  },
  {
    version: '0.1.4',
    date: '13.11.2026',
    title: 'Server-Chat mit Karte und schnellere Updates',
    whatsNew: [
      'Im Server-Chat wählst du den Server per Dropdown und wechselst zwischen Chat und Karte (zum Beispiel BlueMap)',
      'Die Fabric-Version gilt nach der Auswahl im Server-Admin sofort für alle Spieler, ohne Changelog und ohne extra Schritt',
      'Der Server-Admin kann einen Karten-Link für den Server hinterlegen'
    ],
    bugFixes: [
      'Updates und der Java-Download laden deutlich schneller',
      'Der Spielen-Knopf bleibt nach dem Beenden oder Abbrechen nicht mehr hängen',
      'Die Server-Version im Server-Management ist jetzt korrekt, auch bei Servern mit SRV-Adresse',
      'Der Config-Editor im Server-Admin öffnet den richtigen Ordner',
      'Das Eintragen des Starbase-API-Keys setzt die App nicht mehr zurück'
    ],
    adjustments: []
  },
  {
    version: '0.1.3',
    date: '12.11.2026',
    title: 'Fabric-Version, Server-Adresse und ein Fix beim Spielstart',
    whatsNew: [
      'Minecraft- und Fabric-Version lassen sich im Server-Admin einstellen, auch vom BisectHosting-Server auslesen',
      'Eine geänderte Server-Adresse wird über GitHub synchronisiert und beim Spieler automatisch übernommen'
    ],
    bugFixes: [
      'Der Launcher startet mit der Fabric-Version aus dem Manifest statt immer mit der neuesten',
      'Der Spielen-Knopf bleibt nach einem reinen Mod-Abgleich nicht mehr auf „wird gestartet“ hängen'
    ],
    adjustments: [
      'Server-Adressen behalten die eingegebene Schreibweise',
      'Eine geänderte Minecraft- oder Fabric-Version lässt sich auch ohne Mod-Änderung veröffentlichen'
    ]
  },
  {
    version: '0.1.2',
    date: '12.11.2026',
    title: 'Übersichtlichere Update-Hinweise',
    whatsNew: [
      'Das Update-Fenster zeigt die Release Notes mit Überschriften und farbigen Abschnitten für Neuerungen, Fehlerbehebungen und Anpassungen'
    ],
    bugFixes: [
      'Die Release Notes im Update-Fenster erscheinen nicht mehr als roher Text mit Markdown-Zeichen'
    ],
    adjustments: [
      'Die Webseite nutzt das App-Icon als Tab-Symbol'
    ]
  },
  {
    version: '0.1.1',
    date: '12.11.2026',
    title: 'Server-Admin, Versionsauswahl und Darstellung für Server',
    whatsNew: [
      'Versionen von Mods, Resourcepacks und Shadern lassen sich beim Installieren und im Entwurf gezielt auswählen, falls die neueste nicht funktioniert',
      'Das Server-Admin hat einen eigenen Server mit Name, Adresse und Repository, unabhängig von der Spielliste',
      'BisectHosting-Zugangsdaten, GitHub-Repository, Darstellung und Server-Datei stehen an einem Ort im Server-Admin',
      'Name, Beschreibung und Banner (PNG im Verhältnis 30:10, bis Full HD) für Server, auf GitHub für alle Spieler und in der geteilten Serverdatei',
      'Der Server-Abgleich lädt Mods gebündelt hoch, mit Fortschrittsbalken und Rücksicht auf das Anfrage-Limit des Panels',
      'Die Startanzeige bleibt, bis Minecraft wirklich offen ist',
      'Beim Veröffentlichen des Modpacks lässt sich eine eigene Versionsnummer wählen',
      'Reine Client-Mods lassen sich nach einer Rückfrage direkt auf den Server laden'
    ],
    bugFixes: [
      'Der Ordner-Knopf der Testinstanz öffnet den richtigen Ordner',
      'Das Veröffentlichen in ein leeres GitHub-Repository funktioniert',
      'Der Server-Testmodus endet nach dem Veröffentlichen',
      'Abstürze durch fehlende Symbole in Changelog und Modpack-Ansicht behoben'
    ],
    adjustments: [
      'Mehrzeilige Eingabefelder im Stil der App',
      'Der Changelog des Servers lässt sich im Server-Admin bearbeiten'
    ]
  },
  {
    version: '0.1.0',
    date: '01.11.2026',
    title: 'Initiale Version des saisonalen Minecraft Launchers',
    whatsNew: [
      'Modernes saisonales Design mit dynamischer Farb- und Logoanpassung (Herbst, Winter, Frühling, Sommer)',
      '1-Klick Mod-Synchronisation über das Bisect Server-Manifest ohne eigenen Mod-Filehoster',
      'Direkte Modrinth-Integration zum Durchsuchen und Installieren von Mods, Resourcepacks und Shaderpacks',
      'Automatischer Abgleich und Download über Modrinths Highspeed-CDN mit SHA-1 Integritätsprüfung',
      'Auto-Update direkt im Launcher, als Installer oder portable'
    ],
    bugFixes: [
      'Initiale Erstellung des Projekts'
    ],
    adjustments: [
      'Unterstützung für Minecraft 1.21.1 und Fabric Modloader'
    ]
  }
];
