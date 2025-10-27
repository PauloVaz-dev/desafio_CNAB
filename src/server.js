import { fileURLToPath } from 'url';
import path from 'path';

import app from './app.js';

const PORT = process.env.PORT || 3000;

const __filename = fileURLToPath(import.meta.url);

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  app.listen(PORT, () => {
    console.log(`CNAB API listening on port ${PORT}`);
  });
}

export default app;
