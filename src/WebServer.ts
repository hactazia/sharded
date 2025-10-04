import express, { Application, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { Server } from 'http';

import RootRoutes from '../routes/index';
import SocketServer from './SocketServer';
import { createHash } from 'crypto';
import { TLSSocket } from 'tls';


export default class WebServer {
    private static app: Application;
    private static server: Server | null = null;
    private static port: number = parseInt(process.env.PORT || '3000');

    /**
     * Initialize and configure the Express application
     */
    private static initialize(): void {
        this.app = express();
        this.configureMiddleware();
        this.configureRoutes();
    }

    /**
     * Configure middleware stack
     */
    private static configureMiddleware(): void {
        // Security middleware
        this.app.use(helmet({
            contentSecurityPolicy: {
                directives: {
                    defaultSrc: ["'self'"],
                    styleSrc: ["'self'", "'unsafe-inline'"],
                    scriptSrc: ["'self'"],
                    imgSrc: ["'self'", "data:", "https:"],
                },
            },
        }));

        // CORS configuration
        this.app.use(cors({
            origin: process.env.CORS_ORIGIN || '*',
            credentials: true,
            methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
            allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
        }));

        // Body parsing middleware
        this.app.use(express.json({ limit: '10mb' }));
        this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));

        // Request logging middleware
        this.app.use((req: Request, res: Response, next: NextFunction) => {
            console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
            next();
        });
    }

    /**
     * Configure application routes
     */
    private static configureRoutes(): void {
        this.app.use('/', RootRoutes());
    }

    /**
     * Start the web server
     */
    static start(): Promise<void> {
        return new Promise((resolve, reject) => {
            try {
                // Initialize the app if not already done
                if (!this.app)
                    this.initialize();

                // Start the server
                this.server = this.app.listen(this.port, () => {
                    console.log(`WebServer started successfully`);
                    console.log(`Server running on port ${this.port}`);
                    console.log(`Health check: http://localhost:${this.port}/health`);

                    // Initialize Socket.IO server after HTTP server starts
                    if (this.server)
                        SocketServer.initialize(this.server);

                    resolve();
                });

                // Handle server errors
                this.server.on('error', (error: Error) => {
                    console.error('Server error:', error);
                    reject(error);
                });

            } catch (error) {
                console.error('Failed to start WebServer:', error);
                reject(error);
            }
        });
    }

    /**
     * Stop the web server
     */
    static stop(): Promise<void> {
        return new Promise((resolve, reject) => {
            if (this.server) {
                // Close Socket.IO server first
                SocketServer.close();

                this.server.close((error) => {
                    if (error) {
                        console.error('Error stopping WebServer:', error);
                        reject(error);
                    } else {
                        console.log('WebServer stopped successfully');
                        this.server = null;
                        resolve();
                    }
                });
            } else {
                console.log('WebServer is not running');
                resolve();
            }
        });
    }

    /**
     * Get the Express application instance
     */
    static getApp(): Application {
        if (!this.app)
            this.initialize();
        return this.app;
    }

    /**
     * Check if the server is running
     */
    static isRunning(): boolean {
        return this.server !== null && this.server.listening;
    }

    /**
     * Get the current port
     */
    static getPort(): number {
        return this.port;
    }

    /**
     * Set the port (must be called before start())
     */
    static async setPort(port: number): Promise<void> {
        var needRestart = this.isRunning();
        this.port = port;
        if (needRestart)
            await this.stop();
        this.port = port;
        if (needRestart)
            await this.start();
    }

    /**
     * Get Socket.IO server instance
     */
    static getSocketIO() {
        return SocketServer.getSocketIO();
    }

    static requestFingerprint(req: Request): string | null {
        const connection = req.socket;
        const headers = req.headers;

        if (connection && 'getPeerCertificate' in connection) {
            const tlsSocket = connection as TLSSocket;
            const cert = tlsSocket.getPeerCertificate(true);

            if (cert && cert.raw) {
                const hash = createHash('sha256');
                hash.update(cert.raw);
                return hash.digest('hex');
            }
        }

        const authorization = headers['authorization'];
        if (authorization && typeof authorization === 'string')
            return this.formatFingerprint(authorization);

        return null;
    }

    public static formatFingerprint(token: string): string | null {
        const [payloadB64, signatureB64] = token.split('.');
        if (!payloadB64 || !signatureB64)
            return null;

        try {
            const payloadJson = Buffer.from(payloadB64, 'base64').toString('utf-8');
            const payload = JSON.parse(payloadJson);

            if (!payload.n || !payload.t || !payload.f) {
                console.warn('Invalid certificate challenge payload structure');
                return null;
            }

            const now = Date.now();
            const timestamp = payload.t;
            const fiveMinutes = 5 * 60 * 1000;

            if (now - timestamp > fiveMinutes) {
                console.warn('Certificate challenge timestamp is too old');
                return null;
            }

            return payload.f;
        } catch (error) {
            console.error('Failed to parse x-certificate:', error);
        }

        return null;
    }
}