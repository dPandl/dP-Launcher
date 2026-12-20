// Verständliche Bereiche und Erklärungen für die Aktionen von Controlify.
// Die Namen in der Mod ("VMaus Seite hoch", "Abstrakte Aktion 1") sagen allein wenig.

const SECTIONS = {
  game: 'Im Spiel',
  menu: 'In Menüs',
  inventory: 'Im Inventar',
  vmouse: 'Virtuelle Maus (Zeiger in Menüs)',
  radial: 'Radialmenü (Auswahlrad)',
  debug: 'Fehlersuche (F3)',
  other: 'Sonstiges'
};

// Deutsche Namen für Aktionen, die Controlify (noch) nicht übersetzt hat
const GERMAN = {
  gyro: 'Zielen mit Neigung', gyro_button: 'Taste für Neigungssteuerung', use: 'Benutzen/Platzieren', drop_inventory: 'Item fallen lassen (im Inventar)', drop_stack: 'Ganzen Stapel fallen lassen', pick_block_nbt: 'Block mit Daten übernehmen', take_screenshot: 'Screenshot machen', gui_abstract_action_3: 'Menü-Zusatzaktion 3',
  bundle_navi_up: 'Im Bündel nach oben', bundle_navi_down: 'Im Bündel nach unten', bundle_navi_left: 'Im Bündel nach links', bundle_navi_right: 'Im Bündel nach rechts',
  radial_menu: 'Auswahlrad öffnen', radial_axis_up: 'Auswahlrad: nach oben zeigen', radial_axis_down: 'Auswahlrad: nach unten zeigen', radial_axis_left: 'Auswahlrad: nach links zeigen', radial_axis_right: 'Auswahlrad: nach rechts zeigen',
  vmouse_snap_up: 'Zeiger springt nach oben', vmouse_snap_down: 'Zeiger springt nach unten', vmouse_snap_left: 'Zeiger springt nach links', vmouse_snap_right: 'Zeiger springt nach rechts',
  vmouse_page_next: 'Nächste Seite', vmouse_page_prev: 'Vorige Seite', vmouse_page_down: 'Seite nach unten blättern', vmouse_page_up: 'Seite nach oben blättern',
  gui_secondary_navi_up: 'Zweite Auswahl nach oben', gui_secondary_navi_down: 'Zweite Auswahl nach unten', gui_secondary_navi_left: 'Zweite Auswahl nach links', gui_secondary_navi_right: 'Zweite Auswahl nach rechts',
  hotbar_load_radial: 'Kreativ-Schnellleiste laden (Auswahlrad)', hotbar_save_radial: 'Kreativ-Schnellleiste speichern (Auswahlrad)', hotbar_item_select_radial: 'Schnellleisten-Platz wählen (Auswahlrad)',
  debug_radial: 'F3-Auswahlrad', toggle_debug_menu: 'F3-Anzeige', toggle_debug_menu_fps: 'F3-Anzeige mit FPS', toggle_debug_menu_prof: 'F3-Anzeige mit Profiler', toggle_debug_menu_net: 'F3-Anzeige mit Netzwerk', toggle_debug_menu_chart: 'F3-Anzeige mit Diagrammen', game_mode_switcher: 'Spielmodus wechseln'
};
GERMAN.toggle_sprint = 'Sprinten (Umschalten)';
GERMAN.toggle_sneak = 'Schleichen (Umschalten)';
GERMAN.gui_done = 'Menü bestätigen / fertig';
GERMAN.inv_swap_offhand = 'Mit der Zweithand tauschen (im Inventar)';
// Seit Controlify 4 gibt es Sprinten/Schleichen zweimal (Halten und Umschalten): Diese Namen gelten immer, damit man sie unterscheiden kann
const FORCED = { sprint: 'Sprinten (Halten)', sneak: 'Schleichen (Halten)', toggle_sprint: GERMAN.toggle_sprint, toggle_sneak: GERMAN.toggle_sneak };
export const forcedName = (id) => (String(id).startsWith('controlify:') ? FORCED[String(id).slice(11)] || null : null);
for (let n = 1; n <= 9; n++) GERMAN[`hotbar_slot_${n}`] = `Schnellleiste Platz ${n}`;
export const germanName = (id) => (String(id).startsWith('controlify:') ? GERMAN[String(id).slice(11)] || null : null);

const RULES = [
  [/^sprint$/, 'game', 'Sprintest, solange du die Taste hältst.'],
  [/^sneak$/, 'game', 'Schleichst, solange du die Taste hältst.'],
  [/^toggle_sprint$/, 'game', 'Schaltet das Sprinten mit einem Druck ein oder aus. Lege es nicht auf dieselbe Taste wie „Sprinten (Halten)“.'],
  [/^toggle_sneak$/, 'game', 'Schaltet das Schleichen mit einem Druck ein oder aus (beim Fliegen oder Schwimmen: das Sinken). Lege es nicht auf dieselbe Taste wie „Schleichen (Halten)“.'],
  [/^inv_swap_offhand/, 'inventory', 'Tauscht das Item unter dem Zeiger mit der Zweithand.'],
  [/^gui_done/, 'menu', 'Bestätigt bzw. beendet die Auswahl im Menü.'],
  [/^hotbar_/, 'game', 'Wählt oder verwaltet die Schnellleiste.'],
  [/^(toggle_debug|game_mode_switcher)/, 'debug', 'Funktion aus dem F3-Menü.'],
  [/^clear_binding/, 'menu', 'Entfernt in den Controller-Einstellungen eine Belegung.'],
  [/^vmouse_move_/, 'vmouse', 'Bewegt in Menüs den Mauszeiger.'],
  [/^vmouse_snap_/, 'vmouse', 'Lässt den Zeiger in diese Richtung zum nächsten Feld springen.'],
  [/^vmouse_scroll_/, 'vmouse', 'Scrollt wie mit dem Mausrad.'],
  [/^vmouse_page_(next|prev)/, 'vmouse', 'Wechselt in Menüs zum nächsten oder vorigen Reiter bzw. zur Seite daneben.'],
  [/^vmouse_page_(up|down)/, 'vmouse', 'Blättert in Menüs eine ganze Seite nach oben oder unten.'],
  [/^vmouse_(lclick|rclick)/, 'vmouse', 'Klickt mit der linken bzw. rechten Maustaste an der Zeigerposition.'],
  [/^vmouse_shift_click/, 'vmouse', 'Umschalt + Klick, z. B. um Items schnell zu verschieben.'],
  [/^vmouse_shift$/, 'vmouse', 'Hält die Umschalttaste gedrückt.'],
  [/^vmouse_escape/, 'vmouse', 'Schließt das Menü wie die Esc-Taste.'],
  [/^vmouse_toggle/, 'vmouse', 'Schaltet den Zeiger in Menüs an oder aus.'],
  [/^vmouse/, 'vmouse', 'Gehört zum Mauszeiger in Menüs.'],
  [/^gui_press/, 'menu', 'Drückt den ausgewählten Knopf.'],
  [/^gui_back/, 'menu', 'Geht zurück bzw. schließt das Menü.'],
  [/^gui_(next|prev)_tab/, 'menu', 'Wechselt den Reiter im Menü.'],
  [/^gui_abstract_action/, 'menu', 'Zusatzaktion: Was sie tut, hängt vom offenen Menü ab und steht dort unten als Hinweis.'],
  [/^gui_secondary_navi/, 'menu', 'Zweite Richtungssteuerung, z. B. zum Scrollen in Listen.'],
  [/^gui_/, 'menu', 'Bewegt die Auswahl im Menü.'],
  [/^inv_select/, 'inventory', 'Nimmt ein Item auf oder legt es ab.'],
  [/^inv_quick_move/, 'inventory', 'Verschiebt den ganzen Stapel sofort auf die andere Seite.'],
  [/^inv_take_half/, 'inventory', 'Nimmt die Hälfte eines Stapels.'],
  [/^bundle_/, 'inventory', 'Wählt ein Item innerhalb eines Bündels.'],
  [/^radial_axis/, 'radial', 'Zeigt im Auswahlrad in diese Richtung.'],
  [/^radial/, 'radial', 'Öffnet das Auswahlrad mit weiteren Aktionen.'],
  [/^debug/, 'debug', 'Funktion aus dem F3-Menü.'],
  [/^(walk_|strafe_)/, 'game', 'Bewegt deine Figur.'],
  [/^look_/, 'game', 'Dreht die Kamera.'],
  [/^gyro/, 'game', 'Zielen durch Neigen des Controllers.'],
  [/^(jump|sprint|sneak|attack|use|drop|drop_inventory|next_slot|prev_slot|pause|inventory|change_perspective|swap_hands|open_chat|pick_block|take_screenshot|show_player_list|toggle_hud_visibility)/, 'game', '']
];

export function explainControllerAction(id) {
  if (!String(id).startsWith('controlify:')) return null;
  const name = String(id).slice('controlify:'.length);
  const rule = RULES.find(([re]) => re.test(name));
  return rule ? { section: SECTIONS[rule[1]], hint: rule[2] } : { section: SECTIONS.other, hint: '' };
}

export const SECTION_ORDER = Object.values(SECTIONS);
