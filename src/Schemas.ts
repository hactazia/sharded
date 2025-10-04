import { Schema } from "ajv";
import { join } from "path";
import { cwd } from "process";
import { Request, Response } from "express";

var RefParser = require('json-schema-ref-parser');

export default class Schemas {
    static async load(path: string): Promise<Schema | null> {
        let p = join(cwd(), 'schemas', path + '.json');
        try {
            const parser = new RefParser();
            return await parser.dereference(p);
        } catch (error) {
            console.error("Error loading schema:", error);
            return null;
        }
    }
}