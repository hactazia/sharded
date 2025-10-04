import Client from "./Client";
import Cache from "./Cache";

export default class Main {
    static async run() {
        const client = new Client();
        console.log("Client started:", client.certificate.fingerprint);
        const isHealthy = await client.health();
        console.log(`Health check: ${isHealthy ? 'OK' : 'FAIL'}`);
        const shard = await client.currentShard();
        console.log('Shard:', shard?.fingerprint === client.certificate.fingerprint ? 'SUCCESS' : 'FAIL');

        client.connect();

        let cacher = new Cache(client, "./cache");
        await cacher.start();

        client.on("status", (data) => {
            console.log(`[Status] last seen: ${data.last_seen}`);
            cacher.updateHistory(new Date(data.last_seen));
        });

        process.on("SIGINT", async () => {
            console.log("Caught interrupt signal");
            await cacher.stop();
            client.disconnect();
            process.exit(0);
        });
    }
}