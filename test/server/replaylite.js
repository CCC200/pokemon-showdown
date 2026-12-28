'use strict';

const assert = require('assert').strict;
const http = require('http');

const { ReplayLite } = require('../../dist/server/replaylite');
const { getServerReplayId } = require('../../dist/server/replays');
const { makeUser } = require('../users-utils');

const PACKED_TEAM = 'Weavile||lifeorb||swordsdance,knockoff,iceshard,iciclecrash|Jolly|,252,,,4,252|||||';

describe('Replay-lite integration', () => {
	let httpServer;
	let baseUrl;
	let requests;
	let responses;
	const originalReplayLite = Config.replaylite;
	const originalServerId = Config.serverid;

	before(async () => {
		httpServer = http.createServer((req, res) => {
			let body = '';
			req.on('data', chunk => { body += chunk; });
			req.on('end', () => {
				const request = { method: req.method, url: req.url, headers: req.headers, body };
				requests.push(request);
				const response = responses(request);
				res.writeHead(response.status ?? 200, { 'Content-Type': 'application/json' });
				res.end(response.body ?? '');
			});
		});
		await new Promise(resolve => {
			httpServer.listen(0, '127.0.0.1', resolve);
		});
		baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
	});

	after(async () => {
		await new Promise(resolve => {
			httpServer.close(resolve);
		});
		Config.replaylite = originalReplayLite;
		Config.serverid = originalServerId;
	});

	beforeEach(() => {
		requests = [];
		responses = () => ({ status: 200, body: '' });
		Config.replaylite = { url: baseUrl, secret: 'test-secret' };
		Config.serverid = 'showdown';
	});

	afterEach(() => {
		Config.replaylite = null;
		Config.serverid = 'showdown';
	});

	it('should prefix replay IDs for non-main servers', () => {
		assert.equal(getServerReplayId('gen9ou-12345'), 'gen9ou-12345');
		Config.serverid = 'polishedcrystal';
		assert.equal(getServerReplayId('gen9ou-12345'), 'polishedcrystal-gen9ou-12345');
		assert.equal(getServerReplayId('polishedcrystal-gen9ou-12345'), 'polishedcrystal-gen9ou-12345');
		Config.serverid = undefined;
		assert.equal(getServerReplayId('gen9ou-12345'), 'gen9ou-12345');
	});

	it('should upload replays with the expected payload', async () => {
		const replay = {
			id: 'gen9ou-12345',
			format: '[Gen 9] OU',
			formatid: 'gen9ou',
			players: ['Annika', 'Mia'],
			log: '|start',
			inputlog: null,
			uploadtime: 1700000000,
			views: 0,
			rating: null,
			private: 0,
			password: null,
		};
		const replayId = await ReplayLite.upload(replay);
		assert.equal(replayId, 'gen9ou-12345');
		assert.equal(requests.length, 1);
		assert.equal(requests[0].method, 'POST');
		assert.equal(requests[0].url, '/upload');
		const body = JSON.parse(requests[0].body);
		assert.equal(body.secret, 'test-secret');
		assert.equal(body.replay_id, 'gen9ou-12345');
		assert.deepEqual(body.replay_data, replay);

		const privateReplayId = await ReplayLite.upload({ ...replay, private: 1, password: 'hunter2' });
		assert.equal(privateReplayId, 'gen9ou-12345-hunter2pw');
		assert.equal(JSON.parse(requests[1].body).replay_id, 'gen9ou-12345-hunter2pw');
	});

	it('should fetch replays by battle ID with the secret header', async () => {
		const expectedId = 'polishedcrystal-gen9ou-12345';
		responses = request => ({
			status: request.url === `/view/${expectedId}` ? 200 : 404,
			body: request.url === `/view/${expectedId}` ?
				JSON.stringify({ data: { id: expectedId, log: '|start' } }) : '',
		});
		Config.serverid = 'polishedcrystal';
		const replay = await ReplayLite.getByBattleId('gen9ou-12345');
		assert.equal(replay.id, expectedId);
		assert.equal(requests[0].url, `/view/${expectedId}`);
		assert.equal(requests[0].headers['x-replay-lite-secret'], 'test-secret');

		requests = [];
		const prefixed = await ReplayLite.getByBattleId(expectedId);
		assert.equal(prefixed.id, expectedId);
		assert.equal(requests.length, 1);
	});

	it('should upload battle replays from battle rooms', async () => {
		const p1 = makeUser('Replay Tester 1');
		const p2 = makeUser('Replay Tester 2');
		let room;
		try {
			Config.serverid = 'polishedcrystal';
			room = Rooms.createBattle({
				format: 'customgame',
				players: [{ user: p1, team: PACKED_TEAM }, { user: p2, team: PACKED_TEAM }],
				rated: false,
			});
			assert(room?.battle);
			await room.uploadReplay(undefined, undefined, 'silent');
			assert.equal(requests.length, 1);
			assert.equal(requests[0].method, 'POST');
			assert.equal(requests[0].url, '/upload');
			const body = JSON.parse(requests[0].body);
			assert.equal(body.secret, 'test-secret');
			assert.equal(body.replay_id, body.replay_data.id);
			assert(body.replay_id.startsWith('polishedcrystal-customgame-'), body.replay_id);
			assert.equal(body.replay_data.formatid, 'customgame');
			assert.deepEqual(body.replay_data.players, ['Replay Tester 1', 'Replay Tester 2']);
			assert.equal(body.replay_data.private, 0);
			assert.equal(body.replay_data.password, null);
			assert.equal(typeof body.replay_data.log, 'string');
		} finally {
			if (room) room.destroy();
			for (const user of [p1, p2]) {
				user.disconnectAll();
				user.destroy();
			}
		}
	});
});
