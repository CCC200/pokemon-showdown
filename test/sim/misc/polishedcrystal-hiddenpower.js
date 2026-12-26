'use strict';

const assert = require('./../../assert');
const common = require('./../../common');
const { Dex } = require('../../../dist/sim/dex');
const { TeamValidator } = require('../../../dist/sim/team-validator');

Dex.includeData();
Dex.includeFormats();

/**
 * Polished Crystal Hidden Power tests.
 *
 * The oracles are literal transcriptions of engine/battle/hidden_power.asm::GetHiddenPowerType
 * (the default non-Faithful build) and of how Hyper Training interacts with DVs: Hyper Training
 * (engine/pokemon/mon_stats.asm::CalcPkmnStatC) only overrides the DV the stat formula uses, so
 * a DV at the cap (15) may have come from any raw DV, while a lower DV is used as-is.
 */

// b = %00fedcba (SpD, SpA, Spe, Def, Atk, HP)
const STATS = ['hp', 'atk', 'def', 'spe', 'spa', 'spd'];
const HP_TYPES = [
	'Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel',
	'Fire', 'Water', 'Grass', 'Electric', 'Psychic', 'Ice', 'Dragon', 'Dark',
];
const ALL_HP_TYPES = [...HP_TYPES, 'Fairy'];

// GetHiddenPowerType
function asmHiddenPowerType(dvs) {
	let b = 0;
	for (let i = 0; i < STATS.length; i++) b |= (dvs[STATS[i]] & 1) << i;
	return b === 63 ? 'Fairy' : HP_TYPES[b >> 2];
}

// Brute force over the parities the game could have rolled for these DVs
function asmCanHaveHiddenPowerType(type, dvs) {
	const parities = STATS.map(stat => dvs[stat] >= 15 ? [0, 1] : [dvs[stat] & 1]);
	for (const hp of parities[0]) {
		for (const atk of parities[1]) {
			for (const def of parities[2]) {
				for (const spe of parities[3]) {
					for (const spa of parities[4]) {
						for (const spd of parities[5]) {
							if (asmHiddenPowerType({ hp, atk, def, spe, spa, spd }) === type) return true;
						}
					}
				}
			}
		}
	}
	return false;
}

const MAX_DVS = { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 };
const DEX = Dex.mod('polishedcrystal');
const VALIDATOR = new TeamValidator(DEX.formats.get('gen9polishedcrystalou'));

function baseSet(overrides = {}) {
	return {
		name: '', species: 'Arbok', item: '', ability: 'Intimidate', moves: ['Tackle'],
		nature: 'Serious', evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
		ivs: { ...MAX_DVS },
		level: 100,
		...overrides,
	};
}

function hiddenPowerProblems(set) {
	return (VALIDATOR.validateSet(set, {}) || []).filter(problem => problem.includes('Hidden Power'));
}

describe('Polished Crystal Hidden Power', () => {
	it('derives the type from DV parity like the asm', () => {
		for (let bits = 0; bits < 64; bits++) {
			const high = {};
			const low = {};
			for (let i = 0; i < STATS.length; i++) {
				const parity = (bits >> i) & 1;
				high[STATS[i]] = parity ? 15 : 14;
				low[STATS[i]] = parity;
			}
			const expected = asmHiddenPowerType(high);
			assert.equal(DEX.getHiddenPower(high).type, expected, `DVs ${JSON.stringify(high)}`);
			assert.equal(DEX.getHiddenPower(high).power, 70);
			// only the low bit of each DV matters
			assert.equal(DEX.getHiddenPower(low).type, expected, `DVs ${JSON.stringify(low)}`);
		}
		// all six DVs odd is b == 63, which is Fairy; Normal is never possible
		assert.equal(DEX.getHiddenPower({ ...MAX_DVS }).type, 'Fairy');
		assert(!ALL_HP_TYPES.includes('Normal'));
	});

	it('treats a DV at the cap as a free parity, and a lower DV as fixed', () => {
		const spreads = [
			{ ...MAX_DVS },
			{ ...MAX_DVS, spe: 0 },
			{ ...MAX_DVS, atk: 0 },
			{ ...MAX_DVS, atk: 0, spe: 0 },
			{ ...MAX_DVS, hp: 13, atk: 13 },
			{ ...MAX_DVS, hp: 13, atk: 13, def: 13 },
			{ ...MAX_DVS, def: 14, spa: 14, spd: 14, spe: 14 },
			{ hp: 3, atk: 7, def: 9, spe: 11, spa: 13, spd: 1 },
		];
		for (const ivs of spreads) {
			for (const type of ALL_HP_TYPES) {
				assert.equal(
					DEX.hiddenPower.achievable.call(DEX, type, ivs),
					asmCanHaveHiddenPowerType(type, ivs),
					`${type} with ${JSON.stringify(ivs)}`
				);
			}
		}
	});

	it('accepts every Hidden Power type with maxed DVs', () => {
		for (const type of ALL_HP_TYPES) {
			assert.deepEqual(hiddenPowerProblems(baseSet({ hpType: type })), [], type);
		}
	});

	it('rejects a type whose DVs the set cannot have', () => {
		// Grass needs an odd Speed DV, so 0 Speed can't be Hyper Trained into it
		assert.deepEqual(hiddenPowerProblems(baseSet({ hpType: 'Grass', ivs: { ...MAX_DVS, spe: 0 } })), [
			`Arbok has Hidden Power Grass, but its IVs don't allow this even with (Bottle Cap) Hyper Training.`,
		]);
		// Ice wants an even Speed DV, so 0 Speed is fine there
		assert.deepEqual(hiddenPowerProblems(baseSet({ hpType: 'Ice', ivs: { ...MAX_DVS, spe: 0 } })), []);
		// Fairy needs all six DVs odd
		assert.deepEqual(hiddenPowerProblems(baseSet({ hpType: 'Fairy', ivs: { ...MAX_DVS, atk: 0 } })), [
			`Arbok has Hidden Power Fairy, but its IVs don't allow this even with (Bottle Cap) Hyper Training.`,
		]);
		// Dark needs Def/Spe/SpA/SpD odd, but all six odd would be Fairy
		assert.deepEqual(hiddenPowerProblems(baseSet({ hpType: 'Dark', ivs: { ...MAX_DVS, hp: 13, atk: 13 } })), [
			`Arbok has Hidden Power Dark, but its IVs don't allow this even with (Bottle Cap) Hyper Training.`,
		]);
		assert.deepEqual(hiddenPowerProblems(baseSet({ hpType: 'Dark', ivs: { ...MAX_DVS, hp: 13 } })), []);
	});

	it('allows Fairy Hidden Power but not Normal', () => {
		assert.deepEqual(hiddenPowerProblems(baseSet({ hpType: 'Fairy' })), []);
		assert.deepEqual(hiddenPowerProblems(baseSet({ hpType: 'Normal' })), [
			`Arbok's Hidden Power type (Normal) is invalid.`,
		]);
	});

	it('derives the Hidden Power type from the DVs when none is given', () => {
		// all six DVs odd is Fairy
		const fairy = baseSet({ species: 'Abra', ability: 'Synchronize', moves: ['hiddenpower'] });
		assert.deepEqual(hiddenPowerProblems(fairy), []);
		assert.equal(fairy.hpType, 'Fairy');

		// ... and a 0 Attack DV with an even Speed DV is Ice
		const ice = baseSet({
			species: 'Abra', ability: 'Synchronize', moves: ['hiddenpower'],
			ivs: { ...MAX_DVS, atk: 0, spe: 0 },
		});
		assert.deepEqual(hiddenPowerProblems(ice), []);
		assert.equal(ice.hpType, 'Ice');
	});

	it('checks the DVs for typed Hidden Power moves too', () => {
		const set = baseSet({ species: 'Abra', ability: 'Synchronize', moves: ['hiddenpowerfairy'] });
		assert.deepEqual(hiddenPowerProblems(set), []);
		assert.equal(set.hpType, 'Fairy');
		assert.deepEqual(hiddenPowerProblems(baseSet({
			species: 'Abra', ability: 'Synchronize', moves: ['hiddenpowerfairy'],
			ivs: { ...MAX_DVS, atk: 0 },
		})), [
			`Abra has Hidden Power Fairy, but its IVs don't allow this even with (Bottle Cap) Hyper Training.`,
		]);
	});

	it('enforces the Hyper Training level requirement', () => {
		// HYPER_LEVEL_REQ is 50 (engine/pokemon/move_mon.asm), so below that the type has to
		// match the raw DVs exactly
		assert.deepEqual(hiddenPowerProblems(baseSet({ hpType: 'Ice', level: 49 })), [
			`Arbok has Hidden Power Ice, but its IVs are for Hidden Power Fairy.`,
		]);
		assert.deepEqual(
			hiddenPowerProblems(baseSet({ hpType: 'Ice', level: 49, ivs: { ...MAX_DVS, atk: 0, spe: 0 } })), []
		);
		assert.deepEqual(hiddenPowerProblems(baseSet({ hpType: 'Ice', level: 50 })), []);
	});

	it('does not apply the Gen 6+ legendary IV rules to DV-based mods', () => {
		const evs = { hp: 4, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };

		// no "3 perfect IVs" and no "no Hidden Power Fighting" when the IV cap is 15
		const moltres = baseSet({ species: 'Moltres', ability: 'Pressure', moves: ['flamethrower'], hpType: 'Fighting', evs });
		assert.deepEqual(VALIDATOR.validateSet(moltres, {}) || [], []);

		// event-only legendaries aren't rejected for missing 31 IVs either
		const agValidator = new TeamValidator(DEX.formats.get('gen9polishedcrystalag'));
		const mew = baseSet({ species: 'Mew', ability: 'Synchronize', moves: ['psychic'], evs });
		assert.deepEqual(agValidator.validateSet(mew, {}) || [], []);
	});

	it('infers gender instead of forcing the set genderless', () => {
		const evs = { hp: 4, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };

		const arbok = baseSet({ moves: ['wrap'], evs });
		assert.deepEqual(VALIDATOR.validateSet(arbok, {}) || [], []);
		assert.equal(arbok.gender, '');

		// species with a fixed gender still get it filled in
		const tauros = baseSet({ species: 'Tauros', ability: 'Intimidate', evs });
		assert.deepEqual(VALIDATOR.validateSet(tauros, {}) || [], []);
		assert.equal(tauros.gender, 'M');
	});

	it('uses the DV type for Hidden Power in battle', () => {
		const battle = common.mod('polishedcrystal').createBattle({ formatid: 'gen9polishedcrystalag' }, [
			[{ species: 'Mew', level: 100, moves: ['hiddenpower'], ivs: { ...MAX_DVS } }],
			[{ species: 'Tyranitar', level: 100, moves: ['splash'], ivs: { ...MAX_DVS } }],
		]);
		const mew = battle.p1.active[0];
		assert.equal(mew.hpType, 'Fairy');
		battle.makeChoices();
		assert(
			battle.log.some(line => line.startsWith('|-supereffective|')),
			'Fairy Hidden Power should be super effective against Tyranitar'
		);
		battle.destroy();

		// an explicit type wins over the DVs
		const explicit = common.mod('polishedcrystal').createBattle({ formatid: 'gen9polishedcrystalag' }, [
			[{ species: 'Mew', level: 100, moves: ['hiddenpower'], hpType: 'Ice', ivs: { ...MAX_DVS } }],
			[{ species: 'Mew', level: 100, moves: ['splash'] }],
		]);
		assert.equal(explicit.p1.active[0].hpType, 'Ice');
		explicit.destroy();
	});
});
