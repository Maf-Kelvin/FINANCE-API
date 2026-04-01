import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env.test') });

export default async function globalSetup() {
  // nothing needed here — env is loaded above at import time
}