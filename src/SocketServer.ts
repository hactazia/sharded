import { Server as HTTPServer } from 'http';
import { Server as SocketIOServer, Socket, ExtendedError, DisconnectReason } from 'socket.io';
import { Shard } from './Shard';
import * as SocketTypes from './types/SocketTypes';
import { AuthenticatedSocketData, ServerToClientEvents, ClientToServerEvents, InterServerEvents, ShardSocket } from './types/SocketTypes';
import WebServer from './WebServer';

export default class SocketServer {
    private static io: SocketIOServer | null = null;

    static initialize(httpServer: HTTPServer): void {
        if (!httpServer) {
            console.error('HTTP server not initialized');
            return;
        }

        this.io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents, InterServerEvents, AuthenticatedSocketData>(httpServer, {
            cors: {
                origin: process.env.CORS_ORIGIN || '*',
                credentials: true,
                methods: ['GET', 'POST']
            }
        });

        this.io.use(SocketServer.handleHandshake.bind(this));
        this.io.on('connection', SocketServer.handleConnection.bind(this));
    }

    static async handleConnection(socket: ShardSocket) {
        const fingerprint = socket.data.fingerprint;
        console.log(`Shard connected: ${fingerprint}`);
        socket.join(`shard:${fingerprint}`);
        socket.on('disconnect', reason => this.handleDisconnect(socket, reason));
        socket.on("status", (args, callback) => this.onStatusUpdate(socket, args, callback));
        this.sendStatus(socket);
    }

    static async onStatusUpdate(socket: ShardSocket, args: SocketTypes.StatusArgs, callback: (response: SocketTypes.StatusCallback) => void) {
        const shard = socket.data.shard;
        if (!shard) return;
        this.sendStatus(socket, callback);
    }

    static async sendStatus(socket: ShardSocket, callback?: (response: SocketTypes.StatusCallback) => void) {
        const shard = socket.data.shard;
        if (!shard) return;

        const response: SocketTypes.StatusCallback = {
            last_seen: shard.last_seen_at.getTime(),
        };

        socket.emit('status', response);
        if (callback) callback(response);
    }

    static handleDisconnect(socket: ShardSocket, reason: DisconnectReason) {
        const fingerprint = socket.data.fingerprint;
        console.log(`Shard disconnected: ${fingerprint}, reason: ${reason}`);
        socket.leave(`shard:${fingerprint}`);
    }

    static async handleHandshake(socket: ShardSocket, next: (err?: ExtendedError) => void) {
        try {
            const fingerprint = SocketServer.socketFingerprint(socket);

            if (!fingerprint) {
                console.warn('Socket connection rejected: No valid certificate fingerprint');
                return next(new Error('Authentication required'));
            }

            const shard = await Shard.fromFingerprint(fingerprint);
            if (!shard) {
                console.warn(`Socket connection rejected: Unknown shard fingerprint ${fingerprint}`);
                return next(new Error('Invalid shard credentials'));
            }

            if (shard.isConnected) {
                console.warn(`Socket connection rejected: Shard ${fingerprint} is already connected`);
                return next(new Error('Shard already connected'));
            }

            socket.data.shard = shard;
            socket.data.fingerprint = fingerprint;

            next();
        } catch (error) {
            console.error('Socket authentication error:', error);
            next(new Error('Authentication failed'));
        }
    }

    private static socketFingerprint(socket: Socket): string | null {
        const headers = socket.handshake.headers;

        const authorization = socket.handshake.auth?.token || headers['authorization'];
        if (authorization && typeof authorization === 'string')
            return WebServer.formatFingerprint(authorization);

        return null;
    }


    static close(): void {
        if (this.io) {
            this.io.close();
            this.io = null;
            console.log('Socket.IO server closed');
        }
    }

    static getSocketIO(): SocketIOServer | null {
        return this.io;
    }

    static isInitialized(): boolean {
        return this.io !== null;
    }
}