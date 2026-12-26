import type { BattleActions } from '../../../sim/battle-actions';
import type { Pokemon } from '../../../sim/pokemon';

/**
 * Polished Crystal damage calculation.
 *
 * Transcribed from the hack (polishedcrystal-3.3.0):
 *   engine/battle/effect_commands.asm   BattleCommand_damagestats / TruncateHL_BC /
 *                                       DamagePass1-4 / BattleCommand_damagecalc /
 *                                       BattleCommand_stab / BattleCommand_damagevariation /
 *                                       BattleCommand_conditionalboost / DoubleDamage
 *   engine/battle/abilities.asm         ApplyDamageAbilities / ApplyDamageAbilities_AfterTypeMatchup
 *   engine/battle/misc.asm              DoWeatherModifiers
 *   engine/battle/core.asm              CheckOpponentFullHP
 *   home/math.asm, engine/math/math.asm MultiplyAndDivide / Multiply / Divide
 *   home/battle.asm                     HalveBC, CheckPinch, GetThirdMaxHP
 *
 * The Game Boy keeps its running damage in an HRAM union of 24-bit values (ram/hram.asm), so
 * every modifier is `floor(value * x / y)` truncated to 24 bits, and the type/STAB/weather
 * multiplier is one x16 fixed-point byte with a single division at the end.
 *
 * Pipeline: 1..raw stats, weather defense boosts, screens, species items, 8-bit truncation
 *           2..floor(2 * level / 5) + 2, times power, times attack
 *           3..stat stages, applied to the running damage
 *           4..ability pass 1, burn, Flash Fire, crit, attacker item, defender item
 *           5../ defense, / 50, + 2
 *           6..type effectiveness + STAB + weather as one x16 byte, then / 16
 *           7..damage roll (85-100), then the post-roll damage doubles
 *
 * Known gaps, because the mod still inherits gen 9 move data:
 *   - Rollout doubles its base power through gen 9's basePowerCallback instead of doubling the
 *     damage of each hit (BattleCommand_rolloutpower).
 *   - The BasePower event is not run, so gen 9 `onBasePower` hooks are ignored. The moves whose
 *     damage Polished doubles itself (Facade, Hex, Venoshock, Acrobatics, Avalanche, Knock Off,
 *     Pursuit) have their gen 9 hooks removed in ./moves.ts for that reason.
 */

const MASK24 = 0xFFFFFF;
const MASK16 = 0xFFFF;

// data/moves/punching_moves.asm
const PUNCHING_MOVES = new Set([
	'bulletpunch', 'dizzypunch', 'drainpunch', 'dynamicpunch',
	'firepunch', 'icepunch', 'machpunch', 'thunderpunch',
]);
// data/moves/launcher_moves.asm
const LAUNCHER_MOVES = new Set(['aurasphere', 'darkpulse', 'dragonpulse', 'waterpulse']);
// data/moves/slicing_moves.asm
const SLICING_MOVES = new Set([
	'aerialace', 'airslash', 'cut', 'dragonclaw', 'metalclaw',
	'nightslash', 'razorleaf', 'shadowclaw', 'slash', 'xscissor',
]);
// data/moves/abnormal_contact_moves.asm
const ABNORMAL_CONTACT_MOVES = new Set([
	'drainingkiss', 'petaldance',
	'bonemerang', 'bulldoze', 'earthquake', 'explosion', 'gunkshot', 'iceshard', 'iciclecrash',
	'iciclespear', 'magnitude', 'payday', 'pinmissile', 'poisonsting', 'razorleaf', 'rockblast',
	'rockslide', 'rockthrow', 'sacredfire', 'seedbomb', 'stoneedge',
]);

/**
 * home/math.asm:MultiplyAndDivide
 * `value = floor(value * x / y)`, truncated to 24 bits because hQuotient aliases the low
 * three bytes of hProduct (ram/hram.asm).
 */
export function mulDiv(value: number, x: number, y: number) {
	return Math.floor(value * x / y) & MASK24;
}

/**
 * effect_commands.asm:TruncateHL_BC
 * Halves attack and defense together until both fit in 8 bits (attack never drops below 1).
 */
export function truncateStats(atk: number, def: number): [number, number] {
	while (atk > 255 || def > 255) {
		atk >>= 1;
		def >>= 1;
		if (!atk) atk = 1;
	}
	return [atk, def];
}

/**
 * effect_commands.asm:SetDefenseBoost — `def + floor(def / 2)`.
 */
function boostDefense(stat: number) {
	return stat + Math.floor(stat / 2);
}

/**
 * effect_commands.asm:DoubleDamage — doubles the 16-bit damage, capping at $ffff.
 */
function doubleDamage(damage: number) {
	return Math.min(damage * 2, MASK16);
}

/**
 * GetTrueUserIgnorableAbility: the attacker's ability, unless suppressed by Neutralizing Gas /
 * Gastro Acid, or the user is an external Future Sight user.
 */
function attackerAbility(pokemon: Pokemon, external: boolean) {
	if (external) return '';
	const id = pokemon.ability;
	return id && pokemon.hasAbility(id) ? id : '';
}

/**
 * GetOpponentIgnorableAbility: the defender's ability, also ignored by Mold Breaker when the
 * ability is flagged ignorable (Showdown's `breakable`, matching data/abilities/flags.asm).
 */
function defenderAbility(actions: BattleActions, pokemon: Pokemon) {
	const id = pokemon.ability;
	if (!id || !pokemon.hasAbility(id)) return '';
	const ability = actions.dex.abilities.get(id);
	if (ability.flags?.breakable && actions.battle.suppressingAbility(pokemon)) return '';
	return id;
}

/**
 * GetSolarizedWeather + GetWeatherAfterOpponentUmbrella.
 * Cloud Nine / Air Lock are handled by Field#effectiveWeather; Mega Sol (3.3.0) counts as sun;
 * the defender's Utility Umbrella cancels sun and rain.
 */
function effectiveWeather(actions: BattleActions, attacker: Pokemon, defender: Pokemon) {
	let weather: string = actions.battle.field.effectiveWeather();
	if (attacker.hasAbility('megasol')) weather = 'sunnyday';
	if ((weather === 'sunnyday' || weather === 'raindance') && defender.item === 'utilityumbrella') {
		weather = '';
	}
	return weather;
}

/**
 * CheckContactMove. In Polished a move makes contact if its category is Physical, with a short
 * list of exceptions (data/moves/abnormal_contact_moves.asm).
 */
function isContactMove(move: ActiveMove, attacker: Pokemon) {
	if (attacker.item === 'protectivepads') return false;
	if (move.id === 'struggle') return true;
	if (attacker.item === 'punchingglove' && PUNCHING_MOVES.has(move.id)) return false;
	if (ABNORMAL_CONTACT_MOVES.has(move.id)) return move.category !== 'Physical';
	return move.category === 'Physical';
}

/**
 * OpponentCanLoseItem — used by Knock Off.
 * (Mail does not exist in this mod, so only held items and form items matter.)
 */
function canLoseItem(target: Pokemon) {
	const item = target.getItem();
	if (!item.id) return false;
	if (item.itemUser?.includes(target.species.name)) return false;
	return true;
}

/**
 * Type-boost items (data/items/attributes.asm: HELD_TYPE_BOOST).
 */
const TYPE_BOOST_ITEMS: { [k: string]: string } = {
	silkscarf: 'Normal', blackbelt: 'Fighting', sharpbeak: 'Flying', poisonbarb: 'Poison',
	softsand: 'Ground', hardstone: 'Rock', silverpowder: 'Bug', spelltag: 'Ghost',
	metalcoat: 'Steel', charcoal: 'Fire', mysticwater: 'Water', miracleseed: 'Grass',
	magnet: 'Electric', twistedspoon: 'Psychic', nevermeltice: 'Ice', dragonfang: 'Dragon',
	blackglasses: 'Dark', fairyfeather: 'Fairy',
};

/**
 * DoStatChangeMod — stage fraction, applied to the running damage.
 */
function stageFraction(stage: number): [number, number] {
	if (stage > 0) return [2 + stage, 2];
	if (stage < 0) return [2, 2 - stage];
	return [2, 2];
}

/**
 * BattleCommand_damagecalc (effect_commands.asm:4275) — the Polished damage formula, the whole
 * pipeline from the raw stats down to the final rolled damage. Returns false if the target is
 * immune, like the gen 9 getDamage it replaces.
 */
export function getPolishedDamage(
	actions: BattleActions,
	source: Pokemon, target: Pokemon, moveInput: string | number | ActiveMove,
	suppressMessages = false
): number | undefined | null | false {
	const battle = actions.battle;
	const dex = actions.dex;

	let move: ActiveMove;
	if (typeof moveInput === 'string') {
		move = dex.getActiveMove(moveInput);
	} else if (typeof moveInput === 'number') {
		const basePower = moveInput;
		move = new dex.Move({
			basePower, type: '???', category: 'Physical', willCrit: false,
		}) as ActiveMove;
		move.hit = 0;
	} else {
		move = moveInput;
	}

	if (!target.runImmunity(move, !suppressMessages)) return false;

	if (move.ohko) return target.maxhp;
	if (move.damageCallback) return move.damageCallback.call(battle, source, target);
	if (move.damage === 'level') return source.level;
	else if (move.damage) return move.damage;

	const category = battle.getCategory(move);

	// d = move power (BATTLE_VARS_MOVE_POWER). Polished applies every BasePower modifier to the
	// running damage instead, so the BasePower event is deliberately not run.
	let basePower: number | false | null = move.basePower;
	if (move.basePowerCallback) {
		basePower = move.basePowerCallback.call(battle, source, target, move);
	}
	if (!basePower) return basePower === 0 ? undefined : basePower;
	basePower = battle.clampIntRange(basePower, 1);

	// BattleCommand_critical
	let critRatio = battle.runEvent('ModifyCritRatio', source, target, move, move.critRatio || 0);
	critRatio = battle.clampIntRange(critRatio, 0, 4);
	const critMult = [0, 24, 8, 2, 1];
	const moveHit = target.getMoveHitData(move);
	moveHit.crit = move.willCrit || false;
	if (move.willCrit === undefined) {
		if (critRatio) moveHit.crit = battle.randomChance(1, critMult[critRatio]);
	}
	if (moveHit.crit) moveHit.crit = battle.runEvent('CriticalHit', target, null, move);

	// --- Step 1: stats, before stat stages (BattleCommand_damagestats) -----------------
	const level = source.level;
	const attacker = move.overrideOffensivePokemon === 'target' ? target : source;
	const defender = move.overrideDefensivePokemon === 'source' ? source : target;
	const isPhysical = category === 'Physical';
	const attackStat: StatIDExceptHP = move.overrideOffensiveStat || (isPhysical ? 'atk' : 'spa');
	const defenseStat: StatIDExceptHP = move.overrideDefensiveStat || (isPhysical ? 'def' : 'spd');
	const usesPhysicalDefense = defenseStat === 'def';
	const externalUser = move.id === 'futuresight' || move.id === 'doomdesire';

	const atkAbility = attackerAbility(attacker, externalUser);
	const defAbility = defenderAbility(actions, defender);
	const weather = effectiveWeather(actions, attacker, defender);
	const attackerItem = externalUser ? '' : attacker.item;
	const defenderItem = defender.item;

	let attack = attacker.getStat(attackStat, true, true);
	let defense = defender.getStat(defenseStat, true, true);

	// HailDefenseBoost / SandstormSpDefBoost
	if (usesPhysicalDefense) {
		if (weather === 'hail' && defender.hasType('Ice')) defense = boostDefense(defense);
	} else if (weather === 'sandstorm' && defender.hasType('Rock')) {
		defense = boostDefense(defense);
	}
	// DittoMetalPowder (non-faithful: uses the true species, so it works while transformed)
	if (usesPhysicalDefense && defenderItem === 'metalpowder' && defender.baseSpecies.id === 'ditto') {
		defense = boostDefense(defense);
	}
	// UnevolvedEviolite
	if (defenderItem === 'eviolite' && defender.baseSpecies.evos.length) {
		defense = boostDefense(defense);
	}
	// Reflect / Light Screen, skipped on crits, Infiltrator and Brick Break
	const screen = isPhysical ? 'reflect' : 'lightscreen';
	if (!moveHit.crit && move.id !== 'brickbreak' && atkAbility !== 'infiltrator' &&
		defender.side.getSideCondition(screen)) {
		defense *= 2;
	}
	// Thick Club / Light Ball
	if (isPhysical) {
		if (attackerItem === 'thickclub' && (attacker.baseSpecies.id === 'cubone' || attacker.baseSpecies.id === 'marowak')) {
			attack *= 2;
		} else if (attackerItem === 'lightball' && attacker.baseSpecies.id === 'pikachu') {
			attack *= 2;
		}
	} else if (attackerItem === 'lightball' && attacker.baseSpecies.id === 'pikachu') {
		attack *= 2;
	}

	// TruncateHL_BC
	const [atk8, def8raw] = truncateStats(attack, defense);
	const def8 = def8raw || 1;

	// --- Step 2: DamagePass1 + DamagePass2 ---------------------------------------------
	let acc = Math.floor(2 * level / 5) + 2;
	acc = (acc * basePower) & MASK24;
	acc = (acc * atk8) & MASK24;

	// --- Step 3: stat stages, applied to the running damage -----------------------------
	if (!externalUser) {
		// ApplyAttackBoosts
		if (defAbility !== 'unaware') {
			let stage = battle.clampIntRange(attacker.boosts[attackStat], -6, 6);
			if (stage < 0 && moveHit.crit) stage = 0;
			if (stage) {
				const [x, y] = stageFraction(stage);
				acc = mulDiv(acc, x, y);
			}
		}
		// ApplyDefenseBoosts — the defender's stage is applied inverted
		if (atkAbility !== 'unaware') {
			let stage = battle.clampIntRange(defender.boosts[defenseStat], -6, 6);
			if (stage > 0 && moveHit.crit) stage = 0;
			if (stage) {
				const [x, y] = stageFraction(-stage);
				acc = mulDiv(acc, x, y);
			}
		}
	}

	// --- Step 4: ability pass 1 (ApplyDamageAbilities), burn, crit, items -----------------
	// Only one ability can be active per Pokemon, so the jump table order does not matter.
	switch (atkAbility) {
	case 'technician':
		if (basePower <= 60) acc = mulDiv(acc, 3, 2);
		break;
	case 'hugepower':
		if (isPhysical) acc = mulDiv(acc, 2, 1);
		break;
	case 'hustle':
	case 'gorillatactics':
		if (isPhysical) acc = mulDiv(acc, 3, 2);
		break;
	case 'overgrow':
	case 'blaze':
	case 'torrent':
	case 'swarm': {
		const pinchTypes: { [k: string]: string } = {
			overgrow: 'Grass', blaze: 'Fire', torrent: 'Water', swarm: 'Bug',
		};
		if (move.type === pinchTypes[atkAbility] && attacker.hp * 3 <= attacker.maxhp) {
			acc = mulDiv(acc, 3, 2);
		}
		break;
	}
	case 'rivalry':
		if (attacker.gender && defender.gender) {
			acc = mulDiv(acc, attacker.gender === defender.gender ? 5 : 3, 4);
		}
		break;
	case 'sheerforce':
		if (move.hasSheerForce || move.hasSheerForceBoost) acc = mulDiv(acc, 13, 10);
		break;
	case 'analytic': {
		let wentSecond = true;
		for (const active of battle.getAllActive()) {
			if (active === attacker) continue;
			if (battle.queue.willMove(active)) {
				wentSecond = false;
				break;
			}
		}
		if (wentSecond) acc = mulDiv(acc, 13, 10);
		break;
	}
	case 'solarpower':
		if (!isPhysical && weather === 'sunnyday') acc = mulDiv(acc, 3, 2);
		break;
	case 'ironfist':
		if (PUNCHING_MOVES.has(move.id)) acc = mulDiv(acc, 6, 5);
		break;
	case 'toughclaws':
		if (isContactMove(move, attacker)) acc = mulDiv(acc, 13, 10);
		break;
	case 'megalauncher':
		if (LAUNCHER_MOVES.has(move.id)) acc = mulDiv(acc, 3, 2);
		break;
	case 'sandforce':
		if (weather === 'sandstorm' && ['Ground', 'Rock', 'Steel'].includes(move.type)) {
			acc = mulDiv(acc, 13, 10);
		}
		break;
	case 'reckless':
		if (move.id !== 'struggle' && (move.recoil || move.hasCrashDamage)) acc = mulDiv(acc, 6, 5);
		break;
	case 'guts':
		if (isPhysical && attacker.status) acc = mulDiv(acc, 3, 2);
		break;
	case 'pixilate':
	case 'galvanize': {
		const ateType = atkAbility === 'pixilate' ? 'Fairy' : 'Electric';
		if (move.type === ateType && dex.moves.get(move.id).type === 'Normal') acc = mulDiv(acc, 6, 5);
		break;
	}
	case 'steelyspirit':
		if (move.type === 'Steel') acc = mulDiv(acc, 3, 2);
		break;
	case 'sharpness':
		if (SLICING_MOVES.has(move.id)) acc = mulDiv(acc, 3, 2);
		break;
	}

	switch (defAbility) {
	case 'multiscale':
		if (defender.hp >= defender.maxhp) acc = mulDiv(acc, 1, 2);
		break;
	case 'marvelscale':
		if (usesPhysicalDefense && defender.status) acc = mulDiv(acc, 2, 3);
		break;
	case 'thickfat':
		if (move.type === 'Fire' || move.type === 'Ice') acc = mulDiv(acc, 1, 2);
		break;
	case 'dryskin':
		if (move.type === 'Fire') acc = mulDiv(acc, 5, 4);
		break;
	case 'furcoat':
		if (usesPhysicalDefense) acc = mulDiv(acc, 1, 2);
		break;
	case 'fluffy':
		if (move.type === 'Fire') acc = mulDiv(acc, 2, 1);
		if (isContactMove(move, attacker)) acc = mulDiv(acc, 1, 2);
		break;
	}

	// Burn: physical moves only, skipped by Guts and Facade
	if (attacker.status === 'brn' && isPhysical && move.id !== 'facade' && atkAbility !== 'guts') {
		acc = mulDiv(acc, 1, 2);
	}
	// Flash Fire
	if (attacker.volatiles['flashfire'] && move.type === 'Fire') acc = mulDiv(acc, 3, 2);
	// Critical hit
	if (moveHit.crit) {
		if (atkAbility === 'sniper') {
			acc = mulDiv(acc, 9, 4);
		} else {
			acc = mulDiv(acc, 3, 2);
		}
	}

	// Attacker's item
	if (attackerItem === 'lifeorb') {
		acc = mulDiv(acc, 13, 10);
	} else if (attackerItem === 'choiceband' && isPhysical) {
		acc = mulDiv(acc, 3, 2);
	} else if (attackerItem === 'choicespecs' && !isPhysical) {
		acc = mulDiv(acc, 3, 2);
	} else if (attackerItem === 'muscleband' && isPhysical) {
		acc = mulDiv(acc, 11, 10);
	} else if (attackerItem === 'wiseglasses' && !isPhysical) {
		acc = mulDiv(acc, 11, 10);
	} else if (attackerItem === 'punchingglove' && PUNCHING_MOVES.has(move.id)) {
		acc = mulDiv(acc, 11, 10);
	} else if (attackerItem === 'metronome') {
		const count = attacker.volatiles['metronome']?.numConsecutive || 0;
		acc = mulDiv(acc, 5 + Math.min(count, 5), 5);
	} else if (TYPE_BOOST_ITEMS[attackerItem] === move.type) {
		acc = mulDiv(acc, 6, 5);
	}
	// Defender's item: Assault Vest (special moves only, not Psystrike)
	if (defenderItem === 'assaultvest' && !isPhysical && defenseStat === 'spd') {
		acc = mulDiv(acc, 2, 3);
	}

	// --- Step 5: DamagePass3 + DamagePass4 ---------------------------------------------
	acc = Math.floor(acc / def8);
	acc = Math.floor(acc / 50);
	if (acc >= 0x10000) {
		// hQuotient + 0 was non-zero: wCurDamage is set to $ff** without adding 2
		acc = 0xFF00;
	} else if ((acc & MASK16) >> 8 === 0xFF) {
		acc &= MASK16;
	} else {
		acc = Math.min((acc & MASK16) + 2, MASK16);
	}

	// --- Step 6: type effectiveness, STAB and weather as one x16 byte ------------------
	if (move.id !== 'struggle') {
		const typeMod = battle.clampIntRange(target.runEffectiveness(move), -6, 6);
		moveHit.typeMod = typeMod;
		if (typeMod > 0 && !suppressMessages) battle.add('-supereffective', target);
		if (typeMod < 0 && !suppressMessages) battle.add('-resisted', target);

		// wTypeModifier
		let typeModifierByte = 16;
		if (typeMod > 0) typeModifierByte = 16 << typeMod;
		else if (typeMod < 0) typeModifierByte = 16 >> (-typeMod);

		// wTypeMatchup: STAB, then DoWeatherModifiers
		let typeByte = typeModifierByte;
		if (move.type !== '???' && (
			move.forceSTAB || attacker.hasType(move.type) ||
			attacker.getTypes(false, true).includes(move.type)
		)) {
			if (atkAbility === 'adaptability') {
				typeByte *= 2;
			} else {
				typeByte += Math.floor(typeByte / 2);
			}
		}
		if (weather === 'sunnyday' && move.type === 'Fire') typeByte += Math.floor(typeByte / 2);
		if (weather === 'sunnyday' && move.type === 'Water') typeByte = Math.floor(typeByte / 2);
		if (weather === 'raindance' && move.type === 'Water') typeByte += Math.floor(typeByte / 2);
		if (weather === 'raindance' && move.type === 'Fire') typeByte = Math.floor(typeByte / 2);

		let scaled = (acc * typeByte) & MASK24;
		// Still at the x16 scale: Parental Bond, Tinted Lens, Filter / Solid Rock, Expert Belt
		if (move.multihitType === 'parentalbond' && move.hit > 1) scaled = mulDiv(scaled, 1, 4);
		if (atkAbility === 'tintedlens' && typeModifierByte < 16) scaled = mulDiv(scaled, 2, 1);
		if ((defAbility === 'filter' || defAbility === 'solidrock') && typeModifierByte > 16) {
			scaled = mulDiv(scaled, 3, 4);
		}
		if (attackerItem === 'expertbelt' && typeModifierByte > 16) scaled = mulDiv(scaled, 6, 5);

		acc = Math.floor(scaled / 16);
		if (acc > MASK16) {
			acc = MASK16;
		} else if (acc === 0) {
			acc = 1;
		}
	}
	if (moveHit.crit && !suppressMessages) battle.add('-crit', target);

	// BattleCommand_conditionalboost (EFFECT_CONDITIONAL_BOOST: Facade, Hex, Venoshock,
	// Acrobatics, Avalanche) runs before the damage roll.
	switch (move.id) {
	case 'facade':
		if (['brn', 'psn', 'tox', 'par'].includes(attacker.status)) acc = doubleDamage(acc);
		break;
	case 'hex':
		if (target.status) acc = doubleDamage(acc);
		break;
	case 'venoshock':
		if (target.status === 'psn' || target.status === 'tox') acc = doubleDamage(acc);
		break;
	case 'acrobatics':
		if (!attacker.item) acc = doubleDamage(acc);
		break;
	case 'avalanche':
		if (attacker.attackedBy.some(hit => hit.source === target && hit.damage > 0 && hit.thisTurn)) {
			acc = doubleDamage(acc);
		}
		break;
	}

	// --- Step 7: damage roll (BattleCommand_damagevariation) ---------------------------
	if (acc >= 2) acc = battle.randomizer(acc);

	// Damage doubles that run after the roll
	switch (move.id) {
	case 'knockoff':
		if (canLoseItem(target)) acc = Math.min(acc + Math.floor(acc / 2), MASK16);
		break;
	case 'pursuit':
		if (target.beingCalledBack || target.switchFlag) acc = doubleDamage(acc);
		break;
	case 'bodyslam':
	case 'stomp':
		if (target.volatiles['minimize']) acc = doubleDamage(acc);
		break;
	case 'gust':
		if (target.volatiles['fly'] || target.volatiles['bounce'] || target.volatiles['skydrop']) {
			acc = doubleDamage(acc);
		}
		break;
	case 'earthquake':
	case 'magnitude':
		if (target.volatiles['dig']) acc = doubleDamage(acc);
		break;
	}

	return acc;
}

/**
 * HitSelfInConfusion / ConfusedDamageCalc (effect_commands.asm:4157, 4259).
 * Confusion damage uses a fixed 40 power, the user's own attack and defense with stat stages
 * applied to the running damage, and no abilities, items or burn. Then the damage roll.
 */
export function getPolishedConfusionDamage(actions: BattleActions, pokemon: Pokemon, basePower: number) {
	const battle = actions.battle;
	const [atk8, def8raw] = truncateStats(
		pokemon.getStat('atk', true, true),
		pokemon.getStat('def', true, true)
	);
	const def8 = def8raw || 1;

	let acc = Math.floor(2 * pokemon.level / 5) + 2;
	acc = (acc * basePower) & MASK24;
	acc = (acc * atk8) & MASK24;
	// ApplyStatBoostDamage / ApplyDefStatBoostDamage (confusion damage never crits)
	const atkStage = battle.clampIntRange(pokemon.boosts['atk'], -6, 6);
	if (atkStage) {
		const [x, y] = stageFraction(atkStage);
		acc = mulDiv(acc, x, y);
	}
	const defStage = battle.clampIntRange(pokemon.boosts['def'], -6, 6);
	if (defStage) {
		const [x, y] = stageFraction(-defStage);
		acc = mulDiv(acc, x, y);
	}

	acc = Math.floor(acc / def8);
	acc = Math.floor(acc / 50);
	if (acc >= 0x10000) {
		acc = 0xFF00;
	} else if ((acc & MASK16) >> 8 === 0xFF) {
		acc &= MASK16;
	} else {
		acc = Math.min((acc & MASK16) + 2, MASK16);
	}
	if (!acc) acc = 1;
	if (acc >= 2) acc = battle.randomizer(acc);
	return acc;
}
