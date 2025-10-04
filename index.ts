import DotEnv from "dotenv";
import Main from "@/Main";
DotEnv.config();

const main = new Main();
main.start();

process.on("SIGINT", async () => {
    console.log("Caught interrupt signal");
    await main.stop();
    process.exit(0);
});