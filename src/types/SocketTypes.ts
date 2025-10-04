import { Socket } from 'socket.io';
import { Shard } from '../Shard';

/**
 * Extended Socket data interface for authenticated shards
 */
export interface AuthenticatedSocketData {
    shard: Shard;
    fingerprint: string;
}

/**
 * Ping message interface
 */
export interface PingMessage {
    timestamp: number;
    message?: string;
}

/**
 * Pong response interface
 */
export interface PongResponse {
    status: 'pong';
    timestamp: number;
}

/**
 * Shard status update interface
 */
export interface ShardStatus {
    online: boolean;
    lastSeen: number;
    load?: number;
    availableSpace?: number;
    activeConnections?: number;
    metadata?: Record<string, any>;
}

/**
 * Shard status broadcast interface
 */
export interface ShardStatusBroadcast {
    fingerprint: string;
    status: ShardStatus;
    timestamp: number;
}

/**
 * File operation interface
 */
export interface FileOperation {
    type: 'upload' | 'download' | 'delete' | 'list' | 'metadata';
    fileId?: string;
    fileName?: string;
    path?: string;
    metadata?: Record<string, any>;
    size?: number;
    hash?: string;
}

/**
 * File operation result interface
 */
export interface FileOperationResult {
    success: boolean;
    operation: FileOperation;
    result?: any;
    error?: string;
    timestamp: number;
}

/**
 * Error report interface
 */
export interface ErrorReport {
    level: 'info' | 'warn' | 'error' | 'critical';
    message: string;
    code?: string;
    details?: Record<string, any>;
    timestamp: number;
    stack?: string;
}

/**
 * Socket.IO server-to-client events
 */
export interface ServerToClientEvents {
    'status': (data: StatusArgs) => void;
}

/**
 * Socket.IO client-to-server events
 */
export interface ClientToServerEvents {
    'status': (data: StatusCallback, callback: (response: StatusCallback) => void) => void;
}

export interface InterServerEvents {

}

export interface StatusArgs {

}

export interface StatusCallback {
    last_seen: number;
}


export type ShardSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, AuthenticatedSocketData>;