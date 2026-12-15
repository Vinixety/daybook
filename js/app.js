// Shared app context, filled in by main.js (keeps modules free of import cycles).
export const app = {
  tab: 'today',
  sub: '',
  render: () => {},
  header: () => '',
  go: hash => { if (location.hash !== hash) location.hash = hash; else app.render(); },
};
