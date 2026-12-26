// Loads the studio and says so if it can't. Without this, a failed module load leaves
// a page whose buttons look ready but do nothing.
import('./app.js?v=20d6311f').catch(error => {
  const status = document.getElementById('status');
  status.hidden = false;
  status.textContent = 'mõdVïd could not start. Reload the page; if it persists, hold Shift while reloading. (' + error.message + ')';
  console.error(error);
});
