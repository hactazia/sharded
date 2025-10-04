import { Shard as PrismaShard } from '@prisma/client';
import Database from '@/Database';
import { Socket } from 'socket.io';
import SocketServer from './SocketServer';
import { AuthenticatedSocketData } from './types/SocketTypes';

export interface UpdateShardArgs {
    last_seen_at?: Date;
}

export class Shard implements PrismaShard {
    public readonly fingerprint: string;
    public readonly created_at: Date;
    public readonly updated_at: Date;
    public readonly last_seen_at: Date;

    constructor(data: PrismaShard) {
        this.fingerprint = data.fingerprint;
        this.created_at = data.created_at;
        this.updated_at = data.updated_at;
        this.last_seen_at = data.last_seen_at;
    }

    static fromPrisma(shard: PrismaShard): Shard {
        return new Shard(shard);
    }

    static async fromFingerprint(fingerprint: string): Promise<Shard | null> {
        const prisma = Database.getInstance();
        const shard = await prisma.shard.findUnique({ where: { fingerprint } });
        return shard ? Shard.fromPrisma(shard) : null;
    }

    get socket(): Socket | null {
        return Shard.findSocket(this.fingerprint);
    }

    static findSocket(fingerprint: string): Socket | null {
        const io = SocketServer.getSocketIO();
        if (!io) return null;
        const sockets = Array.from(io.sockets.sockets.values()).filter(socket => {
            const data = socket.data as AuthenticatedSocketData;
            return data.fingerprint === fingerprint;
        });
        return sockets[0] || null;
    }

    get isConnected(): boolean {
        return this.socket !== null;
    }

    async requestFileUpload(hash: string): Promise<boolean> {
        let s = this.socket;
        if (!s) return false;
        return await new Promise<boolean>(r => s.emit('upload_request', hash, r));
    }

    async save(data: UpdateShardArgs): Promise<Shard> {
        const prisma = Database.getInstance();
        return new Shard(await prisma.shard.update({
            where: { fingerprint: this.fingerprint },
            data: { last_seen_at: data.last_seen_at }
        }));
    }
}