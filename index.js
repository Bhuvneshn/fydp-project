// Vercel's entry point: it runs the Express app as a function. Locally, use npm run dev or npm start.
// Vercel only accepts an entry point that imports express itself, so this import must stay.
import 'express';
import app from './server/app.js';

export default app;
