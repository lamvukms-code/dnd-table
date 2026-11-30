import { equipmentPresetFromDef } from './equipment.js';
import type { CharacterSheet, EquipmentPreset, InventoryItem, TrickPart } from './types.js';

/**
 * Trick weapons: one item with two forms (a sword that unfolds into a greatsword, a spear-and-shield
 * pair that locks into a glaive…). A form is one or more parts (two one-handed weapons, a weapon and
 * a shield). Each part is a real inventory row tagged with `trick` (group, form), so every existing
 * rule — attacks, Light pairs, shield AC, mastery — just reads the equipped rows. Only the rows of the
 * group's current form (`sheet.trickForms[group]`, default 0) can be equipped; switching swaps them.
 */

/** The form a trick group is in (0 = untransformed). */
export function trickFormOf(sheet: Pick<CharacterSheet, 'trickForms'>, group: string): 0 | 1 {
  return sheet.trickForms?.[group] === 1 ? 1 : 0;
}

/** Whether this row can be used right now: not a trick part, or a part of its group's current form. */
export function trickPartActive(sheet: Pick<CharacterSheet, 'trickForms'>, it: InventoryItem): boolean {
  return !it.trick || it.trick.form === trickFormOf(sheet, it.trick.group);
}

/** Equipped and usable (a trick part of the other form never counts, whatever its flag says). */
export function itemInHand(sheet: Pick<CharacterSheet, 'trickForms'>, it: InventoryItem): boolean {
  return it.equipped && trickPartActive(sheet, it);
}

/** The inventory rows to add for a preset: every part of both forms for a trick weapon, else one row. */
export function inventoryItemsFromPreset(def: EquipmentPreset, newId: () => string): InventoryItem[] {
  if (!def.trick) return [equipmentPresetFromDef(def, newId)];
  const group = newId();
  const out: InventoryItem[] = [];
  def.trick.forms.forEach((form, fi) => {
    form.parts.forEach((part, pi) => {
      const base = equipmentPresetFromDef(partPreset(def, part), newId);
      out.push({
        ...base,
        name: `${def.name}: ${part.name}`,
        ...(part.weaponKind ? { weaponKind: part.weaponKind } : {}),
        ...(part.weaponExtraDamage?.length ? { weaponExtraDamage: part.weaponExtraDamage.map((d) => ({ ...d })) } : {}),
        // the whole weapon weighs once (on the first part of the first form)
        weight: fi === 0 && pi === 0 ? (def.weight ?? 0) : 0,
        notes: [part.notes, pi === 0 ? form.note : '', fi === 0 && pi === 0 ? def.trick!.note || def.notes : ''].filter(Boolean).join('\n\n'),
        trick: { group, form: fi as 0 | 1, formLabel: form.label, weaponName: def.name },
      });
    });
  });
  return out;
}

function partPreset(def: EquipmentPreset, part: TrickPart): EquipmentPreset {
  return {
    id: def.id,
    name: part.name,
    type: part.type ?? 'weapon',
    weaponAbility: part.weaponAbility,
    damage: part.damage,
    damageType: part.damageType,
    rangeText: part.rangeText,
    attackRange: part.attackRange,
    firearm: part.firearm,
    armorBase: part.armorBase,
    // the weapon's magic bonus and traits belong to every part that attacks
    attackBonusMisc: part.type && part.type !== 'weapon' ? undefined : (part.attackBonusMisc ?? def.attackBonusMisc),
    damageBonusMisc: part.type && part.type !== 'weapon' ? undefined : (part.damageBonusMisc ?? def.damageBonusMisc),
    weaponTraits: part.type && part.type !== 'weapon' ? undefined : def.weaponTraits,
    rarity: def.rarity,
    attunementRequired: def.attunementRequired,
  };
}

/** The trick groups on a sheet: name, current form, and the rows of each form. */
export function trickGroups(sheet: Pick<CharacterSheet, 'inventory' | 'trickForms'>): {
  group: string;
  name: string;
  form: 0 | 1;
  labels: [string, string];
  rows: [InventoryItem[], InventoryItem[]];
  equipped: boolean;
}[] {
  const by = new Map<string, InventoryItem[]>();
  for (const it of sheet.inventory) if (it.trick) by.set(it.trick.group, [...(by.get(it.trick.group) ?? []), it]);
  return [...by.entries()].map(([group, items]) => {
    const form = trickFormOf(sheet, group);
    const rows: [InventoryItem[], InventoryItem[]] = [items.filter((i) => i.trick!.form === 0), items.filter((i) => i.trick!.form === 1)];
    return {
      group,
      name: items[0].trick!.weaponName,
      form,
      labels: [rows[0][0]?.trick!.formLabel ?? 'Dạng 1', rows[1][0]?.trick!.formLabel ?? 'Dạng 2'],
      rows,
      equipped: rows[form].some((i) => i.equipped),
    };
  });
}

/**
 * Switch a trick weapon to its other form. The new form's rows take over the old form's "in hand"
 * state (all of them, so a two-weapon form comes up in both hands); the old rows are put away.
 */
export function switchTrickForm<S extends Pick<CharacterSheet, 'inventory' | 'trickForms'>>(sheet: S, group: string): S {
  const from = trickFormOf(sheet, group);
  const to: 0 | 1 = from === 0 ? 1 : 0;
  const wasInHand = sheet.inventory.some((i) => i.trick?.group === group && i.trick.form === from && i.equipped);
  return {
    ...sheet,
    trickForms: { ...(sheet.trickForms ?? {}), [group]: to },
    inventory: sheet.inventory.map((i) =>
      i.trick?.group !== group ? i : { ...i, equipped: i.trick.form === to ? wasInHand : false },
    ),
  };
}

/** Put away any trick part that isn't of its group's current form; drop form entries of groups no longer carried. */
export function normalizeTrickWeapons<S extends Pick<CharacterSheet, 'inventory' | 'trickForms'>>(sheet: S): S {
  if (!sheet.inventory.some((i) => i.trick) && !sheet.trickForms) return sheet;
  const groups = new Set(sheet.inventory.filter((i) => i.trick).map((i) => i.trick!.group));
  const forms = Object.fromEntries(Object.entries(sheet.trickForms ?? {}).filter(([g]) => groups.has(g))) as Record<string, 0 | 1>;
  return {
    ...sheet,
    trickForms: Object.keys(forms).length ? forms : undefined,
    inventory: sheet.inventory.map((i) => (i.equipped && !trickPartActive({ trickForms: forms }, i) ? { ...i, equipped: false } : i)),
  };
}
