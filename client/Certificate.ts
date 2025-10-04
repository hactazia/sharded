import { createHash, createSign, createVerify, randomBytes } from "node:crypto";


export default class Certificate {
    cert: Buffer;
    key: Buffer;

    constructor(cert: Buffer, key: Buffer) {
        this.cert = cert;
        this.key = key;
    }

    get fingerprint(): string {
        var hash = createHash('sha256');
        hash.update(this.cert);
        return hash.digest('hex');
    }

    get challenge(): string {
        const nonce = randomBytes(32).toString('hex');
        const timestamp = Date.now();

        const payload = {
            n: nonce,
            t: timestamp,
            f: this.fingerprint
        };

        const payloadString = JSON.stringify(payload);
        const sign = createSign('RSA-SHA256');
        sign.update(payloadString);
        const signature = sign.sign(this.key, 'base64');

        return [
            Buffer.from(payloadString).toString('base64'),
            signature
        ].join('.');
    }
}