const { marked } = require('marked');
console.log(typeof marked);
try {
  console.log(marked('### Test'));
} catch (e) {
  console.error('Error calling marked:', e.message);
}
