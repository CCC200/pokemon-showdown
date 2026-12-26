export const Items: {[k: string]: ModdedItemData} = {
    // New items
    armorsuit: {
        name: "Armor Suit",
        shortDesc: "If held by a Mewtwo, transforms into Mewtwo-Armored.",
        itemUser: ["Mewtwo-Armored"],
    },
    // Updated items
    berserkgene: {
        inherit: true,
        shortDesc: "On switch-in, raises holder's Attack by 2 and confuses it. Single use.",
        // Activate during the switch-in event instead of on Update, so opposing
        // Mirror Herb / Opportunist can copy the boost immediately.
        onUpdate: undefined,
        onStart(pokemon) {
            if (pokemon.useItem()) {
                pokemon.addVolatile('confusion');
            }
        },
    },
    pinkbow: {
        inherit: true,
        shortDesc: "Holder's Normal-type attacks have 1.1x power.",
    },
    metalpowder: {
        inherit: true,
        shortDesc: "If held by a Ditto, its Defense is doubled, even while Transformed.",
        onModifyDef(def, pokemon) {
			if (pokemon.species.name === 'Ditto') {
				return this.chainModify(2);
			}
		},
    },
    icyrock: {
        inherit: true,
        shortDesc: "Holder's use of Hail lasts 8 turns instead of 5.",
    },
    // Existing items
    quickpowder: {
        inherit: true,
    },
    cheriberry: {
        inherit: true,
    },
    chestoberry: {
        inherit: true,
    },
    pechaberry: {
        inherit: true,
    },
    rawstberry: {
        inherit: true,
    },
    aspearberry: {
        inherit: true,
    },
    leppaberry: {
        inherit: true,
    },
    oranberry: {
        inherit: true,
    },
    persimberry: {
        inherit: true,
    },
    lumberry: {
        inherit: true,
    },
    sitrusberry: {
        inherit: true,
    },
    figyberry: {
        inherit: true,
    },
    pomegberry: {
        inherit: true,
    },
    kelpsyberry: {
        inherit: true,
    },
    qualotberry: {
        inherit: true,
    },
    hondewberry: {
        inherit: true,
    },
    grepaberry: {
        inherit: true,
    },
    tamatoberry: {
        inherit: true,
    },
    liechiberry: {
        inherit: true,
    },
    ganlonberry: {
        inherit: true,
    },
    salacberry: {
        inherit: true,
    },
    petayaberry: {
        inherit: true,
    },
    apicotberry: {
        inherit: true,
    },
    lansatberry: {
        inherit: true,
    },
    starfberry: {
        inherit: true,
    },
    enigmaberry: {
        inherit: true,
    },
    custapberry: {
        inherit: true,
    },
    jabocaberry: {
        inherit: true,
    },
    rowapberry: {
        inherit: true,
    },
    keeberry: {
        inherit: true,
    },
    marangaberry: {
        inherit: true,
    },
    berryjuice: {
        inherit: true,
    },
    silkscarf: {
        inherit: true,
    },
    blackbelt: {
        inherit: true,
    },
    sharpbeak: {
        inherit: true,
    },
    poisonbarb: {
        inherit: true,
    },
    softsand: {
        inherit: true,
    },
    hardstone: {
        inherit: true,
    },
    silverpowder: {
        inherit: true,
    },
    spelltag: {
        inherit: true,
    },
    metalcoat: {
        inherit: true,
    },
    charcoal: {
        inherit: true,
    },
    mysticwater: {
        inherit: true,
    },
    miracleseed: {
        inherit: true,
    },
    magnet: {
        inherit: true,
    },
    twistedspoon: {
        inherit: true,
    },
    nevermeltice: {
        inherit: true,
    },
    dragonfang: {
        inherit: true,
    },
    blackglasses: {
        inherit: true,
    },
    brightpowder: {
        inherit: true,
    },
    quickclaw: {
        inherit: true,
    },
    kingsrock: {
        inherit: true,
    },
    focusband: {
        inherit: true,
    },
    leftovers: {
        inherit: true,
    },
    shellbell: {
        inherit: true,
    },
    muscleband: {
        inherit: true,
    },
    wiseglasses: {
        inherit: true,
    },
    expertbelt: {
        inherit: true,
    },
    lightclay: {
        inherit: true,
    },
    lifeorb: {
        inherit: true,
    },
    focussash: {
        inherit: true,
    },
    metronome: {
        inherit: true,
    },
    ironball: {
        inherit: true,
    },
    laggingtail: {
        inherit: true,
    },
    destinyknot: {
        inherit: true,
    },
    gripclaw: {
        inherit: true,
    },
    shedshell: {
        inherit: true,
    },
    bigroot: {
        inherit: true,
    },
    eviolite: {
        inherit: true,
    },
    rockyhelmet: {
        inherit: true,
    },
    airballoon: {
        inherit: true,
    },
    redcard: {
        inherit: true,
    },
    bindingband: {
        inherit: true,
    },
    ejectbutton: {
        inherit: true,
    },
    weaknesspolicy: {
        inherit: true,
    },
    assaultvest: {
        inherit: true,
    },
    safetygoggles: {
        inherit: true,
    },
    protectivepads: {
        inherit: true,
    },
    throatspray: {
        inherit: true,
    },
    ejectpack: {
        inherit: true,
    },
    heavydutyboots: {
        inherit: true,
    },
    blunderpolicy: {
        inherit: true,
    },
    roomservice: {
        inherit: true,
    },
    clearamulet: {
        inherit: true,
    },
    mirrorherb: {
        inherit: true,
    },
    punchingglove: {
        inherit: true,
    },
    covertcloak: {
        inherit: true,
    },
    loadeddice: {
        inherit: true,
    },
    lightball: {
        inherit: true,
    },
    leek: {
        inherit: true,
    },
    thickclub: {
        inherit: true,
    },
    luckypunch: {
        inherit: true,
    },
    scopelens: {
        inherit: true,
    },
    widelens: {
        inherit: true,
    },
    zoomlens: {
        inherit: true,
    },
    mentalherb: {
        inherit: true,
    },
    powerherb: {
        inherit: true,
    },
    whiteherb: {
        inherit: true,
    },
    damprock: {
        inherit: true,
    },
    heatrock: {
        inherit: true,
    },
    smoothrock: {
        inherit: true,
    },
    choiceband: {
        inherit: true,
    },
    choicescarf: {
        inherit: true,
    },
    choicespecs: {
        inherit: true,
    },
    flameorb: {
        inherit: true,
    },
    toxicorb: {
        inherit: true,
    },
    blacksludge: {
        inherit: true,
    },
    machobrace: {
        inherit: true,
    },
    powerweight: {
        inherit: true,
    },
    powerbracer: {
        inherit: true,
    },
    powerbelt: {
        inherit: true,
    },
    powerlens: {
        inherit: true,
    },
    powerband: {
        inherit: true,
    },
    poweranklet: {
        inherit: true,
    },
    dragonscale: {
        inherit: true,
    },
    upgrade: {
        inherit: true,
    },
    dubiousdisc: {
        inherit: true,
    },
    protector: {
        inherit: true,
    },
    electirizer: {
        inherit: true,
    },
    magmarizer: {
        inherit: true,
    },
    razorfang: {
        inherit: true,
    },
    razorclaw: {
        inherit: true,
    },
    ovalstone: {
        inherit: true,
    },
    bignugget: {
        inherit: true,
    },
};
