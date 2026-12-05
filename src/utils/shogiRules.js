// Shogi-Regeln (z. B. Waystones: warpRequirements / warpSettings) verständlich machen:
// Aus der Zeile werden ein deutscher Satz und Felder für die Werte, die man wirklich ändern will.

const VARIABLE_NAMES = {
  xp_per_block: 'XP-Punkte pro Block Entfernung',
  min_xp_cost: 'Mindestkosten in XP-Punkten',
  max_xp_cost: 'Höchstkosten in XP-Punkten',
  interdimensional_xp_cost: 'XP-Punkte beim Dimensionswechsel',
  inventory_button_cooldown: 'Abklingzeit des Inventar-Knopfs',
  xp_points_cost: 'XP-Kosten',
  distance: 'Entfernung'
};

export const variableName = (id) => VARIABLE_NAMES[id] || id.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());

// "$name = wert" → { id, value, set(neu) }
export function parseVariable(line) {
  const m = /^(\s*\$(\w+)\s*=\s*)(.*?)(\s*)$/.exec(line);
  if (!m) return null;
  const quote = /^'.*'$/.test(m[3]) ? "'" : '';
  const value = quote ? m[3].slice(1, -1) : m[3];
  return { id: m[2], value, set: (next) => `${m[1]}${quote}${quote ? next.replace(/'/g, '') : next}${quote}${m[4]}` };
}

// Muster der bekannten Regeln. In text steht {1}, {2} für die Fanggruppen der Zeile.
const RULES = [
  [/^\$uses_xp\s*#=\s*and\(any\(source\(is_waystone\),\s*source\(is_warp_stone\)\),\s*not\(target\(is_fleeting_memorial\)\)\)$/d,
    'XP kostet das Reisen von einem Waystone oder mit dem Warpstein (außer zu einem flüchtigen Gedenkstein).'],
  [/^\$uses_xp\s*->\s*\$xp_points_cost\s*=\s*\$distance\s*\*\s*([^()*]*?)$/d,
    'XP-Kosten = Entfernung mal {1}'],
  [/^\$uses_xp\s*\+\s*is_interdimensional\s*->\s*\$xp_points_cost\s*=\s*([^()]*?)$/d,
    'Beim Dimensionswechsel kostet es {1}'],
  [/^\$uses_xp\s*->\s*\$xp_points_cost\s*=\s*clamp\(\$xp_points_cost,\s*([^,()]*?),\s*([^,()]*?)\)$/d,
    'Kosten begrenzen: mindestens {1} und höchstens {2}'],
  [/^is_warp_stone\s*->\s*damage_item\(([^,()]*?)\)$/d,
    'Der Warpstein verliert pro Reise {1} Haltbarkeit'],
  [/^is_inventory_button\s*->\s*cooldown_cost\('inventory_button',\s*([^,()]*?)\)$/d,
    'Der Inventar-Knopf hat eine Abklingzeit: {1}']
];

// → Liste aus Textstücken und Werten { value, variable, set(neu) }, oder null für unbekannte Regeln
export function explainRule(line) {
  for (const [pattern, text] of RULES) {
    const m = pattern.exec(line);
    if (!m) continue;
    return text.split(/(\{\d\})/).filter(Boolean).map(part => {
      const group = /^\{(\d)\}$/.exec(part)?.[1];
      if (!group) return part;
      const [start, end] = m.indices[group];
      const value = m[group];
      return {
        value,
        variable: value.startsWith('$') ? variableName(value.slice(1)) : null,
        set: (next) => line.slice(0, start) + next.replace(/[,()]/g, '') + line.slice(end)
      };
    });
  }
  return null;
}
