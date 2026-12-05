// Compatibility entrypoint so both `node server.js` and `npm start` work identically.
const { start } = require('./backend/server');

start();
