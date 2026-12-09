import { existsSync } from 'node:fs';
import { config } from 'dotenv';

// Populate the password before Next's dotenv expansion can interpret dollar signs.
const stage = process.env.NODE_ENV || (process.argv.includes('dev') ? 'development' : 'production');
const files = [`.env.${stage}.local`, ...(stage === 'test' ? [] : ['.env.local']), `.env.${stage}`, '.env'];
config({ path: files.filter(existsSync), quiet: true });
