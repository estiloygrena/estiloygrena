import './load-env.mjs';
import { appOrigin } from '../src/lib/app-url';
import { templateDefinitions } from '../src/lib/templates';

const origin = process.argv[2] ?? appOrigin();
if (new URL(origin).origin !== origin || !origin.startsWith('https://')) throw Error('Indica el origen HTTPS público, sin diagonal final.');
console.log(JSON.stringify(templateDefinitions(origin), null, 2));
