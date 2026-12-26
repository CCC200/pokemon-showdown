import { toID } from '../../../sim/dex';

/**
 * Polished Crystal's Hidden Power type.
 *
 * Transcribed from engine/battle/hidden_power.asm::GetHiddenPowerType (the default,
 * non-Faithful build; `make faithful` is what switches the table below). The type comes from
 * the low bit of each DV, packed as
 *
 *   b = %00fedcba   (SpD, SpA, Spe, Def, Atk, HP)
 *   type = b == 63 ? FAIRY : (b >> 2) + 1     // 1-16 = Fighting..Dark, 17 = Fairy
 *
 * so only the Def/Spe/SpA/SpD DVs pick the type; Fairy (b == 63) is the one case that also
 * needs the HP and Atk DVs to be odd. Hidden Power is never Normal, and its power is 70.
 *
 * Hyper Training (engine/pokemon/mon_stats.asm::CalcPkmnStatC) only overrides the DV used by
 * the stat formula, never the stored DV, so it doesn't change the Hidden Power type. A stat
 * sitting at a DV of 15 can therefore have come from any raw DV (it may have been Bottle
 * Cap'd up to the cap), while anything below 15 is a fixed DV: see canHaveHiddenPowerType().
 */

const HP_TYPES = [
	'Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel',
	'Fire', 'Water', 'Grass', 'Electric', 'Psychic', 'Ice', 'Dragon', 'Dark',
];

/** Every type Hidden Power can be here, in the hack's type order plus Fairy. */
export const POLISHED_HP_TYPES = [...HP_TYPES, 'Fairy'];

const STATS: StatID[] = ['hp', 'atk', 'def', 'spe', 'spa', 'spd'];

const HP_TYPE_INDEX: { [id: string]: number } = {};
for (let i = 0; i < HP_TYPES.length; i++) HP_TYPE_INDEX[toID(HP_TYPES[i])] = i;

/** b = %00fedcba (SpD, SpA, Spe, Def, Atk, HP) */
function dvParity(ivs: StatsTable) {
	let b = 0;
	for (let i = 0; i < STATS.length; i++) b |= (ivs[STATS[i]] & 1) << i;
	return b;
}

/** GetHiddenPowerType: the type a set's DVs give. */
export function polishedHiddenPower(ivs: StatsTable) {
	const b = dvParity(ivs);
	return {
		type: b === 63 ? 'Fairy' : HP_TYPES[b >> 2],
		power: 70,
	};
}

/**
 * Whether a set with these IVs (DVs) can have this Hidden Power type. A DV at the cap is a
 * free choice of parity -- raw, or Hyper Trained from any DV -- while a lower DV is used
 * as-is and fixes its parity for good.
 *
 * Types Hidden Power can't be at all (Normal, Stellar, ...) are somebody else's problem and
 * report as allowed here, so they don't get a second complaint about IVs.
 */
export function canHaveHiddenPowerType(hpType: string, ivs: StatsTable, maxIV = 15) {
	const canBe = (stat: StatID, parity: number) => ivs[stat] >= maxIV || (ivs[stat] & 1) === parity;

	const id = toID(hpType);
	if (id === 'fairy') return STATS.every(stat => canBe(stat, 1));
	const index = HP_TYPE_INDEX[id];
	if (index === undefined) return true;
	// Def/Spe/SpA/SpD pick the type; HP and Atk only matter for the all-odd Fairy case
	if (!canBe('def', index & 1) || !canBe('spe', (index >> 1) & 1) ||
		!canBe('spa', (index >> 2) & 1) || !canBe('spd', (index >> 3) & 1)) {
		return false;
	}
	// all six DVs odd would be Fairy instead, so Dark needs an even HP or Atk DV
	if (index === 15) return canBe('hp', 0) || canBe('atk', 0);
	return true;
}
