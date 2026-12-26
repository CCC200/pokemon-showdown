'use strict';

const assert = require('./../../assert');
const common = require('./../../common');

/**
 * Polished Crystal stat tests.
 *
 * The oracle is a literal transcription of engine/pokemon/mon_stats.asm::CalcPkmnStatC
 * (polishedcrystal-3.3.0), which uses DVs (0-15) rather than IVs:
 *
 *   floor((2 * (base + DV) + 1 + floor(EV / 4)) * level / 100) + level + 10  (HP)
 *   floor((2 * (base + DV) + 1 + floor(EV / 4)) * level / 100) + 5           (other)
 *   capped at 999, then floor(stat * 9|10|11 / 10) for the nature
 */

// CalcPkmnStatC
function hackStat(base, dv, ev, level, natureMult, isHP) {
	let stat = Math.floor((2 * (base + dv) + 1 + Math.floor(ev / 4)) * level / 100);
	stat += isHP ? level + 10 : 5;
	if (stat >= 1000) stat = 999;
	return isHP ? stat : Math.floor(stat * natureMult / 10);
}

// Mainline gen 3+ formula, for the "DV 15 == IV 31" property
function mainlineStat(base, iv, ev, level, natureMult, isHP) {
	if (isHP) {
		return Math.floor((2 * base + iv + Math.floor(ev / 4) + 100) * level / 100 + 10);
	}
	return Math.floor((Math.floor((2 * base + iv + Math.floor(ev / 4)) * level / 100) + 5) * natureMult / 10);
}

const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

function natureMult(battle, natureId, stat) {
	const nature = battle.dex.natures.get(natureId);
	if (nature.plus === stat) return 11;
	if (nature.minus === stat) return 9;
	return 10;
}

function createBattle(sets) {
	return common.mod('polishedcrystal').createBattle({ formatid: 'gen9polishedcrystalag' }, [
		sets, [{ species: 'Mew', level: 5, moves: ['splash'] }],
	]);
}

describe('Polished Crystal stats', () => {
	it('keeps the teambuilder IV cap at 15', () => {
		const battle = createBattle([{ species: 'Moltres', level: 100, moves: ['splash'] }]);
		assert.equal(battle.dex.maxIV, 15);
		battle.destroy();
	});

	it('matches the third-party calculator: Moltres L100, 15 DVs, 248 HP EVs is 383', () => {
		const battle = createBattle([{
			species: 'Moltres', level: 100, nature: 'Serious', moves: ['splash'],
			ivs: { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 },
			evs: { hp: 248, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
		}]);
		const moltres = battle.p1.active[0];
		const baseStats = battle.dex.species.get('Moltres').baseStats;

		assert.equal(baseStats.hp, 90);
		// 2 * (90 + 15) + 1 + 62 = 273, + 100 + 10 = 383
		assert.equal(moltres.maxhp, 383);
		// the gen 9 formula, reading DV 15 as a plain IV, only reaches 367
		assert.equal(Math.floor((2 * 90 + 15 + 62) * 100 / 100) + 110, 367);

		for (const stat of STATS) {
			const expected = hackStat(baseStats[stat], 15, stat === 'hp' ? 248 : 0, 100, 10, stat === 'hp');
			const actual = stat === 'hp' ? moltres.maxhp : moltres.storedStats[stat];
			assert.equal(actual, expected, `${stat}: expected ${expected}, got ${actual}`);
		}
		battle.destroy();
	});

	it('matches the asm across levels, DVs, EVs and natures', () => {
		const battle = createBattle([{ species: 'Moltres', level: 100, moves: ['splash'] }]);
		const baseStats = battle.dex.species.get('Moltres').baseStats;
		const natures = ['Adamant', 'Modest', 'Timid', 'Bold', 'Serious'];

		for (const level of [5, 50, 100]) {
			for (const dv of [0, 7, 15]) {
				for (const ev of [0, 4, 100, 248, 252]) {
					for (const natureId of natures) {
						const ivs = {};
						const evs = {};
						for (const stat of STATS) {
							ivs[stat] = dv;
							evs[stat] = ev;
						}
						const set = { species: 'Moltres', level, nature: natureId, ivs, evs };
						for (const stat of STATS) {
							const expected = hackStat(
								baseStats[stat], dv, ev, level, natureMult(battle, natureId, stat), stat === 'hp'
							);
							const actual = battle.statModify(baseStats, set, stat);
							assert.equal(
								actual, expected,
								`L${level} DV${dv} EV${ev} ${natureId} ${stat}: expected ${expected}, got ${actual}`
							);
						}
					}
				}
			}
		}
		battle.destroy();
	});

	it('applies the formula to every slot of a real team', () => {
		const sets = [
			{
				species: 'Moltres', level: 100, nature: 'Timid', moves: ['splash'],
				ivs: { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 },
				evs: { hp: 248, atk: 0, def: 0, spa: 0, spd: 8, spe: 252 },
			},
			{
				species: 'Chansey', level: 50, nature: 'Bold', moves: ['splash'],
				ivs: { hp: 15, atk: 0, def: 15, spa: 15, spd: 15, spe: 15 },
				evs: { hp: 252, atk: 0, def: 252, spa: 0, spd: 4, spe: 0 },
			},
			{
				species: 'Tyranitar', level: 73, nature: 'Adamant', moves: ['splash'],
				ivs: { hp: 3, atk: 15, def: 9, spa: 1, spd: 12, spe: 15 },
				evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
			},
			{
				species: 'Tauros', level: 55, nature: 'Serious', moves: ['splash'],
				ivs: { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 },
				evs: { hp: 0, atk: 252, def: 0, spa: 0, spd: 4, spe: 252 },
			},
		];
		const battle = createBattle(sets);
		for (const set of sets) {
			const pokemon = battle.p1.pokemon.find(p => p.species.name === set.species && p.level === set.level);
			assert(pokemon, `missing ${set.species}`);
			const baseStats = battle.dex.species.get(set.species).baseStats;
			for (const stat of STATS) {
				const expected = hackStat(
					baseStats[stat], set.ivs[stat], set.evs[stat], set.level,
					natureMult(battle, set.nature, stat), stat === 'hp'
				);
				const actual = stat === 'hp' ? pokemon.maxhp : pokemon.storedStats[stat];
				assert.equal(
					actual, expected,
					`${set.species} L${set.level} ${stat}: expected ${expected}, got ${actual}`
				);
			}
		}
		battle.destroy();
	});

	it('gives a DV the weight of mainline IV 2 * DV + 1', () => {
		const battle = createBattle([{ species: 'Moltres', level: 100, moves: ['splash'] }]);
		const baseStats = battle.dex.species.get('Moltres').baseStats;

		for (let dv = 0; dv <= 15; dv++) {
			for (const ev of [0, 4, 100, 248, 252]) {
				for (const stat of STATS) {
					const isHP = stat === 'hp';
					assert.equal(
						hackStat(baseStats[stat], dv, ev, 100, 10, isHP),
						mainlineStat(baseStats[stat], 2 * dv + 1, ev, 100, 10, isHP),
						`DV ${dv} EV ${ev} ${stat}`
					);
				}
			}
		}
		// DV 15 is a perfect mainline IV
		assert.equal(
			hackStat(baseStats.hp, 15, 248, 100, 10, true),
			mainlineStat(baseStats.hp, 31, 248, 100, 10, true)
		);
		battle.destroy();
	});

	it('treats an IV above the cap as a perfect DV', () => {
		const evs = { hp: 252, atk: 252, def: 4, spa: 0, spd: 0, spe: 0 };
		const capped = createBattle([{
			species: 'Snorlax', level: 100, nature: 'Adamant', moves: ['splash'],
			ivs: { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 }, evs,
		}]);
		const uncapped = createBattle([{
			species: 'Snorlax', level: 100, nature: 'Adamant', moves: ['splash'],
			ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 }, evs,
		}]);
		assert.equal(capped.p1.active[0].maxhp, uncapped.p1.active[0].maxhp);
		for (const stat of STATS) {
			if (stat === 'hp') continue;
			assert.equal(capped.p1.active[0].storedStats[stat], uncapped.p1.active[0].storedStats[stat], stat);
		}
		capped.destroy();
		uncapped.destroy();
	});
});
