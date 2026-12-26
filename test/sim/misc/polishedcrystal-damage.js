'use strict';

const assert = require('./../../assert');
const common = require('./../../common');

/**
 * Polished Crystal damage tests.
 *
 * The oracle below is a literal transcription of the hack's arithmetic
 * (polishedcrystal-3.3.0: engine/battle/effect_commands.asm::DamagePass1-4,
 * BattleCommand_stab, BattleCommand_damagevariation, home/math.asm::MultiplyAndDivide).
 * Every case spells out its modifier chain from the asm's own tables, so this doubles as an
 * executable spec of the pipeline order.
 */

const MASK24 = 0xFFFFFF;
const MASK16 = 0xFFFF;

// engine/battle/effect_commands.asm:TruncateHL_BC
function asmTruncate(atk, def) {
	let a = atk;
	let d = def;
	while (a > 255 || d > 255) {
		a = Math.floor(a / 2);
		d = Math.floor(d / 2);
		if (!a) a = 1;
	}
	return [a, d];
}

// home/math.asm:MultiplyAndDivide — floor(v * x / y), truncated to 24 bits
function md(v, x, y) {
	return Math.floor(v * x / y) & MASK24;
}

/**
 * One damage roll.
 * opts: { level, power, attack, defense, fractions: [[x, y], ...], typeMod, stab,
 *         adaptability, weatherMod: null | 'boost' | 'reduce', x16: [[x, y], ...],
 *         preRoll, postRoll, roll }
 */
function asmDamage(opts) {
	const [atk, defRaw] = asmTruncate(opts.attack, opts.defense);
	const def = defRaw || 1;

	// DamagePass1-2
	let d = Math.floor(2 * opts.level / 5) + 2;
	d = (d * opts.power) & MASK24;
	d = (d * atk) & MASK24;
	// Stat stages, ability pass 1, burn, Flash Fire, crit, items (MultiplyAndDivide)
	for (const [x, y] of opts.fractions || []) d = md(d, x, y);
	// DamagePass3-4
	d = Math.floor(d / def);
	d = Math.floor(d / 50);
	d += 2;

	// BattleCommand_stab: effectiveness, STAB and weather share one x16 byte
	let byte = 16;
	for (let i = 0; i < (opts.typeMod || 0); i++) byte *= 2;
	for (let i = 0; i > (opts.typeMod || 0); i--) byte = Math.floor(byte / 2);
	if (opts.stab) byte = opts.adaptability ? byte * 2 : byte + Math.floor(byte / 2);
	if (opts.weatherMod === 'boost') byte += Math.floor(byte / 2);
	if (opts.weatherMod === 'reduce') byte = Math.floor(byte / 2);

	let scaled = (d * byte) & MASK24;
	for (const [x, y] of opts.x16 || []) scaled = md(scaled, x, y);
	d = Math.floor(scaled / 16);
	if (d > MASK16) d = MASK16;
	if (d === 0) d = 1;

	// BattleCommand_conditionalboost runs before the roll, DoubleDamage after it
	if (opts.preRoll) d = opts.preRoll(d);
	// BattleCommand_damagevariation
	if (d >= 2) d = Math.floor(d * opts.roll / 100);
	if (opts.postRoll) d = opts.postRoll(d);
	return d;
}

function asmRange(opts) {
	const range = [];
	for (let roll = 85; roll <= 100; roll++) range.push(asmDamage({ ...opts, roll }));
	return range;
}

/** Runs fn() once for each of the 16 damage rolls. */
function rangeOf(battle, fn) {
	const original = battle.randomizer;
	const range = [];
	for (let roll = 85; roll <= 100; roll++) {
		battle.randomizer = d => Math.floor(d * roll / 100);
		range.push(fn());
	}
	battle.randomizer = original;
	return range;
}

/** The mod's damage for each of the 16 rolls. */
function modRange(battle, source, target, move) {
	return rangeOf(battle, () => battle.actions.getDamage(source, target, move, true));
}

function rawStat(pokemon, stat) {
	return pokemon.getStat(stat, true, true);
}

// DoStatChangeMod, written out from the asm for the random sweep
function stageFrac(stage) {
	return stage > 0 ? [2 + stage, 2] : [2, 2 - stage];
}

const TAUROS = { species: 'Tauros', level: 50, ability: 'intimidate', moves: ['earthquake'] };
const CHANSEY = { species: 'Chansey', level: 50, ability: 'naturalcure', moves: ['splash'] };

/**
 * Runs one case against both the mod and the oracle.
 * `oracle` returns the Polished step 1 inputs (attack/defense after items, screens and weather
 * defense boosts) plus the ordered MultiplyAndDivide chain for steps 3-4 and the x16-scale mods.
 */
function runCase(entry) {
	const battle = common.mod('polishedcrystal').createBattle({ formatid: 'gen9polishedcrystalag' }, [
		[entry.attacker], [entry.defender],
	]);
	const source = battle.p1.active[0];
	const target = battle.p2.active[0];
	for (const stat in entry.pin?.source || {}) source.storedStats[stat] = entry.pin.source[stat];
	for (const stat in entry.pin?.target || {}) target.storedStats[stat] = entry.pin.target[stat];
	if (entry.setup) entry.setup(battle, source, target);

	const move = battle.dex.getActiveMove(entry.move);
	move.hit = 1;
	move.willCrit = !!entry.crit;

	const stats = {
		atk: rawStat(source, 'atk'),
		def: rawStat(target, 'def'),
		spa: rawStat(source, 'spa'),
		spd: rawStat(target, 'spd'),
		level: source.level,
		power: move.basePower,
	};
	const oracleOpts = {
		level: source.level,
		power: move.basePower,
		typeMod: target.runEffectiveness(move),
		stab: source.hasType(move.type),
		...entry.oracle(stats, target, move),
	};

	const mod = modRange(battle, source, target, move);
	const expected = asmRange(oracleOpts);
	return { battle, mod, expected };
}

const CASES = [
	{
		name: 'plain neutral hit with no STAB',
		attacker: TAUROS, defender: CHANSEY,
		pin: { source: { atk: 120 }, target: { def: 100 } },
		move: 'earthquake',
		oracle: s => ({ attack: s.atk, defense: s.def }),
	},
	{
		name: 'worked example: 44 * 24 / 16 = 66, rolled 56..66',
		attacker: TAUROS, defender: CHANSEY,
		pin: { source: { atk: 120 }, target: { def: 100 } },
		move: 'extremespeed',
		oracle: s => ({ attack: s.atk, defense: s.def }),
		expect: [56, 56, 57, 58, 58, 59, 60, 60, 61, 62, 62, 63, 64, 64, 65, 66],
	},
	{
		name: 'the x16 byte is floored: 45 * 24 / 16 = 67, not 68',
		attacker: TAUROS, defender: CHANSEY,
		pin: { source: { atk: 120 }, target: { def: 98 } },
		move: 'extremespeed',
		oracle: s => ({ attack: s.atk, defense: s.def }),
		expect: [56, 57, 58, 58, 59, 60, 60, 61, 62, 62, 63, 64, 64, 65, 66, 67],
	},
	{
		name: 'TruncateHL_BC halves 400 Atk and 300 Def to 200 and 150',
		attacker: TAUROS, defender: CHANSEY,
		pin: { source: { atk: 400 }, target: { def: 300 } },
		move: 'earthquake',
		oracle: s => ({ attack: s.atk, defense: s.def }),
	},
	{
		name: 'stat stages are applied to the running damage',
		attacker: TAUROS, defender: CHANSEY,
		pin: { source: { atk: 120 }, target: { def: 100 } },
		move: 'earthquake',
		setup: (battle, source, target) => {
			source.boosts.atk = 2;
			target.boosts.def = 1;
		},
		oracle: s => ({ attack: s.atk, defense: s.def, fractions: [[4, 2], [2, 3]] }),
	},
	{
		name: 'a crit ignores negative attack stages, positive defense stages and screens',
		attacker: TAUROS, defender: CHANSEY,
		pin: { source: { atk: 120 }, target: { def: 100 } },
		move: 'earthquake',
		crit: true,
		setup: (battle, source, target) => {
			source.boosts.atk = -1;
			target.boosts.def = 2;
			battle.p2.addSideCondition('reflect', source);
		},
		// attack -1 is skipped by the crit, defense +2 and Reflect are skipped as well; then
		// the crit multiplier, still before the division by Defense
		oracle: s => ({ attack: s.atk, defense: s.def, fractions: [[3, 2]] }),
	},
	{
		name: 'burn halves physical damage before the division',
		attacker: TAUROS, defender: CHANSEY,
		pin: { source: { atk: 120 }, target: { def: 100 } },
		move: 'earthquake',
		setup: (battle, source) => { source.setStatus('brn'); },
		oracle: s => ({ attack: s.atk, defense: s.def, fractions: [[1, 2]] }),
	},
	{
		name: 'Guts ignores the burn penalty and boosts by 3/2',
		attacker: { species: 'Tauros', level: 50, ability: 'guts', moves: ['earthquake'] },
		defender: CHANSEY,
		pin: { source: { atk: 120 }, target: { def: 100 } },
		move: 'earthquake',
		setup: (battle, source) => { source.setStatus('brn'); },
		oracle: s => ({ attack: s.atk, defense: s.def, fractions: [[3, 2]] }),
	},
	{
		name: 'Facade ignores the burn penalty and doubles damage before the roll',
		attacker: TAUROS, defender: CHANSEY,
		pin: { source: { atk: 120 }, target: { def: 100 } },
		move: 'facade',
		setup: (battle, source) => { source.setStatus('brn'); },
		oracle: s => ({
			attack: s.atk, defense: s.def,
			preRoll: d => Math.min(d * 2, 0xFFFF),
		}),
	},
	{
		name: 'Reflect doubles the defense stat',
		attacker: TAUROS, defender: CHANSEY,
		pin: { source: { atk: 120 }, target: { def: 100 } },
		move: 'earthquake',
		setup: (battle, source) => { battle.p2.addSideCondition('reflect', source); },
		oracle: s => ({ attack: s.atk, defense: s.def * 2 }),
	},
	{
		name: 'hail boosts an Ice-type defender by def + floor(def / 2)',
		attacker: { species: 'Mew', level: 50, ability: 'synchronize', moves: ['tackle'] },
		defender: { species: 'Articuno', level: 50, ability: 'pressure', moves: ['splash'] },
		pin: { source: { atk: 120 }, target: { def: 101 } },
		move: 'tackle',
		setup: (battle, source) => { battle.field.setWeather('hail', source); },
		oracle: s => ({ attack: s.atk, defense: s.def + Math.floor(s.def / 2) }),
	},
	{
		name: 'sandstorm boosts a Rock-type defender\'s Special Defense',
		attacker: { species: 'Mew', level: 50, ability: 'synchronize', moves: ['psychic'] },
		defender: { species: 'Golem', level: 50, ability: 'rockhead', moves: ['splash'] },
		pin: { source: { spa: 120 }, target: { spd: 101 } },
		move: 'psychic',
		setup: (battle, source) => { battle.field.setWeather('sandstorm', source); },
		oracle: s => ({ attack: s.spa, defense: s.spd + Math.floor(s.spd / 2) }),
	},
	{
		name: 'Eviolite boosts an unevolved defender by def + floor(def / 2)',
		attacker: TAUROS,
		defender: { species: 'Chansey', level: 50, ability: 'naturalcure', item: 'eviolite', moves: ['splash'] },
		pin: { source: { atk: 120 }, target: { def: 101 } },
		move: 'earthquake',
		oracle: s => ({ attack: s.atk, defense: s.def + Math.floor(s.def / 2) }),
	},
	{
		name: 'Thick Club doubles Marowak\'s attack',
		attacker: { species: 'Marowak', level: 50, ability: 'rockhead', item: 'thickclub', moves: ['earthquake'] },
		defender: CHANSEY,
		pin: { source: { atk: 101 }, target: { def: 100 } },
		move: 'earthquake',
		oracle: s => ({ attack: s.atk * 2, defense: s.def }),
	},
	{
		name: 'Adaptability multiplies the STAB byte by 2 instead of 1.5',
		attacker: { species: 'Porygon-Z', level: 50, ability: 'adaptability', moves: ['triattack'] },
		defender: CHANSEY,
		pin: { source: { spa: 120 }, target: { spd: 100 } },
		move: 'triattack',
		oracle: s => ({ attack: s.spa, defense: s.spd, adaptability: true }),
	},
	{
		name: 'Technician boosts a 60 base power move by 3/2',
		attacker: { species: 'Scizor', level: 50, ability: 'technician', moves: ['bulletpunch'] },
		defender: CHANSEY,
		pin: { source: { atk: 120 }, target: { def: 100 } },
		move: 'bulletpunch',
		oracle: s => ({ attack: s.atk, defense: s.def, fractions: [[3, 2]] }),
	},
	{
		name: 'Tinted Lens doubles a resisted hit at the x16 scale',
		attacker: { species: 'Yanmega', level: 50, ability: 'tintedlens', moves: ['bugbite'] },
		defender: { species: 'Moltres', level: 50, ability: 'pressure', moves: ['splash'] },
		pin: { source: { atk: 120 }, target: { def: 100 } },
		move: 'bugbite',
		oracle: s => ({ attack: s.atk, defense: s.def, x16: [[2, 1]] }),
	},
	{
		name: 'Solid Rock cuts a super effective hit by 3/4 at the x16 scale',
		attacker: { species: 'Blastoise', level: 50, ability: 'torrent', moves: ['surf'] },
		defender: { species: 'Rhyperior', level: 50, ability: 'solidrock', moves: ['splash'] },
		pin: { source: { spa: 120 }, target: { spd: 100 } },
		move: 'surf',
		oracle: s => ({ attack: s.spa, defense: s.spd, x16: [[3, 4]] }),
	},
	{
		name: 'Expert Belt multiplies a super effective hit by 6/5 at the x16 scale',
		attacker: { species: 'Tauros', level: 50, ability: 'intimidate', item: 'expertbelt', moves: ['earthquake'] },
		defender: { species: 'Aggron', level: 50, ability: 'sturdy', moves: ['splash'] },
		pin: { source: { atk: 120 }, target: { def: 100 } },
		move: 'earthquake',
		oracle: s => ({ attack: s.atk, defense: s.def, x16: [[6, 5]] }),
	},
	{
		name: 'Knock Off multiplies the rolled damage by 1.5',
		attacker: { species: 'Tauros', level: 50, ability: 'intimidate', moves: ['knockoff'] },
		defender: { species: 'Chansey', level: 50, ability: 'naturalcure', item: 'leftovers', moves: ['splash'] },
		pin: { source: { atk: 120 }, target: { def: 100 } },
		move: 'knockoff',
		oracle: s => ({
			attack: s.atk, defense: s.def,
			postRoll: d => Math.min(d + Math.floor(d / 2), 0xFFFF),
		}),
	},
	{
		name: 'Pursuit doubles the rolled damage against a switching target',
		attacker: { species: 'Tauros', level: 50, ability: 'intimidate', moves: ['pursuit'] },
		defender: CHANSEY,
		pin: { source: { atk: 120 }, target: { def: 100 } },
		move: 'pursuit',
		setup: (battle, source, target) => { target.switchFlag = true; },
		oracle: s => ({
			attack: s.atk, defense: s.def,
			postRoll: d => Math.min(d * 2, 0xFFFF),
		}),
	},
	{
		name: 'Mega Sol (3.3.0) counts as sun for the type byte',
		attacker: { species: 'Meganium', level: 50, ability: 'megasol', moves: ['flamethrower'] },
		defender: CHANSEY,
		pin: { source: { spa: 120 }, target: { spd: 100 } },
		move: 'flamethrower',
		oracle: s => ({ attack: s.spa, defense: s.spd, weatherMod: 'boost' }),
	},
	{
		name: 'sun weakens Water moves at the x16 scale',
		attacker: { species: 'Blastoise', level: 50, ability: 'torrent', moves: ['surf'] },
		defender: CHANSEY,
		pin: { source: { spa: 120 }, target: { spd: 100 } },
		move: 'surf',
		setup: (battle, source) => { battle.field.setWeather('sunnyday', source); },
		oracle: s => ({ attack: s.spa, defense: s.spd, weatherMod: 'reduce' }),
	},
	{
		name: 'rain weakens Fire moves at the x16 scale',
		attacker: { species: 'Meganium', level: 50, ability: 'overgrow', moves: ['flamethrower'] },
		defender: CHANSEY,
		pin: { source: { spa: 120 }, target: { spd: 100 } },
		move: 'flamethrower',
		setup: (battle, source) => { battle.field.setWeather('raindance', source); },
		oracle: s => ({ attack: s.spa, defense: s.spd, weatherMod: 'reduce' }),
	},
];

describe('Polished Crystal damage', () => {
	for (const entry of CASES) {
		it(entry.name, () => {
			const { battle, mod, expected } = runCase(entry);
			battle.destroy();
			assert.deepEqual(mod, expected);
			if (entry.expect) assert.deepEqual(mod, entry.expect);
		});
	}

	it('is immune to a Normal move against a Ghost-type', () => {
		const battle = common.mod('polishedcrystal').createBattle({ formatid: 'gen9polishedcrystalag' }, [
			[{ species: 'Tauros', level: 50, moves: ['tackle'] }],
			[{ species: 'Gengar', level: 50, moves: ['splash'] }],
		]);
		const damage = battle.actions.getDamage(battle.p1.active[0], battle.p2.active[0], 'tackle', true);
		battle.destroy();
		assert.equal(damage, false);
	});

	it('deals at least 1 damage and skips the roll below 2', () => {
		const battle = common.mod('polishedcrystal').createBattle({ formatid: 'gen9polishedcrystalag' }, [
			[{ species: 'Mew', level: 5, ability: 'synchronize', moves: ['tackle'] }],
			[{ species: 'Onix', level: 5, ability: 'rockhead', moves: ['splash'] }],
		]);
		const source = battle.p1.active[0];
		const target = battle.p2.active[0];
		source.storedStats.atk = 10;
		target.storedStats.def = 200;
		const move = battle.dex.getActiveMove('tackle');
		move.hit = 1;
		move.willCrit = false;

		// 4 * 10 * 10 = 400; 400 / 200 = 2; 2 / 50 = 0; +2 = 2; 0.5x resist -> 1
		const mod = modRange(battle, source, target, move);
		battle.destroy();
		assert.deepEqual(mod, new Array(16).fill(1));
		assert.deepEqual(mod, asmRange({
			level: 5, power: 40, attack: 10, defense: 200, typeMod: -1, stab: false,
		}));
	});

	it('rounds confusion damage with stat stages and without abilities, items or burn', () => {
		const battle = common.mod('polishedcrystal').createBattle({ formatid: 'gen9polishedcrystalag' }, [
			[{ species: 'Tauros', level: 50, ability: 'guts', item: 'choiceband', moves: ['earthquake'] }],
			[{ species: 'Chansey', level: 50, moves: ['splash'] }],
		]);
		const pokemon = battle.p1.active[0];
		pokemon.storedStats.atk = 120;
		pokemon.storedStats.def = 100;
		pokemon.boosts.atk = 2;
		pokemon.setStatus('brn');

		const mod = rangeOf(battle, () => battle.actions.getConfusionDamage(pokemon, 40));
		battle.destroy();
		assert.deepEqual(mod, asmRange({
			level: 50, power: 40, attack: 120, defense: 100,
			fractions: [[4, 2]], typeMod: 0, stab: false,
		}));
	});

	it('uses the Polished formula when a move is actually used', () => {
		const battle = common.mod('polishedcrystal').createBattle({ formatid: 'gen9polishedcrystalag' }, [
			[{ species: 'Tauros', level: 50, ability: 'intimidate', moves: ['bodyslam'] }],
			[{ species: 'Chansey', level: 50, ability: 'naturalcure', moves: ['splash'] }],
		]);
		const source = battle.p1.active[0];
		const target = battle.p2.active[0];
		const expected = asmRange({
			level: 50, power: 85, typeMod: 0, stab: true,
			attack: rawStat(source, 'atk'), defense: rawStat(target, 'def'),
		});
		battle.makeChoices();
		const damage = target.maxhp - target.hp;
		battle.destroy();
		assert(expected.includes(damage), `expected ${damage} to be in ${expected.join(', ')}`);
	});

	it('documents the gen 9 rounding it replaces', () => {
		const battle = common.mod('polishedcrystal').createBattle({ formatid: 'gen9polishedcrystalag' }, [
			[{ species: 'Tauros', level: 50, ability: 'intimidate', moves: ['extremespeed'] }],
			[{ species: 'Chansey', level: 50, ability: 'naturalcure', moves: ['splash'] }],
		]);
		const source = battle.p1.active[0];
		const target = battle.p2.active[0];
		source.storedStats.atk = 120;
		target.storedStats.def = 100;
		const move = battle.dex.getActiveMove('extremespeed');
		move.hit = 1;
		move.willCrit = false;

		const gen9GetDamage = Object.getPrototypeOf(battle.actions).getDamage;
		const gen9 = rangeOf(battle, () => gen9GetDamage.call(battle.actions, source, target, move, true));
		const polished = modRange(battle, source, target, move);
		battle.destroy();
		// gen 9 rolls before STAB and rounds the 1.5x with pokeRound; Polished keeps the
		// type/STAB byte at a x16 scale and rolls last.
		assert.deepEqual(gen9, [55, 55, 57, 57, 58, 58, 60, 60, 60, 61, 61, 63, 63, 64, 64, 66]);
		assert.deepEqual(polished, [56, 56, 57, 58, 58, 59, 60, 60, 61, 62, 62, 63, 64, 64, 65, 66]);
	});

	it('matches the oracle across random stats, stages, crits, burns and screens', () => {
		let seed = 0x2545F491;
		const rand = n => {
			seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF;
			return (seed >>> 8) % n;
		};
		for (let i = 0; i < 120; i++) {
			const level = 2 + rand(99);
			const atk = 5 + rand(500);
			const def = 5 + rand(500);
			const atkStage = rand(13) - 6;
			const defStage = rand(13) - 6;
			const crit = !rand(4);
			const burned = !rand(4);
			const screens = !rand(2);
			const label = `case ${i}: L${level} ${atk}/${def} stages ${atkStage}/${defStage}` +
				` crit ${crit} burn ${burned} screens ${screens}`;

			const battle = common.mod('polishedcrystal').createBattle({ formatid: 'gen9polishedcrystalag' }, [
				[{ species: 'Tauros', level, ability: 'intimidate', moves: ['earthquake'] }],
				[{ species: 'Chansey', level, ability: 'naturalcure', moves: ['splash'] }],
			]);
			const source = battle.p1.active[0];
			const target = battle.p2.active[0];
			source.storedStats.atk = atk;
			target.storedStats.def = def;
			source.boosts.atk = atkStage;
			target.boosts.def = defStage;
			if (burned) source.setStatus('brn');
			if (screens) battle.p2.addSideCondition('reflect', source);
			const move = battle.dex.getActiveMove('earthquake');
			move.hit = 1;
			move.willCrit = crit;

			// ApplyStatBoostDamage / ApplyDefenseBoosts: crits skip negative attack stages and
			// positive defense stages; burn 1/2; crit 3/2
			const fractions = [];
			if (atkStage && !(atkStage < 0 && crit)) fractions.push(stageFrac(atkStage));
			if (defStage && !(defStage > 0 && crit)) fractions.push(stageFrac(-defStage));
			if (burned) fractions.push([1, 2]);
			if (crit) fractions.push([3, 2]);

			const expected = asmRange({
				level, power: move.basePower, typeMod: 0, stab: false, fractions,
				attack: atk, defense: screens && !crit ? def * 2 : def,
			});
			const mod = modRange(battle, source, target, move);
			battle.destroy();
			assert.deepEqual(mod, expected, label);
		}
	});
});
