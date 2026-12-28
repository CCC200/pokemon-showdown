/**
 * Replay-lite backend integration
 *
 * Handles uploading replays to and fetching replays from a replay-lite server.
 * Configured through `Config.replaylite`; if unset, the server keeps using the
 * login server (or a direct replays database, if configured) as before.
 *
 * @license MIT
 */
import { Net } from '../lib';
import { getServerReplayId } from './replays';

export interface ReplayLiteReplay {
	id: string;
	format: string;
	formatid: string;
	players: string[];
	log: string;
	inputlog: string | null;
	uploadtime: number;
	views: number;
	rating: number | null;
	private: number;
	password: string | null;
}

export const ReplayLite = new class {
	get config() {
		const config = Config.replaylite;
		if (!config?.url || !config?.secret) return null;
		return config;
	}

	get enabled() {
		return !!this.config;
	}

	baseUrl() {
		const url = this.config?.url;
		if (!url) return null;
		return url.replace(/\/+$/, '');
	}

	getReplayId(replay: ReplayLiteReplay) {
		return replay.id + (replay.password ? `-${replay.password}pw` : '');
	}

	async upload(replay: ReplayLiteReplay) {
		const config = this.config;
		const baseUrl = this.baseUrl();
		if (!config || !baseUrl) throw new Error(`Replay-lite is not configured.`);

		const replayId = this.getReplayId(replay);
		await Net(`${baseUrl}/upload`).post({
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				secret: config.secret,
				replay_id: replayId,
				replay_data: replay,
			}),
			timeout: 30000,
		});
		return replayId;
	}

	async get(replayId: string): Promise<ReplayLiteReplay | null> {
		const config = this.config;
		const baseUrl = this.baseUrl();
		if (!config || !baseUrl) return null;

		try {
			const raw = await Net(`${baseUrl}/view/${encodeURIComponent(replayId)}`).get({
				timeout: 30000,
				headers: { 'X-Replay-Lite-Secret': config.secret },
			});
			const parsed = JSON.parse(raw);
			return parsed?.data ?? null;
		} catch {
			return null;
		}
	}

	/**
	 * Fetches a replay by battle ID, tolerating both the server-id-prefixed
	 * replay ID (as uploaded) and the unprefixed battle ID.
	 */
	async getByBattleId(battleId: string): Promise<ReplayLiteReplay | null> {
		const serverReplayId = getServerReplayId(battleId);
		const replayIds = serverReplayId === battleId ? [battleId] : [serverReplayId, battleId];
		for (const replayId of replayIds) {
			const replay = await this.get(replayId);
			if (replay) return replay;
		}
		return null;
	}
};
