const menuButton = document.querySelector('#toggle');
const newsMenu = document.querySelector('#menu');
function showMenu(open) {
  newsMenu.hidden = !open;
  menuButton.setAttribute('aria-expanded', String(open));
}
menuButton.addEventListener('click', () => showMenu(newsMenu.hidden));
document.addEventListener('click', event => {
  if (!menuButton.contains(event.target)) showMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !newsMenu.hidden) {
    showMenu(false);
    menuButton.focus();
  }
});
