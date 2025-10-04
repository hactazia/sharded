import { PrismaClient } from "@prisma/client";

export default class Database {
    private static prisma: PrismaClient | null = null;

    /**
     * Initialize the database connection
     */
    static async start(): Promise<void> {
        if (this.prisma) {
            console.log('Database already connected');
            return;
        }

        this.prisma = new PrismaClient();

        try {
            // Test the connection
            await this.prisma.$connect();
            console.log('Database connected successfully');
        } catch (error) {
            console.error('Failed to connect to database:', error);
            throw error;
        }
    }

    /**
     * Close the database connection
     */
    static async stop(): Promise<void> {
        if (!this.prisma) return;
        await this.prisma.$disconnect();
        this.prisma = null;
        console.log('Database disconnected');
    }

    /**
     * Get the Prisma client instance
     */
    public static getInstance(): PrismaClient {
        if (!this.prisma)
            throw new Error('Database not initialized. Call Database.start() first.');
        return this.prisma;
    }
}