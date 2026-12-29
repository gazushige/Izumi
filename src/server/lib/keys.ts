/**
 * Master-data business key generation (server-side).
 * Policy (loose): auto-generate a prefixed key on creation when missing; keys remain editable.
 * This is a convenience default, not an immutability guarantee.
 */
const RAND_LEN = 8;

function rand(): string {
  let out = "";
  while (out.length < RAND_LEN) out += Math.random().toString(36).slice(2);
  return out.slice(0, RAND_LEN);
}

export const KEY_PREFIX = {
  item: "itm_",
  item_equipment: "eqp_",
  item_consumable: "cns_",
  item_material: "mat_",
  item_currency: "cur_",
  item_character: "chr_",
  item_miscellaneous: "msc_",
  levelTable: "ltb_",
  paramsPattern: "pp_",
  effect: "efx_",
  skill: "skl_",
  skillTree: "stg_",
  bundle: "bdl_",
  gacha: "gch_",
} as const;

export function generateKey(prefix: string): string {
  return `${prefix}${rand()}`;
}

export function generateItemKey(itemType?: string): string {
  switch (itemType) {
    case "Equipment":
      return generateKey(KEY_PREFIX.item_equipment);
    case "Consumable":
      return generateKey(KEY_PREFIX.item_consumable);
    case "Material":
      return generateKey(KEY_PREFIX.item_material);
    case "Currency":
      return generateKey(KEY_PREFIX.item_currency);
    case "Character":
      return generateKey(KEY_PREFIX.item_character);
    case "miscellaneous":
      return generateKey(KEY_PREFIX.item_miscellaneous);
    default:
      return generateKey(KEY_PREFIX.item);
  }
}
