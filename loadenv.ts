// Import FIRST in node entrypoints so .env.local is loaded before lib/config reads process.env.
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });
