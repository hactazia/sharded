import { request } from 'undici';
import CertFiles from './CertFiles';
import Certificate from './Certificate';
import ApiResponse from '../routes/api/ApiResponse';
import { ApiHealth } from '../routes/api/health';
import { ApiShard, ApiUpdateShardArgs } from '../routes/api/shards'
import SocketIOClient from "socket.io-client";
import EventEmitter from 'node:events';
import * as SocketTypes from '../src/types/SocketTypes';
import { ApiFile, ApiUpdateFile } from '../routes/api/files';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';

interface ActionSuccess {
    success: boolean;
}

export default class Client extends EventEmitter {
    private baseUrl: string;
    private certs: Certificate;
    private socket: SocketIOClient.Socket | null = null;

    private get socketUrl(): string {
        return this.baseUrl.replace(/^http/, 'ws');
    }

    constructor(baseUrl: string = 'http://localhost:3000', certs?: Certificate) {
        super();
        this.baseUrl = baseUrl;
        this.certs = certs || CertFiles.fromFolder();
    }

    get certificate(): Certificate {
        return this.certs;
    }

    async request(endpoint: string, options: any = {}) {
        var url = new URL(endpoint, this.baseUrl);
        console.log(`Requesting ${url.toString()}`);
        return await request(url, {
            ...options,
            headers: {
                'User-Agent': 'Sharded-Client/1.0.0',
                'authorization': this.certs.challenge,
                ...options.headers
            },
            ...(this.certs.cert && this.certs.key && {
                cert: this.certs.cert,
                key: this.certs.key
            })
        });
    }

    async api<T>(endpoint: string, options: any = {}): Promise<ApiResponse<T | null>> {
        try {
            const res = await this.request("/api/" + endpoint.replace(/^\/+/, ""), {
                ...options,
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json',
                    ...options.headers,
                },
            });
            let out = await res.body.json() as ApiResponse<T>;
            if (out.error) {
                console.error(new Error(out.error.message));
                console.error("Body:", options.body);
            }
            return out;
        } catch (err: any) {
            console.error("Network error:", err);
            return {
                data: null as any,
                error: {
                    code: 'network_error',
                    status: 500,
                    message: err.message || 'Network error'
                },
                request: endpoint,
                time: Date.now()
            }
        }
    }

    async health(): Promise<ApiHealth | null> {
        const res = await this.api<ApiHealth>('/health');
        return res.data;
    }

    async currentShard(): Promise<ApiShard | null> {
        const res = await this.api<ApiShard>('/shards/@me');
        return res.data;
    }

    connect() {
        if (this.socket) {
            console.warn("Socket already connected");
            return;
        }

        this.socket = SocketIOClient(this.socketUrl, {
            auth: { token: this.certs.challenge }
        });

        this.socket!.on("connect", () => {
            console.log("Socket connected");
        });

        this.socket!.on("disconnect", () => {
            console.log("Socket disconnected");
            this.socket = null;
        });

        this.socket!.on("upload_request", (hash: string, callback: Function) => this.emit("upload_request", hash, callback));
        this.socket!.on("status", (data: SocketTypes.StatusCallback) => this.emit("status", data));
    }

    disconnect() {
        if (!this.socket) {
            console.warn("Socket not connected");
            return;
        }

        this.socket.disconnect();
        this.socket = null;
    }

    async deleteFile(name: string): Promise<boolean> {
        const res = await this.api<ActionSuccess>(`/files/${encodeURIComponent(name)}`, { method: 'DELETE' });
        return res.error === null && res.data?.success === true;
    }

    async updateFile(args: ApiUpdateFile): Promise<ApiFile | null> {
        const res = await this.api<ApiFile>(`/files/@me`, {
            method: 'PUT',
            body: JSON.stringify(args)
        });
        return res.data;
    }

    async lastSync(date: Date): Promise<Date> {
        let shard = await this.updateShard({ last_synced_at: date.getTime() });
        return new Date(shard?.last_synced_at || 0);
    }

    async updateShard(args: ApiUpdateShardArgs): Promise<ApiShard | null> {
        const res = await this.api<ApiShard>(`/shards/@me`, {
            method: 'POST',
            body: JSON.stringify(args)
        });
        return res.data;
    }

    async uploadFile(name: string, path: string) {
        let file = readFileSync(path);
        const res = await this.api<ActionSuccess>(`/files/@me/${encodeURIComponent(name)}/file`, {
            method: 'POST',
            body: file,
            headers: {
                'Content-Type': 'application/octet-stream',
                'X-File-Hash': createHash('sha256').update(file).digest('hex'),
                'Content-Length': statSync(path).size.toString()
            }
        });
        console.log(res.data);
        return res.data;
    }

    async status(): Promise<SocketTypes.StatusCallback | null> {
        return new Promise((resolve) => this.socket!.emit("status", (response: SocketTypes.StatusCallback) => resolve(response)));
    }

    // Type-safe event methods
    on(eventName: 'upload_request', listener: (hash: string, callback: (accepted: boolean) => void) => void): this;
    on(eventName: 'status', listener: (data: SocketTypes.StatusCallback) => void): this;
    on(eventName: string | symbol, listener: (...args: any[]) => void): this;
    on(eventName: any, listener: any): this {
        return super.on(eventName, listener);
    }

    emit(eventName: 'upload_request', hash: string, callback: (accepted: boolean) => void): boolean;
    emit(eventName: 'status', data: SocketTypes.StatusArgs, callback: (response: SocketTypes.StatusCallback) => void): boolean;
    emit(eventName: string | symbol, ...args: any[]): boolean;
    emit(eventName: any, ...args: any[]): boolean {
        return super.emit(eventName, ...args);
    }
}