// Copies the built question bank next to the server so the deployed service can seed from it.
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'questions.js');
const dst = path.join(__dirname, 'content.js');
fs.copyFileSync(src, dst);
console.log('content.js copied:', fs.statSync(dst).size, 'bytes');
