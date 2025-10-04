import { Router, Request, Response } from "express";
import { authenticate, send, validate } from ".";
import { Shard } from "@/Shard";
import Express from "express";

export default function ShardRoutes() {
    var router = Router();
    router.get("/@me", authenticate, handler as any);
    router.post("/@me", authenticate, validate("shards/update"), updateShard as any);
    return router;
}

export interface ApiShard {
    fingerprint: string;
    created_at: number;
    last_synced_at: number;
}

export interface ApiUpdateShardArgs {
    last_synced_at?: number;
}

export interface AuthData {
    data: {
        user: Shard;
    }
}

async function handler(req: Request & AuthData, res: Response) {
    return send<ApiShard>({
        fingerprint: req.data.user.fingerprint,
        created_at: req.data.user.created_at.getTime(),
        last_synced_at: req.data.user.last_seen_at.getTime()
    }, req, res);
}

async function updateShard(req: Request & AuthData, res: Response) {
    const args: ApiUpdateShardArgs = req.body;
    let shard = req.data.user;
    shard = await shard.save({
        last_seen_at: args.last_synced_at
            ? new Date(args.last_synced_at)
            : undefined
    });
    return send<ApiShard>({
        fingerprint: shard.fingerprint,
        created_at: shard.created_at.getTime(),
        last_synced_at: shard.last_seen_at.getTime()
    }, req, res);
}