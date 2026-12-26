import type { RequestState } from '../../../sim/battle';
import { toID } from '../../../sim/dex';
import type { Pokemon } from '../../../sim/pokemon';
import type { ChoiceRequest, ConversionMoveData, ConversionRequest, Side } from '../../../sim/side';
import { getPolishedConfusionDamage, getPolishedDamage } from './damage';
import { canHaveHiddenPowerType, POLISHED_HP_TYPES, polishedHiddenPower } from './hiddenpower';
import { polishedStat } from './stats';

type ConversionBattle = Battle & { pendingConversion?: Pokemon | null };

function pendingConversionPokemon(battle: Battle): Pokemon | null {
	return (battle as ConversionBattle).pendingConversion || null;
}

function clearPendingConversion(battle: Battle) {
	(battle as ConversionBattle).pendingConversion = null;
}

/** Moves the user of Conversion can choose to change into (everything except Conversion). */
export function getConversionMoves(pokemon: Pokemon): ConversionMoveData[] {
	const moves: ConversionMoveData[] = [];
	for (const slot of pokemon.moveSlots) {
		if (slot.id === 'conversion') continue;
		const move = pokemon.battle.dex.moves.get(slot.id);
		if (!move.exists) continue;
		let type: string = move.type;
		let name = slot.move;
		if (slot.id === 'hiddenpower' && pokemon.hpType) {
			type = pokemon.hpType;
			name = `Hidden Power ${pokemon.hpType}`;
		}
		moves.push({ name, id: slot.id, type, pp: slot.pp, maxpp: slot.maxpp });
	}
	return moves;
}

function chooseConversionMove(side: Side, moveText?: string | number) {
	const battle = side.battle;
	const pokemon = pendingConversionPokemon(battle);
	if (!pokemon || pokemon.side !== side) {
		return side.emitChoiceError(`Can't convert: There is no pending Conversion`);
	}
	const moves = getConversionMoves(pokemon);
	if (!moves.length) {
		return side.emitChoiceError(`Can't convert: ${pokemon.name} has no other moves`);
	}

	let moveIndex = 0;
	if (moveText) {
		if (typeof moveText === 'number' || /^[0-9]+$/.test(moveText)) {
			moveIndex = Number(moveText) - 1;
			if (moveIndex < 0 || moveIndex >= moves.length) {
				return side.emitChoiceError(`Can't convert: Your ${pokemon.name} doesn't have a move ${moveIndex + 1}`);
			}
		} else {
			const moveid = toID(moveText);
			moveIndex = moves.findIndex(move => move.id === moveid);
			if (moveIndex < 0) {
				return side.emitChoiceError(`Can't convert: Your ${pokemon.name} doesn't have a move matching ${moveid}`);
			}
		}
	}

	const move = moves[moveIndex];
	if (move.disabled) {
		return side.emitChoiceError(`Can't convert: ${pokemon.name}'s ${move.name} is disabled`);
	}
	side.choice.actions.push({
		choice: 'conversion',
		pokemon,
		moveid: move.id,
	});
	return true;
}

function applyConversion(battle: Battle, action: AnyObject) {
	const pokemon = action.pokemon as Pokemon | undefined;
	clearPendingConversion(battle);
	if (!pokemon || !pokemon.isActive || pokemon.fainted || !pokemon.hp || battle.ended) return;
	const chosen = getConversionMoves(pokemon).find(move => move.id === action.moveid);
	if (!chosen) return;
	const type = chosen.type;
	if (!type || type === '???' || type === 'Stellar') return;
	if (pokemon.hasType(type) || !pokemon.setType(type)) return;
	battle.add('-start', pokemon, 'typechange', type);
}

export const Scripts: ModdedBattleScriptsData = {
	inherit: 'gen9',
	teambuilderConfig: {
		graphicsGen: 2,
		maxIV: 15,
		hiddenPowerDVs: true,
		disableTeraTypes: true,
		excludeStandardItems: true,
		excludeStandardDex: true,
		excludeStandardMoves: true,
	},

	actions: {
		inherit: true,
		// Polished Crystal's integer damage formula; see ./damage.ts
		getDamage(source, target, move, suppressMessages = false) {
			return getPolishedDamage(this, source, target, move, suppressMessages);
		},
		getConfusionDamage(pokemon, basePower) {
			return getPolishedConfusionDamage(this, pokemon, basePower);
		},
	},

	// Polished Crystal's stat formula; see ./stats.ts
	statModify(baseStats, set, statName) {
		return polishedStat(baseStats, set, statName, this.dex.natures.get(set.nature), this.dex.maxIV);
	},

	// Polished Crystal's Hidden Power type comes from the DVs, and Hyper Training lets a DV
	// sit at 15 without changing it; see ./hiddenpower.ts
	hiddenPower: {
		types: POLISHED_HP_TYPES,
		fromIVs(ivs) {
			return polishedHiddenPower(ivs);
		},
		achievable(hpType, ivs) {
			return canHaveHiddenPowerType(hpType, ivs, this.maxIV);
		},
	},

	getRequests(type: RequestState) {
		if (type !== 'conversion') {
			return (Object.getPrototypeOf(this) as Battle).getRequests.call(this, type);
		}
		const requests: ChoiceRequest[] = Array(this.sides.length).fill(null);
		const pokemon = pendingConversionPokemon(this);
		if (pokemon) {
			const side = pokemon.side;
			const request: ConversionRequest = {
				conversion: {
					index: side.pokemon.indexOf(pokemon),
					moves: getConversionMoves(pokemon),
				},
				side: side.getRequestData(),
			};
			if (side.allySide) {
				request.ally = side.allySide.getRequestData(true);
			}
			requests[side.n] = request;
		}

		const multipleRequestsExist = requests.filter(Boolean).length >= 2;
		for (let i = 0; i < this.sides.length; i++) {
			if (requests[i]) {
				if (!this.supportCancel || !multipleRequestsExist) requests[i].noCancel = true;
			} else {
				requests[i] = { wait: true, side: this.sides[i].getRequestData() };
			}
		}
		return requests;
	},

	runAction(action: Action) {
		if ((action as AnyObject).choice === 'conversion') {
			applyConversion(this, action as AnyObject);
			return;
		}
		(Object.getPrototypeOf(this) as Battle).runAction.call(this, action);
		if (this.ended || this.requestState) return;

		const pokemon = pendingConversionPokemon(this);
		if (!pokemon) return;
		if (!pokemon.isActive || pokemon.fainted || !pokemon.hp || !getConversionMoves(pokemon).length) {
			clearPendingConversion(this);
			return;
		}
		this.makeRequest('conversion');
	},

	side: {
		choose(input: string) {
			if (this.requestState === 'conversion' && input.trim().startsWith('conversion ')) {
				// Used when replaying an input log
				if (this.choice.cantUndo) {
					return this.emitChoiceError(`Can't undo: A trapping/disabling effect would cause undo to leak information`);
				}
				this.clearChoice();
				return this.chooseMove(input.trim().slice('conversion '.length), 0, '');
			}
			return (Object.getPrototypeOf(this) as Side).choose.call(this, input);
		},

		chooseMove(
			moveText?: string | number,
			targetLoc?: number,
			event?: 'mega' | 'megax' | 'megay' | 'zmove' | 'ultra' | 'dynamax' | 'terastallize' | ''
		) {
			if (this.requestState === 'conversion') {
				return chooseConversionMove(this, moveText);
			}
			return (Object.getPrototypeOf(this) as Side).chooseMove.call(this, moveText, targetLoc, event);
		},

		getChoice() {
			const action = this.choice.actions.length === 1 ? this.choice.actions[0] : null;
			if (action?.choice === 'conversion') {
				return `conversion ${(action as AnyObject).moveid}`;
			}
			return (Object.getPrototypeOf(this) as Side).getChoice.call(this);
		},
	},
};
