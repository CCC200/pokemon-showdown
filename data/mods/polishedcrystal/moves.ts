import type { Pokemon } from '../../../sim/pokemon';
import { getConversionMoves } from './scripts';

export const Moves: {[k: string]: ModdedMoveData} = {
	// New moves
	hiddenpowerfairy: {
		num: 237,
		accuracy: 100,
		basePower: 70,
		category: "Special",
		realMove: "Hidden Power",
		isNonstandard: "Past",
		name: "Hidden Power Fairy",
		pp: 15,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		target: "normal",
		type: "Fairy",
		contestType: "Clever",
	},
	// Updated moves
	acrobatics: {
		inherit: true,
		// Polished doubles the final damage instead of the base power; see ./damage.ts
		basePowerCallback: undefined,
	},
	avalanche: {
		inherit: true,
		// Polished doubles the final damage instead of the base power; see ./damage.ts
		basePowerCallback: undefined,
	},
	facade: {
		inherit: true,
		// Polished doubles the final damage instead of the base power; see ./damage.ts
		onBasePower: undefined,
	},
	hex: {
		inherit: true,
		// Polished doubles the final damage instead of the base power; see ./damage.ts
		basePowerCallback: undefined,
	},
	knockoff: {
		inherit: true,
		// Polished multiplies the final damage by 1.5 after the damage roll; see ./damage.ts
		onBasePower: undefined,
	},
	pursuit: {
		inherit: true,
		// Polished doubles the final damage after the damage roll; see ./damage.ts
		basePowerCallback: undefined,
	},
	venoshock: {
		inherit: true,
		// Polished doubles the final damage instead of the base power; see ./damage.ts
		onBasePower: undefined,
	},
	blizzard: {
		inherit: true,
		desc: "Has a 10% chance to freeze the target. If the weather is Hail, this move does not check accuracy.",
		shortDesc: "10% chance to freeze foe(s). Can't miss in Hail.",
	},
	conversion: {
		inherit: true,
		desc: "Changes the user's type to the type of one of its other moves, chosen by the user.",
		shortDesc: "Changes the user's type to that of one of its other moves.",
		onTryHit(target?: Pokemon) {
			if (!target) return false;
			if (!getConversionMoves(target).length) return false;
			if (this.gen >= 5 && (target.species.num === 493 || target.species.num === 773)) return false;
			if (target.terastallized) return false;
		},
		onHit(target: Pokemon) {
			(this as Battle & { pendingConversion?: Pokemon | null }).pendingConversion = target;
		},
	},
	cut: {
		inherit: true,
		accuracy: 100,
		basePower: 60,
		type: "Steel",
	},
	fly: {
		inherit: true,
		accuracy: 100,
	},
	takedown: {
		inherit: true,
		accuracy: 100,
		pp: 15,
	},
	sing: {
		inherit: true,
		accuracy: 75,
	},
	supersonic: {
		inherit: true,
		accuracy: 65,
	},
	strength: {
		inherit: true,
		type: "Fighting",
	},
	firespin: {
		inherit: true,
		basePower: 40,
		accuracy: 90,
	},
	dig: {
		inherit: true,
		basePower: 90,
	},
	scald: {
		inherit: true,
		basePower: 70,
	},
	crabhammer: {
		inherit: true,
		accuracy: 95,
	},
	furyswipes: {
		inherit: true,
		basePower: 20,
		accuracy: 85,
	},
	octazooka: {
		inherit: true,
		basePower: 75,
		accuracy: 95,
	},
	painsplit: {
		inherit: true,
		type: "Ghost",
	},
	rapidspin: {
		inherit: true,
		pp: 20,
	},
	hiddenpower: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowerbug: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowerdark: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowerdragon: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowerelectric: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowerfighting: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowerfire: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowerflying: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowerghost: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowergrass: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowerground: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowerice: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowerpoison: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowerpsychic: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowerrock: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowersteel: {
		inherit: true,
		basePower: 70,
	},
	hiddenpowerwater: {
		inherit: true,
		basePower: 70,
	},
	whirlpool: {
		inherit: true,
		basePower: 40,
		accuracy: 90,
	},
	moonlight: {
		inherit: true,
		type: "Normal",
	},
	ironhead: {
		inherit: true,
		secondary: {
			chance: 20,
			volatileStatus: 'flinch',
		},
		desc: "Has a 20% chance to make the target flinch.",
		shortDesc: "20% chance to make the target flinch.",
	},
	irontail: {
		inherit: true,
		accuracy: 80,
	},
	counter: {
		inherit: true,
		accuracy: true,
	},
	honeclaws: {
		inherit: true,
		pp: 40,
	},
	growth: {
		inherit: true,
		type: "Grass",
	},
	mirrorcoat: {
		inherit: true,
		accuracy: true,
	},
	softboiled: {
		inherit: true,
		pp: 10,
	},
	metronome: {
		inherit: true,
		pp: 20,
	},
	moonblast: {
		inherit: true,
		secondary: {
			chance: 10,
			boosts: {
				spa: -1,
			},
		},
		desc: "Has a 10% chance to lower the target's Special Attack by 1 stage.",
		shortDesc: "10% chance to lower the target's Sp. Atk by 1.",
	},
	rockblast: {
		inherit: true,
		pp: 25,
	},
	xscissor: {
		inherit: true,
		critRatio: 2,
		desc: "Has a higher chance for a critical hit.",
		shortDesc: "High critical hit ratio.",
	},
	dragonclaw: {
		inherit: true,
		flags: { contact: 1, protect: 1, mirror: 1, metronome: 1, slicing: 1 },
	},
	metalclaw: {
		inherit: true,
		flags: { contact: 1, protect: 1, mirror: 1, metronome: 1, slicing: 1 },
	},
	shadowclaw: {
		inherit: true,
		flags: { contact: 1, protect: 1, mirror: 1, metronome: 1, slicing: 1 },
	},
	// IMPORTED MOVES
	// Available moves with no changes
	teleport: {
		inherit: true,
	},
	dynamicpunch: {
		inherit: true,
	},
	curse: {
		inherit: true,
	},
	calmmind: {
		inherit: true,
	},
	toxic: {
		inherit: true,
	},
	sunnyday: {
		inherit: true,
	},
	lightscreen: {
		inherit: true,
	},
	protect: {
		inherit: true,
	},
	raindance: {
		inherit: true,
	},
	safeguard: {
		inherit: true,
	},
	return: {
		inherit: true,
	},
	psychic: {
		inherit: true,
	},
	shadowball: {
		inherit: true,
	},
	doubleteam: {
		inherit: true,
	},
	reflect: {
		inherit: true,
	},
	substitute: {
		inherit: true,
	},
	rest: {
		inherit: true,
	},
	attract: {
		inherit: true,
	},
	thief: {
		inherit: true,
	},
	dazzlinggleam: {
		inherit: true,
	},
	energyball: {
		inherit: true,
	},
	drainpunch: {
		inherit: true,
	},
	flash: {
		inherit: true,
	},
	thunderwave: {
		inherit: true,
	},
	bodyslam: {
		inherit: true,
	},
	doubleedge: {
		inherit: true,
	},
	dreameater: {
		inherit: true,
	},
	endure: {
		inherit: true,
	},
	firepunch: {
		inherit: true,
	},
	headbutt: {
		inherit: true,
	},
	icepunch: {
		inherit: true,
	},
	seismictoss: {
		inherit: true,
	},
	skillswap: {
		inherit: true,
	},
	sleeptalk: {
		inherit: true,
	},
	swagger: {
		inherit: true,
	},
	thunderpunch: {
		inherit: true,
	},
	trick: {
		inherit: true,
	},
	trickroom: {
		inherit: true,
	},
	zapcannon: {
		inherit: true,
	},
	zenheadbutt: {
		inherit: true,
	},
	barrier: {
		inherit: true,
	},
	encore: {
		inherit: true,
	},
	dragonrage: {
		inherit: true,
	},
	dragonbreath: {
		inherit: true,
	},
	wingattack: {
		inherit: true,
	},
	bite: {
		inherit: true,
	},
	scaryface: {
		inherit: true,
	},
	roar: {
		inherit: true,
	},
	rockthrow: {
		inherit: true,
	},
	agility: {
		inherit: true,
	},
	ancientpower: {
		inherit: true,
	},
	crunch: {
		inherit: true,
	},
	bravebird: {
		inherit: true,
	},
	hyperbeam: {
		inherit: true,
	},
	rockslide: {
		inherit: true,
	},
	gigaimpact: {
		inherit: true,
	},
	bulldoze: {
		inherit: true,
	},
	earthquake: {
		inherit: true,
	},
	brickbreak: {
		inherit: true,
	},
	flamethrower: {
		inherit: true,
	},
	sandstorm: {
		inherit: true,
	},
	fireblast: {
		inherit: true,
	},
	swift: {
		inherit: true,
	},
	aerialace: {
		inherit: true,
	},
	steelwing: {
		inherit: true,
	},
	roost: {
		inherit: true,
	},
	dragonpulse: {
		inherit: true,
	},
	stoneedge: {
		inherit: true,
	},
	aquatail: {
		inherit: true,
	},
	earthpower: {
		inherit: true,
	},
	foresight: {
		inherit: true,
	},
	scratch: {
		inherit: true,
	},
	leer: {
		inherit: true,
	},
	mudslap: {
		inherit: true,
	},
	astonish: {
		inherit: true,
	},
	batonpass: {
		inherit: true,
	},
	screech: {
		inherit: true,
	},
	doubleslap: {
		inherit: true,
	},
	nastyplot: {
		inherit: true,
	},
	solarbeam: {
		inherit: true,
	},
	thunderbolt: {
		inherit: true,
	},
	thunder: {
		inherit: true,
	},
	waterpulse: {
		inherit: true,
	},
	uturn: {
		inherit: true,
	},
	defensecurl: {
		inherit: true,
	},
	seedbomb: {
		inherit: true,
	},
	triattack: {
		inherit: true,
	},
	confusion: {
		inherit: true,
	},
	disable: {
		inherit: true,
	},
	psybeam: {
		inherit: true,
	},
	nightshade: {
		inherit: true,
	},
	recover: {
		inherit: true,
	},
	confuseray: {
		inherit: true,
	},
	futuresight: {
		inherit: true,
	},
	focusblast: {
		inherit: true,
	},
	tackle: {
		inherit: true,
	},
	growl: {
		inherit: true,
	},
	thundershock: {
		inherit: true,
	},
	spark: {
		inherit: true,
	},
	healbell: {
		inherit: true,
	},
	powergem: {
		inherit: true,
	},
	outrage: {
		inherit: true,
	},
	flashcannon: {
		inherit: true,
	},
	wildcharge: {
		inherit: true,
	},
	voltswitch: {
		inherit: true,
	},
	rage: {
		inherit: true,
	},
	lowkick: {
		inherit: true,
	},
	focusenergy: {
		inherit: true,
	},
	karatechop: {
		inherit: true,
	},
	crosschop: {
		inherit: true,
	},
	reversal: {
		inherit: true,
	},
	feintattack: {
		inherit: true,
	},
	thrash: {
		inherit: true,
	},
	closecombat: {
		inherit: true,
	},
	gunkshot: {
		inherit: true,
	},
	bulkup: {
		inherit: true,
	},
	poisonjab: {
		inherit: true,
	},
	payday: {
		inherit: true,
	},
	nightslash: {
		inherit: true,
	},
	wrap: {
		inherit: true,
	},
	poisonsting: {
		inherit: true,
	},
	glare: {
		inherit: true,
	},
	acid: {
		inherit: true,
	},
	leechlife: {
		inherit: true,
	},
	haze: {
		inherit: true,
	},
	gigadrain: {
		inherit: true,
	},
	sludgebomb: {
		inherit: true,
	},
	darkpulse: {
		inherit: true,
	},
	flamecharge: {
		inherit: true,
	},
	extremespeed: {
		inherit: true,
	},
	willowisp: {
		inherit: true,
	},
	hypervoice: {
		inherit: true,
	},
	doublekick: {
		inherit: true,
	},
	flareblitz: {
		inherit: true,
	},
	dragondance: {
		inherit: true,
	},
	charm: {
		inherit: true,
	},
	bugbite: {
		inherit: true,
	},
	stringshot: {
		inherit: true,
	},
	absorb: {
		inherit: true,
	},
	suckerpunch: {
		inherit: true,
	},
	meanlook: {
		inherit: true,
	},
	pinmissile: {
		inherit: true,
	},
	swordsdance: {
		inherit: true,
	},
	megahorn: {
		inherit: true,
	},
	sonicboom: {
		inherit: true,
	},
	toxicspikes: {
		inherit: true,
	},
	gust: {
		inherit: true,
	},
	hypnosis: {
		inherit: true,
	},
	extrasensory: {
		inherit: true,
	},
	airslash: {
		inherit: true,
	},
	hurricane: {
		inherit: true,
	},
	aeroblast: {
		inherit: true,
	},
	icywind: {
		inherit: true,
	},
	iceshard: {
		inherit: true,
	},
	icebeam: {
		inherit: true,
	},
	hail: {
		inherit: true,
	},
	aquajet: {
		inherit: true,
	},
	rollout: {
		inherit: true,
	},
	bubblebeam: {
		inherit: true,
	},
	dizzypunch: {
		inherit: true,
	},
	playrough: {
		inherit: true,
	},
	hydropump: {
		inherit: true,
	},
	surf: {
		inherit: true,
	},
	waterfall: {
		inherit: true,
	},
	bellydrum: {
		inherit: true,
	},
	perishsong: {
		inherit: true,
	},
	amnesia: {
		inherit: true,
	},
	splash: {
		inherit: true,
	},
	watergun: {
		inherit: true,
	},
	razorleaf: {
		inherit: true,
	},
	poisonpowder: {
		inherit: true,
	},
	disarmingvoice: {
		inherit: true,
	},
	leechseed: {
		inherit: true,
	},
	vinewhip: {
		inherit: true,
	},
	falseswipe: {
		inherit: true,
	},
	megadrain: {
		inherit: true,
	},
	stunspore: {
		inherit: true,
	},
	petaldance: {
		inherit: true,
	},
	sleeppowder: {
		inherit: true,
	},
	sweetkiss: {
		inherit: true,
	},
	powerwhip: {
		inherit: true,
	},
	aurasphere: {
		inherit: true,
	},
	shellsmash: {
		inherit: true,
	},
	gyroball: {
		inherit: true,
	},
	milkdrink: {
		inherit: true,
	},
	minimize: {
		inherit: true,
	},
	explosion: {
		inherit: true,
	},
	bugbuzz: {
		inherit: true,
	},
	ember: {
		inherit: true,
	},
	smokescreen: {
		inherit: true,
	},
	slash: {
		inherit: true,
	},
	drainingkiss: {
		inherit: true,
	},
	aurorabeam: {
		inherit: true,
	},
	spikes: {
		inherit: true,
	},
	iciclespear: {
		inherit: true,
	},
	iciclecrash: {
		inherit: true,
	},
	superfang: {
		inherit: true,
	},
	quickattack: {
		inherit: true,
	},
	bonemerang: {
		inherit: true,
	},
	magnitude: {
		inherit: true,
	},
	peck: {
		inherit: true,
	},
	drillpeck: {
		inherit: true,
	},
	destinybond: {
		inherit: true,
	},
	lick: {
		inherit: true,
	},
	transform: {
		inherit: true,
	},
	hornattack: {
		inherit: true,
	},
	stomp: {
		inherit: true,
	},
	sacredfire: {
		inherit: true,
	},
	machpunch: {
		inherit: true,
	},
	bulletpunch: {
		inherit: true,
	},
	psystrike: {
		inherit: true,
	},
	sketch: {
		inherit: true,
	},
	spore: {
		inherit: true,
	},
	hyperfang: {
		inherit: true,
	},
	highjumpkick: {
		inherit: true,
	},
};
