/**
 * Polished Crystal stat calculation.
 *
 * Transcribed from engine/pokemon/mon_stats.asm::CalcPkmnStatC (polishedcrystal-3.3.0):
 *
 *   stat = floor((2 * (base + DV) + 1 + floor(EV / 4)) * level / 100)
 *            + level + 10 for HP, + 5 otherwise
 *   stat = min(stat, 999)
 *   stat = floor(stat * natureMult / 10)      natureMult is 9, 10 or 11
 *
 * Two things differ from the mainline formula the sim uses:
 *   - DVs have double weight. The `+ 1` in `2 * (base + DV) + 1` makes DV 15 exactly equal to a
 *     mainline IV 31, so this mod keeps `maxIV: 15` and treats `set.ivs` as DVs.
 *   - Natures are a plain `floor(stat * 9|10|11 / 10)`, not the sim's 16-bit pokeRound.
 */

/**
 * One stat, as CalcPkmnStatC computes it. `maxIV` is the mod's DV cap (see Dex#maxIV); an IV
 * above it is treated as a perfect DV rather than producing an out-of-range stat.
 */
export function polishedStat(
	baseStats: StatsTable, set: PokemonSet, statName: StatID, nature: Nature, maxIV: number
) {
	// DVs are 4-bit values; anything above the cap is just a maxed DV
	const dv = Math.min(set.ivs[statName], maxIV);
	const evs = set.evs[statName];

	let stat = Math.floor((2 * (baseStats[statName] + dv) + 1 + Math.floor(evs / 4)) * set.level / 100);
	stat += statName === 'hp' ? set.level + 10 : 5;
	// .max_stat
	if (stat >= 1000) stat = 999;
	if (statName === 'hp') return stat;

	// GetNatureStatMultiplier, then Multiply + Divide by 10
	let natureMult = 10;
	if (nature.plus === statName) {
		natureMult = 11;
	} else if (nature.minus === statName) {
		natureMult = 9;
	}
	return Math.floor(stat * natureMult / 10);
}
